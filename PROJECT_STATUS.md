# Transportation UI refinement and new hero photos — 2026-12-16 (approved for staging release)
- Shared hero (`src/features/car-rental/transport-hero.tsx`) on Chauffeur Services, Airport Transfer enquiry, Book Your Car and Car Owner: full width, square corners, whole picture (never cropped or mirrored), shared breadcrumb, no strip or card overlap under it. The Transportation landing is unchanged.
- New owner-supplied photos (1672×941 WebP): `rental/book-your-car-chauffeur-hero.webp` (with driver) and `partner/car-owner-hero.webp`. They replace the two screenshot crops. The Car Owner hero keeps its gold rule.
- Chauffeur Services: two equal cards across the page width. Airport enquiry: steps below the hero, pill links, information box; Transportation (not Contact Us) is highlighted in the navigation.
- Book Your Car: search rows that fill their width, full-width pick-up field, one control style. Car Owner: page-width panel, clearer progress, owner-type cards and radios.
- Colours: Car Owner and Travel Agency use the brand tokens (royal for actions, steps, selection and progress; neutral surfaces; gold only as a small accent). Status colours (errors, availability) are unchanged.
- Currency: only EGP, SAR and USD for the display preference and the owner's vehicle price; a stored AED, EUR or KWD preference reads as USD, and an old listing draft with one must choose again. Bank account currencies and mock tariffs are unchanged; nothing is converted.
- Everything stays simulated. Screenshots: `~/royal-design-refs/transportation-refinement/` (`before/`, `after/`, `final/`).

# Car Owner redesign — 2026-12-16 (approved for staging release)
- References: seven exported screens in `~/royal-design-refs/car-owner/` (listing steps 1–7). Owner registration has no reference; it uses the same frame and keeps all its fields.
- Presentation only: validation, draft rules, masking, simulated submission, legal declaration and Add Another Car are unchanged. Wizard logic is shared (`useWizard`); Travel Agency keeps its old look.
- Kept instead of the references: text inputs for brand, model, colour, seats and doors; free-text cancellation, insurance, damage and late policies (no invented presets); four required photo sides plus six extras; a currency selector; three separate declarations.
- Not taken: "(Self-Drive)" wording, the 24–48 hour review time, "received and under review" (nothing is sent), a sample car photo before upload, Terms/Privacy links (the pages are not final).
- Application tracking pages are unchanged (no reference).

# Book Your Car redesign — 2026-12-16 (approved for staging release)
- References: eight exported screens in `~/royal-design-refs/book-your-car/`. The service stays a car **with a chauffeur**; prices, packages and booking steps are unchanged.
- Screens: landing, results, car details, trip details, passengers, summary, payment, confirmation. The six steps are kept; the reference's Extras & Insurance step is not built.
- Not taken from the references: self-drive items (licence, insurance, deposit, daily rates, paid extras), ratings, "popular" badge, favourites, card fields, wallet, Network PG, "confirmed/paid/email sent" wording, modify/cancel/invoice.
- Added from the references: vehicle type field (preselects the results filter), "View all vehicles", list/grid switch, hourly "From" price on fleet cards (from the existing tariff).
- Assets: vehicle photos are the project's own. The serif title uses a system serif.
- Shared change: `CatalogShell` has an optional `bleed` prop (off by default).

# Ticket attachments and Company ID — 2026-12-16 (approved for staging release)
- Report an issue (real sign-in, `src/features/support`): one optional JPEG, PNG, WebP or PDF up to 5 MiB (backend PR66). Multipart with a file, the same JSON as before without one. Replies and ticket eligibility are unchanged; the frontend-only demo ticket form is unchanged.
- Retries: an unanswered submission (network, timeout, 5xx) locks the form, and "Try again" repeats the same key, fields and file bytes. Changing it is an explicit button. After a reload the file is gone, so the form warns and asks the user to check My Tickets first (sessionStorage holds only a user and booking ID marker).
- Ticket details show the attachment: fetched with the Bearer token, only from the API origin, previewed or downloaded from memory. PDFs are download only.
- My Profile → Company: the full Company ID from `/b2b/me` with a Copy button. `/me` requires `company.id`, so a reply without it is rejected as before and the "Unavailable" text is only a safeguard.
- Tests: `tests/ticket-attachments.spec.ts`, `tests/company-id.spec.ts`; `tests/b2b-profile-edit.spec.ts` now expects the Copy button. Mocked API only: not tried against the live ticket endpoints.

# Transportation redesign and partner flows — 2026-12-16 (approved for staging release)
- Navigation: Transportation → Chauffeur Services (Airport Transfer, Book Your Car) and Add Your Car (Travel Agency, Car Owner). Airport Transfer is the same enquiry as before. Self-drive rental stays removed. `/transportation/list-your-car` redirects to `/transportation/add-your-car`.
- Book Your Car: results, then six steps. Card, Mada and Bank transfer are simulated (owner exception recorded in `CLAUDE.md`); hotel payment is unchanged.
- Mock prices: `with-driver/mock-tariffs.ts` has a separate hand-written table per currency (AED, EGP, EUR, KWD, SAR, USD). No conversion, not supplier or commercial prices. A saved request keeps the currency it was made in.
- Partner flows (`src/features/partner`): local mocks only, nothing is sent. Countries, cities and calling codes come from the project's existing datasets; any country can be chosen. Egypt still requires the criminal record certificate for the owner and every driver.
- Privacy: booking state is memory only (a reload starts the flow over). Partner "Save as Draft" never stores names, contacts, addresses, plates, documents, identity, licence or bank details. Submitted application summaries (company or vehicle name, date, category, city) stay in the tab's sessionStorage.
- Flag: `VITE_ENABLE_CAR_RENTAL_DEMO=true` in `.env.production` is what staging builds with. CI deploys to staging only; there is no production deploy. Turn the flag off before any production build.
- Unused but kept: `public/images/rental/partner/` (listed in `docs/car-rental-image-credits.md`).

## Open business decisions
- Commercial prices for the 4-hour and 8-hour packages. They were 5 and 10 hours before this redesign, and the mock figures were kept from then (so 4 h half day costs more than 4 hourly hours in some tables).
- Included mileage, extra hour, extra kilometre and waiting charges.
- Final legal texts: terms, partner agreement, privacy, and the owner's legal declaration.

## Needs a backend before anything is real
Availability, prices and booking; payment; partner registration, file upload, contact verification, review and approval; application status; vehicle publication. The Admin review and Company/Showroom dashboards are not built (out of scope).

# Home "Our Products & Services": Chauffeur Services — 2026-12-14 (approved for staging release)
- Signed-in home only: "Airport Transfers" and "Private Transportation" are one card, "Chauffeur Services" (steering-wheel icon, `/images/services/private-chauffeur.jpg`), "Explore services" → `/transportation`. Order: hotels, chauffeur, group, flights, apartments.
- Five-card grid: 3 + 2 centred (desktop), 2 + 2 + 1 centred (tablet), one column (phone), equal card sizes.
- Unchanged: Transportation page and its airport-transfer and private-chauffeur enquiries, List Your Car, the public landing page cards.

# Bank transfer UI, home hotel loading and preload warnings — 2026-12-14 (approved for staging release)
- Bank transfer: test labels, badges and the acknowledgement box are gone. The backend flow is still a simulation (contract of 2026-12-13), so one notice remains: "Payments aren't live yet. Don't send real money." (`src/features/finance/not-live-notice.tsx`; remove it only when the backend confirms go-live). Payloads are unchanged; `accept_price=1` is now sent from the "Send receipt" click.
- Both screens redesigned: account cards, customer price band, numbered steps, draft card with booking and order references, copy feedback, receipt upload (tap or drop, preview, replace, remove; no upload percentage, fetch can't report it). A placeholder IBAN such as "non" is hidden.
- Preload warnings: the HTML script preloaded route CSS without `crossorigin` while Vite loads it with `crossorigin`, so each file was fetched twice. Fixed in `vite.config.ts`: 44 warnings per signed-in home visit → 0 (also 0 on search, welcome and sign-in).
- Home `/topRated`: asked at app boot beside `/me` (public, no token, stored sign-in only), shared with the section, reused for 5 minutes (`src/features/hotels/lib/top-rated-request.ts`).
- Lab medians of 5 runs, production build, MOCKED API (/me 500 ms, /topRated 2000 ms, simulated). Mobile (390 px, 1.6 Mbps/150 ms, 4x CPU): request start 3.69 → 2.44 s, first card 5.87 → 4.63 s, LCP 3.70 → 3.27 s, CLS 0 → 0, 799 → 708 kB. Desktop: request start 1.34 → 0.56 s, first card 3.45 → 2.67 s, LCP 1.36 s unchanged.
- Not measured: the real `/topRated` reply time (it uses supplier calls). Staging preflight alone takes 0.3–0.7 s with `Access-Control-Max-Age: 0` (backend).
- Still open for real money: the screen shows the customer price, but the transfer request is created for the agency price, so it doesn't say how much to transfer.
- Checks: TypeScript, ESLint and production build pass; full browser suite (mocked) 1256 passed, 25 skipped, 0 failed. Live staging verification is the owner's manual step.

# Offline Deals (Royal-contracted stays) — 2026-12-14 (approved for staging release)
- Contract: the owner's Offline Deals handover (staging `/api/v1`, not re-verified from the frontend). Code in `src/features/offline`; API notes at the top of `api/b2b-offline.ts`.
- Search and map accept `source:offline` beside unchanged supplier results (`hid` stays null, so no rooms, favourites or supplier booking). Partial results are stated from `source_status`.
- `/offline-properties/:propertyId/offers`: offers → quote and terms → guests and contact → request → "Awaiting Royal confirmation". The Idempotency-Key and body are kept in `sessionStorage` until the server answers definitively.
- Booking details: separate booking, confirmation, payment, cancellation and refund states; refresh on notification changes and return to the tab, with bounded polling; cancellation; invoice page and voucher PDF.
- Money (owner, 2026-12-14): no offline amount is shown (cards say "Price on request"; quote, request, booking and list show none), because the only amount is the company's wallet hold. It is still sent as `accepted_total_minor`. So the user submits without seeing a price: the backend should supply a separate customer price. The handover calls `total_minor` a "selling price"; confirm with the backend. The backend's invoice and email still carry the total; refund amounts stay visible as on supplier bookings.
- Gaps: region destinations have no coordinates to send in list search (stated on screen); the voucher JSON shape isn't documented, so only the PDF is used; offline price filtering on the results page treats offline deals like other price-on-request hotels.
- Tested with mocks only (`tests/offline-deals.spec.ts`). No live search, quote, booking, photo, PDF or realtime delivery has been exercised.

# Transportation module; Self-Drive Rental removed — 2026-12-13 (approved for staging release)
- Owner: Self-Drive Rental is discontinued. Removed: its search tab and form, landing card, results, vehicle details, summary/driver/review/payment, rental records, session rental data, rental support tickets (and the booking type filter and "vehicle issue" category), three vehicle images, styles, translations and tests.
- "Car Rental" is now "Transportation" / "خدمات النقل" (header, bottom bar, footer, home cards, titles, breadcrumbs, enquiry pages, complaint category label). The complaint value `car_rental` is unchanged.
- Routes: `/transportation`, `/transportation/with-driver/*`, `/transportation/list-your-car`. Old `/car-rental` addresses redirect there; self-drive records go to the driver requests and other self-drive addresses to `/transportation`.
- Page: car with driver is the search, two service cards (Car with Driver, Airport Transfers), then the five services, six categories and "List your car". "My Rentals" in the account menus is now "Transportation Requests" (car with driver requests).
- `VITE_ENABLE_CAR_RENTAL_DEMO` still gates car with driver and "List your car" (temporary data, no backend). With it off, only the airport transfer enquiry shows. Staging has it on.
- Internal names (`src/features/car-rental`, `carRentalDemoEnabled`, the flag) are unchanged.

# Bank transfer is the only payment method — 2026-12-13 (approved for staging release)
- Owner: remove every other payment method and wait for the bank transfer endpoint. The payment step shows only "Bank Transfer — Test"; the wallet card, InstaPay, Fawry, card and the wallet "Confirm booking" button are gone.
- The booking page asks for a transfer for any resumable draft. A confirmation already started is still followed ("Check with supplier").
- While the endpoint is disabled no booking can be paid or confirmed; a draft can still be saved.
- UI: account choice cards, copy buttons for reference, account number and IBAN, clearer steps; Arabic stay dates no longer garbled.

# Test bank transfer and confirmation error — 2026-12-13 (approved for staging release)
- "Bank Transfer — Test" on the payment step: `/api/v1/b2b/wallet-topups` (bank accounts, instructions, receipt, status). The client never confirms after approval. A request started in this browser is also followed on the booking page.
- The amount sent is the draft's `agency_purchase_price` (the wallet debit); only the Customer Price is shown (owner, 2026-12-13; `6b73076` showed the amount). So the screen doesn't say how much to transfer: settle this before any real money.
- Confirm: 503 `BOOKING_CONTACT_CONFIGURATION_UNAVAILABLE` has its own message; no status polling or resend.
- Blockers for live acceptance: the mock feature is disabled on staging, queue processing isn't set up, and the backend must confirm which total `amount_cents` is checked against and how a disabled reply looks (403/404 are treated as disabled).

# Top star-rated hotels and Reverb notifications — 2026-12-12 (approved for staging release)
- Home collection: "Top star-rated hotels" / "فنادق الأعلى تصنيفًا بالنجوم" from the public `GET /api/v1/topRated` (`docs/b2b-hotel-search.md`, "Home page"). No prices or rooms on the cards; "View rooms" opens the rooms page by `hid` with the default stay.
- Reverb notification hints enabled for staging in `.env.production` (public app key; off in every test build). Polling stays as the fallback.
- Temporary workaround: `/topRated` requires `guests[i][children]`, which a query string can't send empty, so `guests` is sent only when every room has a child. Backend should make `children` optional.
- Bank-transfer mock stays disabled.
- Local checks: TypeScript, ESLint and production build pass. Full browser suite: 1240 passed, 25 skipped, 3 failed because one spec's mock didn't answer `/topRated`; mock added and that spec rerun (8 passed).
- Not yet verified live (owner's manual staging check): authenticated realtime delivery and a real `/topRated` reply.

# Car Rental UI refinements and new vehicle images — 2026-12-10 (approved for staging release)
- "List your car" final screen: two equal buttons matching the owner's reference, "Back to Home" and "List Another Vehicle" (starts an empty application), replace Copy summary, WhatsApp and the small links. It still says the application hasn't been sent.
- Car with driver results: feature icons in the filter and on the cards (new `armchair` and `usb` icons). The price banner is removed from this page; it stays on the review step.
- Six vehicle categories (Family added to the landing page), each with its own OpenAI-generated image supplied by the owner (`docs/car-rental-image-credits.md`). These replace the studio-backdrop images.
- Tests: car rental specs cover the new final screen, banner removal, six categories and feature icons.

## Remaining backend dependencies
- Partner applications endpoint (fields and files). Until then the form can't send an application; the screen asks the applicant to contact the team.
- Booking and payment APIs for self-drive and car with driver (temporary payment controls and `RENTAL-DEMO-` references stay until then).
- Published Terms & Conditions and Partner Agreement.

# Car Rental restoration and "List your car" redesign — 2026-12-10 (approved for staging release)
- Cause: since `b6c932f` the car-with-driver build flag replaced the original Car Rental routes, so staging lost the original landing page and the self-drive journey. Baseline used: `241db58`. The 2026-12-06 request said "redesign and extend" and did not clearly ask for Self-Drive to be removed.
- Restored: original landing (hero, self-drive search, Self-Drive Rental and Airport Transfers cards) and all self-drive routes, in every build.
- Car with driver is now an addition: a search tab and a third card on the landing, its five services, categories and "List your car" below. Its pages are under `/car-rental/with-driver/*`; old `booking`, `confirmation` and voucher links redirect there.
- "List your car" (six steps, ready-to-send and Submitted screens) rebuilt to the supplied designs, with new local images (`docs/car-rental-image-credits.md`). Same submission behaviour; the driving licence and national ID can now also be added or replaced on the Documents step.
- Tests: new `tests/car-rental-restored.spec.ts`; driver and partner specs updated for the new URLs and labels.

## Temporary until backend integration (owner decision, 2026-12-10)
- Self-drive keeps its simulated booking: the "Payment outcome" dropdown and `RENTAL-DEMO-` references. No payment is processed and no booking is sent.
- The "List your car" images stay for now (vehicle category images replaced since, see above).

## Pending image improvements
- Wizard banner: a different (mirrored) coastline from the design.
- Chauffeur: seen from behind, without cap or gloves.
- Car interior: grey, the design shows beige.
- V-Class (cropped from existing owner artwork): navy at dusk; the design shows black in daylight.

# Car Rental UI: category images, List your car, wording — 2026-12-10
- Category images: five new local WebP images (`public/images/rental/categories/`, 1200×800, ≤61 KB), CC0/public-domain photos on one shared backdrop (sources and edits in `docs/car-rental-image-credits.md`; licences re-checked on Commons). Manufacturer badges kept (owner decision). The page says images are representative.
- New "List your car" (`/car-rental/list-your-car`, `with-driver/list-car/`, same build flag as car-with-driver), linked from the landing page. Six steps: personal, vehicle (with up to 6 photos), driver, documents, pricing and availability, review. Files are checked for type and 5 MB. They stay in memory only: never stored, never uploaded; refreshing clears the form.
- The application ends at "Your application is ready to send": Copy summary, or WhatsApp (+20 107 072 4143), with documents attached by the applicant.
- "Application submitted!" screen (`list-car/submitted.tsx`) is built (EN/AR, responsive) but unreachable until `submitApplication` in `list-car/submission.ts` is set. No reference number is shown or generated.
- Terms & Conditions and Partner Agreement are shown as inactive links ("will be available soon") and are not required. The accuracy confirmation is required.
- Wording: demo/technical text removed from the car pages (including the self-drive module). The price notice shows only on results and review.

## Backend integration still needed
- Partner applications: an endpoint that accepts the fields and files in `list-car/model.ts` (authenticated, secure document storage), its validation rules, and a confirmation of receipt. Then implement `submitApplication` to resolve only on that confirmation (`Receipt.submittedAt` is optional) and reject otherwise; the wizard already handles sending, failure and retry. Map server field errors when their shape is known.
- Application status after submission (under review, approved). The success screen promises a notification of the result; confirm the channel (the design mentions email and SMS, which the text doesn't name yet).
- Legal: publish Terms & Conditions and the Partner Agreement, then set their `url` in `submission.ts`. Acceptance becomes required once both URLs and `submitApplication` exist; send the acceptance with the application if the backend records it.
- Car-with-driver booking, payment and confirmation: no API yet; prices are indicative.
- Self-drive booking and payment: no API yet (simulated, see above).

# Profile Reset password and Points cleanup — 2026-12-09
- Profile, "Sign-in and access": the "Password help" link (to /contact) is now a "Reset password" button, a 44px outline button that is full width on phones. It opens the existing B2B Forgot Password page (`/forgot-password`, router state `PROFILE_RESET_STATE`, no account data in the URL) in profile mode.
  - The email and company ID come from the verified `/b2b/me` session (company in lowercase) and are read-only.
  - Sending needs an explicit second step: "Send a password reset link to {email}?" with Yes / Not now. Focus moves to the confirm button.
  - It uses the same POST `/b2b/auth/forgot-password`, validation, 429 cooldown and error states. The session is kept: the existing reset page signs out only after POST `/b2b/auth/reset-password` succeeds. "Back to profile" and Cancel return to /profile.
  - Opened from the login page (or directly), the form is unchanged and editable. No new endpoints, and no B2C.
- Points: the "Points can't be redeemed yet." badge (EN and AR text, lock icon, header row and its CSS) is removed. "How points work" sits at the top of its card. Balances, history, rules and redemption (still off) are unchanged.
- Tests:
  - `tests/profile-password-reset.spec.ts` (new): EN desktop; AR RTL at 390 and 820 px; 429; the login flow unchanged; Points in EN 1440 and AR 390.
  - `b2b-invoice-profile` and `b2b-account-data` now assert the badge is absent.

# Guest Details, Special Requests presets, Notifications, server Favourites, Reverb — 2026-12-08
- Guest Details: the customer choice is a segmented Existing/New control with a search icon. Rows are compact, with name, email and phone; the selected row is tinted and checked. Loading, empty and error states are shown, with no nested scroll beyond a 312px list. Guest cards carry Adult/Child badges ("Child · Age n"), a lead-guest pill on adults only, and a 3/2/1-column field grid; no new required fields. The booking summary shows the image only when one is provided and stays sticky on desktop. On phones it is a collapsible panel (room and Customer Price in the toggle). Agency price is never shown.
- Special Requests: 9 preset chips in a fixed order (King size bed and Twin beds exclude each other) plus optional own text. The combined value is the English labels in fixed order, then the trimmed text, joined with new lines. It is ≤256 code points (counted with `Array.from`, separators included), with a live counter. Typing over the limit is refused; a paste inserts what fits; a preset that would pass the limit is refused with "Shorten your additional request…". Nothing is ever cut silently. It is sent as `special_requests` only when non-empty, and all 422 `errors.special_requests` messages are shown beside the field. The requests are kept across steps, validation errors and language changes. A language change re-asks the supplier and the room is chosen again, so the value is held in memory only (never storage), scoped to the user and stay URL, and cleared once a draft is created. Booking Details labels follow the brief. The follow-up `ticket_id` (internal Operations) is no longer parsed, and unknown statuses show "Status unavailable". Code: `features/bookings/special-request-presets.ts`, `special-requests-field.tsx`.
- Notifications (real sign-in), via `features/notifications/`:
  - Calls GET list (20 per page, `unread_only`), GET `unread-count`, PATCH `{id}/read`, PATCH `read-all` and DELETE `{id}`.
  - One shared unread count drives the badge on the desktop header, the phone header and the Profile hub, and the accessible name says "n unread". The count is polled every 60 s while the tab is visible and checked again on focus and when back online. Concurrent checks share one request, a 429 pauses checks, and the count resets on account change.
  - The page has an All/Unread filter, unread styling, mark one read and mark all read, and delete with an in-page confirmation. There is one request per item at a time, failures show an error and change nothing, and loading, empty, error and retry states are covered, along with paging.
  - Links follow `action_url` only for same-site paths on an allowlist (`/bookings[/id]`, `/wallet`, `/transactions`, `/points`, `/invoices`, `/profile`). Otherwise `booking.*` notifications that carry a `booking_id` open that booking.
  - Demo builds keep the example page.
- Hotel favourites (real sign-in), via `features/favourites/b2b-favourites.ts` and the store:
  - Calls GET `/b2b/favorites/hotels` (24 per page), POST `{hid, language}` and DELETE `/{hid}`.
  - Heart state comes from `is_favorite` in search (`data.hotels[]`), map (`data.hotels[]`) and rooms (`hotel.is_favorite`) replies, and from the saved list. There is no per-card check, and `/check` is unused.
  - Updates are optimistic with rollback. There is one request per hotel at a time. On a 429 the store waits (Retry-After, or 60 s) without retrying.
  - Ordering ticks (`hotel-flags.ts`) stop an older reply from undoing a newer change, and the state clears on account switch.
  - New hearts appear on map cards and the rooms-page hotel title. The Favourites page Hotels tab is the paged server list and always opens a fresh rooms search.
  - Rooms stay in this browser, per account. Hotel entries saved locally before are kept in storage untouched but are not shown or uploaded.
- Reverb (enabled for staging in `.env.production` since 2026-12-12; off elsewhere): `VITE_REVERB_ENABLED=true` plus `VITE_REVERB_APP_KEY`, `VITE_REVERB_HOST` and `VITE_REVERB_PORT` (and `VITE_REVERB_SCHEME`, default https).
  - With these set, the app lazy-loads `laravel-echo` and `pusher-js` (new dependencies, separate chunks) and subscribes to private `b2b.company.{companyId}.user.{userId}` for `.notification.changed` with `{refresh_notifications: true}`, authorized at `{API}/api/v1/broadcasting/auth` with the Bearer header.
  - Polling pauses while connected and catches up on reconnect, and the connection closes on sign-out.
  - `VITE_NOTIFICATIONS_POLL_SECONDS` takes 15–600 (default 60). Documented in `.env.example`; not set in any build. Live authenticated delivery on staging is not yet verified.
- Tests:
  - New: `notifications-api.spec.ts` and `favourites-api.spec.ts`.
  - Updated: `b2b-booking-draft` (presets, limits, paste, persistence across language, 422, Guest Details layout and widths), `booking-detail-cancellation`, `favourites-profile-nav` (server hotels), and `results-map-view` (map hearts; mock answers unread-count).
- Regression updates (first full run: 1,186 passed, 31 failed, 25 skipped). The 31 failing tests, by cause:
  - (A) 13 tests: strict mocks rejected the new unread-count poll. The earlier report said "16", but that counted unexpected-request entries (12 + 4), not tests. One more test of this kind surfaced in `booking-five-steps` after its first failure (C) was fixed.
  - (B) 1 test: the parser expectation lacked `is_favorite`. The earlier "2" counted two assertions in that one test.
  - (C) 13 tests: guest helpers filled the lead radio. The earlier report said "12".
  - (D) 4 tests: layout assertions for the redesigned phone summary (2) and the customer-type segmented control (2).
  - Total 13 + 1 + 13 + 4 = 31. The earlier "34" came from those miscounts.
- Final pre-release pass (2026-12-08):
  - Account isolation: `tests/account-isolation.spec.ts` (new) signs in as company A / user 7, then company B / user 8, in one tab. It checks:
    - A's badge, list, server flags and saved hotels never appear for B.
    - A's held mark-read reply and held favourite save arrive after the switch and change nothing for B.
    - A's in-flight count check is cancelled.
    - No notification request is made while signed out, even after 3 minutes, focus and online events.
    - A's browser-saved room stays stored for A only.
  - Fix found by these tests: a late mark-read or delete from the previous account could lower the next account's badge. Count updates now carry the account that started them (`notificationsStore.owner()`).
  - Language change during booking: the customer choice, contact email and phone, guest names and genders, lead guest and Special Requests are kept in memory (scoped to user and stay URL, cleared on draft creation or sign-out). The rooms, select and prebook re-check still runs in the new language, and the draft uses the new review token.
  - Special Requests limit: existing text is never cut. Typing past the limit is refused with "You've reached the 256-character limit…". A paste that only partly fits says how many characters were added and how many weren't. A paste with no room left says it wasn't added.
  - Visual review (390/820/1440 px, EN/AR): Guest Details, Special Requests, Notifications and Favourites render correctly in LTR and RTL. One defect was fixed: the selected Lead guest pill wrapped its check above the label because a global form-label rule overrode it. Accepted as is: "Existing customer" wraps to two lines in its 44px segment at 390px.
- Notification model, verified against backend `B2BNotification::toClientArray` and its migration:
  - `id`: UUID (`HasUuids`).
  - `type`: string ≤100.
  - `title`: `{en, ar}`, NOT NULL strings.
  - `body`: `{en, ar}`, NOT NULL text.
  - `data`: jsonb. Missing data is sent as `[]`, which the parser reads as `{}`.
  - `action_url`: ≤500, nullable.
  - `is_read`: `read_at !== null`.
  - `read_at`, `created_at`: ISO strings.
  - The list is ordered by `created_at` then `id`, descending, scoped to the token's company and user. `per_page` is 1–100 (default 20) and `unread_only` is a boolean.
  - Mark-read returns `{message, data}`. Read-all returns `{message, updated_count, unread_count}`.
  - `deduplication_key`, `company_id` and `user_id` are never sent to the client.
- Reverb integration pass (handoff `reverb-client-handoff.md`, the copy attached by the owner and verified against backend `aad16b6`; that file is not in the backend repository):
  - The channel company ID comes from `/b2b/me` `data.company.id`, lowercased, never from the login `company_id`. The user ID comes from the verified session.
  - Channel authorization goes through `apiRequest` (POST `api/v1/broadcasting/auth`, Bearer token, `Accept: application/json`, `{socket_id, channel_name}`).
  - The app listens for `.notification.changed` (leading dot) and treats it only as a signal: the payload is never used. Hints arriving in a burst are combined into one list reload plus one count check (400 ms). The app also reloads on (re)subscribe and when the tab becomes visible again.
  - There is one connection per session, kept outside React, so Strict Mode and remounts reuse it. On sign-out or an account switch the app leaves the channel, then disconnects; events from the old connection are ignored. Polling runs only while the connection is not live, and REST keeps working without the socket.
  - Discrepancy with the handoff: its sample `enabledTransports: ["wss"]` fails at once with pusher-js 8.6.0, which needs the "ws" transport. The app uses `["ws", "wss"]` with `forceTLS`, so it still connects only over `wss://`.
  - Fix: the session's company check is case-insensitive. The login reply echoes the casing the user typed, while `/me` returns lowercase.
  - B2C check (owner request): there are no B2C auth calls. Every auth call is `api/v1/b2b/auth/*`, `api/v1/b2b/me` or `api/v1/broadcasting/auth`, and every token comes from `b2bSession`. `b2c-hotel-search.ts` dates from 2026-11-13, is not an auth endpoint and is imported only by `api-contracts.spec.ts`, so it was left as is.
  - Tests: `notifications-reverb.spec.ts` (new) runs on the Reverb test build (port 4180, host `ws.royal.test`, fake key). It uses `page.routeWebSocket` with the Pusher protocol.
  - Staging still needs:
    - the `VITE_REVERB_*` values set at build time (staging: `staging-ws.royalis.tech`, port 443, https);
    - the app served from `https://staging.royalis.tech`, the only allowed origin;
    - a live check of subscription and event delivery with a test account.
- Not verified: live WSS (localhost is not an allowed origin; the WebSocket is verified with mocks only), and `action_url` values from real producers (the backend currently sends null).

# Backend PR #42 compatibility (invoice privacy) — 2026-12-06
- Verified against 35c1c14: the customer invoice's `cancellation` object is `{status, customer_refund_amount, customer_cancellation_charge}` (no `agency_wallet_refund_*`), and the PDF shows only the customer charge and refund. The frontend already ignores the removed fields, so no code change was needed. Agency wallet refund amounts and statuses stay in Booking Details only. Covered by a test of the new shape (screen and print, null amounts, original total, confirmed invoice, no extra requests).

# Password recovery (backend PR #41) — 2026-12-06 (local, not committed)
- Real sign-in builds: `/forgot-password` (email and company ID → POST `/b2b/auth/forgot-password`) and `/reset-password` (POST `/b2b/auth/reset-password`) are live; demo builds keep the example forms; `/verify-otp` still shows the support note. Code: `features/auth/recovery/` (`b2b-recovery-api.ts`, `recovery-params.ts`, `password-policy.ts`, `use-cooldown.ts`, `live-forgot-password-form.tsx`, `live-reset-password-form.tsx`).
- 202 shows only the generic answer ("If the account is eligible…") and says delivery can't be confirmed. The reset link's fragment (`#token=&email=&company_id=`) is read once, removed with `history.replaceState`, and kept in memory only (never storage, router state, URLs or logs); opening another link in the same tab restarts the form.
- Password rules mirror the backend (12+, mixed case, number, symbol, ≤72 bytes, matching) with a live checklist; the backend stays authoritative. 422 with only a message or a `token` error = invalid/expired/used link (form cleared, "Request a new link"); 422 on the password keeps the entry; 429 uses Retry-After with a countdown, or a 60-second fallback when the header is missing, unreadable or invalid (backend values win; forms stay disabled meanwhile); 503/network keep the entry for retry; one submission at a time.
- Success clears any stale session (`b2bSession.signOut`) and the pending sign-in step, then redirects to sign-in with a confirmation notice.
- Tests: `tests/password-recovery.spec.ts` (new, mocked); `auth-integration` and `ui-polish` updated (only `/verify-otp` remains "unavailable").

## Mobile header and Profile refinements — 2026-12-07
- Phone header (signed in, <768px, bottom bar shown): the logo at the start and four 44px controls at the end: compact language (globe + EN/AR), Favourites, Notifications and Profile (to the hub). The bar is 60px with no hamburger or account dropdown, mirrored in RTL. The logo shrinks below 400px and is emblem-only below 360px. The controls render only on phones (`usePhone` in `lib/use-phone.ts`), so tablet and desktop headers are unchanged.
- Profile hub: compact language in the top bar (with notifications, plus the cart in demo builds only). Nationality & Currency is an Account row between Favourites and Settings; it reuses the preferences popover, shows the saved values, and its panel spans the list. Wallet and Points cards are compact (icon beside the text; stacked below 400px) with a new wallet icon.
- Bottom bar: Profile uses the new `userOutline` icon (the `user` user-plus icon is unchanged elsewhere).
- Tests: the `navigation-menus` phone header test covers 320–440px plus landscape in EN/AR, along with a new test for language switching from the header and from Profile, row order, and preferences persisting between phone and desktop. `header-layout`'s phone branch was updated.

## CI regression fix for the mobile navigation release — 2026-12-07 (local, not committed)
- Commit 6e99653 (the seven UI tasks) was pushed. Its CI run 47863477556 failed 51 of 1,202 tests (1,126 passed, 25 skipped); Docker Build and Deploy were skipped, so staging still serves c885679.
- Root causes:
  - (A) App gaps: signed-in phones lost Nationality and currency, and the demo booking-summary shortcut, which were only in the hidden header menu. Personal Information had no back arrow to the Profile hub. The hub's title row overflowed at 320px.
  - (B) Shared helpers (`openHeaderTools`, `selectLanguage`, `visit`/`logout`) opened the removed phone header menu or the workspace strip.
  - (C) Specs asserted the old phone header menu, account dropdown or workspace strip.
- App fixes:
  - The phone Profile hub now has Nationality and currency (its panel spans the row) and the demo-only booking-summary icon, and its title row wraps.
  - `/profile?view=details` gets a back arrow to the hub.
- Test updates:
  - Helpers: signed-in phones are detected by the bottom bar. Language is changed in the Profile hub (then the test returns to its page). Preferences open in the hub. Sign-out uses the hub's Log Out.
  - Specs: 18 updated. Phone branches now check the same destinations through the bottom bar and the hub; tablet and desktop assertions are unchanged.

## Mobile experience and UI refinement — 2026-12-07 (local, not committed; awaiting UI review)
- Header: signed-in phones (<768px) where the bottom bar shows get a centred logo-only header with no hamburger. Account features live in Profile. Tablets, desktop, signed-out phones and focused flows keep the menu (`site-header.tsx`, `mobileNavHidden`).
- My Bookings (live and demo): View voucher is removed from cards on every device (the voucher stays in Booking Details), and Manage booking is the only, full-width action. Phones (≤599px) get compact cards without the empty photo frame, a wrapping 17px reference, a 2-column facts grid with the total on its own row, single-line badges and "Not confirmed yet" (it was "Draft · not confirmed yet"). The status tabs become a 3-column segmented control, and Search hotels has an icon and stacks below 420px. Tablets get a 120px frame. No per-booking requests.
- Voucher: the "Royal Vacation partner workspace · Room allocation…" footer and its divider are removed (EN/AR, screen, print, PDF). Backend documents are unchanged.
- Workspace pages on phones (≤767px): a 44px back arrow plus title replaces the breadcrumb, the workspace tabs and the eyebrow. The arrow goes to the logical parent, not browser history, so it works on a direct visit or refresh, and it is mirrored in RTL. It is hidden in print. Tablets and desktop are unchanged (`Workspace` in `demo/shared.tsx`, `workspace.css`).
- Transactions: cards with an icon, a customer label (Booking Payment, Booking Refund, Wallet Top-up, Credit Settlement, Credit Limit Updated, Credit Paused/Resumed; unknown types show "Account activity"), the date, a public reference (top-up and settlement only), and the amount with its sign and colour taken only from the type: red −, green +, neutral as sent. "Balance …" appears only when `wallet_after_cents` is sent. UUIDs, `booking:` keys, internal reasons and type names are hidden, and API order is kept (`live-finance-pages.tsx`, `finance.module.css`).
- Contact Us receipt (UI only): a green check, "Enquiry received successfully." plus the existing review line, the reference in a wrapping box with Copy reference and localized feedback, Back to Home as the primary action and Send another enquiry as the secondary one. The phone hero is shorter. The API, idempotency and retries are unchanged.
- Tests: new `mobile-workspace-ui.spec.ts`. Updated: `navigation-menus`, `car-rental`, `live-booking-pages`, `b2b-live-account`, `contact-enquiries-api`, `hotel-data-flow`, `ux-consistency`, `profile-settings-calendar`, `helpers/header.ts`.

## Contact Us API (contract: docs/contact-enquiries-api.md) and room heart — 2026-12-07
- API builds (staging) send Contact Us to public POST `/api/v1/contact-enquiries` (no token): name, email, subject, message, plus phone (full number), country (the phone's ISO code, only with a phone) and company (the agency field) when given. Limits mirror the contract (name 2–100, email ≤254, subject 3–160, message 10–2000, company ≤160, phone optional). Demo builds keep the local "Prepare enquiry" preview (their API base is staging, so tests can never create real enquiries).
- One random Idempotency-Key per enquiry, reused while the payload is unchanged (network, 503, 429 retries), replaced when the details change. 409 never gets a silent new key: the visitor resends the original details or chooses "Send as a new enquiry". 429 respects Retry-After (60 s fallback). One request at a time. 201 and replay 200 show the returned reference and "Your enquiry has been received for Royal review." with no email or reply claims; 422 field messages appear beside the fields; details are kept on every failure; WhatsApp and email stay as alternatives. Code: `features/enquiries/contact-enquiry-api.ts`, `contact-submission.tsx`.
- Room rate heart: a 20px icon right after the room name (no circle or border), 44×44 target, hover/active/focus states, filled red when saved. Store, persistence and account isolation unchanged.
- Tests: `contact-enquiries-api.spec.ts` (9: 201, optional fields, retries with the same key + replay 200, new key on change, double click, 422, 409, 429, AR RTL 320–1920) and the room heart layout test in `favourites-profile-nav.spec.ts` (EN/AR, 320–1920, overlap, toggle, persistence).

## Special requests (contract: docs/b2b-special-requests.md) — 2026-12-07 (local, not committed)
- Guest details: optional textarea (≤256 characters, counter, disclaimer) replaces the "not supported" notice. Kept across steps and validation errors (form stays mounted); shown in the Payment Details review. Sent trimmed as `special_requests` in POST `/b2b/bookings/draft`, left out when blank; included in the Idempotency-Key payload signature. 422 `errors.special_requests` is shown beside the field (API message, else a localized fallback).
- Booking Details: `data.special_requests` parsed in `getBooking` only (documented fields; null/malformed → no section). Card shows the plain text (line breaks kept), localized delivery status, public follow-up status and the disclaimer; `supplier_accepted` adds "This isn't a confirmation from the hotel". `hotel_confirmed`, ticket IDs and any other properties aren't shown. My Bookings lists are unchanged (no per-booking requests).
- Disclaimer uses the owner's Arabic text ("الطلبات الخاصة حسب التوافر وتخضع لتأكيد الفندق."), not the API's `disclaimer_ar` wording.
- Tests: `b2b-booking-draft.spec.ts` (limit/counter, persistence, payload, blank omitted, 422, AR 375) and `booking-detail-cancellation.spec.ts` (null/malformed, all labels, follow-up, escaping, AR 320/1280, no list detail calls).

## Booking draft / Payment Details polish — 2026-12-07 (local, not committed)
- `booking-draft-form.tsx`: compact "Booking Draft Created" card (icon, title, reference, View booking); the long draft description is removed. The confirmation panel still says "Draft: not confirmed yet / Nothing has been charged".
- `booking-confirm.module.css`: stronger Customer price, quieter consent row, larger Confirm button. Logic, payloads and amounts are unchanged.
- Owner decision: the wallet-debit checkbox and its amount (the agency price) are removed. The Confirm booking click is the explicit consent: `accept_price: true` is sent only from it, with the single-request guard unchanged. A one-line note without an amount keeps the disclosure: "Confirming this booking debits your company wallet." This applies to the shared confirmation panel, so the booking details page too.

## Policy step, Favourites, phone Profile and bottom navigation — 2026-12-07 (local, not committed)
- **Hotel booking step 3:** Hotel Norms and Terms & Conditions cards, the "Share these terms…" sentence and its Contact Royal Vacation link removed (EN/AR; live flow and the demo checkout). Policy card, stay summary, stepper, countdown, prices and the mandatory acknowledgement (reset on policy change) unchanged.
- **Favourites:** shared store (`src/features/favourites/`) used by every heart (search results, home cards, hotel gallery, room rows), header heart icon beside notifications, account menu and sidebar link, new My Favourites page (Hotels / Rooms tabs, skeleton, empty, error/retry, rollback toast). No prices stored; "Check availability" re-enters the normal flow. Enabled for real sign-in (owner decision 2026-12-07): saved in localStorage per user and company (`royal-vacation.favourites.v3:<companyId>:<userId>`); live hotel cards and room rates have hearts; items keep stable IDs (hid; room = normalised room name) and display details only, never prices or tokens. A backend API can replace the adapter later: `docs/favourites-backend-contract.md`.
- **Phone Profile (<768px):** `/profile` is an account hub (name/company from the session, wallet available balance from GET /b2b/finance, points from GET /b2b/loyalty, grouped menu, log out); `/profile?view=details` and tablets/desktops keep the existing profile page. Not linked (no page exists): Payment Methods. API-only items (Customers, Incomplete Bookings, Reduce Price Requests) follow the existing visibility rules.
- **Phone bottom navigation:** Home, Hotels, Cars, Bookings, Profile; signed-in pages only; hidden on booking steps, car-rental checkout, vouchers, invoices, ticket forms and print; safe-area aware with a spacer so content isn't covered.
- Tests: `tests/favourites-profile-nav.spec.ts` (demo build + mocked API), updated policy-step/workspace/ux specs.

## Car with driver booking flow — 2026-12-06 (staging)
- Nine screens (landing with five service types, vehicles with filters and sorting, vehicle details, booking details, review, payment, request saved, printable summary, my bookings and booking details) under `src/features/car-rental/with-driver/`; contract and notes: `docs/CAR_RENTAL_DEMO.md`.
- Enabled by `VITE_ENABLE_CAR_RENTAL_DEMO=true` in `.env.production`; Playwright's other builds override it empty (old car rental stays tested).
- Temporary typed data/service adapter, isolated. No payment, no confirmation: payment methods show "not available yet"; "Save booking request" keeps a request in sessionStorage, shown as "not a confirmed reservation"; the summary is not a voucher. No fake endpoints, nothing sent to hotel/wallet/credit/accounting. Indicative customer prices only. No invented ratings or reviews. No technical labels in customer-facing text (tested).
- Tests: `tests/car-rental-with-driver.spec.ts` (24 incl. six widths 320–1920 in EN and AR) and the isolation spec.
- Backend still needed: search, quote, booking, payment (wallet/credit/gateway), voucher, status, email and catalogue APIs.

## Reviewed cancellation and refund workflow (backend PR #40, `docs/b2b-cancellation-api.md` at 8f83910) — 2026-12-06 (local, not committed)
- `b2b-cancellation.ts` reads the full contract: policy types (free / partial_refund / conditional / non_refundable / unavailable), `estimated_cancellation_charge_cents`, `requires_admin_approval`, and the request's estimated / approved / settled amounts and `refund_destination`. Separate status and refund-status wording; unknown values never read as success; polling stops for `awaiting_acceptance` and `rejected`.
- Booking Details card: Booking, Cancellation and Refund statuses side by side; amounts labelled Estimated, Approved and "Refunded to wallet" (shown only when the refund is `completed`); approved is never worded as credited. `awaiting_acceptance` shows "Review and accept the new terms", which reopens the dialog (same POST records the renewed acceptance); 409 re-previews and clears acceptance; preview 503 says the terms couldn't be verified.
- Invoice (customer-facing): agency wallet refund data is never read or shown (preview, print); only the customer's own charge and refund, when the backend gives them (else "Not confirmed"); the original total is unchanged. Wallet refund amounts and statuses appear in Booking Details only.
- My Bookings: no per-booking cancellation requests; detailed cancellation and refund statuses stay in Booking Details until the backend adds list summaries (separate task). Covered by a test.
- Backend issue: at 8f83910 the invoice API reply and the backend-generated PDF (`resources/views/invoices/booking.blade.php`) include "Agency wallet refund status" and "Settled agency wallet credit". Remove them from the customer invoice and PDF.
- Tests: `tests/cancellation-refund-workflow.spec.ts` (new, mocked); `booking-detail-cancellation` (refund wording) and `booking-policy-step` updated.

## In-site hotel location, driving route (pending backend), voucher cleanup — 2026-12-05 (local)
- "View location" (search cards, results map list, rooms page) opens `hotel-location-dialog.tsx`: a centred modal (full screen under 600 px) with the hotel's OpenStreetMap marker, name and address; zoom, pan, keyboard map, Escape/close returning focus; no new tab, URL and scroll unchanged. Verified coordinates only: without them the button is disabled ("Location unavailable"); the Google Maps link is gone. The dialog, Leaflet and routing code load on first click only.
- With a chosen place (`place`/`plat`/`plng` from the results map): straight-line distance, plus driving distance, estimated time and the route line once a routing source exists. Today every real build shows "Not available yet" (`VITE_ENABLE_DRIVING_ROUTES` unset; "mock" is test-only). One request per hotel/place pair, cached, deduplicated and cancelled when the dialog closes or the place changes; only on explicit click, never per result card.
- Voucher: the red "NOT THE SUPPLIER VOUCHER" banner is removed (all languages, print). "Partner booking record" and "Hotel confirmation reference: Not provided" stay.
- Routing dependency (backend): public OSRM (router.project-osrm.org) and FOSSGIS Valhalla demo servers forbid production/heavy use and have no SLA; OpenRouteService and GraphHopper need an API key (must stay server-side) and have quotas. Recommended: self-hosted OSRM or Valhalla on Royal infrastructure with OSM extracts for the served regions (GCC, Egypt, Europe as needed; ODbL attribution), behind a backend endpoint with caching and rate limits. Proposed contract (not built):
  `GET /api/v1/b2b/routes/driving?from_lat=&from_lng=&to_lat=&to_lng=` (Bearer) → `{ "distance_meters": 12345, "duration_seconds": 1080, "path": [[lat, lng], ...], "provider": "osrm", "traffic": false }`; 422 invalid coordinates, 404 no route, 429 limit, 503 routing unavailable. Frontend parser: `parseRoute` in `lib/driving-route.ts`.

## Authenticated Home follow-up — 2026-12-05 (local)
- Added a preconnect to the API origin (only with a stored sign-in, credentials mode matching the API client).
- Measured the deployed staging frontend with only the API mocked: mobile 93 (LCP 2.9 s, FCP 1.2 s), desktop 91–97. The 82 / 4.4 s in the owner's report comes from outside the bundle: real `/b2b/me` latency plus its CORS preflight (`Access-Control-Max-Age: 0`) on the LCP path, staging HTML TTFB varying 0.28–1.3 s (Cloudflare DYNAMIC), and real supplier images (not reproducible without a session). Early resource hints don't delay FCP in these runs.
- Decision pending: render the signed-in page shell while `/me` verifies (and start a page's first search in parallel) — removes `/me` from the LCP path but changes the session-gate policy.

## PageSpeed (mobile LCP) — 2026-12-05 (local, not committed)
Measured with Lighthouse 12.8 mobile on local production builds (same preview server, 3 runs each): 79 → 95, LCP 5.0 s → 2.7 s, FCP 2.3 s → 1.7 s; desktop 98 → 100; SEO 92 → 100 (robots.txt). LCP element: the Welcome image shown at "/" to signed-out visitors.
- "/" no longer loads the home page's code for signed-out visitors (home is lazy inside the route); the welcome image, its code and styles are preloaded from the HTML.
- Phone crops come in 480/768/900 widths (the welcome phone image 102 KB → 79 KB at 412 px).
- Fonts moved to `src/assets/fonts` (content-hashed, cached a year). English pages use a 9 KB subset of Noto Sans Arabic for the "عربي/العربية" labels; the full Arabic font loads on Arabic pages, or when a language control is hovered, focused or touched.
- nginx: immutable caching for hashed assets and optimized images, index.html `no-cache`, security headers kept on every location, real `/robots.txt` (origin previously answered with the app shell).
- Signed-in pages: GET /b2b/me now starts at app boot (it waited for each page's code), the auth API module and the Home/Search page code are hinted from the HTML, and sign-in downloads Home's code while the login and /me requests run. Throttled, mocked measurements (412 px, 1.6 Mbps/150 ms, 4x CPU, 600 ms API): Home LCP 4.25 → 3.6 s, Search 3.95 → 3.1 s, sign-in click → hero 2.8 → 1.9 s.
- The full Arabic font also loads in the background after the main content has painted (no fallback flash when switching after a few seconds).
- Accessibility: repeated carousel cards are no keyboard stops; star ratings use role="img"; the home strip has its own region name.
- Load testing: `scripts/load-tests/` (k6, 1/10/50/100 users, one dedicated account per user). Not run: needs authorization, monitoring and test accounts.
- Backend: CORS preflight `Access-Control-Max-Age: 0` adds an OPTIONS round trip before every authenticated API call.
- Infrastructure: Cloudflare prepends its managed robots.txt (`Content-Signal` line, one Lighthouse error); staging has no noindex policy.

## Voucher deadline, ticket eligibility, rate labels, payment price — 2026-12-04 (local, not committed)
- Voucher Cancellation Policy shows only the backend's free-cancellation deadline (date, time and the policy's timezone); otherwise the policy's state or "Not supplied". No date is invented and nothing is subtracted.
- Room rate cards: "Free cancellation until 07 Dec 2030" from each rate's own policy, date in its timezone; expired, non-refundable, conditional and missing states keep their own toned labels.
- Support tickets: offered for confirmed and cancelled bookings (completed ones still need `confirmed_at`); the API still decides.
- Payment step and draft confirmation show only the Customer selling price; the wallet debit amount and authorization checkbox were removed (see 2026-12-07). Payloads and amounts are unchanged.
- Tests: `booking-policy-step`, `b2b-booking-draft`, `b2b-live-account` updated (mocked).

## Accounting Review removed from the website — 2026-12-03
It belongs to the dashboard only. Removed: sidebar and account-menu links, the `/accounting-review` route (now the normal 404), its page, demo types and styles. Wallet, Points, Transactions and Invoices are unchanged.

## B2B invoices, profile editing and loyalty — 2026-12-03 (approved for staging)
Built against backend release `73b96ae` as described in the owner's brief; verified with mocked replies only.
- **Invoices:** `features/invoices/*`. `GET /b2b/bookings/{id}/invoice` and `/invoice/download` (authenticated binary, checked for PDF type and signature). Replaces the booking price summary at `bookings/:id/invoice`, in the shared invoice layout. Amounts are shown as sent; null charge/refund reads "Not confirmed". "View invoice" also shows on cancelled bookings. No list endpoint: Invoice History points to My Bookings. Booking details (order number, lead traveller, guest counts) are added from the booking record when readable.
- **Profile:** `PATCH /b2b/me` with changed fields only; company fields (display name, employees, city, address, preferred language) editable by `company_admin`. Stored phone, city and address can't be cleared from the UI.
- **Loyalty:** unreadable balances read "Not available" (previously 0); "How points work" text; Available / Pending / Reversed (`booking_void`) badges. Nothing is calculated; redemption stays disabled.
- **Tests:** `tests/b2b-invoice-profile.spec.ts` (new, mocked).
- **Needs staging check:** real invoice and PDF (including CORS on the download), 403 for a non-creator, 404/409, profile PATCH validation and roles, new loyalty entries.

## B2B Registration Documents — 2026-12-03

- **PASS locally:** The registration form sends actual multipart files and requires the API to confirm 5 saves for Travel Agency or 4 for Corporate before showing success. Real Chromium/Laravel/PostgreSQL tests verified both counts on disk and in the database, Blade previews, View/Download, refresh, authorization and cross-company denial. The legacy fixture retained its original document and accepted an upload for a missing type.
- **PASS regressions:** 5 focused Playwright tests and 10 Laravel tests (210 assertions), including Admin Approval and OTP. The Blade dashboard and upload routes belong to the backend.
- **BLOCKED on Staging:** Backend prerequisite is satisfied at `51d1e63316b640172009d8cee6c12798c28588bd`. The running web-app image `sha-05604d4a67a56b48767e7076a1a9290453380dbb` predates the multipart fix. No existing files were found for New_Org. It needs a genuine re-upload through Edit Company.
- **Release:** Release approved for the web-app branch `fix/b2b-registration-documents-staging` through **Frontend CI/CD** after PR checks. Afterward, run the two synthetic registrations on Staging with an authorized admin and access to their OTP inboxes.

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

### 8. Booking Details redesign and cancellation rework (uncommitted)
- Structure: `booking-detail-page.tsx` (summary header with reference, status badges, stay facts, Customer total and actions; grid of cancellation card, hotel summary, guests, tickets, timeline), `cancel-booking-section.tsx` (loading/error/unavailable/eligible/result), `cancel-booking-dialog.tsx` (own modal styles, scrolls inside, safe-area footer), `cancellation-result.tsx`, `cancellation-state.ts` (pure eligibility reasons), `use-booking-cancellation.ts` (policy, request, bounded polling, one booking re-read when a watched request settles), `modify-booking-dialog.tsx` (moved), `cancel-failure-text.ts`. `live-bookings-pages.tsx` now holds only the list. Orange side borders, the nested "unsupported" box and the duplicate "Cancellation terms: not supplied" block were removed.
- Eligibility is only the backend's (verified policy + `can_request_cancellation`); it is identical on every viewport. A non-refundable policy the backend permits is cancellable (with the separate acknowledgement). Unavailable states explain why from backend fields: booking not cancellable in its state, no verified policy (including 404/409/422 on the policy request, i.e. historical or unsupported bookings), free-cancellation deadline passed, or refused without a reason; each offers a support action. Nothing is forced or fabricated.
- Result/status: pending shows "waiting" and polls (7 s, max 3 min, then "Check again"); settled states (cancelled, refunded, failed, manual review) stop polling and show no Refresh. Failed and manual-review point to support. Voucher and Modify are hidden once a cancellation request exists or the booking is cancelled; invoice, Report an issue and support stay.
- Status sync: after a watched request settles, the booking is read again once. The cancellation request's own status is shown next to the booking status, so a "Confirmed" booking that still lags the request is shown as the backend reports it, not faked. There is no wallet or list cache in the frontend (every list and detail reads on mount), so there is nothing else to invalidate; no wallet balance is touched.
- Tests: `tests/booking-detail-cancellation.spec.ts` (mocked): eligibility across 6 viewports, 7 unavailable reasons, non-refundable cancellable, error and retry, dialog fit at 320x568/390x844/844x390/1280x800, keyboard/duplicate-submit, pending to settled with booking re-read and no optimistic data, request cancelled while booking confirmed, finished request on load, failed/manual-review, Arabic RTL, order and overflow. Existing specs updated for the new markup.
- Bundle: total JS 1,878,263 B to 1,887,130 B (+8.9 kB raw, +0.5%); the booking-detail route chunk is 26 kB JS + 8 kB CSS (lazy, as before).
- Performance (production build served locally, mocked API, so it excludes real network): desktop LCP 496 ms, CLS 0.013, worst interaction 80 ms; mobile 390 px with 4x CPU slowdown LCP 1004 ms, CLS 0.016, worst interaction 64 ms. Lab numbers on one machine, not field data.

### Final business-rule review (verified, mocked)
- An expired free-cancellation deadline never blocks cancellation the backend permits: eligibility is `verified && can_request_cancellation` only. When permitted after the deadline, the card and dialog say "Free cancellation ended" / "Free period ended" instead of "Free until", and show only the backend's own refund amount.
- A failed cancellation request (status `failed`/`rejected`) no longer hides actions: voucher, invoice, Modify, support and, if the backend still permits it, Cancel booking (again). Only a request the backend hasn't marked failed replaces Modify and Cancel; the voucher is hidden only when the booking or the request is cancelled.
- Cancellation and refund states are independent: a cancelled booking with a failed refund stays cancelled (actions hidden) and says the refund failed; a failed cancellation says the booking is unchanged; cancelled with a pending refund keeps polling for the refund only.
- Tests: 37 passed across `booking-detail-cancellation` (incl. 5 new for these rules) and `b2b-cancellation`; date-dependent tests now fix the clock.

### Backend gaps and unverified items (cancellation)
- Staging responses for historical, non-refundable, expired and completed bookings were NOT inspected (no staging credentials in this environment), so why some real bookings show no cancellation cannot be confirmed here. The frontend now distinguishes: policy absent or refused (404/409/422), `verified: false`, `can_request_cancellation: false` with the backend's own message, and closed booking states. The backend should confirm, per historical booking, whether it returns a verified policy, `verified: false`, or an error, and always include a `message` explaining a refusal.
- Booking Details omits hotel name, address, room and image (not worked around).
- The booking record can stay `confirmed` while `cancellation-status` is `cancelled`: if that persists after the supplier confirms, it is a backend inconsistency (booking status should become `cancelled`). Not verified on staging.
- `cancellation-status` has no currency (refund_cents is labelled with the policy's currency) and its `status`/`refund_status` values and the policy `type` values are undocumented.
- Not tested on real iOS Safari or Android Chrome (Chromium viewports only).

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

## Alternative dates UI (frontend only, disabled by default)
- Investigation result: no existing endpoint gives per-date prices; per-date `/rooms` calls were rejected (supplier cost, 429, tokens). A dedicated backend endpoint is still required; no contract is defined or assumed here.
- Built: `alternative-dates-chart.tsx` (bar chart: selected, available, unavailable, "price not retrieved", loading, error + retry, lowest price, tooltip, legend, price-confirmation note), `alternative-dates-section.tsx` (collapsed `<details>`, loads only when opened, one request at a time, abort on unmount), `lib/alternative-dates.ts` (UI model, `normalizeDays`: an "available" day without a valid price becomes "not retrieved", past days dropped; `lowestDay`; `shiftedStay` keeps nights, rooms, guests, nationality). Selecting an available date navigates to the rooms route for the same stay shifted to that check-in, so rooms reload through the existing rooms request.
- Flag `VITE_ENABLE_ALTERNATIVE_DATES`: unset/off (default, all real builds) keeps the existing "Alternative Date" note; `true` is enabled but has no source yet, so it still shows the note; `mock` is for the test build only (port 4178 in `playwright.config.ts`), where days come from `window.__royalAlternativeDatesMock` set by the test. No fixture price is bundled.
- The empty "Price by date" section is removed from the rooms page (component and CSS deleted); `tests/live-hotel-details.spec.ts` updated.
- To go live: backend endpoint + a real `AlternativeDatesSource` returned by `alternativeDatesSource()`; nothing else in the UI changes.
- Tests: `tests/alternative-dates.spec.ts` (7, mocked): collapsed/no request until opened, states and lowest, no per-date rooms calls, date click keeps nights and reloads rooms, non-actionable days, loading/error/retry, 320/390/768/1280 no overflow and 44 px targets, Arabic RTL, off by default.

## Booking-flow cancellation policy, voucher terms and stepper (released to staging)
- Shared reading: `bookings/live/cancellation-policy-model.ts` (free / free_expired / non_refundable / conditional / unavailable; backend deadline in the policy's timezone, nothing subtracted). Used by rate rows, step 3, stay summary, acknowledgement, payment, Booking Details and the voucher. Fixed: an undocumented verified policy type was labelled "Non-refundable".
- Source per stage: rooms rate `cancellation_policy`; after the price check, prebook `cancellation_policy`, else the selected rate's. No booking endpoint is called before a draft; confirmed bookings use `GET /b2b/bookings/{id}/cancellation-policy`.
- Step 3 (`booking-policy-step.tsx`): one policy card, compact "not supplied" rows for Hotel Norms and Terms & Conditions, acknowledgement worded per state. The acknowledgement is tied to the price check, rate and terms; a change (including a deadline passing) clears it and returns from payment to step 3. Step 4 can't be reached from the stepper without it. Stay summary and payment review show the same terms (previously a fixed "Not provided").
- Estimated Refund amounts are not shown before confirmation (room rates, step 3, stay summary, payment). They stay on confirmed Booking Details and in the cancellation dialog; the voucher shows no amounts from the policy.
- Styling (booking flow only): primary-blue active step, green completed steps and connectors, neutral upcoming; customer prices navy semibold.
- Voucher: cancellation terms from the cancellation-policy endpoint, read beside the booking; loading, missing, error with retry; no amounts, token or actions. Fixed a print bug: global print CSS hid the voucher/summary document header (brand, title, reference); the breadcrumb no longer prints.
- Tests: `tests/booking-policy-step.spec.ts` (new, 18, mocked); `booking-five-steps` wording updated.

### Backend blockers (hotel information and policy)
- Backend blocker (confirmed by the owner from the real Booking Details reply): no hotel identifier, name, address, telephone, image, room name or supplier confirmation number. No hotel content endpoint exists (`GET /b2b/hotels/{hid}` isn't built). Needed: those fields on the booking record, or a `hotel_hid` plus a content endpoint. No frontend workaround.
- Hotel telephone isn't in any reply the frontend reads. Rooms replies carry only coordinates for the hotel.
- Cancellation replies carry no charge schedule or partial-charge periods; rooms/prebook replies carry no hotel norms or rate terms.
