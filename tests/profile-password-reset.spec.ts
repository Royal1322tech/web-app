import { expect, test, type Page } from "@playwright/test";

/*
 * Profile "Reset password" (reuses the B2B Forgot Password flow) and the Points page without the
 * "can't be redeemed yet" badge, against MOCKED replies on the API build (port 4176). Nothing here
 * reaches a real backend, and no email is sent.
 */
const APP = "http://127.0.0.1:4176";
const COMPANY = "8f14e45f-ceea-467a-9575-3c4b1f0b5c1a";
const EMAIL = "laila@example.com";
const SESSION_KEY = "royal-travel.b2b-session.v1";
const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "Accept, Authorization, Content-Type, X-Locale", "Access-Control-Allow-Methods": "GET, POST, PATCH, OPTIONS" };
const me = { message: "ok", data: { user: { id: 7, name: "Laila Hassan", email: EMAIL, phone: null }, company: { id: COMPANY, name: "Nile Gate Tours", legal_name: null, display_name: "Nile Gate", status: "approved", account_currency: "USD", preferred_locale: "en", country_code: "EG", city: "Alexandria", address: "1 Corniche Road", business_type: "travel_agency", registration_no: "CR-1", tax_no: null, employee_count: 12 }, membership: { role_code: "company_admin", status: "active" } } };
const loyalty = { company_id: COMPANY, balances: { pending: 20, available: 125 }, redemption_enabled: false, transactions: [
  { id: 1, booking_id: null, entry_type: "booking_earn", points: 5, balance_bucket: "available", note: "Award", created_at: "2030-11-20T10:05:00+00:00" },
] };

async function signedIn(page: Page, options: { locale?: "en" | "ar"; forgotStatus?: number } = {}) {
  const log = { forgot: [] as unknown[], other: [] as string[] };
  await page.addInitScript(({ companyId, locale, key }) => {
    // The stored company ID is in capitals, as typed at sign-in; /me returns it in lowercase.
    if (!sessionStorage.getItem(key)) sessionStorage.setItem(key, JSON.stringify({ token: "12|x", expiresAt: Date.now() + 3_600_000, companyId: companyId.toUpperCase() }));
    localStorage.setItem("royal-vacation.locale", locale);
  }, { companyId: COMPANY, locale: options.locale ?? "en", key: SESSION_KEY });
  await page.route("https://api.royal.test/**", async (route) => {
    const request = route.request();
    if (request.method() === "OPTIONS") return route.fulfill({ status: 204, headers: cors });
    const path = new URL(request.url()).pathname;
    const reply = (json: unknown, status = 200, headers: Record<string, string> = {}) => route.fulfill({ status, headers: { ...cors, ...headers }, json });
    if (path === "/api/v1/b2b/me") return reply(me);
    if (path === "/api/v1/b2b/loyalty") return reply(loyalty);
    if (path === "/api/v1/b2b/notifications/unread-count") return reply({ unread_count: 0 });
    if (path === "/api/v1/b2b/auth/forgot-password") {
      log.forgot.push({ body: request.postDataJSON(), authorization: request.headers().authorization ?? null });
      if (options.forgotStatus === 429) return reply({ message: "Too Many Attempts." }, 429, { "Retry-After": "90" });
      return reply({ message: "If the account is eligible, a password reset link will be sent." }, 202);
    }
    log.other.push(`${request.method()} ${path}`);
    return reply({ message: "Not found" }, 404);
  });
  return log;
}
const overflow = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
const card = (page: Page) => page.locator("section", { has: page.locator("h2", { hasText: /Sign-in and access|تسجيل الدخول والصلاحيات/ }) });

test.describe("Profile: Reset password (mocked API)", () => {
  test("the button opens the B2B flow with the session's details read-only, and sends only after confirmation", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    const log = await signedIn(page);
    await page.goto(`${APP}/profile`);
    await expect(card(page).getByRole("link", { name: "Password help" })).toHaveCount(0);
    await card(page).getByRole("link", { name: "Reset password" }).click();

    await expect(page).toHaveURL(`${APP}/forgot-password`);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Reset password");
    const email = page.getByLabel("Email", { exact: true });
    const company = page.getByLabel("Company ID", { exact: true });
    await expect(email).toHaveValue(EMAIL);
    await expect(company).toHaveValue(COMPANY); // From /me, lowercase; not the stored sign-in casing.
    await expect(email).not.toBeEditable();
    await expect(company).not.toBeEditable();

    // First click asks; nothing is sent until the explicit confirmation.
    await page.getByRole("button", { name: "Send reset link" }).click();
    const confirm = page.locator("[data-recovery-confirm]");
    await expect(confirm).toContainText(`Send a password reset link to ${EMAIL}?`);
    await expect(confirm.getByRole("button", { name: "Yes, send the link" })).toBeFocused();
    await confirm.getByRole("button", { name: "Not now" }).click();
    await expect(confirm).toHaveCount(0);
    expect(log.forgot).toHaveLength(0);

    await page.getByRole("button", { name: "Send reset link" }).click();
    await page.getByRole("button", { name: "Yes, send the link" }).click();
    await expect(page.locator("[data-recovery-state=sent]")).toContainText("If the account is eligible, a password reset link will be sent.");
    expect(log.forgot).toEqual([{ body: { email: EMAIL, company_id: COMPANY }, authorization: null }]);
    expect(log.other).toEqual([]);

    // Still signed in: the session is kept until the reset itself succeeds.
    expect(await page.evaluate((key) => sessionStorage.getItem(key), SESSION_KEY)).not.toBeNull();
    await page.locator("[data-recovery-state=sent]").getByRole("link", { name: "Back to profile" }).click();
    await expect(page).toHaveURL(`${APP}/profile`);
    await expect(card(page).getByRole("link", { name: "Reset password" })).toBeVisible();
  });

  test("a 429 keeps the existing cooldown handling and the session", async ({ page }) => {
    const log = await signedIn(page, { forgotStatus: 429 });
    await page.goto(`${APP}/profile`);
    await card(page).getByRole("link", { name: "Reset password" }).click();
    await page.getByRole("button", { name: "Send reset link" }).click();
    await page.getByRole("button", { name: "Yes, send the link" }).click();
    await expect(page.locator("[data-recovery-notice]")).toContainText("Too many requests");
    await expect(page.locator("[data-recovery-cooldown]")).toContainText("1:");
    await expect(page.getByRole("button", { name: "Send reset link" })).toBeDisabled();
    expect(log.forgot).toHaveLength(1);
    expect(await page.evaluate((key) => sessionStorage.getItem(key), SESSION_KEY)).not.toBeNull();
  });

  test("opened directly, Forgot Password stays the editable sign-in form", async ({ page }) => {
    await signedIn(page);
    await page.goto(`${APP}/forgot-password`);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Forgot Your Password?");
    await expect(page.getByLabel("Email", { exact: true })).toBeEditable();
    await expect(page.getByLabel("Email", { exact: true })).toHaveValue("");
    await expect(page.getByLabel("Company ID", { exact: true })).toBeEditable();
  });

  for (const size of [{ width: 390, height: 844 }, { width: 820, height: 1180 }]) {
    test(`Arabic, RTL, ${size.width}px: button, read-only form and confirmation fit`, async ({ page }) => {
      await page.setViewportSize(size);
      const log = await signedIn(page, { locale: "ar" });
      // Phones open the account hub at /profile; its "details" view holds the Sign-in and access card.
      await page.goto(`${APP}/profile?view=details`);
      const button = card(page).getByRole("link", { name: "إعادة تعيين كلمة المرور" });
      await expect(button).toBeVisible();
      expect((await button.boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(44);
      expect(await overflow(page)).toBeLessThanOrEqual(0);
      await button.click();
      await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
      await expect(page.getByRole("heading", { level: 1 })).toHaveText("إعادة تعيين كلمة المرور");
      await expect(page.getByLabel("البريد الإلكتروني", { exact: true })).toHaveValue(EMAIL);
      await page.getByRole("button", { name: "إرسال رابط إعادة التعيين" }).click();
      await expect(page.locator("[data-recovery-confirm]")).toContainText(EMAIL);
      expect(await overflow(page)).toBeLessThanOrEqual(0);
      await page.getByRole("button", { name: "نعم، أرسل الرابط" }).click();
      await expect(page.locator("[data-recovery-state=sent]")).toBeVisible();
      await expect(page.getByRole("link", { name: "العودة إلى الملف الشخصي" }).last()).toBeVisible();
      expect(log.forgot).toHaveLength(1);
    });
  }
});

test.describe("Points: no redemption badge (mocked API)", () => {
  for (const [locale, size] of [["en", { width: 1440, height: 900 }], ["ar", { width: 390, height: 844 }]] as const) {
    test(`${locale} ${size.width}px: balances and rules stay; the badge and its icon are gone`, async ({ page }) => {
      await page.setViewportSize(size);
      await signedIn(page, { locale });
      await page.goto(`${APP}/points`);
      await expect(page.locator("[data-points=available]")).toContainText("125");
      await expect(page.locator("[data-points=pending]")).toContainText("20");
      const rules = page.locator("[data-points-rules]");
      await expect(rules.locator("h2")).toHaveText(locale === "en" ? "How points work" : "كيف تعمل النقاط");
      await expect(rules.locator("li").first()).toBeVisible();
      await expect(rules).not.toContainText(locale === "en" ? "Points can't be redeemed yet." : "لا يمكن استبدال النقاط حاليًا.");
      await expect(rules.locator("svg")).toHaveCount(0);
      await expect(page.locator(".points-list li")).toHaveCount(1);
      await expect(page.getByRole("button", { name: /redeem|استبدال/i })).toHaveCount(0);
      // The heading sits at the top of the card, with no gap left by the badge.
      const gap = await rules.evaluate((el) => (el.querySelector("h2") as HTMLElement).getBoundingClientRect().top - el.getBoundingClientRect().top - parseFloat(getComputedStyle(el).paddingTop));
      expect(Math.abs(gap)).toBeLessThanOrEqual(1);
      expect(await overflow(page)).toBeLessThanOrEqual(0);
    });
  }
});
