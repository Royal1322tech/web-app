import { ApiError, apiRequest } from "@/lib/api/client";

/*
 * B2B password recovery (backend PR #41). Both calls are unauthenticated JSON POSTs.
 * - POST /b2b/auth/forgot-password { email, company_id } → 202 with a generic message, whatever the account.
 *   A 202 only means the request was accepted: it says nothing about whether an email was sent.
 * - POST /b2b/auth/reset-password { email, company_id, token, password, password_confirmation } → 200.
 *   422 with `errors` = invalid input; 422 with only a message = the link is invalid, expired or used.
 * 429 carries Retry-After; 503 is temporary. Nothing here logs or stores a token or password.
 */
// The HTTP status is the outcome; the message is the backend's wording and is never shown.
const accepted = () => undefined;

export function requestPasswordReset(input: { email: string; companyId: string }, signal?: AbortSignal): Promise<void> {
  return apiRequest("api/v1/b2b/auth/forgot-password", { method: "POST", body: { email: input.email, company_id: input.companyId }, signal, parse: accepted });
}

export function resetPassword(input: { email: string; companyId: string; token: string; password: string }, signal?: AbortSignal): Promise<void> {
  return apiRequest("api/v1/b2b/auth/reset-password", {
    method: "POST",
    body: { email: input.email, company_id: input.companyId, token: input.token, password: input.password, password_confirmation: input.password },
    signal,
    parse: accepted,
  });
}

export type RecoveryFailure =
  | { kind: "invalid_link" }
  | { kind: "invalid_input"; fields: ReadonlySet<string> }
  | { kind: "rate_limited"; retryAfterSeconds: number | null }
  | { kind: "unavailable" }
  | { kind: "network" }
  | { kind: "other" };

/** Reduces an API error to what the screens act on; server wording never reaches the page. */
export function classifyRecoveryError(error: unknown): RecoveryFailure {
  if (!(error instanceof ApiError)) return { kind: "other" };
  if (error.kind === "network" || error.kind === "timeout") return { kind: "network" };
  if (error.kind === "rate_limited") return { kind: "rate_limited", retryAfterSeconds: error.retryAfterSeconds ?? null };
  if (error.kind === "unavailable") return { kind: "unavailable" };
  if (error.kind === "validation") {
    const fields = new Set(Object.keys(error.fieldErrors));
    // The link's own values (token, email, company) can't be fixed by the person, so they mean a bad link.
    if (fields.size === 0 || fields.has("token")) return { kind: "invalid_link" };
    return { kind: "invalid_input", fields };
  }
  return { kind: "other" };
}
