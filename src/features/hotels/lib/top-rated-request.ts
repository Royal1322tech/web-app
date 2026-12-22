import { defaultSearchCriteria, DEFAULT_SEARCH_DESTINATION_ID } from "./default-hotel-search";
import { storedLocale } from "@/features/localization/locale-provider";
import { readTravelPreferences } from "@/features/preferences/travel-preferences";
import type { HotelSearchCriteria } from "@/features/home/schemas/hotel-search.schema";
import { toB2BHotelSearchRequest } from "../api/b2b-hotel-search";
import { fetchTopRatedHotels, topRatedQuery, type TopRatedHotel } from "../api/top-rated-hotels";
import { findDestination } from "../data/destinations";

/*
 * GET /topRated shared by its query (destination, stay, nationality and language; always USD). The home
 * page's boot prefetch and its section send one request between them, and a list already loaded is
 * reused for a few minutes. The list has no prices or availability.
 */
const TTL_MS = 5 * 60_000;

interface Entry {
  promise: Promise<TopRatedHotel[]>;
  controller: AbortController;
  users: number;
  settledAt: number | null;
  failed: boolean;
}
const cache = new Map<string, Entry>();

/**
 * The list is ranked by stars and carries no prices, so the user's display currency has no part in it: the
 * discovery request always uses USD. A change of currency never changes, refetches or empties the list, and the
 * stored preference is neither read nor written here (rooms, details and booking read it themselves).
 */
export const TOP_RATED_DISCOVERY_CURRENCY = "USD" as const;

export function topRatedRequestFor(criteria: HotelSearchCriteria, language: "en" | "ar"): string {
  const currency = TOP_RATED_DISCOVERY_CURRENCY;
  const point = findDestination(criteria.destination)?.point;
  const request = point ? toB2BHotelSearchRequest(criteria, point, { language, currency }) : null;
  return request ? topRatedQuery(request) : "";
}

/** The request is aborted only when every caller that passed a signal has left before the reply. */
export function loadTopRated(query: string, language: "en" | "ar", signal?: AbortSignal): Promise<TopRatedHotel[]> {
  const known = cache.get(query);
  const stale = !!known && known.settledAt !== null && Date.now() - known.settledAt > TTL_MS;
  let entry = known && !stale ? known : undefined;
  if (!entry) {
    const controller = new AbortController();
    const created: Entry = { controller, users: 0, settledAt: null, failed: false, promise: fetchTopRatedHotels(query, { locale: language, signal: controller.signal }) };
    created.promise.then(
      () => { created.settledAt = Date.now(); },
      () => {
        created.settledAt = Date.now();
        created.failed = true;
        // A failure nobody has seen yet is kept for the first caller, so it isn't silently sent twice.
        if (created.users > 0 && cache.get(query) === created) cache.delete(query);
      },
    );
    cache.set(query, created);
    entry = created;
  }
  const shared = entry;
  if (signal) {
    shared.users += 1;
    if (shared.failed) cache.delete(query);
    signal.addEventListener("abort", () => {
      shared.users -= 1;
      if (shared.users > 0 || shared.settledAt !== null) return;
      if (cache.get(query) === shared) cache.delete(query);
      shared.controller.abort();
    }, { once: true });
  }
  return shared.promise;
}

/** Sent at app boot on "/", alongside the session check. The endpoint is public: no token is sent. */
export function prefetchHomeTopRated() {
  const { nationality } = readTravelPreferences();
  const language = storedLocale();
  const query = topRatedRequestFor({ ...defaultSearchCriteria(nationality), destination: DEFAULT_SEARCH_DESTINATION_ID }, language);
  if (query) loadTopRated(query, language).catch(() => undefined);
}
