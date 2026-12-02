# Project status

Snapshot as of 2026-12-02. Branch `main`, HEAD `2b18d84` ("fix(support): restore report issue access for confirmed bookings"). Released to staging in one commit (see git log); all work below is part of it.

## Uncommitted work (verified locally)

### 1. Hotel cancellation API integration
- New: `src/features/bookings/live/b2b-cancellation.ts`, `cancellation-policy-view.tsx`, `cancellation-policy-view.module.css`, `tests/b2b-cancellation.spec.ts`.
- Modified: `live-bookings-pages.tsx` (Cancel booking panel: preview, then terms dialog, then POST `/cancel` with an Idempotency-Key, then polling of `/cancellation-status`; a 409 refreshes the preview and requires accepting the terms again); `b2b-hotel-rooms.ts` and `hotel-rooms-page.tsx` (cancellation policy shown on rate rows and the review step).
- Updated tests: `b2b-hotel-rooms`, `b2b-live-account`, `live-booking-pages`.

### 2. Specific hotel search from Home (hotel name mode)
- Picking a suggestion only selects the hotel; Search opens that hotel's rooms (POST `/b2b/hotels/{hid}/rooms`). Editing the text clears the selection.
- If nothing is selected, the user sees a localized "choose from the suggestions" error; it never falls back to a destination search.
- Dates are validated only when Search is clicked.
- In name mode, the hotel field replaces the Destination field; the mode switch sits in a full-width row under the fields.
- The hotel's details survive a refresh via sessionStorage (`royal-vacation.hotel-summary.v1:{hid}`, in `rooms-route.ts`).
- Coordinates come from the suggestion, then from the rooms reply; when neither has them, no location is shown and none is invented. A single hotel never calls `/b2b/hotels/map`.
- Fixed a suggestion list that reopened and then closed itself after a blur.
- Files: `hotel-search-form.tsx`, `home.module.css`, `hotel-name-search.tsx`, `rooms-route.ts`, `tests/hotel-name-search.spec.ts`.

### 3. Map: City Center default and Search for a place
- The map opens on City Center (destination and stay only). Areas apply only when the user picks one.
- "Use my current location" and all geolocation code are removed.
- New `api/b2b-places.ts` and `components/place-search.tsx`:
  - GET `/b2b/places/suggest` and `/b2b/places/details` share one UUID session token, which is reset after a choice, a clear or a destination change.
  - A chosen place sends `latitude`, `longitude` and `radius` (whole metres, 500–10000) to POST `/b2b/hotels/map`, never with an area.
  - Distances are straight-line (Haversine) from the backend's `reference`, nearest first, labelled approximate.
  - Clearing the place returns to City Center.
- The place is stored in the URL (`place`, `plat`, `plng`, `radius`); the session token never is.
- Also modified: `b2b-hotel-map.ts` (place target; the reference accepts `type: "place"` with nullable slug, city, Arabic name and radius), `results-map-view.tsx` and its `.module.css`, `api-area-map.tsx` and its `.css`, `vite-env.d.ts`, `playwright.config.ts` (`VITE_ENABLE_PLACES_SEARCH=true` on the 4176 mock build only), `tests/results-map-view.spec.ts`.
- New handoff files: `CLAUDE.md` and this file.

### 4. Places enabled (backend PR #35, Photon/OpenStreetMap)
- `VITE_ENABLE_PLACES_SEARCH=true` in `.env.production`; Places show on the existing Leaflet/OSM map.
- Opaque `osm-W…` place IDs, nullable addresses, one shared session token. Suggestions expire after 10 minutes: after 9 minutes, or on a details 404/410, a new session starts and suggestions refetch with an "expired" message.

### 5. View location and single-hotel map
- `hotelMapsLink` (`lib/map-link.ts`): name + address + city (English city) opens Google Maps in a new tab; `query_place_id` only with a verified ID (none exist today); otherwise coordinates, labelled "View coordinates"; otherwise disabled. Applied to result cards, map cards and the rooms page. The rooms page never uses a placeholder title as a hotel name.
- `single-hotel-map.tsx`: rooms page header shows one Leaflet marker for the selected hotel, centred at zoom 15; without coordinates a bilingual note replaces the map; a load failure has its own fallback.

### 6. Map fix and polish (after staging, uncommitted)
- Root cause of "unavailable" after choosing Dubai Hospital: the map reply's `reference` for a place has no `name_en`, which the parser required. Names are now optional; the chosen place names the reference. Regression test uses the exact staging reply.
- Toolbar on one row (Location | Place | Radius | Sort), restyled chip/clear button, cards, retry/empty/loading panels, a distinct place marker with label, a dashed radius circle and "Radius N km" chip, and own pixel-grid marker clustering (click zooms to the cluster; none at zoom 17+).
- Resizing: `ResizeObserver` on the map container calls `invalidateSize` and refits the reference, radius circle and hotels unless the user has panned/zoomed; clusters recompute on `zoomend` and `resize`. Fixed a desktop bug where the map was not fitted because the mobile pane flag was false.
- Tests added (`results-map-view.spec.ts`): real reply, retry, resize/orientation/cluster, Arabic RTL (field order, chip, radius chip, LTR map, no overflow).

### 7. Cancellation integration fix (staging bug, uncommitted)
- Root cause: every cancellation reply is wrapped as `{ data: … }` (policy, preview, the 202 result; status is `{ data: null }` when no request exists). `b2b-cancellation.ts` parsed the wrapper itself, so each policy field fell back to its default (`verified` false, `can_request_cancellation` false) and Booking Details said "Cancellation isn't available". The status parser also rejected `{ data: null }`. The earlier mocks returned unwrapped bodies, so tests passed.
- Fix: `unwrapData` for policy, preview, status and cancel results (a bare body is still accepted). Preview, terms acceptance, non-refundable acknowledgement, idempotency key and status polling are unchanged.
- UI: a "Cancellation" section on Booking Details with designed loading, error (with Try again; previously an error showed nothing), unavailable (with the backend message) and eligible states. The eligible state shows the free-cancellation terms, the deadline in the policy's own timezone (it used the browser's timezone beside a "(UTC)" label) and Estimated Refund from backend `estimated_refund_cents` and `currency` (never from `customer_total`). Customer Total stays visible; Agency Price stays hidden.
- Tests (`b2b-cancellation.spec.ts`): the existing mocks now wrap replies like the backend; new tests use the real staging fixtures (eligible, timezone, ineligible, policy error and retry, null status, Arabic RTL on a phone).
- Backend contract gap (not worked around): the Booking Details API omits hotel name, address, room name and image, so those are shown as not provided.

## Verified results
- `npm run lint`, `npx tsc --noEmit`, `npm run build`, `git diff --check` pass.
- Playwright (mocked): `hotel-view-location`, `hotel-name-search`, `results-map-view`, `b2b-hotel-rooms` (75 passed); `mobile-polish`, `b2b-hotel-search`, `b2b-cancellation` (75 passed). Earlier: 137 passed across the map/search/rooms/home specs.
- Not verified: the full e2e suite and visual QA screenshots of the new map.

## Pending manual verification (after deployment)
- Real device check of rotation and of the map tiles (offline tests draw blank tiles).
- Staging Dubai Hospital → Suggest → Details → Map: real reply shapes, `reference.type = place`, hotel count. The Zod schemas assume `{ data: [...] }` / `{ data: { name, address, latitude, longitude } }`.
- Savoy Suites Hotel Apartments, Bur Dubai: confirm Google Maps shows that hotel, not Savoy Park Hotel Apartments.
- Single-hotel map on a real phone and desktop, EN and AR.

## Known limitations
- A 401 from Places goes through the app's global sign-out, by design.
- No Google Place ID data exists, so View location never sends `query_place_id`.
