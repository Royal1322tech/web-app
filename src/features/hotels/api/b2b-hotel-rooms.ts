import { stayDateIssue, toLocalDay } from "@/lib/stay-dates";
import type { CancellationPolicy } from "@/features/bookings/live/b2b-cancellation";
import { z } from "zod";
import { ApiError, apiRequest } from "@/lib/api/client";
import { hotelFlags } from "@/features/favourites/hotel-flags";
import type { HotelSearchCriteria } from "@/features/home/schemas/hotel-search.schema";
import { checkoutField, paymentOptionsField } from "@/features/finance/currency-checkout";
import { isB2BSearchCurrency, type B2BSearchCurrency } from "./b2b-hotel-search";

/*
 * B2B hotel rooms, room selection and prebook (price recheck), from the backend handoff contract
 * (2026-11-17). All three need the company's Bearer token; the backend takes the company from the
 * token, so no company_id is ever sent. Responses carry opaque tokens that are kept in memory only.
 *
 * Status on staging (2026-11-17): the three routes answer 404 "route could not be found", so these
 * calls are written to the handoff contract and checked against mocked replies only.
 */

export interface RoomsRequest {
  checkin: string;
  checkout: string;
  residency: string;
  language: "en" | "ar";
  currency: B2BSearchCurrency;
  guests: { adults: number; children: number[] }[];
}

/** A hotel ID the rooms endpoint accepts: a positive integer, never a list position. */
export const isHotelHid = (value: unknown): value is number => typeof value === "number" && Number.isInteger(value) && value > 0;

/**
 * Builds the rooms body from the search criteria. Returns null rather than guessing: 1–8 rooms,
 * 1–8 adults each, up to 8 children aged 0–17, check-out after check-in.
 */
export function toRoomsRequest(criteria: HotelSearchCriteria, options: { language: "en" | "ar"; currency: B2BSearchCurrency }): RoomsRequest | null {
  const residency = criteria.nationality?.trim().toLowerCase();
  if (!residency || !/^[a-z]{2}$/.test(residency)) return null;
  if (stayDateIssue(criteria.checkIn, criteria.checkOut, toLocalDay(new Date()))) return null;
  if (!["en", "ar"].includes(options.language) || !isB2BSearchCurrency(options.currency)) return null;
  const rooms = criteria.rooms;
  if (rooms.length < 1 || rooms.length > 8) return null;
  const valid = rooms.every((room) =>
    Number.isInteger(room.adults) && room.adults >= 1 && room.adults <= 8 && room.childAges.length <= 8 &&
    room.childAges.every((age) => age !== null && Number.isInteger(age) && age >= 0 && age <= 17));
  if (!valid) return null;
  return {
    checkin: criteria.checkIn,
    checkout: criteria.checkOut,
    residency,
    language: options.language,
    currency: options.currency,
    guests: rooms.map((room) => ({ adults: room.adults, children: room.childAges.map(Number) })),
  };
}

/* ---------- Replies ---------- */

const token = z.string().min(1);
const lifetime = z.number().int().positive();
/** A decimal amount as sent: kept as the exact string, never recalculated. */
const amount = z.string().regex(/^\d+(\.\d+)?$/).nullable().catch(null);
const priceSchema = z.object({
  verified: z.boolean().catch(false),
  selling_price: amount.optional().transform((value) => value ?? null),
  agency_purchase_price: amount.optional().transform((value) => value ?? null),
  currency: z.string().regex(/^[A-Z]{3}$/).nullable().catch(null),
  price_on_request: z.boolean().catch(false),
  /** Charged by the property at the stay, never included in the prices above. Malformed entries are dropped. */
  taxes_at_property: z.array(z.unknown()).optional().catch([]).transform((list) => (list ?? []).flatMap((item) => {
    const parsed = z.object({ amount: z.string().regex(/^\d+(?:\.\d{1,2})?$/), currency: z.string().regex(/^[A-Z]{3}$/) }).safeParse(item);
    return parsed.success ? [parsed.data] : [];
  })),
});
export type RatePrice = z.infer<typeof priceSchema>;

/** The policy embedded in a rate/prebook reply, read loosely: an unrecognised shape is treated as absent, never guessed. */
function readCancellationPolicy(value: unknown): CancellationPolicy | null {
  if (!value || typeof value !== "object") return null;
  const v = value as Record<string, unknown>;
  return {
    verified: v.verified === true,
    free_cancellation_until: typeof v.free_cancellation_until === "string" ? v.free_cancellation_until : null,
    timezone: typeof v.timezone === "string" ? v.timezone : null,
    type: typeof v.type === "string" ? v.type : "unavailable",
    is_refundable: typeof v.is_refundable === "boolean" ? v.is_refundable : null,
    message: typeof v.message === "string" ? v.message : null,
    booking_status: typeof v.booking_status === "string" ? v.booking_status : null,
    currency: typeof v.currency === "string" ? v.currency : null,
    paid_cents: typeof v.paid_cents === "number" ? v.paid_cents : null,
    estimated_cancellation_charge_cents: typeof v.estimated_cancellation_charge_cents === "number" ? v.estimated_cancellation_charge_cents : null,
    estimated_refund_cents: typeof v.estimated_refund_cents === "number" ? v.estimated_refund_cents : null,
    can_request_cancellation: v.can_request_cancellation === true,
    requires_admin_approval: v.requires_admin_approval === true,
    preview_token: typeof v.preview_token === "string" ? v.preview_token : null,
  };
}

const optionalText = z.string().trim().min(1).nullable().optional().catch(null).transform((value) => value ?? null);
const rateSchema = z.object({
  rate_index: z.number().int().nonnegative(),
  room_name: optionalText,
  bedding_type: optionalText,
  meal_name: optionalText,
  has_breakfast: z.boolean().nullable().optional().catch(null).transform((value) => value ?? null),
  price: priceSchema,
  selectable: z.boolean().catch(false),
  booking_enabled: z.boolean().catch(false),
  cancellation_policy: z.unknown().nullable().optional().catch(null).transform(readCancellationPolicy),
});
export type RoomRate = z.infer<typeof rateSchema>;

/** Hotel coordinates from the rooms reply (cache-only on the backend; nullable, may be absent on older backends). */
const roomsHotelSchema = z.object({
  is_favorite: z.boolean().nullable().optional().catch(null).transform((value) => value ?? null),
  latitude: z.number().min(-90).max(90).nullable().optional().catch(null).transform((value) => value ?? null),
  longitude: z.number().min(-180).max(180).nullable().optional().catch(null).transform((value) => value ?? null),
});

const roomsSchema = z.object({
  hotel_hid: z.number().int().positive(),
  hotel: roomsHotelSchema.nullable().optional().catch(null).transform((value) => value ?? null),
  rooms_token: token,
  expires_in_seconds: lifetime,
  total: z.number().int().nonnegative(),
  rooms: z.array(z.unknown()).transform((rooms) => rooms.flatMap((room) => {
    const parsed = rateSchema.safeParse(room);
    return parsed.success ? [parsed.data] : [];
  })),
});
export type RoomsResult = z.infer<typeof roomsSchema>;

const selectSchema = z.object({
  selection_token: token,
  expires_in_seconds: lifetime,
  room_name: optionalText,
  price: priceSchema,
  next_step: z.string().optional(),
});
export type SelectResult = z.infer<typeof selectSchema>;

const prebookSchema = z.object({
  status: z.string(),
  review_token: token,
  expires_in_seconds: lifetime,
  price_changed: z.boolean(),
  review_required: z.boolean().catch(true),
  room_name: optionalText,
  price: priceSchema,
  booking_enabled: z.boolean().catch(false),
  cancellation_policy: z.unknown().nullable().optional().catch(null).transform(readCancellationPolicy),
  // The server's settlement for this review (selected currency plus the USD wallet charge), and the payment
  // modes it offers. Absent on a review made before multi-currency; a malformed block counts as absent.
  checkout: checkoutField,
  payment_options: paymentOptionsField,
});
export type PrebookResult = z.infer<typeof prebookSchema>;

/**
 * The price that may be shown as a confirmed amount, or null: verified, not on request, a currency
 * and a numeric selling price. The amount string is returned exactly as sent.
 */
export function confirmedPrice(price: Omit<RatePrice, "taxes_at_property"> & Partial<Pick<RatePrice, "taxes_at_property">>): { amount: string; currency: string; agencyAmount: string | null; propertyTaxes: { amount: string; currency: string }[] } | null {
  if (!price.verified || price.price_on_request || !price.selling_price || !price.currency) return null;
  return { amount: price.selling_price, currency: price.currency, agencyAmount: price.agency_purchase_price, propertyTaxes: price.taxes_at_property ?? [] };
}

/** Selectable only when the backend says so and the price is a confirmed amount. booking_enabled is not checked: it governs final booking, not selection. */
export const rateIsSelectable = (rate: RoomRate) => rate.selectable && confirmedPrice(rate.price) !== null;

/* ---------- Calls ---------- */

interface CallOptions { token: string; signal?: AbortSignal; locale?: "en" | "ar" }

export function fetchHotelRooms(hid: number, request: RoomsRequest, options: CallOptions): Promise<RoomsResult> {
  if (!isHotelHid(hid)) return Promise.reject(new ApiError("validation"));
  const requestedAt = hotelFlags.clock();
  return apiRequest(`api/v1/b2b/hotels/${hid}/rooms`, { method: "POST", body: request, timeoutMs: 60000, ...options, parse: (value) => roomsSchema.parse(value) })
    .then((result) => { hotelFlags.publish([[result.hotel_hid, result.hotel?.is_favorite ?? null]], requestedAt); return result; });
}

export function selectHotelRoom(roomsToken: string, rateIndex: number, options: CallOptions): Promise<SelectResult> {
  return apiRequest("api/v1/b2b/hotels/rooms/select", { method: "POST", body: { rooms_token: roomsToken, rate_index: rateIndex }, timeoutMs: 30000, ...options, parse: (value) => selectSchema.parse(value) });
}

export function prebookHotelRoom(selectionToken: string, options: CallOptions): Promise<PrebookResult> {
  return apiRequest("api/v1/b2b/hotels/rooms/prebook", { method: "POST", body: { selection_token: selectionToken }, timeoutMs: 60000, ...options, parse: (value) => prebookSchema.parse(value) });
}

/* ---------- Failures ---------- */

export type RoomsFailure =
  | "signed_out"
  | "forbidden"
  | "token_invalid"
  | "unbookable"
  | "expired"
  | "validation"
  | "supplier_unavailable"
  | "network"
  | "timeout"
  | "rate_limited"
  | "unexpected";

/** One category per screen message, chosen by HTTP status as the contract defines. */
export function classifyRoomsError(error: unknown): RoomsFailure {
  if (!(error instanceof ApiError)) return "unexpected";
  if (error.kind === "network") return "network";
  if (error.kind === "timeout") return "timeout";
  if (error.status === 429 || error.kind === "rate_limited") return "rate_limited";
  switch (error.status) {
    case 401: return "signed_out";
    case 403: return "forbidden";
    case 404: return "token_invalid";
    case 409: return "unbookable";
    case 410: return "expired";
    case 422: return "validation";
    case 503: return "supplier_unavailable";
    default: return "unexpected";
  }
}

/** When a rate-limited request may be sent again: the server's Retry-After, or 10 seconds without one. */
export function roomsRetryAt(error: unknown, now = Date.now()): number | undefined {
  if (classifyRoomsError(error) !== "rate_limited") return undefined;
  const seconds = error instanceof ApiError ? error.retryAfterSeconds : undefined;
  return now + (seconds && seconds > 0 ? seconds : 10) * 1000;
}
