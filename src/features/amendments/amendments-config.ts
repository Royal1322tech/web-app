import { apiAuthEnabled } from "@/features/auth/auth-config";

/**
 * Booking amendment requests (MOD-01), fixed at build time.
 *
 * `VITE_BOOKING_AMENDMENTS=true` shows the request form on confirmed hotel bookings and the
 * amendment pages. The backend keeps its own switch (B2B_BOOKING_AMENDMENTS_ENABLED, default off):
 * while it is off every endpoint answers 404, and the screens then stay hidden instead of failing.
 * Needs real sign-in. Any other value, or none, leaves the feature out.
 */
export const bookingAmendmentsEnabled = import.meta.env.VITE_BOOKING_AMENDMENTS === "true" && apiAuthEnabled;
