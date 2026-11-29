import { z } from "zod";
import { apiRequest } from "@/lib/api/client";
import type { HotelSearchCriteria } from "@/features/home/schemas/hotel-search.schema";

/*
 * Search on map (backend PR "hotel catalogue, name suggestions, curated areas and area map API").
 * GET  /api/v1/b2b/hotel-areas?city=  → { sandbox_only, data: [{ city, city_name_en, city_name_ar, slug,
 *      name_en, name_ar, latitude, longitude, radius_km }] }  (sandbox: sandbox-available areas only)
 * POST /api/v1/b2b/hotels/map { area, checkin, checkout, residency, language, guests }
 *      → { area, data: { hotels: [{ hid, name, stars, latitude, longitude, image, address }], total,
 *      located, without_location, truncated } }. One supplier search, no prices, at most 200 hotels.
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
});
export type HotelArea = z.infer<typeof areaSchema>;

const mapHotelSchema = z.object({
  hid: z.number().int().positive(),
  name: z.string().trim().min(1),
  stars: z.number().min(0).max(5).nullable().optional().catch(null).transform((value) => (value ? value : null)),
  latitude: z.number().min(-90).max(90),
  longitude: z.number().min(-180).max(180),
  image: z.string().trim().startsWith("https://").nullable().optional().catch(null).transform((value) => value ?? null),
  address: z.string().trim().min(1).nullable().optional().catch(null).transform((value) => value ?? null),
});
export type MapHotel = z.infer<typeof mapHotelSchema>;

const count = z.number().int().nonnegative().catch(0);
const mapSchema = z.object({
  area: areaSchema,
  data: z.object({
    hotels: z.array(z.unknown()).transform((items) => items.flatMap((item) => { const parsed = mapHotelSchema.safeParse(item); return parsed.success ? [parsed.data] : []; })),
    total: count,
    located: count,
    without_location: count,
    truncated: z.boolean().catch(false),
  }),
});
export type AreaMapResult = z.infer<typeof mapSchema>;

interface CallOptions { token: string; signal?: AbortSignal; locale?: "en" | "ar" }

export function fetchHotelAreas(options: CallOptions): Promise<HotelArea[]> {
  return apiRequest("api/v1/b2b/hotel-areas", {
    ...options,
    parse: (value) => {
      const data = z.object({ data: z.array(z.unknown()) }).parse(value).data;
      return data.flatMap((item) => { const parsed = areaSchema.safeParse(item); return parsed.success ? [parsed.data] : []; });
    },
  });
}

/** The map request body: the stay from the search form plus the area. Never any user coordinates. */
export function toAreaMapRequest(area: string, criteria: HotelSearchCriteria, language: "en" | "ar") {
  return {
    area,
    checkin: criteria.checkIn,
    checkout: criteria.checkOut,
    residency: (criteria.nationality ?? "EG").toLowerCase(),
    language,
    guests: criteria.rooms.map((room) => ({ adults: room.adults, children: room.childAges.map(Number) })),
  };
}

export function fetchAreaMap(body: ReturnType<typeof toAreaMapRequest>, options: CallOptions): Promise<AreaMapResult> {
  return apiRequest("api/v1/b2b/hotels/map", { method: "POST", body, timeoutMs: 60000, ...options, parse: (value) => mapSchema.parse(value) });
}
