import { useSyncExternalStore } from "react";
import { apiAuthEnabled } from "@/features/auth/auth-config";
import { b2bSession } from "@/features/auth/b2b-session";

/*
 * Saved hotels and rooms, shared by every heart button, the header and the Favourites page.
 *
 * Saved in this browser's localStorage, so they survive a refresh. With real sign-in each user of each
 * company has a separate list (the key holds the company and user IDs from /b2b/me); signed out, nothing
 * is read or written. Items keep only stable IDs (the hotel hid, and the room name for a room) plus the
 * display details the card already showed: never prices, rooms/selection/booking tokens or rate indexes.
 */
export type FavouriteKind = "hotel" | "room";
/** What a live (API) card showed, so the Favourites page can show it again without a request. */
export interface FavouriteSnapshot { name: string | null; address: string | null; stars: number | null; image: string | null; hotelName: string | null; bedding: string | null }
export interface FavouriteItem { kind: FavouriteKind; hotelId: string; roomId?: string; savedAt: string; live?: FavouriteSnapshot }
export type FavouriteTarget = Omit<FavouriteItem, "savedAt">;
export const favouriteKey = (item: Pick<FavouriteItem, "kind" | "hotelId" | "roomId">) => (item.kind === "room" ? `room:${item.hotelId}:${item.roomId}` : `hotel:${item.hotelId}`);
/** A stable room ID from its name (the API has no room ID; rate indexes and tokens change per search). */
export const liveRoomId = (roomName: string) => roomName.trim().replace(/\s+/g, " ").toLowerCase();

export interface FavouritesAdapter {
  list(): Promise<FavouriteItem[]>;
  add(item: FavouriteItem): Promise<void>;
  remove(item: FavouriteItem): Promise<void>;
}

const DEMO_KEY = "royal-vacation.favourites.v2";
const LEGACY_KEY = "royal-vacation.favourites.v1";
const ACCOUNT_PREFIX = "royal-vacation.favourites.v3";
const text = (value: unknown, max = 500) => (typeof value === "string" && value.trim() ? value.trim().slice(0, max) : null);
function readSnapshot(value: unknown): FavouriteSnapshot | undefined {
  if (!value || typeof value !== "object") return undefined;
  const v = value as Record<string, unknown>;
  return { name: text(v.name), address: text(v.address), stars: typeof v.stars === "number" && v.stars > 0 && v.stars <= 5 ? v.stars : null, image: text(v.image, 2000), hotelName: text(v.hotelName), bedding: text(v.bedding) };
}
function readItem(value: unknown): FavouriteItem | null {
  if (!value || typeof value !== "object") return null;
  const v = value as Record<string, unknown>;
  const ok = (v.kind === "hotel" || (v.kind === "room" && typeof v.roomId === "string" && v.roomId.length > 0)) && typeof v.hotelId === "string" && v.hotelId.length > 0 && typeof v.savedAt === "string";
  if (!ok) return null;
  const live = readSnapshot(v.live);
  return { kind: v.kind as FavouriteKind, hotelId: v.hotelId as string, ...(v.kind === "room" ? { roomId: v.roomId as string } : {}), savedAt: v.savedAt as string, ...(live ? { live } : {}) };
}

/** This browser's storage under one key (the v1 list of hotel IDs is carried over once in demo builds). */
export function localAdapter(key: string): FavouritesAdapter {
  const write = (items: FavouriteItem[]) => localStorage.setItem(key, JSON.stringify(items));
  return {
    async list() {
      try {
        const stored: unknown = JSON.parse(localStorage.getItem(key) ?? "null");
        if (Array.isArray(stored)) return stored.flatMap((item) => readItem(item) ?? []);
        if (key !== DEMO_KEY) return [];
        const legacy: unknown = JSON.parse(localStorage.getItem(LEGACY_KEY) ?? "[]");
        return Array.isArray(legacy) ? [...new Set(legacy.filter((id): id is string => typeof id === "string"))].map((hotelId) => ({ kind: "hotel" as const, hotelId, savedAt: new Date(0).toISOString() })) : [];
      } catch { return []; }
    },
    async add(item) { write([...state.items.filter((other) => favouriteKey(other) !== favouriteKey(item)), item]); },
    async remove(item) { write(state.items.filter((other) => favouriteKey(other) !== favouriteKey(item))); },
  };
}

/** The storage key for whoever is signed in now; null when signed out with real sign-in. */
function currentScope(): string | null {
  if (!apiAuthEnabled) return DEMO_KEY;
  const session = b2bSession.getSnapshot();
  return session.status === "active" ? `${ACCOUNT_PREFIX}:${session.identity.company.id}:${session.identity.user.id}` : null;
}
let scope = currentScope();
let adapter: FavouritesAdapter | null = scope ? localAdapter(scope) : null;
/** Favourites are part of the product in every build; the hearts hide only while signed out. */
export const favouritesAvailable = true;

type Status = "idle" | "loading" | "ready" | "error";
interface State { status: Status; signedIn: boolean; items: FavouriteItem[]; pending: string[]; notice: { text: "added" | "removed" | "failed"; kind: FavouriteKind; at: number } | null }
let state: State = { status: "idle", signedIn: scope !== null, items: [], pending: [], notice: null };
const listeners = new Set<() => void>();
const set = (patch: Partial<State>) => { state = { ...state, ...patch }; listeners.forEach((listener) => listener()); };

export const favourites = {
  get: () => state,
  /** Loads once (and again on retry); every card shares the result, so there is no request per card. */
  load(force = false) {
    const source = adapter;
    if (!source || (!force && (state.status === "loading" || state.status === "ready"))) return;
    set({ status: "loading" });
    source.list().then((items) => { if (adapter === source) set({ status: "ready", items }); }, () => { if (adapter === source) set({ status: "error" }); });
  },
  isSaved: (key: string) => state.items.some((item) => favouriteKey(item) === key),
  /** Optimistic, one request per item at a time; a failure restores the previous state. */
  async toggle(target: FavouriteTarget) {
    const source = adapter;
    if (!source || state.status !== "ready") return;
    const key = favouriteKey(target);
    if (state.pending.includes(key)) return;
    const before = state.items;
    const saved = before.some((item) => favouriteKey(item) === key);
    const item: FavouriteItem = { ...target, savedAt: new Date().toISOString() };
    set({ pending: [...state.pending, key], items: saved ? before.filter((other) => favouriteKey(other) !== key) : [...before, item] });
    try {
      if (saved) await source.remove(item); else await source.add(item);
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
// Sign-in, sign-out or another account: switch to that account's list; nothing from the previous one stays.
if (apiAuthEnabled) b2bSession.subscribe(() => {
  const next = currentScope();
  if (next === scope) return;
  scope = next;
  adapter = next ? localAdapter(next) : null;
  set({ status: "idle", signedIn: next !== null, items: [], pending: [], notice: null });
  if (next) favourites.load();
});
// Another tab changed this account's saved list.
if (typeof window !== "undefined") window.addEventListener("storage", (event) => { if (event.key === scope && state.status === "ready") favourites.load(true); });

export function useFavourites(): State {
  return useSyncExternalStore((listener) => { listeners.add(listener); return () => listeners.delete(listener); }, () => state, () => state);
}
