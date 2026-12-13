import { expect, test, type Page } from "@playwright/test";

/*
 * Mobile navigation, language/preference menus and registration form state (API build on port 4176,
 * MOCKED API; never contacts staging).
 */
const APP = "http://127.0.0.1:4176";
const COMPANY = "8f14e45f-ceea-467a-9575-3c4b1f0b5c1a";
const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "Accept, Authorization, Content-Type, X-Locale", "Access-Control-Allow-Methods": "GET, POST, OPTIONS" };
const profile = { message: "ok", data: { user: { id: 7, name: "Laila Hassan", email: "laila@example.com" }, company: { id: COMPANY, name: "Nile Gate Tours", legal_name: "Nile Gate Tours LLC", display_name: "Nile Gate Tours", status: "approved", account_currency: "USD", preferred_locale: "en", country_code: "EG", city: "Alexandria", address: "1 Corniche Road", business_type: "travel_agency", registration_no: "CR-1", tax_no: null, employee_count: 12 }, membership: { role_code: "company_admin", status: "active" } } };

async function mockApi(page: Page, { signedIn = true, locale = "en" }: { signedIn?: boolean; locale?: "en" | "ar" } = {}) {
  await page.addInitScript(({ companyId, signedIn, locale }) => {
    if (signedIn && !sessionStorage.getItem("royal-travel.b2b-session.v1")) sessionStorage.setItem("royal-travel.b2b-session.v1", JSON.stringify({ token: "12|mocked", expiresAt: Date.now() + 3_600_000, companyId }));
    if (!localStorage.getItem("royal-vacation.locale")) localStorage.setItem("royal-vacation.locale", locale);
  }, { companyId: COMPANY, signedIn, locale });
  await page.route("https://api.royal.test/**", (route) => {
    const request = route.request();
    if (request.method() === "OPTIONS") return route.fulfill({ status: 204, headers: cors });
    if (new URL(request.url()).pathname === "/api/v1/b2b/me") return route.fulfill({ headers: cors, json: profile });
    return route.fulfill({ status: 503, headers: cors, json: {} });
  });
}
const overflow = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
const gapBelow = (page: Page, trigger: string, panel: string) => page.evaluate(([t, p]) => {
  const a = document.querySelector(t)!.getBoundingClientRect(), b = document.querySelector(p)!.getBoundingClientRect();
  return { gap: b.top - a.bottom, left: b.left, right: b.right, width: innerWidth };
}, [trigger, panel] as const);

test.describe("mobile navigation", () => {
  for (const locale of ["en", "ar"] as const) {
    // Tablets keep the header menu (signed-in phones use the bottom bar instead; see below).
    test(`${locale}: one column, locked background, Escape and outside tap close, focus returns`, async ({ page }) => {
      await page.setViewportSize({ width: 768, height: 1024 });
      await mockApi(page, { locale });
      await page.goto(`${APP}/search`);
      const toggle = page.getByRole("button", { name: locale === "en" ? "Open navigation" : "فتح القائمة" });
      await toggle.click();
      const nav = page.locator("#home-navigation");
      await expect(nav).toBeVisible();
      const links = nav.getByRole("link");
      // Favourites is hidden for now, so the main navigation has seven links.
      await expect(links).toHaveCount(7);
      await expect(links.and(page.locator('[href="/favourites"]'))).toHaveCount(0);
      // Every other main destination is still there, in order.
      expect(await links.evaluateAll((items) => items.map((item) => item.getAttribute("href")))).toEqual(["/", "/search", "/transportation", "/bookings", "/group-quotation", "/wallet", "/contact"]);
      const lefts = await links.evaluateAll((items) => items.map((item) => Math.round(item.getBoundingClientRect().left)));
      expect(new Set(lefts).size).toBe(1);
      await expect(nav.locator("[aria-current=page]")).toHaveCount(1);
      expect(await page.evaluate(() => getComputedStyle(document.documentElement).overflow)).toBe("hidden");
      expect(await overflow(page)).toBeLessThanOrEqual(0);

      // A preference menu opens in place, right under its trigger, inside the screen.
      await page.locator("#header-tools .language-trigger").click();
      const placed = await gapBelow(page, "#header-tools .language-trigger", "#header-tools .language-panel");
      expect(placed.gap).toBeGreaterThanOrEqual(0);
      expect(placed.gap).toBeLessThanOrEqual(12);
      expect(placed.left).toBeGreaterThanOrEqual(0);
      expect(placed.right).toBeLessThanOrEqual(placed.width);
      // Escape closes the open panel first, then the menu, and focus goes back to the menu button.
      await page.keyboard.press("Escape");
      await expect(page.locator("#header-tools .language-panel")).toHaveCount(0);
      await expect(nav).toBeVisible();
      await page.keyboard.press("Escape");
      await expect(nav).toBeHidden();
      await expect(page.getByRole("button", { name: locale === "en" ? "Open navigation" : "فتح القائمة" })).toBeFocused();
      expect(await page.evaluate(() => getComputedStyle(document.documentElement).overflow)).not.toBe("hidden");

      // A tap outside the header closes it too.
      await toggle.click();
      await page.mouse.click(384, 1000);
      await expect(nav).toBeHidden();
    });
  }

  test("a short screen scrolls the open menu to its last control", async ({ page }) => {
    await page.setViewportSize({ width: 768, height: 480 });
    await mockApi(page);
    await page.goto(`${APP}/search`);
    await page.getByRole("button", { name: "Open navigation" }).click();
    const account = page.getByRole("button", { name: "Account menu" });
    await account.scrollIntoViewIfNeeded();
    await expect(account).toBeInViewport();
    expect(await overflow(page)).toBeLessThanOrEqual(0);
  });

  test("choosing a language from the open menu switches to Arabic RTL and keeps the menu usable", async ({ page }) => {
    await page.setViewportSize({ width: 820, height: 1180 });
    await mockApi(page);
    await page.goto(`${APP}/search`);
    await page.getByRole("button", { name: "Open navigation" }).click();
    await page.locator("#header-tools .language-trigger").click();
    await page.getByRole("button", { name: "العربية" }).click();
    await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
    await expect(page.locator("#home-navigation")).toBeVisible();
    expect(await overflow(page)).toBeLessThanOrEqual(0);
  });
});

test.describe("signed-in phones: bottom bar instead of the header menu", () => {
  for (const locale of ["en", "ar"] as const) {
    test(`${locale}: logo plus language, Favourites, Notifications and Profile; no menu button; everything reachable`, async ({ page }) => {
      await mockApi(page, { locale });
      const names = locale === "en"
        ? { language: "Language", favourites: "My Favourites", notifications: "Notifications", profile: "My Profile" }
        : { language: "اللغة", favourites: "مفضلتي", notifications: "الإشعارات", profile: "ملفي الشخصي" };
      for (const size of [320, 375, 390, 400, 430, 440].map((width) => ({ width, height: 844 })).concat({ width: 740, height: 360 })) {
        await page.setViewportSize(size);
        await page.goto(`${APP}/search`);
        const header = page.locator("header[data-bottom-nav-header]");
        await expect(header).toBeVisible();
        await expect(header.locator("button[aria-controls~='home-navigation']")).toBeHidden();
        await expect(header.locator("#home-navigation")).toBeHidden();
        const logo = header.locator("a[href='/']").first();
        await expect(logo).toBeVisible();
        const headerBox = (await header.boundingBox())!;
        expect(headerBox.height, `${size.width}px`).toBeLessThanOrEqual(64);
        const tools = header.locator("[data-phone-header-tools]");
        const controls = [
          tools.getByRole("button", { name: names.language, exact: true }),
          tools.getByRole("link", { name: names.favourites, exact: true }),
          tools.getByRole("link", { name: names.notifications, exact: true }),
          tools.getByRole("link", { name: names.profile, exact: true }),
        ];
        const logoBox = (await logo.boundingBox())!;
        for (const control of controls) {
          await expect(control).toBeInViewport({ ratio: 1 });
          const box = (await control.boundingBox())!;
          expect(Math.round(box.height), `${size.width}px`).toBeGreaterThanOrEqual(44);
          expect(Math.round(box.width), `${size.width}px`).toBeGreaterThanOrEqual(44);
          // The logo is at the start: left in English, right in Arabic; the controls never overlap it.
          if (locale === "en") expect(box.x).toBeGreaterThanOrEqual(logoBox.x + logoBox.width);
          else expect(box.x + box.width).toBeLessThanOrEqual(logoBox.x);
        }
        const bar = page.locator("[data-mobile-bottom-nav]");
        await expect(bar.getByRole("link")).toHaveCount(5);
        expect(await overflow(page)).toBeLessThanOrEqual(0);
      }
      await page.setViewportSize({ width: 390, height: 844 });
      const tools = page.locator("[data-phone-header-tools]");
      await tools.getByRole("link", { name: names.favourites, exact: true }).click();
      await expect(page).toHaveURL(/\/favourites$/);
      await tools.getByRole("link", { name: names.notifications, exact: true }).click();
      await expect(page).toHaveURL(/\/notifications$/);
      await tools.getByRole("link", { name: names.profile, exact: true }).click();
      await expect(page).toHaveURL(/\/profile$/);
      // Profile carries language, notifications, settings, support and sign-out.
      await page.goto(`${APP}/profile`);
      const hub = page.locator("[data-mobile-profile]");
      await expect(hub.locator(".language-trigger")).toBeVisible();
      await expect(hub.locator("a[href='/notifications']")).toBeVisible();
      await expect(hub.locator("a[href='/account/settings']")).toBeVisible();
      await expect(hub.locator("a[href='/contact']")).toBeVisible();
      await expect(hub.getByRole("button", { name: locale === "en" ? "Log Out" : "تسجيل الخروج" })).toBeVisible();
    });
  }
  test("language switches from the phone header and from Profile; nationality and currency persist across phone and desktop", async ({ page }) => {
    await mockApi(page);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(`${APP}/search`);
    // Header: compact globe + EN/AR.
    const headerLanguage = page.locator("[data-phone-header-tools]").getByRole("button", { name: "Language", exact: true });
    await expect(headerLanguage).toHaveText("EN");
    await headerLanguage.click();
    await page.getByRole("region", { name: "Language", exact: true }).getByRole("button", { name: "العربية", exact: true }).click();
    await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
    await expect(page.locator("[data-phone-header-tools]").getByRole("button", { name: "اللغة", exact: true })).toHaveText("AR");
    // Profile: the same control in the hub's top bar.
    await page.goto(`${APP}/profile`);
    const hub = page.locator("[data-mobile-profile]");
    await hub.getByRole("button", { name: "اللغة", exact: true }).click();
    await page.getByRole("region", { name: "اللغة", exact: true }).getByRole("button", { name: "English", exact: true }).click();
    await expect(page.locator("html")).toHaveAttribute("lang", "en");
    // Nationality & Currency is an Account row between Favourites and Settings.
    const rows = hub.getByRole("region", { name: "Account", exact: true }).locator("li");
    const labels = await rows.evaluateAll((items) => items.map((item) => item.textContent?.trim() ?? ""));
    const at = (text: string) => labels.findIndex((label) => label.startsWith(text));
    expect(at("Nationality & Currency")).toBe(at("Favourites") + 1);
    expect(at("Settings")).toBe(at("Nationality & Currency") + 1);
    const preferences = hub.getByRole("button", { name: "Nationality and currency", exact: true });
    expect(Math.round((await preferences.boundingBox())!.height)).toBeGreaterThanOrEqual(44);
    await preferences.click();
    const panel = page.getByRole("region", { name: "Nationality and currency", exact: true });
    await panel.getByLabel("Select nationality", { exact: true }).selectOption("EG");
    await panel.locator("label").filter({ hasText: /^EGP$/ }).click();
    const box = (await panel.boundingBox())!;
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(390);
    await page.keyboard.press("Escape");
    await expect(preferences).toBeFocused();
    await expect(preferences).toContainText("Egypt");
    await expect(preferences).toContainText("EGP");
    // Desktop keeps the header control and shows the same saved values; back on the phone the row still does.
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto(`${APP}/search`);
    const desktop = page.locator("header").getByRole("button", { name: "Nationality and currency", exact: true });
    await expect(desktop).toContainText("EGP");
    await expect(desktop).toContainText("Egypt");
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(`${APP}/profile`);
    await expect(page.locator("[data-mobile-profile]").getByRole("button", { name: "Nationality and currency", exact: true })).toContainText("EGP");
    expect(await overflow(page)).toBeLessThanOrEqual(0);
  });
  test("tablet keeps the menu button; a signed-out phone keeps it; landscape phones (no bottom bar) keep it", async ({ page }) => {
    await mockApi(page);
    for (const size of [{ width: 768, height: 1024 }, { width: 1024, height: 768 }, { width: 844, height: 390 }]) {
      await page.setViewportSize(size);
      await page.goto(`${APP}/search`);
      await expect(page.getByRole("button", { name: "Open navigation" })).toBeVisible();
    }
    await page.setViewportSize({ width: 1280, height: 800 });
    await expect(page.locator("#home-navigation")).toBeVisible();
    await expect(page.getByRole("button", { name: "Open navigation" })).toBeHidden();
  });
  test("signed out on a phone: the header menu is still there", async ({ page }) => {
    await mockApi(page, { signedIn: false });
    await page.setViewportSize({ width: 375, height: 812 });
    await page.goto(`${APP}/contact`);
    await expect(page.locator("header button[aria-controls]").first()).toBeVisible();
  });
});

test.describe("language and preference menus", () => {
  test("desktop: anchored under the trigger, keyboard selectable, Escape restores focus", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await mockApi(page);
    await page.goto(`${APP}/search`);
    const trigger = page.locator("#header-tools .language-trigger");
    await trigger.focus();
    await page.keyboard.press("Enter");
    const placed = await gapBelow(page, "#header-tools .language-trigger", "#header-tools .language-panel");
    expect(placed.gap).toBeGreaterThanOrEqual(4);
    expect(placed.gap).toBeLessThanOrEqual(12);
    await expect(page.getByRole("button", { name: "English" })).toHaveAttribute("aria-pressed", "true");
    await page.keyboard.press("Escape");
    await expect(page.locator(".language-panel")).toHaveCount(0);
    await expect(trigger).toBeFocused();
    // Nationality and currency: the same anchored menu; selection is marked.
    await page.getByRole("button", { name: "Nationality and currency" }).click();
    const panel = page.getByRole("region", { name: "Nationality and currency" });
    await panel.locator("label", { hasText: "SAR" }).click();
    await expect(panel.getByRole("radio", { name: "SAR" })).toBeChecked();
    await page.mouse.click(10, 880);
    await expect(page.getByRole("region", { name: "Nationality and currency" })).toHaveCount(0);
  });

  for (const width of [320, 375]) {
    test(`registration at ${width}px: the language menu opens next to its trigger and keeps entered data`, async ({ page }) => {
      await page.setViewportSize({ width, height: 740 });
      await mockApi(page, { signedIn: false });
      await page.goto(`${APP}/register/agency/company`);
      await page.locator("#company-name").fill("Nile Gate Tours");
      await page.locator(".language-trigger").click();
      const placed = await gapBelow(page, ".language-trigger", ".language-panel");
      expect(placed.gap).toBeGreaterThanOrEqual(4);
      expect(placed.gap).toBeLessThanOrEqual(12);
      expect(placed.left).toBeGreaterThanOrEqual(0);
      expect(placed.right).toBeLessThanOrEqual(placed.width);
      await page.getByRole("button", { name: "العربية" }).click();
      await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
      await expect(page.locator("#company-name")).toHaveValue("Nile Gate Tours");
      // Validation still runs, focuses the first invalid field, and the stepper marks the current step.
      await page.getByRole("button", { name: /التالي/ }).click();
      await expect(page.locator("#company-employeeCount")).toBeFocused();
      await expect(page.locator(".registration-progress [aria-current=step]")).toHaveCount(1);
      expect(await overflow(page)).toBeLessThanOrEqual(0);
    });
  }
});
