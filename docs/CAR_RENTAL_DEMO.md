# Car with driver — booking flow on temporary data and future backend contract

Status: frontend only, temporary data. No backend endpoint exists for car-with-driver and none is assumed.

## Feature flag
`VITE_ENABLE_CAR_RENTAL_DEMO=true` (build time, `src/features/car-rental/with-driver/config.ts`). Off unless set; set in `.env.production` for staging. The module is called **Transportation** on the site. Self-drive rental was discontinued and removed on 2026-12-13.
- Off: the Transportation page shows the airport transfer enquiry only; the car-with-driver code is never loaded (`tests/car-rental-with-driver-isolation.spec.ts`).
- On: the page also has the car with driver search, its services, the vehicle categories and "List your car" (`tests/transportation.spec.ts`). `getCarRentalService()` throws when the flag is off.
- Test build: Playwright port 4179 (`dist-car-demo`).

## Screens and routes (flag on)
Search `/transportation` (`?ride=<service>` preselects a service) · Vehicles `/transportation/with-driver/search` · Details `…/with-driver/vehicles/:id` · Booking details `…/with-driver/booking` · Review `…/with-driver/review` · Payment `…/with-driver/payment` · Request saved `…/with-driver/confirmation` · My requests `…/with-driver/bookings` · Request details `…/with-driver/bookings/:id` · Printable summary `…/with-driver/bookings/:id/voucher` · Booking steps also include `…/with-driver/passengers`. Partner flows: `/transportation/add-your-car` (partner type) · `…/travel-agency` · `…/car-owner` · `…/car-owner/vehicle` · tracking `/transportation/applications[/:id]`. `/transportation/list-your-car` redirects to the partner type page.

Old `/car-rental` addresses redirect: car with driver and "List your car" pages to the same page under `/transportation`, self-drive records to the requests list, and every other self-drive address to `/transportation`.

## Architecture
`src/features/car-rental/with-driver/`: `types.ts` (domain model, separate from hotels), `mock-data.ts`, `pricing.ts`, `validation.ts`, `service.ts` (the `CarRentalService` interface and the temporary adapter), `store.ts` (memory-only state), `mock-tariffs.ts`, UI in `book-your-car.tsx`, `packages.ts`, `ui.tsx`, `search-form.tsx`, `trip-map.tsx` (lazy Leaflet/OSM), `pages-search.tsx`, `pages-booking.tsx`. Screens call only `CarRentalService`; a real adapter replaces the temporary service without touching screens.

## What is temporary
Vehicles, tariffs (fixed per service, shown as indicative prices in USD), availability by capacity and the booking request itself. No ratings or reviews are shown (none exist yet; the UI shows them only when data provides them).
- **Payment and confirmation are simulated.** Card, Mada and Bank transfer can be chosen; no card or bank detail is asked for, nothing is charged and no gateway is called. The confirmation and the printable "Booking request summary" say no supplier has confirmed the trip. Booking state and saved requests are held in memory only (status `request_saved`) and are cleared on reload. Amounts come from `mock-tariffs.ts`: a separate hand-written mock table per currency, with no conversion. Half day is 4 hours and full day 8 hours (5 and 10 before the redesign); their commercial prices are undecided.
- **Partner flows are local only.** Answers live in memory; "Save as Draft" writes non-personal answers to sessionStorage; names, contacts, addresses, plates, identity, licence, criminal-record and bank details, documents and photos are never written to browser storage or sent anywhere. There is no upload, review, verification or publishing service; the Company/Showroom and Admin review dashboards are not built.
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
