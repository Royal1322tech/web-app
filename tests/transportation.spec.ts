import { expect, test, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { visit } from "./helpers/demo-login";

/* The Transportation module with car with driver (port 4179). Self-drive rental is discontinued. */
test.use({ baseURL: "http://127.0.0.1:4179" });

const selfDrive = /self.?drive|car rental|rental records|تأجير السيارات|قيادة ذاتية|بدون سائق/i;
const fits = async (page: Page) => expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1);

test("Transportation offers three entry points: Chauffeur Services, Add Your Car and Group Transportation", async ({ page }) => {
  await visit(page, "/transportation");
  await expect(page).toHaveTitle(/^Transportation/);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Transportation Services");
  // The old search, tabs, map, service cards, categories and List your car banner are gone from this page.
  await expect(page.locator("[data-car-search], #car-search, [data-car-rental-driver]")).toHaveCount(0);
  const cards = page.locator(".rental-service-card");
  await expect(cards.locator("strong")).toHaveText(["Chauffeur Services", "Add Your Car", "Group Transportation"]);
  await expect(cards.nth(0)).toHaveAttribute("href", "/transportation/chauffeur");
  await expect(cards.nth(1)).toHaveAttribute("href", "/transportation/add-your-car");
  await expect(cards.nth(2)).toHaveAttribute("href", "/group-quotation");
  await expect(page.locator("main")).not.toContainText(selfDrive);
  await expect(page.locator('a[href*="/car-rental"]')).toHaveCount(0);
});

test("Chauffeur Services offers Airport Transfer and Book Your Car", async ({ page }) => {
  await visit(page, "/transportation/chauffeur");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Chauffeur Services");
  const cards = page.locator(".rental-service-card");
  await expect(cards.locator("strong")).toHaveText(["Airport Transfer", "Book Your Car"]);
  // The airport transfer enquiry is the existing one, reached from here.
  await expect(cards.nth(0)).toHaveAttribute("href", "/contact?subject=airport-transfers");
  await expect(cards.nth(1)).toHaveAttribute("href", "/transportation/with-driver");
  await cards.nth(1).click();
  await expect(page).toHaveURL(/\/transportation\/with-driver$/);
});

test("Book Your Car holds the search, the rental packages and the fleet categories", async ({ page }) => {
  await visit(page, "/transportation/with-driver");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Book Your Car");
  const search = page.locator("#car-search");
  await expect(search.locator("[data-car-search]")).toBeVisible();
  // No self-drive fields.
  await expect(search.getByLabel("Return date")).toHaveCount(0);
  const driver = page.locator("[data-car-rental-driver]");
  await expect(driver.locator("section[aria-labelledby=byc-packages] li")).toHaveCount(6);
  await expect(driver.locator("[data-package=full]")).toHaveAttribute("href", "/transportation/with-driver?ride=half_full_day&day=full#car-search");
  // The two packages with no matching service open the existing enquiry.
  for (const id of ["multi", "custom"]) await expect(driver.locator(`[data-package=${id}]`)).toHaveAttribute("href", "/contact?subject=car-with-driver");
  const fleet = driver.locator("section[aria-labelledby=byc-fleet] img");
  await expect(fleet).toHaveCount(6);
  await driver.getByRole("button", { name: "View all vehicles" }).click();
  for (const [index, id] of ["luxury", "suv", "van", "minibus", "economy", "family"].entries()) {
    await expect(fleet.nth(index)).toHaveAttribute("src", `/images/rental/categories/${id}.webp`);
    await fleet.nth(index).scrollIntoViewIfNeeded();
    await expect.poll(() => fleet.nth(index).evaluate((image: HTMLImageElement) => image.complete && image.naturalWidth > 0)).toBe(true);
  }
  await expect(page.locator("main")).not.toContainText(/self.?drive|rental records|قيادة ذاتية|بدون سائق/i);
  // A package opens the search with that service selected.
  await driver.locator("[data-package=full]").click();
  await expect(search.getByRole("radio", { name: /Half \/ Full Day/ })).toBeChecked();
});

test("old Car Rental addresses arrive at the matching Transportation page", async ({ page }) => {
  await visit(page, "/transportation");
  for (const [from, to] of [
    ["/car-rental", "/transportation"],
    ["/car-rental?type=with-driver&ride=intercity", "/transportation?type=with-driver&ride=intercity"],
    ["/car-rental/with-driver", "/transportation/with-driver"],
    ["/car-rental/with-driver/bookings", "/transportation/with-driver/bookings"],
    ["/car-rental/list-your-car", "/transportation/add-your-car"],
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
  await visit(page, "/transportation/with-driver");
  await expect(page.locator("#car-search").getByRole("button", { name: /Search/ })).toHaveCSS("background-color", "rgb(14, 77, 146)");
  expect((await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze()).violations).toEqual([]);
});

for (const locale of ["en", "ar"] as const) {
  test(`the three service cards and the navigation fit from 320px to 1920px in ${locale}`, async ({ page }) => {
    await page.addInitScript((value) => localStorage.setItem("royal-vacation.locale", value), locale);
    await visit(page, "/transportation");
    for (const width of [320, 360, 390, 430, 768, 801, 1024, 1280, 1440, 1920]) {
      await page.setViewportSize({ width, height: 900 });
      const cards = page.locator(".rental-service-card");
      await expect(cards).toHaveCount(3);
      const [first, second, third] = await Promise.all([0, 1, 2].map((index) => cards.nth(index).boundingBox()));
      if (width >= 1000) {
        for (const other of [second, third]) {
          expect(Math.abs(first!.y - other!.y), `${width}px one row`).toBeLessThan(5);
          expect(Math.abs(first!.width - other!.width), `${width}px balanced`).toBeLessThan(2);
          expect(Math.abs(first!.height - other!.height), `${width}px equal heights`).toBeLessThan(2);
        }
      } else if (width > 640) {
        expect(Math.abs(first!.y - second!.y), `${width}px two columns`).toBeLessThan(5);
        expect(third!.y, `${width}px third card on its own row`).toBeGreaterThan(first!.y + first!.height - 1);
      } else {
        expect(second!.y, `${width}px stacked`).toBeGreaterThan(first!.y + first!.height - 1);
        expect(third!.y, `${width}px stacked`).toBeGreaterThan(second!.y + second!.height - 1);
      }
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

test("an airport transfer enquiry highlights Transportation; the general contact page highlights Contact Us", async ({ page }) => {
  await visit(page, "/transportation/chauffeur");
  const nav = page.getByRole("navigation", { name: "Main navigation" });
  await page.locator(".rental-service-card").first().click();
  await expect(page).toHaveURL(/subject=airport-transfers/);
  await expect(nav.getByRole("link", { name: "Transportation" })).toHaveAttribute("aria-current", "page");
  await expect(nav.getByRole("link", { name: "Contact Us" })).not.toHaveAttribute("aria-current", "page");
  await nav.getByRole("link", { name: "Contact Us" }).click();
  await expect(nav.getByRole("link", { name: "Contact Us" })).toHaveAttribute("aria-current", "page");
  await expect(nav.getByRole("link", { name: "Transportation" })).not.toHaveAttribute("aria-current", "page");
});
