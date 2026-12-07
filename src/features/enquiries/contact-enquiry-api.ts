import { z } from "zod";
import { ApiError, apiRequest } from "@/lib/api/client";

/*
 * POST /api/v1/contact-enquiries (docs/contact-enquiries-api.md). Public: no token is sent, so an
 * expired session can never sign a visitor out from this form.
 * - Header Idempotency-Key: 16–128 of [A-Za-z0-9_-]; one random key per enquiry, kept for retries of
 *   the same payload. Same key + same normalised payload → 200 replay (same reference); same key +
 *   different payload → 409.
 * - Body: name (2–100), email (≤254), subject (3–160), message (10–2000); optional phone (5–35),
 *   country (two-letter code), company (≤160). Blank optional fields are left out.
 * - 201/200 { reference, status: "received", message }. "received" means stored for Royal review only:
 *   no email delivery or reply is implied.
 * - 422 errors.<field> (errors.idempotency_key for the header), 409 key conflict, 429 (5 a minute per IP,
 *   Retry-After), 503 storage not confirmed (retry the same payload and key).
 */
export const CONTACT_LIMITS = { name: [2, 100], email: [3, 254], phone: [5, 35], company: [0, 160], subject: [3, 160], message: [10, 2000] } as const;

export interface ContactEnquiryBody {
  name: string;
  email: string;
  subject: string;
  message: string;
  phone?: string;
  country?: string;
  company?: string;
}

const receiptSchema = z.object({ reference: z.string().trim().min(1).max(200), status: z.string().optional() });
export type ContactEnquiryReceipt = { reference: string };

const IDEMPOTENCY_KEY = /^[A-Za-z0-9_-]{16,128}$/;
export function newEnquiryKey(): string {
  const key = typeof crypto.randomUUID === "function" ? crypto.randomUUID() : Array.from(crypto.getRandomValues(new Uint8Array(16)), (byte) => byte.toString(16).padStart(2, "0")).join("");
  return `contact_${key}`;
}

export function submitContactEnquiry(body: ContactEnquiryBody, idempotencyKey: string, options: { locale: "en" | "ar"; signal?: AbortSignal }): Promise<ContactEnquiryReceipt> {
  if (!IDEMPOTENCY_KEY.test(idempotencyKey)) return Promise.reject(new ApiError("validation"));
  return apiRequest("api/v1/contact-enquiries", {
    method: "POST",
    body,
    headers: { "Idempotency-Key": idempotencyKey },
    timeoutMs: 30000,
    ...options,
    parse: (value) => ({ reference: receiptSchema.parse(value).reference }),
  });
}

export type ContactFailure = "validation" | "conflict" | "rate_limited" | "unavailable" | "network" | "unexpected";
export function classifyContactError(error: unknown): ContactFailure {
  if (!(error instanceof ApiError)) return "unexpected";
  // A reply that couldn't be read may still mean the enquiry was stored: retrying the same key is safe.
  if (error.kind === "network" || error.kind === "timeout" || error.kind === "invalid_response") return "network";
  if (error.status === 422 || error.kind === "validation") return "validation";
  if (error.status === 409) return "conflict";
  if (error.status === 429) return "rate_limited";
  if ((error.status ?? 0) >= 500) return "unavailable";
  return "unexpected";
}
/** The same payload and key can be sent again safely after these. */
export const isRetryableContactFailure = (failure: ContactFailure) => failure === "network" || failure === "unavailable" || failure === "rate_limited";
