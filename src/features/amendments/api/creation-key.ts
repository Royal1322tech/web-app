import { newIdempotencyKey } from "@/features/hotels/api/b2b-booking-draft";

/*
 * The idempotency key for creating an amendment, kept for this browser tab so a retry after a lost
 * answer, a refresh or a reconnect sends the same key and text and so can't create a second request.
 * A key is never reused for different text. It holds no secret; it is cleared once the server has
 * answered definitively. The text is kept with it so the form can show what is being retried.
 */
type Pending = { key: string; text: string };
const storageKey = (scope: string, bookingId: string) => `royal-vacation.amendment-create.v1:${scope}:${bookingId}`;

export function readPendingCreation(scope: string, bookingId: string): Pending | null {
  try {
    const value = JSON.parse(sessionStorage.getItem(storageKey(scope, bookingId)) || "null") as Partial<Pending> | null;
    return value && typeof value.key === "string" && typeof value.text === "string" && value.text.trim() ? { key: value.key, text: value.text } : null;
  } catch { return null; }
}

/** The key for this text: the stored one when the text is unchanged, a new one otherwise. */
export function creationKeyFor(scope: string, bookingId: string, text: string): string {
  const pending = readPendingCreation(scope, bookingId);
  if (pending && pending.text.trim() === text.trim()) return pending.key;
  const key = newIdempotencyKey();
  try { sessionStorage.setItem(storageKey(scope, bookingId), JSON.stringify({ key, text })); } catch { /* the key still works for this submission */ }
  return key;
}

export function clearPendingCreation(scope: string, bookingId: string) {
  try { sessionStorage.removeItem(storageKey(scope, bookingId)); } catch { /* nothing to clear */ }
}
