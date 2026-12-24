import { useEffect, useSyncExternalStore } from "react";
import { ApiError } from "@/lib/api/client";
import { getOptions, type PartnerType } from "./api";
import type { TransportationOptions } from "./schemas";

/*
 * Options and document rules come from the server per country and partner type. Nothing here is a
 * default policy: until they load, the registration shows no document rules or categories.
 */
export interface OptionsState { status: "idle" | "loading" | "ready" | "unavailable" | "error"; options?: TransportationOptions }
const idle: OptionsState = { status: "idle" };
const states = new Map<string, OptionsState>();
const requests = new Map<string, AbortController>();
const listeners = new Set<() => void>();
let active = "";
let version = 0;
const keyOf = (type: PartnerType, country: string) => `${type}:${country.toUpperCase()}`;
const emit = () => { version += 1; listeners.forEach((listener) => listener()); };
const put = (key: string, state: OptionsState) => { states.set(key, state); emit(); };

function load(type: PartnerType, country: string, force = false) {
  const key = keyOf(type, country);
  const current = states.get(key);
  if (!force && current && current.status !== "error") return;
  requests.get(key)?.abort();
  const controller = new AbortController();
  requests.set(key, controller);
  put(key, { status: "loading", options: current?.options });
  getOptions(country.toUpperCase(), type, controller.signal).then(
    (options) => { if (!controller.signal.aborted) put(key, { status: "ready", options }); },
    (error: unknown) => { if (!controller.signal.aborted) put(key, { status: error instanceof ApiError && error.kind === "unavailable" ? "unavailable" : "error" }); },
  );
}

export const transportationOptions = {
  /** Selects the options the field definitions read; the one open registration is the only reader. */
  activate(type: PartnerType, country: string) { if (country) load(type, country); },
  /** Plain assignment, safe during render: it only decides which cached options the field definitions read. */
  select(type: PartnerType, country: string) { active = country ? keyOf(type, country) : ""; },
  current: (): TransportationOptions | undefined => (active ? states.get(active)?.options : undefined),
  reload(type: PartnerType, country: string) { load(type, country, true); },
  /** Test and sign-out hook. */
  clear() { requests.forEach((controller) => controller.abort()); requests.clear(); states.clear(); active = ""; emit(); },
};

export function useOptions(type: PartnerType, country: string): OptionsState & { retry: () => void } {
  const key = country ? keyOf(type, country) : "";
  useSyncExternalStore((listener) => { listeners.add(listener); return () => listeners.delete(listener); }, () => version, () => version);
  transportationOptions.select(type, country);
  useEffect(() => { transportationOptions.activate(type, country); }, [type, country]);
  return { ...(key ? states.get(key) ?? idle : idle), retry: () => transportationOptions.reload(type, country) };
}

export type Availability = "unknown" | "loading" | "ready" | "policy" | "unavailable" | "error";
/** Whether this country and partner type can be registered right now (non-hook read of the cache). */
export function availability(type: PartnerType, country: string): Availability {
  const state = country ? states.get(keyOf(type, country)) : undefined;
  if (!state || state.status === "idle") return "unknown";
  if (state.status === "ready") return state.options?.policy_configured ? "ready" : "policy";
  return state.status;
}
export const requiredDocument = (options: TransportationOptions | undefined, subject: string, type: string) => options?.required_documents.find((item) => item.subject_type === subject && item.document_type === type);
