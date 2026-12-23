import { stayDateIssue, toLocalDay } from "@/lib/stay-dates";
import { z } from "zod";
import { ApiError, apiRequest } from "@/lib/api/client";
import { hotelFlags } from "@/features/favourites/hotel-flags";
import type { HotelSearchCriteria } from "@/features/home/schemas/hotel-search.schema";
import type { GeoPoint } from "../lib/geo";
import { isDestinationId } from "./b2b-destinations";
import { offlineCardSchema, readSources, type OfflineDeal, type SourceStatus } from "@/features/offline/api/offline-cards";

/*
 * POST /api/v1/b2b/hotels/search, the company (B2B) hotel search.
 *
 * Confirmed on staging (2026-11-14, without credentials):
 * - POST only (GET answers 405).
 * - Requires a Sanctum Bearer token: without one, or with an invalid one, it answers
 *   401 {"message":"Unauthenticated."} before any validation runs.
 * - CORS allows the staging site with Authorization, Content-Type and X-Locale.
 *
 * Request fields: the Geo Search payload named by the B2B hotel search specification (checkin,
 * checkout, latitude, longitude, radius, residency, language, currency, guests). Value formats follow
 * the specification's example payload (residency "eg", radius 10000, language "en", currency "USD",
 * guests [{adults, children: [ages]}]). Staging can't confirm the B2B validation rules without a
 * signed-in company account, so the ranges below mirror the documented Geo Search limits and a 422
 * is shown as "search details weren't accepted".
 */
export const B2B_SEARCH_RADIUS_METRES = 10000;
export const b2bSearchCurrencies = ["USD", "EGP", "SAR"] as const;
export type B2BSearchCurrency = (typeof b2bSearchCurrencies)[number];
export const isB2BSearchCurrency = (value: string): value is B2BSearchCurrency => (b2bSearchCurrencies as readonly string[]).includes(value);

export interface B2BHotelSearchRequest {
  checkin: string;
  checkout: string;
  /**
   * A destination ID from GET /b2b/destinations (API release 2026-11-25), sent instead of
   * coordinates. Checked on staging (2026-11-25): with `destination`, the coordinates are ignored,
   * so a request carries one or the other.
   */
  destination?: string;
  latitude?: number;
  longitude?: number;
  radius?: number;
  residency: string;
  language: "en" | "ar";
  currency: B2BSearchCurrency;
  guests: { adults: number; children: number[] }[];
  /** Sent with server-side filters (see `serverSearchFilters`). */
  filters?: B2BSearchFilters;
  sort?: B2BSearchSort;
}

/*
 * Search filters, from the backend filter contract (2026-11-21), applied by the API before paging:
 * filters.hotel_name / area (strings, max 120), stars (unique 1–5), board, amenities and
 * package_type (values below), and sort. Checked on staging (2026-11-21): stars [5] returned only
 * 5-star hotels with total 2, board ["all-inclusive"] only all-inclusive rooms (total 9), and
 * sort "name_asc" alphabetical order. Builds with VITE_HOTEL_SEARCH_FILTERS=page keep filtering the
 * loaded page instead.
 */
export const b2bBoardValues = ["nomeal", "breakfast", "half-board", "full-board", "all-inclusive", "ultra-all-inclusive"] as const;
export const b2bAmenityValues = ["non_smoking", "room_service", "air_conditioning", "bathroom", "gym", "heating"] as const;
export interface B2BSearchFilters {
  hotel_name?: string;
  area?: string;
  stars?: number[];
  board?: (typeof b2bBoardValues)[number][];
  amenities?: (typeof b2bAmenityValues)[number][];
  package_type?: "all" | "with_package" | "without_package";
}
export type B2BSearchSort = "recommended" | "stars_desc" | "name_asc";
export const B2B_SEARCH_MAX_PAGE = 1000;
export const serverSearchFilters = import.meta.env?.VITE_HOTEL_SEARCH_FILTERS !== "page";

const validPoint = ({ latitude, longitude }: GeoPoint) =>
  Number.isFinite(latitude) && Number.isFinite(longitude) && Math.abs(latitude) <= 90 && Math.abs(longitude) <= 180;
const validRoom = (room: HotelSearchCriteria["rooms"][number]) =>
  Number.isInteger(room.adults) && room.adults >= 1 && room.adults <= 6 && room.childAges.length <= 4 &&
  room.childAges.every((age) => age !== null && Number.isInteger(age) && age >= 0 && age <= 17);

/**
 * Maps the validated form to the Geo Search body: the destination's coordinates (never its name),
 * the nationality as residency (independent of the destination), and one guests entry per room.
 * Returns null instead of guessing when a value is missing or out of range.
 */
export function toB2BHotelSearchRequest(
  criteria: HotelSearchCriteria,
  /** Built-in destinations' coordinates; null for a destination chosen from the API (sent by ID). */
  point: GeoPoint | null,
  options: { language: "en" | "ar"; currency: B2BSearchCurrency },
): B2BHotelSearchRequest | null {
  const residency = criteria.nationality?.trim().toLowerCase();
  if (!residency || !/^[a-z]{2}$/.test(residency)) return null;
  if (point ? !validPoint(point) : !isDestinationId(criteria.destination.trim())) return null;
  if (!["en", "ar"].includes(options.language) || !isB2BSearchCurrency(options.currency)) return null;
  if (criteria.rooms.length < 1 || criteria.rooms.length > 9 || !criteria.rooms.every(validRoom)) return null;
  // Never send a past or zero-night stay (dates restored from a link or saved state included).
  if (stayDateIssue(criteria.checkIn, criteria.checkOut, toLocalDay(new Date()))) return null;
  return {
    checkin: criteria.checkIn,
    checkout: criteria.checkOut,
    ...(point
      ? { latitude: point.latitude, longitude: point.longitude, radius: B2B_SEARCH_RADIUS_METRES }
      : { destination: criteria.destination.trim() }),
    residency,
    language: options.language,
    currency: options.currency,
    guests: criteria.rooms.map((room) => ({ adults: room.adults, children: room.childAges.map(Number) })),
  };
}

/*
 * Success reply, as confirmed by the backend team (2026-11-14):
 * {success: true, code: "HOTEL_SEARCH_PREVIEW", message, data: {hotels: [{result_index, name, address,
 *  stars, image, latitude, longitude, rooms: [{room_name, meal_name, has_breakfast, bedding_type, selling_price,
 *  booking_enabled}], pricing_status, booking_enabled}], total, page, per_page, currency,
 *  supplier_currency, pricing_verified, booking_enabled}}
 *
 * The envelope and the paging numbers are required. Each hotel field is read on its own and becomes
 * null when it is missing or has an unexpected type, so one odd record never hides the others and
 * nothing is filled in. `result_index` is a position in this result set, not a hotel identifier.
 * The server's `message` is not shown.
 */
const text = z.string().trim().min(1).nullable().catch(null);
const flag = z.boolean().nullable().catch(null);
const roomSchema = z.object({
  room_name: text,
  meal_name: text,
  has_breakfast: flag,
  bedding_type: text,
  /** A selling price is only shown once verified; until its format is confirmed, only a plain number is read. */
  selling_price: z.number().finite().nonnegative().nullable().catch(null),
  booking_enabled: flag,
});
const hotelSchema = z.object({
  result_index: z.number().int().nonnegative().nullable().catch(null),
  /**
   * The supplier hotel ID that the rooms endpoint takes (POST /b2b/hotels/{hid}/rooms). Not part of
   * the confirmed search reply yet: read only when the backend sends a positive integer `hid`, and
   * never derived from result_index or a list position.
   */
  hid: z.number().int().positive().nullable().optional().catch(null).transform((value) => value ?? null),
  /** Whether the signed-in user saved this hotel (null when the backend doesn't say). */
  is_favorite: z.boolean().nullable().optional().catch(null).transform((value) => value ?? null),
  name: text,
  address: text,
  stars: z.number().min(0).max(5).nullable().catch(null),
  image: z.string().trim().min(1).nullable().catch(null),
  /**
   * Hotel coordinates for "View location" (backend release adds them; nullable). Missing, out of
   * range or a wrong type becomes null, so this still parses replies from an older backend.
   */
  latitude: z.number().min(-90).max(90).nullable().optional().catch(null).transform((value) => value ?? null),
  longitude: z.number().min(-180).max(180).nullable().optional().catch(null).transform((value) => value ?? null),
  rooms: z.array(z.unknown()).catch([]).transform((rooms) => rooms.flatMap((room) => {
    const parsed = roomSchema.safeParse(room);
    return parsed.success ? [parsed.data] : [];
  })),
  pricing_status: text,
  booking_enabled: flag,
});
const searchEnvelopeSchema = z.object({
  success: z.literal(true),
  code: z.string().optional(),
  data: z.object({
    hotels: z.array(z.record(z.string(), z.unknown())),
    total: z.number().int().nonnegative(),
    page: z.number().int().positive(),
    per_page: z.number().int().positive(),
    currency: z.string().regex(/^[A-Z]{3}$/).nullable().catch(null),
    pricing_verified: z.boolean().catch(false),
    booking_enabled: z.boolean().catch(false),
  }),
});

export type B2BRoom = z.infer<typeof roomSchema>;
/** A supplier hotel, or (with `offline` set, and `hid` always null) a Royal offline deal. */
export type B2BHotel = z.infer<typeof hotelSchema> & { offline?: OfflineDeal };

export interface B2BHotelSearchResult {
  hotels: B2BHotel[];
  total: number;
  page: number;
  perPage: number;
  /** Selling currency. Supplier currency is deliberately not kept. */
  currency: string | null;
  pricingVerified: boolean;
  bookingEnabled: boolean;
  /** Which sources the reply covers (mixed supplier and offline search); absent from older replies. */
  sources?: SourceStatus;
  partial?: boolean;
}

/** An offline card in the shape the results list already shows. A malformed one is left out. */
function offlineHotel(value: unknown): B2BHotel[] {
  const parsed = offlineCardSchema.safeParse(value);
  if (!parsed.success) return [];
  const card = parsed.data;
  const board = card.board?.toLowerCase();
  return [{
    result_index: null, hid: null, is_favorite: null, name: card.name, address: card.address, stars: card.stars, image: null,
    latitude: card.latitude, longitude: card.longitude, pricing_status: null, booking_enabled: card.booking_enabled,
    rooms: [{ room_name: card.room_name, meal_name: card.board, has_breakfast: board === "breakfast" ? true : board === "nomeal" || board === "room-only" ? false : null, bedding_type: null, selling_price: null, booking_enabled: card.booking_enabled }],
    offline: { propertyId: card.property_id, offerId: card.offer_id, propertyKey: card.property_key, roomName: card.room_name, board: card.board, photoId: card.photoIds[0] ?? null, priceMinor: card.price_minor, currency: card.currency },
  }];
}

export function parseB2BHotelSearch(value: unknown): B2BHotelSearchResult {
  const { data } = searchEnvelopeSchema.parse(value);
  const { sources, partial } = readSources((value as { data?: unknown }).data);
  return {
    ...(sources ? { sources } : {}),
    ...(partial ? { partial } : {}),
    hotels: data.hotels.flatMap((hotel) => (hotel.source === "offline" ? offlineHotel(hotel) : [hotelSchema.parse(hotel)])),
    total: data.total,
    page: data.page,
    perPage: data.per_page,
    currency: data.currency,
    pricingVerified: data.pricing_verified,
    bookingEnabled: data.booking_enabled,
  };
}

export const totalPages = (result: Pick<B2BHotelSearchResult, "total" | "perPage">) => Math.max(1, Math.ceil(result.total / result.perPage));

/** Pagination fields, sent only together with the complete search body. */
export interface B2BPageRequest { page: number; per_page: number }

/** Sends the search with the company session's token. A 401 ends the session through the API client. */
export function searchB2BHotels(
  request: B2BHotelSearchRequest,
  options: { token: string; signal?: AbortSignal; locale?: "en" | "ar"; page?: B2BPageRequest },
): Promise<B2BHotelSearchResult> {
  const { page, ...rest } = options;
  const requestedAt = hotelFlags.clock();
  return apiRequest("api/v1/b2b/hotels/search", { method: "POST", body: page ? { ...request, ...page } : request, timeoutMs: 60000, ...rest, parse: parseB2BHotelSearch })
    .then((result) => { hotelFlags.publish(result.hotels.map((hotel) => [hotel.hid, hotel.is_favorite]), requestedAt); return result; });
}

export type B2BSearchFailure =
  | "signed_out"
  | "forbidden"
  | "validation"
  | "rate_limited"
  | "supplier_unavailable"
  | "not_ready"
  | "network"
  | "timeout"
  | "unavailable"
  | "unexpected";

/** One category per screen message. Server wording is never shown. */
export function classifyB2BSearchError(error: unknown): B2BSearchFailure {
  if (!(error instanceof ApiError)) return "unexpected";
  if (error.code === "HOTEL_SUPPLIER_UNAVAILABLE") return "supplier_unavailable";
  if (error.code === "HOTEL_SEARCH_NOT_READY") return "not_ready";
  switch (error.kind) {
    case "unauthorized": return "signed_out";
    case "forbidden": return "forbidden";
    case "validation": return "validation";
    case "rate_limited": return "rate_limited";
    case "network": return "network";
    case "timeout": return "timeout";
    case "unavailable":
    case "server": return "unavailable";
    default: return "unexpected";
  }
}
