/**
 * Car with driver and "List your car": vehicles, prices and booking requests are temporary data kept in the
 * browser, until a backend exists. VITE_ENABLE_CAR_RENTAL_DEMO=true (set for staging) ADDS them to the Car
 * Rental module; the self-drive pages are there either way. Nothing here is ever sent to a booking, wallet,
 * payment or accounting endpoint.
 */
export const carRentalDemoEnabled = import.meta.env.VITE_ENABLE_CAR_RENTAL_DEMO === "true";
