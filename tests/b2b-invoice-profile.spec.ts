import { readFileSync } from "node:fs";
import { expect, test, type Page, type Route } from "@playwright/test";

/*
 * Issued invoices (with the PDF download), profile editing and loyalty points against MOCKED replies
 * (the API build on port 4176 calls api.royal.test only). Nothing here reaches a real backend.
 */
const APP = "http://127.0.0.1:4176";
const COMPANY = "8f14e45f-ceea-467a-9575-3c4b1f0b5c1a";
const B = "b0000000-0000-4000-8000-000000000002";
const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "Accept, Authorization, Content-Type, X-Locale", "Access-Control-Allow-Methods": "GET, PATCH, OPTIONS" };
const PDF = Buffer.from("%PDF-1.4\n% mocked invoice\n%%EOF\n");

const company = { id: COMPANY, name: "Nile Gate Tours", legal_name: "Nile Gate Tours LLC", display_name: "Nile Gate", status: "approved", account_currency: "USD", preferred_locale: "en", country_code: "EG", city: "Alexandria", address: "1 Corniche Road", business_type: "travel_agency", registration_no: "CR-1", tax_no: null, employee_count: 12 };
const me = (role: string) => ({ message: "ok", data: { user: { id: 7, name: "Laila Hassan", email: "laila@example.com", phone: "+20 100 123 4567" as string | null }, company: { ...company }, membership: { role_code: role, status: "active" } } });
const booking = { booking_id: B, booking_no: "HTL-TEST0000000002", order_no: "ORD-TEST0000000002", service_type: "hotel", status: "cancelled", currency: "USD", customer_total: "118.55", agency_purchase_price: "103.00", check_in: "2030-12-06", check_out: "2030-12-09", rooms_count: 1, customer: { id: "c1", first_name: "Hana", last_name: "Adel" }, guests: [{ first_name: "Hana", last_name: "Adel", guest_type: "adult", is_lead: true }] };
const invoice = (extra: Record<string, unknown> = {}) => ({ invoice_id: "i-1", invoice_no: "INV/2030 000118", issued_at: "2030-11-20T10:06:00+00:00", invoice_status: "issued", booking_id: B, booking_no: "HTL-TEST0000000002", booking_status: "confirmed", company_name: "Nile Gate Tours", customer_name: "Hana Adel", hotel_name: "Savoy Suites Hotel Apartments", check_in: "2030-12-06", check_out: "2030-12-09", rooms_count: 1, nights: 3, currency: "USD", total: "118.55", items: [{ description: "Hotel accommodation, 3 nights", amount: "118.55" }], cancellation: null, supplier_cost: "90.01", royal_commission: "13.02", agency_price: "103.03", ...extra });
const cancelled = invoice({ booking_status: "cancelled", cancellation: { status: "cancelled", customer_refund_amount: "100.00", customer_cancellation_charge: null } });
const loyalty = { company_id: COMPANY, balances: { pending: 20, available: 125 }, redemption_enabled: false, transactions: [
  { id: 1, booking_id: B, entry_type: "booking_earn", points: 5, balance_bucket: "available", note: "New award", created_at: "2030-11-20T10:05:00+00:00" },
  { id: 2, booking_id: B, entry_type: "booking_void", points: -5, balance_bucket: "available", note: "Cancelled award", created_at: "2030-11-22T10:05:00+00:00" },
  { id: 3, booking_id: B, entry_type: "booking_earn", points: 20, balance_bucket: "pending", note: "Earlier award", created_at: "2030-10-01T10:05:00+00:00" },
] };

interface Options { locale?: "en" | "ar"; role?: string; invoice?: unknown; invoiceStatus?: number; download?: (route: Route) => Promise<unknown>; patch?: { status: number; json: unknown }; loyalty?: unknown }

async function signedIn(page: Page, options: Options = {}) {
  const profile = me(options.role ?? "company_admin");
  const log = { patches: [] as Record<string, unknown>[], downloads: [] as Record<string, string>[], urls: [] as string[] };
  await page.addInitScript(({ companyId, locale }) => {
    if (!sessionStorage.getItem("royal-travel.b2b-session.v1")) sessionStorage.setItem("royal-travel.b2b-session.v1", JSON.stringify({ token: "12|x", expiresAt: Date.now() + 3_600_000, companyId }));
    localStorage.setItem("royal-vacation.locale", locale);
  }, { companyId: COMPANY, locale: options.locale ?? "en" });
  await page.route("https://api.royal.test/**", async (route) => {
    const request = route.request();
    if (request.method() === "OPTIONS") return route.fulfill({ status: 204, headers: cors });
    const path = new URL(request.url()).pathname;
    log.urls.push(request.url());
    const reply = (json: unknown, status = 200) => route.fulfill({ status, headers: cors, json });
    if (path === "/api/v1/b2b/me" && request.method() === "PATCH") {
      const body = request.postDataJSON() as Record<string, unknown>;
      log.patches.push(body);
      if (options.patch) return reply(options.patch.json, options.patch.status);
      const { name, phone, ...rest } = body;
      if (name) profile.data.user.name = name as string;
      if (phone) profile.data.user.phone = phone as string;
      Object.assign(profile.data.company, rest);
      return reply({ message: "ok" });
    }
    if (request.method() !== "GET") return reply({}, 500);
    if (path === "/api/v1/b2b/me") return reply(profile);
    if (path === `/api/v1/b2b/bookings/${B}/invoice/download`) {
      log.downloads.push(request.headers());
      return options.download ? options.download(route) : route.fulfill({ headers: { ...cors, "Content-Type": "application/pdf" }, body: PDF });
    }
    if (path === `/api/v1/b2b/bookings/${B}/invoice`) return options.invoiceStatus ? reply({ message: "SQLSTATE raw backend detail" }, options.invoiceStatus) : reply({ data: options.invoice ?? invoice() });
    if (path === `/api/v1/b2b/bookings/${B}`) return reply({ data: booking });
    if (path === "/api/v1/b2b/loyalty") return reply(options.loyalty ?? loyalty);
    return reply({ message: "Not found" }, 404);
  });
  return log;
}
const invoiceUrl = `${APP}/bookings/${B}/invoice`;
const overflow = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

test.describe("issued invoice (mocked API)", () => {
  test("shows the issued values only, never internal prices", async ({ page }) => {
    await signedIn(page);
    await page.goto(invoiceUrl);
    const doc = page.locator("[data-invoice-state=done]");
    for (const value of ["INV/2030 000118", "HTL-TEST0000000002", "Nile Gate Tours", "Hana Adel", "Savoy Suites Hotel Apartments", "Hotel accommodation, 3 nights"]) await expect(doc).toContainText(value);
    await expect(doc.locator("[data-invoice-total]")).toContainText("USD 118.55");
    await expect(doc.locator("[data-invoice-status]")).toHaveText("Issued");
    await expect(doc.locator("[data-invoice-cancellation]")).toHaveCount(0);
    await expect(page.locator("body")).not.toContainText(/90\.01|13\.02|103\.0|commission|supplier cost|agency price|NOT AN ISSUED INVOICE/i);
  });

  test("a cancelled booking keeps the original total; unconfirmed amounts are never zero", async ({ page }) => {
    await signedIn(page, { invoice: cancelled });
    await page.goto(invoiceUrl);
    await expect(page.locator("[data-invoice-total]")).toContainText("Original invoice total");
    await expect(page.locator("[data-invoice-total]")).toContainText("USD 118.55");
    await expect(page.locator("[data-cancellation-refund]")).toContainText("USD 100.00");
    await expect(page.locator("[data-cancellation-charge]")).toContainText("Not confirmed");
    await expect(page.locator("[data-invoice-cancellation]")).not.toContainText(/USD 0/);
  });

  test("missing optional fields read as not provided", async ({ page }) => {
    await signedIn(page, { invoice: invoice({ hotel_name: null, nights: null, issued_at: null, items: [{ description: "Fee", amount: null }] }) });
    await page.goto(invoiceUrl);
    const doc = page.locator("[data-invoice-state=done]");
    await expect(doc.locator("[data-invoice-charges] tbody")).toContainText("Not provided");
    await expect(doc).not.toContainText(/undefined|null|USD 0/);
  });

  for (const [status, state, title] of [[403, "forbidden", "You can't view this invoice"], [404, "not_found", "Invoice not available"], [409, "conflict", "Invoice not ready"], [429, "rate_limited", "Too many requests"]] as const) {
    test(`${status} has its own state without raw errors`, async ({ page }) => {
      await signedIn(page, { invoiceStatus: status });
      await page.goto(invoiceUrl);
      const alert = page.locator(`[data-invoice-state=${state}]`);
      await expect(alert).toContainText(title);
      await expect(page.locator("body")).not.toContainText("SQLSTATE");
      await expect(page.getByRole("button", { name: "Download PDF" })).toHaveCount(0);
      await expect(alert.getByRole("button", { name: /try again|retry/i })).toHaveCount(status === 409 || status === 429 ? 1 : 0);
    });
  }

  test("401 signs the user out; a reply for another booking is not shown", async ({ page }) => {
    await signedIn(page, { invoice: invoice({ booking_id: "another" }) });
    await page.goto(invoiceUrl);
    await expect(page.locator("[data-invoice-state=invalid]")).toBeVisible();
    await page.unrouteAll();
    await signedIn(page, { invoiceStatus: 401 });
    await page.reload();
    await expect.poll(() => page.evaluate(() => sessionStorage.getItem("royal-travel.b2b-session.v1"))).toBeNull();
  });

  test("downloads the backend PDF with the token in a header, once per click burst", async ({ page }) => {
    let release = () => {};
    const gate = new Promise<void>((resolve) => { release = resolve; });
    const log = await signedIn(page, { download: async (route) => { await gate; await route.fulfill({ headers: { ...cors, "Content-Type": "application/pdf" }, body: PDF }); } });
    await page.goto(invoiceUrl);
    const button = page.getByRole("button", { name: "Download PDF" });
    const saved = page.waitForEvent("download");
    await button.evaluate((element: HTMLButtonElement) => { element.click(); element.click(); });
    await expect(page.getByRole("button", { name: "Preparing PDF…" })).toBeDisabled();
    release();
    const file = await saved;
    expect(file.suggestedFilename()).toBe("invoice-INV-2030-000118.pdf");
    expect(readFileSync(await file.path())).toEqual(PDF);
    await expect(page.locator("[data-download=success]")).toBeVisible();
    expect(log.downloads).toHaveLength(1);
    expect(log.downloads[0].authorization).toBe("Bearer 12|x");
    expect(log.urls.join(" ")).not.toContain("12|x");
  });

  for (const [name, status, type, body, message] of [
    ["renderer unavailable", 503, "application/json", "{}", "PDF generation is unavailable"],
    ["HTML instead of a PDF", 200, "text/html", "<html></html>", "wasn't a valid PDF"],
    ["a mislabelled body", 200, "application/pdf", "<html></html>", "wasn't a valid PDF"],
  ] as const) {
    test(`download: ${name} saves nothing`, async ({ page }) => {
      await signedIn(page, { download: (route) => route.fulfill({ status, headers: { ...cors, "Content-Type": type }, body }) });
      let downloads = 0;
      page.on("download", () => { downloads += 1; });
      await page.goto(invoiceUrl);
      await page.getByRole("button", { name: "Download PDF" }).click();
      await expect(page.locator("[data-download=error]")).toContainText(message);
      await expect(page.getByRole("button", { name: "Download PDF" })).toBeEnabled();
      await expect(page.locator("[data-invoice-state=done]")).toBeVisible();
      expect(downloads).toBe(0);
    });
  }

  test("print: A4 shows the document without the site chrome or actions", async ({ page }) => {
    await signedIn(page, { invoice: cancelled });
    await page.goto(invoiceUrl);
    await expect(page.locator("[data-invoice-state=done]")).toBeVisible();
    await page.emulateMedia({ media: "print" });
    await expect(page.locator(".rv-invoice__header")).toBeVisible();
    await expect(page.getByRole("button", { name: "Download PDF" })).toBeHidden();
    await expect(page.getByRole("button", { name: "Print" })).toBeHidden();
    await expect(page.locator("main > nav")).toBeHidden();
    const pdf = await page.pdf({ format: "A4", printBackground: true, path: process.env.PRINT_PDF });
    expect(pdf.toString("latin1").match(/\/Type\s*\/Page\b/g)).toHaveLength(1);
  });
});

test.describe("profile editing (mocked API)", () => {
  test("a company administrator sends only changed company fields, then sees the reloaded profile", async ({ page }) => {
    const log = await signedIn(page);
    await page.goto(`${APP}/profile`);
    const card = page.locator("[data-profile-company]");
    await card.getByRole("button", { name: "Edit company" }).click();
    await expect(card.getByLabel("Display name")).toBeFocused();
    await expect(card.locator("input, select, textarea")).toHaveCount(5);
    await card.getByLabel("Display name").fill("");
    await card.getByLabel("Employees").fill("0");
    await card.getByLabel("Preferred language").selectOption("ar");
    await card.getByRole("button", { name: "Save changes" }).click();
    await expect(card.locator("[data-profile-notice=success]")).toBeVisible();
    expect(log.patches).toEqual([{ display_name: null, employee_count: 0, preferred_locale: "ar" }]);
    await expect(card).toContainText("العربية");
    await expect(card).toContainText("Nile Gate Tours LLC");
  });

  test("a member edits name and phone only; the company is read-only", async ({ page }) => {
    const log = await signedIn(page, { role: "company_employee" });
    await page.goto(`${APP}/profile`);
    await expect(page.locator("[data-profile-company]")).toContainText("Read only");
    await expect(page.getByRole("button", { name: "Edit company" })).toHaveCount(0);
    const card = page.locator("[data-profile-form]");
    await card.getByRole("button", { name: "Edit" }).click();
    await card.getByRole("button", { name: "Save changes" }).click();
    await expect(card.locator("[data-profile-notice=info]")).toBeVisible();
    await card.getByRole("button", { name: "Edit" }).count();
    await card.getByLabel("Phone").fill("");
    await card.getByRole("button", { name: "Save changes" }).click();
    await expect(card.getByRole("alert").filter({ hasText: "can't be removed" })).toBeVisible();
    await card.getByLabel("Phone").fill("+20 111 222 3333");
    await card.getByRole("button", { name: "Save changes" }).click();
    await expect(card.locator("[data-profile-notice=success]")).toBeVisible();
    expect(log.patches).toEqual([{ phone: "+20 111 222 3333" }]);
  });

  test("invalid values are caught before sending", async ({ page }) => {
    const log = await signedIn(page);
    await page.goto(`${APP}/profile`);
    const card = page.locator("[data-profile-company]");
    await card.getByRole("button", { name: "Edit company" }).click();
    await card.getByLabel("Employees").fill("2147483648");
    await card.getByLabel("City").fill("");
    await card.getByRole("button", { name: "Save changes" }).click();
    await expect(card.getByLabel("Employees")).toHaveAttribute("aria-invalid", "true");
    await expect(card.getByLabel("City")).toHaveAttribute("aria-invalid", "true");
    expect(log.patches).toEqual([]);
  });

  test("422 marks the rejected field; 403 is explained and the entry kept", async ({ page }) => {
    await signedIn(page, { patch: { status: 422, json: { message: "raw", errors: { city: ["The city field is bad."] } } } });
    await page.goto(`${APP}/profile`);
    const card = page.locator("[data-profile-company]");
    await card.getByRole("button", { name: "Edit company" }).click();
    await card.getByLabel("City").fill("Cairo");
    await card.getByRole("button", { name: "Save changes" }).click();
    await expect(card.getByLabel("City")).toHaveAttribute("aria-invalid", "true");
    await expect(card.getByLabel("City")).toBeFocused();
    await expect(card).not.toContainText("The city field is bad.");
    await page.unrouteAll();
    await signedIn(page, { patch: { status: 403, json: {} } });
    await card.getByRole("button", { name: "Save changes" }).click();
    await expect(card.locator("[data-profile-notice=error]")).toContainText("can't change these details");
    await expect(card.getByLabel("City")).toHaveValue("Cairo");
  });
});

test.describe("loyalty points (mocked API)", () => {
  test("balances and history come from the API; pending and reversed are distinguished", async ({ page }) => {
    await signedIn(page);
    await page.goto(`${APP}/points`);
    await expect(page.locator("[data-points=available]")).toContainText("125");
    await expect(page.locator("[data-points=pending]")).toContainText("20");
    await expect(page.locator("[data-points-rules]")).toContainText("5 points for every USD 100");
    // The "can't be redeemed yet" badge was removed (owner request, 2026-12-09); redemption stays off.
    await expect(page.locator("[data-points-rules]")).not.toContainText("Points can't be redeemed yet.");
    await expect(page.locator("[data-points-rules] svg")).toHaveCount(0);
    const rows = page.locator(".points-list li");
    await expect(rows.nth(0).locator("[data-points-status=available]")).toBeVisible();
    await expect(rows.nth(1).locator("[data-points-status=reversed]")).toHaveText("Reversed");
    await expect(rows.nth(1)).toContainText("-5");
    await expect(rows.nth(2).locator("[data-points-status=pending]")).toBeVisible();
    await expect(page.getByRole("button", { name: /redeem/i })).toHaveCount(0);
  });

  test("a missing balance is unavailable, not zero", async ({ page }) => {
    await signedIn(page, { loyalty: { balances: { available: 0 }, transactions: [], redemption_enabled: false } });
    await page.goto(`${APP}/points`);
    await expect(page.locator("[data-points=pending]")).toContainText("Not available");
    await expect(page.locator("[data-points=available] strong")).toHaveText("0");
  });
});

for (const locale of ["en", "ar"] as const) {
  test(`${locale}: invoice, profile (editing) and points fit every width`, async ({ page }) => {
    test.setTimeout(150_000);
    await signedIn(page, { locale, invoice: cancelled });
    for (const [path, ready] of [[`/bookings/${B}/invoice`, "[data-invoice-state=done]"], ["/profile?view=details", "[data-live-profile]"], ["/points", "[data-loyalty-state=done]"]]) {
      await page.setViewportSize({ width: 1440, height: 900 });
      await page.goto(APP + path);
      await expect(page.locator("html")).toHaveAttribute("dir", locale === "ar" ? "rtl" : "ltr");
      await expect(page.locator(ready)).toBeVisible();
      if (path.startsWith("/profile")) {
        await page.locator("[data-profile-form] button").first().click();
        await page.locator("[data-profile-company] button").first().click();
      }
      for (const [width, height] of [[320, 700], [390, 844], [844, 390], [768, 1024], [1024, 768], [1440, 900], [1920, 1080]]) {
        await page.setViewportSize({ width, height });
        expect(await overflow(page), `${path} ${width}px`).toBeLessThanOrEqual(0);
        for (const action of await page.locator("main :is([data-live-document], [data-live-profile]) :is(a.button, button.button, input, select):visible").all()) {
          expect(Math.round((await action.boundingBox())!.height), `${path} ${width}px`).toBeGreaterThanOrEqual(44);
        }
      }
      if (process.env.SHOTS && path.startsWith("/profile")) for (const width of [390, 1440]) { await page.setViewportSize({ width, height: 900 }); await page.screenshot({ path: `${process.env.SHOTS}/edit-${locale}-${width}.png`, fullPage: true }); }
    }
  });
}
