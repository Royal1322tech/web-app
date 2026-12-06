import { cancellationTone, type CancellationFailure, type CancellationPolicy, type CancellationStatus } from "./b2b-cancellation";

/*
 * What the backend's cancellation policy says about one booking, reduced to the states the UI shows.
 * Eligibility is only ever the backend's: a verified policy with can_request_cancellation. Nothing
 * here forces, infers or computes a permission, a refund or a deadline; the reasons below only
 * explain why the backend did not permit it, from fields the backend returned.
 */
export type UnavailableReason = "booking_closed" | "no_policy" | "deadline_passed" | "not_permitted";

export type CancellationAvailability =
  | { kind: "eligible"; policy: CancellationPolicy }
  | { kind: "unavailable"; reason: UnavailableReason; policy: CancellationPolicy | null; bookingStatus: string | null };

/** Booking states in which there is no confirmed reservation left to cancel (or none yet). */
const NOT_CANCELLABLE_STATUSES = new Set(["cancelled", "completed", "failed", "draft", "pending", "pending_supplier"]);
/** The policy request failed because the backend has no policy for this booking (historical or unsupported). */
const NO_POLICY_FAILURES: ReadonlySet<CancellationFailure | "signed_out"> = new Set(["not_found", "conflict", "validation"]);

/** The backend changed the terms after the request was made: it waits for the customer to accept the current ones. */
export const needsRenewedAcceptance = (request: Pick<CancellationStatus, "status"> | null | undefined) => request?.status === "awaiting_acceptance";

export const isMissingPolicyFailure = (failure: CancellationFailure | "signed_out") => NO_POLICY_FAILURES.has(failure);

/** The refund wording needs a separate acknowledgement only when the backend says nothing is refundable. */
export const requiresNonRefundableAcknowledgement = (policy: Pick<CancellationPolicy, "type" | "is_refundable">) => policy.type === "non_refundable" || policy.is_refundable === false;

/**
 * A cancellation request that blocks a new one and the actions it replaces (Modify, voucher): any request
 * the backend hasn't marked failed. A failed request leaves the booking as it was, so eligibility, and the
 * actions that follow from it, stay the backend's call. The refund side never decides this.
 */
export const isRequestBlocking = (request: Pick<CancellationStatus, "status"> | null | undefined) => !!request && cancellationTone(request.status) !== "failed";

/** The free-cancellation deadline has passed (a date comparison for wording only; permission stays the backend's). */
export const isFreeDeadlineExpired = (policy: Pick<CancellationPolicy, "type" | "free_cancellation_until">, now: number = Date.now()) => {
  const deadline = policy.free_cancellation_until ? Date.parse(policy.free_cancellation_until) : NaN;
  return policy.type === "free_cancellation" && Number.isFinite(deadline) && deadline < now;
};

export function cancellationAvailability(policy: CancellationPolicy | null, bookingStatus: string, now: number = Date.now()): CancellationAvailability {
  if (policy?.verified && policy.can_request_cancellation) return { kind: "eligible", policy };
  const status = policy?.booking_status ?? bookingStatus;
  if (NOT_CANCELLABLE_STATUSES.has(status)) return { kind: "unavailable", reason: "booking_closed", policy, bookingStatus: status };
  if (!policy || !policy.verified) return { kind: "unavailable", reason: "no_policy", policy, bookingStatus: status };
  if (isFreeDeadlineExpired(policy, now)) return { kind: "unavailable", reason: "deadline_passed", policy, bookingStatus: status };
  return { kind: "unavailable", reason: "not_permitted", policy, bookingStatus: status };
}
