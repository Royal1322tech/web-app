import { expect, test, type Page, type Request } from "@playwright/test";
import { parseB2BHotelSearch } from "../src/features/hotels/api/b2b-hotel-search";
import { classifyOfflineError, offersQuery } from "../src/features/offline/api/b2b-offline";
import { photoIdOf } from "../src/features/offline/api/offline-cards";
import { ApiError } from "../src/lib/api/client";

/*
 * Offline Deals against MOCKED responses shaped like the 2026-12-14 handover contract. Nothing here
 * reaches staging (api.royal.test does not resolve): no booking, hold, email or supplier call is real.
 */
const APP = "http://127.0.0.1:4177";
const COMPANY = "8f14e45f-ceea-467a-9575-3c4b1f0b5c1a";
const TOKEN = "12|mocked-sanctum-token";
const PROPERTY = "0f0e0d0c-1111-4222-8333-444455556666";
const OFFER = "aaaaaaaa-1111-4222-8333-444455556666";
const PHOTO = "bbbbbbbb-1111-4222-8333-444455556666";
const BOOKING = "cccccccc-1111-4222-8333-444455556666";
const CUSTOMER = "dddddddd-1111-4222-8333-444455556666";
const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "Accept, Authorization, Content-Type, X-Locale, Idempotency-Key", "Access-Control-Allow-Methods": "GET, POST, OPTIONS" };
const rooms = encodeURIComponent(JSON.stringify([{ adults: 1, childAges: [8] }]));
const STAY = `destination=dubai&nationality=EG&checkIn=2030-12-06&checkOut=2030-12-09&rooms=${rooms}`;
const OFFERS_URL = `${APP}/offline-properties/${PROPERTY}/offers?${STAY}`;
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64");

const profile = {
  message: "Profile retrieved successfully.",
  data: {
    user: { id: 7, name: "Laila Hassan", email: "laila@example.test" },
    company: { id: COMPANY, name: "Nile Gate Tours", legal_name: "Nile Gate Tours LLC", display_name: "Nile Gate Tours", status: "approved", account_currency: "USD", preferred_locale: "en", country_code: "EG", city: "Alexandria", address: "1 Corniche Road", business_type: "travel_agency", registration_no: "CR-1", tax_no: null, employee_count: 12 },
    membership: { role_code: "company_admin", status: "active" },
  },
};

const card = (overrides: Record<string, unknown> = {}) => ({
  id: `offline:${PROPERTY}:${OFFER}`, source: "offline", property_key: `offline:${PROPERTY}`, property_id: PROPERTY, offer_id: OFFER, hid: null,
  name: "Contracted Apartment", address: "1 Marina Walk, Dubai", stars: 4, latitude: 25.2, longitude: 55.3, board: "breakfast", kind: "apartment",
  description: null, room_name: "Marina Suite", max_adults: 2, max_children: 1, max_child_age: 12,
  image: `https://api.royal.test/api/v1/b2b/offline-photos/${PHOTO}`, photos: [{ id: PHOTO, url: `https://api.royal.test/api/v1/b2b/offline-photos/${PHOTO}` }],
  price_minor: 13200, currency: "USD", booking_enabled: true, confirmation_mode: "manual", ...overrides,
});
const supplierHotel = { result_index: 0, hid: 5001, name: "Supplier Hotel", address: "2 Test Street", stars: 5, image: null, rooms: [], pricing_status: "unverified", booking_enabled: false };
const searchReply = (status = { ratehawk: "available", offline: "available" }, hotels: unknown[] = [card(), supplierHotel], partial = false) => ({
  success: true, code: "HOTEL_SEARCH_PREVIEW", message: "ok",
  data: { hotels, total: hotels.length, page: 1, per_page: 20, currency: "EGP", supplier_currency: "USD", pricing_verified: false, booking_enabled: false, source_status: status, partial_results: partial },
});
const quote = (overrides: Record<string, unknown> = {}) => ({
  quote_token: "quote-token-1", expires_at: new Date(Date.now() + 14 * 60_000).toISOString(), checkin: "2030-12-06", checkout: "2030-12-09",
  rooms: [{ adults: 1, children: [8] }], hotel_name: "Contracted Apartment", room_name: "Marina Suite", board: "breakfast", source: "offline",
  property_id: PROPERTY, offer_id: OFFER, total_minor: 39600, currency: "USD", confirmation_mode: "manual",
  free_cancellation_until: "2030-12-01T12:00:00.000000Z", terms: "Free cancellation until 1 December.", policy_version: 1, ...overrides,
});
const state = (overrides: Record<string, unknown> = {}) => ({
  booking_id: BOOKING, booking_no: "HTL-OFF-1", source: "offline", status: "pending", confirmation_state: null, confirmed_at: null,
  fulfillment_status: "pending", payment_status: "held", cancellation_status: null, refund_status: null, approved_refund_minor: null, settled_refund_minor: null,
  hotel_name: "Contracted Apartment", check_in: "2030-12-06", check_out: "2030-12-09", rooms_count: 1, room_name: "Marina Suite", board: "breakfast",
  total_minor: 39600, currency: "USD", hotel_confirmation_reference: null, special_requests: null, free_cancellation_until: "2030-12-01T12:00:00.000000Z", ...overrides,
});
const record = (overrides: Record<string, unknown> = {}) => ({
  data: {
    booking_id: BOOKING, booking_no: "HTL-OFF-1", status: "pending", source: "offline", currency: "USD", check_in: "2030-12-06", check_out: "2030-12-09", rooms_count: 1,
    guests: [{ first_name: "Mona", last_name: "Adel", guest_type: "adult", is_lead: true }], ...overrides,
  },
});

type Reply = { status?: number; json?: unknown; abort?: boolean; body?: Buffer | string; type?: string };
type Handlers = Record<string, (request: Request, attempt: number) => Reply>;

/** A signed-in company whose API is fully mocked. Handlers are keyed "METHOD /path" below /api/v1. */
async function signedIn(page: Page, handlers: Handlers, locale: "en" | "ar" = "en") {
  const calls: { key: string; request: Request }[] = [];
  await page.addInitScript(({ token, companyId, locale }) => {
    if (!sessionStorage.getItem("royal-travel.b2b-session.v1")) sessionStorage.setItem("royal-travel.b2b-session.v1", JSON.stringify({ token, expiresAt: Date.now() + 3_600_000, companyId }));
    localStorage.setItem("royal-vacation.locale", locale);
  }, { token: TOKEN, companyId: COMPANY, locale });
  const defaults: Handlers = {
    "GET /b2b/me": () => ({ json: profile }),
    "GET /b2b/notifications/unread-count": () => ({ json: { unread_count: 0 } }),
    "GET /foundation-check": () => ({ json: { locale: "en", direction: "ltr" } }),
    "GET /b2b/destinations": () => ({ json: { success: true, code: "OK", scope: "sandbox_known", data: [] } }),
    "GET /b2b/customers": () => ({ json: { data: [{ id: CUSTOMER, first_name: "Omar", last_name: "Nabil", email: "omar@example.test", phone: null }], current_page: 1, last_page: 1, per_page: 20, total: 1 } }),
    [`GET /b2b/offline-photos/${PHOTO}`]: () => ({ body: PNG, type: "image/png" }),
  };
  await page.route("https://api.royal.test/**", async (route) => {
    const request = route.request();
    if (request.method() === "OPTIONS") return route.fulfill({ status: 204, headers: cors });
    const key = `${request.method()} ${new URL(request.url()).pathname.replace(/^\/api\/v1/, "")}`;
    calls.push({ key, request });
    const handler = handlers[key] ?? defaults[key];
    const reply: Reply = handler ? handler(request, calls.filter((call) => call.key === key).length) : { status: 404, json: { message: "Not found." } };
    if (reply.abort) return route.abort("connectionrefused");
    return route.fulfill(reply.body !== undefined ? { status: reply.status ?? 200, headers: cors, body: reply.body, contentType: reply.type } : { status: reply.status ?? 200, headers: cors, json: reply.json ?? {} }).catch(() => {});
  });
  const of = (key: string) => calls.filter((call) => call.key === key).map((call) => call.request);
  /** Supplier and confirmation endpoints an offline booking must never touch. */
  const supplierCalls = () => calls.map((call) => call.key).filter((key) => /\/hotels\/[^/]+\/(rooms|select|prebook)|\/confirm$|\/favou?rites.*POST|bookings\/draft|cancellation-status/.test(key) || (key.startsWith("POST") && key.includes("favorite")));
  return { calls, of, supplierCalls };
}

const offersHandlers: Handlers = {
  [`GET /b2b/offline-properties/${PROPERTY}/offers`]: () => ({ json: { data: [card()] } }),
  "POST /b2b/offline-quotes": () => ({ json: { data: quote() } }),
};

async function toGuestStep(page: Page) {
  await page.goto(OFFERS_URL);
  await expect(page.locator("[data-offline-offer-price]")).toContainText("USD 132.00");
  await page.getByRole("button", { name: "View terms and request" }).click();
  await expect(page.locator("[data-offline-quote-total]")).toContainText("USD 396.00");
  await page.getByRole("checkbox", { name: /I accept these booking terms/ }).check();
  await page.getByRole("button", { name: "Continue to guest details" }).click();
}

async function fillGuests(page: Page) {
  const form = page.locator("[data-offline-form]");
  await form.getByRole("radio", { name: "Omar Nabil" }).check();
  await form.getByLabel("Contact email").fill("ops@example.test");
  await form.getByLabel("Contact phone").fill("+20100000000");
  const adult = form.locator('[data-guest="r0-a0"]');
  await adult.getByLabel("First name").fill("Mona");
  await adult.getByLabel("Last name").fill("Adel");
  const child = form.locator('[data-guest="r0-c0"]');
  await child.getByLabel("First name").fill("Sara");
  await child.getByLabel("Last name").fill("Adel");
}

const expectedBody = {
  quote_token: "quote-token-1", accepted_total_minor: 39600, accepted_policy_version: 1, customer_id: CUSTOMER,
  contact_email: "ops@example.test", contact_phone: "+20100000000", special_requests: null,
  guests: [
    { first_name: "Mona", last_name: "Adel", guest_type: "adult", room_index: 0, is_lead: true, nationality_code: "EG" },
    { first_name: "Sara", last_name: "Adel", guest_type: "child", room_index: 0, is_lead: false, age: 8, nationality_code: "EG" },
  ],
};

/** Offline totals are the backend's own selling totals (USD): shown as sent. My Bookings still lists no amount. */
const expectNoPrice = (page: Page) => expect(page.locator("body")).not.toContainText(/132\.00|396\.00|420\.00/);
const noOverflow = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

test.describe("Offline Deals: parsing (no browser)", () => {
  test("offline cards join the results without changing supplier cards, and never carry a hid", () => {
    const parsed = parseB2BHotelSearch(searchReply({ ratehawk: "unavailable", offline: "available" }, [card(), supplierHotel, card({ price_minor: "132" })], true));
    expect(parsed.hotels).toHaveLength(2); // the malformed offline card is dropped, not guessed
    expect(parsed.hotels[0]).toMatchObject({ hid: null, offline: { propertyId: PROPERTY, propertyKey: `offline:${PROPERTY}`, photoId: PHOTO } });
    expect(parsed.hotels[0].offline).toMatchObject({ priceMinor: 13200, currency: "USD" }); // the card's total, as sent (never recalculated)
    expect(parsed.hotels[0].rooms[0].selling_price).toBeNull(); // and never mistaken for a supplier price
    expect(parsed.hotels[1]).toMatchObject({ hid: 5001, name: "Supplier Hotel" });
    expect(parsed.hotels[1]).not.toHaveProperty("offline");
    expect(parsed.sources).toEqual({ ratehawk: "unavailable", offline: "available" });
    expect(parsed.partial).toBe(true);
  });

  test("builds the offers query, reads photo IDs only from protected photo URLs and classifies the codes", () => {
    expect(decodeURIComponent(offersQuery({ checkin: "2030-12-06", checkout: "2030-12-09", residency: "eg", rooms: [{ adults: 2, children: [8] }, { adults: 1, children: [] }] })))
      .toBe("checkin=2030-12-06&checkout=2030-12-09&residency=eg&guests[0][adults]=2&guests[0][children][0]=8&guests[1][adults]=1");
    expect(photoIdOf(`https://api.royal.test/api/v1/b2b/offline-photos/${PHOTO}`)).toBe(PHOTO);
    expect(photoIdOf("https://elsewhere.test/photo.jpg")).toBeNull();
    expect(classifyOfflineError(new ApiError("server", 409, {}, "OFFLINE_QUOTE_EXPIRED"))).toBe("quote_expired");
    expect(classifyOfflineError(new ApiError("server", 409))).toBe("conflict");
    expect(classifyOfflineError(new ApiError("unavailable", 503, {}, "OFFLINE_PRICING_UNAVAILABLE"))).toBe("pricing_unavailable");
    expect(classifyOfflineError(new ApiError("timeout"))).toBe("timeout");
  });
});

test.describe("Offline Deals: search and map", () => {
  test("shows the offline card with its USD total, loads its photo with the token and links to its offers", async ({ page }) => {
    const api = await signedIn(page, { "POST /b2b/hotels/search": () => ({ json: searchReply() }) });
    await page.goto(`${APP}/search?${STAY}`);
    const offline = page.locator(`[data-offline="${PROPERTY}"]`);
    await expect(offline.getByText("Royal offline deal")).toBeVisible();
    await expect(offline.locator("[data-price=offline]")).toContainText("USD 132.00");
    await expect(offline.getByRole("button", { name: /favourite|save/i })).toHaveCount(0);
    await expect(offline.getByRole("link", { name: "View offers" })).toHaveAttribute("href", new RegExp(`/offline-properties/${PROPERTY}/offers\\?`));
    await expect(offline.locator("img[data-offline-photo]")).toHaveAttribute("src", /^blob:/);
    expect(api.of(`GET /b2b/offline-photos/${PHOTO}`)[0].headers().authorization).toBe(`Bearer ${TOKEN}`);
    await expect(page.getByRole("link", { name: "View rooms" })).toHaveAttribute("href", /\/hotels\/rooms\/5001/);
    await expect(page.locator("[data-source-notice]")).toHaveCount(0);
    expect(api.supplierCalls()).toEqual([]);
  });

  test("says when the results are partial", async ({ page }) => {
    await signedIn(page, { "POST /b2b/hotels/search": () => ({ json: searchReply({ ratehawk: "available", offline: "location_required" }, [supplierHotel], true) }) });
    await page.goto(`${APP}/search?${STAY}`);
    await expect(page.locator("[data-source-notice]")).toContainText("Royal offline deals aren't included");
  });

  test("lists an offline map marker by property_key, without a price or a supplier rooms link", async ({ page }) => {
    const marker = { id: `offline:${PROPERTY}:${OFFER}`, source: "offline", property_key: `offline:${PROPERTY}`, property_id: PROPERTY, offer_id: OFFER, hid: null, name: "Contracted Apartment", address: "1 Marina Walk", stars: 4, latitude: 25.2, longitude: 55.3, image: null, is_favorite: false };
    await signedIn(page, {
      "POST /b2b/hotels/search": () => ({ json: searchReply() }),
      "GET /b2b/hotel-areas": () => ({ json: { data: [] } }),
      "POST /b2b/hotels/map": () => ({ json: { success: true, code: "HOTEL_AREA_MAP", area: null, reference: { type: "city", destination: "dubai", latitude: 25.2, longitude: 55.27, radius_km: 10 }, data: { hotels: [marker], total: 1, located: 1, without_location: 0, truncated: false, source_status: { ratehawk: "unavailable", offline: "available" }, partial_results: true } } }),
    });
    await page.goto(`${APP}/search?${STAY}&view=map`);
    const item = page.locator(`[data-map-card="offline:${PROPERTY}"]`);
    await expect(item.getByRole("link", { name: "View offers" })).toHaveAttribute("href", new RegExp(`/offline-properties/${PROPERTY}/offers`));
    await expect(item).not.toContainText("$");
    await expect(page.locator("[data-source-notice]")).toContainText("Supplier hotels aren't available");
  });
});

test.describe("Offline Deals: request", () => {
  test("quotes, collects guests and submits once, then awaits Royal confirmation", async ({ page }) => {
    const api = await signedIn(page, { ...offersHandlers, "POST /b2b/offline-bookings": () => ({ status: 201, json: { data: state() } }) });
    await toGuestStep(page);
    await fillGuests(page);
    await page.getByRole("button", { name: "Submit booking request" }).click();
    await expect(page.getByRole("heading", { name: "Awaiting Royal confirmation" })).toBeFocused();
    await expect(page.locator("[data-offline-result]")).toContainText("The booking amount is held in your company wallet");
    expect(api.of("POST /b2b/offline-quotes")[0].postDataJSON()).toEqual({ offer_id: OFFER, checkin: "2030-12-06", checkout: "2030-12-09", residency: "eg", rooms: [{ adults: 1, children: [8] }] });
    const [submission] = api.of("POST /b2b/offline-bookings");
    expect(submission.postDataJSON()).toEqual(expectedBody);
    expect(submission.headers()["idempotency-key"]).toMatch(/^[A-Za-z0-9_-]{16,100}$/);
    expect(api.of("POST /b2b/offline-bookings")).toHaveLength(1);
    expect(await page.evaluate(() => sessionStorage.getItem("royal-vacation.offline-pending.v1"))).toBeNull();
    expect(api.supplierCalls()).toEqual([]);
  });

  test("after an uncertain submission, even across a reload, only the same key and body are sent again", async ({ page }) => {
    const api = await signedIn(page, { ...offersHandlers, "POST /b2b/offline-bookings": (_request, attempt) => (attempt === 1 ? { abort: true } : { status: 201, json: { data: state() } }) });
    await toGuestStep(page);
    await fillGuests(page);
    await page.getByRole("button", { name: "Submit booking request" }).click();
    await expect(page.locator("[data-pending-submission]")).toBeVisible();
    await expect(page.getByRole("button", { name: "Submit booking request" })).toBeDisabled();
    await page.reload();
    await page.getByRole("button", { name: "Send the same request again" }).click();
    await expect(page.getByRole("heading", { name: "Awaiting Royal confirmation" })).toBeVisible();
    const [first, second] = api.of("POST /b2b/offline-bookings");
    expect(second.postData()).toBe(first.postData());
    expect(second.headers()["idempotency-key"]).toBe(first.headers()["idempotency-key"]);
    expect(api.of("POST /b2b/offline-quotes")).toHaveLength(1);
  });

  test("an expired price keeps the guests, needs a new quote and a renewed acceptance, and uses a new key", async ({ page }) => {
    const api = await signedIn(page, {
      ...offersHandlers,
      "POST /b2b/offline-quotes": (_request, attempt) => ({ json: { data: quote(attempt === 1 ? {} : { quote_token: "quote-token-2", total_minor: 42000, policy_version: 2 }) } }),
      "POST /b2b/offline-bookings": (_request, attempt) => (attempt === 1 ? { status: 409, json: { message: "OFFLINE_QUOTE_EXPIRED" } } : { status: 201, json: { data: state({ total_minor: 42000 }) } }),
    });
    await toGuestStep(page);
    await fillGuests(page);
    await page.getByRole("button", { name: "Submit booking request" }).click();
    await expect(page.locator("[data-quote-expired]")).toBeVisible();
    await page.getByRole("button", { name: "Refresh and review again" }).click();
    await expect(page.locator("[data-repriced]")).toContainText("USD 396.00");
    await expect(page.locator("[data-repriced]")).toContainText("USD 420.00");
    const accept = page.getByRole("checkbox", { name: /I accept these booking terms/ });
    await expect(accept).not.toBeChecked();
    await page.getByRole("button", { name: "Continue to guest details" }).click();
    await expect(page.getByText("Accept the terms to continue.")).toBeVisible();
    await accept.check();
    await page.getByRole("button", { name: "Continue to guest details" }).click();
    await expect(page.locator('[data-guest="r0-a0"]').getByLabel("First name")).toHaveValue("Mona");
    expect(api.of("POST /b2b/offline-bookings")).toHaveLength(1); // nothing is resubmitted by itself
    await page.getByRole("button", { name: "Submit booking request" }).click();
    await expect(page.getByRole("heading", { name: "Awaiting Royal confirmation" })).toBeVisible();
    const [first, second] = api.of("POST /b2b/offline-bookings");
    expect(second.postDataJSON()).toMatchObject({ quote_token: "quote-token-2", accepted_total_minor: 42000, accepted_policy_version: 2 });
    expect(second.headers()["idempotency-key"]).not.toBe(first.headers()["idempotency-key"]);
  });

  test("Arabic is right-to-left with no horizontal overflow at 320px", async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 800 });
    await signedIn(page, offersHandlers, "ar");
    await page.goto(OFFERS_URL);
    await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
    await expect(page.locator("[data-offline-offer]")).toBeVisible();
    expect(await noOverflow(page)).toBeLessThanOrEqual(0);
    await page.getByRole("button", { name: "عرض الشروط والطلب" }).click();
    await page.getByRole("checkbox").check();
    expect(await noOverflow(page)).toBeLessThanOrEqual(0);
    await page.getByRole("button", { name: "المتابعة إلى بيانات الضيوف" }).click();
    await expect(page.locator("[data-offline-form]")).toBeVisible();
    expect(await noOverflow(page)).toBeLessThanOrEqual(0);
  });
});

test.describe("Offline Deals: booking", () => {
  const BOOKING_URL = `${APP}/bookings/${BOOKING}`;

  test("never shows an offline total in My Bookings", async ({ page }) => {
    const entry = { booking_id: BOOKING, booking_no: "HTL-OFF-1", status: "pending", source: "offline", currency: "USD", customer_total: "396.00", hotel_name: "Contracted Apartment" };
    await signedIn(page, { "GET /b2b/bookings/my-bookings": () => ({ json: { data: [entry], current_page: 1, last_page: 1, total: 1 } }) });
    await page.goto(`${APP}/bookings`);
    await expect(page.locator("[data-live-booking-card]")).toContainText("Royal offline deal");
    await expect(page.locator("[data-live-booking-card]")).toContainText("Awaiting Royal confirmation");
    await expectNoPrice(page);
  });

  test("shows separate states, cancels a pending request with a reason only, and offers no documents", async ({ page }) => {
    let cancelled = false;
    const released = state({ status: "cancelled", fulfillment_status: "cancelled", payment_status: "released", cancellation_status: "completed" });
    const api = await signedIn(page, {
      [`GET /b2b/bookings/${BOOKING}`]: () => ({ json: record() }),
      [`GET /b2b/offline-bookings/${BOOKING}`]: () => ({ json: { data: cancelled ? released : state() } }),
      [`POST /b2b/bookings/${BOOKING}/cancel`]: () => { cancelled = true; return { status: 202, json: { data: released } }; },
    });
    await page.goto(BOOKING_URL);
    await expect(page.locator("[data-offline-headline]")).toHaveText("Awaiting Royal confirmation");
    await expect(page.locator('[data-state="payment"]')).toContainText("Held, not charged");
    await expect(page.getByRole("link", { name: "View invoice" })).toHaveCount(0);
    await expect(page.getByRole("button", { name: /voucher/i })).toHaveCount(0);
    await expect(page.locator("[data-offline-total]")).toContainText("USD 396.00");
    await page.getByRole("button", { name: "Cancel request" }).click();
    await page.getByLabel("Reason for cancellation").fill("Changed plans");
    await page.getByRole("button", { name: "Cancel and release the hold" }).click();
    await expect(page.locator("[data-offline-headline]")).toHaveText("Cancelled");
    await expect(page.locator('[data-state="payment"]')).toContainText("Hold released");
    expect(api.of(`POST /b2b/bookings/${BOOKING}/cancel`)[0].postDataJSON()).toEqual({ reason: "Changed plans" });
    expect(api.of(`POST /b2b/bookings/${BOOKING}/cancellation-preview`)).toHaveLength(0);
    expect(api.supplierCalls()).toEqual([]);
  });

  test("shows a Royal rejection, and reads the status again when the connection returns", async ({ page }) => {
    let rejected = false;
    await signedIn(page, {
      [`GET /b2b/bookings/${BOOKING}`]: () => ({ json: record() }),
      [`GET /b2b/offline-bookings/${BOOKING}`]: () => ({ json: { data: rejected ? state({ status: "failed", fulfillment_status: "rejected", payment_status: "released" }) : state() } }),
    });
    await page.goto(BOOKING_URL);
    await expect(page.locator("[data-offline-headline]")).toHaveText("Awaiting Royal confirmation");
    rejected = true;
    await page.evaluate(() => window.dispatchEvent(new Event("online")));
    await expect(page.locator("[data-offline-headline]")).toHaveText("Rejected by Royal");
  });

  test("a confirmed booking needs fresh terms, renewed acceptance after a change, and Royal review", async ({ page }) => {
    const confirmed = state({ status: "confirmed", fulfillment_status: "confirmed", payment_status: "captured", confirmed_at: "2030-11-01T10:00:00Z", hotel_confirmation_reference: "CNF-9" });
    let requested = false;
    const review = { ...confirmed, cancellation_status: "pending_admin_approval", refund_status: "pending_review" };
    const terms = (version: string) => ({ data: { verified: true, free_cancellation_until: "2030-12-01T12:00:00Z", timezone: "UTC", type: "conditional", is_refundable: null, message: `Terms ${version}`, booking_status: "confirmed", currency: "USD", requires_admin_approval: true, can_request_cancellation: true, terms: null, estimated_cancellation_charge_cents: null, estimated_refund_cents: null, preview_token: version.repeat(64) } });
    const api = await signedIn(page, {
      [`GET /b2b/bookings/${BOOKING}`]: () => ({ json: record({ status: "confirmed" }) }),
      [`GET /b2b/offline-bookings/${BOOKING}`]: () => ({ json: { data: requested ? review : confirmed } }),
      [`POST /b2b/bookings/${BOOKING}/cancellation-preview`]: (_request, attempt) => ({ json: terms(attempt === 1 ? "a" : "b") }),
      [`POST /b2b/bookings/${BOOKING}/cancel`]: (_request, attempt) => {
        if (attempt === 1) return { status: 409, json: { message: "OFFLINE_CANCELLATION_TERMS_CHANGED" } };
        requested = true;
        return { status: 202, json: { data: review } };
      },
      [`GET /b2b/bookings/${BOOKING}/voucher/download`]: () => ({ body: "%PDF-1.4 mocked", type: "application/pdf" }),
    });
    await page.goto(BOOKING_URL);
    await expect(page.getByRole("link", { name: "View invoice" })).toBeVisible();
    const download = page.waitForEvent("download");
    await page.getByRole("button", { name: "Download voucher (PDF)" }).click();
    expect((await download).suggestedFilename()).toBe("Voucher-HTL-OFF-1.pdf");

    await page.getByRole("button", { name: "Request cancellation" }).click();
    await page.getByLabel("Reason for cancellation").fill("Please cancel");
    const accept = page.getByRole("checkbox", { name: "I accept these cancellation terms." });
    await accept.check();
    await page.getByRole("button", { name: "Send for Royal review" }).click();
    await expect(page.getByText("Terms b")).toBeVisible();
    await expect(accept).not.toBeChecked();
    await accept.check();
    await page.getByRole("button", { name: "Send for Royal review" }).click();
    await expect(page.locator('[data-offline-cancellation="review"]')).toBeVisible();
    await expect(page.locator("[data-offline-headline]")).toHaveText("Cancellation awaiting Royal review");
    await expect(page.locator('[data-state="booking"]')).toContainText("Confirmed");
    expect(api.of(`POST /b2b/bookings/${BOOKING}/cancel`)[1].postDataJSON()).toEqual({ reason: "Please cancel", accept_cancellation_terms: true, preview_token: "b".repeat(64) });
    expect(api.supplierCalls()).toEqual([]);
    await page.setViewportSize({ width: 320, height: 800 });
    expect(await noOverflow(page)).toBeLessThanOrEqual(0);
  });
});

/* ---- Bank transfer, booking details and error states (offline hotels integration) ---- */
const TRANSFER = "transfer-1";
const RECEIPT = { name: "receipt.png", mimeType: "image/png", buffer: PNG };
const accountRow = { id: 1, bank_name: "Mocked Bank", account_name: "Royal Vacation", account_number: "123456789", iban: "EG380019000500000000263180002", currency: "USD", is_active: true };
const transfer = (overrides: Record<string, unknown> = {}) => ({
  id: TRANSFER, reference: "RV-TRF-1", amount_cents: 39600, currency: "USD", wallet_credit_cents: 39600, exchange_rate: "1.000000000000",
  bank_snapshot: JSON.stringify({ bank_name: "Mocked Bank", account_name: "Royal Vacation", account_number: "123456789", iban: "EG380019000500000000263180002" }),
  status: "instructions", expires_at: new Date(Date.now() + 30 * 60_000).toISOString(), has_receipt: false, rejection_reason: null, confirmation_state: null, ...overrides,
});
/** The 201 reply of a bank-transfer submission: only these fields. */
const awaitingTransfer = { data: { booking_id: BOOKING, payment_method: "bank_transfer", payment_status: "awaiting_transfer", fulfillment_status: "pending", total_minor: 39600, currency: "USD" } };
const bankHandlers = (extra: Handlers = {}): Handlers => ({
  ...offersHandlers,
  "GET /b2b/wallet-topups/bank-accounts": () => ({ json: [accountRow] }),
  "POST /b2b/offline-bookings": () => ({ status: 201, json: awaitingTransfer }),
  ...extra,
});

async function submitWithBank(page: Page) {
  await toGuestStep(page);
  await fillGuests(page);
  await page.getByRole("radio", { name: /Bank Transfer/ }).check();
  await page.getByRole("button", { name: "Submit booking request" }).click();
}

test.describe("Offline Deals: bank transfer", () => {
  test("offers Wallet and Bank Transfer, sends payment_mode and follows receipt, approval and the held amount without confirming", async ({ page }) => {
    let transferState = transfer();
    let bookingState: Record<string, unknown> = { booking_id: BOOKING, booking_no: "HTL-OFF-1", source: "offline", status: "pending", fulfillment_status: "pending", payment_status: "awaiting_transfer", total_minor: 39600, currency: "USD" };
    const api = await signedIn(page, bankHandlers({
      "POST /b2b/wallet-topups/instructions": () => ({ json: transferState }),
      [`POST /b2b/wallet-topups/${TRANSFER}/submit`]: () => { transferState = transfer({ status: "pending", has_receipt: true }); return { json: transferState }; },
      [`GET /b2b/wallet-topups/${TRANSFER}`]: () => ({ json: transferState }),
      // The status endpoint answers without a data wrapper.
      [`GET /b2b/bookings/${BOOKING}/status`]: () => ({ json: bookingState }),
    }));
    await toGuestStep(page);
    await fillGuests(page);
    await expect(page.getByRole("radio", { name: /Wallet/ })).toBeChecked();
    await expect(page.getByRole("radio", { name: /Bank Transfer/ })).toBeEnabled();
    await page.getByRole("radio", { name: /Bank Transfer/ }).check();
    await page.getByRole("button", { name: "Submit booking request" }).click();

    // Nothing is held or confirmed yet: the screen asks for the transfer.
    await expect(page.getByRole("heading", { name: "Booking request created: complete your bank transfer" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Awaiting Royal confirmation" })).toHaveCount(0);
    await expect(page.locator("[data-transfer-sandbox]")).toContainText("Don't send real money");
    const [submission] = api.of("POST /b2b/offline-bookings");
    expect(submission.postDataJSON()).toEqual({ ...expectedBody, payment_mode: "bank_transfer" });
    await page.getByRole("button", { name: "Get transfer details" }).click();
    await expect(page.locator('[data-transfer-detail="reference"]')).toContainText("RV-TRF-1");
    await expect(page.locator('[data-transfer-detail="customer-price"]')).toContainText("USD 396.00");
    const [instructions] = api.of("POST /b2b/wallet-topups/instructions");
    expect(instructions.postDataJSON()).toMatchObject({ bank_account_id: 1, booking_id: BOOKING, currency: "USD", amount_cents: 39600 });
    expect(instructions.postDataJSON().request_key).toMatch(/^bt_[0-9a-f]{32}$/);

    await page.locator("[data-offline-bank-transfer] input[type=file]").setInputFiles(RECEIPT);
    await page.getByRole("button", { name: "Submit Payment Receipt" }).click();
    // A receipt is evidence, not payment.
    await expect(page.locator('[data-offline-payment="pending"]')).toContainText("Pending payment verification");
    await expect(page.locator("[data-offline-payment]")).not.toContainText("Awaiting Royal confirmation");
    const submit = api.of(`POST /b2b/wallet-topups/${TRANSFER}/submit`)[0];
    expect(submit.postData()).toContain('name="accept_price"');

    // Approved, but the amount isn't held yet: still not "Awaiting Royal confirmation".
    transferState = transfer({ status: "approved", has_receipt: true, confirmation_state: "awaiting_royal_confirmation" });
    await page.getByRole("button", { name: "Refresh status" }).click();
    await expect(page.locator('[data-offline-payment="reserving"]')).toContainText("Payment approved");
    await expect(page.locator("[data-offline-payment]")).not.toContainText("Awaiting Royal confirmation");

    bookingState = { ...bookingState, payment_status: "held", fulfillment_status: "under_confirmation" };
    await page.getByRole("button", { name: "Refresh status" }).click();
    await expect(page.locator('[data-offline-payment="awaiting_confirmation"]')).toContainText("Awaiting Royal confirmation");
    expect(api.supplierCalls()).toEqual([]);
    expect(api.of(`POST /b2b/bookings/${BOOKING}/confirm`)).toHaveLength(0);
  });

  test("bank transfer is not offered when the backend has it switched off", async ({ page }) => {
    await signedIn(page, bankHandlers({ "GET /b2b/wallet-topups/bank-accounts": () => ({ status: 403, json: { message: "Forbidden." } }) }));
    await toGuestStep(page);
    await expect(page.getByRole("radio", { name: /Wallet/ })).toBeChecked();
    await expect(page.getByRole("radio", { name: /Bank Transfer/ })).toHaveCount(0);
  });

  test("a rejected transfer can be replaced by a new one with a new key; a closed booking keeps the credit", async ({ page }) => {
    let created = 0;
    const api = await signedIn(page, bankHandlers({
      "POST /b2b/wallet-topups/instructions": () => ({ json: transfer({ id: `transfer-${++created}`, status: created === 1 ? "pending" : "instructions", has_receipt: created === 1 }) }),
      "GET /b2b/wallet-topups/transfer-1": () => ({ json: transfer({ id: "transfer-1", status: "rejected", has_receipt: true, rejection_reason: "Receipt unreadable" }) }),
    }));
    await submitWithBank(page);
    await page.getByRole("button", { name: "Get transfer details" }).click();
    await expect(page.locator('[data-offline-payment="pending"]')).toBeVisible();
    await page.getByRole("button", { name: "Refresh status" }).click();
    await expect(page.locator('[data-offline-payment="rejected"]')).toContainText("Transfer rejected");
    await expect(page.locator("[data-rejection-reason]")).toContainText("Receipt unreadable");
    await page.locator("[data-replace-transfer]").click();
    await page.getByRole("button", { name: "Get transfer details" }).click();
    await expect(page.locator('[data-transfer-detail="reference"]')).toBeVisible();
    const [first, second] = api.of("POST /b2b/wallet-topups/instructions");
    expect(second.postDataJSON().request_key).not.toBe(first.postDataJSON().request_key);
    expect(second.postDataJSON().booking_id).toBe(BOOKING);
  });

  test("an approved transfer for a closed booking shows the real outcome and keeps the funds", async ({ page }) => {
    await signedIn(page, bankHandlers({
      "POST /b2b/wallet-topups/instructions": () => ({ json: transfer({ status: "approved", has_receipt: true, confirmation_state: "booking_closed" }) }),
      [`GET /b2b/wallet-topups/${TRANSFER}`]: () => ({ json: transfer({ status: "approved", has_receipt: true, confirmation_state: "booking_closed" }) }),
      [`GET /b2b/bookings/${BOOKING}/status`]: () => ({ json: { booking_id: BOOKING, booking_no: "HTL-OFF-1", source: "offline", status: "cancelled", fulfillment_status: "cancelled", payment_status: "released", total_minor: 39600, currency: "USD" } }),
    }));
    await submitWithBank(page);
    await page.getByRole("button", { name: "Get transfer details" }).click();
    await expect(page.locator('[data-offline-payment="closed"]')).toContainText("credit stays available in your company wallet");
    await expect(page.locator('[data-offline-payment="closed"]')).not.toContainText("Awaiting Royal confirmation");
  });

  test("a transfer under manual review is shown as such, and the booking page resumes a transfer awaiting payment", async ({ page }) => {
    const awaiting = state({ payment_status: "awaiting_transfer", fulfillment_status: "pending" });
    await signedIn(page, {
      "GET /b2b/wallet-topups/bank-accounts": () => ({ json: [accountRow] }),
      [`GET /b2b/bookings/${BOOKING}`]: () => ({ json: record() }),
      [`GET /b2b/offline-bookings/${BOOKING}`]: () => ({ json: { data: awaiting } }),
    });
    await page.goto(`${APP}/bookings/${BOOKING}`);
    await expect(page.locator("[data-offline-headline]")).toHaveText("Awaiting bank transfer");
    await expect(page.locator('[data-state="payment"]')).toContainText("Awaiting bank transfer");
    await expect(page.locator("[data-offline-transfer-section]")).toBeVisible();
    await expect(page.getByRole("button", { name: "Get transfer details" })).toBeEnabled();
    for (const width of [320, 768]) {
      await page.setViewportSize({ width, height: 800 });
      expect(await noOverflow(page), `${width}px`).toBeLessThanOrEqual(0);
    }
  });
});

test.describe("Offline Deals: booking details and errors", () => {
  test("lists guests with their room, age and nationality, and the special request with its disclaimer", async ({ page }) => {
    const detailed = state({
      guests: [
        { first_name: "Mona", last_name: "Adel", guest_type: "adult", is_lead: true, room_index: 0, age: null, nationality_code: "EG" },
        { first_name: "Sara", last_name: "Adel", guest_type: "child", is_lead: false, room_index: 1, age: 8, nationality_code: "EG" },
      ],
      special_requests: { text: "Late arrival", delivery_status: "operations_follow_up", hotel_confirmed: false, disclaimer: "Special requests are subject to availability and hotel confirmation." },
    });
    await signedIn(page, {
      [`GET /b2b/bookings/${BOOKING}`]: () => ({ json: record({ guests: [] }) }),
      [`GET /b2b/offline-bookings/${BOOKING}`]: () => ({ json: { data: detailed } }),
    });
    await page.goto(`${APP}/bookings/${BOOKING}`);
    const guests = page.locator("[data-offline-guests] li");
    await expect(guests).toHaveCount(2);
    await expect(guests.nth(0)).toContainText("Mona Adel");
    await expect(guests.nth(0)).toContainText("Room 1");
    await expect(guests.nth(0)).toContainText("Lead guest");
    await expect(guests.nth(1)).toContainText("Room 2");
    await expect(guests.nth(1)).toContainText("Age 8");
    await expect(guests.nth(1)).toContainText("EG");
    await expect(page.locator("[data-offline-requests]")).toContainText("Late arrival");
    await expect(page.locator("[data-special-requests-disclaimer]")).toContainText("subject to availability and hotel confirmation");
    await expect(page.getByText("No guests recorded.")).toHaveCount(0);
  });

  test("a read of the status endpoint without a data wrapper is understood", async ({ page }) => {
    const api = await signedIn(page, {
      ...offersHandlers,
      "POST /b2b/offline-bookings": () => ({ status: 201, json: { data: state() } }),
    });
    await toGuestStep(page);
    await fillGuests(page);
    await page.getByRole("button", { name: "Submit booking request" }).click();
    await expect(page.getByRole("heading", { name: "Awaiting Royal confirmation" })).toBeVisible();
    expect(api.of("POST /b2b/offline-bookings")[0].postDataJSON()).not.toHaveProperty("payment_mode");
  });

  test("an empty {data:[]} reply says there are no offers; a failure or unreadable cards never do", async ({ page }) => {
    let mode: "empty" | "error" | "unreadable" = "empty";
    await signedIn(page, {
      [`GET /b2b/offline-properties/${PROPERTY}/offers`]: () => (mode === "empty" ? { json: { data: [] } } : mode === "error" ? { status: 503, json: { message: "OFFLINE_PRICING_UNAVAILABLE" } } : { json: { data: [{ source: "offline", property_id: PROPERTY }] } }),
    });
    await page.goto(OFFERS_URL);
    await expect(page.locator('[data-offers-state="empty"]')).toContainText("No offers for this stay");
    mode = "error";
    await page.reload();
    await expect(page.locator('[data-offers-state="pricing_unavailable"]')).toBeVisible();
    await expect(page.getByText("No offers for this stay")).toHaveCount(0);
    mode = "unreadable";
    await page.reload();
    await expect(page.locator('[data-offers-state="invalid"]')).toBeVisible();
    await expect(page.getByText("No offers for this stay")).toHaveCount(0);
  });

  test("a gone (410) or expired answer is explained and keeps what was entered", async ({ page }) => {
    await signedIn(page, { ...offersHandlers, "POST /b2b/offline-bookings": () => ({ status: 410, json: { message: "Gone." } }) });
    await toGuestStep(page);
    await fillGuests(page);
    await page.getByRole("button", { name: "Submit booking request" }).click();
    await expect(page.locator('[data-offline-failure="gone"]')).toContainText("no longer available");
    await expect(page.locator('[data-guest="r0-a0"]').getByLabel("First name")).toHaveValue("Mona");
  });
});
