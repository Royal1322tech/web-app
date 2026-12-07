import { selectLanguage } from "./helpers/header";
import { test, expect } from "@playwright/test";
import { visit } from "./helpers/demo-login";
import { openHeaderTools } from "./helpers/header";

const LINKS = ["/bookings", "/car-rental/bookings", "/tickets", "/wallet", "/points", "/transactions", "/invoices", "/profile", "/favourites", "/account/settings"];

for (const width of [320, 375, 768, 1440]) {
  for (const locale of ["en", "ar"]) {
    test(`single profile dropdown supports keyboard and dismissal at ${width}px ${locale}`, async ({ page }) => {
      await page.setViewportSize({ width, height: 1000 });
      await visit(page, "/");
      await openHeaderTools(page);
      await selectLanguage(page, locale);
      const name = locale === "en" ? "Account menu" : "قائمة الحساب";
      const trigger = page.getByRole("button", { name, exact: true });
      const panel = page.getByRole("region", { name, exact: true });
      if (width < 768) {
        // Signed-in phones: no header account menu. Profile in the bottom bar opens a hub with every destination and Log Out.
        await expect(trigger).toBeHidden();
        await page.locator('[data-mobile-bottom-nav] a[href="/profile"]').focus();
        await page.keyboard.press("Enter");
        await expect(page).toHaveURL(/\/profile$/);
        const hub = page.locator("[data-mobile-profile]");
        for (const href of LINKS.filter((link) => link !== "/profile")) await expect(hub.locator(`a[href="${href}"]`).first(), href).toBeVisible();
        await expect(hub.getByRole("link", { name: locale === "en" ? "Personal Information" : "المعلومات الشخصية", exact: true })).toHaveAttribute("href", "/profile?view=details");
        await expect(hub.locator('a[href="/agency"]')).toHaveCount(0);
        expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
        await hub.getByRole("button", { name: /^(Log Out|تسجيل الخروج)$/ }).click();
        await expect(page).toHaveURL(/\/welcome$/);
        await page.goBack();
        await expect(page.locator("header")).toHaveCount(0);
        await expect(page.locator(".welcome-content")).toBeVisible();
        return;
      }
      await expect(trigger).toHaveCount(1);
      await expect(page.locator("header").getByText(/Demo account|حساب تجريبي/)).toHaveCount(0);
      await expect(trigger).toHaveText("");
      await expect(trigger.locator("svg")).toHaveCount(1);
      await trigger.click();
      await expect(panel).toBeVisible();
      const menuLinks = panel.getByRole("link");
      // Bookings, Finance, then Account, in order. Accounting Review belongs to the dashboard, not here.
      await expect(menuLinks).toHaveCount(LINKS.length);
      expect(await menuLinks.evaluateAll((links) => links.map((link) => link.getAttribute("href")))).toEqual(LINKS);
      await expect(panel.getByRole("link").first()).toBeVisible();
      await expect(panel.locator('a[href="/agency"]')).toHaveCount(0);
      await expect(trigger).toHaveCSS("background-color", "rgb(217, 242, 238)");
      const bounds = (await panel.boundingBox())!;
      expect(bounds.x).toBeGreaterThanOrEqual(0);
      expect(bounds.x + bounds.width).toBeLessThanOrEqual(width);
      await page.keyboard.press("Escape");
      await expect(panel).toHaveCount(0);
      await expect(trigger).toBeFocused();
      await page.keyboard.press("Enter");
      await page.keyboard.press("Tab");
      await expect(panel.getByRole("link").first()).toBeFocused();
      for (let index = 1; index < LINKS.length; index++) {
        await page.keyboard.press("Tab");
        await expect(panel.getByRole("link").nth(index)).toBeFocused();
      }
      await page.keyboard.press("Tab");
      await expect(panel.getByRole("button")).toBeFocused();
      await page.keyboard.press("Escape");
      await trigger.click();
      await page.mouse.click(2, 2);
      await expect(panel).toHaveCount(0);
      await openHeaderTools(page); // on phones and tablets the outside tap closes the whole menu
      await trigger.click();
      await panel.getByRole("button", { name: /Sign Out|تسجيل الخروج/ }).click();
      await expect(page).toHaveURL(/\/welcome$/);
      await page.goBack();
      await expect(page.locator("header")).toHaveCount(0);
      await expect(page.locator(".welcome-content")).toBeVisible();
    });
  }
}

test("profile dropdown preserves all account destinations and closes on selection", async ({ page }) => {
  await visit(page, "/");
  const routes = [
    ["My Profile", "/profile"],
    ["My Bookings", "/bookings"], ["My Rentals", "/car-rental/bookings"], ["My Tickets", "/tickets"],
    ["Wallet", "/wallet"], ["Transactions", "/transactions"],
    ["Account Settings", "/account/settings"], ["Account Settings", "/account/settings"],
  ];
  for (const [name, path] of routes) {
    await page.getByRole("button", { name: "Account menu", exact: true }).click();
    const panel = page.getByRole("region", { name: "Account menu", exact: true });
    const link = panel.getByRole("link", { name, exact: true });
    await expect(link).toHaveAttribute("href", path);
    await link.click();
    await expect(page).toHaveURL(new RegExp(`${path}$`));
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await expect(panel).toHaveCount(0);
  }
});
