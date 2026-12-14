import { z } from "zod";
import { apiRequest } from "@/lib/api/client";
import { hotelFlags } from "@/features/favourites/hotel-flags";
import type { HotelSearchCriteria } from "@/features/home/schemas/hotel-search.schema";
import { offlineMarkerSchema, photoIdOf, readSources, type SourceStatus } from "@/features/offline/api/offline-cards";

/*
 * Search on map (backend PR "hotel catalogue, name suggestions, curated areas and area map API").
 * GET  /api/v1/b2b/hotel-areas?city=  → { sandbox_only, defaults: { city: slug }, data: [{ city,
 *      city_name_en, city_name_ar, slug, name_en, name_ar, latitude, longitude, radius_km, is_default }] }
 *      (sandbox: sandbox-available areas only)
 * POST /api/v1/b2b/hotels/map { area? | destination, checkin, checkout, residency, language, guests }
 *      → { area | null, reference: { type: area|city, slug, city, name_en, name_ar, latitude, longitude,
 *      radius_km }, data: { hotels: [{ hid, name, stars, latitude, longitude, image, address }], total,
 *      located, without_location, truncated } }. One supplier search, no prices, at most 200 hotels.
 *      422 DESTINATION_NOT_MAPPABLE for destinations without a centre (regions) or outside the sandbox.
 * The user's own location is NEVER part of any request: distances are computed in the browser.
 */
const areaSchema = z.object({
  city: z.string().trim().min(1),
  city_name_en: z.string().trim().min(1),
  city_name_ar: z.string().trim().min(1),
  slug: z.string().regex(/^[a-z][a-z0-9-]{1,59}$/),
  name_en: z.string().trim().min(1),
  name_ar: z.string().trim().min(1),
  latitude: z.number().min(-90).max(90),
  longitude: z.number().min(-180).max(180),
  radius_km: z.number().positive().max(50),
  is_default: z.boolean().catch(false).optional().transform((value) => value === true),
});
export type HotelArea = z.infer<typeof areaSchema>;

// "place" (latitude/longitude/radius searches) carries no name or slug: {type, destination, latitude,
// longitude, radius_km}. The view then names it with the place the user chose.
const optionalText = z.string().trim().min(1).nullable().optional().catch(null).transform((value) => value ?? null);
const referenceSchema = z.object({
  type: z.enum(["area", "city", "place"]),
  destination: optionalText,
  slug: optionalText,
  city: optionalText,
  name_en: optionalText,
  name_ar: optionalText,
  latitude: z.number().min(-90).max(90),
  longitude: z.number().min(-180).max(180),
  radius_km: z.number().positive().max(50).nullable().optional().catch(null),
}).transform((value) => ({ ...value, name_en: value.name_en ?? value.name_ar, name_ar: value.name_ar ?? value.name_en, radius_km: value.radius_km ?? null }));
export type MapReference = z.infer<typeof referenceSchema>;

const mapHotelSchema = z.object({
  hid: z.number().int().positive(),
  name: z.string().trim().min(1),
  stars: z.number().min(0).max(5).nullable().optional().catch(null).transform((value) => (value ? value : null)),
  latitude: z.number().min(-90).max(90),
  longitude: z.number().min(-180).max(180),
  image: z.string().trim().startsWith("https://").nullable().optional().catch(null).transform((value) => value ?? null),
  address: z.string().trim().min(1).nullable().optional().catch(null).transform((value) => value ?? null),
  is_favorite: z.boolean().nullable().optional().catch(null).transform((value) => value ?? null),
});
/** A supplier marker, or (with `offline` set and `hid` null) a Royal offline property. */
export type MapHotel = Omit<z.infer<typeof mapHotelSchema>, "hid"> & {
  hid: number | null;
  offline?: { propertyId: string; offerId: string; propertyKey: string; photoId: string | null };
};
/** One identity for list cards and pins: the supplier hid, or the offline property_key. */
export const mapHotelKey = (hotel: MapHotel) => hotel.offline?.propertyKey ?? String(hotel.hid);

function mapHotel(item: unknown): MapHotel[] {
  if ((item as { source?: unknown } | null)?.source !== "offline") {
    const parsed = mapHotelSchema.safeParse(item);
    return parsed.success ? [parsed.data] : [];
  }
  const parsed = offlineMarkerSchema.safeParse(item);
  if (!parsed.success) return [];
  const marker = parsed.data;
  return [{
    hid: null, name: marker.name, address: marker.address, stars: marker.stars, latitude: marker.latitude, longitude: marker.longitude, image: null, is_favorite: null,
    offline: { propertyId: marker.property_id, offerId: marker.offer_id, propertyKey: marker.property_key, photoId: photoIdOf(marker.image) },
  }];
}

const count = z.number().int().nonnegative().catch(0);
const mapSchema = z.object({
  area: areaSchema.nullable().optional().catch(null).transform((value) => value ?? null),
  reference: referenceSchema,
  data: z.object({
    hotels: z.array(z.unknown()).transform((items) => items.flatMap(mapHotel)),
    total: count,
    located: count,
    without_location: count,
    truncated: z.boolean().catch(false),
  }),
});
export type AreaMapResult = z.infer<typeof mapSchema> & { sources?: SourceStatus; partial?: boolean };

interface CallOptions { token: string; signal?: AbortSignal; locale?: "en" | "ar" }

export function fetchHotelAreas(city: string | null, options: CallOptions): Promise<{ areas: HotelArea[]; defaultArea: string | null }> {
  const query = city ? `?${new URLSearchParams({ city })}` : "";
  return apiRequest(`api/v1/b2b/hotel-areas${query}`, {
    ...options,
    parse: (value) => {
      const body = z.object({ data: z.array(z.unknown()), defaults: z.record(z.string(), z.string()).optional().catch({}) }).parse(value);
      const areas = body.data.flatMap((item) => { const parsed = areaSchema.safeParse(item); return parsed.success ? [parsed.data] : []; });
      const preferred = city ? body.defaults?.[city] : undefined;
      const defaultArea = areas.find((area) => area.slug === preferred)?.slug ?? areas.find((area) => area.is_default)?.slug ?? null;
      return { areas, defaultArea };
    },
  });
}

/**
 * What the map is centred on: a curated area, the searched destination (city centre), or a
 * chosen place (its coordinates with an integer radius in metres, 500–10000; never an area).
 */
export type MapTarget =
  | { area: string; destination?: string }
  | { destination: string }
  | { destination: string; latitude: number; longitude: number; radius: number };

/** The map request body: the stay from the search plus the target. Never the user's own location. */
export function toMapRequest(target: MapTarget, criteria: HotelSearchCriteria, language: "en" | "ar") {
  return {
    ...("area" in target ? { area: target.area } : {}),
    ...(target.destination ? { destination: target.destination } : {}),
    ...("latitude" in target ? { latitude: target.latitude, longitude: target.longitude, radius: target.radius } : {}),
    checkin: criteria.checkIn,
    checkout: criteria.checkOut,
    residency: (criteria.nationality ?? "EG").toLowerCase(),
    language,
    guests: criteria.rooms.map((room) => ({ adults: room.adults, children: room.childAges.map(Number) })),
  };
}

export function fetchAreaMap(body: ReturnType<typeof toMapRequest>, options: CallOptions): Promise<AreaMapResult> {
  const requestedAt = hotelFlags.clock();
  const parse = (value: unknown): AreaMapResult => {
    const result = mapSchema.parse(value);
    const { sources, partial } = readSources((value as { data?: unknown }).data);
    return { ...result, ...(sources ? { sources } : {}), ...(partial ? { partial } : {}) };
  };
  return apiRequest("api/v1/b2b/hotels/map", { method: "POST", body, timeoutMs: 60000, ...options, parse })
    .then((result) => { hotelFlags.publish(result.data.hotels.map((hotel) => [hotel.hid, hotel.is_favorite]), requestedAt); return result; });
}
