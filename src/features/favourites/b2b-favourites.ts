import { z } from "zod";
import { apiRequest } from "@/lib/api/client";

/*
 * Saved hotels on the server (auth:sanctum + hotels.view; 60 requests a minute).
 * - GET    /api/v1/b2b/favorites/hotels?page=&per_page=(1–50) → { success, data: Laravel paginator }
 * - POST   /api/v1/b2b/favorites/hotels { hid, language }     → 201 new, 200 already saved
 * - DELETE /api/v1/b2b/favorites/hotels/{hid}                 (by hid, not the record id)
 * An item: id, hid, supplier_code, is_favorite, created_at, plus a hotel snapshot (name, address,
 * stars, image, latitude, longitude) that may be null or missing. Malformed items are dropped.
 * Rooms have no server endpoint: they stay in this browser (see favourites-store).
 */
const optionalText = z.string().trim().min(1).max(2000).nullable().optional().catch(null).transform((value) => value ?? null);
const favouriteHotelSchema = z.object({
  hid: z.number().int().positive(),
  name: optionalText,
  address: optionalText,
  stars: z.number().min(0).max(5).nullable().optional().catch(null).transform((value) => (value ? value : null)),
  image: optionalText,
  latitude: z.number().min(-90).max(90).nullable().optional().catch(null).transform((value) => value ?? null),
  longitude: z.number().min(-180).max(180).nullable().optional().catch(null).transform((value) => value ?? null),
  created_at: optionalText,
});
export type FavouriteHotel = z.infer<typeof favouriteHotelSchema>;

const envelopeSchema = z.object({
  data: z.object({
    data: z.array(z.unknown()),
    current_page: z.number().int().positive(),
    last_page: z.number().int().positive(),
    per_page: z.number().int().positive(),
    total: z.number().int().nonnegative(),
  }),
});
export interface FavouriteHotelPage { items: FavouriteHotel[]; page: number; lastPage: number; total: number }

type Options = { token: string; signal?: AbortSignal };
const base = "api/v1/b2b/favorites/hotels";
export const FAVOURITE_HOTELS_PER_PAGE = 24;

export function listFavouriteHotels(page: number, options: Options): Promise<FavouriteHotelPage> {
  const params = new URLSearchParams({ page: String(Math.max(1, Math.floor(page))), per_page: String(FAVOURITE_HOTELS_PER_PAGE) });
  return apiRequest(`${base}?${params}`, {
    ...options,
    parse: (value) => {
      const { data } = envelopeSchema.parse(value);
      const items = data.data.flatMap((item) => { const parsed = favouriteHotelSchema.safeParse(item); return parsed.success ? [parsed.data] : []; });
      return { items, page: data.current_page, lastPage: data.last_page, total: data.total };
    },
  });
}

export function addFavouriteHotel(hid: number, language: "en" | "ar", options: Options): Promise<void> {
  return apiRequest(base, { method: "POST", body: { hid, language }, ...options, parse: () => undefined });
}

export function removeFavouriteHotel(hid: number, options: Options): Promise<void> {
  return apiRequest(`${base}/${hid}`, { method: "DELETE", ...options, parse: () => undefined });
}
