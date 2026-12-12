import { z } from "zod";
import { apiRequest } from "@/lib/api/client";
import type { B2BHotelSearchRequest } from "./b2b-hotel-search";

/*
 * GET /topRated: public, no token. Up to ten hotels near a point, ranked by star rating and then
 * name. The reply carries no prices, distances, rooms or pages, so none are shown.
 */

const text = z.string().trim().min(1).nullable().optional().catch(null).transform((value) => value ?? null);

const hotelSchema = z.object({
  hid: z.number().int().positive().nullable().optional().catch(null).transform((value) => value ?? null),
  name: z.string().trim().min(1),
  stars: z.number().min(0).max(5).nullable().optional().catch(null).transform((value) => value ?? null),
  address: text,
  city: text,
  image_url: text,
});

export type TopRatedHotel = z.infer<typeof hotelSchema>;

const envelopeSchema = z.object({ data: z.array(z.unknown()) });

/** Items without the expected shape are dropped; a reply without a list is an error. */
export function parseTopRated(value: unknown): TopRatedHotel[] {
  return envelopeSchema.parse(value).data.flatMap((item) => {
    const parsed = hotelSchema.safeParse(item);
    return parsed.success ? [parsed.data] : [];
  });
}

/**
 * The hotel search values as a query string. `guests` is optional, and the server requires a
 * `children` list in every room it is given; a query string can't carry an empty list, so guests are
 * sent only when every room has a child.
 */
export function topRatedQuery(request: B2BHotelSearchRequest): string {
  const query = new URLSearchParams({
    checkin: request.checkin,
    checkout: request.checkout,
    latitude: String(request.latitude),
    longitude: String(request.longitude),
    radius: String(request.radius),
    language: request.language,
    currency: request.currency,
    residency: request.residency,
  });
  if (request.guests.every((room) => room.children.length > 0)) {
    request.guests.forEach((room, index) => {
      query.set(`guests[${index}][adults]`, String(room.adults));
      room.children.forEach((age, child) => query.set(`guests[${index}][children][${child}]`, String(age)));
    });
  }
  return query.toString();
}

export function fetchTopRatedHotels(query: string, options: { locale: "en" | "ar"; signal?: AbortSignal }): Promise<TopRatedHotel[]> {
  return apiRequest(`api/v1/topRated?${query}`, { ...options, parse: parseTopRated });
}
