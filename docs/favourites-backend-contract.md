# Favourites — backend dependency

Status (2026-12-07): the B2B API has **no favourites endpoints**. `GET /api/v1/b2b/favorites`, `/favourites`, `/me/favorites`, `/favorites/hotels` and `/wishlist` all answer 404 on staging (same as an unknown route), while `/api/v1/b2b/me` answers 401 without a token.

Frontend behaviour until then:
- Real sign-in builds (staging), owner decision 2026-12-07: Favourites is enabled and frontend-only. Each signed-in user of each company has a separate list in this browser's localStorage (`royal-vacation.favourites.v3:<companyId>:<userId>`); signed out, nothing is read or written. Live hotels are keyed by `hid`, live rooms by `hid` + normalised room name, with the card's display details (name, address, stars, image, bedding); never prices, rate indexes or tokens. The list doesn't follow the user to another browser until an API exists.
- Demo builds (sample hotels only): favourites are kept in this browser (`royal-vacation.favourites.v2`, migrating the old v1 hotel list), and the page says so.

Frontend architecture ready for the API: `src/features/favourites/favourites-store.ts` (`FavouritesAdapter { list, add, remove }`, one shared load, optimistic updates with rollback, per-item in-flight guard, `reset()` for account switches). A backend adapter only has to implement the interface and be returned from `favouritesAdapter`.

## Contract needed (proposal for the backend team — not implemented anywhere)
Authenticated (Bearer), scoped to the signed-in user **and** company; never cross-company.
- `GET /api/v1/b2b/favorites` → `{ data: [{ id, kind: "hotel" | "room", hotel_hid: int, room_key: string | null, created_at }] }` (one list call, no per-card requests).
- `POST /api/v1/b2b/favorites` `{ kind, hotel_hid, room_key? }` → `201 { data: {...} }`; idempotent (`200` if it already exists, no duplicates).
- `DELETE /api/v1/b2b/favorites/{id}` (or by `kind`+`hotel_hid`+`room_key`) → `204`; `404` if not the caller's.
- Errors: 401 signed out, 403 no permission, 422 invalid IDs, 429 with Retry-After.

Identifiers:
- Hotels: the stable `hotel_hid` already used by `/b2b/hotels/{hid}/rooms`.
- Rooms: live rooms replies have only `rate_index` and opaque `rooms_token`s (expiring), so **there is no stable room identifier today**. Room favourites on live hotels need a supplier-stable room key (e.g. room type code) from the backend; rate/booking tokens must never be stored.
- Saved items carry no price: availability, price and cancellation terms are always re-checked through the normal search → rooms → prebook flow.
