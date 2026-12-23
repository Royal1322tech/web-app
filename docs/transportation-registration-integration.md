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
