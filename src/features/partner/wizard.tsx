import { useEffect, useRef, useState, type ReactNode } from "react";
import { useSearchParams } from "react-router-dom";
import { Icon } from "@/components/ui/icon";
import { useLocale } from "@/features/localization/locale-provider";
import { countryName } from "./data";
import { domId, flowBinding } from "./fields";
import styles from "./partner.module.css";
import { partner, usePartner } from "./store";
import { stepErrors } from "./validate";
import type { Issue } from "@/features/transportation-api/issues";
import { pumpUploads, useServer, type Saved } from "./server/flow";
import type { DraftResult } from "./server/sync";
import type { Application, Errors, FieldDef, FlowData, FlowKey, Item, StepDef, Values } from "./types";

/* ---------- Review ---------- */
function useDisplay() {
  const { t, locale } = useLocale();
  const language = locale === "ar" ? "ar" : "en";
  return (field: FieldDef, value: string, fileCount: number, fileNames: string, values: Values): ReactNode => {
    if (field.type === "file") return fileCount ? (field.sensitive ? t(`${fileCount} file(s) attached`, `${fileCount} ملف مرفق`) : <bdi>{fileNames}</bdi>) : "—";
    if (!value) return "—";
    if (field.type === "checkbox") return t("Yes", "نعم");
    if (field.type === "country") return countryName(value, language);
    if (field.options) return value.split(",").map((item) => { const option = field.options?.find((entry) => entry.value === item); return option ? t(option.label.en, option.label.ar) : item; }).join(t(", ", "، "));
    // Only long numbers show their last four digits; names and dates are hidden completely.
    if (field.sensitive) return <bdi dir="ltr">{/\d{4}$/.test(value.replace(/\s/g, "")) && value.length > 4 ? `•••• ${value.replace(/\s/g, "").slice(-4)}` : "••••"}</bdi>;
    return <bdi dir={field.type === "phone" ? "ltr" : undefined}>{field.type === "phone" ? `${values[`${field.id}Dial`] || "+20"} ${value}` : value}</bdi>;
  };
}
/** Read-only summary of earlier steps, with sensitive values masked. */
export function ReviewSections({ steps, data, onEdit }: { steps: StepDef[]; data: FlowData; onEdit: (step: number) => void }) {
  const { t, locale } = useLocale();
  const display = useDisplay();
  const rows = (fields: FieldDef[], values: Values, prefix: string) => fields.filter((field) => field.type !== "heading" && field.type !== "note").map((field) => {
    const files = data.files[prefix + field.id] ?? [];
    return <div key={field.id} data-field={field.id}><dt>{field.icon && <Icon name={field.icon} aria-hidden="true" />}{t(field.label.en, field.label.ar)}</dt><dd>{display(field, values[field.id] ?? "", files.length, files.map((file) => file.name).join(", "), values)}</dd></div>;
  });
  return (
    <>
      {steps.map((step, index) => {
        const lists = step.lists?.(data.values) ?? [];
        return (
          <section key={step.title.en} className={styles.review} data-review={index + 1}>
            <div className={styles.itemHead}>
              <h3 className={styles.subheading}>{step.icon && <Icon name={step.icon} aria-hidden="true" />}{t(step.title.en, step.title.ar)}</h3>
              <button type="button" className={styles.linkButton} onClick={() => onEdit(index + 1)} aria-label={t(`Edit ${step.title.en}`, `تعديل ${step.title.ar}`)}><Icon name="pencil" aria-hidden="true" />{t("Edit", "تعديل")}</button>
            </div>
            {step.media?.(data)}
            {step.fields && <dl className={styles.dl}>{rows(step.fields(data.values), data.values, "")}{step.summary?.(data, locale === "ar" ? "ar" : "en").map((row) => <div key={row.label.en}><dt>{t(row.label.en, row.label.ar)}</dt><dd><bdi>{row.value}</bdi></dd></div>)}</dl>}
            {lists.map((list) => (data.lists[list.key] ?? []).map((item: Item, at) => (
              <div key={item.id}><h4>{t(list.itemName.en, list.itemName.ar)} {at + 1}</h4><dl className={styles.dl}>{rows(list.fields(item), item, `${list.key}.${item.id}.`)}</dl></div>
            )))}
          </section>
        );
      })}
    </>
  );
}

/* ---------- Wizard ---------- */
/** What a step's server call can answer: nothing to report, or why the visitor stays (an issue and the form fields it names). */
export type Stop = Saved;
export interface WizardProps {
  flow: FlowKey;
  steps: StepDef[];
  /** Runs when the visitor leaves a step whose answers are valid. A stop keeps them on the step. */
  advance?: (from: number, data: FlowData) => Promise<Stop | null>;
  /** The last step's submission: the server's application, or why it was not accepted. */
  finish: (data: FlowData) => Promise<Stop | Application>;
  /** Save as Draft: the server's draft, or why it could not be saved. */
  saveToServer?: (data: FlowData) => Promise<DraftResult>;
}
export type DraftState = { kind: "saved"; number?: string } | { kind: "failed" } | null;
const isApplication = (value: Stop | Application): value is Application => "number" in value;

/** The step a form field belongs to. */
function stepOf(steps: StepDef[], data: FlowData, key: string): number {
  const at = steps.findIndex((step) => (step.fields?.(data.values) ?? []).some((field) => field.id === key) || (step.lists?.(data.values) ?? []).some((list) => key === list.key || key.startsWith(`${list.key}.`)));
  return at + 1;
}
/** Step position, validation, server calls, draft saving and submission, shared by both wizard designs. */
export function useWizard({ flow, steps, advance, finish, saveToServer }: WizardProps) {
  const { t } = useLocale();
  const data = usePartner()[flow];
  const server = useServer(flow);
  const [params, setParams] = useSearchParams();
  const total = steps.length;
  const current = Math.min(Math.max(1, Number(params.get("step")) || 1), data.reached, total);
  const step = steps[current - 1];
  const last = current === total;
  const [attempted, setAttempted] = useState<number | null>(null);
  const [draft, setDraft] = useState<DraftState>(null);
  const [busy, setBusy] = useState<"next" | "draft" | null>(null);
  const [stop, setStop] = useState<Issue | null>(null);
  const [serverErrors, setServerErrors] = useState<Errors>({});
  const [now, setNow] = useState(() => Date.now());
  const heading = useRef<HTMLHeadingElement>(null);
  const shown = useRef(current);
  const carry = useRef(false);
  const working = useRef(false);
  const errors: Errors = { ...(attempted === current ? stepErrors(step, data, t) : {}), ...serverErrors };
  const wait = Math.max(0, server.cooldownUntil - now);
  useEffect(() => {
    if (shown.current === current) return;
    shown.current = current;
    setDraft(null);
    // A server error that moved the visitor to its step is kept there; any other change of step starts clean.
    if (carry.current) { carry.current = false; return; }
    setStop(null);
    setServerErrors({});
    heading.current?.focus();
  }, [current]);
  // Uploads wait for the application, the saved record and any expiry date: try again whenever the form or the server changes.
  useEffect(() => { if (server.applicationId) pumpUploads(flow, t); }, [flow, t, server.applicationId, server.ids, data.files, data.values, data.lists]);
  useEffect(() => {
    if (server.cooldownUntil <= Date.now()) return undefined;
    const start = window.setTimeout(() => setNow(Date.now()), 0);
    const end = window.setTimeout(() => setNow(Date.now()), server.cooldownUntil - Date.now() + 50);
    return () => { window.clearTimeout(start); window.clearTimeout(end); };
  }, [server.cooldownUntil]);
  const go = (next: number) => setParams(next === 1 ? {} : { step: String(next) });
  const focusFirst = (found: Errors) => window.setTimeout(() => document.getElementById(domId(Object.keys(found)[0]))?.focus(), 60);
  const fail = (number: number, found: Errors) => {
    setAttempted(number);
    if (number !== current) go(number);
    focusFirst(found);
  };
  /** Shows why a server step stopped, on the right field and step. */
  const show = (result: Stop) => {
    const latest = partner.get()[flow];
    setStop(result.issue);
    setServerErrors(result.fields);
    const keys = Object.keys(result.fields);
    if (keys.length) { const at = stepOf(steps, latest, keys[0]); if (at && at !== current) { carry.current = true; setAttempted(at); go(at); } focusFirst(result.fields); }
  };
  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (working.current) return;
    const found = stepErrors(step, data, t);
    if (Object.keys(found).length) { fail(current, found); return; }
    // Moving on or submitting checks every earlier step again, so an edit can't leave something missing behind it.
    for (let index = 0; index < current - 1; index += 1) {
      const missing = stepErrors(steps[index], data, t);
      if (Object.keys(missing).length) { fail(index + 1, missing); return; }
    }
    working.current = true;
    setBusy("next");
    setStop(null);
    setServerErrors({});
    try {
      if (!last) {
        const stopped = advance ? await advance(current, partner.get()[flow]) : null;
        if (stopped) { show(stopped); return; }
        setAttempted(null);
        partner.reach(flow, current + 1);
        go(current + 1);
        return;
      }
      const result = await finish(partner.get()[flow]);
      if (!isApplication(result)) { show(result); return; }
      partner.submit(flow, result);
      setParams({});
    } finally {
      working.current = false;
      setBusy(null);
    }
  };
  const saveDraft = async () => {
    if (working.current || !saveToServer) return;
    working.current = true;
    setBusy("draft");
    setStop(null);
    setServerErrors({});
    setDraft(null);
    try {
      const result = await saveToServer(partner.get()[flow]);
      if (result.issue) { setDraft({ kind: "failed" }); show(result); } else setDraft({ kind: "saved", number: result.number });
    } finally {
      working.current = false;
      setBusy(null);
    }
  };
  return { data, total, current, step, last, errors, draft, busy, stop, wait, heading, go, submit, saveDraft, binding: flowBinding(flow, data.values, data.files) };
}
