import { useCallback, useEffect, useRef, useState } from "react";
import { useB2BResource, type ResourceState } from "@/lib/api/use-b2b-resource";
import {
  classifyCancellationError,
  getCancellationPolicy,
  getCancellationStatus,
  isCancellationSettled,
  type CancellationFailure,
  type CancellationPolicy,
  type CancellationStatus,
} from "./b2b-cancellation";

const POLL_EVERY_MS = 7000;
const POLL_FOR_MS = 3 * 60 * 1000;

export interface BookingCancellation {
  policy: ResourceState<CancellationPolicy | null, CancellationFailure>;
  /** The cancellation request, or null when none exists (`{ data: null }`); undefined while loading or failed. */
  request: CancellationStatus | null | undefined;
  /** The request is still being read for the first time. A failed read is not an outcome: the policy view then shows alone. */
  requestLoading: boolean;
  /** A request exists and neither it nor its refund has reached a final state. */
  polling: boolean;
  /** Polling stopped (3 minutes) while the request was still moving. */
  timedOut: boolean;
  retryPolicy: () => void;
  /** Re-read the request now (after a submission, or "Check again"). Also watches for its final state. */
  recheck: () => void;
}

/**
 * The policy and the cancellation request of one booking, plus bounded status polling. When a request
 * that this page watched reaches a final state, `onSettled` runs once so the booking itself is read
 * again (its status is the backend's to change; nothing is assumed). Disabled for bookings that
 * can't have one (drafts): no request is sent.
 */
export function useBookingCancellation(bookingId: string, enabled: boolean, onSettled: () => void): BookingCancellation {
  const policy = useB2BResource<CancellationPolicy | null, CancellationFailure>(
    `cancel-policy:${bookingId}:${enabled}`,
    (token, signal) => (enabled ? getCancellationPolicy(bookingId, { token, signal }) : Promise.resolve(null)),
    classifyCancellationError,
  );
  const status = useB2BResource<CancellationStatus | null, CancellationFailure>(
    `cancel-status:${bookingId}:${enabled}`,
    (token, signal) => (enabled ? getCancellationStatus(bookingId, { token, signal }) : Promise.resolve(null)),
    classifyCancellationError,
  );
  const request = status.state.status === "done" ? status.state.data : undefined;
  const settled = request ? isCancellationSettled(request) : false;
  const polling = !!request && !settled;

  const [timedOutFor, setTimedOutFor] = useState<string | null>(null);
  const [pollRun, setPollRun] = useState(0); // bumped by "Check again" to start a new bounded polling window
  const retryStatus = status.retry;
  useEffect(() => {
    if (!polling || !request) return;
    const id = request.id;
    const interval = setInterval(retryStatus, POLL_EVERY_MS);
    const stop = setTimeout(() => { clearInterval(interval); setTimedOutFor(id); }, POLL_FOR_MS);
    return () => { clearInterval(interval); clearTimeout(stop); };
  }, [polling, request, retryStatus, pollRun]);

  // Refresh the booking once, and only for a request this page saw in progress (not for an old, finished one).
  const watching = useRef(false);
  useEffect(() => {
    if (polling) watching.current = true;
    else if (settled && watching.current) { watching.current = false; onSettled(); }
  }, [polling, settled, onSettled]);

  const recheck = useCallback(() => { watching.current = true; setTimedOutFor(null); setPollRun((value) => value + 1); retryStatus(); }, [retryStatus]);
  return {
    policy: policy.state,
    request,
    requestLoading: status.state.status === "loading",
    polling,
    timedOut: !!request && timedOutFor === request.id,
    retryPolicy: policy.retry,
    recheck,
  };
}
