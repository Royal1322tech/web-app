import { useSyncExternalStore } from "react";
import * as api from "@/features/transportation-api/api";
import { issueOf, localIssue, sessionText, type Issue, type Translate } from "@/features/transportation-api/issues";
import { transportationOptions } from "@/features/transportation-api/options-store";
import type { ApplicationReply, ApplicationSnapshot, SubjectType } from "@/features/transportation-api/schemas";
import { partner } from "../store";
import type { FlowData, FlowKey, UploadedFile, Values } from "../types";
import { expiryKey, needsExpiry, photoSlots } from "./documents";
import { companyPartner, individualPartner, otherDriverBody, ownerDriverBody, vehicleBody, type Built } from "./mappers";

/*
 * The server side of one registration: the application id and Bearer token (memory only, never in storage),
 * the ids the server gave to each vehicle and driver, what was last sent, and the document upload queue.
 * Requests of one flow run one at a time; the only automatic repeat is a document upload that was rate
 * limited, never a creation or a submission.
 */
export interface ServerState {
  applicationId?: string;
  snapshot?: ApplicationSnapshot;
  /** `vehicle:<local>` and `driver:<local>` to the server's UUIDs. */
  ids: Record<string, string>;
  /** The last body that reached the server for each record, to skip a save that changes nothing. */
  sent: Record<string, string>;
  pending: number;
  /** The session ended (token lost, expired or refused): answers and chosen files are kept. */
  ended: boolean;
  cooldownUntil: number;
  uploadedVersions: number;
  uploadedBytes: number;
}
const blank = (): ServerState => ({ ids: {}, sent: {}, pending: 0, ended: false, cooldownUntil: 0, uploadedVersions: 0, uploadedBytes: 0 });
let states: Record<FlowKey, ServerState> = { owner: blank(), agency: blank() };
const tokens: Partial<Record<FlowKey, { value: string; expires: number }>> = {};
const chains: Record<FlowKey, Promise<unknown>> = { owner: Promise.resolve(), agency: Promise.resolve() };
const listeners = new Set<() => void>();
/** Replaces the whole state (a merge would keep the old application id and snapshot). */
const replace = (flow: FlowKey, next: ServerState) => { states = { ...states, [flow]: next }; listeners.forEach((listener) => listener()); };
const set = (flow: FlowKey, change: Partial<ServerState>) => { states = { ...states, [flow]: { ...states[flow], ...change } }; listeners.forEach((listener) => listener()); };
export const serverState = (flow: FlowKey) => states[flow];
export function useServer(flow: FlowKey): ServerState {
  return useSyncExternalStore((listener) => { listeners.add(listener); return () => listeners.delete(listener); }, () => states[flow], () => states[flow]);
}
export const hasSession = (flow: FlowKey) => Boolean(tokens[flow] && states[flow].applicationId && !states[flow].ended);
const credential = (flow: FlowKey) => { const token = tokens[flow]; return token && token.expires > Date.now() ? token.value : undefined; };

/** Runs one request after the previous one of this flow. */
function enqueue<T>(flow: FlowKey, job: () => Promise<T>): Promise<T> {
  set(flow, { pending: states[flow].pending + 1 });
  const run = chains[flow].then(job, job);
  chains[flow] = run.catch(() => undefined).finally(() => set(flow, { pending: states[flow].pending - 1 }));
  return run;
}

/* ---------- Where each chosen file belongs ---------- */
export interface Target { subject: SubjectType; local: string; type: string; field: string; list?: string; listId?: string }
const asTarget = (subject: SubjectType, local: string, type: string, field: string, list?: string, listId?: string): Target => ({ subject, local, type, field, list, listId });
export function targetOf(key: string): Target | null {
  const found = /^(?:(vehicles|drivers)\.([^.]+)\.)?(.+)$/.exec(key);
  if (!found) return null;
  const [, list, id, field] = found;
  if (field in photoSlots) return asTarget("vehicle", list === "vehicles" ? id : "main", photoSlots[field], field, list, id);
  if (field === "photo") return list === "drivers" ? asTarget("driver", id, "profile_photo", field, list, id) : asTarget("partner", "partner", "profile_photo", field);
  if (field === "logo") return asTarget("partner", "partner", "company_logo", field);
  const typed = /^(partner|vehicle|driver)__(.+)$/.exec(field);
  if (!typed) return null;
  const subject = typed[1] as SubjectType;
  return asTarget(subject, list ? id : subject === "partner" ? "partner" : subject === "vehicle" ? "main" : "own", typed[2], field, list, id);
}
const idKey = (subject: SubjectType, local: string) => `${subject}:${local}`;
const valuesFor = (data: FlowData, target: Target): Values => (target.list ? (data.lists[target.list] ?? []).find((item) => item.id === target.listId) ?? {} : data.values);

/* ---------- Session ---------- */
function endSession(flow: FlowKey) {
  delete tokens[flow];
  // Everything the server held is gone: queue the chosen files again, keep every answer.
  for (const [key, files] of Object.entries(partner.get()[flow].files)) for (const file of files) if (file.file && file.status !== "queued") partner.patchFile(flow, key, file.id, { status: "queued", error: undefined });
  replace(flow, { ...blank(), pending: states[flow].pending, ended: true });
}
/** The applicant confirmed a new application: the next save creates it. Answers and chosen files are untouched. */
export const startNewApplication = (flow: FlowKey) => { if (states[flow].ended) set(flow, { ended: false }); };
export const sessionEnded = (flow: FlowKey) => states[flow].ended;
export const resetServer = (flow: FlowKey) => { delete tokens[flow]; replace(flow, { ...blank(), pending: states[flow].pending }); };
const fail = (flow: FlowKey, error: unknown, t: Translate, creating = false): Issue => {
  const issue = issueOf(error, t, { creating });
  if (issue.kind === "session") endSession(flow);
  if (issue.kind === "rate") set(flow, { cooldownUntil: Date.now() + (issue.retryAfter ?? 15) * 1000 });
  return issue;
};
const apply = (flow: FlowKey, reply: ApplicationReply) => set(flow, { snapshot: reply.data, applicationId: reply.data.application_id });
const call = (flow: FlowKey, t: Translate): { token: string } | Issue => {
  const token = credential(flow);
  return token ? { token } : (set(flow, { ended: true }), localIssue("session", sessionMessage(t)));
};
/** The wording is shared with the 401/404 handling in issues.ts. */
const sessionMessage = (t: Translate) => sessionText(t);
const isIssue = (value: { token: string } | Issue): value is Issue => "kind" in value;
const send = (flow: FlowKey, key: string, built: Built) => { set(flow, { sent: { ...states[flow].sent, [key]: JSON.stringify(built.body) } }); };
const unchanged = (flow: FlowKey, key: string, built: Built) => states[flow].sent[key] === JSON.stringify(built.body);
/** Server field errors on the form field they belong to. */
export function localFields(issue: Issue, built: Built): Record<string, string> {
  const result: Record<string, string> = {};
  for (const [name, message] of Object.entries(issue.fields)) result[built.fields[name] ?? name] = message;
  return result;
}

/* ---------- Application and partner ---------- */
export const partnerBuilt = (flow: FlowKey, values: Values): Built => (flow === "owner" ? individualPartner(values) : companyPartner(values));
export interface Saved { issue: Issue | null; fields: Record<string, string> }
const ok: Saved = { issue: null, fields: {} };
const bad = (issue: Issue, built?: Built): Saved => ({ issue, fields: built ? localFields(issue, built) : {} });

/** Creates the application once, then keeps the partner record in step with the form. */
export function saveApplication(flow: FlowKey, values: Values, t: Translate): Promise<Saved> {
  return enqueue(flow, async () => {
    const built = partnerBuilt(flow, values);
    const state = states[flow];
    try {
      // A lost or refused session is never replaced silently: the applicant has to start a new application on purpose.
      if (state.ended) return bad(localIssue("session", sessionMessage(t)));
      if (!state.applicationId) {
        const reply = await api.createApplication(built.body);
        if (!reply.access_token) return bad(localIssue("failed", t("Something went wrong. Please try again.", "حدث خطأ ما. حاول مرة أخرى.")));
        const lifetime = reply.token_expires_at ? Date.parse(reply.token_expires_at) : NaN;
        tokens[flow] = { value: reply.access_token, expires: Number.isFinite(lifetime) ? lifetime : Date.now() + 24 * 3600 * 1000 };
        replace(flow, { ...blank(), pending: states[flow].pending, snapshot: reply.data, applicationId: reply.data.application_id, sent: { partner: JSON.stringify(built.body) } });
        return ok;
      }
      if (unchanged(flow, "partner", built)) return ok;
      const auth = call(flow, t);
      if (isIssue(auth)) return bad(auth);
      const reply = await api.updatePartner(state.applicationId, built.body, auth);
      apply(flow, reply);
      send(flow, "partner", built);
      requeueSubject(flow, "partner", "partner");
      return ok;
    } catch (error) {
      return bad(fail(flow, error, t, !state.applicationId), built);
    }
  });
}

/* ---------- Vehicles and drivers ---------- */
type Subject = "vehicle" | "driver";
async function saveRecord(flow: FlowKey, subject: Subject, local: string, built: Built, t: Translate): Promise<Saved> {
  const state = states[flow];
  const key = idKey(subject, local);
  const auth = call(flow, t);
  if (isIssue(auth)) return bad(auth);
  if (!state.applicationId) return bad(localIssue("incomplete", t("Save the registration details first.", "احفظ بيانات التسجيل أولًا.")));
  try {
    const known = states[flow].ids[key];
    if (known && unchanged(flow, key, built)) return ok;
    const reply = known
      ? await (subject === "vehicle" ? api.updateVehicle : api.updateDriver)(state.applicationId, known, built.body, auth)
      : await (subject === "vehicle" ? api.addVehicle : api.addDriver)(state.applicationId, built.body, auth);
    apply(flow, reply);
    const created = subject === "vehicle" ? reply.vehicle_id : reply.driver_id;
    if (!known && !created) return bad(localIssue("failed", t("Something went wrong. Please try again.", "حدث خطأ ما. حاول مرة أخرى.")));
    set(flow, { ids: { ...states[flow].ids, [key]: known ?? created ?? "" } });
    send(flow, key, built);
    if (known) requeueSubject(flow, subject, local);
    return ok;
  } catch (error) {
    return bad(fail(flow, error, t), built);
  }
}
export const saveVehicle = (flow: FlowKey, local: string, values: Values, partnerCountry: string, t: Translate) => enqueue(flow, () => saveRecord(flow, "vehicle", local, vehicleBody(values, partnerCountry), t));
/** `own` is the owner who drives; any other id is a driver item. */
export const saveDriver = (flow: FlowKey, local: string, values: Values, t: Translate) => enqueue(flow, () => saveRecord(flow, "driver", local, local === "own" ? ownerDriverBody(values) : otherDriverBody(values), t));

/* ---------- Vehicle and driver links ---------- */
const ended = new Set(["ended", "removed", "cancelled", "canceled", "inactive"]);
const linkId = (link: ApplicationSnapshot["assignments"][number]) => link.assignment_id ?? link.id;
export const activeLinks = (snapshot: ApplicationSnapshot | undefined) => (snapshot?.assignments ?? []).filter((link) => !link.ended_at && !(link.status && ended.has(link.status.toLowerCase())));
/** Makes the server's pending links match `wanted` (local vehicle id, local driver id). Links of other vehicles or drivers are left alone. */
export function syncLinks(flow: FlowKey, wanted: [string, string][], t: Translate): Promise<Saved> {
  return enqueue(flow, async () => {
    const auth = call(flow, t);
    if (isIssue(auth)) return bad(auth);
    const state = states[flow];
    if (!state.applicationId) return ok;
    const server = (subject: Subject, local: string) => states[flow].ids[idKey(subject, local)];
    const local = new Map(Object.entries(states[flow].ids).map(([key, id]) => [id, key]));
    try {
      const want = wanted.flatMap(([vehicle, driver]) => (server("vehicle", vehicle) && server("driver", driver) ? [[server("vehicle", vehicle), server("driver", driver)] as const] : []));
      const wantKey = new Set(want.map(([vehicle, driver]) => `${vehicle}|${driver}`));
      const have = activeLinks(states[flow].snapshot).filter((link) => link.vehicle_id && link.driver_id && local.has(link.vehicle_id) && local.has(link.driver_id));
      for (const link of have) {
        const id = linkId(link);
        if (wantKey.has(`${link.vehicle_id}|${link.driver_id}`) || !id) continue;
        apply(flow, await api.deleteAssignment(state.applicationId, id, auth));
      }
      const haveKey = new Set(have.map((link) => `${link.vehicle_id}|${link.driver_id}`));
      for (const [vehicle, driver] of want) if (!haveKey.has(`${vehicle}|${driver}`)) apply(flow, await api.createAssignment(state.applicationId, vehicle, driver, auth));
      return ok;
    } catch (error) {
      return bad(fail(flow, error, t));
    }
  });
}

/* ---------- Status ---------- */
export function refresh(flow: FlowKey, t: Translate): Promise<Saved> {
  return enqueue(flow, async () => {
    const auth = call(flow, t);
    if (isIssue(auth)) return bad(auth);
    const id = states[flow].applicationId;
    if (!id) return ok;
    try { apply(flow, await api.getApplication(id, auth)); return ok; } catch (error) { return bad(fail(flow, error, t)); }
  });
}
/** Submits only when the server says the application can be submitted. */
export function submit(flow: FlowKey, t: Translate): Promise<Saved & { snapshot?: ApplicationSnapshot }> {
  return enqueue(flow, async () => {
    const auth = call(flow, t);
    if (isIssue(auth)) return bad(auth);
    const id = states[flow].applicationId;
    if (!id) return bad(localIssue("incomplete", t("Save the registration details first.", "احفظ بيانات التسجيل أولًا.")));
    try {
      const current = (await api.getApplication(id, auth)).data;
      set(flow, { snapshot: current });
      if (!current.editable) return bad(localIssue("locked", t("This application can't be changed right now. Refresh to see its latest status.", "لا يمكن تغيير هذا الطلب حاليًا. حدّث الصفحة لمعرفة آخر حالة.")));
      if (!current.can_submit) return bad(localIssue("incomplete", t("Some required information is still missing.", "ما زالت هناك بيانات مطلوبة ناقصة."), current.missing_requirements));
      const reply = await api.submitApplication(id, auth);
      apply(flow, reply);
      return { ...ok, snapshot: reply.data };
    } catch (error) {
      return bad(fail(flow, error, t));
    }
  });
}

/* ---------- Document uploads ---------- */
const valuesOfFlow = (flow: FlowKey) => partner.get()[flow];
/** After a record changes, the server drops its documents: queue the chosen files again. */
function requeueSubject(flow: FlowKey, subject: SubjectType, local: string) {
  for (const [key, files] of Object.entries(valuesOfFlow(flow).files)) {
    const target = targetOf(key);
    if (target?.subject === subject && target.local === local) for (const file of files) if (file.file && file.status === "done") partner.patchFile(flow, key, file.id, { status: "queued" });
  }
}
const message = (issue: Issue, t: Translate) => issue.fields.document ?? issue.fields.expires_at ?? issue.fields.document_type ?? issue.details[0] ?? (issue.kind === "validation" ? t("This file was not accepted. Choose another file.", "لم يُقبل هذا الملف. اختر ملفًا آخر.") : issue.message);
const pumping: Partial<Record<FlowKey, boolean>> = {};
let timer: number | undefined;

function nextUpload(flow: FlowKey): { key: string; file: UploadedFile; target: Target; expires: string } | null {
  const data = valuesOfFlow(flow);
  const state = states[flow];
  if (!state.applicationId || state.ended || !state.snapshot?.editable) return null;
  for (const [key, files] of Object.entries(data.files)) {
    const target = targetOf(key);
    if (!target) continue;
    const file = files.find((item) => item.status === "queued" && item.file);
    if (!file) continue;
    if (target.subject !== "partner" && !state.ids[idKey(target.subject, target.local)]) continue;
    const expires = valuesFor(data, target)[expiryKey(target.field)] ?? "";
    if (needsExpiry(target.subject, target.type) && !expires) continue;
    return { key, file, target, expires };
  }
  return null;
}
/** Uploads the queued files that can go now, one at a time. Safe to call as often as the form changes. */
export function pumpUploads(flow: FlowKey, t: Translate) {
  if (pumping[flow]) return;
  pumping[flow] = true;
  const wait = states[flow].cooldownUntil - Date.now();
  if (wait > 0) { pumping[flow] = false; window.clearTimeout(timer); timer = window.setTimeout(() => pumpUploads(flow, t), wait + 50); return; }
  void (async () => {
    try {
      for (let next = nextUpload(flow); next; next = nextUpload(flow)) {
        const { key, file, target, expires } = next;
        const limits = transportationOptions.current()?.limits;
        const state = states[flow];
        if ((limits?.document_versions && state.uploadedVersions >= limits.document_versions) || (limits?.document_bytes_total && state.uploadedBytes + file.size > limits.document_bytes_total)) {
          partner.patchFile(flow, key, file.id, { status: "failed", error: t("This application has reached its upload limit.", "وصل هذا الطلب إلى الحد الأقصى للرفع.") });
          continue;
        }
        partner.patchFile(flow, key, file.id, { status: "uploading", error: undefined });
        const outcome = await enqueue(flow, async (): Promise<Issue | null> => {
          const auth = call(flow, t);
          if (isIssue(auth)) return auth;
          const form = new FormData();
          form.set("subject_type", target.subject);
          if (target.subject !== "partner") form.set("subject_id", states[flow].ids[idKey(target.subject, target.local)]);
          form.set("document_type", target.type);
          form.set("document", file.file as File, file.name);
          if (expires) form.set("expires_at", expires);
          try {
            const reply = await api.uploadDocument(states[flow].applicationId as string, form, auth);
            apply(flow, reply);
            set(flow, { uploadedVersions: states[flow].uploadedVersions + 1, uploadedBytes: states[flow].uploadedBytes + file.size });
            return null;
          } catch (error) { return fail(flow, error, t); }
        });
        if (!outcome) partner.patchFile(flow, key, file.id, { status: "done", error: undefined });
        else if (outcome.kind === "session" || outcome.kind === "rate") { partner.patchFile(flow, key, file.id, { status: "queued", error: outcome.kind === "rate" ? outcome.message : undefined }); if (outcome.kind === "rate") break; }
        else partner.patchFile(flow, key, file.id, { status: "failed", error: message(outcome, t) });
        if (states[flow].ended) break;
      }
    } finally {
      pumping[flow] = false;
      const wait = states[flow].cooldownUntil - Date.now();
      if (wait > 0 && nextUpload(flow)) { window.clearTimeout(timer); timer = window.setTimeout(() => pumpUploads(flow, t), wait + 50); }
    }
  })();
}
/** True while a file is uploading or one is ready to go. */
export const uploadsBusy = (flow: FlowKey) => Boolean(pumping[flow]) || Object.values(valuesOfFlow(flow).files).flat().some((file) => file.status === "uploading") || nextUpload(flow) !== null;
/** Gives a failed file another try. */
export const retryUpload = (flow: FlowKey, key: string, fileId: string, t: Translate) => { partner.patchFile(flow, key, fileId, { status: "queued", error: undefined }); pumpUploads(flow, t); };
