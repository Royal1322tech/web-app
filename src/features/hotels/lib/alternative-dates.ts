import { addDays, nightsBetween } from "@/lib/stay-dates";

/*
 * Alternative dates: the UI model only. There is no backend endpoint for nearby-date prices yet, so
 * this file defines what the chart needs to draw, not an API contract. A day is never filled in or
 * estimated: an available day needs a price from the source, otherwise it is shown as "not retrieved".
 */
export type AlternativeDayStatus = "available" | "unavailable" | "error";
export interface AlternativeDay {
  /** Check-in date, YYYY-MM-DD. */
  date: string;
  status: AlternativeDayStatus;
  /** Lowest price for the stay starting that day, as sent (decimal string). Only on available days. */
  price: { amount: string; currency: string } | null;
}

/** Where the days come from. Null until a backend source exists: the section then keeps its "not available yet" note. */
export interface AlternativeDatesSource {
  load: (signal: AbortSignal) => Promise<AlternativeDay[]>;
}

/**
 * "off" (default): the old note. "on": enabled, but with no source yet it is still the note.
 * "mock": test builds only; days come from the test page, never from the bundle.
 */
export type AlternativeDatesMode = "off" | "on" | "mock";
const flag = import.meta.env.VITE_ENABLE_ALTERNATIVE_DATES;
export const alternativeDatesMode: AlternativeDatesMode = flag === "mock" ? "mock" : flag === "true" ? "on" : "off";

declare global {
  interface Window { __royalAlternativeDatesMock?: { days: unknown[]; delayMs?: number; fail?: boolean } }
}

const isDay = (value: string) => /^\d{4}-\d{2}-\d{2}$/.test(value);

/**
 * Keeps usable days only, sorted and de-duplicated, from today on. A day claiming to be available
 * without a numeric positive price becomes "error" (price not retrieved), never a guess.
 */
export function normalizeDays(input: readonly unknown[], today: string): AlternativeDay[] {
  const byDate = new Map<string, AlternativeDay>();
  for (const item of input) {
    if (!item || typeof item !== "object") continue;
    const raw = item as { date?: unknown; status?: unknown; price?: unknown };
    if (typeof raw.date !== "string" || !isDay(raw.date) || raw.date < today) continue;
    const status = raw.status === "available" || raw.status === "unavailable" || raw.status === "error" ? raw.status : "error";
    const price = raw.price as { amount?: unknown; currency?: unknown } | null | undefined;
    const valid = !!price && typeof price.amount === "string" && /^\d+(\.\d+)?$/.test(price.amount) && Number(price.amount) > 0 && typeof price.currency === "string" && /^[A-Z]{3}$/.test(price.currency);
    if (status === "available") byDate.set(raw.date, valid ? { date: raw.date, status, price: { amount: price!.amount as string, currency: price!.currency as string } } : { date: raw.date, status: "error", price: null });
    else byDate.set(raw.date, { date: raw.date, status, price: null });
  }
  return [...byDate.values()].sort((a, b) => a.date.localeCompare(b.date));
}

/** The cheapest available day (first one on a tie), or null when none has a price. */
export function lowestDay(days: readonly AlternativeDay[]): AlternativeDay | null {
  let best: AlternativeDay | null = null;
  for (const day of days) {
    if (day.status !== "available" || !day.price) continue;
    if (!best || Number(day.price.amount) < Number(best!.price!.amount)) best = day;
  }
  return best;
}

/** The same stay (nights, rooms, guests, nationality) moved to a new check-in. */
export function shiftedStay<T extends { checkIn: string; checkOut: string }>(criteria: T, date: string): T {
  return { ...criteria, checkIn: date, checkOut: addDays(date, Math.max(1, nightsBetween(criteria.checkIn, criteria.checkOut))) };
}

/** The test-build source: reads the days a test placed on the window. Nothing is bundled. */
export function mockSource(): AlternativeDatesSource | null {
  return {
    load: (signal) => new Promise((resolve, reject) => {
      const mock = window.__royalAlternativeDatesMock;
      const timer = window.setTimeout(() => (!mock || mock.fail ? reject(new Error("alternative dates unavailable")) : resolve(mock.days as AlternativeDay[])), mock?.delayMs ?? 0);
      signal.addEventListener("abort", () => { window.clearTimeout(timer); reject(new DOMException("aborted", "AbortError")); });
    }),
  };
}

export const alternativeDatesSource = (): AlternativeDatesSource | null => (alternativeDatesMode === "mock" ? mockSource() : null);
