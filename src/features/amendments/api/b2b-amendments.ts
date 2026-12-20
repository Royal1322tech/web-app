import { z } from "zod";
import { ApiError, apiRequest } from "@/lib/api/client";
import { isIdempotencyKey } from "@/features/hotels/api/b2b-booking-draft";

/*
 * Booking amendments (backend MOD-01, docs/MOD-01-booking-amendments.md). Prefix /api/v1/b2b, permission
 * bookings.view, 30 requests a minute. Only confirmed RateHawk hotel bookings can start one.
 *
 *   GET  /amendments?page=                              the company's amendments, 20 a page
 *   GET  /bookings/{booking}/amendments?page=           one booking's amendments
 *   POST /bookings/{booking}/amendments                 { requested_changes } + Idempotency-Key: 201, or 200 for an identical replay
 *   GET  /amendments/{amendment}?quotes_page=&history_page=   the amendment, its quotations (20) and history (50)
 *   POST /amendments/{amendment}/actions                { action: accept | reject | cancel | message, version?, message? }
 *
 * The document doesn't spell out the response envelope, so replies are read leniently: the amendment may sit
 * in `data` or at the top level, or under `amendment`, and quotations and history may be a Laravel
 * paginator or a plain list. Malformed items are dropped, never guessed. Approval records consent only: it
 * doesn't authorise payment or confirm anything with the supplier.
 */
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const isAmendmentId = (value: string) => UUID.test(value);
export const REQUESTED_CHANGES_MAX = 5000;
export const MESSAGE_MAX = 5000;

const optionalText = z.string().nullable().optional().catch(null).transform((value) => value ?? null);

const amendmentSchema = z.object({
  id: z.string().regex(UUID),
  booking_id: z.string().regex(UUID),
  requested_changes: z.string(),
  status: z.string().trim().min(1),
  created_at: optionalText,
  updated_at: optionalText,
});
export type Amendment = z.infer<typeof amendmentSchema>;

const quotationSchema = z.object({
  amendment_id: optionalText,
  version: z.number().int().positive(),
  // A decimal string with six fractional digits. Kept as text: it is never added up or converted.
  amount: z.string().regex(/^\d{1,14}(\.\d{1,6})?$/),
  currency: z.string().regex(/^[A-Za-z]{3}$/),
  description: optionalText,
  source: optionalText,
  expires_at: optionalText,
  created_at: optionalText,
});
export type Quotation = z.infer<typeof quotationSchema>;

const historySchema = z.object({
  id: z.union([z.string(), z.number()]).transform(String),
  actor_type: optionalText,
  action: z.string().trim().min(1),
  from_status: optionalText,
  to_status: optionalText,
  message: optionalText,
  quote_version: z.number().int().positive().nullable().optional().catch(null).transform((value) => value ?? null),
  created_at: optionalText,
});
export type AmendmentEvent = z.infer<typeof historySchema>;

export interface Paged<T> { items: T[]; page: number; lastPage: number; total: number }

const num = (fallback: number) => z.number().int().min(0).catch(fallback);
function readPaged<T>(value: unknown, schema: z.ZodType<T>): Paged<T> {
  const list = Array.isArray(value) ? { data: value } : value && typeof value === "object" ? (value as Record<string, unknown>) : { data: [] };
  const rows = Array.isArray(list.data) ? list.data : [];
  const items = rows.flatMap((row) => { const parsed = schema.safeParse(row); return parsed.success ? [parsed.data] : []; });
  return {
    items,
    page: Math.max(1, num(1).parse(list.current_page)),
    lastPage: Math.max(1, num(1).parse(list.last_page)),
    total: num(items.length).parse(list.total),
  };
}

const isObject = (value: unknown): value is Record<string, unknown> => !!value && typeof value === "object" && !Array.isArray(value);
/** The reply's body: `data` when it holds an object, else the reply itself. */
const body = (value: unknown): Record<string, unknown> => {
  if (!isObject(value)) throw new ApiError("invalid_response");
  return isObject(value.data) && !Array.isArray(value.data.data) ? value.data : value;
};
function readAmendment(root: Record<string, unknown>): Amendment {
  return amendmentSchema.parse(isObject(root.amendment) ? root.amendment : root);
}

export function parseAmendmentList(value: unknown): Paged<Amendment> {
  if (!isObject(value) && !Array.isArray(value)) throw new ApiError("invalid_response");
  // A paginator sits at the top level; some envelopes wrap it once more in `data`.
  const paginator = isObject(value) && isObject(value.data) && Array.isArray(value.data.data) ? value.data : value;
  return readPaged(paginator, amendmentSchema);
}

export interface AmendmentDetail {
  amendment: Amendment;
  quotations: Paged<Quotation>;
  history: Paged<AmendmentEvent>;
}
export function parseAmendmentDetail(value: unknown): AmendmentDetail {
  const root = body(value);
  return { amendment: readAmendment(root), quotations: readPaged(root.quotations, quotationSchema), history: readPaged(root.history, historySchema) };
}

type Options = { token: string; signal?: AbortSignal; locale?: "en" | "ar" };
const page = (value: number) => `page=${Math.max(1, Math.floor(value) || 1)}`;
const id = (value: string) => encodeURIComponent(value);

export function listAmendments(pageNumber: number, options: Options): Promise<Paged<Amendment>> {
  return apiRequest(`api/v1/b2b/amendments?${page(pageNumber)}`, { ...options, parse: parseAmendmentList });
}
export function listBookingAmendments(bookingId: string, pageNumber: number, options: Options): Promise<Paged<Amendment>> {
  return apiRequest(`api/v1/b2b/bookings/${id(bookingId)}/amendments?${page(pageNumber)}`, { ...options, parse: parseAmendmentList });
}
export function getAmendment(amendmentId: string, pages: { quotes: number; history: number }, options: Options): Promise<AmendmentDetail> {
  const params = new URLSearchParams({ quotes_page: String(Math.max(1, pages.quotes)), history_page: String(Math.max(1, pages.history)) });
  return apiRequest(`api/v1/b2b/amendments/${id(amendmentId)}?${params}`, { ...options, parse: parseAmendmentDetail });
}

/** Sends the request. The same key and the same text must be sent again after an uncertain outcome: the server replays it. */
export function createAmendment(bookingId: string, requestedChanges: string, idempotencyKey: string, options: Options): Promise<Amendment> {
  const text = requestedChanges.trim();
  if (!isIdempotencyKey(idempotencyKey) || !text || text.length > REQUESTED_CHANGES_MAX) return Promise.reject(new ApiError("validation"));
  return apiRequest(`api/v1/b2b/bookings/${id(bookingId)}/amendments`, {
    method: "POST",
    body: { requested_changes: text },
    headers: { "Idempotency-Key": idempotencyKey },
    ...options,
    parse: (value) => readAmendment(body(value)),
  });
}

export type AmendmentAction =
  | { action: "accept" | "reject"; version: number; message?: string }
  | { action: "cancel"; message?: string }
  | { action: "message"; message: string };

export function sendAmendmentAction(amendmentId: string, action: AmendmentAction, options: Options): Promise<Amendment> {
  const message = action.message?.trim();
  if (action.action === "message" && !message) return Promise.reject(new ApiError("validation"));
  if (message && message.length > MESSAGE_MAX) return Promise.reject(new ApiError("validation"));
  return apiRequest(`api/v1/b2b/amendments/${id(amendmentId)}/actions`, {
    method: "POST",
    body: { action: action.action, ...("version" in action ? { version: action.version } : {}), ...(message ? { message } : {}) },
    ...options,
    parse: (value) => readAmendment(body(value)),
  });
}

export type AmendmentFailure = "signed_out" | "forbidden" | "not_found" | "conflict" | "validation" | "rate_limited" | "network" | "unavailable";
export function classifyAmendmentError(error: unknown): AmendmentFailure {
  if (!(error instanceof ApiError)) return "unavailable";
  if (error.kind === "unauthorized") return "signed_out";
  if (error.kind === "forbidden") return "forbidden";
  if (error.kind === "rate_limited") return "rate_limited";
  if (error.kind === "validation") return "validation";
  if (error.kind === "network" || error.kind === "timeout") return "network";
  if (error.status === 404) return "not_found";
  if (error.status === 409) return "conflict";
  return "unavailable";
}
/**
 * After a failed send, whether the server may have done it. Only a definitive answer (401, 403, 404, 409,
 * 422) settles it; a lost connection, a timeout, a 429 or a 5xx leaves it unknown, so the creation key is
 * kept for the same retry and an action is checked by reading the amendment again.
 */
export function isDefinitiveFailure(error: unknown): boolean {
  return error instanceof ApiError && [401, 403, 404, 409, 422].includes(error.status ?? 0);
}
