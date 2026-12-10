# Car with driver — booking flow on temporary data and future backend contract

Status: frontend only, temporary data. No backend endpoint exists for car-with-driver and none is assumed.

## Feature flag
`VITE_ENABLE_CAR_RENTAL_DEMO=true` (build time, `src/features/car-rental/with-driver/config.ts`). Off unless set; set in `.env.production` for staging. The flag only adds car with driver; the self-drive module is always there.
- Off: the original Car Rental module only; the car-with-driver code is never loaded (`tests/car-rental-with-driver-isolation.spec.ts`).
- On: the landing page also offers car with driver and "List your car" (`tests/car-rental-restored.spec.ts`). `getCarRentalService()` throws when the flag is off.
- Test build: Playwright port 4179 (`dist-car-demo`).

## Screens and routes (flag on)
Search tab `/car-rental?type=with-driver` (`&ride=<service>` preselects a service) · Vehicles `/car-rental/with-driver/search` · Details `…/with-driver/vehicles/:id` · Booking details `…/with-driver/booking` · Review `…/with-driver/review` · Payment `…/with-driver/payment` · Request saved `…/with-driver/confirmation` · My requests `…/with-driver/bookings` · Request details `…/with-driver/bookings/:id` · Printable summary `…/with-driver/bookings/:id/voucher` · Partner application `/car-rental/list-your-car`.

The old `/car-rental/booking`, `/car-rental/confirmation` and `/car-rental/bookings/:id/voucher` redirect to the pages above. Every other `/car-rental/*` path is self-drive.

## Architecture
`src/features/car-rental/with-driver/`: `types.ts` (domain model, separate from hotels), `mock-data.ts`, `pricing.ts`, `validation.ts`, `service.ts` (the `CarRentalService` interface and the temporary adapter), `store.ts` (session-only state), UI in `landing.tsx`, `ui.tsx`, `search-form.tsx`, `trip-map.tsx` (lazy Leaflet/OSM), `pages-search.tsx`, `pages-booking.tsx`. Screens call only `CarRentalService`; a real adapter replaces the temporary service without touching screens.

## What is temporary
Vehicles, tariffs (fixed per service, shown as indicative prices in USD), availability by capacity and the booking request itself. No ratings or reviews are shown (none exist yet; the UI shows them only when data provides them).
- **No payment and no confirmation.** The payment page lists wallet, credit and online payment as unavailable and collects no card data. "Save booking request" only stores the request in this browser (sessionStorage) with status `request_saved`; the page says it is not a confirmed reservation and points to the contact page. The printable page is a "Booking request summary", not a voucher, and says so. No email is sent or promised.
- Nothing is sent to hotel, wallet, credit, payment or accounting endpoints, and there are no fake API endpoints. Only customer prices exist; there is no agency price, supplier cost or commission.
- The map shows markers only for points the user pinned; no route, distance or duration is drawn or computed.
- Customer-facing text has no technical labels (checked by `tests/car-rental-with-driver.spec.ts` on every page, in English and Arabic).

## Enabling
Staging builds set `VITE_ENABLE_CAR_RENTAL_DEMO=true` in `.env.production`. Playwright's other builds override it with an empty value. Set it to `false` or remove it to hide car with driver.

## Future backend dependencies (to be agreed with the backend team)
1. Search: service type, country/city, pick-up/drop-off (text + optional coordinates), date/time, hours or day type, passengers, luggage → vehicles with capacities, features, images, rating/reviews (optional), inclusions (optional), customer price in a stated currency, price validity.
2. Vehicle details and similar vehicles; cancellation policy per vehicle/trip (the frontend shows only what is provided).
3. Booking draft and price re-check; create booking; booking statuses (pending, confirmed, failed, cancelled, completed) and timeline events.
4. Payment: B2B wallet debit, credit account, gateway session. The payment page already lists these as unavailable methods.
5. Confirmation email resend, voucher document (or data for the printable voucher), booking list and details per company.
6. Airports and cities catalogue; geocoding if address search is wanted.
