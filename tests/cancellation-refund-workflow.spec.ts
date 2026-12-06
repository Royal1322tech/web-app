import { expect, test, type Page, type Request } from "@playwright/test";

/*
 * The reviewed cancellation and refund workflow (backend PR #40, docs/b2b-cancellation-api.md at 8f83910),
 * against MOCKED replies only (port 4176 calls api.royal.test). Nothing real is cancelled or refunded.
 */
const APP = "http://127.0.0.1:4176";
const COMPANY = "8f14e45f-ceea-467a-9575-3c4b1f0b5c1a";
const BOOKING = "b0000000-0000-4000-8000-000000000002";
const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "Accept, Authorization, Content-Type, X-Locale, Idempotency-Key", "Access-Control-Allow-Methods": "GET, POST, OPTIONS" };
const profile = { message: "ok", data: { user: { id: 7, name: "Laila Hassan", email: "laila@example.com" }, company: { id: COMPANY, name: "Nile Gate Tours", status: "approved", account_currency: "USD", preferred_locale: "en", country_code: "EG" }, membership: { role_code: "company_admin", status: "active" } } };
const booking = (status = "confirmed") => ({ booking_id: BOOKING, booking_no: "HTL-TEST0000000002", order_no: "ORD-TEST0000000002", service_type: "hotel", status, currency: "USD", customer_total: "118.55", agency_purchase_price: "103.00", check_in: "2030-12-06", check_out: "2030-12-09", rooms_count: 1, customer: null, created_at: "2026-11-20T10:00:00+00:00", confirmed_at: "2026-11-20T10:05:00+00:00", guests: [] });
const policy = (extra: Record<string, unknown> = {}) => ({ verified: true, free_cancellation_until: "2030-11-01T00:00:00+00:00", timezone: "UTC", type: "free_cancellation", is_refundable: true, message: "Free cancellation through the stated deadline, subject to confirmation.", booking_status: "confirmed", currency: "USD", paid_cents: 10300, estimated_cancellation_charge_cents: 0, estimated_refund_cents: 10300, requires_admin_approval: false, can_request_cancellation: true, preview_token: "a".repeat(64), ...extra });
const request = (status: string, refund_status: string | null, extra: Record<string, unknown> = {}) => ({ id: "c1", status, type: "free_cancellation", currency: "USD", created_at: "2026-12-02T10:00:00+00:00", completed_at: null, free_cancellation_until: "2030-11-01T00:00:00+00:00", refund_status, refund_cents: null, estimated_charge_cents: null, estimated_refund_cents: null, approved_refund_cents: null, settled_refund_cents: null, refund_destination: "agency_wallet", ...extra });

interface Scenario { policy?: () => unknown; status?: () => unknown; preview?: () => { status?: number; json?: unknown }; cancel?: () => { status?: number; json: unknown }; locale?: "en" | "ar"; booking?: string }
async function mock(page: Page, scenario: Scenario = {}) {
  const calls = { cancel: [] as Request[], preview: 0, policy: 0, status: 0, other: [] as string[] };
  await page.addInitScript(({ companyId, locale }) => {
    sessionStorage.setItem("royal-travel.b2b-session.v1", JSON.stringify({ token: "12|x", expiresAt: Date.now() + 3_600_000, companyId }));
    localStorage.setItem("royal-vacation.locale", locale);
  }, { companyId: COMPANY, locale: scenario.locale ?? "en" });
  await page.route("https://api.royal.test/**", (route) => {
    const r = route.request();
    if (r.method() === "OPTIONS") return route.fulfill({ status: 204, headers: cors });
    const path = new URL(r.url()).pathname;
    const reply = (json: unknown, status = 200) => route.fulfill({ status, headers: cors, json });
    if (path === "/api/v1/b2b/me") return reply(profile);
    if (path === "/api/v1/foundation-check") return reply({ locale: "en", direction: "ltr" });
    if (path === `/api/v1/b2b/bookings/${BOOKING}`) return reply({ data: booking(scenario.booking) });
    if (path.endsWith("/tickets")) return reply({ current_page: 1, data: [], last_page: 1, per_page: 20, total: 0 });
    if (path.endsWith("/cancellation-policy")) { calls.policy += 1; return reply({ data: scenario.policy?.() ?? policy() }); }
    if (path.endsWith("/cancellation-status")) { calls.status += 1; return reply({ data: scenario.status?.() ?? null }); }
    if (path.endsWith("/cancellation-preview")) { calls.preview += 1; const p = scenario.preview?.(); return p?.status && p.status >= 300 ? reply(p.json ?? {}, p.status) : reply({ data: p?.json ?? scenario.policy?.() ?? policy() }); }
    if (path.endsWith("/cancel") && r.method() === "POST") { calls.cancel.push(r); const c = scenario.cancel?.() ?? { status: 202, json: request("pending_supplier", "pending") }; return c.status && c.status >= 300 ? reply(c.json, c.status) : reply({ data: c.json }, 202); }
    calls.other.push(`${r.method()} ${path}`);
    return reply({ message: "Not found" }, 404);
  });
  return calls;
}
const open = (page: Page) => page.goto(`${APP}/bookings/${BOOKING}`);
const card = (page: Page) => page.locator("[data-cancel-section]");
const dialog = (page: Page) => page.getByRole("dialog");
const badge = (page: Page, kind: "cancellation" | "refund") => card(page).locator(`[data-cancellation-badge=${kind}]`);

async function accept(page: Page, extra = false) {
  await dialog(page).getByLabel(/Reason for cancellation/).fill("Plans changed");
  await dialog(page).getByLabel("I accept these cancellation terms.").check();
  if (extra) await dialog(page).getByLabel("I understand this booking is non-refundable.").check();
}

test.describe("policy types", () => {
  test("free cancellation: Royal deadline, estimated charge and refund, no approval note", async ({ page }) => {
    await mock(page);
    await open(page);
    await expect(card(page)).toContainText("Free cancellation");
    await expect(card(page)).toContainText("Nov 1, 2030");
    await expect(card(page).locator("[data-estimated-charge]")).toContainText("USD 0.00");
    await expect(card(page)).toContainText("Estimated refund");
    await expect(card(page)).toContainText("103.00");
    await expect(card(page).locator("[data-requires-approval]")).toHaveCount(0);
    // Never a supplier deadline or internal figure.
    await expect(page.locator("main")).not.toContainText(/supplier deadline|supplier cost|commission|agency price/i);
  });

  test("partial refund: labelled as partial, with the approval note and unresolved estimates", async ({ page }) => {
    await mock(page, { policy: () => policy({ type: "partial_refund", free_cancellation_until: "2020-01-01T00:00:00+00:00", estimated_cancellation_charge_cents: null, estimated_refund_cents: null, requires_admin_approval: true, message: "A partial refund may apply. The agency wallet amount is subject to Royal review." }) });
    await open(page);
    await expect(card(page)).toContainText("Partial refund");
    await expect(card(page).locator("[data-requires-approval]")).toBeVisible();
    await expect(card(page).locator("[data-estimates-unresolved]")).toBeVisible();
    // A null estimate is unresolved, never zero.
    await expect(card(page)).not.toContainText("USD 0.00");
    await expect(card(page).locator("[data-estimated-charge], [data-estimated-refund]")).toHaveCount(0);
  });

  test("non-refundable needs the separate acknowledgement before submitting", async ({ page }) => {
    const calls = await mock(page, { policy: () => policy({ type: "non_refundable", is_refundable: false, free_cancellation_until: "2020-01-01T00:00:00+00:00", estimated_cancellation_charge_cents: null, estimated_refund_cents: null, requires_admin_approval: true }) });
    await open(page);
    await expect(card(page)).toContainText("Non-refundable");
    await card(page).getByRole("button", { name: "Cancel booking" }).click();
    await accept(page);
    const confirm = dialog(page).getByRole("button", { name: "Confirm cancellation" });
    await expect(confirm).toBeDisabled();
    await dialog(page).getByLabel("I understand this booking is non-refundable.").check();
    await expect(confirm).toBeEnabled();
    await confirm.click();
    await expect(dialog(page)).toBeHidden();
    expect(JSON.parse(calls.cancel[0].postData()!)).toMatchObject({ accept_cancellation_terms: true, accept_non_refundable: true, preview_token: "a".repeat(64) });
  });
});

test.describe("statuses stay independent, and nothing is completed early", () => {
  const cases: [string, string | null, Record<string, unknown>, string, string, RegExp | null][] = [
    ["pending Royal approval", "pending_admin", { refund_status: "pending" }, "Pending Royal approval", "Refund pending", /Waiting for Royal Vacation to review/],
    ["pending supplier confirmation", "pending_supplier", { refund_status: "pending" }, "Pending supplier confirmation", "Refund pending", /Waiting for the supplier to confirm/],
    ["refund under Royal review", "cancelled", { refund_status: "pending_review", estimated_refund_cents: 10300 }, "Cancelled", "Refund under Royal review", /Royal Vacation is reviewing the refund/],
    ["full refund approved (not yet credited)", "cancelled", { refund_status: "full_approved", approved_refund_cents: 10300, estimated_refund_cents: 10300 }, "Cancelled", "Full refund approved", /isn't credited until it shows as completed/],
    ["partial refund approved (not yet credited)", "cancelled", { refund_status: "partial_approved", approved_refund_cents: 5000, estimated_refund_cents: 10300 }, "Cancelled", "Partial refund approved", /isn't credited until it shows as completed/],
    ["refund processing", "cancelled", { refund_status: "processing", approved_refund_cents: 5000 }, "Cancelled", "Refund processing", /being credited to your company wallet/],
  ];
  for (const [name, status, extra, cancellation, refund, note] of cases) {
    test(`${name}`, async ({ page }) => {
      await mock(page, { status: () => request(status!, extra.refund_status as string, extra), booking: status === "cancelled" ? "cancelled" : "confirmed" });
      await open(page);
      await expect(badge(page, "cancellation")).toHaveText(cancellation);
      await expect(badge(page, "refund")).toHaveText(refund);
      await expect(card(page)).toContainText(note!);
      // Not settled: no "refunded" amount and no completed wording.
      await expect(card(page).locator("[data-amount=settled-refund]")).toHaveCount(0);
      await expect(card(page)).not.toContainText(/Refund completed|was credited/);
      await expect(card(page).locator("[data-booking-badge]")).toBeVisible();
    });
  }

  test("completed refund: estimated, approved and settled amounts are told apart, with the wallet destination", async ({ page }) => {
    await mock(page, { booking: "cancelled", status: () => request("cancelled", "completed", { estimated_charge_cents: 5300, estimated_refund_cents: 10300, approved_refund_cents: 5000, settled_refund_cents: 5000, refund_cents: 5000, completed_at: "2026-12-03T10:00:00+00:00" }) });
    await open(page);
    await expect(badge(page, "refund")).toHaveText("Refund completed");
    await expect(card(page).locator("[data-amount=estimated-charge]")).toContainText("53.00");
    await expect(card(page).locator("[data-amount=estimated-refund]")).toContainText("103.00");
    await expect(card(page).locator("[data-amount=approved-refund]")).toContainText("50.00");
    await expect(card(page).locator("[data-amount=settled-refund]")).toContainText("50.00");
    await expect(card(page)).toContainText("Company wallet");
    // Three different labels, one value each.
    await expect(card(page).locator("[data-amount=estimated-refund] dt")).toHaveText("Estimated refund");
    await expect(card(page).locator("[data-amount=approved-refund] dt")).toHaveText("Approved refund");
    await expect(card(page).locator("[data-amount=settled-refund] dt")).toHaveText("Refunded to wallet");
  });

  test("a settled amount without a completed refund status isn't shown as refunded", async ({ page }) => {
    await mock(page, { booking: "cancelled", status: () => request("cancelled", "processing", { approved_refund_cents: 5000, settled_refund_cents: 5000 }) });
    await open(page);
    await expect(card(page).locator("[data-amount=settled-refund]")).toHaveCount(0);
    await expect(card(page).locator("[data-amount=approved-refund]")).toContainText("50.00");
  });

  test("rejected cancellation and rejected refund are separate outcomes with support", async ({ page }) => {
    await mock(page, { status: () => request("rejected", "not_required") });
    await open(page);
    await expect(badge(page, "cancellation")).toHaveText("Cancellation rejected");
    await expect(card(page)).toContainText("Royal Vacation didn't approve this cancellation. The booking is unchanged.");
    await expect(card(page).getByRole("link", { name: /Get help|Contact/ })).toBeVisible();
    await page.unrouteAll();
    await mock(page, { booking: "cancelled", status: () => request("cancelled", "rejected") });
    await open(page);
    await expect(badge(page, "cancellation")).toHaveText("Cancelled");
    await expect(badge(page, "refund")).toHaveText("Refund rejected");
    await expect(card(page)).toContainText("Royal Vacation didn't approve a refund");
  });

  test("a failed refund doesn't read as completed", async ({ page }) => {
    await mock(page, { booking: "cancelled", status: () => request("cancelled", "failed", { approved_refund_cents: 5000 }) });
    await open(page);
    await expect(badge(page, "refund")).toHaveText("Refund failed");
    await expect(card(page)).toContainText("its refund didn't complete");
    await expect(card(page).locator("[data-amount=settled-refund]")).toHaveCount(0);
  });

  test("an unknown status never reads as success", async ({ page }) => {
    await mock(page, { status: () => request("some_new_state", "some_new_refund") });
    await open(page);
    await expect(badge(page, "cancellation")).toHaveAttribute("data-tone", "pending");
    await expect(badge(page, "refund")).toHaveAttribute("data-tone", "pending");
  });

  test("an earlier-workflow request still shows its single refund amount", async ({ page }) => {
    await mock(page, { booking: "cancelled", status: () => request("cancelled", "completed", { refund_cents: 17020, settled_refund_cents: 17020 }) });
    await open(page);
    await expect(card(page).locator("[data-amount=settled-refund]")).toContainText("170.20");
  });
});

test.describe("renewed acceptance", () => {
  test("changed terms: the card asks for acceptance, nothing is sent, and the same call completes it", async ({ page }) => {
    let state: unknown = request("awaiting_acceptance", "pending");
    const calls = await mock(page, {
      status: () => state,
      policy: () => policy({ type: "partial_refund", estimated_cancellation_charge_cents: null, estimated_refund_cents: null, requires_admin_approval: true, free_cancellation_until: "2020-01-01T00:00:00+00:00" }),
      cancel: () => { state = request("pending_admin", "pending"); return { status: 202, json: state }; },
    });
    await open(page);
    await expect(badge(page, "cancellation")).toHaveText("Updated terms need your acceptance");
    await expect(card(page).locator("[data-renewed-acceptance]")).toContainText("Nothing is sent to the supplier until you accept");
    // Waiting for the customer: no polling, no refund pill yet.
    await expect(badge(page, "refund")).toHaveCount(0);
    await card(page).getByRole("button", { name: "Review and accept the new terms" }).click();
    await expect(dialog(page).getByRole("heading", { name: "Accept the updated terms" })).toBeVisible();
    await expect(dialog(page)).toContainText("Partial refund");
    await accept(page);
    await dialog(page).getByRole("button", { name: "Confirm cancellation" }).click();
    await expect(dialog(page)).toBeHidden();
    expect(calls.cancel).toHaveLength(1);
    expect(calls.preview).toBe(1);
    await expect(badge(page, "cancellation")).toHaveText("Pending Royal approval", { timeout: 10000 });
  });

  test("409 on submit: terms are previewed again and the checkboxes are cleared for renewed acceptance", async ({ page }) => {
    let preview = policy();
    let attempts = 0;
    const calls = await mock(page, {
      preview: () => ({ json: preview }),
      cancel: () => { attempts += 1; return attempts === 1 ? { status: 409, json: { message: "Cancellation terms changed." } } : { status: 202, json: request("pending_admin", "pending") }; },
    });
    await open(page);
    await card(page).getByRole("button", { name: "Cancel booking" }).click();
    await accept(page);
    preview = policy({ type: "partial_refund", estimated_cancellation_charge_cents: null, estimated_refund_cents: null, requires_admin_approval: true, preview_token: "b".repeat(64) });
    await dialog(page).getByRole("button", { name: "Confirm cancellation" }).click();
    await expect(dialog(page).getByRole("alert").filter({ hasText: "terms changed" })).toBeVisible();
    await expect(dialog(page)).toContainText("Partial refund");
    await expect(dialog(page).getByLabel("I accept these cancellation terms.")).not.toBeChecked();
    await expect(dialog(page).getByRole("button", { name: "Confirm cancellation" })).toBeDisabled();
    await dialog(page).getByLabel("I accept these cancellation terms.").check();
    await dialog(page).getByRole("button", { name: "Confirm cancellation" }).click();
    await expect(dialog(page)).toBeHidden();
    expect(calls.cancel).toHaveLength(2);
    expect(JSON.parse(calls.cancel[1].postData()!).preview_token).toBe("b".repeat(64));
  });
});

test.describe("errors and duplicate submissions", () => {
  test("a double click sends one submission", async ({ page }) => {
    const calls = await mock(page, { cancel: () => ({ status: 202, json: request("pending_supplier", "pending") }) });
    await open(page);
    await card(page).getByRole("button", { name: "Cancel booking" }).click();
    await accept(page);
    await dialog(page).getByRole("button", { name: "Confirm cancellation" }).dblclick();
    await expect(dialog(page)).toBeHidden();
    expect(calls.cancel).toHaveLength(1);
  });

  for (const [status, message] of [[422, "Check the cancellation reason"], [403, "Your account can't cancel this booking."], [404, "This booking wasn't found"], [429, "Too many requests"]] as const) {
    test(`submit ${status} is explained and the dialog stays open`, async ({ page }) => {
      await mock(page, { cancel: () => ({ status, json: { message: "raw backend text" } }) });
      await open(page);
      await card(page).getByRole("button", { name: "Cancel booking" }).click();
      await accept(page);
      await dialog(page).getByRole("button", { name: "Confirm cancellation" }).click();
      await expect(dialog(page).getByRole("alert").filter({ hasText: message })).toBeVisible();
      await expect(dialog(page)).not.toContainText("raw backend text");
      await expect(dialog(page).getByLabel(/Reason for cancellation/)).toHaveValue("Plans changed");
    });
  }

  test("preview 503: the terms couldn't be verified, and it can be tried again", async ({ page }) => {
    let fail = true;
    await mock(page, { preview: () => (fail ? { status: 503, json: { message: "down" } } : {}) });
    await open(page);
    await card(page).getByRole("button", { name: "Cancel booking" }).click();
    await expect(dialog(page).getByRole("alert")).toContainText("couldn't be verified");
    await expect(dialog(page).getByRole("button", { name: "Confirm cancellation" })).toBeDisabled();
    fail = false;
    await dialog(page).getByRole("button", { name: "Try again" }).click();
    await expect(dialog(page).getByLabel("I accept these cancellation terms.")).toBeVisible();
  });
});

test.describe("invoice and layout", () => {
  const invoice = (cancellation: Record<string, unknown>) => ({ invoice_id: "i-1", invoice_no: "INV-1", issued_at: "2030-11-20T10:06:00+00:00", invoice_status: "issued", booking_id: BOOKING, booking_no: "HTL-TEST0000000002", booking_status: "cancelled", company_name: "Nile Gate Tours", customer_name: "Hana Adel", hotel_name: "Savoy", check_in: "2030-12-06", check_out: "2030-12-09", rooms_count: 1, nights: 3, currency: "USD", total: "118.55", items: [{ description: "Stay", amount: "118.55" }], cancellation: { status: "cancelled", customer_refund_amount: null, customer_cancellation_charge: null, ...cancellation } });
  async function invoicePage(page: Page, cancellation: Record<string, unknown>) {
    await page.addInitScript((companyId) => sessionStorage.setItem("royal-travel.b2b-session.v1", JSON.stringify({ token: "12|x", expiresAt: Date.now() + 3_600_000, companyId })), COMPANY);
    await page.route("https://api.royal.test/**", (route) => {
      const r = route.request();
      if (r.method() === "OPTIONS") return route.fulfill({ status: 204, headers: cors });
      const path = new URL(r.url()).pathname;
      const json = path === "/api/v1/b2b/me" ? profile : path.endsWith("/invoice") ? { data: invoice(cancellation) } : path === `/api/v1/b2b/bookings/${BOOKING}` ? { data: booking("cancelled") } : {};
      return route.fulfill({ headers: cors, json });
    });
    await page.goto(`${APP}/bookings/${BOOKING}/invoice`);
    await expect(page.locator("[data-invoice-cancellation]")).toBeVisible();
  }

  test("invoice: agency wallet refund data is never shown, even when the API sends it; customer amounts only when provided", async ({ page }) => {
    await invoicePage(page, { agency_wallet_refund_status: "completed", agency_wallet_refund_cents: 5000, customer_refund_amount: "40.00", customer_cancellation_charge: "78.55" });
    const section = page.locator("[data-invoice-cancellation]");
    await expect(section.locator("[data-cancellation-refund]")).toContainText("USD 40.00");
    await expect(section.locator("[data-cancellation-charge]")).toContainText("USD 78.55");
    await expect(page.locator("[data-invoice-total]")).toContainText("Original invoice total");
    await expect(page.locator("[data-invoice-total]")).toContainText("118.55");
    await expect(page.locator("[data-wallet-refund-status], [data-wallet-refund-settled]")).toHaveCount(0);
    await expect(page.locator("article.rv-invoice")).not.toContainText(/wallet|50\.00|refund completed|agency (wallet|price)/i);
    // Print shows the same document.
    await page.emulateMedia({ media: "print" });
    await expect(page.locator("article.rv-invoice")).not.toContainText(/wallet|50\.00/i);
  });

  test("invoice: without customer amounts they stay unconfirmed, never derived from the wallet refund", async ({ page }) => {
    await invoicePage(page, { agency_wallet_refund_status: "full_approved", agency_wallet_refund_cents: 10300 });
    const section = page.locator("[data-invoice-cancellation]");
    await expect(section.locator("[data-cancellation-refund]")).toContainText("Not confirmed");
    await expect(section.locator("[data-cancellation-charge]")).toContainText("Not confirmed");
    await expect(page.locator("article.rv-invoice")).not.toContainText(/103\.00|wallet/i);
  });

  test("invoice (backend PR #42 shape, no agency wallet fields): cancelled invoice keeps nulls and the original total in preview and print; confirmed has no cancellation section; no extra requests", async ({ page }) => {
    const seen: string[] = [];
    page.on("request", (r) => { const url = new URL(r.url()); if (url.hostname === "api.royal.test") seen.push(url.pathname); });
    await invoicePage(page, {});
    const section = page.locator("[data-invoice-cancellation]");
    for (const media of ["screen", "print"] as const) {
      await page.emulateMedia({ media });
      await expect(section.locator("[data-cancellation-charge]")).toContainText("Not confirmed");
      await expect(section.locator("[data-cancellation-refund]")).toContainText("Not confirmed");
      await expect(page.locator("[data-invoice-total]")).toContainText("Original invoice total");
      await expect(page.locator("[data-invoice-total]")).toContainText("118.55");
      await expect(page.locator("article.rv-invoice")).not.toContainText(/wallet|agency (wallet|price)/i);
    }
    await expect(section).not.toContainText("USD 0");
    // The invoice page reads the invoice and the booking only: no cancellation or refund requests.
    expect(seen.filter((path) => /cancellation|refund/.test(path))).toEqual([]);
    // A confirmed booking's invoice has no cancellation section.
    await page.unrouteAll();
    await page.route("https://api.royal.test/**", (route) => {
      const r = route.request();
      if (r.method() === "OPTIONS") return route.fulfill({ status: 204, headers: cors });
      const path = new URL(r.url()).pathname;
      const json = path === "/api/v1/b2b/me" ? profile : path.endsWith("/invoice") ? { data: { ...invoice({}), booking_status: "confirmed", cancellation: null } } : path === `/api/v1/b2b/bookings/${BOOKING}` ? { data: booking("confirmed") } : {};
      return route.fulfill({ headers: cors, json });
    });
    await page.goto(`${APP}/bookings/${BOOKING}/invoice`);
    await expect(page.locator("[data-invoice-total]")).toContainText("Invoice total".replace("Invoice total", "Total"));
    await expect(page.locator("[data-invoice-cancellation]")).toHaveCount(0);
  });

  for (const locale of ["en", "ar"] as const) test(`${locale}: the cancellation card fits every width`, async ({ page }) => {
    test.setTimeout(90_000);
    await mock(page, { locale, booking: "cancelled", status: () => request("cancelled", "completed", { estimated_charge_cents: 5300, estimated_refund_cents: 10300, approved_refund_cents: 5000, settled_refund_cents: 5000 }) });
    await open(page);
    await expect(page.locator("html")).toHaveAttribute("dir", locale === "ar" ? "rtl" : "ltr");
    await expect(card(page).locator("[data-amount=settled-refund]")).toBeVisible();
    for (const [width, height] of [[320, 700], [390, 844], [768, 1024], [1440, 900], [1920, 1080]]) {
      await page.setViewportSize({ width, height });
      expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), `${width}px`).toBeLessThanOrEqual(0);
    }
  });
});

test.describe("My Bookings", () => {
  test("the list makes no cancellation or refund requests; those statuses live in Booking Details", async ({ page }) => {
    const seen: string[] = [];
    await page.addInitScript((companyId) => sessionStorage.setItem("royal-travel.b2b-session.v1", JSON.stringify({ token: "12|x", expiresAt: Date.now() + 3_600_000, companyId })), COMPANY);
    await page.route("https://api.royal.test/**", (route) => {
      const r = route.request();
      if (r.method() === "OPTIONS") return route.fulfill({ status: 204, headers: cors });
      const path = new URL(r.url()).pathname;
      seen.push(path);
      const rows = [booking("cancelled"), { ...booking(), booking_id: "b0000000-0000-4000-8000-000000000003", booking_no: "HTL-TEST0000000003" }];
      const json = path === "/api/v1/b2b/me" ? profile : path.endsWith("/my-bookings") ? { current_page: 1, data: rows, last_page: 1, per_page: 20, total: 2 } : {};
      return route.fulfill({ headers: cors, json });
    });
    await page.goto(`${APP}/bookings`);
    await expect(page.locator("[data-bookings-state=list] li")).toHaveCount(2);
    await expect(page.locator("[data-bookings-state=list]")).not.toContainText(/refund|Pending Royal approval|Updated terms/i);
    await page.waitForLoadState("networkidle");
    expect(seen.filter((path) => /cancellation|refund/.test(path))).toEqual([]);
    expect(seen.filter((path) => path.endsWith("/my-bookings"))).toHaveLength(1);
  });
});
