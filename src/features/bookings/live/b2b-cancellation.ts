import { z } from "zod";
import { ApiError, apiRequest } from "@/lib/api/client";

/*
 * Hotel booking cancellation (new backend contract, undocumented release). Permission bookings.view
 * for policy/preview/status, bookings.cancel to submit. The backend is the sole source of refund
 * amounts, refundability and cancellation deadlines; nothing here is computed on the frontend.
 * - GET  /b2b/bookings/{booking}/cancellation-policy
 * - POST /b2b/bookings/{booking}/cancellation-preview  → a fresh, single-use preview_token
 * - POST /b2b/bookings/{booking}/cancel  { reason, preview_token, accept_cancellation_terms,
 *   accept_non_refundable? } → 202 { id, status, refund_status, refund_cents }
 * - GET  /b2b/bookings/{booking}/cancellation-status  → data: null | { id, status, created_at,
 *   completed_at, refund_status, refund_cents }
 * The exact status/refund_status enum values aren't documented; unknown values fall back safely
 * rather than being guessed or treated as a terminal/successful state.
 */
export const cancellationPolicyTypes = ["free_cancellation", "non_refundable", "unavailable"] as const;
export type CancellationPolicyType = (typeof cancellationPolicyTypes)[number];

const text = z.string().nullable().optional().catch(null).transform((value) => value ?? null);
/** Integer cents, or null — never defaulted to 0 (a null amount is "not supplied", not "free"). */
const cents = z.number().int().nullable().optional().catch(null).transform((value) => value ?? null);

const policySchema = z.object({
  verified: z.boolean().catch(false),
  free_cancellation_until: text,
  timezone: text,
  type: z.string().catch("unavailable"),
  is_refundable: z.boolean().nullable().optional().catch(null).transform((value) => value ?? null),
  message: text,
  booking_status: text,
  currency: text,
  paid_cents: cents,
  estimated_refund_cents: cents,
  can_request_cancellation: z.boolean().catch(false),
  preview_token: text,
});
export type CancellationPolicy = z.infer<typeof policySchema>;

const cancelResultSchema = z.object({
  id: z.string().min(1),
  status: z.string().min(1),
  refund_status: text,
  refund_cents: cents,
});
export type CancellationResult = z.infer<typeof cancelResultSchema>;

const cancellationStatusSchema = z.object({
  id: z.string().min(1),
  status: z.string().min(1),
  created_at: text,
  completed_at: text,
  refund_status: text,
  refund_cents: cents,
});
export type CancellationStatus = z.infer<typeof cancellationStatusSchema>;

/**
 * Every cancellation reply is wrapped as `{ data: … }` (the policy, the preview, the 202 result, and
 * the status, which is `{ data: null }` when no cancellation request exists). A bare body is still
 * accepted. Parsing the wrapper itself was the root cause of "Cancellation isn't available": every
 * policy field fell back to its default, so `can_request_cancellation` read false.
 */
export const unwrapData = (value: unknown): unknown => (value !== null && typeof value === "object" && !Array.isArray(value) && "data" in value ? (value as { data: unknown }).data : value);

type Options = { token: string; signal?: AbortSignal; locale?: "en" | "ar" };
const path = (bookingId: string, action: string) => `api/v1/b2b/bookings/${encodeURIComponent(bookingId)}/${action}`;

export function getCancellationPolicy(bookingId: string, options: Options): Promise<CancellationPolicy> {
  return apiRequest(path(bookingId, "cancellation-policy"), { ...options, parse: (value) => policySchema.parse(unwrapData(value)) });
}

export function previewCancellation(bookingId: string, options: Options): Promise<CancellationPolicy> {
  return apiRequest(path(bookingId, "cancellation-preview"), { method: "POST", ...options, parse: (value) => policySchema.parse(unwrapData(value)) });
}

export function getCancellationStatus(bookingId: string, options: Options): Promise<CancellationStatus | null> {
  return apiRequest(path(bookingId, "cancellation-status"), {
    ...options,
    parse: (value) => { const data = unwrapData(value); return data === null || data === undefined ? null : cancellationStatusSchema.parse(data); },
  });
}

export interface CancelBody {
  reason: string;
  preview_token: string;
  accept_cancellation_terms: true;
  /** Required (and only sent) for a non-refundable booking. */
  accept_non_refundable?: true;
}

export function submitCancellation(bookingId: string, body: CancelBody, idempotencyKey: string, options: Options): Promise<CancellationResult> {
  return apiRequest(path(bookingId, "cancel"), {
    method: "POST",
    body,
    headers: { "Idempotency-Key": idempotencyKey },
    timeoutMs: 30000,
    ...options,
    parse: (value) => cancelResultSchema.parse(unwrapData(value)),
  });
}

/** A new key per submission attempt: 16 random hex bytes, prefixed. */
export function cancellationIdempotencyKey(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return `cancel_${Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("")}`;
}

export type CancellationFailure = "signed_out" | "forbidden" | "not_found" | "conflict" | "validation" | "rate_limited" | "network" | "unavailable";
export function classifyCancellationError(error: unknown): CancellationFailure {
  if (!(error instanceof ApiError)) return "unavailable";
  if (error.kind === "network" || error.kind === "timeout") return "network";
  if (error.status === 401) return "signed_out";
  if (error.status === 403) return "forbidden";
  if (error.status === 404) return "not_found";
  if (error.status === 409) return "conflict";
  if (error.status === 422) return "validation";
  if (error.status === 429) return "rate_limited";
  return "unavailable";
}
/** Safe to resend the exact same submission (same key); nothing could have been created. */
export const isRetryableCancellationFailure = (failure: CancellationFailure) => failure === "network" || failure === "rate_limited" || failure === "unavailable";

/** The cents amount as a plain decimal string for the existing money formatter (never a computed value). */
export const centsToAmount = (value: number | null) => (value === null ? null : (value / 100).toFixed(2));

/** A readable label for a status value the backend hasn't documented yet: title-cased, never invented. */
export function cancellationStatusLabel(value: string | null, t: (en: string, ar: string) => string): string {
  if (!value) return t("Not available", "غير متاح");
  const known: Record<string, [string, string]> = {
    pending: ["Pending supplier confirmation", "بانتظار تأكيد المورد"],
    pending_supplier: ["Pending supplier confirmation", "بانتظار تأكيد المورد"],
    processing: ["Pending supplier confirmation", "بانتظار تأكيد المورد"],
    cancelled: ["Cancelled", "ملغى"],
    manual_review: ["Manual review", "مراجعة يدوية"],
    completed: ["Refund completed", "اكتمل الاسترداد"],
    refunded: ["Refund completed", "اكتمل الاسترداد"],
    not_required: ["Refund not required", "لا يلزم استرداد"],
    none: ["Refund not required", "لا يلزم استرداد"],
    failed: ["Failed", "فشل"],
    rejected: ["Rejected", "مرفوض"],
  };
  return known[value] ? t(...known[value]) : t(value.replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase()), value);
}

const FAILED = ["failed", "rejected"];
/** Statuses that mean no further polling can change the outcome (a failure is final until someone acts). */
export const isCancellationTerminalStatus = (value: string | null) => value === "cancelled" || value === "manual_review" || value === "completed" || value === "refunded" || (value !== null && FAILED.includes(value));
/** The refund side may still be moving after cancellation itself is settled. */
export const isRefundTerminal = (value: string | null) => value === null || ["completed", "refunded", "not_required", "none", ...FAILED].includes(value);
/** Both the cancellation and its refund have reached a state polling can't change. */
export const isCancellationSettled = (request: Pick<CancellationStatus, "status" | "refund_status">) => isCancellationTerminalStatus(request.status) && isRefundTerminal(request.refund_status);

export type CancellationTone = "success" | "pending" | "failed";
/** How a status value is styled; unknown values stay neutral-pending, never success. */
export function cancellationTone(value: string | null): CancellationTone {
  if (value === null) return "pending";
  if (FAILED.includes(value)) return "failed";
  return ["cancelled", "completed", "refunded", "not_required", "none"].includes(value) ? "success" : "pending";
}
