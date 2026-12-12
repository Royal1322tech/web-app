import { useEffect, useState } from "react";
import type { HotelSearchCriteria } from "@/features/home/schemas/hotel-search.schema";
import { useLocale } from "@/features/localization/locale-provider";
import { useTravelPreferences } from "@/features/preferences/travel-preferences";
import { classifyB2BSearchError, isB2BSearchCurrency, toB2BHotelSearchRequest, type B2BSearchFailure } from "../api/b2b-hotel-search";
import { fetchTopRatedHotels, topRatedQuery, type TopRatedHotel } from "../api/top-rated-hotels";
import { findDestination } from "../data/destinations";

export type TopRatedState =
  | { status: "loading" }
  | { status: "error"; failure: B2BSearchFailure }
  | { status: "done"; hotels: TopRatedHotel[] };

/**
 * Top star-rated hotels around a built-in destination's coordinates (never the device's location).
 * A change of destination, language, currency or nationality aborts the earlier request, and a reply
 * is only shown for the exact query that asked for it.
 */
export function useTopRatedHotels(criteria: HotelSearchCriteria): { state: TopRatedState; retry: () => void } {
  const { locale } = useLocale();
  const preferences = useTravelPreferences();
  const language = locale === "ar" ? "ar" : "en";
  const currency = isB2BSearchCurrency(preferences.currency) ? preferences.currency : "USD";
  const point = findDestination(criteria.destination)?.point;
  const request = point ? toB2BHotelSearchRequest(criteria, point, { language, currency }) : null;
  const query = request ? topRatedQuery(request) : "";
  const [attempt, setAttempt] = useState(0);
  const key = `${attempt}:${query}`;
  const [settled, setSettled] = useState<{ key: string; state: TopRatedState } | null>(null);

  useEffect(() => {
    if (!query) return;
    const controller = new AbortController();
    const settle = (state: TopRatedState) => { if (!controller.signal.aborted) setSettled({ key, state }); };
    // Deferred so a mount that is immediately undone (React Strict Mode in development) sends nothing.
    const timer = setTimeout(() => {
      fetchTopRatedHotels(query, { locale: language, signal: controller.signal })
        .then((hotels) => settle({ status: "done", hotels }))
        .catch((error: unknown) => settle({ status: "error", failure: classifyB2BSearchError(error) }));
    }, 0);
    return () => { clearTimeout(timer); controller.abort(); };
    // `language` is part of `query`, which `key` contains.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  const state: TopRatedState = !query
    ? { status: "error", failure: "validation" }
    : settled?.key === key ? settled.state : { status: "loading" };
  return { state, retry: () => setAttempt((value) => value + 1) };
}
