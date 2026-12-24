import { expect, test } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { visit } from "./helpers/demo-login";

/* Transportation landing extras (port 4179): Why Choose, How It Works and the closing banner sit below the two
   unchanged cards, the call to action scrolls back to them, and the page fits every width in both languages. */
test.use({ baseURL: process.env.PARTNER_BASE_URL ?? "http://127.0.0.1:4179" });

for (const locale of ["en", "ar"] as const) {
  test.describe(locale === "ar" ? "Arabic, right to left" : "English", () => {
    test.beforeEach(async ({ page }) => { await page.addInitScript((value) => localStorage.setItem("royal-vacation.locale", value), locale); });

    test(`the three sections follow the three cards in order, with the reference content (${locale})`, async ({ page }) => {
      await visit(page, "/transportation");
      await expect(page.locator("html")).toHaveAttribute("dir", locale === "ar" ? "rtl" : "ltr");
      const names = locale === "ar"
        ? { why: "لماذا تختار رويال فاكيشن؟", how: "كيف يعمل", banner: /سافر براحة/, reasons: ["تشكيلة واسعة من السيارات", "شركاء موثّقون", "خدمة في الموعد", "دعم مخصص"], steps: ["اختر خدمة", "أدخل التفاصيل", "أكّد وانطلق"], cta: "ابدأ الآن" }
        : { why: "Why Choose Royal Vacation?", how: "How It Works", banner: /Travel in Comfort/, reasons: ["Wide Vehicle Selection", "Verified Partners", "On-Time Service", "Dedicated Support"], steps: ["Choose a Service", "Provide Details", "Confirm & Go"], cta: "Get Started Now" };
      // The hero and the three cards are untouched.
      await expect(page.locator(".rental-service-card")).toHaveCount(3);
      const order = await page.locator(".rental-services, .rental-why, .rental-how, .rental-banner").evaluateAll((nodes) => nodes.map((node) => node.className.split(" ")[0]));
      expect(order).toEqual(["rental-services", "rental-why", "rental-how", "rental-banner"]);
      await expect(page.getByRole("heading", { level: 2, name: names.why })).toBeVisible();
      await expect(page.locator(".rental-why li strong")).toHaveText(names.reasons);
      await expect(page.getByRole("heading", { level: 2, name: names.how })).toBeVisible();
      await expect(page.locator(".rental-steps h3")).toHaveText(names.steps.map((title, index) => `${index + 1}${title}`));
      await expect(page.locator(".rental-steps li")).toHaveCount(3);
      await expect(page.getByRole("heading", { level: 2, name: names.banner })).toBeVisible();
      await expect(page.getByRole("button", { name: names.cta })).toBeVisible();
      // Only decoration is hidden from assistive technology.
      await expect(page.locator(".rental-extras svg[aria-hidden=true]").first()).toBeAttached();
    });

    test(`Get Started Now scrolls back to the service cards and focuses the first one (${locale})`, async ({ page }) => {
      await visit(page, "/transportation");
      await page.setViewportSize({ width: 1280, height: 800 });
      const cta = page.locator(".rental-banner__cta");
      await cta.scrollIntoViewIfNeeded();
      await cta.click();
      await expect.poll(() => page.evaluate(() => document.getElementById("rental-services-title")!.getBoundingClientRect().top)).toBeLessThan(300);
      await expect(page.locator(".rental-service-card").first()).toBeFocused();
      expect(await page.evaluate(() => window.location.hash)).toBe("");
    });

    test(`no horizontal overflow from 320px to 1920px and no accessibility violations (${locale})`, async ({ page }) => {
      await visit(page, "/transportation");
      for (const width of [320, 390, 768, 1024, 1440, 1920]) {
        await page.setViewportSize({ width, height: 900 });
        expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), `${width}px`).toBeLessThanOrEqual(0);
      }
      await page.setViewportSize({ width: 1280, height: 900 });
      await page.locator(".rental-banner").scrollIntoViewIfNeeded();
      await page.waitForTimeout(700);
      const results = await new AxeBuilder({ page }).include(".rental-extras").analyze();
      expect(results.violations.map((item) => item.id)).toEqual([]);
    });
  });
}

test("reduced motion: the sections are simply there, with no entrance and no hover movement", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await visit(page, "/transportation");
  await expect(page.locator(".rental-why")).toBeVisible();
  const state = await page.evaluate(() => ({
    armed: document.querySelectorAll("[data-tm-reveal=armed]").length,
    banner: getComputedStyle(document.querySelector(".rental-banner__cta")!).transitionDuration,
    tile: getComputedStyle(document.querySelector(".rental-tile")!).transitionDuration,
  }));
  expect(state.armed).toBe(0);
  expect(state.banner).toBe("0s");
  expect(state.tile).toBe("0s");
});

test("the claims match what the page offers: no price, speed or availability promise appears in the sections", async ({ page }) => {
  await visit(page, "/transportation");
  const text = await page.locator(".rental-extras").innerText();
  expect(text).not.toMatch(/\d{2,}|%|free|cheapest|guarantee|24\/7|instant|lowest/i);
});
