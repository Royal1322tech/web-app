import { expect, test, type Page } from "@playwright/test";

/*
 * Production readiness: the real-sign-in build (port 4176, mocked api.royal.test) shows no demo, sandbox, simulation,
 * sample-data, prototype or "coming soon" wording on any page, in English or Arabic, whatever the API answers. Pages
 * are loaded against an API that answers 404 for everything but the session, so their empty and error states are
 * covered too. Demo-only screens (src/features/demo, fixtures) are not part of this build.
 */

const APP = "http://127.0.0.1:4176";
const COMPANY = "8f14e45f-ceea-467a-9575-3c4b1f0b5c1a";
const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "Accept, Authorization, Content-Type, X-Locale, Idempotency-Key", "Access-Control-Allow-Methods": "GET, POST, OPTIONS" };
const profile = { message: "ok", data: { user: { id: 7, name: "Laila Hassan", email: "laila@example.com" }, company: { id: COMPANY, name: "Nile Gate Tours", legal_name: "Nile Gate Tours LLC", display_name: "Nile Gate Tours", status: "approved", account_currency: "USD", preferred_locale: "en", country_code: "EG", city: "Alexandria", address: "1 Corniche Road", business_type: "travel_agency", registration_no: "CR-1", tax_no: null, employee_count: 12 }, membership: { role_code: "company_admin", status: "active" } } };
const BOOKING = "b6f0c1d2-0000-4000-8000-000000000001";

const SIGNED_IN = ["/", "/search", "/favourites", "/bookings", `/bookings/${BOOKING}`, `/bookings/${BOOKING}/voucher`, `/bookings/${BOOKING}/invoice`, "/tickets", "/group-requests", "/contact", "/group-quotation", "/wallet", "/transactions", "/points", "/invoices", "/profile", "/notifications", "/customers", "/price-requests", "/booking/summary", "/booking/payment", "/booking/result", "/transportation", "/transportation/chauffeur", "/zzz-missing"];
const SIGNED_OUT = ["/welcome", "/login", "/forgot-password", "/register/agency/company", "/register/agency/contact", "/register/agency/documents", "/register/agency/review", "/contact"];

/** Customer-facing wording that must never ship (English and Arabic). */
const BANNED = new RegExp([
  "\\bdemo\\b", "demonstration", "sandbox", "simulat", "prototype", "coming soon", "apps are on the way", "illustrat", "sample (data|hotel|booking|stay|offer|collection|property)",
  "mock data", "placeholder data", "payments aren.t live", "don.t send real money", "not connected yet",
  "تجريب", "محاكا", "قريبًا", "قريبا", "للتوضيح فقط", "بيانات عينة", "في الطريق", "غير متصلة بعد",
].join("|"), "i");

async function open(page: Page, locale: "en" | "ar", signedIn: boolean) {
  await page.addInitScript(({ token, companyId, locale, signedIn }) => {
    if (signedIn) sessionStorage.setItem("royal-travel.b2b-session.v1", JSON.stringify({ token, expiresAt: Date.now() + 3_600_000, companyId }));
    localStorage.setItem("royal-vacation.locale", locale);
  }, { token: "12|mocked", companyId: COMPANY, locale, signedIn });
  await page.route("https://api.royal.test/**", async (route) => {
    const request = route.request();
    if (request.method() === "OPTIONS") return route.fulfill({ status: 204, headers: cors });
    const path = new URL(request.url()).pathname;
    if (path === "/api/v1/b2b/me") return route.fulfill({ headers: cors, json: profile });
    return route.fulfill({ status: 404, headers: cors, json: {} });
  });
}

for (const locale of ["en", "ar"] as const) {
  test(`signed in (${locale}): no demo, simulation or coming-soon wording on any page`, async ({ page }) => {
    test.setTimeout(240_000);
    await open(page, locale, true);
    for (const path of SIGNED_IN) {
      await page.goto(`${APP}${path}`, { waitUntil: "load" });
      await expect(page.locator("main, [role=main], body").first()).toBeVisible();
      await page.waitForTimeout(400);
      const text = await page.evaluate(() => document.body.innerText);
      expect(text.match(BANNED)?.[0] ?? null, `${locale} ${path}`).toBeNull();
    }
  });

  test(`signed out (${locale}): the public pages carry no demo wording either`, async ({ page }) => {
    test.setTimeout(120_000);
    await open(page, locale, false);
    for (const path of SIGNED_OUT) {
      await page.goto(`${APP}${path}`, { waitUntil: "load" });
      await page.waitForTimeout(400);
      const text = await page.evaluate(() => document.body.innerText);
      expect(text.match(BANNED)?.[0] ?? null, `${locale} ${path}`).toBeNull();
    }
  });
}
