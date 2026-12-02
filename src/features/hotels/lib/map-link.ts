/**
 * "View location": a Google Maps search link for a hotel's coordinates, opened in a new tab.
 * No API key, no embedded map and no extra request. Coordinates come from the B2B search card or
 * the rooms reply (backend `latitude`/`longitude`, both nullable).
 */
export interface HotelCoordinates {
  latitude: number | null;
  longitude: number | null;
}

/** A finite coordinate within [-limit, limit], or null. */
export function readCoordinate(value: unknown, limit: number): number | null {
  return typeof value === "number" && Number.isFinite(value) && value >= -limit && value <= limit ? value : null;
}

/** The maps link, or null when either coordinate is missing or out of range. */
export function googleMapsUrl(latitude: unknown, longitude: unknown): string | null {
  const lat = readCoordinate(latitude, 90);
  const lng = readCoordinate(longitude, 180);
  if (lat === null || lng === null) return null;
  return `https://www.google.com/maps/search/?api=1&query=${lat},${lng}`;
}

export interface HotelLocationInput {
  name?: string | null;
  address?: string | null;
  city?: string | null;
  /** Only a Google Place ID verified to belong to this hotel. No such data exists today, so callers don't pass it. */
  googlePlaceId?: string | null;
  latitude?: unknown;
  longitude?: unknown;
}

const clean = (value: string | null | undefined) => value?.replace(/\s+/g, " ").trim() || "";

/**
 * Google Maps link for a hotel. "place" = identified by name plus address and/or city (never the
 * name alone: similar names such as "Savoy Park" and "Savoy Suites" would collide). A verified
 * Google Place ID adds query_place_id. Otherwise coordinates → "coordinates"; nothing usable → null.
 */
export function hotelMapsLink(input: HotelLocationInput): { href: string; kind: "place" | "coordinates" } | null {
  const name = clean(input.name);
  const address = clean(input.address);
  const city = clean(input.city);
  if (name && (address || city)) {
    const parts = [name, address];
    if (city && !address.toLowerCase().split(",").some((part) => part.trim() === city.toLowerCase())) parts.push(city);
    const params = new URLSearchParams({ api: "1", query: parts.filter(Boolean).join(", ") });
    const placeId = clean(input.googlePlaceId);
    if (placeId) params.set("query_place_id", placeId);
    return { href: `https://www.google.com/maps/search/?${params}`, kind: "place" };
  }
  const href = googleMapsUrl(input.latitude, input.longitude);
  return href ? { href, kind: "coordinates" } : null;
}
