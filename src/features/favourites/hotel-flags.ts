/*
 * How search, map and rooms replies pass their is_favorite flags to the favourites store without
 * importing it (this file has no dependencies, so API modules stay usable on their own). Every
 * request and change takes a tick; see favourites-store for how ticks order replies.
 */
export type HotelFlags = readonly (readonly [number | null, boolean | null])[];
let tick = 0;
let receiver: ((flags: HotelFlags, requestedAt: number) => void) | null = null;
export const hotelFlags = {
  clock: () => ++tick,
  publish(flags: HotelFlags, requestedAt: number) { receiver?.(flags, requestedAt); },
  receive(handler: typeof receiver) { receiver = handler; },
};
