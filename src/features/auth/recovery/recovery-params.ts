/*
 * The reset link is https://…/reset-password#token=…&email=…&company_id=…. The fragment is read once
 * and removed from the address bar at once (history.replaceState), so the token isn't left in the
 * history entry, a screenshot or a copied URL. The values are kept in memory only: never in storage,
 * router state, a URL or a log. A fragment is never sent to a server or in a Referer header.
 */
export interface RecoveryParams { token: string; email: string; companyId: string }

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
let memory: RecoveryParams | null = null;

export function parseRecoveryFragment(hash: string): RecoveryParams | null {
  const params = new URLSearchParams(hash.replace(/^#/, ""));
  const token = params.get("token")?.trim() ?? "";
  const email = params.get("email")?.trim() ?? "";
  const companyId = params.get("company_id")?.trim().toLowerCase() ?? "";
  const emailOk = email.length > 0 && email.length <= 255 && /^[^\s@]+@[^\s@]+$/.test(email);
  return token.length > 0 && token.length <= 128 && emailOk && UUID.test(companyId) ? { token, email, companyId } : null;
}

/**
 * Takes the link's values from the fragment (removing it) the first time, and from memory afterwards,
 * so a second render (or React Strict Mode) still has them. A new valid fragment replaces older values.
 */
export function takeRecoveryParams(): RecoveryParams | null {
  if (typeof window !== "undefined" && window.location.hash.length > 1) {
    const found = parseRecoveryFragment(window.location.hash);
    window.history.replaceState(window.history.state, "", window.location.pathname + window.location.search);
    memory = found;
  }
  return memory;
}

export function clearRecoveryParams() { memory = null; }

/** Router state for /forgot-password opened from the Profile page ("Reset password"); no account data. */
export const PROFILE_RESET_STATE = { from: "profile" } as const;
