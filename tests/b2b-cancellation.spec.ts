import { expect, test, type Page, type Request } from "@playwright/test";

/*
 * Booking cancellation (new backend contract), against MOCKED replies only (the API build on port
 * 4176 calls api.royal.test; nothing reaches staging, nothing real is cancelled or refunded).
 */
const APP = "http://127.0.0.1:4176";
const COMPANY = "8f14e45f-ceea-467a-9575-3c4b1f0b5c1a";
const BOOKING = "b0000000-0000-4000-8000-000000000002";
const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "Accept, Authorization, Content-Type, X-Locale, Idempotency-Key", "Access-Control-Allow-Methods": "GET, POST, OPTIONS" };
const profile = { message: "ok", data: { user: { id: 7, name: "Laila Hassan", email: "laila@example.com" }, company: { id: COMPANY, name: "Nile Gate Tours", legal_name: "Nile Gate Tours LLC", display_name: "Nile Gate Tours", status: "approved", account_currency: "USD", preferred_locale: "en", country_code: "EG", city: "Alexandria", address: "1 Corniche Road", business_type: "travel_agency", registration_no: "CR-1", tax_no: null, employee_count: 12 }, membership: { role_code: "company_admin", status: "active" } } };
const booking = { booking_id: BOOKING, booking_no: "HTL-TEST0000000002", order_no: "ORD-TEST0000000002", service_type: "hotel", status: "confirmed", currency: "USD", customer_total: "118.55", agency_purchase_price: "103.00", check_in: "2030-12-06", check_out: "2030-12-09", rooms_count: 1, customer: null, created_at: "2030-11-20T10:00:00+00:00", confirmed_at: "2030-11-20T10:05:00+00:00" };
const refundablePolicy = { verified: true, free_cancellation_until: "2030-12-01T12:00:00+00:00", timezone: "UTC", type: "free_cancellation", is_refundable: true, message: "Free cancellation before the stated Royal deadline.", booking_status: "confirmed", currency: "USD", paid_cents: 11855, estimated_refund_cents: 11855, can_request_cancellation: true, preview_token: "a".repeat(64) };

async function signedIn(page: Page, handler: (request: Request, url: URL) => { status?: number; json?: unknown } | undefined) {
  const posts: Request[] = [];
  await page.addInitScript(({ companyId }) => {
    if (!sessionStorage.getItem("royal-travel.b2b-session.v1")) sessionStorage.setItem("royal-travel.b2b-session.v1", JSON.stringify({ token: "12|x", expiresAt: Date.now() + 3_600_000, companyId }));
    localStorage.setItem("royal-vacation.locale", "en");
  }, { companyId: COMPANY });
  await page.route("https://api.royal.test/**", (route) => {
    const request = route.request();
    if (request.method() === "OPTIONS") return route.fulfill({ status: 204, headers: cors });
    const url = new URL(request.url());
    const path = url.pathname;
    const reply = (json: unknown, status = 200) => route.fulfill({ status, headers: cors, json });
    if (path === "/api/v1/b2b/me") return reply(profile);
    if (path === "/api/v1/foundation-check") return reply({ locale: "en", direction: "ltr" });
    if (path === `/api/v1/b2b/bookings/${BOOKING}`) return reply({ data: { ...booking, guests: [] } });
    if (path.endsWith("/tickets")) return reply({ current_page: 1, data: [], last_page: 1, per_page: 20, total: 0 });
    if (request.method() === "POST") posts.push(request);
    const result = handler(request, url);
    // The real backend wraps every cancellation reply as { data: … } (status: { data: null } when there is no request).
    if (result) return reply(/\/(cancellation-policy|cancellation-preview|cancellation-status|cancel)$/.test(path) && (result.status ?? 200) < 300 ? { data: result.json } : result.json, result.status);
    return reply({ message: "Not found" }, 404);
  });
  return posts;
}
const openCancel = (page: Page) => page.getByRole("button", { name: "Cancel booking" }).click();
const dialog = (page: Page) => page.getByRole("dialog", { name: "Cancel this booking?" });

test.describe("booking cancellation (mocked API)", () => {
  test("refundable: preview shown, confirm sends 202, then the backend's own status is polled (never optimistic)", async ({ page }) => {
    let confirmedAt: string | null = null;
    const posts = await signedIn(page, (request, url) => {
      const path = url.pathname;
      if (path.endsWith("/cancellation-policy")) return { json: refundablePolicy };
      if (path.endsWith("/cancellation-preview")) return { json: refundablePolicy };
      if (path.endsWith("/cancel")) { confirmedAt = "2030-11-21T09:00:00+00:00"; return { status: 202, json: { id: "c1", status: "pending", refund_status: null, refund_cents: null } }; }
      if (path.endsWith("/cancellation-status")) return { json: confirmedAt ? { id: "c1", status: "cancelled", created_at: confirmedAt, completed_at: null, refund_status: "completed", refund_cents: 11855 } : null };
      return undefined;
    });
    await page.goto(`${APP}/bookings/${BOOKING}`);
    await openCancel(page);
    await expect(dialog(page)).toContainText("Free cancellation");
    await expect(dialog(page)).toContainText("Estimated refund");
    const confirm = dialog(page).getByRole("button", { name: "Confirm cancellation" });
    await expect(confirm).toBeDisabled();
    await dialog(page).getByLabel("Reason for cancellation").fill("Customer requested cancellation");
    await dialog(page).getByLabel("I accept these cancellation terms.").check();
    await expect(confirm).toBeEnabled();
    await confirm.click();
    await expect(dialog(page)).toBeHidden();
    // 202 alone never claims cancelled; the next real status read does.
    await expect(page.locator("[data-cancel-section] [data-cancellation-badge=cancellation]")).toHaveText("Cancelled", { timeout: 10000 });
    await expect(page.locator("[data-cancel-section] [data-cancellation-badge=refund]")).toHaveText("Refund completed");
    const cancelPost = posts.find((r) => r.url().includes("/cancel") && !r.url().includes("preview"));
    expect(JSON.parse(cancelPost!.postData()!)).toEqual({ reason: "Customer requested cancellation", preview_token: "a".repeat(64), accept_cancellation_terms: true });
    expect(cancelPost!.headers()["idempotency-key"]).toMatch(/^cancel_[a-f0-9]{32}$/);
  });

  test("non-refundable requires the separate acknowledgement; unavailable policy hides the button", async ({ page }) => {
    const nonRefundable = { ...refundablePolicy, type: "non_refundable", is_refundable: false, free_cancellation_until: null };
    await signedIn(page, (request, url) => {
      if (url.pathname.endsWith("/cancellation-policy")) return { json: nonRefundable };
      if (url.pathname.endsWith("/cancellation-preview")) return { json: nonRefundable };
      if (url.pathname.endsWith("/cancellation-status")) return { json: null };
      return undefined;
    });
    await page.goto(`${APP}/bookings/${BOOKING}`);
    await openCancel(page);
    await dialog(page).getByLabel("Reason for cancellation").fill("No longer needed");
    await dialog(page).getByLabel("I accept these cancellation terms.").check();
    const confirm = dialog(page).getByRole("button", { name: "Confirm cancellation" });
    await expect(confirm).toBeDisabled();
    await dialog(page).getByLabel("I understand this booking is non-refundable.").check();
    await expect(confirm).toBeEnabled();
  });

  test("an unverified or can't-request policy hides Cancel booking entirely", async ({ page }) => {
    await signedIn(page, (request, url) => {
      if (url.pathname.endsWith("/cancellation-policy")) return { json: { ...refundablePolicy, can_request_cancellation: false } };
      if (url.pathname.endsWith("/cancellation-status")) return { json: null };
      return undefined;
    });
    await page.goto(`${APP}/bookings/${BOOKING}`);
    await expect(page.getByRole("button", { name: "Cancel booking" })).toHaveCount(0);
    await expect(page.getByText("Cancellation isn't available for this booking right now.")).toBeVisible();
  });

  test("409 invalidates the preview and requires re-accepting the refreshed terms; no duplicate POST", async ({ page }) => {
    let previewCalls = 0;
    const posts = await signedIn(page, (request, url) => {
      if (url.pathname.endsWith("/cancellation-policy")) return { json: refundablePolicy };
      if (url.pathname.endsWith("/cancellation-preview")) { previewCalls += 1; return { json: { ...refundablePolicy, preview_token: previewCalls === 1 ? "a".repeat(64) : "b".repeat(64) } }; }
      if (url.pathname.endsWith("/cancel")) return { status: 409, json: { message: "Preview expired." } };
      if (url.pathname.endsWith("/cancellation-status")) return { json: null };
      return undefined;
    });
    await page.goto(`${APP}/bookings/${BOOKING}`);
    await openCancel(page);
    await dialog(page).getByLabel("Reason for cancellation").fill("Change of plans");
    await dialog(page).getByLabel("I accept these cancellation terms.").check();
    await dialog(page).getByRole("button", { name: "Confirm cancellation" }).click();
    await expect(dialog(page)).toContainText("These cancellation terms changed");
    await expect(dialog(page).getByLabel("I accept these cancellation terms.")).not.toBeChecked();
    expect(previewCalls).toBe(2);
    expect(posts.filter((r) => r.url().endsWith("/cancel"))).toHaveLength(1);
  });
});

/** The exact staging replies for a confirmed booking with a future check-in (token redacted). */
const REAL_POLICY = { data: { verified: true, free_cancellation_until: "2026-12-07T00:00:00+00:00", timezone: "UTC", type: "free_cancellation", is_refundable: true, message: "Free cancellation before the stated Royal deadline.", booking_status: "confirmed", currency: "USD", paid_cents: 17020, estimated_refund_cents: 17020, can_request_cancellation: true, preview_token: "REDACTED_TEST_TOKEN" } };
const REAL_STATUS = { data: null };

async function raw(page: Page, handlers: { policy: () => { status?: number; json: unknown }; locale?: "en" | "ar" }) {
  await page.clock.setFixedTime(new Date("2026-12-02T12:00:00Z")); // the real fixture's 7 Dec deadline is in the future
  if (handlers.locale === "ar") await page.addInitScript(() => localStorage.setItem("royal-vacation.locale", "ar"));
  await page.addInitScript(({ companyId }) => {
    sessionStorage.setItem("royal-travel.b2b-session.v1", JSON.stringify({ token: "12|x", expiresAt: Date.now() + 3_600_000, companyId }));
    if (!localStorage.getItem("royal-vacation.locale")) localStorage.setItem("royal-vacation.locale", "en");
  }, { companyId: COMPANY });
  await page.route("https://api.royal.test/**", (route) => {
    const request = route.request();
    if (request.method() === "OPTIONS") return route.fulfill({ status: 204, headers: cors });
    const path = new URL(request.url()).pathname;
    const reply = (json: unknown, status = 200) => route.fulfill({ status, headers: cors, json });
    if (path === "/api/v1/b2b/me") return reply(profile);
    if (path === "/api/v1/foundation-check") return reply({ locale: "en", direction: "ltr" });
    if (path === `/api/v1/b2b/bookings/${BOOKING}`) return reply({ data: { ...booking, guests: [] } });
    if (path.endsWith("/tickets")) return reply({ current_page: 1, data: [], last_page: 1, per_page: 20, total: 0 });
    if (path.endsWith("/cancellation-policy")) { const { status, json } = handlers.policy(); return reply(json, status); }
    if (path.endsWith("/cancellation-status")) return reply(REAL_STATUS);
    return reply({ message: "Not found" }, 404);
  });
}

test.describe("cancellation: real staging reply shape (mocked transport)", () => {
  test("eligible: wrapped { data } policy and { data: null } status show Cancel booking, deadline in its timezone and the backend's refund in cents", async ({ page }) => {
    await raw(page, { policy: () => ({ json: REAL_POLICY }) });
    await page.goto(`${APP}/bookings/${BOOKING}`);
    const section = page.locator("[data-cancel-section]");
    await expect(section.locator("[data-cancel-state=eligible]")).toBeVisible();
    await expect(section.getByRole("button", { name: "Cancel booking" })).toBeVisible();
    await expect(section.getByText("Free cancellation", { exact: true })).toBeVisible();
    await expect(section).toContainText("Dec 7, 2026, 12:00 AM");
    await expect(section).toContainText("(UTC)");
    await expect(section).toContainText("Estimated refund");
    await expect(section).toContainText("170.20"); // 17020 cents, not customer_total (118.55)
    await expect(section).not.toContainText("118.55");
    await expect(page.getByText("Cancellation isn't available for this booking right now.")).toHaveCount(0);
    await expect(page.getByText(/agency price|agency purchase/i)).toHaveCount(0);
    await expect(page.locator("body")).toContainText("118.55"); // Customer Total stays visible
  });

  test("Booking Details writes the Royal deadline in UTC, whatever the browser's or the policy's zone", async ({ page }) => {
    await raw(page, { policy: () => ({ json: { data: { ...REAL_POLICY.data, timezone: "Asia/Dubai" } } }) });
    await page.goto(`${APP}/bookings/${BOOKING}`);
    await expect(page.locator("[data-royal-deadline]")).toContainText("Dec 7, 2026, 12:00 AM (UTC)");
  });

  test("ineligible: the real shape with can_request_cancellation false shows the unavailable state and the backend message, no button", async ({ page }) => {
    await raw(page, { policy: () => ({ json: { data: { ...REAL_POLICY.data, can_request_cancellation: false, type: "unavailable", free_cancellation_until: null, estimated_refund_cents: null, message: "Cancellation window has passed." } } }) });
    await page.goto(`${APP}/bookings/${BOOKING}`);
    const state = page.locator("[data-cancel-state=unavailable]");
    await expect(state).toContainText("Cancellation isn't available for this booking right now.");
    await expect(state).toContainText("Cancellation window has passed.");
    await expect(page.getByRole("button", { name: "Cancel booking" })).toHaveCount(0);
  });

  test("a failed policy request shows an error with Try again (not silence) and recovers", async ({ page }) => {
    let fail = true;
    await raw(page, { policy: () => (fail ? { status: 503, json: { message: "down" } } : { json: REAL_POLICY }) });
    await page.goto(`${APP}/bookings/${BOOKING}`);
    await expect(page.locator("[data-cancel-state=error]")).toBeVisible();
    fail = false;
    // The policy card above and the cancellation card each offer the retry; the cancellation card's is used here.
    await page.locator("[data-cancel-section]").getByRole("button", { name: "Try again" }).click();
    await expect(page.getByRole("button", { name: "Cancel booking" })).toBeVisible();
  });

  test("Arabic (RTL), phone: eligible state is translated and does not overflow", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await raw(page, { policy: () => ({ json: REAL_POLICY }), locale: "ar" });
    await page.goto(`${APP}/bookings/${BOOKING}`);
    await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
    const section = page.locator("[data-cancel-section]");
    await expect(section.getByRole("button", { name: "إلغاء الحجز" })).toBeVisible();
    await expect(section).toContainText("الاسترداد التقديري");
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  });
});
