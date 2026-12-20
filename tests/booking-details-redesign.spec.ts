import { expect, test, type Page } from "@playwright/test";

/*
 * Booking Details after the redesign (header, hotel information, payment information, documents, cancellation policy,
 * timeline), against MOCKED replies (port 4176, api.royal.test). Only GETs are answered: a write fails the test.
 * The booking record carries no hotel name, address, room or photo for a supplier booking, so the page reads them
 * from the checkout's per-tab snapshot when there is one and says so when there is not. A missing or unverified
 * cancellation policy is never shown as non-refundable.
 */
const APP = "http://127.0.0.1:4176";
const COMPANY = "8f14e45f-ceea-467a-9575-3c4b1f0b5c1a";
const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "Accept, Authorization, Content-Type, X-Locale", "Access-Control-Allow-Methods": "GET, POST, OPTIONS" };
const profile = { message: "ok", data: { user: { id: 7, name: "Laila Hassan", email: "laila@example.com" }, company: { id: COMPANY, name: "Nile Gate Tours", legal_name: "Nile Gate Tours LLC", display_name: "Nile Gate Tours", status: "approved", account_currency: "USD", preferred_locale: "en", country_code: "EG", city: "Alexandria", address: "1 Corniche Road", business_type: "travel_agency", registration_no: "CR-1", tax_no: null, employee_count: 12 }, membership: { role_code: "company_admin", status: "active" } } };
const booking = (n: number, status: string, extra: Record<string, unknown> = {}) => ({ booking_id: `b0000000-0000-4000-8000-00000000000${n}`, booking_no: `HTL-TEST000000000${n}`, order_no: `ORD-TEST000000000${n}`, service_type: "hotel", status, currency: "USD", customer_total: "118.55", check_in: "2030-12-06", check_out: "2030-12-09", rooms_count: 1, customer: { id: "c1", first_name: "Hana", last_name: "Adel" }, created_at: "2030-11-20T10:00:00+00:00", confirmed_at: status === "confirmed" ? "2030-11-20T10:05:00+00:00" : null, ...extra });
const guests = [{ first_name: "Hana", last_name: "Adel", guest_type: "adult", is_lead: true, room_index: 0, age: null, nationality_code: "EG" }, { first_name: "Omar", last_name: "Adel", guest_type: "child", is_lead: false, room_index: 0, age: 7, nationality_code: null }];
const CONFIRMED = booking(2, "confirmed", { agency_purchase_price: "103.00" });
const policy = (extra: Record<string, unknown> = {}) => ({ verified: true, free_cancellation_until: null, timezone: null, type: "unavailable", is_refundable: null, message: null, booking_status: null, currency: null, paid_cents: null, estimated_refund_cents: null, can_request_cancellation: false, preview_token: null, ...extra });
const paid = (documents: { invoice_available: boolean; voucher_available: boolean }) => ({ booking_id: CONFIRMED.booking_id, status: "confirmed", confirmation_state: "confirmed", confirmed_at: "2030-11-20T10:05:00+00:00", payment: { mode: "pay_now", status: "paid", deadline_at: null, paid_at: "2030-11-20T10:04:30+00:00", under_review: false, cancellation_state: null, documents } });

interface Options { invoice?: () => { status?: number; json?: unknown }; locale?: "en" | "ar"; policy?: () => { status?: number; json?: unknown }; status?: () => { status?: number; json?: unknown }; snapshot?: boolean; hotelName?: string | null }

/** Paths of the GETs made for the last opened page, to check what was (not) requested. */
let seen: string[] = [];
async function open(page: Page, options: Options = {}) {
  const writes: string[] = [];
  seen = [];
  const snapshot = options.snapshot ? JSON.stringify({ hotelName: "Nile View Hotel", address: "1 Corniche Road, Cairo", image: null, roomName: "Deluxe Double", mealName: "Breakfast", method: "wallet" }) : null;
  await page.addInitScript(({ companyId, locale, key, snapshot }) => {
    if (!sessionStorage.getItem("royal-travel.b2b-session.v1")) sessionStorage.setItem("royal-travel.b2b-session.v1", JSON.stringify({ token: "12|x", expiresAt: Date.now() + 3_600_000, companyId }));
    localStorage.setItem("royal-vacation.locale", locale);
    if (snapshot) sessionStorage.setItem(key, snapshot);
  }, { companyId: COMPANY, locale: options.locale ?? "en", key: `royal-vacation.stay.v1:${COMPANY}:7:${CONFIRMED.booking_id}`, snapshot });
  await page.route("https://api.royal.test/**", (route) => {
    const request = route.request();
    if (request.method() === "OPTIONS") return route.fulfill({ status: 204, headers: cors });
    if (request.method() !== "GET") { writes.push(`${request.method()} ${request.url()}`); return route.fulfill({ status: 500, headers: cors, json: {} }); }
    const path = new URL(request.url()).pathname;
    const reply = (json: unknown, status = 200) => route.fulfill({ status, headers: cors, json });
    seen.push(path);
    if (path === "/api/v1/b2b/me") return reply(profile);
    if (path === `/api/v1/b2b/bookings/${CONFIRMED.booking_id}/invoice`) { const r = options.invoice?.() ?? { status: 404, json: { message: "Not found" } }; return reply(r.json, r.status); }
    if (path === "/api/v1/foundation-check") return reply({ locale: "en", direction: "ltr" });
    if (path.endsWith("/tickets")) return reply({ current_page: 1, data: [], last_page: 1, per_page: 20, total: 0 });
    if (path === `/api/v1/b2b/bookings/${CONFIRMED.booking_id}`) return reply({ data: { ...CONFIRMED, ...(options.hotelName ? { hotel_name: options.hotelName } : {}), guests } });
    if (path === `/api/v1/b2b/bookings/${CONFIRMED.booking_id}/status`) { const r = options.status?.() ?? { json: paid({ invoice_available: true, voucher_available: true }) }; return reply(r.json, r.status); }
    if (path.endsWith("/cancellation-policy")) { const r = options.policy?.() ?? { json: policy() }; return reply(r.json, r.status); }
    if (path.endsWith("/cancellation-status")) return reply(null);
    return reply({ message: "Not found" }, 404);
  });
  await page.goto(`${APP}/bookings/${CONFIRMED.booking_id}`);
  await expect(page.locator("[data-live-booking]")).toBeVisible();
  return writes;
}
const overflow = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

test("header: reference with a copy button, status, stay facts and the document actions", async ({ page }) => {
  const writes = await open(page, { snapshot: true });
  const detail = page.locator("[data-live-booking]");
  await expect(detail.locator("[data-copy-reference]")).toBeVisible();
  await expect(detail.locator("[data-booking-status]")).toHaveText("Confirmed");
  await expect(detail.getByRole("link", { name: "View voucher" })).toHaveAttribute("href", `/bookings/${CONFIRMED.booking_id}/voucher`);
  await expect(detail.getByRole("link", { name: "View invoice" })).toHaveAttribute("href", `/bookings/${CONFIRMED.booking_id}/invoice`);
  await expect(detail.getByRole("link", { name: "Report an issue" })).toBeVisible();
  expect(writes).toEqual([]);
});

test("hotel information comes from the checkout snapshot when this tab has one", async ({ page }) => {
  await open(page, { snapshot: true });
  const info = page.locator("[data-hotel-info]");
  await expect(info.getByRole("heading", { name: "Nile View Hotel" })).toBeVisible();
  await expect(info).toContainText("1 Corniche Road, Cairo");
  await expect(info).toContainText("Deluxe Double");
  await expect(info).toContainText("Breakfast");
  await expect(info).toContainText("Hana Adel");
  await expect(page.locator("[data-payment-info]")).toContainText("Royal Wallet");
});

test("without a snapshot the page says what the record lacks and invents nothing", async ({ page }) => {
  await open(page);
  const info = page.locator("[data-hotel-info]");
  await expect(info.getByRole("heading", { name: "Hotel booking" })).toBeVisible();
  await expect(info).toContainText("Hotel name, address and room aren't included in the booking record.");
  await expect(info.locator("[data-image-missing]")).toBeVisible();
  await expect(info).toContainText("Hana Adel");
  await expect(page.locator("[data-payment-info]")).not.toContainText(/Royal Wallet|Bank Transfer/);
});

test("a hotel name in the booking record wins over the snapshot", async ({ page }) => {
  await open(page, { snapshot: true, hotelName: "Record Hotel" });
  await expect(page.locator("[data-hotel-info]").getByRole("heading", { name: "Record Hotel" })).toBeVisible();
});

const invoiceFor = (hotel: string | null) => ({ data: { invoice_id: "i-1", invoice_no: "INV-1", booking_id: CONFIRMED.booking_id, hotel_name: hotel, currency: "USD", total: "118.55", items: [], cancellation: null } });
const invoiceCalls = () => seen.filter((path) => path.endsWith("/invoice"));

test("persistence: a refresh in the same tab keeps the checkout details, and reads no invoice", async ({ page }) => {
  await open(page, { snapshot: true });
  await expect(page.locator("[data-hotel-info]").getByRole("heading", { name: "Nile View Hotel" })).toBeVisible();
  await page.reload();
  await expect(page.locator("[data-hotel-info]").getByRole("heading", { name: "Nile View Hotel" })).toBeVisible();
  await expect(page.locator("[data-hotel-info]")).toContainText("Deluxe Double");
  expect(invoiceCalls()).toHaveLength(0);
});

test("persistence: a new tab has no snapshot, so the issued invoice's hotel name is used and nothing else is invented", async ({ page }) => {
  await open(page, { invoice: () => ({ json: invoiceFor("Invoice Hotel Cairo") }) });
  const info = page.locator("[data-hotel-info]");
  await expect(info.getByRole("heading", { name: "Invoice Hotel Cairo" })).toBeVisible();
  await expect(page.locator("[data-booking-hotel]")).toHaveText("Invoice Hotel Cairo");
  // Address, room, meal plan and photo are not in the invoice, so they stay unknown.
  await expect(info).not.toContainText(/\bRoom\b/);
  await expect(info).not.toContainText("Meal plan");
  await expect(info.locator("[data-image-missing]")).toBeVisible();
  await expect(page.locator("[data-payment-info]")).not.toContainText(/Royal Wallet|Bank Transfer/);
  expect(invoiceCalls()).toHaveLength(1);
});

test("persistence: no invoice read when the backend says none is issued, or when the name is already known", async ({ page }) => {
  await open(page, { status: () => ({ json: paid({ invoice_available: false, voucher_available: false }) }) });
  await expect(page.locator("[data-hotel-info]").getByRole("heading", { name: "Hotel booking" })).toBeVisible();
  expect(invoiceCalls()).toHaveLength(0);
  await page.unrouteAll();
  const other = await page.context().newPage();
  await open(other, { hotelName: "Record Hotel", invoice: () => ({ json: invoiceFor("Invoice Hotel Cairo") }) });
  await expect(other.locator("[data-hotel-info]").getByRole("heading", { name: "Record Hotel" })).toBeVisible();
  expect(invoiceCalls()).toHaveLength(0);
});

test("persistence: an invoice that can't be read leaves the name unknown, with no error shown", async ({ page }) => {
  await open(page, { invoice: () => ({ status: 403, json: { message: "Forbidden" } }) });
  await expect(page.locator("[data-hotel-info]").getByRole("heading", { name: "Hotel booking" })).toBeVisible();
  await expect(page.locator("[data-hotel-info]")).toContainText("aren't included in the booking record");
  await expect(page.locator("[role=alert]")).toHaveCount(0);
});

test("payment information: the backend's payment object, the Customer Selling Price only", async ({ page }) => {
  await open(page, { snapshot: true });
  const payment = page.locator("[data-payment-info]");
  await expect(payment.locator("[data-payment-status-line]")).toContainText(/paid/i);
  await expect(payment).toContainText("USD 118.55");
  await expect(payment).toContainText("Payment date");
  await expect(page.locator("body")).not.toContainText("103.00");
  await expect(page.locator("body")).not.toContainText(/agency (purchase )?price|amount payable|remaining balance/i);
});

test("a payment status that can't be read says so and offers a retry, nothing is guessed", async ({ page }) => {
  await open(page, { status: () => ({ status: 503, json: {} }) });
  const payment = page.locator("[data-payment-info]");
  await expect(payment).toContainText("Payment details couldn't be loaded just now.");
  await expect(payment.getByRole("button", { name: "Try again" })).toBeVisible();
  await expect(payment.locator("[data-payment-status-line]")).toContainText("Not reported");
});

test("documents: issued ones are links, an unreported or missing one is never offered as ready", async ({ page }) => {
  await open(page, { status: () => ({ json: paid({ invoice_available: true, voucher_available: false }) }) });
  await expect(page.locator("[data-document=invoice]")).toHaveAttribute("data-document-state", "issued");
  await expect(page.locator("[data-document=voucher]")).toHaveAttribute("data-document-state", "preparing");
  await expect(page.locator("[data-document=invoice]").getByRole("link")).toBeVisible();
  await expect(page.locator("[data-document=voucher]").getByRole("link")).toHaveCount(0);
});

const policyCases: [string, Record<string, unknown>, string, RegExp | null][] = [
  ["free until a date", { type: "free_cancellation", is_refundable: true, free_cancellation_until: "2099-12-01T10:00:00+00:00", timezone: "UTC" }, "free", /Free until/],
  ["non-refundable, as the backend says", { type: "non_refundable", is_refundable: false }, "non_refundable", /Non-refundable/],
  ["partial refund", { type: "partial_refund", is_refundable: true }, "partial_refund", /Partial refund/],
  ["an unknown type is conditional, never free or non-refundable", { type: "something_new", is_refundable: null }, "conditional", /conditions apply/i],
  ["unavailable", { type: "unavailable" }, "unavailable", /isn't available for this booking/],
];
for (const [name, extra, state, text] of policyCases) {
  test(`cancellation policy: ${name}`, async ({ page }) => {
    await open(page, { policy: () => ({ json: policy(extra) }) });
    const card = page.locator("[data-booking-policy-card]");
    await expect(card.locator(`[data-policy-state=${state}]`)).toBeVisible();
    if (text) await expect(card).toContainText(text);
    if (state !== "non_refundable") await expect(card).not.toContainText("Non-refundable");
  });
}

test("a policy that can't be found or isn't verified is never shown as non-refundable or free", async ({ page }) => {
  await open(page, { policy: () => ({ status: 404, json: { message: "Not found" } }) });
  const card = page.locator("[data-booking-policy-card]");
  await expect(card.locator("[data-policy-state=unavailable]")).toBeVisible();
  await expect(card).not.toContainText(/Non-refundable|Free cancellation|Free until/);
  await page.unrouteAll();
});

test("an unverified policy says unavailable even if it claims to be refundable", async ({ page }) => {
  await open(page, { policy: () => ({ json: policy({ verified: false, type: "non_refundable", is_refundable: false }) }) });
  const card = page.locator("[data-booking-policy-card]");
  await expect(card.locator("[data-policy-state=unavailable]")).toBeVisible();
  await expect(card).not.toContainText("Non-refundable");
});

test("timeline lists the payment time from the backend", async ({ page }) => {
  await open(page, { snapshot: true });
  await expect(page.getByText("Payment received")).toBeVisible();
});

for (const locale of ["en", "ar"] as const) {
  test(`${locale}: Booking Details fits phone, tablet and desktop with no sideways scroll`, async ({ page }) => {
    await open(page, { locale, snapshot: true });
    await expect(page.locator("html")).toHaveAttribute("dir", locale === "ar" ? "rtl" : "ltr");
    for (const width of [320, 375, 390, 768, 1024, 1280, 1440, 1920]) {
      await page.setViewportSize({ width, height: 900 });
      expect(await overflow(page), `${locale} ${width}px`).toBeLessThanOrEqual(0);
      for (const action of await page.locator("[data-live-booking] :is(a.button, button.button):visible").all()) {
        expect(Math.round((await action.boundingBox())!.height), `${locale} ${width}px`).toBeGreaterThanOrEqual(44);
      }
    }
  });
}

// Screenshots for visual review: only when asked (DETAILS_SHOTS=<folder>), never part of a normal run.
for (const locale of ["en", "ar"] as const) {
  test(`screenshots: Booking Details states (${locale})`, async ({ page }) => {
    const dir = process.env.DETAILS_SHOTS;
    test.skip(!dir, "set DETAILS_SHOTS to a folder to capture");
    test.setTimeout(300_000);
    const cases: [string, Options][] = [
      ["confirmed-free", { snapshot: true, policy: () => ({ json: policy({ type: "free_cancellation", is_refundable: true, free_cancellation_until: "2099-12-01T10:00:00+00:00", timezone: "UTC" }) }) }],
      ["confirmed-nonrefundable-docs-preparing", { snapshot: true, policy: () => ({ json: policy({ type: "non_refundable", is_refundable: false }) }), status: () => ({ json: paid({ invoice_available: false, voucher_available: false }) }) }],
      ["no-snapshot-policy-unavailable", {}],
    ];
    for (const [name, options] of cases) {
      const context = await page.context().browser()!.newContext();
      const shot = await context.newPage();
      await open(shot, { ...options, locale });
      for (const width of [1920, 1440, 1280, 1024, 768, 390, 375, 320]) {
        await shot.setViewportSize({ width, height: 900 });
        await shot.waitForTimeout(200);
        if (name === "confirmed-free" || [1440, 768, 390].includes(width)) await shot.screenshot({ path: `${dir}/${locale}/${name}-${width}.png`, fullPage: true });
      }
      await context.close();
    }
  });
}
