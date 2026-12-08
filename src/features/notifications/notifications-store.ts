import { useEffect, useSyncExternalStore } from "react";
import { ApiError } from "@/lib/api/client";
import { apiAuthEnabled } from "@/features/auth/auth-config";
import { b2bSession, useB2BSession } from "@/features/auth/b2b-session";
import { fetchUnreadCount } from "./b2b-notifications";
import { pollIntervalMs, reverbConfig } from "./realtime-config";

/*
 * One unread count for the whole app (desktop header, phone header, Profile hub, Notifications
 * page). It belongs to the signed-in user and company: a different account starts from nothing.
 * `version` goes up when the server says notifications changed, so an open list reloads.
 */
interface State { unread: number | null; version: number }
let state: State = { unread: null, version: 0 };
let scope: string | null = null;
let inflight: { scope: string; promise: Promise<void>; controller: AbortController } | null = null;
let pausedUntil = 0;
const listeners = new Set<() => void>();

function set(next: Partial<State>) {
  state = { ...state, ...next };
  listeners.forEach((listener) => listener());
}

function currentScope(): string | null {
  const session = b2bSession.getSnapshot();
  return session.status === "active" ? `${session.identity.company.id}:${session.identity.user.id}` : null;
}

function syncScope() {
  const next = currentScope();
  if (next === scope) return;
  scope = next;
  inflight?.controller.abort();
  inflight = null;
  pausedUntil = 0;
  window.clearTimeout(burst);
  set({ unread: null, version: state.version + 1 });
}
let burst: number | undefined;
const BURST_MS = 400;

export const notificationsStore = {
  getSnapshot: () => state,
  subscribe(listener: () => void) {
    listeners.add(listener);
    return () => listeners.delete(listener);
  },
  /** Reloads the unread count; concurrent calls share one request, and a 429 pauses checks. */
  refresh(): Promise<void> {
    syncScope();
    const token = b2bSession.token();
    if (!scope || !token || Date.now() < pausedUntil) return Promise.resolve();
    if (inflight?.scope === scope) return inflight.promise;
    const mine = scope;
    const controller = new AbortController();
    const promise = fetchUnreadCount({ token, signal: controller.signal })
      .then((unread) => { if (scope === mine && !controller.signal.aborted) set({ unread }); })
      .catch((error: unknown) => {
        if (error instanceof ApiError && error.kind === "rate_limited") pausedUntil = Date.now() + (error.retryAfterSeconds ?? 60) * 1000;
        // Other failures keep the last known count; the next check tries again.
      })
      .finally(() => { if (inflight?.promise === promise) inflight = null; });
    inflight = { scope: mine, promise, controller };
    return promise;
  },
  /** The signed-in account now; pass it back with a mutation's result so a late result is ignored. */
  owner(): string | null {
    syncScope();
    return scope;
  },
  /** After a successful mutation that reports the new count (only for the account that sent it). */
  setUnread(unread: number, owner: string | null) {
    syncScope();
    if (scope && scope === owner) set({ unread: Math.max(0, unread) });
  },
  /** A mutation changed the count by a known amount (one read or deleted unread notification). */
  adjust(delta: number, owner: string | null) {
    syncScope();
    if (scope && scope === owner && state.unread != null) set({ unread: Math.max(0, state.unread + delta) });
  },
  /** The server reported a change: reload the count and any open list. */
  changed() {
    // Bursts of hints become one list reload plus one count check.
    window.clearTimeout(burst);
    burst = window.setTimeout(() => {
      if (!currentScope()) return;
      set({ version: state.version + 1 });
      void notificationsStore.refresh();
    }, BURST_MS);
  },
};

/*
 * One realtime connection per signed-in session, kept outside React so a remount (or Strict Mode's
 * double effect) reuses it instead of opening a second socket. Hints from a connection that no longer
 * belongs to the current session are ignored.
 */
interface Realtime { key: string; close: (() => void) | null; closed: boolean; stopTimer?: number }
let realtime: Realtime | null = null;
let live = false;
function stopRealtime() {
  const current = realtime;
  realtime = null;
  live = false;
  if (!current) return;
  current.closed = true;
  current.close?.();
}
function startRealtime(companyId: string, userId: string | number) {
  const config = reverbConfig();
  const key = `${companyId.toLowerCase()}:${userId}`;
  if (realtime?.key === key) { window.clearTimeout(realtime.stopTimer); realtime.stopTimer = undefined; return; }
  stopRealtime();
  if (!config) return;
  const entry: Realtime = { key, close: null, closed: false };
  realtime = entry;
  const mine = () => realtime === entry && !entry.closed;
  void import("./reverb")
    .then(({ connectReverb }) => connectReverb(config, { companyId, userId }, {
      onChange: () => { if (mine()) notificationsStore.changed(); },
      onSubscribed: () => { if (mine()) notificationsStore.changed(); },
      onLive: (value) => { if (mine()) live = value; },
    }))
    .then((close) => { if (entry.closed) close(); else entry.close = close; })
}
function releaseRealtime(companyId: string, userId: string | number) {
  const current = realtime;
  if (!current || current.key !== `${companyId.toLowerCase()}:${userId}`) return;
  // Deferred: a remount in the same tick keeps the connection; a real sign-out closes it.
  current.stopTimer = window.setTimeout(() => { if (realtime === current) stopRealtime(); }, 0);
}

if (apiAuthEnabled) b2bSession.subscribe(syncScope);

export function useNotificationsState(): State {
  return useSyncExternalStore(notificationsStore.subscribe, notificationsStore.getSnapshot, notificationsStore.getSnapshot);
}

/** The unread count to show, or null while unknown (signed out, demo, or not loaded yet). */
export function useUnreadCount(): number | null {
  return useNotificationsState().unread;
}

/**
 * Mounted once: keeps the count fresh while signed in. Polls only while the tab is visible and no
 * Reverb subscription is live; on tab return and reconnect it reloads the count and any open list.
 */
export function NotificationsSync() {
  const session = useB2BSession();
  const active = apiAuthEnabled && session.status === "active";
  // From GET /b2b/me (verified identity), never the login reply.
  const companyId = active ? session.identity.company.id : null;
  const userId = active ? session.identity.user.id : null;

  useEffect(() => {
    if (!companyId || userId == null) return;
    const visible = () => document.visibilityState === "visible";
    if (visible()) void notificationsStore.refresh();
    const timer = window.setInterval(() => { if (!live && visible()) void notificationsStore.refresh(); }, pollIntervalMs());
    const onFocus = () => { if (visible()) void notificationsStore.refresh(); };
    const onReturn = () => { if (visible()) notificationsStore.changed(); };
    window.addEventListener("focus", onFocus);
    window.addEventListener("online", onReturn);
    document.addEventListener("visibilitychange", onReturn);
    startRealtime(companyId, userId);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("focus", onFocus);
      window.removeEventListener("online", onReturn);
      document.removeEventListener("visibilitychange", onReturn);
      releaseRealtime(companyId, userId);
    };
  }, [companyId, userId]);
  return null;
}
