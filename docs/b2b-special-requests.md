# B2B booking special requests

Backend handoff contract received 2026-12-07 (verified by the backend against the official RateHawk B2B Start booking process documentation). The hotel-directed field is `user.comment` on RateHawk Finish (1–256 characters). A successful Finish response establishes supplier acceptance of that payload; hotel acknowledgment and fulfilment need separate evidence, which the integration does not have.

## Create a draft — POST /api/v1/b2b/bookings/draft

Existing headers, permission (`hotels.view`), validation, occupancy and review requirements apply. New optional body field:

```json
{ "special_requests": "Quiet room and late arrival around 22:00." }
```

- Optional. Omitted, `null`, `""` or whitespace-only text creates no request.
- A non-empty UTF-8 string of up to 256 characters, line breaks included; surrounding whitespace is trimmed. Numbers, arrays and longer strings return 422 with `errors.special_requests` (Laravel messages vary with locale):

```json
{ "message": "The special requests field must not be greater than 256 characters.", "errors": { "special_requests": ["The special requests field must not be greater than 256 characters."] } }
```

- Same Idempotency-Key + same normalised text replays the stored 201; changed text with the same key is 409.
- The 201 reply keeps its original shape and has no special request status: read Booking Details.
- Client-sent status, `hotel_confirmed` or company overrides are ignored.

## Booking Details — GET /api/v1/b2b/bookings/{booking}

`data.special_requests` is `null` (no managed request, including historical bookings) or:

```json
{
  "text": "Quiet room and late arrival around 22:00.",
  "delivery_status": "delivery_unknown",
  "supplier_accepted_at": null,
  "hotel_confirmed": false,
  "follow_up": { "ticket_id": "44444444-4444-4444-8444-444444444444", "status": "open" },
  "disclaimer_en": "Special requests are subject to availability and hotel confirmation.",
  "disclaimer_ar": "الطلبات الخاصة تخضع للتوافر وتأكيد الفندق."
}
```

`supplier_accepted_at` is a nullable timestamp; `follow_up` is `null` or `{ ticket_id, status }`. The list, my-bookings and my-incomplete endpoints keep their summary shape (no special requests).

| delivery_status | Meaning |
| --- | --- |
| saved | Stored with the draft; not yet submitted to the supplier. |
| submitted | Finish claimed; supplier acceptance unverified. |
| supplier_accepted | The Finish response accepted the payload containing the comment. |
| delivery_unknown | Timeout, error or interrupted persistence; Operations verifies. |
| unsupported | Supplier comments disabled server-side; an Operations case was created. |

| follow_up.status | Meaning |
| --- | --- |
| open | Created for Operations review. |
| in_progress | Staff are handling the case. |
| waiting_for_customer | Staff need customer input. |
| resolved | Staff recorded resolution. |
| closed | Ticket handling is closed. |

Booking confirmation and request delivery are independent. `hotel_confirmed` stays false (no evidence exists); there is no fulfilled state, and closing a ticket is not hotel confirmation. Clients must not present `supplier_accepted` as fulfilment. Internal notification state is never part of Booking Details.

## Frontend handoff

Collect optional text (≤256 characters) in the draft request; show the persisted text as escaped plain text with line breaks, `delivery_status`, `follow_up` and the customer disclaimer.

Frontend implementation (2026-12-07): Guest details textarea + counter (`booking-draft-form.tsx`), body field in `createBookingDraft`, Booking Details card (`special-requests-card.tsx`, parsed in `getBooking` only). The UI shows the owner-specified disclaimer: "Special requests are subject to availability and hotel confirmation." / "الطلبات الخاصة حسب التوافر وتخضع لتأكيد الفندق."

Backend operations (migration `2026_12_07_000002_add_special_request_delivery`, the `bookings:follow-up-special-requests` scheduler command, `RATEHAWK_SPECIAL_REQUESTS_ENABLED`) are backend-only and outside this repository. Live supplier acceptance and hotel fulfilment have not been verified.
