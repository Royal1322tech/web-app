/*
 * The wait before each automatic status read while a booking's outcome is open. A fixed 7 s meant a booking
 * the supplier had just finished could sit on "processing" for up to 7 s before the page knew. Reads now
 * start quickly and slow down the longer the supplier takes: about 8 reads in the first 30 s, 8 more up to
 * 90 s, then one every 10 s. That stays well inside the status endpoint's 30 a minute (12 at most in any
 * minute), and reads never overlap: the next is scheduled only after the previous one has answered.
 * Nothing here makes the supplier faster; it only shortens how long the page takes to notice.
 */
export const POLL_STEPS_MS = [1500, 2000, 3000, 4000, 5000, 5000, 5000, 5000] as const;
export const POLL_MID_MS = 7000;
export const POLL_LONG_MS = 10_000;
const POLL_MID_AFTER = POLL_STEPS_MS.length + 8;

export function pollDelay(attempt: number): number {
  if (attempt < POLL_STEPS_MS.length) return POLL_STEPS_MS[attempt];
  return attempt < POLL_MID_AFTER ? POLL_MID_MS : POLL_LONG_MS;
}
