import { expect, test, type Page, type Request } from "@playwright/test";

/*
 * Booking Details cancellation card, dialog, result and status refresh, against MOCKED replies only
 * (port 4176 calls api.royal.test). Nothing reaches staging; nothing real is cancelled or refunded.
 * Eligibility always comes from the mocked backend policy, never from the viewport or the creation date.
 */
const APP = "http://127.0.0.1:4176";
const COMPANY = "8f14e45f-ceea-467a-9575-3c4b1f0b5c1a";
const BOOKING = "b0000000-0000-4000-8000-000000000002";
const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "Accept, Authorization, Content-Type, X-Locale, Idempotency-Key", "Access-Control-Allow-Methods": "GET, POST, OPTIONS" };
const profile = { message: "ok", data: { user: { id: 7, name: "Laila Hassan", email: "laila@example.com" }, company: { id: COMPANY, name: "Nile Gate Tours", legal_name: "Nile Gate Tours LLC", display_name: "Nile Gate Tours", status: "approved", account_currency: "USD", preferred_locale: "en", country_code: "EG", city: "Alexandria", address: "1 Corniche Road", business_type: "travel_agency", registration_no: "CR-1", tax_no: null, employee_count: 12 }, membership: { role_code: "company_admin", status: "active" } } };
const bookingRecord = (status = "confirmed") => ({ booking_id: BOOKING, booking_no: "HTL-TEST0000000002", order_no: "ORD-TEST0000000002", service_type: "hotel", status, currency: "USD", customer_total: "118.55", agency_purchase_price: "103.00", check_in: "2030-12-06", check_out: "2030-12-09", rooms_count: 1, customer: null, created_at: "2030-11-20T10:00:00+00:00", confirmed_at: "2030-11-20T10:05:00+00:00", guests: [{ first_name: "Hana", last_name: "Adel", guest_type: "adult", is_lead: true, nationality_code: "EG" }] });
/** The exact staging policy for a confirmed booking with a future check-in (token redacted). */
const REAL_POLICY = { verified: true, free_cancellation_until: "2026-12-07T00:00:00+00:00", timezone: "UTC", type: "free_cancellation", is_refundable: true, message: "Free cancellation before the stated Royal deadline.", booking_status: "confirmed", currency: "USD", paid_cents: 17020, estimated_refund_cents: 17020, can_request_cancellation: true, preview_token: "t".repeat(64) };

interface Scenario {
  booking?: () => unknown;
  policy?: () => { status?: number; json: unknown };
  status?: () => { status?: number; json: unknown };
  cancel?: () => { status?: number; json: unknown };
  locale?: "en" | "ar";
}
async function mock(page: Page, scenario: Scenario) {
  await page.clock.setFixedTime(new Date("2026-12-02T12:00:00Z")); // the real fixture's 7 Dec deadline is in the future
  const calls = { booking: 0, policy: 0, status: 0, payment: 0, preview: 0, cancel: [] as Request[], other: [] as string[] };
  await page.addInitScript(({ companyId, locale }) => {
    sessionStorage.setItem("royal-travel.b2b-session.v1", JSON.stringify({ token: "12|x", expiresAt: Date.now() + 3_600_000, companyId }));
    localStorage.setItem("royal-vacation.locale", locale);
  }, { companyId: COMPANY, locale: scenario.locale ?? "en" });
  await page.route("https://api.royal.test/**", (route) => {
    const request = route.request();
    if (request.method() === "OPTIONS") return route.fulfill({ status: 204, headers: cors });
    const path = new URL(request.url()).pathname;
    const reply = (json: unknown, status = 200) => route.fulfill({ status, headers: cors, json });
    if (path === "/api/v1/b2b/me") return reply(profile);
    // Signed in, the header polls the unread notification count.
    if (path === "/api/v1/b2b/notifications/unread-count") return reply({ unread_count: 0 });
    if (path === "/api/v1/foundation-check") return reply({ locale: "en", direction: "ltr" });
    if (path === `/api/v1/b2b/bookings/${BOOKING}`) { calls.booking += 1; return reply({ data: scenario.booking?.() ?? bookingRecord() }); }
    if (path.endsWith("/tickets")) return reply({ current_page: 1, data: [], last_page: 1, per_page: 20, total: 0 });
    // Booking Details reads the booking's payment object (GET /status) for its payment card; this spec is about cancellation.
    if (path === `/api/v1/b2b/bookings/${BOOKING}/status`) { calls.payment += 1; const record = (scenario.booking?.() ?? bookingRecord()) as { status: string }; return reply({ booking_id: BOOKING, status: record.status, confirmation_state: null, confirmed_at: null }); }
    if (path.endsWith("/cancellation-policy")) { calls.policy += 1; const r = scenario.policy?.() ?? { json: REAL_POLICY }; return r.status && r.status >= 300 ? reply(r.json, r.status) : reply({ data: r.json }); }
    if (path.endsWith("/cancellation-status")) { calls.status += 1; const r = scenario.status?.() ?? { json: null }; return r.status && r.status >= 300 ? reply(r.json, r.status) : reply({ data: r.json }); }
    if (path.endsWith("/cancellation-preview")) { calls.preview += 1; return reply({ data: (scenario.policy?.().json ?? REAL_POLICY) }); }
    if (path.endsWith("/cancel") && request.method() === "POST") { calls.cancel.push(request); const r = scenario.cancel?.() ?? { status: 202, json: { id: "c1", status: "pending", refund_status: null, refund_cents: null } }; return reply(r.status && r.status >= 300 ? r.json : { data: r.json }, r.status ?? 202); }
    calls.other.push(`${request.method()} ${path}`);
    return reply({ message: "Not found" }, 404);
  });
  return calls;
}
const open = (page: Page) => page.goto(`${APP}/bookings/${BOOKING}`);
const card = (page: Page) => page.locator("[data-cancel-section]");
const state = (page: Page, name: string) => card(page).locator(`[data-cancel-state=${name}]`);
const noOverflow = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);
const VIEWPORTS = [{ width: 320, height: 640 }, { width: 390, height: 844 }, { width: 844, height: 390 }, { width: 768, height: 1024 }, { width: 1280, height: 800 }, { width: 1920, height: 1080 }];

test.describe("eligibility follows the backend policy, not the device", () => {
  test("eligible: the same card, terms and Cancel booking on every viewport, from a single policy request", async ({ page }) => {
    const calls = await mock(page, {});
    await open(page);
    await expect(state(page, "eligible")).toBeVisible();
    for (const size of VIEWPORTS) {
      await page.setViewportSize(size);
      await expect(card(page).getByRole("button", { name: "Cancel booking" })).toBeVisible();
      await expect(card(page)).toContainText("170.20");
      await expect(card(page)).toContainText("Dec 7, 2026, 12:00 AM");
      expect(await noOverflow(page)).toBe(true);
    }
    expect(calls.policy).toBe(1);
    expect(calls.other).toEqual([]); // no wallet, list or other request
  });

  test("unavailable: the same state and reason on every viewport; no Cancel booking is ever forced", async ({ page }) => {
    await mock(page, { policy: () => ({ json: { ...REAL_POLICY, can_request_cancellation: false, type: "unavailable", free_cancellation_until: null, estimated_refund_cents: null, message: "Cancellation window has passed." } }) });
    await open(page);
    for (const size of VIEWPORTS) {
      await page.setViewportSize(size);
      await expect(state(page, "unavailable")).toBeVisible();
      await expect(card(page).getByRole("button", { name: "Cancel booking" })).toHaveCount(0);
      await expect(state(page, "unavailable")).toContainText("Cancellation window has passed.");
      await expect(state(page, "unavailable").getByRole("link", { name: "Get help with this cancellation" })).toBeVisible();
    }
  });

  const reasons: Array<[string, () => { status?: number; json: unknown }, string, string?]> = [
    ["historical booking: the backend has no policy (404)", () => ({ status: 404, json: { message: "No policy" } }), "no_policy"],
    ["historical booking: the policy can't be produced (422)", () => ({ status: 422, json: { message: "Unprocessable" } }), "no_policy"],
    ["unverified policy", () => ({ json: { ...REAL_POLICY, verified: false, can_request_cancellation: false } }), "no_policy"],
    ["expired free-cancellation deadline", () => ({ json: { ...REAL_POLICY, free_cancellation_until: "2020-01-01T00:00:00+00:00", can_request_cancellation: false } }), "deadline_passed"],
    ["backend refuses without a stated reason", () => ({ json: { ...REAL_POLICY, can_request_cancellation: false, message: null } }), "not_permitted"],
    ["completed booking", () => ({ json: { ...REAL_POLICY, can_request_cancellation: false, booking_status: "completed" } }), "booking_closed"],
  ];
  for (const [name, policy, reason] of reasons) {
    test(`${name} → unavailable (${reason}) with support, not an error`, async ({ page }) => {
      await mock(page, { policy });
      await open(page);
      await expect(state(page, "unavailable")).toHaveAttribute("data-unavailable-reason", reason);
      await expect(card(page).getByRole("button", { name: "Cancel booking" })).toHaveCount(0);
      await expect(card(page).locator("[data-cancel-state=error]")).toHaveCount(0);
      await expect(state(page, "unavailable").getByRole("link", { name: "Get help with this cancellation" })).toBeVisible();
    });
  }

  test("a non-refundable policy the backend permits is cancellable (with the separate acknowledgement), not blocked", async ({ page }) => {
    await mock(page, { policy: () => ({ json: { ...REAL_POLICY, type: "non_refundable", is_refundable: false, free_cancellation_until: null, estimated_refund_cents: 0 } }) });
    await open(page);
    await expect(card(page).getByRole("button", { name: "Cancel booking" })).toBeVisible();
    await expect(card(page)).toContainText("Non-refundable");
    await card(page).getByRole("button", { name: "Cancel booking" }).click();
    await expect(page.getByLabel("I understand this booking is non-refundable.")).toBeVisible();
  });

  test("a failed policy request shows a retryable error", async ({ page }) => {
    let fail = true;
    await mock(page, { policy: () => (fail ? { status: 503, json: { message: "down" } } : { json: REAL_POLICY }) });
    await open(page);
    await expect(state(page, "error")).toBeVisible();
    fail = false;
    await card(page).getByRole("button", { name: "Try again" }).click();
    await expect(card(page).getByRole("button", { name: "Cancel booking" })).toBeVisible();
  });
});

test.describe("confirmation dialog", () => {
  for (const size of [{ width: 320, height: 568 }, { width: 390, height: 844 }, { width: 844, height: 390 }, { width: 1280, height: 800 }]) {
    test(`fits and stays operable at ${size.width}x${size.height}`, async ({ page }) => {
      await page.setViewportSize(size);
      await mock(page, {});
      await open(page);
      await card(page).getByRole("button", { name: "Cancel booking" }).click();
      const dialog = page.getByRole("dialog", { name: "Cancel this booking?" });
      await expect(dialog.getByLabel("Reason for cancellation")).toBeVisible();
      const box = (await dialog.boundingBox())!;
      expect(box.x).toBeGreaterThanOrEqual(0);
      expect(box.y).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width).toBeLessThanOrEqual(size.width + 0.5);
      expect(box.y + box.height).toBeLessThanOrEqual(size.height + 0.5);
      // Close, Keep booking and Confirm are always reachable inside the dialog; the estimated refund is highlighted.
      const close = (await dialog.getByRole("button", { name: "Close" }).boundingBox())!;
      expect(close.width).toBeGreaterThanOrEqual(44);
      await expect(dialog.locator("[data-estimated-refund]")).toContainText("170.20");
      await expect(dialog.getByRole("button", { name: "Keep booking" })).toBeInViewport();
      await expect(dialog.getByRole("button", { name: "Confirm cancellation" })).toBeInViewport();
      // The reason field and the acceptance checkbox don't touch.
      await dialog.getByLabel("Reason for cancellation").fill("x");
      await dialog.getByLabel("I accept these cancellation terms.").scrollIntoViewIfNeeded(); // the body scrolls inside the dialog
      const textarea = (await dialog.getByLabel("Reason for cancellation").boundingBox())!;
      const checkbox = (await dialog.getByLabel("I accept these cancellation terms.").boundingBox())!;
      expect(checkbox.y - (textarea.y + textarea.height)).toBeGreaterThanOrEqual(8);
      expect(await noOverflow(page)).toBe(true);
    });
  }

  test("keyboard: Escape closes and returns focus to Cancel booking; submit is validated and not duplicated", async ({ page }) => {
    let release: () => void = () => undefined;
    const gate = new Promise<void>((resolve) => { release = resolve; });
    const calls = await mock(page, {});
    await page.route("https://api.royal.test/api/v1/b2b/bookings/*/cancel", async (route) => { await gate; return route.fallback(); });
    await open(page);
    const trigger = card(page).getByRole("button", { name: "Cancel booking" });
    await trigger.click();
    const dialog = page.getByRole("dialog", { name: "Cancel this booking?" });
    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
    await expect(trigger).toBeFocused();

    await trigger.click();
    const confirm = dialog.getByRole("button", { name: "Confirm cancellation" });
    await expect(confirm).toBeDisabled();
    await expect(dialog).toContainText("To continue, add a reason, acceptance of the terms.");
    await dialog.getByLabel("Reason for cancellation").fill("Customer requested cancellation");
    await dialog.getByLabel("I accept these cancellation terms.").check();
    await expect(confirm).toBeEnabled();
    await confirm.click();
    await expect(dialog.getByRole("button", { name: "Cancelling…" })).toBeDisabled();
    await expect(dialog.getByRole("button", { name: "Keep booking" })).toBeDisabled();
    await page.keyboard.press("Escape"); // can't be dismissed mid-submission
    await expect(dialog).toBeVisible();
    release();
    await expect(dialog).toBeHidden();
    expect(calls.cancel).toHaveLength(1); // one submission only
    expect(calls.cancel[0].headers()["idempotency-key"]).toMatch(/^cancel_[a-f0-9]{32}$/);
  });
});

test.describe("after cancellation", () => {
  test("pending → the result card says it is waiting, no refresh buttons, then the booking is read again once settled", async ({ page }) => {
    let phase = 0; // 0 none, 1 pending, 2 settled
    const calls = await mock(page, {
      booking: () => bookingRecord(phase === 2 ? "cancelled" : "confirmed"),
      status: () => ({ json: phase === 0 ? null : phase === 1 ? { id: "c1", status: "pending", created_at: "2026-12-02T10:00:00+00:00", completed_at: null, refund_status: null, refund_cents: null } : { id: "c1", status: "cancelled", created_at: "2026-12-02T10:00:00+00:00", completed_at: "2026-12-02T10:01:00+00:00", refund_status: "completed", refund_cents: 17020 } }),
      cancel: () => { phase = 1; return { status: 202, json: { id: "c1", status: "pending", refund_status: null, refund_cents: null } }; },
    });
    await open(page);
    await expect(page.locator("[data-booking-status]")).toHaveText("Confirmed");
    await card(page).getByRole("button", { name: "Cancel booking" }).click();
    const dialog = page.getByRole("dialog", { name: "Cancel this booking?" });
    await dialog.getByLabel("Reason for cancellation").fill("Customer requested cancellation");
    await dialog.getByLabel("I accept these cancellation terms.").check();
    await dialog.getByRole("button", { name: "Confirm cancellation" }).click();
    await expect(card(page)).toContainText("Waiting for the supplier to confirm");
    await expect(card(page).locator("[data-cancellation-badge=cancellation]")).toHaveText("Pending supplier confirmation");
    await expect(page.getByRole("button", { name: "Refresh" })).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Modify booking" })).toHaveCount(0); // no longer applicable
    expect(calls.booking).toBe(1);

    phase = 2; // the backend settles; polling picks it up (7 s interval)
    await expect(card(page).locator("[data-cancellation-badge=refund]")).toHaveText("Refund completed", { timeout: 20000 });
    await expect(card(page)).not.toContainText("Waiting for the supplier");
    await expect(page.getByRole("button", { name: /Refresh|Check again/ })).toHaveCount(0); // terminal: nothing to refresh
    await expect(page.locator("[data-booking-status]")).toHaveText("Cancelled"); // the booking itself was read again
    expect(calls.booking).toBe(2);
    await expect(page.getByRole("link", { name: "View voucher" })).toHaveCount(0);
    await expect(page.getByRole("link", { name: "Report an issue" })).toBeVisible(); // support stays
    await expect(card(page)).toContainText("170.20");
    expect(calls.other).toEqual([]); // no wallet or list request; nothing optimistic
  });

  test("booking still Confirmed while the request is Cancelled: both are shown as the backend reports them; nothing is faked", async ({ page }) => {
    await mock(page, { status: () => ({ json: { id: "c1", status: "cancelled", created_at: "2026-12-02T10:00:00+00:00", completed_at: "2026-12-02T10:01:00+00:00", refund_status: "completed", refund_cents: 17020 } }) });
    await open(page);
    await expect(page.locator("[data-booking-status]")).toHaveText("Confirmed");
    await expect(page.locator("[data-booking-badge] ~ [data-cancellation-badge=cancellation]")).toHaveText("Cancelled");
    await expect(card(page).locator("[data-cancellation-badge=refund]")).toHaveText("Refund completed");
    await expect(page.getByRole("link", { name: "View voucher" })).toHaveCount(0);
    await expect(page.getByRole("link", { name: "View invoice" })).toBeVisible();
    await expect(page.getByRole("button", { name: /Refresh|Check again|Cancel booking/ })).toHaveCount(0);
  });

  test("a finished request on load doesn't re-read the booking", async ({ page }) => {
    const calls = await mock(page, { status: () => ({ json: { id: "c1", status: "cancelled", created_at: null, completed_at: null, refund_status: "not_required", refund_cents: null } }) });
    await open(page);
    await expect(card(page).locator("[data-cancellation-badge=cancellation]")).toHaveText("Cancelled");
    expect(calls.booking).toBe(1);
  });

  for (const [name, status, text] of [
    ["failed refund", { id: "c1", status: "cancelled", created_at: null, completed_at: null, refund_status: "failed", refund_cents: null }, "didn't complete"],
    ["failed cancellation", { id: "c1", status: "failed", created_at: null, completed_at: null, refund_status: null, refund_cents: null }, "didn't complete"],
    ["manual review", { id: "c1", status: "manual_review", created_at: null, completed_at: null, refund_status: null, refund_cents: null }, "reviewing this cancellation"],
  ] as const) {
    test(`${name} is final: explained with support, no polling controls`, async ({ page }) => {
      const calls = await mock(page, { status: () => ({ json: status }) });
      await open(page);
      await expect(card(page)).toContainText(text);
      await expect(card(page).getByRole("link", { name: "Get help with this cancellation" })).toBeVisible();
      await expect(page.getByRole("button", { name: /Refresh|Check again/ })).toHaveCount(0);
      expect(calls.booking).toBe(1);
    });
  }
});

test.describe("authoritative rules: expired deadline, failed request, independent states", () => {
  const request = (status: string, refund_status: string | null) => ({ id: "c1", status, created_at: "2026-12-02T10:00:00+00:00", completed_at: null, refund_status, refund_cents: null });

  test("an expired free-cancellation deadline does not block cancellation the backend still permits", async ({ page }) => {
    await mock(page, { policy: () => ({ json: { ...REAL_POLICY, free_cancellation_until: "2026-12-01T00:00:00+00:00", estimated_refund_cents: 5000 } }) });
    await open(page);
    await expect(state(page, "eligible")).toBeVisible();
    await expect(card(page).getByRole("button", { name: "Cancel booking" })).toBeEnabled();
    await expect(card(page)).toContainText("Free period ended");
    await expect(card(page).locator("[data-royal-deadline]")).toContainText("Royal cancellation deadline");
    await expect(card(page)).not.toContainText("Free until");
    await expect(card(page)).toContainText("50.00"); // only the backend's own amount
    await card(page).getByRole("button", { name: "Cancel booking" }).click();
    const dialog = page.getByRole("dialog", { name: "Cancel this booking?" });
    await expect(dialog).toContainText("Free period ended");
    await dialog.getByLabel("Reason for cancellation").fill("Customer requested cancellation");
    await dialog.getByLabel("I accept these cancellation terms.").check();
    await expect(dialog.getByRole("button", { name: "Confirm cancellation" })).toBeEnabled();
  });

  test("a failed cancellation request keeps every eligible action: voucher, invoice, Modify, support and Cancel again", async ({ page }) => {
    await mock(page, { status: () => ({ json: request("failed", null) }) });
    await open(page);
    await expect(card(page)).toContainText("This cancellation didn't complete. The booking is unchanged.");
    await expect(card(page).getByRole("button", { name: "Cancel booking" })).toBeVisible(); // the backend still permits it
    await expect(page.getByRole("link", { name: "View voucher" })).toBeVisible();
    await expect(page.getByRole("link", { name: "View invoice" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Modify booking" })).toBeVisible();
    await expect(page.getByRole("link", { name: "Report an issue" })).toBeVisible();
    await expect(page.getByRole("button", { name: /Refresh|Check again/ })).toHaveCount(0);
  });

  test("a failed request on a booking the backend no longer lets cancel offers no Cancel button", async ({ page }) => {
    await mock(page, { policy: () => ({ json: { ...REAL_POLICY, can_request_cancellation: false } }), status: () => ({ json: request("failed", null) }) });
    await open(page);
    await expect(card(page)).toContainText("This cancellation didn't complete");
    await expect(card(page).getByRole("button", { name: "Cancel booking" })).toHaveCount(0);
    await expect(page.getByRole("link", { name: "View voucher" })).toBeVisible();
  });

  test("cancellation and refund are independent: cancelled with a failed refund is cancelled (actions hidden) and says the refund failed", async ({ page }) => {
    const calls = await mock(page, { status: () => ({ json: request("cancelled", "failed") }) });
    await open(page);
    await expect(card(page).locator("[data-cancellation-badge=cancellation]")).toHaveText("Cancelled");
    await expect(card(page).locator("[data-cancellation-badge=refund]")).toHaveText("Refund failed");
    await expect(card(page)).toContainText("The booking is cancelled, but its refund didn't complete.");
    await expect(page.getByRole("link", { name: "View voucher" })).toHaveCount(0);
    await expect(page.getByRole("button", { name: /Modify booking|Cancel booking|Refresh|Check again/ })).toHaveCount(0);
    await expect(card(page).getByRole("link", { name: "Get help with this cancellation" })).toBeVisible();
    expect(calls.booking).toBe(1); // already final on load: no extra read
  });

  test("cancelled with the refund still pending keeps polling for the refund only", async ({ page }) => {
    await mock(page, { status: () => ({ json: request("cancelled", "pending") }) });
    await open(page);
    await expect(card(page).locator("[data-cancellation-badge=cancellation]")).toHaveText("Cancelled");
    // The supplier already confirmed the cancellation: only the refund is pending, and it is worded as a refund.
    await expect(card(page).locator("[data-cancellation-badge=refund]")).toHaveText("Refund pending");
    await expect(card(page)).toContainText("Waiting for the refund to complete");
    await expect(card(page)).not.toContainText("Waiting for the supplier to confirm");
  });
});

test.describe("layout and Arabic RTL", () => {
  test("Arabic: card, terms and dialog are right-to-left, translated and fit a phone", async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 740 });
    await mock(page, { locale: "ar" });
    await open(page);
    await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
    await expect(card(page).getByRole("button", { name: "إلغاء الحجز" })).toBeVisible();
    await expect(card(page)).toContainText("الاسترداد التقديري");
    await card(page).getByRole("button", { name: "إلغاء الحجز" }).click();
    const dialog = page.getByRole("dialog", { name: "إلغاء هذا الحجز؟" });
    await expect(dialog.getByLabel("سبب الإلغاء")).toBeVisible();
    await expect(dialog.getByRole("button", { name: "تأكيد الإلغاء" })).toBeInViewport();
    expect(await noOverflow(page)).toBe(true);
  });

  test("the page keeps a sensible order and no overflow across viewports (header, stay, cancellation, guests)", async ({ page }) => {
    await mock(page, {});
    await open(page);
    for (const size of VIEWPORTS) {
      await page.setViewportSize(size);
      expect(await noOverflow(page)).toBe(true);
      const y = async (selector: string) => (await page.locator(selector).first().boundingBox())!.y;
      expect(await y("header[aria-labelledby=booking-summary]")).toBeLessThan(await y("[data-cancel-section]"));
      if (size.width < 1024) {
        // One column: the hotel and stay come first (Booking Details redesign), then payment and policy, cancellation, guests.
        expect(await y("aside[aria-label='Your stay']")).toBeLessThan(await y("[data-cancel-section]"));
        expect(await y("[data-cancel-section]")).toBeLessThan(await y("#booking-guests"));
      }
      for (const button of await page.locator("[data-booking-actions] .button").all()) expect((await button.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    }
  });
});

test.describe("special requests on Booking Details (docs/b2b-special-requests.md)", () => {
  const request = (overrides: Record<string, unknown> = {}) => ({ text: "Quiet room\nlate arrival around 22:00.", delivery_status: "supplier_accepted", supplier_accepted_at: "2026-12-07 14:01:00+00", hotel_confirmed: false, follow_up: null, disclaimer_en: "x", disclaimer_ar: "x", ...overrides });
  const section = (page: Page) => page.locator("[data-special-requests-card]");

  test("null, missing or malformed special_requests: no section", async ({ page }) => {
    let value: unknown = null;
    await mock(page, { booking: () => ({ ...bookingRecord(), ...(value === undefined ? {} : { special_requests: value }) }) });
    for (const next of [null, undefined, { text: "  ", delivery_status: "saved" }, "text only", 42]) {
      value = next;
      await open(page);
      await expect(page.locator("[data-cancel-section]")).toBeVisible();
      await expect(section(page)).toHaveCount(0);
    }
  });

  test("text with line breaks, every delivery label, follow-up status, disclaimer; never a hotel confirmation", async ({ page }) => {
    const labels: Record<string, string> = { saved: "Saved with booking", submitted: "Sent to supplier", supplier_accepted: "Accepted by supplier", delivery_unknown: "Delivery not confirmed", unsupported: "Royal follow-up required" };
    let value: Record<string, unknown> = request();
    await mock(page, { booking: () => ({ ...bookingRecord(), special_requests: value }) });
    for (const [status, label] of Object.entries(labels)) {
      value = request({ delivery_status: status, follow_up: status === "delivery_unknown" ? { ticket_id: "44444444-4444-4444-8444-444444444444", status: "waiting_for_customer" } : null, internal_note: "OPS-ONLY secret", notification_state: "review" });
      await open(page);
      await expect(section(page).locator("[data-delivery-label]")).toHaveText(label);
      await expect(section(page).locator("[data-special-requests-text]")).toHaveText("Quiet room\nlate arrival around 22:00.");
      await expect(section(page).locator("[data-special-requests-disclaimer]")).toHaveText("Special requests are subject to availability and hotel confirmation.");
      await expect(section(page)).not.toContainText(/OPS-ONLY|review|hotel confirmed|fulfilled|confirmed by the hotel/i);
      if (status === "delivery_unknown") await expect(section(page).locator("[data-follow-up]")).toContainText("Waiting for customer");
      else await expect(section(page).locator("[data-follow-up]")).toHaveCount(0);
      if (status === "supplier_accepted") await expect(section(page).locator("[data-not-hotel-confirmation]")).toHaveText("The supplier received your request. This isn't a confirmation from the hotel.");
    }
    // Plain text: markup in the request is shown, never rendered.
    value = request({ text: "<b>bold</b> <img src=x onerror=alert(1)>" });
    await open(page);
    await expect(section(page).locator("[data-special-requests-text]")).toHaveText("<b>bold</b> <img src=x onerror=alert(1)>");
    await expect(section(page).locator("img, b")).toHaveCount(0);
  });

  for (const locale of ["en", "ar"] as const) test(`${locale}: every public follow-up label; unknown values are neutral; ticket IDs and hotel_confirmed never shown`, async ({ page }) => {
    const followUps: Record<string, [string, string]> = { open: ["Open", "مفتوح"], in_progress: ["In progress", "قيد المعالجة"], waiting_for_customer: ["Waiting for customer", "بانتظار العميل"], resolved: ["Resolved", "تم الحل"], closed: ["Closed", "مغلق"], escalated_internally: ["Status unavailable", "الحالة غير متاحة"] };
    let value: Record<string, unknown> = request();
    await mock(page, { locale, booking: () => ({ ...bookingRecord(), special_requests: value }) });
    for (const [status, labels] of Object.entries(followUps)) {
      value = request({ delivery_status: "unsupported", follow_up: { ticket_id: "OPS-TICKET-7f3a", status }, hotel_confirmed: true });
      await open(page);
      await expect(section(page).locator("[data-follow-up-label]")).toHaveText(labels[locale === "en" ? 0 : 1]);
      await expect(section(page)).not.toContainText("OPS-TICKET-7f3a");
    }
    // An unknown delivery status is neutral; supplier acceptance with hotel_confirmed: true is still not a hotel confirmation.
    value = request({ delivery_status: "hotel_done", hotel_confirmed: true });
    await open(page);
    await expect(section(page).locator("[data-delivery-label]")).toHaveText(locale === "en" ? "Status unavailable" : "الحالة غير متاحة");
    value = request({ delivery_status: "supplier_accepted", supplier_accepted_at: "2030-11-20T10:00:00Z", hotel_confirmed: true });
    await open(page);
    await expect(section(page)).not.toContainText(/hotel confirmed|confirmed by the hotel|أكد الفندق/i);
    await expect(section(page).locator("[data-not-hotel-confirmation]")).toBeVisible();
  });

  test("Arabic at 320px and 1280px: Arabic labels, RTL and no sideways scroll", async ({ page }) => {
    await mock(page, { locale: "ar", booking: () => ({ ...bookingRecord(), special_requests: request({ delivery_status: "unsupported", follow_up: { ticket_id: "t-1", status: "in_progress" } }) }) });
    for (const size of [{ width: 320, height: 640 }, { width: 1280, height: 800 }]) {
      await page.setViewportSize(size);
      await open(page);
      await expect(section(page).locator("[data-delivery-label]")).toHaveText("يحتاج متابعة رويال");
      await expect(section(page).locator("[data-special-requests-disclaimer]")).toHaveText("الطلبات الخاصة حسب التوافر وتخضع لتأكيد الفندق.");
      await expect(section(page).locator("[data-follow-up]")).toContainText("قيد المعالجة");
      expect(await noOverflow(page)).toBe(true);
    }
  });

  test("My Bookings makes no per-booking detail requests", async ({ page }) => {
    const calls = await mock(page, {});
    await page.goto(`${APP}/bookings`);
    await page.waitForLoadState("networkidle");
    expect(calls.booking).toBe(0);
  });
});

test.describe("Royal cancellation deadline", () => {
  const line = (page: Page) => card(page).locator("[data-royal-deadline]");
  // A supplier deadline is not part of the contract; if one ever arrived it must not be shown.
  const withSupplier = (extra: Record<string, unknown> = {}) => ({ json: { ...REAL_POLICY, supplier_cancellation_deadline: "2026-12-10T00:00:00+00:00", ...extra } });

  test("confirmed and refundable: shown once, in UTC, whatever the browser's zone", async ({ page }) => {
    await mock(page, { policy: () => withSupplier({ free_cancellation_until: "2026-12-07T02:00:00+04:00", timezone: "Asia/Dubai" }) });
    await open(page);
    await expect(line(page)).toContainText("Royal cancellation deadline");
    await expect(line(page)).toContainText("Dec 6, 2026, 10:00 PM (UTC)");
    await expect(card(page)).not.toContainText("Free until");
    await expect(card(page)).not.toContainText("Dec 10");
  });

  test("confirmed and non-refundable: the date only, with no free-cancellation claim", async ({ page }) => {
    await mock(page, { policy: () => withSupplier({ type: "non_refundable", is_refundable: false, estimated_refund_cents: 0, message: null }) });
    await open(page);
    await expect(line(page)).toContainText("Dec 7, 2026, 12:00 AM (UTC)");
    await expect(card(page)).toContainText("Non-refundable");
    await expect(card(page)).not.toContainText(/free/i);
  });

  for (const status of ["pending", "pending_supplier", "failed", "cancelled", "completed"]) {
    test(`${status} booking: not shown`, async ({ page }) => {
      await mock(page, { booking: () => bookingRecord(status), policy: () => withSupplier() });
      await open(page);
      await expect(card(page).locator("[data-cancel-state]").first()).toBeVisible();
      await expect(card(page).locator("[data-cancel-state=loading]")).toHaveCount(0);
      await expect(line(page)).toHaveCount(0);
    });
  }

  for (const [name, extra] of [
    ["missing", { free_cancellation_until: null }],
    ["unreadable", { free_cancellation_until: "soon" }],
    ["without an offset", { free_cancellation_until: "2026-12-07T00:00:00" }],
    ["from an unverified policy", { verified: false }],
  ] as const) {
    test(`deadline ${name}: nothing is made up`, async ({ page }) => {
      await mock(page, { policy: () => withSupplier(extra) });
      await open(page);
      await expect(card(page).locator("[data-cancel-state]").first()).toBeVisible();
      await expect(card(page).locator("[data-cancel-state=loading]")).toHaveCount(0);
      await expect(line(page)).toHaveCount(0);
    });
  }

  test("Arabic: localized label, right to left, no overflow on any size", async ({ page }) => {
    await mock(page, { locale: "ar" });
    await open(page);
    await expect(line(page)).toContainText("آخر موعد للإلغاء لدى رويال");
    await expect(line(page)).toContainText("(UTC)");
    await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
    for (const size of VIEWPORTS) {
      await page.setViewportSize(size);
      expect(await noOverflow(page), `${size.width}`).toBe(true);
    }
  });
});
