import { z } from "zod";
import { apiRequest } from "@/lib/api/client";

/*
 * GET /api/v1/b2b/hotels/suggest?q=&language=&limit= (backend PR "hotel catalogue, name suggestions").
 * Permission hotels.view, 60 requests a minute. q: 2–100 characters; language en | ar; limit 1–10.
 * 200 { success, code: "OK", scope, data: [{ hid, name, address, city, country_code, stars,
 * latitude, longitude, image }] }. The backend reads its own hotel catalogue only (no supplier
 * call per keystroke); in the sandbox only hotels near sandbox destinations are returned.
 */
const nullableText = z.string().trim().min(1).nullable().optional().catch(null).transform((value) => value ?? null);
const suggestionSchema = z.object({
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
export type HotelSuggestion = z.infer<typeof suggestionSchema>;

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
      return data.flatMap((item) => { const parsed = suggestionSchema.safeParse(item); return parsed.success ? [parsed.data] : []; });
    },
  });
}

/** A destination value for the rooms URL: the city as a slug ("Los Angeles" → "los-angeles"). Display/back-link only. */
export function citySlug(city: string | null): string | null {
  const slug = (city ?? "").trim().toLowerCase().normalize("NFKD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
  return /^[a-z][a-z0-9-]{1,39}$/.test(slug) ? slug : null;
}
