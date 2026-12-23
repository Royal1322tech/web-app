import { useSyncExternalStore } from "react";
import type { Application, FlowData, FlowKey, Item, UploadedFile, Values } from "./types";

/*
 * Partner registrations exist only in this browser tab: nothing is sent anywhere. Everything lives in
 * memory. "Save as draft" copies non-personal answers to sessionStorage; names, contact details,
 * addresses, documents, photos, identity, licence and bank details are never written to any browser storage.
 */
const DRAFT = "royal-vacation.partner-draft.v2";
const APPS = "royal-vacation.partner-applications.v1";
const emptyFlow = (): FlowData => ({ values: {}, files: {}, lists: {}, reached: 1 });
type State = Record<FlowKey, FlowData> & { applications: Application[] };

function read<T>(key: string): T | null {
  try { return JSON.parse(sessionStorage.getItem(key) ?? "null") as T | null; } catch { return null; }
}
// The first draft format could hold names and contact details: remove it.
try { sessionStorage.removeItem("royal-vacation.partner-draft.v1"); } catch { /* storage blocked */ }
function initial(): State {
  const draft = typeof sessionStorage === "undefined" ? null : read<Partial<Record<FlowKey, Pick<FlowData, "values" | "lists">>>>(DRAFT);
  const flow = (key: FlowKey) => ({ ...emptyFlow(), ...(draft?.[key] ?? {}) });
  const applications = typeof sessionStorage === "undefined" ? null : read<Application[]>(APPS);
  return { agency: flow("agency"), owner: flow("owner"), applications: Array.isArray(applications) ? applications : [] };
}
let state = initial();
const listeners = new Set<() => void>();
function emit(next: State) { state = next; listeners.forEach((listener) => listener()); }
const patch = (flow: FlowKey, change: (data: FlowData) => Partial<FlowData>) => emit({ ...state, [flow]: { ...state[flow], ...change(state[flow]) } });
const revoke = (files: UploadedFile[]) => files.forEach((file) => URL.revokeObjectURL(file.url));

export const partner = {
  get: () => state,
  setValue: (flow: FlowKey, id: string, value: string) => patch(flow, (data) => ({ values: { ...data.values, [id]: value } })),
  setFiles: (flow: FlowKey, id: string, files: UploadedFile[]) => patch(flow, (data) => {
    revoke((data.files[id] ?? []).filter((old) => !files.some((file) => file.id === old.id)));
    return { files: { ...data.files, [id]: files } };
  }),
  addItem: (flow: FlowKey, list: string, item: Item) => patch(flow, (data) => ({ lists: { ...data.lists, [list]: [...(data.lists[list] ?? []), item] } })),
  /** Adds the item, or replaces the one with the same id. */
  putItem: (flow: FlowKey, list: string, item: Item) => patch(flow, (data) => {
    const items = data.lists[list] ?? [];
    return { lists: { ...data.lists, [list]: items.some((old) => old.id === item.id) ? items.map((old) => (old.id === item.id ? item : old)) : [...items, item] } };
  }),
  setItem: (flow: FlowKey, list: string, id: string, key: string, value: string) => patch(flow, (data) => ({ lists: { ...data.lists, [list]: (data.lists[list] ?? []).map((item) => (item.id === id ? { ...item, [key]: value } : item)) } })),
  removeItem: (flow: FlowKey, list: string, id: string) => patch(flow, (data) => {
    const prefix = `${list}.${id}.`;
    const files = Object.fromEntries(Object.entries(data.files).filter(([key, value]) => { if (key.startsWith(prefix)) { revoke(value); return false; } return true; }));
    return { files, lists: { ...data.lists, [list]: (data.lists[list] ?? []).filter((item) => item.id !== id) } };
  }),
  reach: (flow: FlowKey, step: number) => patch(flow, (data) => ({ reached: Math.max(data.reached, step) })),
  /** `keep` lists the answers that may be written; anything else stays in memory only. */
  saveDraft(flow: FlowKey, keep: { values: Values; lists: Record<string, Item[]> }) {
    try {
      const all = read<Record<string, unknown>>(DRAFT) ?? {};
      sessionStorage.setItem(DRAFT, JSON.stringify({ ...all, [flow]: keep }));
      return true;
    } catch { return false; }
  },
  /** Records the application and drops the finished form's documents and draft from this tab. */
  submit(flow: FlowKey, application: Application) {
    const applications = [application, ...state.applications];
    try {
      sessionStorage.setItem(APPS, JSON.stringify(applications));
      const all = read<Record<string, unknown>>(DRAFT) ?? {};
      delete all[flow];
      sessionStorage.setItem(DRAFT, JSON.stringify(all));
    } catch { /* storage blocked: the record stays in memory */ }
    Object.values(state[flow].files).forEach(revoke);
    emit({ ...state, applications, [flow]: { ...emptyFlow(), submittedId: application.id } });
  },
  /** Marks a registration finished while keeping its answers, so the next flow can use them. */
  complete: (flow: FlowKey, mark: string | undefined) => patch(flow, () => ({ submittedId: mark })),
  reset: (flow: FlowKey) => { Object.values(state[flow].files).forEach(revoke); emit({ ...state, [flow]: emptyFlow() }); },
};
export function usePartner(): State {
  return useSyncExternalStore((listener) => { listeners.add(listener); return () => listeners.delete(listener); }, () => state, () => state);
}
