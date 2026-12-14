import type { B2BHotel, B2BHotelSearchResult } from "../api/b2b-hotel-search";
import type { RoomsAction } from "../components/live-hotel-card";
import { readCoordinate } from "./map-link";
import { offlineOffersPath } from "@/features/offline/api/offline-cards";

/** Hotel details carried to the rooms page from the search results, for display only. */
export interface RoomsHotelSummary {
  hid: number;
  name: string | null;
  address: string | null;
  stars: number | null;
  image: string | null;
  /** From the search card, for "View location"; null when the card had none. */
  latitude: number | null;
  longitude: number | null;
}

export const roomsPath = (hid: number, stayQuery: string) => `/hotels/rooms/${hid}?${stayQuery}`;

/*
 * A small, honest fallback for when router state is gone (a hard refresh, or a direct URL): exactly
 * the same fields the suggestion/search card already gave us, kept in this browser tab only, never
 * sent anywhere and never guessed. It never substitutes for the rooms response's own data.
 */
const SUMMARY_KEY = (hid: number) => `royal-vacation.hotel-summary.v1:${hid}`;
export function persistHotelSummary(summary: RoomsHotelSummary) {
  try { sessionStorage.setItem(SUMMARY_KEY(summary.hid), JSON.stringify(summary)); } catch { /* best-effort only */ }
}
function readPersistedHotelSummary(hid: number): RoomsHotelSummary | null {
  try {
    const raw = sessionStorage.getItem(SUMMARY_KEY(hid));
    if (!raw) return null;
    const value = JSON.parse(raw) as Partial<RoomsHotelSummary> | null;
    if (!value || value.hid !== hid) return null;
    return { hid, name: value.name ?? null, address: value.address ?? null, stars: value.stars ?? null, image: value.image ?? null, latitude: value.latitude ?? null, longitude: value.longitude ?? null };
  } catch { return null; }
}

/** Reads the summary from router state, only if it belongs to this hid and has the expected shape. */
/** Router state if present (and persisted for the next refresh); otherwise this tab's persisted copy. */
export function readHotelSummary(state: unknown, hid: number): RoomsHotelSummary | null {
  const fromState = readStateHotelSummary(state, hid);
  if (fromState) { persistHotelSummary(fromState); return fromState; }
  return readPersistedHotelSummary(hid);
}
function readStateHotelSummary(state: unknown, hid: number): RoomsHotelSummary | null {
  if (!state || typeof state !== "object" || !("hotel" in state)) return null;
  const hotel = (state as { hotel: unknown }).hotel;
  if (!hotel || typeof hotel !== "object") return null;
  const value = hotel as Record<string, unknown>;
  if (value.hid !== hid) return null;
  const text = (field: unknown) => (typeof field === "string" && field.trim() ? field : null);
  return {
    hid,
    name: text(value.name),
    address: text(value.address),
    stars: typeof value.stars === "number" && value.stars > 0 && value.stars <= 5 ? value.stars : null,
    image: text(value.image),
    latitude: readCoordinate(value.latitude, 90),
    longitude: readCoordinate(value.longitude, 180),
  };
}

/*
 * "Hotels you may like": the other hotels from the same search page, carried to the rooms page in
 * router state (no extra request, no recommendation endpoint exists). Display only; their own rooms
 * are loaded when one is opened.
 */
export interface SimilarHotels {
  hotels: B2BHotel[];
  flags: Pick<B2BHotelSearchResult, "pricingVerified" | "bookingEnabled" | "currency">;
}
const SIMILAR_COUNT = 8;

/** "View rooms" only for a hotel with a real hid. The URL carries the search criteria, never tokens. */
export function roomsActionFor(hotel: B2BHotel, query: string, page?: Pick<B2BHotelSearchResult, "hotels" | "pricingVerified" | "bookingEnabled" | "currency">): RoomsAction {
  // Offline deals have their own offers page; they never reach the supplier rooms page.
  if (hotel.offline) return { href: offlineOffersPath(hotel.offline.propertyId, query), state: undefined };
  if (!hotel.hid) return "unavailable";
  const summary: RoomsHotelSummary = { hid: hotel.hid, name: hotel.name, address: hotel.address, stars: hotel.stars, image: hotel.image, latitude: hotel.latitude, longitude: hotel.longitude };
  const similar: SimilarHotels | undefined = page && {
    hotels: page.hotels.filter((other) => other.hid && other.hid !== hotel.hid).slice(0, SIMILAR_COUNT),
    flags: { pricingVerified: page.pricingVerified, bookingEnabled: page.bookingEnabled, currency: page.currency },
  };
  return { href: roomsPath(hotel.hid, query), state: similar ? { hotel: summary, similar } : { hotel: summary } };
}

/** The similar hotels from router state, kept only when they have the expected shape. */
export function readSimilarHotels(state: unknown, hid: number): SimilarHotels | null {
  if (!state || typeof state !== "object" || !("similar" in state)) return null;
  const similar = (state as { similar: unknown }).similar as Partial<SimilarHotels> | null;
  if (!similar || !Array.isArray(similar.hotels) || !similar.flags || typeof similar.flags !== "object") return null;
  const hotels = similar.hotels.filter((hotel): hotel is B2BHotel =>
    !!hotel && typeof hotel === "object" && typeof hotel.hid === "number" && hotel.hid > 0 && hotel.hid !== hid && Array.isArray(hotel.rooms));
  if (!hotels.length) return null;
  const flags = similar.flags;
  return { hotels, flags: { pricingVerified: flags.pricingVerified === true, bookingEnabled: flags.bookingEnabled === true, currency: typeof flags.currency === "string" ? flags.currency : null } };
}
