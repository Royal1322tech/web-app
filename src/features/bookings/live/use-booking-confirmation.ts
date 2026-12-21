import { useCallback, useEffect, useRef, useState } from "react";
import { b2bSession } from "@/features/auth/b2b-session";
import { ApiError } from "@/lib/api/client";
import {
  announceFinanceChange,
  classifyConfirmError,
  confirmBooking,
  confirmationView,
  getBookingConfirmation,
  isPollingView,
  type BookingConfirmation,
  type ConfirmFailure,
  type ConfirmationView,
} from "./b2b-booking-confirm";
import { pollDelay } from "./poll-schedule";

/** How long an open outcome is followed automatically. */
export const POLL_FOR_MS = 3 * 60 * 1000;

export { pollDelay } from "./poll-schedule";

/** Bookings whose confirmation this page load already sent once: a remount never sends it again. */
const sentThisLoad = new Set<string>();

export interface BookingConfirmationFollow {
  state: BookingConfirmation | null;
  view: ConfirmationView;
  busy: "confirm" | "status" | null;
  failure: { kind: ConfirmFailure; retryAt?: number } | null;
  /** The automatic status reads are running (within the 3-minute window). */
  polling: boolean;
  /** The window ended while the outcome was still open. */
  windowEnded: boolean;
  waitSeconds: number;
  send: () => Promise<void>;
  readStatus: () => Promise<BookingConfirmation | null>;
}

/**
 * Follows one booking's confirmation (ETG-01 / ETG-06): one request at a time, status reads on the
 * `pollDelay` schedule for 3 minutes while the outcome is open, a read (never a resend) after a 409, a
 * timeout or a network error, and a read again when the connection returns or the tab is shown again.
 *
 * `autoSend` sends the confirmation once when it mounts. It is for the one screen the customer reaches
 * by clicking "Pay with Wallet & Book" (that click is the consent); a reload or a revisit never sends it.
 */
export function useBookingConfirmation(bookingId: string, initial: BookingConfirmation | null, lang: "en" | "ar", autoSend = false): BookingConfirmationFollow {
  const [state, setState] = useState<BookingConfirmation | null>(initial);
  const [busy, setBusy] = useState<"confirm" | "status" | null>(null);
  const [failure, setFailure] = useState<{ kind: ConfirmFailure; retryAt?: number } | null>(null);
  const [now, setNow] = useState(() => Date.now());
  // A booking opened while the supplier is still working on it is followed automatically too.
  const [pollUntil, setPollUntil] = useState<number | null>(() => (initial && isPollingView(confirmationView(initial.status, initial.confirmation_state)) ? Date.now() + POLL_FOR_MS : null));
  const pending = useRef(false);
  /** After a 429 the automatic reads wait until then. */
  const holdUntil = useRef(0);
  const attempt = useRef(0);
  const alive = useRef(true);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);

  const view = state ? confirmationView(state.status, state.confirmation_state) : "draft";
  const viewRef = useRef(view);
  useEffect(() => { viewRef.current = view; }, [view]);
  const waitSeconds = failure?.retryAt ? Math.max(0, Math.ceil((failure.retryAt - now) / 1000)) : 0;

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);

  const readStatus = useCallback(async (): Promise<BookingConfirmation | null> => {
    const token = b2bSession.token();
    if (!token || pending.current) return null;
    pending.current = true;
    setBusy("status");
    try {
      const next = await getBookingConfirmation(bookingId, { token, locale: lang });
      if (!alive.current) return null;
      setState(next);
      if (next.confirmation_state) announceFinanceChange();
      return next;
    } catch (error) {
      if (error instanceof ApiError && error.status === 429) holdUntil.current = Date.now() + (error.retryAfterSeconds ?? 15) * 1000;
      if (alive.current) setFailure({ kind: error instanceof ApiError && error.status === 404 ? "not_found" : error instanceof ApiError && error.status === 429 ? "rate_limited" : "unavailable" });
      return null;
    } finally {
      pending.current = false;
      if (alive.current) setBusy(null);
    }
  }, [bookingId, lang]);

  // Bounded polling while the outcome is open; stops on a final state, on timeout or on leaving. One read
  // at a time: each read schedules the next only once it has answered, backing off as the wait goes on.
  const polling = isPollingView(view) && pollUntil !== null && now < pollUntil;
  useEffect(() => {
    if (!polling) { attempt.current = 0; return; }
    let timer: ReturnType<typeof setTimeout> | undefined;
    let stopped = false;
    const schedule = () => {
      const wait = Math.max(pollDelay(attempt.current), holdUntil.current - Date.now());
      timer = setTimeout(async () => {
        if (!document.hidden) await readStatus();
        if (stopped) return;
        attempt.current += 1;
        schedule();
      }, wait);
    };
    schedule();
    return () => { stopped = true; if (timer) clearTimeout(timer); };
  }, [polling, readStatus]);

  // Coming back to a hidden tab reads once at once (the schedule skipped its reads while it was hidden).
  useEffect(() => {
    function shown() {
      if (document.hidden || !isPollingView(viewRef.current) || Date.now() < holdUntil.current) return;
      void readStatus();
    }
    document.addEventListener("visibilitychange", shown);
    return () => document.removeEventListener("visibilitychange", shown);
  }, [readStatus]);

  // Back online after a drop: an unfinished booking is read again at once and followed for a new window.
  // A finished one (or no booking state yet) is left alone. Nothing is confirmed again.
  useEffect(() => {
    function reconnected() {
      if (!isPollingView(viewRef.current) && viewRef.current !== "manual_review") return;
      setPollUntil(Date.now() + POLL_FOR_MS);
      void readStatus();
    }
    window.addEventListener("online", reconnected);
    return () => window.removeEventListener("online", reconnected);
  }, [readStatus]);

  const send = useCallback(async () => {
    const token = b2bSession.token();
    if (!token || pending.current) return;
    pending.current = true;
    setBusy("confirm");
    setFailure(null);
    try {
      const next = await confirmBooking(bookingId, { token, locale: lang });
      if (!alive.current) return;
      setState(next);
      announceFinanceChange();
      attempt.current = 0;
      setPollUntil(Date.now() + POLL_FOR_MS);
    } catch (error) {
      if (!alive.current) return;
      const kind = classifyConfirmError(error);
      const wait = kind === "rate_limited" ? (error instanceof ApiError && error.retryAfterSeconds ? error.retryAfterSeconds : 60) : 0;
      setFailure({ kind, retryAt: wait ? Date.now() + wait * 1000 : undefined });
      pending.current = false;
      // A known configuration problem: nothing to follow up with the supplier.
      if (kind === "contact_configuration") setPollUntil(null);
      // Outcome unknown, or already confirming: read the status (never resend the confirmation).
      if (kind === "uncertain" || kind === "conflict") {
        const next = await readStatus();
        setPollUntil(Date.now() + POLL_FOR_MS);
        // A 409 isn't an outcome: the status read decides what is shown. Once that says the booking is
        // final, "already being confirmed" would contradict it, so only an unfinished booking keeps it.
        const final = next ? confirmationView(next.status, next.confirmation_state) : null;
        if (kind === "conflict" && (final === "confirmed" || final === "failed")) setFailure(null);
      }
      if (kind === "insufficient_funds") announceFinanceChange();
    } finally {
      pending.current = false;
      if (alive.current) setBusy(null);
    }
  }, [bookingId, lang, readStatus]);

  // The one automatic send: once per booking per page load. Deferred, and guarded by `sentThisLoad`, so a
  // mount that is immediately undone (React Strict Mode in development) sends nothing and a remount never repeats it.
  useEffect(() => {
    if (!autoSend) return;
    const timer = setTimeout(() => {
      if (sentThisLoad.has(bookingId)) return;
      sentThisLoad.add(bookingId);
      void send();
    }, 0);
    return () => clearTimeout(timer);
  }, [autoSend, bookingId, send]);

  return {
    state,
    view,
    busy,
    failure,
    polling,
    windowEnded: isPollingView(view) && pollUntil !== null && !polling,
    waitSeconds,
    send,
    readStatus,
  };
}
