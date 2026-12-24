import { apiRequest } from "@/lib/api/client";
import { applicationReply, optionsSchema, type ApplicationReply, type TransportationOptions } from "./schemas";

/* One function per documented endpoint. The application token goes in `scopedToken`, never in the B2B session. */
const base = "api/v1/transportation";
const UPLOAD_TIMEOUT_MS = 120000;

export type PartnerType = "individual" | "company";
export interface Call { token: string; signal?: AbortSignal }
type Body = Record<string, unknown>;

const write = (call: Call, path: string, method: "POST" | "PUT" | "DELETE", body?: Body | FormData, timeoutMs?: number): Promise<ApplicationReply> =>
  apiRequest(`${base}/${path}`, { method, body, scopedToken: call.token, signal: call.signal, timeoutMs, parse: (data) => applicationReply.parse(data) });

export const getOptions = (country: string, partnerType: PartnerType, signal?: AbortSignal): Promise<TransportationOptions> =>
  apiRequest(`${base}/options?country_code=${encodeURIComponent(country)}&partner_type=${partnerType}`, { signal, parse: (data) => optionsSchema.parse(data) });

/** Public. Returns the application token once: the caller keeps it in memory only. */
export const createApplication = (body: Body, signal?: AbortSignal): Promise<ApplicationReply> =>
  apiRequest(`${base}/applications`, { method: "POST", body, signal, parse: (data) => applicationReply.parse(data) });

export const getApplication = (id: string, call: Call): Promise<ApplicationReply> =>
  apiRequest(`${base}/applications/${encodeURIComponent(id)}`, { scopedToken: call.token, signal: call.signal, parse: (data) => applicationReply.parse(data) });

const app = (id: string) => `applications/${encodeURIComponent(id)}`;
export const updatePartner = (id: string, body: Body, call: Call) => write(call, `${app(id)}/partner`, "PUT", body);
export const addVehicle = (id: string, body: Body, call: Call) => write(call, `${app(id)}/vehicles`, "POST", body);
export const updateVehicle = (id: string, vehicleId: string, body: Body, call: Call) => write(call, `${app(id)}/vehicles/${encodeURIComponent(vehicleId)}`, "PUT", body);
export const addDriver = (id: string, body: Body, call: Call) => write(call, `${app(id)}/drivers`, "POST", body);
export const updateDriver = (id: string, driverId: string, body: Body, call: Call) => write(call, `${app(id)}/drivers/${encodeURIComponent(driverId)}`, "PUT", body);
export const uploadDocument = (id: string, form: FormData, call: Call) => write(call, `${app(id)}/documents`, "POST", form, UPLOAD_TIMEOUT_MS);
export const createAssignment = (id: string, vehicleId: string, driverId: string, call: Call) => write(call, `${app(id)}/assignments`, "POST", { vehicle_id: vehicleId, driver_id: driverId });
export const deleteAssignment = (id: string, assignmentId: string, call: Call) => write(call, `${app(id)}/assignments/${encodeURIComponent(assignmentId)}`, "DELETE");
export const submitApplication = (id: string, call: Call) => write(call, `${app(id)}/submit`, "POST", {});
