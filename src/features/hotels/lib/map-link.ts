/**
 * "View location": the hotel's verified coordinates (backend `latitude`/`longitude`, both nullable),
 * shown on the in-site map. Coordinates come from the B2B search card or the rooms reply.
 */
export interface HotelCoordinates {
  latitude: number | null;
  longitude: number | null;
}

/** A finite coordinate within [-limit, limit], or null. */
export function readCoordinate(value: unknown, limit: number): number | null {
  return typeof value === "number" && Number.isFinite(value) && value >= -limit && value <= limit ? value : null;
}

export interface HotelLocationInput {
  name?: string | null;
  address?: string | null;
  /** Kept for callers; the in-site map doesn't need it. */
  city?: string | null;
  latitude?: unknown;
  longitude?: unknown;
}
