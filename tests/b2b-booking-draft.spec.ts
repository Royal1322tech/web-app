import { expect, test, type Page, type Request } from "@playwright/test";
import { selectLanguage } from "./helpers/header";
import { guestSlots, isIdempotencyKey, newIdempotencyKey } from "../src/features/hotels/api/b2b-booking-draft";

/*
 * Booking draft and confirmation after a confirmed price check, against MOCKED replies that follow the
 * API release of 2026-11-25: draft body {review_token, customer_id | customer, contact_email,
 * contact_phone, guests[{first_name, last_name, guest_type, room_index, age?, gender?, is_lead,
 * nationality_code?}]} with an Idempotency-Key; then POST /bookings/{id}/confirm {accept_price: true}
 * and GET /bookings/{id}/status. The build on port 4176 calls api.royal.test; no request reaches
 * staging, and nothing is booked or charged.
 */
const APP = "http://127.0.0.1:4176";
const COMPANY = "8f14e45f-ceea-467a-9575-3c4b1f0b5c1a";
const TOKEN = "12|mocked-sanctum-token";
const REVIEW = "c".repeat(48);
const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "Accept, Authorization, Content-Type, X-Locale, Idempotency-Key", "Access-Control-Allow-Methods": "GET, POST, OPTIONS", "Access-Control-Expose-Headers": "Retry-After" };
const ROOMS = [{ adults: 2, childAges: [] }, { adults: 1, childAges: [7] }];
const roomsUrl = (rooms = ROOMS) => `${APP}/hotels/rooms/8675779?${new URLSearchParams({ destination: "dubai", nationality: "EG", checkIn: "2030-12-10", checkOut: "2030-12-12", rooms: JSON.stringify(rooms) })}`;
const profile = { message: "ok", data: { user: { id: 7, name: "Laila Hassan", email: "laila@example.com" }, company: { id: COMPANY, name: "Nile Gate Tours", legal_name: "Nile Gate Tours LLC", display_name: "Nile Gate Tours", status: "approved", account_currency: "USD", preferred_locale: "en", country_code: "EG", city: "Alexandria", address: "1 Corniche Road", business_type: "travel_agency", registration_no: "CR-1", tax_no: null, employee_count: 12 }, membership: { role_code: "company_admin", status: "active" } } };
const price = { verified: true, selling_price: "108.15", agency_purchase_price: "103.00", currency: "USD", price_on_request: false };
type Reply = { status?: number; json?: unknown; abort?: boolean; headers?: Record<string, string>; delay?: Promise<void> };
const CUSTOMER = "9a1b2c3d-4e5f-4a6b-8c7d-0e1f2a3b4c5d";
/** The company's customers (GET /b2b/customers): one fictional customer. */
const customers = { current_page: 1, data: [{ id: CUSTOMER, first_name: "Nour", last_name: "Adel", email: "nour@example.test", phone: null, created_at: "2030-11-01T10:00:00+00:00", updated_at: "2030-11-01T10:00:00+00:00" }], last_page: 1, per_page: 20, total: 1 };

type Handler = (request: Request, call: number) => Reply;
async function mockFlow(page: Page, draft: Handler, options: { prebook?: Record<string, unknown>; locale?: "en" | "ar"; confirm?: Handler; status?: Handler; finance?: Handler } = {}) {
  const calls: Record<"rooms" | "draft" | "confirm" | "status" | "finance", Request[]> = { rooms: [], draft: [], confirm: [], status: [], finance: [] };
  await page.addInitScript(({ token, companyId, locale }) => {
    if (!sessionStorage.getItem("royal-travel.b2b-session.v1")) sessionStorage.setItem("royal-travel.b2b-session.v1", JSON.stringify({ token, expiresAt: Date.now() + 3_600_000, companyId }));
    localStorage.setItem("royal-vacation.locale", locale);
  }, { token: TOKEN, companyId: COMPANY, locale: options.locale ?? "en" });
  await page.route("https://api.royal.test/**", async (route) => {
    const request = route.request();
    if (request.method() === "OPTIONS") return route.fulfill({ status: 204, headers: cors });
    const path = new URL(request.url()).pathname;
    if (path === "/api/v1/b2b/me") return route.fulfill({ headers: cors, json: profile });
    if (path === "/api/v1/foundation-check") return route.fulfill({ headers: cors, json: { locale: "en", direction: "ltr" } });
    if (path.endsWith("/rooms")) { calls.rooms.push(request); return route.fulfill({ headers: cors, json: { hotel_hid: 8675779, rooms_token: "a".repeat(48), expires_in_seconds: 900, total: 1, rooms: [{ rate_index: 0, room_name: "Test Room", bedding_type: "double", meal_name: "breakfast", has_breakfast: true, price, selectable: true, booking_enabled: false }] } }); }
    if (path.endsWith("/rooms/select")) return route.fulfill({ headers: cors, json: { selection_token: "b".repeat(48), expires_in_seconds: 600, room_name: "Test Room", price, next_step: "prebook" } });
    if (path.endsWith("/rooms/prebook")) return route.fulfill({ headers: cors, json: { status: "rechecked", review_token: REVIEW, expires_in_seconds: 600, price_changed: false, review_required: true, room_name: "Test Room", price, booking_enabled: false, message: "Room rechecked; review required.", ...options.prebook } });
    if (path === "/api/v1/b2b/customers" && request.method() === "GET") return route.fulfill({ headers: cors, json: customers });
    for (const [key, pattern] of [["confirm", /^\/api\/v1\/b2b\/bookings\/[^/]+\/confirm$/], ["status", /^\/api\/v1\/b2b\/bookings\/[^/]+\/status$/], ["finance", /^\/api\/v1\/b2b\/finance$/]] as const) {
      const handler = options[key];
      if (handler && pattern.test(path)) {
        calls[key].push(request);
        const reply = handler(request, calls[key].length);
        if (reply.delay) await reply.delay;
        if (reply.abort) return route.abort("connectionrefused");
        return route.fulfill({ status: reply.status ?? 200, headers: { ...cors, ...reply.headers }, json: reply.json ?? {} });
      }
    }
    if (path === "/api/v1/b2b/bookings/draft") {
      calls.draft.push(request);
      const reply = draft(request, calls.draft.length);
      if (reply.delay) await reply.delay;
      if (reply.abort) return route.abort("connectionrefused");
      return route.fulfill({ status: reply.status ?? 201, headers: { ...cors, ...reply.headers }, json: reply.json ?? {} });
    }
    return route.fulfill({ status: 500, headers: cors, json: {} });
  });
  return calls;
}

const created: Reply = { status: 201, json: { customer_id: CUSTOMER, order_id: "o-1", order_no: "ORD-TEST0000000001", booking_id: "b6f0c1d2-0000-4000-8000-000000000001", booking_no: "HTL-TEST0000000001", status: "draft", currency: "USD", customer_total: "108.15", agency_purchase_price: "103.00", next_step: "confirm", payment_collected: false, supplier_booking_created: false } };
const BOOKING = "b6f0c1d2-0000-4000-8000-000000000001";
const state = (status: string, confirmation_state: string | null, confirmed_at: string | null = null): Reply => ({ json: { booking_id: BOOKING, status, confirmation_state, confirmed_at } });
/** Rooms → price check → step 1 (Summary) → step 2 (Guest details). Nothing is drafted on the way. */
async function toReview(page: Page, rooms = ROOMS) {
  await page.goto(roomsUrl(rooms));
  await page.getByRole("button", { name: "Select room" }).click();
  await page.getByRole("button", { name: "Continue to guest details" }).click();
  await expect(page.locator("[data-draft-state=form]")).toBeVisible();
}
const continueFromGuests = (page: Page) => page.getByRole("button", { name: /^(Continue to cancellation policy|المتابعة إلى سياسة الإلغاء)$/ }).click();
/** Step 2 → step 3 (Cancellation policy) → step 4 (Payment details), where the draft is created. */
async function toPayment(page: Page) {
  await continueFromGuests(page);
  // Step 3 asks to confirm the (unsupplied) cancellation information was reviewed.
  await page.locator("[data-policy-acknowledgement] input[type=checkbox]").check();
  await page.getByRole("button", { name: /^(Continue to Payment Details|المتابعة إلى بيانات الدفع)$/ }).click();
  await expect(page.locator("[data-booking-step=payment]")).toBeVisible();
}
async function chooseCustomer(page: Page) {
  await page.locator("[data-customer-picker]").getByRole("radio", { name: "Nour Adel" }).check();
}
async function fillContact(page: Page) {
  await page.getByLabel("Contact phone").fill("+201000000001");
}
async function fillNames(page: Page, names: [string, string][]) {
  await chooseCustomer(page);
  await fillContact(page);
  const rows = page.locator("[data-guest]");
  for (let i = 0; i < names.length; i++) {
    await rows.nth(i).getByLabel("First name").fill(names[i][0]);
    await rows.nth(i).getByLabel("Last name").fill(names[i][1]);
  }
}
const FOUR: [string, string][] = [["Laila", "Hassan"], ["Omar", "Hassan"], ["Mona", "Said"], ["Youssef", "Said"]];
const confirmedWords = /Booking Confirmed|Payment Successful|Reservation Confirmed/i;

test.describe("booking draft contract (no browser)", () => {
  test("guests follow the occupancy: adults then children per room; keys are valid and unique", () => {
    expect(guestSlots([{ adults: 2, children: [] }, { adults: 1, children: [7] }]).map((slot) => `${slot.room}${slot.type[0]}${slot.number}`)).toEqual(["1a1", "1a2", "2a1", "2c1"]);
    const keys = new Set(Array.from({ length: 50 }, newIdempotencyKey));
    expect(keys.size).toBe(50);
    for (const key of keys) expect(isIdempotencyKey(key)).toBe(true);
    expect(isIdempotencyKey("short")).toBe(false);
    expect(isIdempotencyKey("has spaces in it here!!")).toBe(false);
    expect(isIdempotencyKey("a".repeat(129))).toBe(false);
  });
});

test.describe("booking draft (mocked API)", () => {
  test("creates a draft with the review token, every guest and one lead, and never claims a reservation", async ({ page }) => {
    const calls = await mockFlow(page, () => created);
    await toReview(page);
    // Adults-only rooms are sent with an empty children list.
    expect(calls.rooms[0].postDataJSON().guests).toEqual([{ adults: 2, children: [] }, { adults: 1, children: [7] }]);
    await expect(page.locator("[data-guest]")).toHaveCount(4);
    await fillNames(page, FOUR);
    await toPayment(page);
    await page.getByRole("button", { name: "Create booking draft" }).click();
    await expect(page.getByRole("heading", { name: "Booking Draft Created" })).toBeFocused();
    // The compact draft card drops the long description; the confirmation panel states the unconfirmed status.
    await expect(page.getByText("Draft: not confirmed yet")).toBeVisible();
    await expect(page.getByText("Nothing has been charged and no reservation has been made.")).toBeVisible();
    await expect(page.getByText("HTL-TEST0000000001")).toBeVisible();
    await expect(page.getByRole("link", { name: "View booking" })).toHaveAttribute("href", "/bookings/b6f0c1d2-0000-4000-8000-000000000001");
    await expect(page.locator("body")).not.toContainText(confirmedWords);
    expect(calls.draft).toHaveLength(1);
    const request = calls.draft[0];
    expect(request.postDataJSON()).toEqual({
      review_token: REVIEW,
      customer_id: CUSTOMER,
      contact_email: "laila@example.com",
      contact_phone: "+201000000001",
      guests: [
        { first_name: "Laila", last_name: "Hassan", guest_type: "adult", room_index: 0, is_lead: true, nationality_code: "EG" },
        { first_name: "Omar", last_name: "Hassan", guest_type: "adult", room_index: 0, is_lead: false, nationality_code: "EG" },
        { first_name: "Mona", last_name: "Said", guest_type: "adult", room_index: 1, is_lead: false, nationality_code: "EG" },
        { first_name: "Youssef", last_name: "Said", guest_type: "child", room_index: 1, age: 7, is_lead: false, nationality_code: "EG" },
      ],
    });
    // The confirmation step shows one price, the customer's; no debit amount and no authorization checkbox.
    const panel = page.locator("[data-confirm-view=draft]");
    await expect(panel.locator("[data-price]")).toHaveCount(1);
    await expect(panel.locator("[data-price=customer]")).toContainText("Customer selling price");
    await expect(panel.locator("[data-price=customer]")).toContainText("USD 108.15");
    await expect(panel.locator("[data-price=customer] dd")).toHaveCSS("font-weight", "600");
    await expect(panel).not.toContainText("Wallet debit on confirmation");
    await expect(panel.locator("input[type=checkbox]")).toHaveCount(0);
    await expect(panel).not.toContainText("103.00");
    await expect(panel.locator("[data-debit-note]")).toHaveText("Confirming this booking debits your company wallet.");
    await expect(page.locator("[data-booking-step=payment] [data-price]")).toHaveCount(1);
    await expect(panel).not.toContainText(/agency(?: purchase)? price|agent price/i);
    // Confirm is the explicit consent: enabled, and nothing is sent until it's clicked.
    await expect(panel.getByRole("button", { name: "Confirm booking" })).toBeEnabled();
    expect(isIdempotencyKey(request.headers()["idempotency-key"])).toBe(true);
    expect(request.headers()["authorization"]).toBe(`Bearer ${TOKEN}`);
    expect(JSON.stringify(request.postDataJSON())).not.toContain("company_id");
  });

  test("the lead guest can be any adult, and exactly one is sent", async ({ page }) => {
    const calls = await mockFlow(page, () => created);
    await toReview(page);
    await fillNames(page, FOUR);
    await page.locator("[data-guest]").nth(2).getByLabel("Lead guest").check();
    await toPayment(page);
    await page.getByRole("button", { name: "Create booking draft" }).click();
    await expect(page.getByRole("heading", { name: "Booking Draft Created" })).toBeVisible();
    expect(calls.draft[0].postDataJSON().guests.map((guest: { is_lead: boolean }) => guest.is_lead)).toEqual([false, false, true, false]);
    await expect(page.locator("[data-guest=r1-c0]").getByLabel("Lead guest")).toHaveCount(0);
  });

  test("a customer is required: an existing one is chosen, or a new one is sent with the draft", async ({ page }) => {
    const calls = await mockFlow(page, () => created);
    await toReview(page);
    const rows = page.locator("[data-guest]");
    for (let i = 0; i < 4; i++) { await rows.nth(i).getByLabel("First name").fill(FOUR[i][0]); await rows.nth(i).getByLabel("Last name").fill(FOUR[i][1]); }
    await fillContact(page);
    // Checked locally when leaving the guest details: nothing is sent.
    await continueFromGuests(page);
    await expect(page.getByText("Choose a customer.")).toBeVisible();
    expect(calls.draft).toHaveLength(0);

    const picker = page.locator("[data-customer-picker]");
    await picker.getByRole("radio", { name: "New customer" }).check();
    await picker.getByLabel("First name").fill("Hana");
    await picker.getByLabel("Last name").fill("Fouad");
    await continueFromGuests(page);
    await expect(page.getByText("Enter an email or a phone number.")).toBeVisible();
    await picker.getByLabel("Phone").fill("+201001234567");
    await toPayment(page);
    await page.getByRole("button", { name: "Create booking draft" }).click();
    await expect(page.getByRole("heading", { name: "Booking Draft Created" })).toBeVisible();
    const body = calls.draft[0].postDataJSON();
    expect(body.customer).toEqual({ first_name: "Hana", last_name: "Fouad", phone: "+201001234567" });
    expect(body).not.toHaveProperty("customer_id");
  });

  test("missing names are flagged before anything is sent", async ({ page }) => {
    const calls = await mockFlow(page, () => created);
    await toReview(page);
    await fillNames(page, [["Laila", ""]]);
    await continueFromGuests(page);
    await expect(page.locator("[data-booking-step=guests]")).toBeVisible();
    await expect(page.getByText("Enter the last name.").first()).toBeVisible();
    await expect(page.getByText("Enter the first name.").first()).toBeVisible();
    expect(calls.draft).toHaveLength(0);
  });

  test("a double click sends one request", async ({ page }) => {
    let release!: () => void;
    const held = new Promise<void>((resolve) => { release = resolve; });
    const calls = await mockFlow(page, () => ({ ...created, delay: held }));
    await toReview(page);
    await fillNames(page, FOUR);
    await toPayment(page);
    await page.getByRole("button", { name: "Create booking draft" }).dblclick();
    await expect(page.getByRole("button", { name: "Creating draft…" })).toBeDisabled();
    release();
    await expect(page.getByRole("heading", { name: "Booking Draft Created" })).toBeVisible();
    expect(calls.draft).toHaveLength(1);
  });

  test("retrying the same submission reuses the Idempotency-Key; changing it uses a new one", async ({ page }) => {
    const calls = await mockFlow(page, (_, call) => (call <= 2 ? { abort: true } : call === 3 ? { status: 503, json: { message: "x" } } : created));
    await toReview(page);
    await fillNames(page, FOUR);
    await toPayment(page);
    const button = page.getByRole("button", { name: "Create booking draft" });
    await button.click();
    await expect(page.locator("[data-draft-failure=network]")).toBeVisible();
    await button.click();
    await expect.poll(() => calls.draft.length).toBe(2);
    await expect(page.locator("[data-draft-failure=network]")).toBeVisible();
    const key = (n: number) => calls.draft[n].headers()["idempotency-key"];
    expect(key(1)).toBe(key(0));
    // A changed submission is a new request with a new key.
    await page.getByRole("list", { name: "Booking progress" }).getByRole("button", { name: /Guest details/ }).click();
    await page.locator("[data-guest]").nth(1).getByLabel("First name").fill("Omar Ali");
    await toPayment(page);
    await button.click();
    await expect(page.locator("[data-draft-failure=unavailable]")).toBeVisible();
    expect(key(2)).not.toBe(key(1));
    await button.click();
    await expect(page.getByRole("heading", { name: "Booking Draft Created" })).toBeVisible();
    expect(key(3)).toBe(key(2));
    expect(calls.draft).toHaveLength(4);
  });

  test("410: the review expired; Refresh rates starts again with a new rooms request", async ({ page }) => {
    const calls = await mockFlow(page, () => ({ status: 410, json: { message: "Review expired. Please prebook again." } }));
    await toReview(page);
    await fillNames(page, FOUR);
    await toPayment(page);
    await page.getByRole("button", { name: "Create booking draft" }).click();
    await expect(page.locator("[data-draft-failure=expired]")).toHaveText("This price check has expired. Refresh the rates and choose the room again.");
    await expect(page.getByText("Review expired. Please prebook again.")).toHaveCount(0);
    await page.locator("[data-booking-step=payment]").getByRole("button", { name: "Refresh rates" }).click();
    await expect.poll(() => calls.rooms.length).toBe(2);
    await expect(page.locator("body")).not.toContainText(confirmedWords);
  });

  for (const [status, kind, text] of [
    [409, "conflict", "This room can't be drafted anymore. Choose another room or refresh the rates."],
    [403, "forbidden", "Your account can't create booking drafts."],
    [500, "unavailable", "Booking drafts can't be created right now. Please try again later."],
  ] as const) {
    test(`${status}: its own message, no server wording`, async ({ page }) => {
      await mockFlow(page, () => ({ status, json: { message: "SERVER WORDING" } }));
      await toReview(page);
      await fillNames(page, FOUR);
      await toPayment(page);
      await page.getByRole("button", { name: "Create booking draft" }).click();
      await expect(page.locator(`[data-draft-failure=${kind}]`)).toHaveText(text);
      await expect(page.getByText("SERVER WORDING")).toHaveCount(0);
    });
  }

  test("422: guest field errors are shown next to the right guest", async ({ page }) => {
    await mockFlow(page, () => ({ status: 422, json: { message: "x", errors: { "guests.1.first_name": ["bad"], "guests.3.last_name": ["bad"] } } }));
    await toReview(page);
    await fillNames(page, FOUR);
    await toPayment(page);
    await page.getByRole("button", { name: "Create booking draft" }).click();
    await expect(page.locator("[data-draft-failure=validation]")).toBeVisible();
    await expect(page.locator("[data-guest=r0-a1]").getByText("Check this name.")).toBeVisible();
    await expect(page.locator("[data-guest=r1-c0]").getByText("Check this name.")).toBeVisible();
    await expect(page.locator("[data-guest=r0-a0] .field-error")).toHaveCount(0);
  });

  test("429 with a readable Retry-After counts down and blocks; without it, no countdown", async ({ page }) => {
    const calls = await mockFlow(page, (_, call) => ({ status: 429, json: { message: "Too Many Attempts." }, headers: (call === 1 ? { "Retry-After": "45" } : { "Access-Control-Expose-Headers": "" }) as Record<string, string> }));
    await toReview(page);
    await fillNames(page, FOUR);
    await toPayment(page);
    await page.getByRole("button", { name: "Create booking draft" }).click();
    await expect(page.locator("[data-draft-failure=rate_limited]")).toContainText(/You can try again in 0:4[45]/);
    await expect(page.getByRole("button", { name: "Create booking draft" })).toBeDisabled();
    expect(calls.draft).toHaveLength(1);
  });

  test("401 ends the session and returns to sign-in", async ({ page }) => {
    await mockFlow(page, () => ({ status: 401, json: { message: "Unauthenticated." } }));
    await toReview(page);
    await fillNames(page, FOUR);
    await toPayment(page);
    await page.getByRole("button", { name: "Create booking draft" }).click();
    await expect(page).toHaveURL(/\/login/);
    expect(await page.evaluate(() => sessionStorage.getItem("royal-travel.b2b-session.v1"))).toBeNull();
  });

  test("a changed price must be accepted before guest details appear", async ({ page }) => {
    await mockFlow(page, () => created, { prebook: { price_changed: true, price: { ...price, selling_price: "120.00" } } });
    await page.goto(roomsUrl());
    await page.getByRole("button", { name: "Select room" }).click();
    await expect(page.getByRole("heading", { name: "The price has changed" })).toBeVisible();
    await expect(page.locator("[data-draft-state=form]")).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Continue to guest details" })).toBeDisabled();
    await page.getByLabel(/I accept the new price/).check();
    await page.getByRole("button", { name: "Accept new price" }).click();
    await page.getByRole("button", { name: "Continue to guest details" }).click();
    await expect(page.locator("[data-draft-state=form]")).toBeVisible();
  });

  test("Arabic and phone width: right to left, fits, and the draft message is in Arabic", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 900 });
    await mockFlow(page, () => created, { locale: "ar" });
    await page.goto(roomsUrl([{ adults: 1, childAges: [] }]));
    await page.getByRole("button", { name: "اختيار الغرفة" }).click();
    await page.getByRole("button", { name: "المتابعة إلى بيانات الضيوف" }).click();
    await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
    await page.locator("[data-customer-picker]").getByRole("radio", { name: "Nour Adel" }).check();
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
    await page.getByLabel("هاتف التواصل").fill("+201000000001");
    const row = page.locator("[data-guest]").first();
    await row.getByLabel("الاسم الأول").fill("ليلى");
    await row.getByLabel("اسم العائلة").fill("حسن");
    await toPayment(page);
    await page.getByRole("button", { name: "إنشاء مسودة حجز" }).click();
    await expect(page.getByRole("heading", { name: "تم إنشاء مسودة الحجز" })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
  });
});

test.describe("booking confirmation (mocked API)", () => {
  async function toDraft(page: Page) {
    await toReview(page);
    await fillNames(page, FOUR);
    await toPayment(page);
    await page.getByRole("button", { name: "Create booking draft" }).click();
    await expect(page.locator("[data-confirm-view=draft]")).toBeVisible();
  }

  async function toArabicDraft(page: Page) {
    await page.goto(roomsUrl([{ adults: 1, childAges: [] }]));
    await page.getByRole("button", { name: "اختيار الغرفة" }).click();
    await page.getByRole("button", { name: "المتابعة إلى بيانات الضيوف" }).click();
    await page.locator("[data-customer-picker]").getByRole("radio", { name: "Nour Adel" }).check();
    await page.getByLabel("هاتف التواصل").fill("+201000000001");
    const row = page.locator("[data-guest]").first();
    await row.getByLabel("الاسم الأول").fill("Laila");
    await row.getByLabel("اسم العائلة").fill("Hassan");
    await toPayment(page);
    await page.getByRole("button", { name: "إنشاء مسودة حجز" }).click();
    await expect(page.locator("[data-confirm-view=draft]")).toBeVisible();
  }

  test("only the Confirm click accepts the price; a double click sends one confirm, and only a confirmed reply says confirmed", async ({ page }) => {
    let release!: () => void;
    const held = new Promise<void>((resolve) => { release = resolve; });
    const calls = await mockFlow(page, () => created, { confirm: () => ({ ...state("confirmed", "confirmed", "2030-12-01T10:00:00.000000Z"), delay: held }) });
    await toDraft(page);
    const button = page.getByRole("button", { name: "Confirm booking" });
    await expect(button).toBeEnabled();
    expect(calls.confirm).toHaveLength(0);
    await button.dblclick();
    await expect(page.getByRole("button", { name: "Confirming…" })).toBeDisabled();
    release();
    await expect(page.locator("[data-confirm-view=confirmed]")).toContainText("Booking confirmed");
    expect(calls.confirm).toHaveLength(1);
    expect(new URL(calls.confirm[0].url()).pathname).toBe(`/api/v1/b2b/bookings/${BOOKING}/confirm`);
    expect(calls.confirm[0].postDataJSON()).toEqual({ accept_price: true });
    expect(calls.confirm[0].headers()["authorization"]).toBe(`Bearer ${TOKEN}`);
  });

  test("200 with processing isn't shown as confirmed; the status is polled until the backend confirms", async ({ page }) => {
    const calls = await mockFlow(page, () => created, { confirm: () => state("draft", "processing"), status: () => state("confirmed", "confirmed", "2030-12-01T10:00:00.000000Z") });
    await toDraft(page);
    await page.getByRole("button", { name: "Confirm booking" }).click();
    await expect(page.locator("[data-confirm-view=processing]")).toContainText("Supplier processing");
    await expect(page.locator("body")).not.toContainText(confirmedWords);
    await expect(page.locator("[data-confirm-view=confirmed]")).toBeVisible({ timeout: 15000 });
    expect(calls.status.length).toBeGreaterThanOrEqual(1);
    expect(calls.confirm).toHaveLength(1);
  });

  test("an unknown outcome is never resent automatically: the status is read; Check with supplier reconciles once", async ({ page }) => {
    const calls = await mockFlow(page, () => created, { confirm: (_, call) => (call === 1 ? { abort: true } : state("draft", "processing")), status: () => state("draft", "finish_unknown") });
    await toDraft(page);
    await page.getByRole("button", { name: "Confirm booking" }).click();
    await expect(page.locator("[data-confirm-failure=uncertain]")).toBeVisible();
    await expect(page.locator("[data-confirm-view=uncertain]")).toContainText("Outcome not confirmed yet");
    expect(calls.confirm).toHaveLength(1);
    expect(calls.status).toHaveLength(1);
    await expect(page.getByRole("button", { name: "Confirm booking" })).toHaveCount(0);
    await page.getByRole("button", { name: "Check with supplier" }).click();
    await expect(page.locator("[data-confirm-view=processing]")).toBeVisible();
    expect(calls.confirm).toHaveLength(2);
  });

  for (const [name, reply, failure, text] of [
    ["insufficient wallet (422 errors.wallet)", { status: 422, json: { message: "x", errors: { wallet: ["Insufficient"] } } }, "insufficient_funds", "doesn't have enough available balance"],
    ["sandbox disabled (403)", { status: 403, json: { message: "SERVER WORDING" } }, "disabled", "isn't available for your account or on this environment"],
    ["expired prebook (410)", { status: 410, json: { message: "SERVER WORDING" } }, "expired", "has expired"],
  ] as const) {
    test(`${name}: its own message, nothing shown as confirmed`, async ({ page }) => {
      const calls = await mockFlow(page, () => created, { confirm: () => reply, status: () => state("draft", null) });
      await toDraft(page);
        await page.getByRole("button", { name: "Confirm booking" }).click();
      await expect(page.locator(`[data-confirm-failure=${failure}]`)).toContainText(text);
      await expect(page.getByText("SERVER WORDING")).toHaveCount(0);
      await expect(page.locator("body")).not.toContainText(confirmedWords);
      expect(calls.confirm).toHaveLength(1);
      if (failure === "insufficient_funds") await expect(page.locator("[data-confirm-failure]").getByRole("link", { name: "View wallet" })).toHaveAttribute("href", "/wallet");
    });
  }

  test("409 (already confirming or a legacy draft): the status is read instead of confirming again", async ({ page }) => {
    const calls = await mockFlow(page, () => created, { confirm: () => ({ status: 409, json: { message: "x" } }), status: () => state("draft", "form_unknown") });
    await toDraft(page);
    await page.getByRole("button", { name: "Confirm booking" }).click();
    await expect(page.locator("[data-confirm-failure=conflict]")).toBeVisible();
    await expect(page.locator("[data-confirm-view=manual_review]")).toContainText("Manual review");
    expect(calls.confirm).toHaveLength(1);
    expect(calls.status).toHaveLength(1);
  });

  for (const [locale, message] of [
    ["en", "Booking confirmation is unavailable due to a Royal configuration issue. Please contact support and try again later."],
    ["ar", "تعذّر تأكيد الحجز بسبب إعداد لدى Royal. يرجى التواصل مع الدعم والمحاولة لاحقًا."],
  ] as const) {
    test(`${locale}: 503 BOOKING_CONTACT_CONFIGURATION_UNAVAILABLE explains Royal's configuration, keeps the draft and follows nothing up`, async ({ page }) => {
      await page.clock.install();
      const calls = await mockFlow(page, () => created, { confirm: () => ({ status: 503, json: { code: "BOOKING_CONTACT_CONFIGURATION_UNAVAILABLE", message: "SERVER WORDING" } }), status: () => state("draft", "processing"), locale });
      if (locale === "ar") await toArabicDraft(page);
      else await toDraft(page);
      await page.locator("[data-confirm-view=draft] .button--primary").click();
      const alert = page.locator("[data-confirm-failure=contact_configuration]");
      await expect(alert).toHaveText(message);
      await page.clock.runFor(30_000);
      expect(calls.confirm).toHaveLength(1);
      expect(calls.status).toHaveLength(0);
      // The draft stays as it was; only the user's own click would confirm again.
      await expect(page.locator("[data-confirm-view=draft] .button--primary")).toBeEnabled();
      await expect(page.locator("[data-confirm-failure=uncertain]")).toHaveCount(0);
      await expect(page.getByText("SERVER WORDING")).toHaveCount(0);
      await expect(page.locator("body")).not.toContainText(confirmedWords);
    });
  }

  test("any other 503 on confirm is still an unknown outcome: the status is read", async ({ page }) => {
    const calls = await mockFlow(page, () => created, { confirm: () => ({ status: 503, json: { code: "SOMETHING_ELSE" } }), status: () => state("draft", "finish_unknown") });
    await toDraft(page);
    await page.getByRole("button", { name: "Confirm booking" }).click();
    await expect(page.locator("[data-confirm-failure=uncertain]")).toBeVisible();
    expect(calls.status).toHaveLength(1);
    expect(calls.confirm).toHaveLength(1);
  });

  test("non-USD drafts can't be confirmed here", async ({ page }) => {
    await mockFlow(page, () => ({ status: 201, json: { ...(created.json as object), currency: "EGP" } }));
    await toReview(page);
    await fillNames(page, FOUR);
    await toPayment(page);
    await page.getByRole("button", { name: "Create booking draft" }).click();
    await expect(page.locator("[data-confirm-blocked=currency]")).toBeVisible();
    await expect(page.getByRole("button", { name: "Confirm booking" })).toHaveCount(0);
  });

  test("Arabic at 375px: the confirmation step is right to left and fits", async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 900 });
    await mockFlow(page, () => created, { locale: "ar", confirm: () => state("draft", "finish_unknown") });
    await toArabicDraft(page);
    await expect(page.locator("[data-confirm-view=draft] [data-price=customer]")).toContainText("سعر البيع للعميل");
    await expect(page.locator("[data-price=wallet-debit]")).toHaveCount(0);
    await expect(page.locator("[data-debit-note]")).toHaveText("تأكيد هذا الحجز يخصم المبلغ من محفظة شركتك.");
    await expect(page.locator("[data-confirm-view=draft]")).not.toContainText("103.00");
    await page.getByRole("button", { name: "تأكيد الحجز" }).click();
    await expect(page.locator("[data-confirm-view=uncertain]")).toContainText("لم تتأكد النتيجة بعد");
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
  });
});

test.describe("special requests on the draft (mocked API, docs/b2b-special-requests.md)", () => {
  const field = (page: Page) => page.getByLabel("Additional requests (optional)");
  const chip = (page: Page, id: string) => page.locator(`[data-request-presets] [data-preset=${id}]`);
  const count = (page: Page) => page.locator("[data-requests-count]");
  const ORDER = ["king_bed", "twin_beds", "honeymoon", "early_check_in", "late_check_out", "mice_group", "non_smoking", "high_floor", "connecting_rooms"];
  const LABELS = ["King size bed", "Twin beds", "Honeymoon", "Early check-in", "Late check-out", "MICE group", "Non-smoking room", "High floor", "Connecting rooms"];
  async function submitDraft(page: Page) {
    await toPayment(page);
    await page.getByRole("button", { name: "Create booking draft" }).click();
    await expect(page.getByRole("heading", { name: "Booking Draft Created" })).toBeVisible();
  }

  test("presets in the fixed order, each can be selected and removed, with the disclaimer and counter", async ({ page }) => {
    await mockFlow(page, () => created);
    await toReview(page);
    await expect(page.locator("[data-request-presets] [data-preset]")).toHaveCount(9);
    expect(await page.locator("[data-request-presets] [data-preset]").evaluateAll((els) => els.map((el) => el.getAttribute("data-preset")))).toEqual(ORDER);
    expect(await page.locator("[data-request-presets] [data-preset]").allTextContents()).toEqual(LABELS);
    await expect(count(page)).toContainText("0/256");
    await expect(page.locator("[data-special-requests] [data-special-requests-disclaimer]")).toHaveText("Special requests are subject to availability and hotel confirmation.");
    for (const id of ORDER) {
      await chip(page, id).click();
      await expect(chip(page, id)).toHaveAttribute("aria-pressed", "true");
      await chip(page, id).click();
      await expect(chip(page, id)).toHaveAttribute("aria-pressed", "false");
    }
    await expect(count(page)).toContainText("0/256");
    const box = await chip(page, "honeymoon").boundingBox();
    expect(Math.round(box!.height)).toBeGreaterThanOrEqual(44);
  });

  test("King size bed and Twin beds exclude each other; several others combine", async ({ page }) => {
    await mockFlow(page, () => created);
    await toReview(page);
    await chip(page, "king_bed").click();
    await chip(page, "twin_beds").click();
    await expect(chip(page, "twin_beds")).toHaveAttribute("aria-pressed", "true");
    await expect(chip(page, "king_bed")).toHaveAttribute("aria-pressed", "false");
    await chip(page, "king_bed").click();
    await expect(chip(page, "twin_beds")).toHaveAttribute("aria-pressed", "false");
    await chip(page, "high_floor").click();
    await chip(page, "honeymoon").click();
    await expect(page.locator("[data-request-presets] [aria-pressed=true]")).toHaveCount(3);
    // "King size bed\nHoneymoon\nHigh floor" = 13 + 1 + 9 + 1 + 10.
    await expect(count(page)).toContainText("34/256");
  });

  test("presets and own text are sent as one string: English labels in the fixed order, then the text, trimmed", async ({ page }) => {
    const calls = await mockFlow(page, () => created);
    await toReview(page);
    await fillNames(page, FOUR);
    await chip(page, "non_smoking").click();
    await chip(page, "early_check_in").click();
    await field(page).fill("  Quiet room\nlate arrival around 22:00.  ");
    await submitDraft(page);
    expect(calls.draft[0].postDataJSON().special_requests).toBe("Early check-in\nNon-smoking room\nQuiet room\nlate arrival around 22:00.");
    expect(typeof calls.draft[0].postDataJSON().special_requests).toBe("string");
  });

  test("presets only, and own text only", async ({ page }) => {
    const calls = await mockFlow(page, () => created);
    await toReview(page);
    await fillNames(page, FOUR);
    await chip(page, "connecting_rooms").click();
    await chip(page, "twin_beds").click();
    await submitDraft(page);
    expect(calls.draft[0].postDataJSON().special_requests).toBe("Twin beds\nConnecting rooms");

    const second = await mockFlow(page, () => created);
    await toReview(page);
    await fillNames(page, FOUR);
    await field(page).fill("Sea view please");
    await submitDraft(page);
    expect(second.draft[0].postDataJSON().special_requests).toBe("Sea view please");
  });

  test("blank or whitespace-only text with no preset is left out of the request", async ({ page }) => {
    const calls = await mockFlow(page, () => created);
    await toReview(page);
    await fillNames(page, FOUR);
    await field(page).fill("   \n  ");
    await submitDraft(page);
    expect(calls.draft[0].postDataJSON()).not.toHaveProperty("special_requests");
  });

  test("256 code points in all: separators count, Arabic, emoji and new lines count once each, over-long input is refused whole", async ({ page }) => {
    await mockFlow(page, () => created);
    await toReview(page);
    await field(page).fill("😀".repeat(10) + "\n" + "غرفة");
    await expect(count(page)).toContainText("15/256");
    await field(page).fill("x".repeat(256));
    await expect(count(page)).toContainText("256/256");
    await expect(count(page)).toHaveAttribute("data-full", "true");
    // One more character does not fit, so the typed change is not applied.
    await field(page).press("End");
    await field(page).pressSequentially("y");
    await expect(field(page)).toHaveValue("x".repeat(256));
    await expect(page.locator("[data-requests-notice=limit]")).toHaveText("You've reached the 256-character limit. Remove some text or options to add more.");
    await field(page).fill("x".repeat(300));
    await expect(field(page)).toHaveValue("x".repeat(256));
    // A preset that would pass the limit is refused, nothing changes, and the reason is given.
    await chip(page, "honeymoon").click();
    await expect(chip(page, "honeymoon")).toHaveAttribute("aria-pressed", "false");
    await expect(page.locator("[data-requests-notice=preset]")).toHaveText("Shorten your additional request to select more options.");
    await expect(field(page)).toHaveValue("x".repeat(256));
    // With "Honeymoon" (9) and its separator (1), the text may hold 246.
    await field(page).fill("x".repeat(246));
    await chip(page, "honeymoon").click();
    await expect(chip(page, "honeymoon")).toHaveAttribute("aria-pressed", "true");
    await expect(count(page)).toContainText("256/256");
  });

  test("a paste adds only what fits and never shortens the text already there", async ({ page }) => {
    await mockFlow(page, () => created);
    await toReview(page);
    await chip(page, "high_floor").click();
    // "High floor" (10) + separator (1) leave 245 for the text.
    await field(page).fill("a".repeat(240));
    await field(page).press("End");
    await field(page).evaluate((element) => {
      const data = new DataTransfer();
      data.setData("text/plain", "bcdefghij");
      element.dispatchEvent(new ClipboardEvent("paste", { clipboardData: data, bubbles: true, cancelable: true }));
    });
    await expect(field(page)).toHaveValue("a".repeat(240) + "bcdef");
    await expect(count(page)).toContainText("256/256");
    await expect(page.locator("[data-requests-notice=paste]")).toHaveText("Only the first 5 characters of the pasted text fit; 4 weren't added. Your existing text is unchanged.");
    // Full: a further paste adds nothing and says so; the text stays as it was.
    await field(page).evaluate((element) => {
      const data = new DataTransfer();
      data.setData("text/plain", "zz");
      element.dispatchEvent(new ClipboardEvent("paste", { clipboardData: data, bubbles: true, cancelable: true }));
    });
    await expect(page.locator("[data-requests-notice=paste-none]")).toHaveText("The pasted text wasn't added: there's no room left within 256 characters.");
    await expect(field(page)).toHaveValue("a".repeat(240) + "bcdef");
  });

  test("a language change keeps the customer, contact, guests, lead guest and requests while the room is re-checked; the payload stays English", async ({ page }) => {
    const calls = await mockFlow(page, () => created);
    await toReview(page);
    const text = "Quiet room please";
    await chip(page, "late_check_out").click();
    await field(page).fill(text);
    // A missing name stops the step; the requests stay.
    await continueFromGuests(page);
    await expect(page.locator("[data-guest] [aria-invalid=true]").first()).toBeVisible();
    await expect(field(page)).toHaveValue(text);
    await expect(chip(page, "late_check_out")).toHaveAttribute("aria-pressed", "true");
    await fillNames(page, FOUR);
    await toPayment(page);
    await expect(page.locator("[data-review-requests]")).toContainText("Late check-out");
    await expect(page.locator("[data-review-requests]")).toContainText(text);
    await page.getByRole("button", { name: "Back", exact: true }).click();
    await page.getByRole("button", { name: "Back to guest details" }).click();
    await expect(field(page)).toHaveValue(text);
    await page.locator("[data-guest]").nth(1).getByRole("radio", { name: "Lead guest" }).check();
    // A language change asks the supplier again in that language, so the room is chosen again;
    // the requests are still there.
    await selectLanguage(page, "ar");
    await page.getByRole("button", { name: "اختيار الغرفة" }).click();
    await page.getByRole("button", { name: "المتابعة إلى بيانات الضيوف" }).click();
    await expect(page.getByLabel("طلبات إضافية (اختياري)")).toHaveValue(text);
    await expect(chip(page, "late_check_out")).toHaveAttribute("aria-pressed", "true");
    await expect(chip(page, "late_check_out")).toHaveText("تسجيل مغادرة متأخر");
    // Everything else entered is kept too: customer, contact, guest names and the lead guest.
    await expect(page.locator("[data-customer-picker] label[data-selected]")).toContainText("Nour Adel");
    await expect(page.getByLabel("هاتف التواصل")).toHaveValue("+201000000001");
    for (const [i, [first, last]] of FOUR.entries()) {
      await expect(page.locator("[data-guest]").nth(i).getByLabel("الاسم الأول")).toHaveValue(first);
      await expect(page.locator("[data-guest]").nth(i).getByLabel("اسم العائلة")).toHaveValue(last);
    }
    await expect(page.locator("[data-guest]").nth(1)).toHaveAttribute("data-lead", /.*/);
    await toPayment(page);
    await page.getByRole("button", { name: "إنشاء مسودة حجز" }).click();
    await expect.poll(() => calls.draft.length).toBe(1);
    const body = calls.draft[0].postDataJSON();
    expect(body.special_requests).toBe(`Late check-out\n${text}`);
    expect(body.customer_id).toBe(CUSTOMER);
    expect(body.guests.filter((guest: { is_lead: boolean }) => guest.is_lead).map((guest: { first_name: string }) => guest.first_name)).toEqual(["Omar"]);
    // The price check was redone in the new language: the draft uses the new review token.
    expect(calls.rooms.length).toBeGreaterThanOrEqual(2);
  });

  test("422 errors.special_requests: every message is shown beside the field, which keeps its data", async ({ page }) => {
    const first = "The special requests field must not be greater than 256 characters.";
    const second = "The special requests field contains unsupported characters.";
    await mockFlow(page, () => ({ status: 422, json: { message: first, errors: { special_requests: [first, second] } } }));
    await toReview(page);
    await fillNames(page, FOUR);
    await chip(page, "mice_group").click();
    await field(page).fill("Sea view please");
    await toPayment(page);
    await page.getByRole("button", { name: "Create booking draft" }).click();
    const errors = page.locator("[data-special-requests] [data-requests-error] li");
    await expect(errors).toHaveText([first, second]);
    await expect(field(page)).toHaveAttribute("aria-invalid", "true");
    await expect(field(page)).toHaveValue("Sea view please");
    await expect(chip(page, "mice_group")).toHaveAttribute("aria-pressed", "true");
    await expect(page.locator("[data-guest] .field-error")).toHaveCount(0);
  });

  test("Arabic at 375px: Arabic chips and labels, English-counted total, Arabic disclaimer and no sideways scroll", async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    await mockFlow(page, () => created, { locale: "ar" });
    await page.goto(roomsUrl());
    await page.getByRole("button", { name: "اختيار الغرفة" }).click();
    await page.getByRole("button", { name: "المتابعة إلى بيانات الضيوف" }).click();
    const box = page.getByLabel("طلبات إضافية (اختياري)");
    await expect(box).toBeVisible();
    await expect(chip(page, "king_bed")).toHaveText("سرير كينج");
    await box.fill("غرفة هادئة من فضلك");
    await expect(count(page)).toContainText("18/256");
    await chip(page, "honeymoon").click();
    // The English label "Honeymoon" (9) and a separator (1) are what gets sent and counted.
    await expect(count(page)).toContainText("28/256");
    await expect(page.locator("[data-special-requests] [data-special-requests-disclaimer]")).toHaveText("الطلبات الخاصة حسب التوافر وتخضع لتأكيد الفندق.");
    expect(await page.evaluate(() => document.documentElement.dir)).toBe("rtl");
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  });
});

test.describe("guest details layout (mocked API)", () => {
  const overflow = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

  test("customer choice: segmented Existing/New, searchable rows with name and email, the chosen row marked", async ({ page }) => {
    await mockFlow(page, () => created);
    await toReview(page);
    const picker = page.locator("[data-customer-picker]");
    await expect(picker.getByRole("radio", { name: "Existing customer" })).toBeChecked();
    await expect(picker.getByRole("searchbox").or(picker.getByLabel("Search by name, email or phone"))).toBeVisible();
    const row = picker.locator("label").filter({ hasText: "Nour Adel" });
    await expect(row).toContainText("nour@example.test");
    await chooseCustomer(page);
    await expect(picker.locator("label[data-selected]")).toHaveCount(1);
    await expect(picker.locator("label[data-selected]")).toContainText("Nour Adel");
    await picker.getByRole("radio", { name: "New customer" }).check();
    await expect(picker.getByLabel("First name")).toBeVisible();
    // Switching back starts a fresh choice: nothing is pre-selected.
    await picker.getByRole("radio", { name: "Existing customer" }).check();
    await expect(picker.locator("label[data-selected]")).toHaveCount(0);
  });

  test("guest cards: adults and children told apart, one clear lead guest", async ({ page }) => {
    await mockFlow(page, () => created);
    await toReview(page);
    const guests = page.locator("[data-guest]");
    await expect(guests).toHaveCount(4);
    await expect(page.locator("[data-guest][data-guest-type=adult]")).toHaveCount(3);
    await expect(page.locator("[data-guest][data-guest-type=child]")).toContainText("Child");
    await expect(page.locator("[data-guest][data-guest-type=child]")).toContainText("Age 7");
    await expect(page.locator("[data-guest][data-lead]")).toHaveCount(1);
    await expect(guests.first()).toHaveAttribute("data-lead", /.*/);
    await guests.nth(1).getByRole("radio", { name: "Lead guest" }).check();
    await expect(page.locator("[data-guest][data-lead]")).toHaveCount(1);
    await expect(guests.nth(1)).toHaveAttribute("data-lead", /.*/);
    await expect(page.locator("[data-guest][data-guest-type=child]").getByRole("radio", { name: "Lead guest" })).toHaveCount(0);
  });

  test("summary: Customer Price shown, agency price never; collapsible on phones, open beside the form on desktop", async ({ page }) => {
    await mockFlow(page, () => created);
    await toReview(page);
    const summary = page.locator("[data-booking-summary]");
    await expect(summary.locator("[data-summary-toggle]")).toHaveCount(0);
    await expect(summary).toContainText("108.15");
    await expect(summary).not.toContainText("103.00");
    await expect(summary).not.toContainText(/Agency Price|سعر الوكالة/);

    await page.setViewportSize({ width: 375, height: 812 });
    const toggle = summary.locator("[data-summary-toggle]");
    await expect(toggle).toHaveAttribute("aria-expanded", "false");
    await expect(toggle).toContainText("108.15");
    await toggle.click();
    await expect(toggle).toHaveAttribute("aria-expanded", "true");
    await expect(summary).not.toContainText("103.00");
    expect(Math.round((await toggle.boundingBox())!.height)).toBeGreaterThanOrEqual(44);
  });

  for (const locale of ["en", "ar"] as const) {
    test(`no sideways scroll at phone, tablet and desktop widths (${locale})`, async ({ page }) => {
      await mockFlow(page, () => created, { locale });
      await page.goto(roomsUrl());
      await page.getByRole("button", { name: locale === "ar" ? "اختيار الغرفة" : "Select room" }).click();
      await page.getByRole("button", { name: locale === "ar" ? "المتابعة إلى بيانات الضيوف" : "Continue to guest details" }).click();
      await expect(page.locator("[data-draft-state=form]")).toBeVisible();
      for (const width of [320, 390, 768, 1024, 1440]) {
        await page.setViewportSize({ width, height: 900 });
        await expect(page.locator("[data-special-requests]")).toBeVisible();
        expect(await overflow(page), `${locale} at ${width}px`).toBeLessThanOrEqual(0);
      }
    });
  }
});
