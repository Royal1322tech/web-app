import { expect, test, type Page, type Request } from "@playwright/test";

/*
 * One cancellation policy across booking step 3, the stay summary, the acknowledgement, payment and
 * the voucher. MOCKED replies only (port 4176 calls api.royal.test); nothing is booked or charged.
 */
const APP = "http://127.0.0.1:4176";
const COMPANY = "8f14e45f-ceea-467a-9575-3c4b1f0b5c1a";
const BOOKING = "b6f0c1d2-0000-4000-8000-000000000001";
const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "Accept, Authorization, Content-Type, X-Locale, Idempotency-Key", "Access-Control-Allow-Methods": "GET, POST, OPTIONS" };
const profile = { message: "ok", data: { user: { id: 7, name: "Laila Hassan", email: "laila@example.com" }, company: { id: COMPANY, name: "Nile Gate Tours", legal_name: "Nile Gate Tours LLC", display_name: "Nile Gate Tours", status: "approved", account_currency: "USD", preferred_locale: "en", country_code: "EG", city: "Alexandria", address: "1 Corniche Road", business_type: "travel_agency", registration_no: "CR-1", tax_no: null, employee_count: 12 }, membership: { role_code: "company_admin", status: "active" } } };
const price = { verified: true, selling_price: "108.15", agency_purchase_price: "103.00", currency: "USD", price_on_request: false };
const customers = { current_page: 1, data: [{ id: "9a1b2c3d-4e5f-4a6b-8c7d-0e1f2a3b4c5d", first_name: "Nour", last_name: "Adel", email: "nour@example.test", phone: null, created_at: "2030-11-01T10:00:00+00:00", updated_at: "2030-11-01T10:00:00+00:00" }], last_page: 1, per_page: 20, total: 1 };
const policy = (extra: Record<string, unknown> = {}) => ({ verified: true, free_cancellation_until: "2030-12-05T20:00:00+00:00", timezone: "Asia/Dubai", type: "free_cancellation", is_refundable: true, message: null, booking_status: null, currency: "USD", paid_cents: null, estimated_refund_cents: null, can_request_cancellation: false, preview_token: null, ...extra });
const roomsUrl = `${APP}/hotels/rooms/8675779?${new URLSearchParams({ destination: "dubai", nationality: "EG", checkIn: "2030-12-10", checkOut: "2030-12-12", rooms: JSON.stringify([{ adults: 1, childAges: [] }]) })}`;
const START = new Date("2030-11-01T10:00:00Z");

interface Scenario { extraRates?: unknown[]; ratePolicy?: unknown; prebookPolicy?: () => unknown; locale?: "en" | "ar"; expiresIn?: number; voucher?: () => { status?: number; json: unknown } }

async function mock(page: Page, scenario: Scenario = {}) {
  const calls: { path: string; request: Request }[] = [];
  await page.clock.install({ time: START });
  await page.addInitScript(({ companyId, locale }) => {
    if (!sessionStorage.getItem("royal-travel.b2b-session.v1")) sessionStorage.setItem("royal-travel.b2b-session.v1", JSON.stringify({ token: "12|x", expiresAt: Date.now() + 36_000_000, companyId }));
    localStorage.setItem("royal-vacation.locale", locale);
  }, { companyId: COMPANY, locale: scenario.locale ?? "en" });
  await page.route("https://api.royal.test/**", (route) => {
    const request = route.request();
    if (request.method() === "OPTIONS") return route.fulfill({ status: 204, headers: cors });
    const path = new URL(request.url()).pathname;
    calls.push({ path, request });
    const reply = (json: unknown, status = 200) => route.fulfill({ status, headers: cors, json });
    if (path === "/api/v1/b2b/me") return reply(profile);
    if (path === "/api/v1/foundation-check") return reply({ locale: "en", direction: "ltr" });
    if (path.endsWith("/rooms")) return reply({ hotel_hid: 8675779, rooms_token: "a".repeat(48), expires_in_seconds: 900, total: 1, rooms: [...(scenario.extraRates ?? []), { rate_index: 0, room_name: "Test Room", bedding_type: "double", meal_name: "breakfast", has_breakfast: true, price, selectable: true, booking_enabled: false, cancellation_policy: scenario.ratePolicy ?? null }] });
    if (path.endsWith("/rooms/select")) return reply({ selection_token: "b".repeat(48), expires_in_seconds: 600, room_name: "Test Room", price, next_step: "prebook" });
    if (path.endsWith("/rooms/prebook")) return reply({ status: "rechecked", review_token: "c".repeat(48), expires_in_seconds: scenario.expiresIn ?? 600, price_changed: false, review_required: true, room_name: "Test Room", price, booking_enabled: false, cancellation_policy: scenario.prebookPolicy?.() ?? null });
    if (path === "/api/v1/b2b/customers") return reply(customers);
    if (path === `/api/v1/b2b/bookings/${BOOKING}`) return reply({ data: { booking_id: BOOKING, booking_no: "HTL-TEST0000000001", order_no: "ORD-TEST0000000001", service_type: "hotel", status: "confirmed", currency: "USD", customer_total: "118.55", check_in: "2030-12-10", check_out: "2030-12-12", rooms_count: 1, confirmed_at: "2030-11-01T09:00:00+00:00", guests: [{ first_name: "Hana", last_name: "Adel", guest_type: "adult", is_lead: true }] } });
    if (path.endsWith("/cancellation-policy")) { const r = scenario.voucher?.() ?? { json: { data: policy() } }; return reply(r.json, r.status ?? 200); }
    return reply({ message: "Not found" }, 404);
  });
  return calls;
}

const card = (page: Page) => page.locator("[data-booking-step=policy] [data-policy]");
const ack = (page: Page) => page.locator("[data-policy-acknowledgement] input[type=checkbox]");
const sidebar = (page: Page) => page.locator("[data-sidebar-policy]");
const toPaymentButton = (page: Page) => page.getByRole("button", { name: "Continue to Payment Details" });

async function toPolicy(page: Page) {
  await page.goto(roomsUrl);
  await page.getByRole("button", { name: /^(Select room|اختيار الغرفة)$/ }).click();
  await page.getByRole("button", { name: /^(Continue to guest details|المتابعة إلى بيانات الضيوف)$/ }).click();
  await page.locator("[data-customer-picker]").getByRole("radio", { name: "Nour Adel" }).check();
  await page.locator("[data-draft-contact] input[type=tel]").fill("+201000000001");
  const row = page.locator("[data-guest]").first();
  await row.locator("input:not([type=radio])").nth(0).fill("Laila");
  await row.locator("input:not([type=radio])").nth(1).fill("Hassan");
  await page.getByRole("button", { name: /^(Continue to cancellation policy|المتابعة إلى سياسة الإلغاء)$/ }).click();
}

test.describe("booking step 3", () => {
  test("a verified free policy from the price check reads the same everywhere, in its timezone, with no booking call", async ({ page }) => {
    const calls = await mock(page, { prebookPolicy: () => policy() });
    await toPolicy(page);
    await expect(card(page)).toHaveAttribute("data-policy-kind", "free");
    // 20:00 UTC is 00:00 the next day in Dubai: the backend's instant, with nothing subtracted.
    await expect(card(page).locator("[data-policy-deadline]")).toContainText("Dec 6, 2030");
    await expect(card(page).locator("[data-policy-deadline]")).toContainText("Asia/Dubai");
    await expect(sidebar(page)).toContainText("Free cancellation");
    await expect(sidebar(page)).toContainText("Dec 6, 2030");
    await expect(page.locator("[data-policy-acknowledgement]")).toContainText("free cancellation until Dec 6, 2030");
    await expect(page.locator("[data-booking-stage]")).not.toContainText(/Not provided|none were supplied|103\.00/);
    // Simplified step: no Hotel Norms / Terms & Conditions cards, no "share these terms" note or contact link.
    await expect(page.locator("[data-stay-terms]")).toHaveCount(0);
    await expect(page.locator("[data-booking-step=policy]")).not.toContainText(/Hotel Norms|Terms & Conditions|Share these terms/);
    await expect(page.locator("[data-policy-acknowledgement]").getByRole("link", { name: "Contact Royal Vacation" })).toHaveCount(0);
    await expect(toPaymentButton(page)).toBeDisabled();
    await ack(page).check();
    await toPaymentButton(page).click();
    await expect(page.locator("[data-payment-policy]")).toContainText("Dec 6, 2030");
    expect(calls.filter((call) => call.path.includes("/bookings"))).toHaveLength(0);
  });

  test("no estimated refund amount on any pre-confirmation stage, even when the reply carries one", async ({ page }) => {
    const withRefund = policy({ estimated_refund_cents: 9999, paid_cents: 10300 });
    await mock(page, { ratePolicy: withRefund, prebookPolicy: () => withRefund });
    const clean = async () => expect(page.locator("main")).not.toContainText(/99\.99|103\.00|Estimated refund/i);
    await page.goto(roomsUrl);
    await expect(page.locator("[data-rate-index] [data-policy-kind=free]")).toBeVisible();
    await clean();
    await page.getByRole("button", { name: "Select room" }).click();
    await clean();
    await page.getByRole("button", { name: "Continue to guest details" }).click();
    await page.locator("[data-customer-picker]").getByRole("radio", { name: "Nour Adel" }).check();
    await page.locator("[data-draft-contact] input[type=tel]").fill("+201000000001");
    const row = page.locator("[data-guest]").first();
    await row.locator("input:not([type=radio])").nth(0).fill("Laila");
    await row.locator("input:not([type=radio])").nth(1).fill("Hassan");
    await page.getByRole("button", { name: "Continue to cancellation policy" }).click();
    await expect(card(page).locator("[data-policy-deadline]")).toContainText("Dec 6, 2030");
    await clean();
    await ack(page).check();
    await toPaymentButton(page).click();
    await expect(page.locator("[data-payment-policy]")).toContainText("Dec 6, 2030");
    await clean();
  });

  const cases: [string, Scenario, string, RegExp, RegExp][] = [
    ["non-refundable, from the selected rate", { ratePolicy: policy({ type: "non_refundable", is_refundable: false, free_cancellation_until: null }) }, "non_refundable", /Non-refundable/, /this rate is non-refundable/],
    ["expired free deadline", { prebookPolicy: () => policy({ free_cancellation_until: "2030-10-01T00:00:00+00:00" }) }, "free_expired", /Free cancellation ended/, /period has ended and charges may apply/],
    ["a type the contract doesn't define", { prebookPolicy: () => policy({ type: "partial_charge", is_refundable: true, free_cancellation_until: null, message: "A charge applies to late changes." }) }, "conditional", /conditions apply/i, /cancellation conditions apply/],
    ["an unverified price-check policy", { prebookPolicy: () => policy({ verified: false }) }, "unavailable", /Not supplied/, /no cancellation terms were supplied/],
    ["no policy at all", {}, "unavailable", /Not supplied/, /no cancellation terms were supplied/],
  ];
  for (const [name, scenario, kind, summary, words] of cases) {
    test(name, async ({ page }) => {
      await mock(page, scenario);
      await toPolicy(page);
      await expect(card(page)).toHaveAttribute("data-policy-kind", kind);
      await expect(sidebar(page)).toContainText(summary);
      await expect(page.locator("[data-policy-acknowledgement]")).toContainText(words);
      await expect(toPaymentButton(page)).toBeDisabled();
    });
  }

  test("terms that change (the deadline passes) clear the acknowledgement and return from payment", async ({ page }) => {
    await mock(page, { prebookPolicy: () => policy({ free_cancellation_until: "2030-11-01T10:03:00+00:00" }) });
    await toPolicy(page);
    await ack(page).check();
    await toPaymentButton(page).click();
    await expect(page.locator("[data-booking-step=payment]")).toBeVisible();
    await page.clock.fastForward("04:00");
    await expect(card(page)).toHaveAttribute("data-policy-kind", "free_expired");
    await expect(ack(page)).not.toBeChecked();
    await expect(toPaymentButton(page)).toBeDisabled();
    await expect(page.getByRole("list", { name: "Booking progress" }).getByRole("button", { name: /Payment Details/ })).toHaveCount(0);
  });

  test("another price check starts unacknowledged, and an expired price check blocks continuing", async ({ page }) => {
    let refundable = true;
    await mock(page, { expiresIn: 300, prebookPolicy: () => (refundable ? policy() : policy({ type: "non_refundable", is_refundable: false })) });
    await toPolicy(page);
    await ack(page).check();
    await expect(toPaymentButton(page)).toBeEnabled();
    await page.clock.fastForward("06:00");
    await expect(toPaymentButton(page)).toBeDisabled();
    await expect(page.locator("[data-rooms-state=review-expired]")).toContainText("This price check has expired");
    refundable = false;
    await page.getByRole("button", { name: "Refresh rates" }).click();
    await page.getByRole("button", { name: "Select room" }).click();
    await page.getByRole("button", { name: "Continue to guest details" }).click();
    await expect(sidebar(page)).toContainText("Non-refundable");
  });

  for (const locale of ["en", "ar"] as const) {
    test(`${locale}: stepper colours, navy prices and no overflow`, async ({ page }) => {
      await mock(page, { locale, prebookPolicy: () => policy() });
      await page.goto(roomsUrl);
      await page.getByRole("button", { name: /^(Select room|اختيار الغرفة)$/ }).click();
      const steps = page.locator("[data-booking-stage] ol li");
      await expect(steps.nth(0).locator("span[aria-hidden]").first()).toHaveCSS("background-color", "rgb(14, 77, 146)");
      await expect(page.locator("[data-sidebar-price] dd")).toHaveCSS("color", "rgb(11, 37, 69)");
      await expect(page.locator("[data-sidebar-price] dd")).toHaveCSS("font-weight", "600");
      await expect(page.locator("[data-booking-step=summary] [data-price] strong")).toHaveCSS("color", "rgb(11, 37, 69)");
      await page.getByRole("button", { name: /^(Continue to guest details|المتابعة إلى بيانات الضيوف)$/ }).click();
      await expect(steps.nth(0).locator("span[aria-hidden]").first()).toHaveCSS("background-color", "rgb(18, 104, 77)");
      for (const [width, height] of [[320, 640], [390, 844], [844, 390], [768, 1024], [1280, 800], [1920, 1080]] as const) {
        await page.setViewportSize({ width, height });
        expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), `${width}`).toBeLessThanOrEqual(0);
      }
    });
  }
});

test.describe("booking step 3: redesigned policy card", () => {
  const timeline = (page: Page) => page.locator("[data-booking-step=policy] [data-policy-timeline]");

  test("free cancellation: date, time and zone are separate, a timeline follows the real dates, and days left are counted", async ({ page }) => {
    await mock(page, { prebookPolicy: () => policy({ free_cancellation_until: "2030-11-06T20:00:00+00:00" }) });
    await toPolicy(page);
    const deadline = card(page).locator("[data-policy-deadline]");
    await expect(deadline).toContainText("Free cancellation until");
    await expect(deadline).toContainText("Nov 7, 2030");
    await expect(deadline).toContainText("Asia/Dubai");
    await expect(deadline).toContainText(/12:00\sAM/);
    // 2030-11-01 10:00 → 2030-11-06 20:00 is five days and ten hours.
    await expect(card(page).locator("[data-policy-left]")).toHaveText("5 days left");
    await expect(timeline(page)).toBeVisible();
    await expect(timeline(page)).toContainText("Free cancellation");
    await expect(timeline(page)).toContainText("Charges may apply. None supplied.");
    await expect(timeline(page)).toContainText("Dec 10, 2030");
    // No fee, percentage or amount is invented.
    await expect(card(page)).not.toContainText(/%|\$|USD|refund of/i);
  });

  const noTimeline: [string, Scenario, string][] = [
    ["non-refundable", { ratePolicy: policy({ type: "non_refundable", is_refundable: false, free_cancellation_until: null }) }, "non_refundable"],
    ["partial refund", { prebookPolicy: () => policy({ type: "partial_refund", is_refundable: true, free_cancellation_until: null }) }, "partial_refund"],
    ["conditions that apply", { prebookPolicy: () => policy({ type: "partial_charge", is_refundable: true, free_cancellation_until: null }) }, "conditional"],
    ["missing terms", {}, "unavailable"],
  ];
  for (const [name, scenario, kind] of noTimeline) {
    test(`${name}: its own state, no timeline, and never worded as another state`, async ({ page }) => {
      await mock(page, scenario);
      await toPolicy(page);
      await expect(card(page)).toHaveAttribute("data-policy-kind", kind);
      await expect(timeline(page)).toHaveCount(0);
      await expect(card(page).locator("[data-policy-deadline]")).toHaveCount(0);
      if (kind === "unavailable") await expect(card(page)).toContainText("doesn't mean the rate is non-refundable");
      else await expect(card(page)).not.toContainText(/not supplied\b.*non-refundable|terms not supplied/i);
      if (kind !== "non_refundable") await expect(card(page)).not.toContainText(/^Non-refundable$/m);
    });
  }

  test("an expired free deadline is drawn as ended, with no days left", async ({ page }) => {
    await mock(page, { prebookPolicy: () => policy({ free_cancellation_until: "2030-10-01T00:00:00+00:00" }) });
    await toPolicy(page);
    await expect(card(page)).toHaveAttribute("data-policy-kind", "free_expired");
    await expect(card(page).locator("[data-policy-left]")).toHaveCount(0);
    await expect(timeline(page)).toHaveAttribute("data-expired", "true");
    await expect(timeline(page)).toContainText("Free period ended");
  });

  test("acceptance: a hint says why Continue is off, the tile reacts, and unticking turns it off again", async ({ page }) => {
    await mock(page, { prebookPolicy: () => policy() });
    await toPolicy(page);
    const tile = page.locator("[data-policy-acknowledgement]");
    await expect(page.locator("[data-ack-hint=required]")).toContainText("Tick the box");
    await expect(toPaymentButton(page)).toBeDisabled();
    await expect(tile).not.toHaveAttribute("data-checked", "true");
    await ack(page).check();
    await expect(tile).toHaveAttribute("data-checked", "true");
    await expect(page.locator("[data-ack-hint=ready]")).toBeVisible();
    await expect(toPaymentButton(page)).toBeEnabled();
    await ack(page).uncheck();
    await expect(toPaymentButton(page)).toBeDisabled();
    // The box is reachable and operable from the keyboard.
    await ack(page).focus();
    await page.keyboard.press("Space");
    await expect(ack(page)).toBeChecked();
    await expect(ack(page)).toHaveAttribute("aria-describedby", "step-policy-ack-hint");
  });

  test("the price countdown drains and turns amber in the last minute; the sidebar leads with the customer price", async ({ page }) => {
    await mock(page, { expiresIn: 300, prebookPolicy: () => policy() });
    await toPolicy(page);
    const timer = page.locator("[data-timer]");
    await expect(timer).toContainText("This price check is valid for");
    await expect(timer).not.toHaveAttribute("data-low", "true");
    const full = await timer.locator("i").evaluate((node) => (node as HTMLElement).style.width);
    await page.clock.runFor(120_000);
    const later = await timer.locator("i").evaluate((node) => (node as HTMLElement).style.width);
    expect(parseFloat(later)).toBeLessThan(parseFloat(full));
    await page.clock.runFor(150_000);
    await expect(timer).toHaveAttribute("data-low", "true");
    await expect(page.locator("[data-sidebar-price] dd")).toContainText("108.15");
    await expect(page.locator("[data-booking-summary]")).not.toContainText("103.00");
  });

  test("reduced motion: the card, timeline and stepper do not animate", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await mock(page, { prebookPolicy: () => policy() });
    await toPolicy(page);
    const names = await page.evaluate(() => ["[data-booking-step=policy] [data-policy]", "[data-policy-timeline] li span", "[data-booking-stage] ol li[data-state=current] span[aria-hidden]"].map((selector) => getComputedStyle(document.querySelector(selector)!).animationName));
    expect(names).toEqual(["none", "none", "none"]);
  });

  for (const locale of ["en", "ar"] as const) {
    test(`${locale}: the policy step fits at every width with nothing clipped or overlapping`, async ({ page }) => {
      await mock(page, { locale, prebookPolicy: () => policy() });
      await toPolicy(page);
      await ack(page).check();
      for (const width of [1920, 1440, 1280, 1024, 768, 390, 375, 320]) {
        await page.setViewportSize({ width, height: 900 });
        const over = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
        expect(over, `${width}`).toBeLessThanOrEqual(0);
        const boxes = await page.evaluate(() => ["[data-booking-step=policy] [data-policy]", "[data-policy-acknowledgement]"].map((selector) => { const r = document.querySelector(selector)!.getBoundingClientRect(); return { top: r.top, bottom: r.bottom, left: r.left, right: r.right }; }));
        expect(boxes[0].bottom, `${width}`).toBeLessThanOrEqual(boxes[1].top + 1);
        expect(boxes[1].right, `${width}`).toBeLessThanOrEqual(width);
        const clipped = await page.evaluate(() => [...document.querySelectorAll("[data-policy] *, [data-policy-acknowledgement] *")].filter((node) => { const r = node.getBoundingClientRect(); return r.width > 0 && (r.left < -1 || r.right > innerWidth + 1); }).length);
        expect(clipped, `${width}`).toBe(0);
      }
      if (locale === "ar") await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
    });
  }

  test("screenshots: the three policy states", async ({ browser }) => {
    const dir = process.env.POLICY_SHOTS;
    test.skip(!dir, "set POLICY_SHOTS to a folder to capture");
    test.setTimeout(300_000);
    const states: [string, Scenario][] = [
      ["free", { prebookPolicy: () => policy({ free_cancellation_until: "2030-11-06T20:00:00+00:00" }) }],
      ["non-refundable", { ratePolicy: policy({ type: "non_refundable", is_refundable: false, free_cancellation_until: null }) }],
      ["partial", { prebookPolicy: () => policy({ type: "partial_refund", is_refundable: true, free_cancellation_until: null, message: "Late changes are reviewed by Royal." }) }],
    ];
    for (const locale of ["en", "ar"] as const) {
      for (const [name, scenario] of states) {
        const context = await browser.newContext();
        const shot = await context.newPage();
        await mock(shot, { ...scenario, locale });
        await toPolicy(shot);
        await ack(shot).check();
        await shot.waitForTimeout(900);
        for (const width of [1440, 768, 390]) {
          await shot.setViewportSize({ width, height: 900 });
          await shot.waitForTimeout(300);
          await shot.screenshot({ path: `${dir}/${locale}/policy-${name}-${width}.png`, fullPage: true });
        }
        await context.close();
      }
    }
  });
});

test.describe("voucher cancellation policy", () => {
  const section = (page: Page) => page.locator("[data-voucher-policy]");
  const open = (page: Page) => page.goto(`${APP}/bookings/${BOOKING}/voucher`);

  test("direct navigation: the wrapped policy prints with its deadline, and no amounts, token or actions", async ({ page }) => {
    const calls = await mock(page, { voucher: () => ({ json: { data: policy({ estimated_refund_cents: 9999, paid_cents: 10300, can_request_cancellation: true, preview_token: "secret-preview-token" }) } }) });
    await open(page);
    await expect(section(page)).toHaveAttribute("data-voucher-policy", "free");
    // Only the heading and the backend's deadline, in its timezone (20:00 UTC is 00:00 the next day in Dubai; nothing subtracted).
    await expect(section(page).locator("[data-voucher-deadline]")).toHaveText("Dec 6, 2030, 12:00 AM (Asia/Dubai)");
    await expect(section(page)).toHaveText(/^Cancellation policyFree cancellation untilDec 6, 2030, 12:00\sAM \(Asia\/Dubai\)$/);
    await expect(section(page).getByRole("button")).toHaveCount(0);
    await expect(page.locator("[data-live-document=voucher]")).not.toContainText(/99\.99|103\.00|secret-preview-token|refund estimate|Estimated refund/i);
    await page.emulateMedia({ media: "print" });
    await expect(section(page)).toBeVisible();
    await expect(page.getByRole("heading", { name: "Accommodation Voucher" })).toBeVisible();
    await expect(page.locator("[data-live-document=voucher] article header")).toContainText("HTL-TEST0000000001");
    await expect(page.getByRole("button", { name: "Print" })).toBeHidden();
    expect(calls.filter((call) => call.path.endsWith("/cancellation-policy"))).toHaveLength(1);
    expect(calls.every((call) => call.request.method() === "GET")).toBe(true);
  });

  for (const [name, reply, kind, words] of [
    ["non-refundable", { json: { data: policy({ type: "non_refundable", is_refundable: false, free_cancellation_until: null }) } }, "non_refundable", /Non-refundable/],
    ["expired", { json: { data: policy({ free_cancellation_until: "2030-10-01T00:00:00+00:00" }) } }, "free_expired", /Free cancellation ended/],
    ["conditional", { json: { data: policy({ type: "partial", is_refundable: null, free_cancellation_until: null }) } }, "conditional", /Cancellation conditions apply/],
    ["partial refund", { json: { data: policy({ type: "partial_refund", is_refundable: true, free_cancellation_until: "2020-01-01T00:00:00+00:00" }) } }, "partial_refund", /Partial refund/],
    ["no policy (404)", { status: 404, json: { message: "none" } }, "unavailable", /Not supplied/],
    ["failure", { status: 503, json: { message: "down" } }, "error", /Couldn't be loaded/],
  ] as const) {
    test(`${name}: the voucher still renders`, async ({ page }) => {
      await mock(page, { voucher: () => reply });
      await open(page);
      await expect(section(page)).toHaveAttribute("data-voucher-policy", kind);
      await expect(section(page)).toContainText(words);
      // Without a free-cancellation deadline, no date is shown at all.
      if (kind === "free_expired") await expect(section(page).locator("[data-voucher-deadline]")).toHaveText("Oct 1, 2030, 4:00 AM (Asia/Dubai)");
      else {
        await expect(section(page)).not.toContainText(/20\d\d/);
        await expect(section(page).locator("p")).toHaveCount(1);
      }
      await expect(page.locator("[data-live-document=voucher]")).toContainText("HTL-TEST0000000001");
    });
  }

  test("Arabic RTL on a phone", async ({ page }) => {
    await mock(page, { locale: "ar" });
    await page.setViewportSize({ width: 320, height: 700 });
    await open(page);
    await expect(section(page)).toContainText("سياسة الإلغاء");
    await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
  });
});

test.describe("room rate cancellation labels", () => {
  const rate = (index: number, name: string, cancellation_policy: unknown) => ({ rate_index: index, room_name: name, bedding_type: "double", meal_name: "breakfast", has_breakfast: true, price, selectable: true, booking_enabled: false, cancellation_policy });
  const extraRates = [
    rate(1, "Deluxe King", policy({ free_cancellation_until: "2030-12-07T06:00:00+00:00", timezone: "UTC" })),
    rate(2, "Family Suite", policy({ type: "non_refundable", is_refundable: false, free_cancellation_until: null })),
    rate(3, "Classic Room", policy({ free_cancellation_until: "2030-10-01T06:00:00+00:00" })),
    rate(4, "Garden Room", policy({ free_cancellation_until: null })),
    rate(5, "Partial Room", policy({ type: "partial", is_refundable: true, free_cancellation_until: null })),
    rate(6, "Unknown Room", null),
    rate(7, "Reviewed Room", policy({ type: "partial_refund", is_refundable: true, free_cancellation_until: "2020-01-01T00:00:00+00:00" })),
  ];
  const label = (page: Page, index: number) => page.locator(`[data-rate-index='${index}'] [data-policy-kind]`);

  test("each rate shows its own verified deadline, in its timezone, and its real state otherwise", async ({ page }) => {
    await mock(page, { extraRates, ratePolicy: policy() });
    await page.goto(roomsUrl);
    // 20:00 UTC in Dubai is 6 Dec 00:00; the other rate's 06:00 UTC deadline stays 7 Dec. Nothing is subtracted.
    await expect(label(page, 0)).toHaveText("Free cancellation until 06 Dec 2030");
    await expect(label(page, 1)).toHaveText("Free cancellation until 07 Dec 2030");
    for (const index of [0, 1]) {
      await expect(label(page, index)).toHaveAttribute("data-tone", "positive");
      await expect(label(page, index).locator("svg")).toHaveCount(1);
    }
    await expect(label(page, 2)).toHaveText("Non-refundable");
    await expect(label(page, 2)).toHaveAttribute("data-tone", "negative");
    // An expired deadline is never shown as an active benefit.
    await expect(label(page, 3)).toHaveText("Free cancellation ended");
    await expect(label(page, 3)).toHaveAttribute("data-tone", "warning");
    await expect(label(page, 3)).not.toContainText("until");
    // A free policy without a deadline gets no invented date.
    await expect(label(page, 4)).toHaveText("Free cancellation");
    await expect(label(page, 5)).toHaveText("Refundable, conditions apply");
    await expect(label(page, 5)).toHaveAttribute("data-tone", "warning");
    // A rate without any policy gets no label (as before), never another rate's deadline.
    await expect(page.locator("[data-rate-index='6'] [data-policy-kind]")).toHaveCount(0);
    // Backend "partial_refund" (reviewed workflow): its own amber label, never free and never an amount.
    await expect(label(page, 7)).toHaveText("Partial refund");
    await expect(label(page, 7)).toHaveAttribute("data-tone", "warning");
    // Prices, room selection and Reduce Price are untouched.
    await expect(page.locator("[data-rate-index='1'] [data-price=confirmed]")).toContainText("USD 108.15");
    await expect(page.locator("[data-rate-index='1']").getByRole("button", { name: "Select room" })).toBeEnabled();
    await expect(page.locator("[data-rate-index='1']").getByRole("link", { name: /Reduce Price/ })).toBeVisible();
  });

  for (const locale of ["en", "ar"] as const) test(`${locale}: labels fit every width`, async ({ page }) => {
    await mock(page, { extraRates, ratePolicy: policy(), locale });
    await page.goto(roomsUrl);
    await expect(label(page, 1)).toContainText(locale === "ar" ? "إلغاء مجاني حتى" : "Free cancellation until");
    for (const [width, height] of [[320, 700], [390, 844], [768, 1024], [1024, 768], [1440, 900], [1920, 1080]]) {
      await page.setViewportSize({ width, height });
      expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), `${width}px`).toBeLessThanOrEqual(0);
      const box = (await label(page, 1).boundingBox())!;
      const card = (await page.locator("[data-rate-index='1']").boundingBox())!;
      expect(box.x).toBeGreaterThanOrEqual(card.x);
      expect(box.x + box.width).toBeLessThanOrEqual(card.x + card.width);
    }
  });
});
