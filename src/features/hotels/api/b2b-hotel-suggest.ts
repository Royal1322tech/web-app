import { z } from "zod";
import { apiRequest } from "@/lib/api/client";
import { offlinePropertySchema, type OfflineProperty } from "./offline-property";

/*
 * GET /api/v1/b2b/hotels/suggest?q=&language=&limit= (backend PR "hotel catalogue, name suggestions").
 * Permission hotels.view, 60 requests a minute. q: 2–100 characters; language en | ar; limit 1–10.
 * 200 { success, code: "OK", scope, data: [{ hid, name, address, city, country_code, stars,
 * latitude, longitude, image }] }. The backend reads its own hotel catalogue only (no supplier
 * call per keystroke); in the sandbox only hotels near sandbox destinations are returned.
 * After the supplier rows, `data` may hold published Royal offline properties
 * ({ source: "offline", property_id (UUID), name, address, city, country_code, latitude, longitude },
 * no hid). They open the offline offers page and never reach a supplier endpoint.
 */
const nullableText = z.string().trim().min(1).nullable().optional().catch(null).transform((value) => value ?? null);
const supplierSchema = z.object({
  hid: z.number().int().positive(),
  name: z.string().trim().min(1),
  address: nullableText,
  city: nullableText,
  country_code: nullableText,
  stars: z.number().min(0).max(5).nullable().optional().catch(null).transform((value) => (value ? value : null)),
  latitude: z.number().min(-90).max(90).nullable().optional().catch(null).transform((value) => value ?? null),
  longitude: z.number().min(-180).max(180).nullable().optional().catch(null).transform((value) => value ?? null),
  image: z.string().trim().startsWith("https://").nullable().optional().catch(null).transform((value) => value ?? null),
});
/** A supplier (RateHawk) hotel: opens the rooms page by its numeric hid. */
export type SupplierSuggestion = z.infer<typeof supplierSchema> & { source: "supplier" };
/** A published Royal offline property: opens the offline offers page by its UUID. */
export type OfflineSuggestion = OfflineProperty;
export type HotelSuggestion = SupplierSuggestion | OfflineSuggestion;

/** Row identity for lists and selection: the numeric hid, or the UUID kept apart as offline:<uuid>. */
export const suggestionKey = (hotel: HotelSuggestion) => (hotel.source === "offline" ? `offline:${hotel.property_id}` : String(hotel.hid));

function parseSuggestion(item: unknown): HotelSuggestion[] {
  // Offline rows say so; anything else keeps the supplier shape (a numeric hid is required).
  if (item && typeof item === "object" && (item as { source?: unknown }).source === "offline") {
    const parsed = offlinePropertySchema.safeParse(item);
    return parsed.success ? [parsed.data] : [];
  }
  const parsed = supplierSchema.safeParse(item);
  return parsed.success ? [{ ...parsed.data, source: "supplier" }] : [];
}

export const HOTEL_QUERY_MIN = 2;
export const HOTEL_QUERY_MAX = 100;

export function fetchHotelSuggestions(query: string, language: "en" | "ar", options: { token: string; signal?: AbortSignal; limit?: number }): Promise<HotelSuggestion[]> {
  const q = query.trim().slice(0, HOTEL_QUERY_MAX);
  const params = new URLSearchParams({ q, language, limit: String(Math.min(10, Math.max(1, options.limit ?? 10))) });
  return apiRequest(`api/v1/b2b/hotels/suggest?${params}`, {
    token: options.token,
    signal: options.signal,
    locale: language,
    parse: (value) => {
      const data = z.object({ data: z.array(z.unknown()) }).parse(value).data;
      const seen = new Set<string>();
      return data.flatMap(parseSuggestion).filter((hotel) => { const key = suggestionKey(hotel); return seen.has(key) ? false : (seen.add(key), true); });
    },
  });
}

/** A destination value for the rooms URL: the city as a slug ("Los Angeles" → "los-angeles"). Display/back-link only. */
export function citySlug(city: string | null): string | null {
  const slug = (city ?? "").trim().toLowerCase().normalize("NFKD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
  return /^[a-z][a-z0-9-]{1,39}$/.test(slug) ? slug : null;
}
