import { useSyncExternalStore } from "react";
import { apiAuthEnabled } from "@/features/auth/auth-config";

/*
 * Saved hotels and rooms, shared by every heart button, the header and the Favourites page.
 *
 * Persistence goes through a FavouritesAdapter. The B2B API has no favourites endpoints yet
 * (GET/POST/DELETE /api/v1/b2b/favorites… all answer 404 on staging, checked 2026-12-07), so real
 * sign-in builds have NO adapter: the feature stays hidden there rather than pretending to save to the
 * account. Demo builds (sample hotels only) keep the existing browser-only storage, which the page says.
 * See docs/favourites-backend-contract.md for the contract a backend adapter needs.
 */
export type FavouriteKind = "hotel" | "room";
export interface FavouriteItem { kind: FavouriteKind; hotelId: string; roomId?: string; savedAt: string }
export const favouriteKey = (item: Pick<FavouriteItem, "kind" | "hotelId" | "roomId">) => (item.kind === "room" ? `room:${item.hotelId}:${item.roomId}` : `hotel:${item.hotelId}`);

export interface FavouritesAdapter {
  list(): Promise<FavouriteItem[]>;
  add(item: FavouriteItem): Promise<void>;
  remove(item: FavouriteItem): Promise<void>;
}

const KEY = "royal-vacation.favourites.v2";
const LEGACY_KEY = "royal-vacation.favourites.v1";
const valid = (value: unknown): value is FavouriteItem => {
  if (!value || typeof value !== "object") return false;
  const v = value as Record<string, unknown>;
  return (v.kind === "hotel" || (v.kind === "room" && typeof v.roomId === "string" && v.roomId.length > 0)) && typeof v.hotelId === "string" && v.hotelId.length > 0 && typeof v.savedAt === "string";
};

/** Demo builds only: this browser's storage (the v1 list of hotel IDs is carried over once). */
export const browserAdapter: FavouritesAdapter = {
  async list() {
    try {
      const stored: unknown = JSON.parse(localStorage.getItem(KEY) ?? "null");
      if (Array.isArray(stored)) return stored.filter(valid);
      const legacy: unknown = JSON.parse(localStorage.getItem(LEGACY_KEY) ?? "[]");
      return Array.isArray(legacy) ? [...new Set(legacy.filter((id): id is string => typeof id === "string"))].map((hotelId) => ({ kind: "hotel" as const, hotelId, savedAt: new Date(0).toISOString() })) : [];
    } catch { return []; }
  },
  async add(item) { write([...read().filter((other) => favouriteKey(other) !== favouriteKey(item)), item]); },
  async remove(item) { write(read().filter((other) => favouriteKey(other) !== favouriteKey(item))); },
};
function read(): FavouriteItem[] { return state.items; }
function write(items: FavouriteItem[]) { localStorage.setItem(KEY, JSON.stringify(items)); }

/** The adapter for this build, or null when favourites can't be saved (real sign-in: no API yet). */
export const favouritesAdapter: FavouritesAdapter | null = apiAuthEnabled ? null : browserAdapter;
export const favouritesAvailable = favouritesAdapter !== null;

type Status = "idle" | "loading" | "ready" | "error";
interface State { status: Status; items: FavouriteItem[]; pending: string[]; notice: { text: "added" | "removed" | "failed"; kind: FavouriteKind; at: number } | null }
let state: State = { status: "idle", items: [], pending: [], notice: null };
const listeners = new Set<() => void>();
const set = (patch: Partial<State>) => { state = { ...state, ...patch }; listeners.forEach((listener) => listener()); };

export const favourites = {
  get: () => state,
  /** Loads once (and again on retry); every card shares the result, so there is no request per card. */
  load(force = false) {
    if (!favouritesAdapter || (!force && (state.status === "loading" || state.status === "ready"))) return;
    set({ status: "loading" });
    favouritesAdapter.list().then((items) => set({ status: "ready", items }), () => set({ status: "error" }));
  },
  isSaved: (key: string) => state.items.some((item) => favouriteKey(item) === key),
  /** Optimistic, one request per item at a time; a failure restores the previous state. */
  async toggle(target: Omit<FavouriteItem, "savedAt">) {
    if (!favouritesAdapter) return;
    const key = favouriteKey(target);
    if (state.pending.includes(key)) return;
    const before = state.items;
    const saved = before.some((item) => favouriteKey(item) === key);
    const item: FavouriteItem = { ...target, savedAt: new Date().toISOString() };
    set({ pending: [...state.pending, key], items: saved ? before.filter((other) => favouriteKey(other) !== key) : [...before, item] });
    try {
      if (saved) await favouritesAdapter.remove(item); else await favouritesAdapter.add(item);
      set({ notice: { text: saved ? "removed" : "added", kind: target.kind, at: Date.now() } });
    } catch {
      set({ items: before, notice: { text: "failed", kind: target.kind, at: Date.now() } });
    } finally {
      set({ pending: state.pending.filter((other) => other !== key) });
    }
  },
  /** Account switch / sign-out: nothing from the previous account stays in memory. */
  reset() { set({ status: "idle", items: [], pending: [], notice: null }); },
};
// Another tab changed the saved list.
if (typeof window !== "undefined") window.addEventListener("storage", (event) => { if (event.key === KEY && state.status === "ready") favourites.load(true); });

export function useFavourites(): State {
  return useSyncExternalStore((listener) => { listeners.add(listener); return () => listeners.delete(listener); }, () => state, () => state);
}
