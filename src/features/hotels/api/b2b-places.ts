import { z } from "zod";
import { apiRequest } from "@/lib/api/client";

/*
 * "Search for a place" on the map, through the Royal backend only (the provider key never reaches
 * the browser):
 * GET /api/v1/b2b/places/suggest?q&destination&language&session_token → { data: [{ place_id, name, address? }] }
 * GET /api/v1/b2b/places/details?place_id&destination&language&session_token
 *      → { data: { name, address|null, latitude, longitude } }
 * One session token (UUID) per typing session, reused for the details call, then discarded.
 * place_id is opaque (e.g. "osm-W…"): never parsed or rebuilt. Suggestions expire after 10 minutes.
 * Enabled by VITE_ENABLE_PLACES_SEARCH=true; the backend's provider is Photon/OpenStreetMap, which
 * matches the Leaflet/OpenStreetMap map.
 */
export const placesSearchEnabled = import.meta.env.VITE_ENABLE_PLACES_SEARCH === "true";
export const PLACE_QUERY_MIN = 2;
export const PLACE_RADIUS = { min: 500, max: 10000, default: 2000 } as const;

const suggestionSchema = z.object({
  place_id: z.string().trim().min(1).max(512),
  name: z.string().trim().min(1),
  address: z.string().trim().min(1).nullable().optional().catch(null).transform((value) => value ?? null),
});
export type PlaceSuggestion = z.infer<typeof suggestionSchema>;

const detailsSchema = z.object({
  name: z.string().trim().min(1),
  address: z.string().trim().min(1).nullable().optional().catch(null).transform((value) => value ?? null),
  latitude: z.number().min(-90).max(90),
  longitude: z.number().min(-180).max(180),
});
export type PlaceDetails = z.infer<typeof detailsSchema>;

interface CallOptions { token: string; signal?: AbortSignal; locale?: "en" | "ar" }
interface PlaceScope { destination: string; language: "en" | "ar"; sessionToken: string }

export function newPlacesSession(): string {
  return crypto.randomUUID();
}

/** Clamp a radius to whole metres within the backend's 500–10000 m range. */
export function clampRadius(value: number): number {
  if (!Number.isFinite(value)) return PLACE_RADIUS.default;
  return Math.min(PLACE_RADIUS.max, Math.max(PLACE_RADIUS.min, Math.round(value)));
}

const dataOf = (value: unknown) => (value && typeof value === "object" && "data" in value ? (value as { data: unknown }).data : value);

export function fetchPlaceSuggestions(query: string, scope: PlaceScope, options: CallOptions): Promise<PlaceSuggestion[]> {
  const params = new URLSearchParams({ q: query, destination: scope.destination, language: scope.language, session_token: scope.sessionToken });
  return apiRequest(`api/v1/b2b/places/suggest?${params}`, {
    ...options,
    parse: (value) => {
      const list = dataOf(value);
      if (!Array.isArray(list)) return [];
      return list.flatMap((item) => { const parsed = suggestionSchema.safeParse(item); return parsed.success ? [parsed.data] : []; });
    },
  });
}

export function fetchPlaceDetails(placeId: string, scope: PlaceScope, options: CallOptions): Promise<PlaceDetails> {
  const params = new URLSearchParams({ place_id: placeId, destination: scope.destination, language: scope.language, session_token: scope.sessionToken });
  return apiRequest(`api/v1/b2b/places/details?${params}`, { ...options, parse: (value) => detailsSchema.parse(dataOf(value)) });
}
