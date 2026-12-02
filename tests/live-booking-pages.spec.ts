import { expect, test, type Page } from "@playwright/test";

/*
 * My Bookings, Booking details, Voucher and Invoice for real bookings in the original layout, against
 * MOCKED replies (the API build on port 4176 calls api.royal.test only). Only GETs are answered: these
 * pages never write, cancel, pay or confirm anything.
 */
const APP = "http://127.0.0.1:4176";
const COMPANY = "8f14e45f-ceea-467a-9575-3c4b1f0b5c1a";
const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "Accept, Authorization, Content-Type, X-Locale", "Access-Control-Allow-Methods": "GET, POST, OPTIONS" };
const profile = { message: "ok", data: { user: { id: 7, name: "Laila Hassan", email: "laila@example.com" }, company: { id: COMPANY, name: "Nile Gate Tours", legal_name: "Nile Gate Tours LLC", display_name: "Nile Gate Tours", status: "approved", account_currency: "USD", preferred_locale: "en", country_code: "EG", city: "Alexandria", address: "1 Corniche Road", business_type: "travel_agency", registration_no: "CR-1", tax_no: null, employee_count: 12 }, membership: { role_code: "company_admin", status: "active" } } };
const paginator = (data: unknown[]) => ({ current_page: 1, data, last_page: 1, per_page: 20, total: data.length });
const booking = (n: number, status: string, extra: Record<string, unknown> = {}) => ({ booking_id: `b0000000-0000-4000-8000-00000000000${n}`, booking_no: `HTL-TEST000000000${n}`, order_no: `ORD-TEST000000000${n}`, service_type: "hotel", status, currency: "USD", customer_total: "118.55", check_in: "2030-12-06", check_out: "2030-12-09", rooms_count: 1, customer: { id: "c1", first_name: "Hana", last_name: "Adel" }, created_at: "2030-11-20T10:00:00+00:00", confirmed_at: status === "confirmed" ? "2030-11-20T10:05:00+00:00" : null, ...extra });
const guests = [{ first_name: "Hana", last_name: "Adel", guest_type: "adult", is_lead: true, room_index: 0, age: null, nationality_code: "EG" }, { first_name: "Omar", last_name: "Adel", guest_type: "child", is_lead: false, room_index: 0, age: 7, nationality_code: null }];
const CONFIRMED = booking(2, "confirmed", { agency_purchase_price: "103.00" });
const DRAFT = booking(1, "draft");

async function signedIn(page: Page, locale: "en" | "ar" = "en") {
  const writes: string[] = [];
  await page.addInitScript(({ companyId, locale }) => {
    if (!sessionStorage.getItem("royal-travel.b2b-session.v1")) sessionStorage.setItem("royal-travel.b2b-session.v1", JSON.stringify({ token: "12|x", expiresAt: Date.now() + 3_600_000, companyId }));
    localStorage.setItem("royal-vacation.locale", locale);
  }, { companyId: COMPANY, locale });
  await page.route("https://api.royal.test/**", (route) => {
    const request = route.request();
    if (request.method() === "OPTIONS") return route.fulfill({ status: 204, headers: cors });
    if (request.method() !== "GET") { writes.push(`${request.method()} ${request.url()}`); return route.fulfill({ status: 500, headers: cors, json: {} }); }
    const path = new URL(request.url()).pathname;
    const reply = (json: unknown, status = 200) => route.fulfill({ status, headers: cors, json });
    if (path === "/api/v1/b2b/me") return reply(profile);
    if (path === "/api/v1/foundation-check") return reply({ locale: "en", direction: "ltr" });
    if (path === "/api/v1/b2b/bookings/my-bookings") return reply(paginator([DRAFT, CONFIRMED]));
    if (path.endsWith("/tickets")) return reply(paginator([]));
    for (const item of [DRAFT, CONFIRMED]) if (path === `/api/v1/b2b/bookings/${item.booking_id}`) return reply({ data: { ...item, guests } });
    if (path.endsWith("/cancellation-policy")) return reply({ verified: true, free_cancellation_until: null, timezone: null, type: "unavailable", is_refundable: null, message: null, booking_status: null, currency: null, paid_cents: null, estimated_refund_cents: null, can_request_cancellation: false, preview_token: null });
    if (path.endsWith("/cancellation-status")) return reply(null);
    return reply({ message: "Not found" }, 404);
  });
  return writes;
}
const overflow = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

test.describe("live booking pages in the original layout (mocked API)", () => {
  test("My Bookings cards show only the record's values; confirmed ones offer the voucher", async ({ page }) => {
    const writes = await signedIn(page);
    await page.goto(`${APP}/bookings`);
    const cards = page.locator("[data-bookings-state=list] li");
    await expect(cards).toHaveCount(2);
    const confirmed = cards.nth(1);
    await expect(confirmed).toContainText("Booking reference");
    await expect(confirmed).toContainText("HTL-TEST0000000002");
    await expect(confirmed.locator("[data-booking-badge=confirmed]")).toContainText("Confirmed");
    await expect(confirmed).toContainText("3 nights");
    await expect(confirmed).toContainText("Hana Adel");
    await expect(confirmed).toContainText("USD 118.55");
    await expect(confirmed).toContainText("Hotel name and address not provided");
    await expect(confirmed.locator("[data-image-missing]")).toBeVisible();
    await expect(confirmed.getByRole("link", { name: "Manage booking" })).toHaveAttribute("href", `/bookings/${CONFIRMED.booking_id}`);
    await expect(confirmed.getByRole("link", { name: "View voucher" })).toHaveAttribute("href", `/bookings/${CONFIRMED.booking_id}/voucher`);
    await expect(cards.nth(0).getByRole("link", { name: "View voucher" })).toHaveCount(0);
    expect(writes).toEqual([]);
  });

  test("details of a confirmed booking: voucher, invoice and support; modifying and cancelling are said to be unavailable", async ({ page }) => {
    const writes = await signedIn(page);
    await page.goto(`${APP}/bookings/${CONFIRMED.booking_id}`);
    const detail = page.locator("[data-live-booking]");
    await expect(detail.locator("[data-booking-status]")).toHaveText("Confirmed");
    await expect(detail).toContainText("Lead guest");
    await expect(detail.getByRole("link", { name: "View voucher" })).toHaveAttribute("href", `/bookings/${CONFIRMED.booking_id}/voucher`);
    await expect(detail.getByRole("link", { name: "View invoice" })).toHaveAttribute("href", `/bookings/${CONFIRMED.booking_id}/invoice`);
    await expect(detail.getByRole("link", { name: "Report an issue" })).toHaveAttribute("href", `/bookings/${CONFIRMED.booking_id}/tickets/new`);
    // Cancellation policy says cancellation isn't available for this booking: no button is offered.
    await expect(detail.getByRole("button", { name: "Cancel booking" })).toHaveCount(0);
    await expect(detail.getByText("Cancellation isn't available for this booking right now.")).toBeVisible();
    // Modify opens the real "Modify your stay" modal (local demo layout), prefilled from the booking's
    // own dates; there's no modification API yet, so Save stays disabled with a clear explanation.
    await detail.getByRole("button", { name: "Modify booking" }).click();
    const dialog = page.getByRole("dialog", { name: "Modify your stay" });
    await expect(dialog).toBeVisible();
    await expect(dialog.locator("#check-in")).toHaveAttribute("data-value", "2030-12-06");
    await expect(dialog.locator("#check-out")).toHaveAttribute("data-value", "2030-12-09");
    const save = dialog.getByRole("button", { name: "Save changes" });
    await expect(save).toBeDisabled();
    await dialog.getByRole("button", { name: "Keep booking" }).click();
    await expect(dialog).toBeHidden();
    await expect(detail.locator("[data-booking-timeline]")).toContainText("Confirmed by the supplier");
    const stay = detail.locator("header[aria-labelledby=booking-summary]");
    await expect(stay.locator("dt", { hasText: "Nights" }).locator("xpath=following-sibling::dd")).toHaveText("3");
    await expect(stay.locator("dt", { hasText: "Rooms" }).locator("xpath=following-sibling::dd")).toHaveText("1");
    await expect(stay.locator("dt", { hasText: "Adults / children" }).locator("xpath=following-sibling::dd")).toHaveText("1 / 1");
    await expect(stay).toContainText("Customer total");
    expect(writes).toEqual([]);
  });

  test("voucher and invoice say what they aren't, show the record's own amount, and print", async ({ page }) => {
    const writes = await signedIn(page);
    await page.goto(`${APP}/bookings/${CONFIRMED.booking_id}/voucher`);
    await expect(page.locator("[data-document-banner=voucher]")).toContainText("NOT THE SUPPLIER VOUCHER");
    await expect(page.locator("[data-live-document=voucher]")).toContainText("HTL-TEST0000000002");
    await expect(page.locator("[data-live-document=voucher]")).toContainText("Lead traveller");
    await expect(page.getByRole("button", { name: "Print" })).toBeVisible();
    await page.goto(`${APP}/bookings/${CONFIRMED.booking_id}/invoice`);
    await expect(page.locator("[data-document-banner=invoice]")).toContainText("NOT AN ISSUED INVOICE");
    await expect(page.locator("[data-live-document=invoice]")).toContainText("Not issued");
    await expect(page.locator("[data-live-document=invoice]")).toContainText("Nile Gate Tours");
    // The total is the booking's own, and taxes aren't invented.
    await expect(page.locator("[data-live-document=invoice]")).toContainText("USD 118.55");
    await expect(page.locator("[data-live-document=invoice]")).toContainText("Taxes and fees");
    await expect(page.locator("[data-live-document=invoice]")).toContainText("Not supplied");
    // A draft has neither.
    await page.goto(`${APP}/bookings/${DRAFT.booking_id}/voucher`);
    await expect(page.locator("[data-document-state=not-confirmed]")).toContainText("No voucher for this booking yet");
    expect(writes).toEqual([]);
  });

  for (const locale of ["en", "ar"] as const) {
    test(`${locale}: the pages fit every width with 44px actions`, async ({ page }) => {
      test.setTimeout(120_000);
      await signedIn(page, locale);
      for (const path of ["/bookings", `/bookings/${CONFIRMED.booking_id}`, `/bookings/${CONFIRMED.booking_id}/voucher`, `/bookings/${CONFIRMED.booking_id}/invoice`]) {
        await page.goto(`${APP}${path}`);
        await expect(page.locator("html")).toHaveAttribute("dir", locale === "ar" ? "rtl" : "ltr");
        await expect(page.locator("[data-live-booking], [data-live-bookings], [data-live-document]").first()).toBeVisible();
        await page.waitForLoadState("networkidle");
        await expect(page.locator("body")).not.toContainText(/agency(?: purchase)? price|agent price|سعر (?:شراء )?(?:الوكالة|الوكيل)/i);
        await expect(page.locator("body")).not.toContainText("USD 103.00");
        for (const width of [320, 360, 375, 390, 414, 430, 768, 820, 1024, 1200, 1366, 1440, 1600, 1920]) {
          await page.setViewportSize({ width, height: 900 });
          expect(await overflow(page), `${path} ${width}px`).toBeLessThanOrEqual(0);
          for (const action of await page.locator("main :is([data-live-booking], [data-live-bookings], [data-live-document]) :is(a.button, button.button):visible").all()) {
            expect(Math.round((await action.boundingBox())!.height), `${path} ${width}px`).toBeGreaterThanOrEqual(44);
          }
        }
      }
    });
  }
});
