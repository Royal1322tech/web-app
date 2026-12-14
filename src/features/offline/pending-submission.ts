import { b2bSession } from "@/features/auth/b2b-session";
import type { OfflineSubmission } from "./api/b2b-offline";

/*
 * The one submission whose outcome isn't known yet, saved BEFORE it is sent so the same Idempotency-Key
 * and body can be sent again (even after a reload). Kept in this tab only (sessionStorage), for one
 * user of one company; removed once the server answers definitively, or on sign-out.
 */
const KEY = "royal-vacation.offline-pending.v1";

export interface PendingSubmission {
  scope: string;
  key: string;
  body: OfflineSubmission;
  hotelName: string;
}

export function readPending(scope: string): PendingSubmission | null {
  try {
    const value = JSON.parse(sessionStorage.getItem(KEY) ?? "null") as PendingSubmission | null;
    return value && value.scope === scope && typeof value.key === "string" && typeof value.body?.quote_token === "string" ? value : null;
  } catch { return null; }
}
export function savePending(value: PendingSubmission) {
  try { sessionStorage.setItem(KEY, JSON.stringify(value)); } catch { /* the in-memory copy still retries with the same key */ }
}
export function clearPending() {
  try { sessionStorage.removeItem(KEY); } catch { /* best-effort */ }
}

b2bSession.subscribe(() => {
  const state = b2bSession.getSnapshot();
  if (state.status === "signed-out" && state.reason === "signed-out") clearPending();
});
