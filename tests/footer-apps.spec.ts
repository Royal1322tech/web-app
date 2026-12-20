import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { selectLanguage } from "./helpers/header";

/*
 * Production readiness: the footer announces no mobile apps. The "apps are on the way" panel and its inert
 * store badges were removed because no app is published; it comes back only with real store listings.
 */

const gone = /Get the Royal Vacation App|apps are on the way|Coming to the App Store|Coming to Google Play|App Store|Google Play|احصل على تطبيق|في الطريق|سيتوفر على|قريبًا/;

for (const locale of ["en", "ar"] as const) {
  for (const width of [320, 390, 768, 1024, 1280, 1440, 1920]) {
    test(`footer has no mobile-app panel and still fits at ${width}px in ${locale}`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await page.goto("/login");
      if (locale === "ar") {
        await selectLanguage(page, "ar");
        await page.keyboard.press("Escape");
      }
      const footer = page.locator("footer");
      await footer.scrollIntoViewIfNeeded();
      await expect(footer.locator('section[aria-labelledby="footer-apps-title"]')).toHaveCount(0);
      await expect(footer).not.toContainText(gone);

      // Nothing overflows the page, and the real footer links are unchanged.
      expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1);
      await expect(footer.locator("nav a")).toHaveCount(4);
      await expect(footer.locator('a[href="https://wa.me/201070724143"]')).toBeVisible();
      await expect(footer.locator('a[href="mailto:royal.travel@royalvacation.online"]')).toBeVisible();

      if (width === 390 || width === 1440) {
        expect((await new AxeBuilder({ page }).include("footer").withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze()).violations).toEqual([]);
      }
    });
  }
}
