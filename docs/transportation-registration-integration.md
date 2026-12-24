# Transportation partner registration: frontend state and integration needs

Internal note for the development team. Not customer-facing. The backend contracts below are **not defined yet**; nothing here is a contract. The frontend must not invent one, so each item lists what the UI needs, not a payload.

## What the frontend does today
- Individual Owner (5 steps) and Agency / Company (6 steps) live in `src/features/partner` (`owner.tsx`, `agency.tsx`, `onboarding/*`). Routes are unchanged: `/transportation/add-your-car/car-owner`, `/transportation/add-your-car/travel-agency`, `/transportation/applications[/:id]`.
- State is in-memory (`store.ts`, flows `owner` and `agency`). Only a draft of non-personal answers and the list of submitted applications (title, date, counts) go to `sessionStorage`. Names, contacts, addresses, plates, ID, licence, bank details, photos and documents are never written to browser storage.
- Submitting builds an `Application` (`types.ts`) with a local `LOCAL-XXXXXXXX` number. Nothing is sent. The success and tracking screens show "Submitted" only; later stages (Review, Inspection, Approval, Activation) are shown as pending and document review counts show "—".
- Validation is shared and unchanged (`validate.ts`, `rules.ts`): model year 2020 or newer, VIN, seats, ID number, licence expiry, Egypt criminal-record certificate, files PDF/JPG/PNG up to 10 MB.

## Where the API plugs in
| Need | Frontend hook |
|---|---|
| Submit an owner registration (owner, vehicle with pricing/policies/locations, drivers, documents) | `OwnerRegistration` → `onSubmit` of `OwnerWizard` (`owner.tsx`) |
| Submit an agency registration (company, representative, vehicles, drivers, documents) | `AgencyRegistration` → `onSubmit` (`agency.tsx`); vehicles and drivers are list items keyed by id; documents are keyed `vehicles.<id>.<slot>` and `drivers.<id>.<slot>` |
| Upload files (owner, vehicle, driver and company documents, photos) | `onboarding/upload.tsx` (`FileDef`); files are `UploadedFile` objects held in memory |
| List and read applications, with status per stage, document review results, inspection details, updates | `applications.tsx`; `Application` needs optional status fields |
| Real application number | replaces `newApplicationId()` in `wizard.tsx` |

`onSubmit` must stay a single request at a time, never retried automatically after a failure, and the UI must show the server's reference only after the server confirms. Use `apiRequest` / `ApiError` (`src/lib/api/client.ts`) and keep the distinct states for 401/403, 422, 429, 503, network and timeout.

## Open questions for the backend team
1. Endpoints, payloads and auth for owner and agency registration, and for document upload (single multipart, or upload then reference).
2. The status lifecycle and its names (the UI assumes Submitted, Review, Vehicle Inspection (owner only), Approval, Activation).
3. Per-document review status (approved, under review, rejected) and rejection reasons.
4. Inspection scheduling data (date, location, status).
5. How a partner is "verified" (the landing page says "Verified Partners") and what "Wide Vehicle Selection" is based on.
6. Terms & Conditions and Privacy Policy pages (the review checkbox names them but has no links yet).
7. Allowed file size and types per document (the UI uses 10 MB; the design reference shows smaller limits).
8. Whether the UI-only choices (representative authorization type, vehicle registration type and condition, company description) exist in the API.

---

# Update: API integration (TRANS-API-01)
Audience: frontend and backend engineers. Not customer-facing.

## Integrated (contract v1, `api/v1/transportation`)
GET `/options`, POST `/applications`, GET `/applications/{id}`, PUT `/partner`, POST/PUT `/vehicles`, POST/PUT `/drivers`, POST `/documents` (multipart), POST/DELETE `/assignments`, POST `/submit`.
Code: `src/features/transportation-api/` (schemas, api, issues, options-store) and `src/features/partner/server/` (flow, sync, mappers, documents, status).

## Session
The application token is kept in memory only (never storage or URL) and sent with `scopedToken`, so a 401 never signs the B2B user out. A reload loses the session; the contract has no recovery endpoint.

## Deferred (kept in code, hidden by `src/features/partner/deferred.ts`)
Set `SHOW_DEFERRED_FIELDS` and enable each id when the API accepts it.
- Owner: gender, bank details (bank details are Admin-only by contract and must not be collected).
- Vehicle: registration type/number, insurer, policy number, doors, condition, description.
- Other driver: country, city. Agency driver: alternative phone.
- Company: business type, description, website, vehicle/driver estimates, coverage, services, bank.
- Representative: photo, job title, nationality, ID type, birth date, gender, phones, email, address, authorization letter.
- No deletion endpoints exist: saved vehicles/drivers cannot be deleted in the UI.

## Assumptions to confirm with backend
Snapshot item field names (`id`/`vehicle_id`, assignment `ended_at`/`status`, document statuses); `allowed_document_types` shape; `driving_license_type` values beyond `private`; `plate_country_code` = partner country; E.164 built by stripping leading zeros; `trade_name`, WhatsApp and coordinates are not collected.

## Behaviour notes
- Registration is blocked (create and submit) when `policy_configured=false`, on 503, or when options fail to load.
- Uncertain creates (network/timeout) are never retried automatically.
- Submit reads the application first and respects `editable`, `can_submit` and `missing_requirements`.
- 429 uses `Retry-After`; uploads run one at a time.

## Tests
`tests/helpers/transportation-mock.ts` (stateful mock, any host), `tests/partner-flows.spec.ts`, `tests/transportation-integration.spec.ts`. Run against the demo build with `VITE_API_BASE_URL=https://api.royal.test`.

## Corrections (TRANS-API-01 final)
- A 401 or 404 on an application call never recreates the application. The applicant sees an expired-session / unavailable-application message, keeps all answers and chosen files in memory, and may start a new application only through "Start a new application" plus a confirmation. Uncertain creates (network, timeout, unreadable reply) are not repeated automatically.
- Staging read-only check (GET `/options`, 2026-12-24): `{data: {...}}` envelope; `allowed_document_types` is an object keyed by `partner|vehicle|driver` with string arrays; categories carry `code`, `name_en`, `name_ar`; years 2020-2027; 10240 KB; MIME jpeg, png, webp, pdf; limits vehicles 1 (individual) or 10 (company), drivers 20, document_versions 400, document_bytes_total 262144000; `policy_configured=false` for EG, SA, AE and for an unknown code (200, not an error). A missing `partner_type` returns 422. CORS allows the staging origin.
- When `policy_configured=false` the server lists only the seven vehicle photos as required; the partner and driver requirements arrive with the policy.

## Integration checklist (open items)
| Capability | State |
|---|---|
| Owner gender, bank details | Deferred: no API field (bank is Admin-only) |
| Vehicle registration number/type, insurer, policy, doors, condition, description | Deferred |
| Company business type, website, estimates, coverage, services | Deferred |
| Representative extras (photo, job title, nationality, ID type, birth date, phones, email, address, authorization) | Deferred |
| Other-driver country and city, agency driver alternative phone | Deferred |
| Delete saved vehicle/driver | Deferred: no endpoint |
| Session recovery after reload | Not possible: no endpoint |
| Country policy (EG individual and others) | Backend configuration pending |
| Live onboarding end to end | Not verified: needs a policy-configured test environment |
