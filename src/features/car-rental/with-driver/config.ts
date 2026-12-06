/**
 * The car-with-driver experience (nine screens) is a DEMONSTRATION: vehicles, prices, bookings, payments
 * and documents are all simulated in the browser. It exists only when VITE_ENABLE_CAR_RENTAL_DEMO=true
 * is set at build time, which no real build does. Without the flag the existing Car Rental pages are
 * unchanged and none of the demo routes exist. Nothing here is ever sent to a booking, wallet, payment
 * or accounting endpoint.
 */
export const carRentalDemoEnabled = import.meta.env.VITE_ENABLE_CAR_RENTAL_DEMO === "true";
