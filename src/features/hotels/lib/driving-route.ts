import type { GeoPoint } from "./geo";

/*
 * Driving route between a hotel and a chosen place: road distance, estimated duration and the route
 * line. No routing source exists yet: it needs a backend endpoint (proposed contract in
 * PROJECT_STATUS.md), because public OSRM/Valhalla demo servers aren't for production use and a
 * provider key must never be shipped to the browser. Nothing here estimates or invents a route.
 *
 * VITE_ENABLE_DRIVING_ROUTES: unset/off (every real build) → no source; "mock" → test builds only,
 * where the route comes from the test page (window.__royalRouteMock). Nothing is bundled.
 */
export interface DrivingRoute {
  distanceMeters: number;
  durationSeconds: number;
  /** [latitude, longitude] pairs along the road. */
  path: [number, number][];
}
export type RouteSource = (from: GeoPoint, to: GeoPoint, signal: AbortSignal) => Promise<DrivingRoute>;

declare global {
  interface Window { __royalRouteMock?: { route?: { distance_meters: number; duration_seconds: number; path: [number, number][] }; fail?: boolean; delayMs?: number; calls?: number } }
}

const mode = import.meta.env.VITE_ENABLE_DRIVING_ROUTES === "mock" ? "mock" : "off";

/** Keeps only a complete, finite route; anything else is treated as a failure, never repaired. */
export function parseRoute(value: unknown): DrivingRoute {
  const raw = value as { distance_meters?: unknown; duration_seconds?: unknown; path?: unknown } | null;
  const finite = (n: unknown): n is number => typeof n === "number" && Number.isFinite(n) && n >= 0;
  const path = Array.isArray(raw?.path) ? raw.path.filter((p): p is [number, number] => Array.isArray(p) && p.length === 2 && finite(Math.abs(p[0])) && finite(Math.abs(p[1])) && Math.abs(p[0]) <= 90 && Math.abs(p[1]) <= 180) : [];
  if (!raw || !finite(raw.distance_meters) || !finite(raw.duration_seconds) || path.length < 2) throw new Error("Unusable route");
  return { distanceMeters: raw.distance_meters, durationSeconds: raw.duration_seconds, path };
}

const mockSource: RouteSource = (_from, _to, signal) => new Promise((resolve, reject) => {
  const mock = window.__royalRouteMock;
  if (mock) mock.calls = (mock.calls ?? 0) + 1;
  const timer = setTimeout(() => {
    if (!mock || mock.fail) reject(new Error("Route unavailable"));
    else { try { resolve(parseRoute(mock.route)); } catch (error) { reject(error); } }
  }, mock?.delayMs ?? 0);
  signal.addEventListener("abort", () => { clearTimeout(timer); reject(new DOMException("Aborted", "AbortError")); }, { once: true });
});

/** The routing source, or null when routes aren't available in this build. */
export const drivingRouteSource: RouteSource | null = mode === "mock" ? mockSource : null;

// One request per hotel/place pair per page session: repeated opens reuse it (ignored while aborted).
const cache = new Map<string, Promise<DrivingRoute>>();
const round = (point: GeoPoint) => `${point.latitude.toFixed(5)},${point.longitude.toFixed(5)}`;
export function cachedRoute(source: RouteSource, from: GeoPoint, to: GeoPoint, signal: AbortSignal): Promise<DrivingRoute> {
  const key = `${round(from)}>${round(to)}`;
  let pending = cache.get(key);
  if (!pending) {
    const controller = new AbortController();
    pending = source(from, to, controller.signal);
    cache.set(key, pending);
    pending.catch(() => cache.delete(key));
  }
  return new Promise((resolve, reject) => {
    if (signal.aborted) return reject(new DOMException("Aborted", "AbortError"));
    signal.addEventListener("abort", () => reject(new DOMException("Aborted", "AbortError")), { once: true });
    pending!.then(resolve, reject);
  });
}
