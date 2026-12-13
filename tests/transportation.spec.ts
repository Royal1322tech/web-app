import { expect, test, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { visit } from "./helpers/demo-login";

/* The Transportation module with car with driver (port 4179). Self-drive rental is discontinued. */
test.use({ baseURL: "http://127.0.0.1:4179" });

const selfDrive = /self.?drive|car rental|rental records|تأجير السيارات|قيادة ذاتية|بدون سائق/i;
const fits = async (page: Page) => expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1);

test("car with driver is the search, beside airport transfers, categories and List your car", async ({ page }) => {
  await visit(page, "/transportation");
  await expect(page).toHaveTitle(/^Transportation/);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Transportation for your clients");
  const search = page.locator("#car-search");
  await expect(search.locator("[data-car-search]")).toBeVisible();
  // No tabs to choose between and no self-drive fields.
  await expect(search.getByRole("navigation")).toHaveCount(0);
  await expect(search.getByLabel("Return date")).toHaveCount(0);
  const cards = page.locator(".rental-service-card");
  await expect(cards.locator("strong")).toHaveText(["Car with Driver", "Airport Transfers"]);
  await expect(cards.nth(0)).toHaveAttribute("href", "/transportation#car-search");
  await expect(cards.nth(1)).toHaveAttribute("href", "/contact?subject=airport-transfers");

  const driver = page.locator("[data-car-rental-driver]");
  for (const [name, ride] of [["Hourly Rental", "hourly"], ["Half / Full Day", "half_full_day"], ["Point to Point", "point_to_point"], ["Airport Transfer", "airport"], ["Intercity Transfer", "intercity"]])
    await expect(driver.locator(`a[href="/transportation?ride=${ride}#car-search"]`)).toContainText(name);
  await expect(driver.locator("section[aria-labelledby=cwd-cats] li")).toHaveCount(6);
  await expect(driver.getByRole("link", { name: "List your car" })).toHaveAttribute("href", "/transportation/list-your-car");
  await expect(page.locator("main")).not.toContainText(selfDrive);
  await expect(page.locator('a[href*="/car-rental"]')).toHaveCount(0);

  // A service card opens the search with that service selected.
  await driver.getByRole("link", { name: /Intercity Transfer/ }).click();
  await expect(search.getByRole("radio", { name: /Intercity/ })).toBeChecked();
});

test("old Car Rental addresses arrive at the matching Transportation page", async ({ page }) => {
  await visit(page, "/transportation");
  for (const [from, to] of [
    ["/car-rental", "/transportation"],
    ["/car-rental?type=with-driver&ride=intercity", "/transportation?type=with-driver&ride=intercity"],
    ["/car-rental/with-driver", "/transportation"],
    ["/car-rental/with-driver/bookings", "/transportation/with-driver/bookings"],
    ["/car-rental/list-your-car", "/transportation/list-your-car"],
  ]) {
    await page.goto(from);
    await expect.poll(() => new URL(page.url()).pathname + new URL(page.url()).search).toBe(to);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  }
  await page.goto("/car-rental?service=chauffeur");
  await expect(page).toHaveURL(/\/contact\?subject=private-chauffeur$/);
});

test("removed self-drive addresses never reopen the discontinued flow", async ({ page }) => {
  await visit(page, "/transportation");
  for (const [from, to] of [
    ["/car-rental/search?pickup=Cairo&dropoff=Cairo&start=2030-11-20&end=2030-11-23", "/transportation"],
    ["/car-rental/vehicles/demo-city", "/transportation"],
    ["/car-rental/summary", "/transportation"],
    ["/car-rental/driver", "/transportation"],
    ["/car-rental/review", "/transportation"],
    ["/car-rental/payment", "/transportation"],
    ["/car-rental/bookings", "/transportation/with-driver/bookings"],
    ["/car-rental/bookings/RENTAL-DEMO-1", "/transportation/with-driver/bookings"],
    ["/car-rental/bookings/RENTAL-DEMO-1/tickets/new", "/transportation/with-driver/bookings"],
  ]) {
    await page.goto(from);
    await expect.poll(() => new URL(page.url()).pathname + new URL(page.url()).search).toBe(to);
    await expect(page.locator("main")).not.toContainText(selfDrive);
  }
  // No Transportation address brings it back either.
  for (const path of ["/transportation/search", "/transportation/summary", "/transportation/payment"]) {
    await page.goto(path);
    await expect(page.locator("#rental-search-form, .rental-service-card, [data-car-search]")).toHaveCount(0);
    await expect(page.locator("body")).not.toContainText(selfDrive);
  }
});

test("the airport transfer enquiry offers no self-drive", async ({ page }) => {
  for (const locale of ["en", "ar"]) {
    await visit(page, "/contact?subject=airport-transfers");
    await page.evaluate((value) => localStorage.setItem("royal-vacation.locale", value), locale);
    await page.reload();
    await expect(page.locator(".rental-enquiry-summary")).toBeVisible();
    await expect(page.locator("main")).not.toContainText(selfDrive);
  }
});

test("account menus lead to the transportation requests", async ({ page }) => {
  await visit(page, "/transactions");
  const link = page.getByRole("navigation", { name: "Workspace navigation" }).getByRole("link", { name: "Transportation Requests", exact: true });
  await link.click();
  await expect(page).toHaveURL(/\/transportation\/with-driver\/bookings$/);
});

test("the search button is the Royal Blue primary button and the page is accessible", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await visit(page, "/transportation");
  await expect(page.locator("#car-search").getByRole("button", { name: /Search/ })).toHaveCSS("background-color", "rgb(14, 77, 146)");
  expect((await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze()).violations).toEqual([]);
});

for (const locale of ["en", "ar"] as const) {
  test(`the two service cards and the navigation fit from 320px to 1920px in ${locale}`, async ({ page }) => {
    await page.addInitScript((value) => localStorage.setItem("royal-vacation.locale", value), locale);
    await visit(page, "/transportation");
    for (const width of [320, 360, 390, 430, 768, 801, 1024, 1280, 1440, 1920]) {
      await page.setViewportSize({ width, height: 900 });
      const cards = page.locator(".rental-service-card");
      await expect(cards).toHaveCount(2);
      const [first, second] = await Promise.all([cards.nth(0).boundingBox(), cards.nth(1).boundingBox()]);
      if (width > 800) {
        expect(Math.abs(first!.y - second!.y), `${width}px side by side`).toBeLessThan(5);
        expect(Math.abs(first!.width - second!.width), `${width}px balanced`).toBeLessThan(2);
      } else expect(second!.y, `${width}px stacked`).toBeGreaterThan(first!.y + first!.height - 1);
      await fits(page);
      if (width < 768) {
        // Every label of the bottom bar stays inside its own tab.
        const clipped = await page.locator("[data-mobile-bottom-nav] a").evaluateAll((links) => links.filter((link) => {
          const span = link.querySelector("span")!;
          const label = span.getBoundingClientRect();
          const tab = link.getBoundingClientRect();
          // Neither cut short with an ellipsis nor spilling into the next tab.
          return span.scrollWidth > span.clientWidth || label.left < tab.left - 0.5 || label.right > tab.right + 0.5;
        }).map((link) => link.textContent));
        expect(clipped, `${width}px bottom bar`).toEqual([]);
      }
    }
  });
}
