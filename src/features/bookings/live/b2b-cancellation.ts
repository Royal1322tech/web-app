import { z } from "zod";
import { ApiError, apiRequest } from "@/lib/api/client";

/*
 * Hotel booking cancellation and refund workflow (backend PR #40, docs/b2b-cancellation-api.md at
 * 8f83910). Permission bookings.view for policy/preview/status, bookings.cancel to submit. All replies
 * use the `data` envelope and integer minor units. The backend is the sole source of refund amounts,
 * refundability, approval and the Royal cancellation deadline; nothing here is computed.
 * - GET  /b2b/bookings/{booking}/cancellation-policy
 * - POST /b2b/bookings/{booking}/cancellation-preview  → fresh terms and a single-use preview_token
 * - POST /b2b/bookings/{booking}/cancel  { reason, preview_token, accept_cancellation_terms,
 *   accept_non_refundable? } → 202 with the request below. 409 = the terms changed: preview again and
 *   collect renewed acceptance; 422 invalid input; 503 terms couldn't be verified (preview again).
 *   A request in `awaiting_acceptance` is completed by the same call, which records the renewed acceptance.
 * - GET  /b2b/bookings/{booking}/cancellation-status  → data: null | request
 * Request: id, status (pending_admin | awaiting_acceptance | pending_supplier | rejected | cancelled |
 * historical), refund_status (pending | pending_review | not_required | full_approved | partial_approved |
 * rejected | processing | completed | failed | historical), type, currency, created_at, completed_at,
 * free_cancellation_until, estimated_charge_cents, estimated_refund_cents, approved_refund_cents,
 * settled_refund_cents, refund_cents (historical; the approved amount on the reviewed workflow),
 * refund_destination (agency_wallet). Unknown status values fall back safely: never success.
 */
export const cancellationPolicyTypes = ["free_cancellation", "conditional", "partial_refund", "non_refundable", "unavailable"] as const;
export type CancellationPolicyType = (typeof cancellationPolicyTypes)[number];

const text = z.string().nullable().optional().catch(null).transform((value) => value ?? null);
/** Integer cents, or null — never defaulted to 0 (a null amount is "not supplied", not "free"). */
const cents = z.number().int().nullable().optional().catch(null).transform((value) => value ?? null);

export const policySchema = z.object({
  verified: z.boolean().catch(false),
  free_cancellation_until: text,
  timezone: text,
  type: z.string().catch("unavailable"),
  is_refundable: z.boolean().nullable().optional().catch(null).transform((value) => value ?? null),
  message: text,
  booking_status: text,
  currency: text,
  paid_cents: cents,
  estimated_cancellation_charge_cents: cents,
  estimated_refund_cents: cents,
  can_request_cancellation: z.boolean().catch(false),
  /** Royal reviews the amount before any refund; the terms say so. */
  requires_admin_approval: z.boolean().catch(false),
  preview_token: text,
});
export type CancellationPolicy = z.infer<typeof policySchema>;

const cancellationRequestSchema = z.object({
  id: z.string().min(1),
  status: z.string().min(1),
  type: text,
  currency: text,
  created_at: text,
  completed_at: text,
  free_cancellation_until: text,
  refund_status: text,
  /** Historical amount; on the reviewed workflow it equals the approved amount. */
  refund_cents: cents,
  estimated_charge_cents: cents,
  estimated_refund_cents: cents,
  approved_refund_cents: cents,
  settled_refund_cents: cents,
  refund_destination: text,
});
export type CancellationStatus = z.infer<typeof cancellationRequestSchema>;
/** The 202 reply is the same request. */
export type CancellationResult = CancellationStatus;
const cancelResultSchema = cancellationRequestSchema;
const cancellationStatusSchema = cancellationRequestSchema;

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

type T = (en: string, ar: string) => string;
const titleCase = (value: string, t: T) => t(value.replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase()), value);

/** The cancellation request's own status (independent of the booking and of the refund). */
export function cancellationStatusLabel(value: string | null, t: T): string {
  if (!value) return t("Not available", "غير متاح");
  const known: Record<string, [string, string]> = {
    pending_admin: ["Pending Royal approval", "بانتظار موافقة رويال"],
    awaiting_acceptance: ["Updated terms need your acceptance", "الشروط المحدّثة بانتظار موافقتك"],
    pending_supplier: ["Pending supplier confirmation", "بانتظار تأكيد المورد"],
    cancelled: ["Cancelled", "ملغى"],
    rejected: ["Cancellation rejected", "رُفض الإلغاء"],
    // Earlier workflow values.
    pending: ["Pending supplier confirmation", "بانتظار تأكيد المورد"],
    processing: ["Pending supplier confirmation", "بانتظار تأكيد المورد"],
    manual_review: ["Manual review", "مراجعة يدوية"],
    completed: ["Cancelled", "ملغى"],
    refunded: ["Cancelled", "ملغى"],
    failed: ["Failed", "فشل"],
  };
  return known[value] ? t(...known[value]) : titleCase(value, t);
}

/** The refund's own status. "Completed" is worded only for the backend's `completed` (or the earlier `refunded`). */
export function refundStatusLabel(value: string | null, t: T): string {
  if (!value) return t("Not available", "غير متاح");
  const known: Record<string, [string, string]> = {
    pending: ["Refund pending", "الاسترداد معلّق"],
    pending_review: ["Refund under Royal review", "الاسترداد قيد مراجعة رويال"],
    not_required: ["No refund due", "لا يوجد استرداد مستحق"],
    full_approved: ["Full refund approved", "تمت الموافقة على استرداد كامل"],
    partial_approved: ["Partial refund approved", "تمت الموافقة على استرداد جزئي"],
    rejected: ["Refund rejected", "رُفض الاسترداد"],
    processing: ["Refund processing", "الاسترداد قيد المعالجة"],
    completed: ["Refund completed", "اكتمل الاسترداد"],
    failed: ["Refund failed", "فشل الاسترداد"],
    // Earlier workflow values.
    refunded: ["Refund completed", "اكتمل الاسترداد"],
    none: ["No refund due", "لا يوجد استرداد مستحق"],
    manual_review: ["Refund under Royal review", "الاسترداد قيد مراجعة رويال"],
  };
  return known[value] ? t(...known[value]) : titleCase(value, t);
}

const FAILED = ["failed", "rejected"];
const REFUND_DONE = ["completed", "refunded"];
/** The refund reached the company wallet (the backend says so; nothing else counts). */
export const isRefundSettled = (value: string | null) => value !== null && REFUND_DONE.includes(value);
/** Statuses that polling can't change: the outcome, or waiting for the customer rather than the backend. */
export const isCancellationTerminalStatus = (value: string | null) => value === "cancelled" || value === "awaiting_acceptance" || value === "manual_review" || value === "completed" || value === "refunded" || (value !== null && FAILED.includes(value));
/** The refund side may still be moving after cancellation itself is settled. */
export const isRefundTerminal = (value: string | null) => value === null || ["completed", "refunded", "not_required", "none", ...FAILED].includes(value);
/** Both the cancellation and its refund have reached a state polling can't change. */
export const isCancellationSettled = (request: Pick<CancellationStatus, "status" | "refund_status">) =>
  // Waiting for the customer, or a rejection (no refund follows), can't be moved by polling whatever the refund says.
  request.status === "awaiting_acceptance" || request.status === "rejected" || (isCancellationTerminalStatus(request.status) && isRefundTerminal(request.refund_status));

export type CancellationTone = "success" | "pending" | "failed";
/** How a cancellation status is styled; unknown values stay neutral-pending, never success. */
export function cancellationTone(value: string | null): CancellationTone {
  if (value === null) return "pending";
  if (FAILED.includes(value)) return "failed";
  return ["cancelled", "completed", "refunded", "not_required", "none"].includes(value) ? "success" : "pending";
}
/** The same for a refund status: approved is not settled, so it stays pending until `completed`. */
export function refundTone(value: string | null): CancellationTone {
  if (value === null) return "pending";
  if (FAILED.includes(value)) return "failed";
  return ["completed", "refunded", "not_required", "none"].includes(value) ? "success" : "pending";
}
