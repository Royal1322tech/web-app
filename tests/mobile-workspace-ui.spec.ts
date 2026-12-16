import { expect, test, type Page } from "@playwright/test";

/*
 * Mobile experience refinement (API build on 4176, MOCKED replies only; nothing reaches staging):
 * My Bookings cards, the compact back header on workspace pages, the voucher footer, Transactions and
 * the Contact Us receipt, in EN/AR from 320 to 1920px.
 */
const APP = "http://127.0.0.1:4176";
const COMPANY = "8f14e45f-ceea-467a-9575-3c4b1f0b5c1a";
const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "Accept, Authorization, Content-Type, X-Locale, Idempotency-Key", "Access-Control-Allow-Methods": "GET, POST, OPTIONS" };
const profile = { message: "ok", data: { user: { id: 7, name: "Laila Hassan", email: "laila@example.com" }, company: { id: COMPANY, name: "Nile Gate Tours", legal_name: null, display_name: "Nile Gate Tours", status: "approved", account_currency: "USD", preferred_locale: "en", country_code: "EG", city: "Alexandria", address: "1 Corniche Road", business_type: "travel_agency", registration_no: "CR-1", tax_no: null, employee_count: 12 }, membership: { role_code: "company_admin", status: "active" } } };
const paginator = (data: unknown[]) => ({ current_page: 1, data, last_page: 1, per_page: 20, total: data.length });
const record = (n: number, status: string, extra: Record<string, unknown> = {}) => ({ booking_id: `b0000000-0000-4000-8000-00000000000${n}`, booking_no: `HTL-TEST000000000${n}`, order_no: `ORD-TEST000000000${n}`, service_type: "hotel", status, currency: "USD", customer_total: "118.55", check_in: "2030-12-06", check_out: "2030-12-09", rooms_count: 1, customer: { id: "c1", first_name: "Hana", last_name: "Adel" }, created_at: "2030-11-20T10:00:00+00:00", confirmed_at: status === "confirmed" ? "2030-11-20T10:05:00+00:00" : null, ...extra });
const CONFIRMED = record(2, "confirmed", { booking_no: "HTL-20301206-LONGREFERENCE-000000000002", order_no: "ORD-20301206-ANOTHER-VERY-LONG-ORDER-NUMBER", customer_total: "1234567.89" });
const DRAFT = record(1, "draft", { can_resume_draft: true });
const guests = [{ first_name: "Hana", last_name: "Adel", guest_type: "adult", is_lead: true, room_index: 0, age: null, nationality_code: "EG" }];
const ENTRIES = [
  { id: "11111111-1111-4111-8111-111111111111", type: "wallet_booking_capture", amount_cents: 10300, wallet_after_cents: 39700, limit_after_cents: 0, used_after_cents: 0, frozen_after: false, reference: "booking:b0000000-0000-4000-8000-000000000002:wallet:capture", reason: "Wallet payment for confirmed hotel booking b0000000-0000-4000-8000-000000000002", created_at: "2030-11-20T10:05:00Z" },
  { id: "22222222-2222-4222-8222-222222222222", type: "wallet_booking_refund", amount_cents: 10300, wallet_after_cents: 50000, limit_after_cents: 0, used_after_cents: 0, frozen_after: false, reference: "booking:b0000000-0000-4000-8000-000000000002:wallet:refund", reason: "Confirmed sandbox cancellation b0000000-0000-4000-8000-000000000002", created_at: "2030-11-21T10:05:00Z" },
  { id: "33333333-3333-4333-8333-333333333333", type: "wallet_topup", amount_cents: 50000, wallet_after_cents: 50000, limit_after_cents: 0, used_after_cents: 0, frozen_after: false, reference: "TOPUP-001", reason: "Bank transfer", created_at: "2030-11-01T10:00:00Z" },
  { id: "44444444-4444-4444-8444-444444444444", type: "some_new_internal_event", amount_cents: 2500, wallet_after_cents: null, limit_after_cents: 0, used_after_cents: 0, frozen_after: false, reference: "internal-key-9", reason: "System job", created_at: "2030-11-02T10:00:00Z" },
];
const finance = { account: { currency: "USD", wallet_cents: 50000, wallet_reserved_cents: 0, wallet_available_cents: 50000, credit_limit_cents: 0, credit_used_cents: 0, credit_available_cents: 0, credit_frozen: false, total_available_cents: 50000 }, entries: ENTRIES };
const MOBILE = [320, 375, 390, 400, 430, 440];
const WIDE = [768, 820, 1024, 1280, 1440, 1920];
const overflow = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

async function signedIn(page: Page, locale: "en" | "ar" = "en") {
  await page.addInitScript(({ companyId, locale }) => {
    if (!sessionStorage.getItem("royal-travel.b2b-session.v1")) sessionStorage.setItem("royal-travel.b2b-session.v1", JSON.stringify({ token: "12|x", expiresAt: Date.now() + 3_600_000, companyId }));
    localStorage.setItem("royal-vacation.locale", locale);
  }, { companyId: COMPANY, locale });
  await page.route("https://api.royal.test/**", (route) => {
    const request = route.request();
    if (request.method() === "OPTIONS") return route.fulfill({ status: 204, headers: cors });
    const path = new URL(request.url()).pathname;
    const reply = (json: unknown, status = 200) => route.fulfill({ status, headers: cors, json });
    if (path === "/api/v1/b2b/me") return reply(profile);
    if (path === "/api/v1/foundation-check") return reply({ locale: "en", direction: "ltr" });
    if (path === "/api/v1/b2b/bookings/my-bookings") return reply(paginator([DRAFT, CONFIRMED]));
    if (path.endsWith("/tickets")) return reply(paginator([]));
    for (const item of [DRAFT, CONFIRMED]) if (path === `/api/v1/b2b/bookings/${item.booking_id}`) return reply({ data: { ...item, guests } });
    if (path.endsWith("/cancellation-policy")) return reply({ data: { verified: true, free_cancellation_until: null, timezone: null, type: "unavailable", is_refundable: null, message: null, booking_status: null, currency: null, paid_cents: null, estimated_refund_cents: null, can_request_cancellation: false } });
    if (path.endsWith("/cancellation-status")) return reply({ data: null });
    if (path === "/api/v1/b2b/finance") return reply(finance);
    if (path === "/api/v1/b2b/loyalty") return reply({ company_id: COMPANY, balances: { pending: 0, available: 0 }, transactions: [], redemption_enabled: false });
    return reply({ message: "Not found" }, 404);
  });
}

test.describe("My Bookings on phones, tablets and desktop", () => {
  for (const locale of ["en", "ar"] as const) {
    test(`${locale}: compact cards, one action, no voucher, single-line badges, tabs fit`, async ({ page }) => {
      await signedIn(page, locale);
      await page.goto(`${APP}/bookings`);
      const cards = page.locator("[data-live-booking-card]");
      await expect(cards).toHaveCount(2);
      for (const width of [...MOBILE, ...WIDE]) {
        await page.setViewportSize({ width, height: 900 });
        expect(await overflow(page), `overflow ${width}`).toBeLessThanOrEqual(0);
        for (const card of await cards.all()) {
          await expect(card.getByRole("link")).toHaveCount(1);
          const badge = (await card.locator("[data-booking-badge]").boundingBox())!;
          expect(badge.height, `badge wraps at ${width}`).toBeLessThan(40);
          const action = (await card.getByRole("link").boundingBox())!;
          expect(action.height).toBeGreaterThanOrEqual(44);
          const box = (await card.boundingBox())!;
          if (width < 600) {
            await expect(card.locator("[data-image-missing]")).toBeHidden();
            expect(action.width, `action width ${width}`).toBeGreaterThan(box.width - 40);
          }
        }
        const tabs = page.locator("[data-live-bookings] nav").first().getByRole("link");
        const tops = await tabs.evaluateAll((items) => items.map((item) => Math.round(item.getBoundingClientRect().top)));
        expect(new Set(tops).size, `tabs on one row at ${width}`).toBe(1);
        for (const tab of await tabs.all()) expect((await tab.boundingBox())!.height).toBeGreaterThanOrEqual(44);
      }
      await expect(page.getByRole("link", { name: /View voucher|عرض القسيمة/ })).toHaveCount(0);
      await expect(cards.first().locator("[data-resumable]")).toHaveText(locale === "en" ? "Not confirmed yet" : "لم يُؤكد بعد");
      await expect(page.getByRole("link", { name: locale === "en" ? "Search hotels" : "ابحث عن فنادق" })).toHaveAttribute("href", "/search");
    });
  }
});

test.describe("workspace pages: compact back header on phones, desktop navigation kept", () => {
  for (const locale of ["en", "ar"] as const) {
    test(`${locale}: Booking Details, Voucher and Transactions`, async ({ page }) => {
      await signedIn(page, locale);
      await page.setViewportSize({ width: 390, height: 844 });
      // A direct visit: the back arrow goes to the logical parent, not browser history.
      await page.goto(`${APP}/bookings/${CONFIRMED.booking_id}`);
      const back = page.locator("[data-workspace-back]");
      await expect(back).toBeVisible();
      await expect(back).toHaveAttribute("href", "/bookings");
      await expect(page.locator("[data-breadcrumb]")).toBeHidden();
      await expect(page.locator(".workspace-nav")).toBeHidden();
      await expect(page.locator(".workspace-eyebrow").first()).toBeHidden();
      await expect(page.locator(".workspace-page-back")).toBeHidden();
      await expect(page.getByRole("heading", { level: 1 })).toHaveCount(1);
      const arrow = (await back.boundingBox())!, title = (await page.getByRole("heading", { level: 1 }).boundingBox())!;
      expect(arrow.width).toBeGreaterThanOrEqual(44);
      expect(Math.abs((arrow.y + arrow.height / 2) - (title.y + title.height / 2))).toBeLessThanOrEqual(6);
      if (locale === "ar") expect(await back.locator("svg").evaluate((node) => getComputedStyle(node).rotate)).toBe("180deg");
      await expect(page.locator("[data-mobile-bottom-nav]")).toBeVisible();
      await back.click();
      await expect(page).toHaveURL(`${APP}/bookings`);
      // The bookings list is top-level in the bottom bar: no arrow there.
      await expect(page.locator("[data-workspace-back]")).toHaveCount(0);

      await page.goto(`${APP}/bookings/${CONFIRMED.booking_id}/voucher`);
      await expect(page.locator("[data-workspace-back]")).toHaveAttribute("href", `/bookings/${CONFIRMED.booking_id}`);
      await expect(page.locator("[data-mobile-bottom-nav]")).toHaveCount(0);
      await expect(page.locator("body")).not.toContainText(/partner workspace ·|subject to the property|تخضع للفندق/);
      await page.emulateMedia({ media: "print" });
      await expect(page.locator("[data-workspace-back]")).toBeHidden();
      await expect(page.locator("body")).not.toContainText(/subject to the property/);
      await page.emulateMedia({ media: "screen" });

      await page.goto(`${APP}/transactions`);
      await expect(page.locator("[data-workspace-back]")).toHaveAttribute("href", "/wallet");
      await page.reload();
      await expect(page.locator("[data-workspace-back]")).toBeVisible();
      for (const width of MOBILE) { await page.setViewportSize({ width, height: 800 }); expect(await overflow(page)).toBeLessThanOrEqual(0); }

      // Tablet and desktop keep the breadcrumb, eyebrow and workspace tabs; no mobile arrow.
      for (const width of [768, 1280]) {
        await page.setViewportSize({ width, height: 900 });
        await page.goto(`${APP}/bookings/${CONFIRMED.booking_id}`);
        await expect(page.locator("[data-breadcrumb]")).toBeVisible();
        await expect(page.locator(".workspace-nav")).toBeVisible();
        await expect(page.locator("[data-workspace-back]")).toBeHidden();
      }
    });
  }
});

test.describe("Transactions", () => {
  test("customer-facing labels, direction only from the type, no internal keys, balances only when sent", async ({ page }) => {
    await signedIn(page);
    await page.goto(`${APP}/transactions`);
    const list = page.locator("[data-live-transactions] [data-finance-entries]");
    const items = list.locator("li");
    await expect(items).toHaveCount(4);
    // API order is kept.
    expect(await items.evaluateAll((nodes) => nodes.map((node) => node.getAttribute("data-entry-type")))).toEqual(ENTRIES.map((entry) => entry.type));
    const capture = items.nth(0), refund = items.nth(1), topup = items.nth(2), other = items.nth(3);
    await expect(capture).toContainText("Booking Payment");
    await expect(capture).toHaveAttribute("data-direction", "out");
    await expect(capture.locator("[data-entry-amount]")).toHaveText("−$103.00");
    await expect(capture.locator("[data-entry-balance]")).toContainText("$397.00");
    await expect(refund).toContainText("Booking Refund");
    await expect(refund).toHaveAttribute("data-direction", "in");
    await expect(refund.locator("[data-entry-amount]")).toHaveText("+$103.00");
    await expect(topup).toContainText("Wallet Top-up");
    await expect(topup).toContainText("TOPUP-001");
    await expect(other).toContainText("Account activity");
    await expect(other).toHaveAttribute("data-direction", "neutral");
    await expect(other.locator("[data-entry-amount]")).toHaveText("$25.00");
    await expect(other.locator("[data-entry-balance]")).toHaveCount(0);
    await expect(list).not.toContainText(/wallet_booking|booking:|[0-9a-f]{8}-[0-9a-f]{4}-|Wallet payment for|sandbox|some_new_internal_event|internal-key|System job/);
    const red = await capture.locator("[data-entry-amount]").evaluate((node) => getComputedStyle(node).color);
    const green = await refund.locator("[data-entry-amount]").evaluate((node) => getComputedStyle(node).color);
    expect(red).not.toBe(green);
    for (const width of [...MOBILE, ...WIDE]) {
      await page.setViewportSize({ width, height: 900 });
      expect(await overflow(page), `overflow ${width}`).toBeLessThanOrEqual(0);
      const amount = (await capture.locator("[data-entry-amount]").boundingBox())!;
      const balance = (await capture.locator("[data-entry-balance]").boundingBox())!;
      const label = (await capture.locator("b").boundingBox())!;
      expect(amount.x + amount.width, `amount overlaps label at ${width}`).toBeGreaterThan(label.x);
      expect(amount.y < balance.y + balance.height).toBe(true);
    }
  });
  test("Arabic: localized labels and RTL", async ({ page }) => {
    await signedIn(page, "ar");
    await page.setViewportSize({ width: 375, height: 800 });
    await page.goto(`${APP}/transactions`);
    const items = page.locator("[data-finance-entries] li");
    await expect(items.nth(0)).toContainText("دفع حجز");
    await expect(items.nth(1)).toContainText("استرداد حجز");
    await expect(items.nth(3)).toContainText("نشاط الحساب");
    expect(await page.evaluate(() => document.documentElement.dir)).toBe("rtl");
    expect(await overflow(page)).toBeLessThanOrEqual(0);
  });
});

test.describe("Contact Us receipt", () => {
  const REFERENCE = "CE-33333333-3333-4333-8333-333333333333-WITH-A-VERY-LONG-SUFFIX-FOR-WRAPPING";
  async function sendEnquiry(page: Page, locale: "en" | "ar" = "en") {
    await page.addInitScript((value) => localStorage.setItem("royal-vacation.locale", value), locale);
    await page.route("https://api.royal.test/**", (route) => {
      const request = route.request();
      if (request.method() === "OPTIONS") return route.fulfill({ status: 204, headers: cors });
      if (new URL(request.url()).pathname === "/api/v1/contact-enquiries") return route.fulfill({ status: 201, headers: cors, json: { reference: REFERENCE, status: "received", message: "x" } });
      return route.fulfill({ status: 404, headers: cors, json: {} });
    });
    await page.goto(`${APP}/contact`);
    for (const [key, value] of Object.entries({ name: "Synthetic Visitor", email: "visitor@example.test", subject: "Partnership enquiry", message: "Please contact us about a travel partnership." })) await page.locator(`#enquiry-${key}`).fill(value);
    await page.locator("[data-contact-form=api] button[type=submit]").click();
    await expect(page.locator("[data-contact-state=received]")).toBeVisible();
  }

  test("heading, message, the backend reference with Copy, Back to Home primary and Send another secondary", async ({ page, context }) => {
    await context.grantPermissions(["clipboard-read", "clipboard-write"], { origin: APP });
    await sendEnquiry(page);
    const receipt = page.locator("[data-contact-state=received]");
    await expect(receipt.getByRole("heading", { name: "Enquiry received successfully." })).toBeFocused();
    await expect(receipt).toContainText("Your enquiry has been received for Royal review.");
    await expect(receipt).not.toContainText(/email (was )?(sent|delivered)|replied|we will reply/i);
    await expect(receipt.locator("[data-contact-reference]")).toHaveText(REFERENCE);
    await receipt.getByRole("button", { name: "Copy reference" }).click();
    await expect(receipt.locator("[data-copy-status]")).toHaveText("Reference copied to the clipboard.");
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(REFERENCE);
    const home = receipt.getByRole("link", { name: "Back to Home" });
    await expect(home).toHaveAttribute("href", "/");
    await expect(home).toHaveClass(/button--primary/);
    await expect(receipt.getByRole("button", { name: "Send another enquiry" })).toHaveClass(/button--outline/);
    // The alternatives stay.
    await expect(page.getByRole("complementary").locator('a[href="https://wa.me/201070724143"]')).toBeVisible();
    for (const size of [...MOBILE.map((width) => ({ width, height: 844 })), { width: 844, height: 390 }, ...WIDE.map((width) => ({ width, height: 900 }))]) {
      await page.setViewportSize(size);
      expect(await overflow(page), `overflow ${size.width}`).toBeLessThanOrEqual(0);
      const box = (await receipt.boundingBox())!, ref = (await receipt.locator("[data-contact-reference]").boundingBox())!;
      expect(ref.x).toBeGreaterThanOrEqual(box.x);
      expect(ref.x + ref.width).toBeLessThanOrEqual(box.x + box.width + 0.5);
      // boundingBox subtracts 32-bit coordinates, so a 44px control caught at a fractional position (the
      // button's hover lift transition) can read 43.99994. The 0.001 slack covers only that: the smallest
      // real shortfall is one layout unit (1/64px = 0.0156), which still fails.
      for (const action of await receipt.locator("a, button").all()) expect((await action.boundingBox())!.height).toBeGreaterThanOrEqual(44 - 0.001);
    }
    await home.focus();
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(`${APP}/`);
  });

  test("Arabic RTL, copy failure feedback and a shorter phone hero", async ({ page }) => {
    await sendEnquiry(page, "ar");
    await page.evaluate(() => Object.defineProperty(navigator, "clipboard", { value: { writeText: () => Promise.reject(new Error("denied")) }, configurable: true }));
    const receipt = page.locator("[data-contact-state=received]");
    await expect(receipt.getByRole("heading", { name: "تم استلام الاستفسار بنجاح." })).toBeVisible();
    await expect(receipt).toContainText("تم استلام استفسارك لمراجعته من فريق رويال.");
    await receipt.getByRole("button", { name: "نسخ المرجع" }).click();
    await expect(receipt.locator("[data-copy-status=failed]")).toContainText("تعذر النسخ");
    expect(await page.evaluate(() => document.documentElement.dir)).toBe("rtl");
    await page.setViewportSize({ width: 375, height: 812 });
    const hero = (await page.locator(".page-hero").boundingBox())!;
    expect(hero.height).toBeLessThanOrEqual(200);
    expect(await overflow(page)).toBeLessThanOrEqual(0);
    await receipt.getByRole("button", { name: "إرسال استفسار آخر" }).click();
    await expect(page.locator("#enquiry-name")).toHaveValue("");
  });
});
