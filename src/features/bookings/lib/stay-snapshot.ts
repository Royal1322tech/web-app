import { z } from "zod";

/*
 * What the customer chose at checkout, kept for this browser tab only (sessionStorage, per company, user
 * and booking) so Booking Details can name the hotel, room and payment method. The booking API returns
 * none of these for a supplier booking, so this is a convenience copy of what the checkout showed, never
 * a substitute for the backend: it holds no price, no payment amount, no guest name and no token, and it
 * disappears with the tab. Another browser or device finds nothing here and says so.
 */
const text = z.string().trim().min(1).max(300).nullable();
const snapshotSchema = z.object({
  hotelName: text,
  address: text,
  image: z.string().url().max(600).nullable(),
  roomName: text,
  mealName: text,
  method: z.enum(["wallet", "bank_transfer", "pay_later"]).nullable(),
});
export type StaySnapshot = z.infer<typeof snapshotSchema>;

const key = (scope: string, bookingId: string) => `royal-vacation.stay.v1:${scope}:${bookingId}`;

export function readStaySnapshot(scope: string, bookingId: string): StaySnapshot | null {
  if (!scope) return null;
  try {
    const parsed = snapshotSchema.safeParse(JSON.parse(sessionStorage.getItem(key(scope, bookingId)) ?? "null"));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

export function writeStaySnapshot(scope: string, bookingId: string, snapshot: StaySnapshot) {
  if (!scope) return;
  try {
    sessionStorage.setItem(key(scope, bookingId), JSON.stringify(snapshot));
  } catch { /* storage unavailable: Booking Details then says the hotel isn't in the booking record */ }
}
