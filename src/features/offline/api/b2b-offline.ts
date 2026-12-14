import { z } from "zod";
import { ApiError, apiDownload, apiRequest } from "@/lib/api/client";
import { formatMoney } from "@/lib/money";
import { policySchema, unwrapData } from "@/features/bookings/live/b2b-cancellation";
import { isOfflineId, offlineCardSchema, type OfflineCard } from "./offline-cards";

/*
 * Offline Deals (handover contract, 2026-12-14). Royal confirms these by hand: submitting creates a
 * pending booking and holds the total in the company wallet; nothing calls a supplier.
 * - GET  /b2b/offline-properties/{property}/offers?checkin&checkout&residency&guests[..]  { data: card[] }
 * - POST /b2b/offline-quotes   { offer_id, checkin, checkout, residency, rooms } → { data: quote } (15 min)
 * - POST /b2b/offline-bookings (Idempotency-Key) → 201 { data: booking state }
 * - GET  /b2b/offline-bookings/{booking}         → { data: booking state }
 * - POST /b2b/bookings/{booking}/cancellation-preview → { data: terms }, then /cancel → 202 { data: state }
 * - GET  /b2b/bookings/{booking}/voucher/download    the voucher PDF
 * Amounts are integer USD cents, already marked up. Nothing is added, converted or recalculated here.
 */
type Options = { token: string; signal?: AbortSignal; locale?: "en" | "ar" };

const text = z.string().nullable().optional().catch(null).transform((value) => (value?.trim() ? value : null));
const minor = z.number().int().nonnegative();
const optionalMinor = minor.nullable().optional().catch(null).transform((value) => value ?? null);
const currency = z.string().regex(/^[A-Z]{3}$/);
const stayRoom = z.object({ adults: z.number().int().min(1), children: z.array(z.number().int().min(0).max(17)) });
export type StayRoom = z.infer<typeof stayRoom>;
export interface OfflineStay { checkin: string; checkout: string; residency: string; rooms: StayRoom[] }

export const formatMinor = (amount: number, code: string) => formatMoney((amount / 100).toFixed(2), code);

export function offersQuery(stay: OfflineStay): string {
  const query = new URLSearchParams({ checkin: stay.checkin, checkout: stay.checkout, residency: stay.residency });
  stay.rooms.forEach((room, index) => {
    query.set(`guests[${index}][adults]`, String(room.adults));
    room.children.forEach((age, child) => query.set(`guests[${index}][children][${child}]`, String(age)));
  });
  return query.toString();
}

export function fetchOffers(propertyId: string, stay: OfflineStay, options: Options): Promise<OfflineCard[]> {
  if (!isOfflineId(propertyId)) return Promise.reject(new ApiError("server", 404));
  return apiRequest(`api/v1/b2b/offline-properties/${encodeURIComponent(propertyId)}/offers?${offersQuery(stay)}`, {
    ...options,
    parse: (value) => z.object({ data: z.array(z.unknown()) }).parse(value).data.flatMap((item) => {
      const parsed = offlineCardSchema.safeParse(item);
      return parsed.success && parsed.data.property_id === propertyId ? [parsed.data] : [];
    }),
  });
}

const quoteSchema = z.object({
  quote_token: z.string().min(1),
  expires_at: z.string().refine((value) => !Number.isNaN(Date.parse(value))),
  checkin: z.string(),
  checkout: z.string(),
  rooms: z.array(stayRoom),
  hotel_name: z.string().min(1),
  room_name: text,
  board: text,
  source: z.literal("offline"),
  property_id: z.string(),
  offer_id: z.string(),
  total_minor: minor,
  currency,
  free_cancellation_until: text,
  terms: text,
  policy_version: z.number().int(),
});
export type OfflineQuote = z.infer<typeof quoteSchema>;

export function requestQuote(offerId: string, stay: OfflineStay, options: Options): Promise<OfflineQuote> {
  return apiRequest("api/v1/b2b/offline-quotes", {
    method: "POST",
    body: { offer_id: offerId, checkin: stay.checkin, checkout: stay.checkout, residency: stay.residency, rooms: stay.rooms },
    timeoutMs: 30000,
    ...options,
    parse: (value) => {
      const quote = quoteSchema.parse(unwrapData(value));
      // A quote for another offer or stay is never shown.
      if (quote.offer_id !== offerId || quote.checkin !== stay.checkin || quote.checkout !== stay.checkout) throw new Error("Quote mismatch.");
      return quote;
    },
  });
}

export interface OfflineGuest { first_name: string; last_name: string; guest_type: "adult" | "child"; room_index: number; is_lead: boolean; age?: number }
export type OfflineSubmission = {
  quote_token: string;
  accepted_total_minor: number;
  accepted_policy_version: number;
  contact_email: string;
  contact_phone: string;
  special_requests: string | null;
  guests: OfflineGuest[];
} & ({ customer_id: string } | { customer: { first_name: string; last_name: string; email?: string; phone?: string } });

const bookingStateSchema = z.object({
  booking_id: z.string().refine(isOfflineId),
  booking_no: z.string().min(1),
  source: z.literal("offline"),
  status: z.string().min(1),
  confirmation_state: text,
  confirmed_at: text,
  fulfillment_status: text,
  payment_status: text,
  cancellation_status: text,
  refund_status: text,
  approved_refund_minor: optionalMinor,
  settled_refund_minor: optionalMinor,
  hotel_name: text,
  check_in: text,
  check_out: text,
  rooms_count: z.number().int().nullable().optional().catch(null).transform((value) => value ?? null),
  room_name: text,
  board: text,
  total_minor: optionalMinor,
  currency: currency.nullable().optional().catch(null).transform((value) => value ?? null),
  hotel_confirmation_reference: text,
  special_requests: z.object({ text: z.string().min(1) }).nullable().optional().catch(null).transform((value) => value?.text ?? null),
  free_cancellation_until: text,
});
export type OfflineBooking = z.infer<typeof bookingStateSchema>;
const parseState = (value: unknown) => bookingStateSchema.parse(unwrapData(value));

/** The same key and the same body must be sent again after an uncertain outcome: the server replays it. */
export function submitOfflineBooking(body: OfflineSubmission, idempotencyKey: string, options: Options): Promise<OfflineBooking> {
  return apiRequest("api/v1/b2b/offline-bookings", { method: "POST", body, headers: { "Idempotency-Key": idempotencyKey }, timeoutMs: 60000, ...options, parse: parseState });
}

export function newOfflineKey(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return `offline-${Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("")}`;
}

export function getOfflineBooking(bookingId: string, options: Options): Promise<OfflineBooking> {
  return apiRequest(`api/v1/b2b/offline-bookings/${encodeURIComponent(bookingId)}`, { ...options, parse: parseState });
}

const bookingPath = (bookingId: string, action: string) => `api/v1/b2b/bookings/${encodeURIComponent(bookingId)}/${action}`;
const termsSchema = policySchema.extend({ terms: text });
export type OfflineCancellationTerms = z.infer<typeof termsSchema>;

export function previewOfflineCancellation(bookingId: string, options: Options): Promise<OfflineCancellationTerms> {
  return apiRequest(bookingPath(bookingId, "cancellation-preview"), { method: "POST", ...options, parse: (value) => termsSchema.parse(unwrapData(value)) });
}

/** A pending booking sends the reason only; a confirmed one also sends the accepted preview. */
export type OfflineCancelBody = { reason: string } | { reason: string; accept_cancellation_terms: true; preview_token: string };

export function cancelOfflineBooking(bookingId: string, body: OfflineCancelBody, options: Options): Promise<OfflineBooking> {
  return apiRequest(bookingPath(bookingId, "cancel"), { method: "POST", body, timeoutMs: 30000, ...options, parse: parseState });
}

export async function fetchVoucherPdf(bookingId: string, options: Options): Promise<Blob> {
  const { blob, contentType } = await apiDownload(bookingPath(bookingId, "voucher/download"), { ...options, accept: "application/pdf" });
  if (!/^application\/pdf\b/i.test(contentType.trim()) || (await blob.slice(0, 5).text()) !== "%PDF-") throw new ApiError("invalid_response", 200);
  return blob;
}

export type OfflineFailure =
  | "signed_out" | "forbidden" | "not_found" | "quote_expired" | "quote_changed" | "inventory" | "terms_changed"
  | "pricing_unavailable" | "conflict" | "validation" | "rate_limited" | "network" | "timeout" | "unavailable" | "invalid" | "unexpected";

const codes: Record<string, OfflineFailure> = {
  OFFLINE_QUOTE_EXPIRED: "quote_expired",
  OFFLINE_QUOTE_CHANGED: "quote_changed",
  OFFLINE_INVENTORY_UNAVAILABLE: "inventory",
  OFFLINE_CANCELLATION_TERMS_CHANGED: "terms_changed",
  OFFLINE_PRICING_UNAVAILABLE: "pricing_unavailable",
};

export function classifyOfflineError(error: unknown): OfflineFailure {
  if (!(error instanceof ApiError)) return "unexpected";
  if (error.code && codes[error.code]) return codes[error.code];
  if (error.kind === "network" || error.kind === "timeout") return error.kind;
  if (error.kind === "invalid_response") return "invalid";
  switch (error.status) {
    case 401: return "signed_out";
    case 403: return "forbidden";
    case 404: return "not_found";
    case 409: return "conflict";
    case 422: return "validation";
    case 429: return "rate_limited";
    default: return (error.status ?? 0) >= 500 ? "unavailable" : "unexpected";
  }
}

/** The server definitely didn't create a booking from this submission (or already answered for it). */
export const isDefinitiveSubmitFailure = (failure: OfflineFailure) =>
  ["forbidden", "not_found", "quote_expired", "quote_changed", "inventory", "conflict", "validation"].includes(failure);

export const offlineFailureText: Record<OfflineFailure, [string, string]> = {
  signed_out: ["Your session has ended. Sign in again.", "انتهت جلستك. سجّل الدخول مرة أخرى."],
  forbidden: ["Your account isn't allowed to do this.", "حسابك غير مسموح له بهذا الإجراء."],
  not_found: ["This isn't available to your company.", "هذا غير متاح لشركتك."],
  quote_expired: ["This quote has expired. Refresh it and accept the terms again.", "انتهت صلاحية هذا العرض. حدّثه ووافق على الشروط مرة أخرى."],
  quote_changed: ["The price or terms changed. Refresh and accept them again.", "تغيّر السعر أو الشروط. حدّث ووافق عليها مرة أخرى."],
  inventory: ["This room is no longer available. Choose another offer.", "هذه الغرفة لم تعد متاحة. اختر عرضًا آخر."],
  terms_changed: ["The cancellation terms changed. Review and accept them again.", "تغيّرت شروط الإلغاء. راجعها ووافق عليها مرة أخرى."],
  pricing_unavailable: ["Royal can't price offline deals right now. Please try again later.", "لا يمكن تسعير عروض رويال المباشرة حاليًا. يرجى المحاولة لاحقًا."],
  conflict: ["This can't be done in the current state. Check My Bookings before trying again.", "لا يمكن تنفيذ ذلك في الحالة الحالية. راجع حجوزاتي قبل المحاولة مرة أخرى."],
  validation: ["The request wasn't accepted. Check the details, and that your company wallet balance covers the booking.", "لم يُقبل الطلب. تحقق من البيانات ومن أن رصيد محفظة الشركة يغطي الحجز."],
  rate_limited: ["Too many requests. Please wait a moment and try again.", "طلبات كثيرة. يرجى الانتظار قليلًا ثم المحاولة مرة أخرى."],
  network: ["We couldn't reach the server. Check your connection and try again.", "تعذر الوصول إلى الخادم. تحقق من اتصالك وحاول مرة أخرى."],
  timeout: ["The server took too long to answer. Please try again.", "استغرق الخادم وقتًا طويلًا. يرجى المحاولة مرة أخرى."],
  unavailable: ["This service isn't available right now. Please try again later.", "هذه الخدمة غير متاحة حاليًا. يرجى المحاولة لاحقًا."],
  invalid: ["The server's answer couldn't be read. Please try again.", "تعذرت قراءة رد الخادم. يرجى المحاولة مرة أخرى."],
  unexpected: ["Something went wrong. Please try again later.", "حدث خطأ ما. يرجى المحاولة لاحقًا."],
};
