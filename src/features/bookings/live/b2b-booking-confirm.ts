import { z } from "zod";
import { ApiError, apiRequest } from "@/lib/api/client";
import { checkoutField, type Checkout } from "@/features/finance/currency-checkout";

/*
 * Booking confirmation and status (API release 2026-11-25, backend 4fddcfe). USD only; sandbox only.
 *
 * POST /api/v1/b2b/bookings/{booking}/confirm  { accept_price: true }
 *   Permission bookings.create, 5 a minute. Charges the company wallet and asks the supplier to finish.
 *   The backend deducts the full Customer Selling Price (owner, 2026-12-20); the debit is the backend's alone. HTTP 200 doesn't mean confirmed: read
 *   `status` and `confirmation_state`. Calling it again for a processing or finish_unknown attempt
 *   reconciles that same attempt (it doesn't start another one).
 *   422 errors.wallet: not enough wallet funds. 409: already confirming, or a legacy draft without
 *   the context to confirm. 410: the prebook expired. 403: confirmation disabled (sandbox Finish off)
 *   or no permission. 503 code BOOKING_CONTACT_CONFIGURATION_UNAVAILABLE: a Royal configuration problem,
 *   not an unknown supplier outcome.
 * GET /api/v1/b2b/bookings/{booking}/status
 *   Permission bookings.view, 30 a minute. Reads the state only; it doesn't reconcile.
 * Both return { booking_id, status, confirmation_state, confirmed_at, payment }.
 *
 * Backend ETG-01 (royal-travel-backend PR 72): while the supplier outcome is unresolved the state is
 * `processing` or `finish_unknown`; after a definitive supplier failure it is `failure_received` until the
 * local settlement finishes, then `failed` (with status `failed`). A confirm that can't finish answers 409
 * with the current state in its body: the screen reads the status instead of trusting that body or
 * sending the confirmation again.
 */
export const confirmationStates = ["prepared", "form_ready", "form_unknown", "finish_unknown", "processing", "failure_received", "failed", "confirmed", "abandoned"] as const;
export type ConfirmationState = (typeof confirmationStates)[number];

const optionalText = z.string().nullable().optional().catch(null).transform((value) => value ?? null);
const flag = z.boolean().optional().catch(false).transform((value) => value ?? false);
/*
 * The `payment` object (docs/deferred-booking-payment-client-handoff.md). Only what the messages need is
 * read: `payment.amount_minor` is deliberately not parsed (the amounts shown come from `checkout`, the customer
 * price), so a confirmation screen can't show the agency price by accident.
 */
export const paymentSchema = z.object({
  mode: optionalText,
  status: optionalText,
  deadline_at: optionalText,
  paid_at: optionalText,
  under_review: flag,
  // Pay Later: the booking can be paid now (confirmed, inside its deadline). The backend decides, never the screen.
  can_pay: flag,
  cancellation_state: optionalText,
  documents: z.object({ invoice_available: flag, voucher_available: flag }).nullable().optional().catch(null).transform((value) => value ?? { invoice_available: false, voucher_available: false }),
});
export type BookingPayment = Omit<z.infer<typeof paymentSchema>, "can_pay"> & { can_pay?: boolean };

const stateSchema = z.object({
  booking_id: z.string().min(1),
  status: z.string().min(1),
  confirmation_state: z.string().nullable().optional().catch(null).transform((value) => value ?? null),
  confirmed_at: z.string().nullable().optional().catch(null).transform((value) => value ?? null),
  // Absent on older replies and on offline bookings; a malformed object counts as absent.
  payment: paymentSchema.nullable().optional().catch(null).transform((value) => value ?? null),
  // The settlement (selected currency and USD wallet charge); absent on drafts made before multi-currency.
  checkout: checkoutField,
});
export type BookingConfirmation = Omit<z.infer<typeof stateSchema>, "payment" | "checkout"> & { payment?: BookingPayment | null; checkout?: Checkout | null };

type Options = { token: string; signal?: AbortSignal; locale?: "en" | "ar" };

export function confirmBooking(bookingId: string, options: Options): Promise<BookingConfirmation> {
  return apiRequest(`api/v1/b2b/bookings/${encodeURIComponent(bookingId)}/confirm`, {
    method: "POST",
    body: { accept_price: true },
    // The supplier may take a while; a timeout leaves the outcome unknown, never "failed".
    timeoutMs: 90000,
    ...options,
    parse: (value) => stateSchema.parse(value),
  });
}

/** Pay Later: the explicit payment of a confirmed booking, from the wallet, inside its deadline. No body; sent only from the user's click. */
export function payBooking(bookingId: string, options: Options): Promise<{ booking_id: string; payment: BookingPayment | null }> {
  return apiRequest(`api/v1/b2b/bookings/${encodeURIComponent(bookingId)}/pay`, {
    method: "POST",
    timeoutMs: 60000,
    ...options,
    parse: (value) => z.object({ data: z.object({ booking_id: z.string().min(1), payment: paymentSchema.nullable().optional().catch(null).transform((payment) => payment ?? null) }) }).parse(value).data,
  });
}

export type PayLaterFailure = "signed_out" | "insufficient_wallet" | "unavailable_now" | "terms_changed" | "window_expired" | "not_payable" | "not_found" | "rate_limited" | "uncertain" | "unavailable";

/** The backend's business codes (409/422) first, then the status. A dropped connection or 5xx leaves the outcome unknown: read the status, don't pay again. */
export function classifyPayError(error: unknown): PayLaterFailure {
  if (!(error instanceof ApiError)) return "uncertain";
  if (error.kind === "network" || error.kind === "timeout" || error.kind === "invalid_response") return "uncertain";
  switch (error.code) {
    case "INSUFFICIENT_WALLET_BALANCE": return "insufficient_wallet";
    case "PAY_LATER_UNAVAILABLE": return "unavailable_now";
    case "PAY_LATER_TERMS_CHANGED": return "terms_changed";
    case "PAYMENT_WINDOW_EXPIRED": return "window_expired";
    case "BOOKING_NOT_PAYABLE": return "not_payable";
  }
  switch (error.status) {
    case 401: return "signed_out";
    case 404: return "not_found";
    case 409: return "not_payable";
    case 422: return "insufficient_wallet";
    case 429: return "rate_limited";
    default: return (error.status ?? 0) >= 500 ? "uncertain" : "unavailable";
  }
}

export function getBookingConfirmation(bookingId: string, options: Options): Promise<BookingConfirmation> {
  return apiRequest(`api/v1/b2b/bookings/${encodeURIComponent(bookingId)}/status`, { ...options, parse: (value) => stateSchema.parse(value) });
}

/** What the screen shows for a booking's status and confirmation state. */
export type ConfirmationView =
  | "draft" | "wallet_held" | "preparing" | "manual_review" | "processing" | "finalizing" | "confirmed" | "failed" | "other";

export function confirmationView(status: string, state: string | null): ConfirmationView {
  // A booking counts as confirmed only when the backend says so in both fields. `confirmed_at` is
  // descriptive metadata (it only dates the confirmation): its absence never holds back a confirmed booking.
  if (status === "confirmed" && state === "confirmed") return "confirmed";
  // The supplier failed but Royal hasn't finished settling it. Not final yet, and nothing is said about the wallet.
  if (state === "failure_received") return "finalizing";
  if (status === "failed") return "failed";
  if (status !== "draft") return "other";
  switch (state) {
    case null: return "draft";
    case "prepared": return "wallet_held";
    case "form_ready": return "preparing";
    case "form_unknown": return "manual_review";
    // Both mean the supplier's answer is still being worked out: one "in progress" view.
    case "finish_unknown":
    case "processing": return "processing";
    default: return "other";
  }
}

/** Polling continues only while the outcome can still change: supplier working, or Royal settling a failure. */
export const isPollingView = (view: ConfirmationView) => view === "processing" || view === "preparing" || view === "wallet_held" || view === "finalizing";
/**
 * Asking the confirm endpoint again reconciles this same attempt (no new draft, no new charge). The screen
 * offers it only while it isn't polling, so a click never races the automatic status reads.
 */
export const canReconcile = (view: ConfirmationView) => view === "processing";

type Text = [string, string];
/**
 * What the payment object says about a confirmed booking, in the order of the backend's labels. Nothing
 * here is derived from the booking status or guessed: an absent payment object says nothing, and an unknown
 * status points to Royal. No amount is shown (Customer Price only on payment screens).
 */
export function paymentNote(payment: BookingPayment | null | undefined, formatDeadline: (iso: string) => string): { kind: string; text: Text } | null {
  if (!payment) return null;
  if (payment.cancellation_state === "under_verification") return { kind: "cancellation_under_verification", text: ["Cancellation under verification.", "الإلغاء قيد التحقق."] };
  if (payment.cancellation_state === "completed") return { kind: "cancelled_no_payment", text: ["Cancelled, no payment taken.", "تم الإلغاء دون خصم أي مبلغ."] };
  if (payment.under_review) return { kind: "under_review", text: ["Payment paused for Royal review.", "تم إيقاف الدفع مؤقتًا لمراجعة رويال."] };
  switch (payment.status) {
    case "paid": return payment.documents.voucher_available
      ? { kind: "paid_vouchered", text: ["Paid and vouchered.", "تم الدفع وإصدار الفاوتشر."] }
      : { kind: "paid", text: ["Paid. Documents are being prepared.", "تم الدفع. جارٍ تجهيز المستندات."] };
    case "held": return { kind: "held", text: ["Payment is being finalized.", "جارٍ إنهاء الدفع."] };
    case "unpaid": return payment.deadline_at
      ? { kind: "unpaid", text: [`Not paid yet. Pay before ${formatDeadline(payment.deadline_at)}.`, `لم يتم الدفع بعد. ادفع قبل ${formatDeadline(payment.deadline_at)}.`] }
      : { kind: "unpaid", text: ["Not paid yet.", "لم يتم الدفع بعد."] };
    case "expired": return { kind: "expired", text: ["The payment deadline has passed.", "انتهت مهلة الدفع."] };
    case "void": return { kind: "void", text: ["Payment is closed on this booking.", "تم إغلاق الدفع لهذا الحجز."] };
    case "unknown": return { kind: "unknown", text: ["The payment details are incomplete. Contact Royal.", "تفاصيل الدفع غير مكتملة. تواصل مع رويال."] };
    default: return null;
  }
}

export type ConfirmFailure =
  | "signed_out" | "disabled" | "insufficient_funds" | "conflict"
  | "expired" | "not_found" | "validation" | "rate_limited" | "contact_configuration" | "uncertain" | "unavailable";

/**
 * A failed confirm request. "uncertain" (network error, timeout, other 5xx) means the outcome isn't known:
 * the screen checks the status instead of sending the confirmation again.
 */
export function classifyConfirmError(error: unknown): ConfirmFailure {
  if (!(error instanceof ApiError)) return "uncertain";
  if (error.kind === "network" || error.kind === "timeout" || error.kind === "invalid_response") return "uncertain";
  if (error.status === 503 && error.code === "BOOKING_CONTACT_CONFIGURATION_UNAVAILABLE") return "contact_configuration";
  switch (error.status) {
    case 401: return "signed_out";
    case 403: return "disabled";
    case 404: return "not_found";
    // Already confirming, or a legacy draft that can't be confirmed: the contract gives no code to
    // tell them apart, so the screen checks the status and explains both.
    case 409: return "conflict";
    case 410: return "expired";
    case 422: return "wallet" in error.fieldErrors ? "insufficient_funds" : "validation";
    case 429: return "rate_limited";
    default: return (error.status ?? 0) >= 500 ? "uncertain" : "unavailable";
  }
}

/** Tells pages that read the wallet (finance, wallet summary) to load it again. */
export const FINANCE_CHANGED_EVENT = "royal-finance-changed";
export function announceFinanceChange() {
  window.dispatchEvent(new Event(FINANCE_CHANGED_EVENT));
}
