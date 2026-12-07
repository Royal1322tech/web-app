import { selectLanguage } from "./helpers/header";
import { visit } from "./helpers/demo-login";
import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
for (const width of [375, 1440])
  test(`Car Rental remains discoverable and preserves hotel search at ${width}px`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 950 });
    await visit(page, "/");
    await page.locator("#hotel-search").getByRole("link", { name: "Car Rental", exact: true }).click();
    await expect(page).toHaveURL(/\/car-rental$/);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(
      "Car Rental for your clients",
    );
    await expect(
      page.getByText(
        "Browse self-drive vehicles at indicative daily rates, or prepare an enquiry for airport transfers.",
        { exact: true },
      ),
    ).toBeVisible();
    await page.reload();
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth + 1,
      ),
    ).toBeTruthy();
    // Phones: the bottom bar is the navigation (no header menu); wider screens use the main navigation.
    if (width < 768)
      await expect(page.locator("[data-mobile-bottom-nav]").getByRole("link", { name: "Cars", exact: true })).toHaveAttribute("aria-current", "page");
    else
      await expect(
        page
          .getByRole("navigation", { name: "Main navigation" })
          .getByRole("link", { name: "Car Rental", exact: true }),
      ).toHaveAttribute("aria-current", "page");
    await selectLanguage(page, "ar");
    await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(
      "تأجير السيارات لعملائك",
    );
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth + 1,
      ),
    ).toBeTruthy();
    await page.emulateMedia({ reducedMotion: "reduce" });
    const results = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa", "wcag21aa"])
      .analyze();
    expect(results.violations).toEqual([]);
    await page.screenshot({
      path: `test-results/car-rental-ar-${width}.png`,
      fullPage: true,
    });
  });
