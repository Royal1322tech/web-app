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
