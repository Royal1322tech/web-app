import { useCallback, useEffect, useState } from "react";
import { b2bSession } from "@/features/auth/b2b-session";
import { useNotificationsState } from "@/features/notifications/notifications-store";
import { classifyOfflineError, getOfflineBooking, type OfflineBooking, type OfflineFailure } from "./api/b2b-offline";

const POLL_EVERY_MS = 30_000;
const POLL_TIMES = 10;

/**
 * One offline booking's state. It is read again when the server says notifications changed (which
 * includes returning to the tab or reconnecting), on request, and every 30 seconds for up to five
 * minutes while Royal still has to decide. The last state stays on screen while it is re-read.
 */
export function useOfflineBooking(bookingId: string) {
  const { version } = useNotificationsState();
  const [tick, setTick] = useState(0);
  const [result, setResult] = useState<{ id: string; booking?: OfflineBooking; failure?: OfflineFailure } | null>(null);
  const current = result?.id === bookingId ? result : null;

  useEffect(() => {
    const controller = new AbortController();
    const timer = setTimeout(() => {
      const token = b2bSession.token();
      if (!token) { setResult({ id: bookingId, failure: "signed_out" }); return; }
      getOfflineBooking(bookingId, { token, signal: controller.signal })
        .then((booking) => { if (!controller.signal.aborted) setResult({ id: bookingId, booking }); })
        .catch((error: unknown) => { if (!controller.signal.aborted) setResult((previous) => ({ id: bookingId, booking: previous?.id === bookingId ? previous.booking : undefined, failure: classifyOfflineError(error) })); });
    }, 0);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [bookingId, tick, version]);

  const refresh = useCallback(() => setTick((value) => value + 1), []);
  const waiting = current?.booking?.status === "pending" || current?.booking?.cancellation_status === "pending_admin_approval";
  useEffect(() => {
    if (!waiting) return;
    let left = POLL_TIMES;
    const timer = setInterval(() => {
      if (document.visibilityState !== "visible") return;
      refresh();
      if (--left === 0) clearInterval(timer);
    }, POLL_EVERY_MS);
    return () => clearInterval(timer);
  }, [waiting, refresh]);

  /** A reply that already carries the new state (cancellation): shown at once, then confirmed by a read. */
  const replace = useCallback((booking: OfflineBooking) => { setResult({ id: bookingId, booking }); refresh(); }, [bookingId, refresh]);
  return { booking: current?.booking, failure: current?.failure, refresh, replace };
}
