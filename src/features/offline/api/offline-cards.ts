import { z } from "zod";

/*
 * Offline (Royal-contracted) hotels as they appear in search, map and offers replies (Offline Deals
 * contract, 2026-12-14). They are a separate union member marked `source: "offline"`: `hid` is null and
 * their IDs never go to the supplier rooms, select, prebook, confirm or favourites requests.
 * `property_key` identifies the property across views, `property_id` is used for navigation.
 * Money is integer minor units (USD cents), already marked up: shown as sent, never converted.
 */
export const isOfflineId = (value: string) => /^[A-Za-z0-9-]{1,64}$/.test(value);
const id = z.string().refine(isOfflineId);
const text = z.string().trim().min(1).nullable().optional().catch(null).transform((value) => value ?? null);
const count = z.number().int().nonnegative().nullable().optional().catch(null).transform((value) => value ?? null);
const latitude = z.number().min(-90).max(90);
const longitude = z.number().min(-180).max(180);

/** The photo's ID from a protected photo URL; the URL itself is never loaded without authorization. */
export function photoIdOf(url: unknown): string | null {
  if (typeof url !== "string") return null;
  return /\/offline-photos\/([A-Za-z0-9-]{1,64})(?:[?#]|$)/.exec(url)?.[1] ?? null;
}

const identity = { source: z.literal("offline"), property_key: z.string().regex(/^offline:[A-Za-z0-9-]{1,64}$/), property_id: id, offer_id: id };

/** The card of search and offers replies. */
export const offlineCardSchema = z.object({
  ...identity,
  name: z.string().trim().min(1),
  address: text,
  stars: z.number().min(0).max(5).nullable().optional().catch(null).transform((value) => value || null),
  latitude: latitude.nullable().optional().catch(null).transform((value) => value ?? null),
  longitude: longitude.nullable().optional().catch(null).transform((value) => value ?? null),
  board: text,
  kind: text,
  description: text,
  room_name: text,
  max_adults: count,
  max_children: count,
  max_child_age: count,
  image: z.unknown(),
  photos: z.array(z.unknown()).catch([]),
  amenities: z.array(z.unknown()).catch([]).transform((items) => items.flatMap((item) => { const label = typeof item === "string" ? item : (item as { name?: unknown } | null)?.name; return typeof label === "string" && label.trim() ? [label.trim()] : []; })),
  confirmation_mode: text,
  price_minor: z.number().int().nonnegative(),
  currency: z.string().regex(/^[A-Z]{3}$/),
  booking_enabled: z.boolean().catch(false),
}).transform(({ image, photos, ...card }) => {
  const fromList = photos.flatMap((photo) => {
    const value = (photo as { id?: unknown } | null)?.id;
    return typeof value === "string" && isOfflineId(value) ? [value] : [];
  });
  const cover = photoIdOf(image);
  return { ...card, photoIds: [...new Set([...(cover ? [cover] : []), ...fromList])] };
});
export type OfflineCard = z.infer<typeof offlineCardSchema>;

/** What the shared hotel card and map keep for an offline property. */
export interface OfflineDeal {
  propertyId: string;
  offerId: string;
  propertyKey: string;
  roomName: string | null;
  board: string | null;
  photoId: string | null;
  /** The cheapest matching offer's total in minor units (USD cents), as the backend priced it. */
  priceMinor: number;
  currency: string;
}

/** Map markers carry no price. */
export const offlineMarkerSchema = z.object({
  ...identity,
  name: z.string().trim().min(1),
  address: text,
  stars: z.number().min(0).max(5).nullable().optional().catch(null).transform((value) => value || null),
  latitude,
  longitude,
  image: z.unknown(),
});

/** Which sources a search or map reply covers. Unknown values are kept as they are (never "available"). */
export interface SourceStatus { ratehawk: string | null; offline: string | null }
export function readSources(data: unknown): { sources: SourceStatus | null; partial: boolean } {
  const value = data as { source_status?: unknown; partial_results?: unknown } | null | undefined;
  const status = value?.source_status as { ratehawk?: unknown; offline?: unknown } | null | undefined;
  return {
    sources: status && typeof status === "object"
      ? { ratehawk: typeof status.ratehawk === "string" ? status.ratehawk : null, offline: typeof status.offline === "string" ? status.offline : null }
      : null,
    partial: value?.partial_results === true,
  };
}

export const offlineOffersPath = (propertyId: string, stayQuery: string) => `/offline-properties/${encodeURIComponent(propertyId)}/offers?${stayQuery}`;
