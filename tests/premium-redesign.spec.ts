import { test, expect, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { visit } from "./helpers/demo-login";
import { selectLanguage, closeHeaderMenu } from "./helpers/header";

async function layout(page: Page) {
  await expect(page.locator("header")).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(page.viewportSize()!.width);
  const broken = await page.locator('main img').evaluateAll(images => images.filter(image => {
    const img = image as HTMLImageElement;
    return img.complete && img.naturalWidth === 0;
  }).map(image => (image as HTMLImageElement).src));
  expect(broken).toEqual([]);
}
test("hotel illustration, neutral points and premium footer remain honest and accessible", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await visit(page, "/");
  await page.locator(".hotel-miniature").scrollIntoViewIfNeeded();
  await expect(page.locator(".hotel-miniature-building")).toHaveCSS("animation-name", "none");
  await page.locator('section[aria-labelledby="collection-title"]').screenshot({ path: "test-results/hotel-illustration-points.png", animations: "disabled" });
  await expect(page.locator(".hotel-points").first()).toContainText("information only");
  await expect(page.locator(".hotel-points").first()).toHaveAttribute("title", /does not earn points/);
  const footer = page.locator("footer");
  await expect(footer.locator('a[href="https://wa.me/201070724143"]')).toBeVisible();
  await expect(footer.locator('a[href="mailto:royal.travel@royalvacation.online"]')).toBeVisible();
  await expect(footer.locator('a[href*="facebook"], a[href*="instagram"], a[href*="linkedin"], a[href*="youtube"]')).toHaveCount(0);
  expect((await new AxeBuilder({ page }).include("footer").analyze()).violations).toEqual([]);
  await footer.screenshot({ path: "test-results/footer-redesign-desktop.png" });
  await visit(page, "/contact");
  await expect(page.locator("footer")).toBeVisible();
});

for (const width of [320, 375, 390, 430, 768, 1024, 1440]) {
  for (const locale of ["en", "ar"] as const) {
    test(`five hotel stages and guest summary remain usable ${width}px ${locale}`, async ({ page }) => {
      await page.setViewportSize({ width, height: 1000 });
      await visit(page, "/hotels/eastern-al-montazah");
      await selectLanguage(page, locale);
      await closeHeaderMenu(page);
      await page.getByRole("button", { name: /Expand All Rooms|عرض كل الغرف/, exact: true }).click();
      await page.getByRole("button", { name: /Select room|اختر الغرفة/, exact: true }).first().click();
      await expect(page.locator(".booking-progress li")).toHaveCount(5);
      await page.getByRole("link", { name: /Continue to guest details|المتابعة لبيانات الضيوف/ }).click();
      await page.getByLabel(/Lead guest name|اسم الضيف الرئيسي/, { exact: true }).fill("Fictional Guest");
      await page.getByLabel(/Contact email|البريد الإلكتروني/, { exact: true }).fill("guest@example.test");
      await page.getByLabel(/Contact phone|هاتف التواصل/, { exact: true }).fill("+20 100 000 0000");
      await page.getByLabel(/Guest 2 name|اسم الضيف 2/, { exact: true }).fill("Fictional Companion");
      await layout(page);
      await page.screenshot({ path: `test-results/hotel-guests-new-${width}-${locale}.png`, fullPage: true });
      await page.getByRole("button", { name: /Continue to cancellation policy|المتابعة لسياسة الإلغاء/ }).click();
      await expect(page).toHaveURL(/booking\/policy$/);
      await expect(page.locator('.booking-progress [aria-current="step"]')).toContainText(/3/);
      await expect(page.getByRole("button", { name: /Continue to Payment Details|المتابعة إلى بيانات الدفع/ })).toBeDisabled();
      await layout(page);
      if (width === 320 || width === 1440) expect((await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze()).violations).toEqual([]);
      await page.screenshot({ path: `test-results/hotel-policy-new-${width}-${locale}.png`, fullPage: true });
      await page.getByRole("checkbox", { name: /I have reviewed|راجعت معلومات/ }).check();
      await page.getByRole("link", { name: /Continue to Payment Details|المتابعة إلى بيانات الدفع/ }).click();
      await expect(page).toHaveURL(/booking\/payment$/);
      await expect(page.locator('.booking-progress [aria-current="step"]')).toContainText(/4/);
      await page.getByRole("link", { name: /^(Back|رجوع)$/ }).click();
      await expect(page).toHaveURL(/booking\/policy$/);
      await expect(page.getByRole("checkbox", { name: /I have reviewed|راجعت معلومات/ })).toBeChecked();
    });
  }
}


test("booking filter styling preserves selected feedback, apply and reset in both directions", async ({ page }) => {
  for (const width of [375, 1440]) {
    await page.setViewportSize({ width, height: 1000 });
    for (const locale of ["en", "ar"]) {
      await visit(page, "/bookings");
      await selectLanguage(page, locale);
      await closeHeaderMenu(page);
      const toggle = page.getByRole("button", { name: /^(Filters|التصفية)$/ });
      if (await toggle.isVisible()) await toggle.click();
      const filters = page.locator("#booking-filters");
      await expect(filters.getByRole("heading")).toContainText(/Booking Filters|تصفية الحجوزات/);
      await filters.getByRole("searchbox").fill("no such itinerary");
      await expect(filters.getByRole("status")).toContainText("1");
      await filters.getByRole("button", { name: /^(Apply|تطبيق)$/ }).click();
      await expect(page.locator('article[class*="bookingCard"]')).toHaveCount(0);
      await filters.getByRole("button", { name: /Reset filters|إعادة ضبط التصفية/ }).click();
      await expect(filters.getByRole("searchbox")).toHaveValue("");
      await expect(page.locator('article[class*="bookingCard"]').first()).toBeVisible();
      await layout(page);
      await page.screenshot({ path: `test-results/booking-filters-new-${width}-${locale}.png`, fullPage: true });
    }
  }
});
