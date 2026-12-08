import { useSyncExternalStore } from "react";
import { ApiError } from "@/lib/api/client";
import { apiAuthEnabled } from "@/features/auth/auth-config";
import { b2bSession } from "@/features/auth/b2b-session";
import { addFavouriteHotel, removeFavouriteHotel } from "./b2b-favourites";
import { hotelFlags, type HotelFlags } from "./hotel-flags";

/*
 * Saved hotels and rooms, shared by every heart button, the header and the Favourites page.
 *
 * Saved in this browser's localStorage, so they survive a refresh. With real sign-in each user of each
 * company has a separate list (the key holds the company and user IDs from /b2b/me); signed out, nothing
 * is read or written. Items keep only stable IDs (the hotel hid, and the room name for a room) plus the
 * display details the card already showed: never prices, rooms/selection/booking tokens or rate indexes.
 *
 * With real sign-in, saved HOTELS live on the server (/b2b/favorites/hotels): their state comes from
 * the is_favorite flags in search, map and rooms replies and from the saved-hotels list, never from a
 * request per card. Hotel entries saved in this browser before that are left in storage untouched but
 * are not shown or uploaded. Saved ROOMS stay in this browser, per account.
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
  // Changes are made to what is stored, so entries this build doesn't show (old hotel entries with
  // real sign-in) are kept as they are.
  const stored = (): unknown[] => { try { const value: unknown = JSON.parse(localStorage.getItem(key) ?? "null"); return Array.isArray(value) ? value : state.items; } catch { return state.items; } };
  const without = (item: FavouriteItem) => stored().filter((other) => { const read = readItem(other); return !read || favouriteKey(read) !== favouriteKey(item); });
  const write = (items: unknown[]) => localStorage.setItem(key, JSON.stringify(items));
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
    async add(item) { write([...without(item), item]); },
    async remove(item) { write(without(item)); },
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
interface State {
  status: Status;
  signedIn: boolean;
  /** Local items: everything in demo builds; rooms only with real sign-in. */
  items: FavouriteItem[];
  /** Real sign-in: saved state of hotels the server has told us about, by hid. */
  hotels: Readonly<Record<string, boolean>>;
  pending: string[];
  notice: { text: "added" | "removed" | "failed" | "rate_limited"; kind: FavouriteKind; at: number } | null;
}
const empty = { items: [], hotels: {}, pending: [], notice: null };
let state: State = { status: "idle", signedIn: scope !== null, ...empty };
/** Whether the item behind a heart is saved. */
export function savedIn(current: State, target: Pick<FavouriteItem, "kind" | "hotelId" | "roomId">): boolean {
  if (apiAuthEnabled && target.kind === "hotel") return current.hotels[target.hotelId] === true;
  const key = favouriteKey(target);
  return current.items.some((item) => favouriteKey(item) === key);
}
const liveHotels = (target: Pick<FavouriteItem, "kind">) => apiAuthEnabled && target.kind === "hotel";
const visible = (items: FavouriteItem[]) => (apiAuthEnabled ? items.filter((item) => item.kind === "room") : items);

/*
 * Ordering for server hotel state: every request and change takes a tick; a reply only updates a
 * hotel when it was requested after the last change to that hotel, so an older search can't undo a
 * newer save or removal. Ticks from before an account switch are ignored.
 */
let firstTick = 0;
const stamps = new Map<string, number>();
let pausedUntil = 0;
const PAUSE_MS = 60_000;
const listeners = new Set<() => void>();
const set = (patch: Partial<State>) => { state = { ...state, ...patch }; listeners.forEach((listener) => listener()); };

export const favourites = {
  get: () => state,
  /** Loads once (and again on retry); every card shares the result, so there is no request per card. */
  load(force = false) {
    const source = adapter;
    if (!source || (!force && (state.status === "loading" || state.status === "ready"))) return;
    set({ status: "loading" });
    source.list().then((items) => { if (adapter === source) set({ status: "ready", items: visible(items) }); }, () => { if (adapter === source) set({ status: "error" }); });
  },
  /** A tick to pass to applyHotelFlags, taken before the request is sent. */
  clock: hotelFlags.clock,
  /** Saved flags from a search, map, rooms or saved-hotels reply (null: the reply didn't say). */
  applyHotelFlags(flags: HotelFlags, requestedAt: number) {
    if (!apiAuthEnabled || !scope || requestedAt <= firstTick) return;
    let hotels: Record<string, boolean> | null = null;
    for (const [hid, saved] of flags) {
      if (hid == null || saved == null) continue;
      const id = String(hid);
      if (state.pending.includes(favouriteKey({ kind: "hotel", hotelId: id })) || (stamps.get(id) ?? 0) > requestedAt) continue;
      stamps.set(id, requestedAt);
      if (state.hotels[id] !== saved) (hotels ??= { ...state.hotels })[id] = saved;
    }
    if (hotels) set({ hotels });
  },
  /** Optimistic, one request per item at a time; a failure restores the previous state. */
  async toggle(target: FavouriteTarget) {
    if (liveHotels(target)) return toggleServerHotel(target);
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
  reset() { set({ status: "idle", ...empty }); },
};

/** Real sign-in: save or remove a hotel on the server (optimistic; rolled back on failure). */
async function toggleServerHotel(target: FavouriteTarget) {
  const token = b2bSession.token();
  const hid = Number(target.hotelId);
  const key = favouriteKey(target);
  if (!scope || !token || state.pending.includes(key)) return;
  // After a 429, wait instead of sending more (the limit is 60 a minute).
  if (Date.now() < pausedUntil || !Number.isInteger(hid) || hid <= 0) {
    set({ notice: { text: Date.now() < pausedUntil ? "rate_limited" : "failed", kind: "hotel", at: Date.now() } });
    return;
  }
  const mine = scope;
  const saved = state.hotels[target.hotelId] === true;
  const previous = state.hotels[target.hotelId];
  stamps.set(target.hotelId, hotelFlags.clock());
  set({ pending: [...state.pending, key], hotels: { ...state.hotels, [target.hotelId]: !saved } });
  let outcome: "done" | "failed" | "rate_limited" = "done";
  try {
    if (saved) await removeFavouriteHotel(hid, { token });
    else await addFavouriteHotel(hid, document.documentElement.lang === "ar" ? "ar" : "en", { token });
  } catch (error) {
    // Removing a hotel that is already gone leaves the wanted result.
    if (!(saved && error instanceof ApiError && error.status === 404)) {
      outcome = error instanceof ApiError && error.kind === "rate_limited" ? "rate_limited" : "failed";
      if (outcome === "rate_limited") pausedUntil = Date.now() + ((error as ApiError).retryAfterSeconds ?? PAUSE_MS / 1000) * 1000;
    }
  }
  if (scope !== mine) return;
  stamps.set(target.hotelId, hotelFlags.clock());
  const hotels = { ...state.hotels };
  if (outcome !== "done") { if (previous === undefined) delete hotels[target.hotelId]; else hotels[target.hotelId] = previous; }
  set({
    hotels,
    pending: state.pending.filter((other) => other !== key),
    notice: { text: outcome === "done" ? (saved ? "removed" : "added") : outcome, kind: "hotel", at: Date.now() },
  });
}
// Sign-in, sign-out or another account: switch to that account's list; nothing from the previous one stays.
if (apiAuthEnabled) b2bSession.subscribe(() => {
  const next = currentScope();
  if (next === scope) return;
  scope = next;
  adapter = next ? localAdapter(next) : null;
  firstTick = hotelFlags.clock();
  stamps.clear();
  pausedUntil = 0;
  set({ status: "idle", signedIn: next !== null, ...empty });
  if (next) favourites.load();
});
hotelFlags.receive((flags, requestedAt) => favourites.applyHotelFlags(flags, requestedAt));
// Another tab changed this account's saved list.
if (typeof window !== "undefined") window.addEventListener("storage", (event) => { if (event.key === scope && state.status === "ready") favourites.load(true); });

export function useFavourites(): State {
  return useSyncExternalStore((listener) => { listeners.add(listener); return () => listeners.delete(listener); }, () => state, () => state);
}
