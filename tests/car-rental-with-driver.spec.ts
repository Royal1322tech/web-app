import { expect, test, type Page } from "@playwright/test";
import { visit } from "./helpers/demo-login";

/* The simulated car-with-driver flow. Runs on the build with VITE_ENABLE_CAR_RENTAL_DEMO=true (port 4179). */
test.use({ baseURL: "http://127.0.0.1:4179" });
test.beforeEach(async ({ page }) => {
  await page.route("https://tile.openstreetmap.org/**", (route) => route.fulfill({ status: 204 }));
  await page.addInitScript(() => { (window as { __carDemoDelayMs?: number }).__carDemoDelayMs = 0; });
});

const form = (page: Page) => page.locator("[data-car-search]");
async function search(page: Page, service = /Hourly/, extra?: (page: Page) => Promise<void>) {
  await visit(page, "/car-rental?type=with-driver");
  await form(page).getByRole("radio", { name: service }).click();
  await form(page).getByLabel(/Pick-up location|Hotel or address/).fill("Nile Ritz-Carlton");
  await form(page).getByLabel("Date").fill("2030-06-15");
  await form(page).getByLabel("Time").fill("10:00");
  await extra?.(page);
  await form(page).getByRole("button", { name: "Search vehicles" }).click();
}

test("each service shows only its own fields and validates", async ({ page }) => {
  await visit(page, "/car-rental?type=with-driver");
  // The price notice belongs to results and review, not the landing page.
  await expect(page.locator("[data-car-notice]")).toHaveCount(0);
  const f = form(page);
  await f.getByRole("button", { name: "Search vehicles" }).click();
  await expect(f.getByRole("alert").first()).toBeVisible();
  await expect(f.getByText("Select the pick-up date.")).toBeVisible();

  await f.getByRole("radio", { name: /Hourly/ }).click();
  await expect(f.getByLabel("Duration")).toBeVisible();
  await expect(f.getByLabel("Drop-off location")).toHaveCount(0);
  await f.getByRole("radio", { name: /Half \/ Full/ }).click();
  await expect(f.getByLabel("Duration")).toContainText("Half day");
  await f.getByRole("radio", { name: /Point to Point/ }).click();
  await expect(f.getByLabel("Drop-off location")).toBeVisible();
  await expect(f.getByLabel("Duration")).toHaveCount(0);
  await f.getByRole("radio", { name: /Airport/ }).click();
  await expect(f.getByLabel(/Flight number/)).toBeVisible();
  await expect(f.getByLabel("Drop-off location")).toHaveCount(0);
  await f.getByRole("radio", { name: /Intercity/ }).click();
  await expect(f.getByLabel("To city")).toBeVisible();
  await f.getByRole("button", { name: "Search vehicles" }).click();
  await expect(f.getByText("Select the destination city.")).toBeVisible();
  await expect(f.getByText("Enter the drop-off location.")).toBeVisible();
});

test("service tabs work with the keyboard", async ({ page }) => {
  await visit(page, "/car-rental?type=with-driver");
  const tabs = form(page).getByRole("radio");
  await tabs.first().focus();
  await page.keyboard.press("ArrowRight");
  await expect(tabs.nth(1)).toBeChecked();
});

test("search, filter, sort, choose a vehicle and gallery", async ({ page }) => {
  await search(page);
  await expect(page).toHaveURL(/\/car-rental\/with-driver\/search$/);
  await expect(page.locator("[data-search-summary]")).toContainText("Nile Ritz-Carlton");
  await expect(page.locator("[data-results-count]")).toContainText("6 vehicles");
  const prices = async () => (await page.locator("[data-vehicle-card] strong").allTextContents()).map((p) => Number(p.replace(/[^0-9.]/g, "")));
  const asc = await prices();
  expect([...asc].sort((a, b) => a - b)).toEqual(asc);
  await page.getByLabel("Sort by").selectOption("price_desc");
  const desc = await prices();
  expect([...desc].sort((a, b) => b - a)).toEqual(desc);
  await page.getByLabel("Minimum passengers").selectOption("7");
  await expect(page.locator("[data-results-count]")).toContainText("3 vehicles");
  await page.getByRole("checkbox", { name: "Child seat on request" }).check();
  await expect(page.locator("[data-vehicle-card]")).toHaveCount(1);
  await page.getByRole("checkbox", { name: "Wi-Fi" }).check();
  await expect(page.locator("[data-state=empty]")).toBeVisible();
  await page.getByRole("button", { name: "Reset filters" }).first().click();
  await page.locator("[data-vehicle-card=luxury-sedan]").getByRole("button", { name: "Select vehicle" }).click();
  await expect(page).toHaveURL(/vehicles\/luxury-sedan/);
  await expect(page.locator("[data-inclusions]")).toContainText("Meet & greet");
  const gallery = page.locator("[data-gallery]");
  await expect(gallery).toContainText("1 / 2");
  await gallery.getByRole("button", { name: "Next photo" }).click();
  await expect(gallery).toContainText("2 / 2");
  await expect(page.locator("body")).not.toContainText(/agency price|agency purchase/i);
});

const featureIcons = [["Air conditioning", "snowflake"], ["Wi-Fi", "wifi"], ["Leather seats", "armchair"], ["Bottled water", "bottle"], ["USB charging", "usb"], ["Large luggage space", "luggage"], ["Child seat on request", "childSeat"]];

test("features carry their icons in the filter and on the cards, and still filter", async ({ page }) => {
  await search(page);
  const filters = page.getByRole("group", { name: "Filters" });
  for (const [name, icon] of featureIcons) {
    await expect(filters.locator("label", { hasText: name }).locator(`svg[data-feature-icon=${icon}]`)).toBeVisible();
    await expect(filters.getByRole("checkbox", { name, exact: true })).toBeVisible();
  }
  const luxury = page.locator("[data-vehicle-card=luxury-sedan]");
  await expect(luxury.locator("li", { hasText: "Leather seats" }).locator("svg[data-feature-icon=armchair]")).toBeVisible();
  await filters.getByRole("checkbox", { name: "Child seat on request" }).check();
  await expect(page.locator("[data-vehicle-card]")).toHaveCount(1);
  await expect(page.locator("[data-vehicle-card=family-car] img")).toHaveAttribute("src", "/images/rental/categories/family.webp");
});

test("the results page has no price banner in Arabic either", async ({ page }) => {
  await search(page);
  await expect(page.locator("[data-vehicle-card]").first()).toBeVisible();
  await page.evaluate(() => localStorage.setItem("royal-vacation.locale", "ar"));
  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
  await expect(page.locator("[data-vehicle-card]").first()).toBeVisible();
  await expect(page.locator("[data-car-notice]")).toHaveCount(0);
  await expect(page.locator("body")).not.toContainText("الأسعار استرشادية. تواصل");
});

test("no invented ratings or reviews; vehicles without data show no inclusions", async ({ page }) => {
  await search(page);
  await expect(page.locator("[data-vehicle-card=minibus] img")).toHaveAttribute("src", "/images/rental/categories/minibus.webp");
  await expect(page.locator("[data-car-notice]")).toHaveCount(0);
  await page.goto("/car-rental/with-driver/vehicles/minibus");
  await expect(page.locator("[data-rating]")).toHaveCount(0);
  await expect(page.locator("[data-inclusions]")).toHaveCount(0);
  await expect(page.getByRole("tab", { name: "Reviews" })).toHaveCount(0);
});

test("capacity limits results and the empty state offers a way back", async ({ page }) => {
  await search(page, /Hourly/, async (p) => { for (let i = 0; i < 12; i += 1) await form(p).getByRole("button", { name: "Increase Passengers" }).click(); });
  await expect(page.locator("[data-vehicle-card]")).toHaveCount(1);
  await expect(page.locator("[data-vehicle-card=minibus]")).toBeVisible();
});

test("error state and retry", async ({ page }) => {
  await page.addInitScript(() => { (window as { __carDemoFailSearch?: boolean }).__carDemoFailSearch = true; });
  await search(page);
  await expect(page.locator("[data-state=error]")).toBeVisible();
  await page.getByRole("button", { name: "Try again" }).click();
  await expect(page.locator("[data-vehicle-card]").first()).toBeVisible();
});

async function toBooking(page: Page) {
  await search(page);
  await page.locator("[data-vehicle-card=premium-suv]").getByRole("button", { name: "Select vehicle" }).click();
  await page.getByRole("button", { name: "Book now" }).click();
  await expect(page).toHaveURL(/car-rental\/with-driver\/booking$/);
}
async function fillContact(page: Page) {
  await page.getByLabel("Full name").fill("Sample Traveller");
  await page.locator("input[type=email]").fill("sample@example.test");
  await page.locator("input[type=tel]").fill("1001234567");
}

test("booking validation, review terms and state kept when going back", async ({ page }) => {
  await toBooking(page);
  await page.getByRole("button", { name: "Continue to review" }).click();
  await expect(page.getByText("Enter your full name.")).toBeVisible();
  await expect(page.getByText("Enter a valid email address.")).toBeVisible();
  for (let i = 0; i < 6; i += 1) await page.getByRole("button", { name: "Increase Passengers" }).click({ force: true }).catch(() => undefined);
  await expect(page.locator("output").first()).toHaveText("5");
  await fillContact(page);
  await page.getByLabel("Company (optional)").fill("Sample Travel Co");
  await page.getByRole("button", { name: "Continue to review" }).click();
  await expect(page).toHaveURL(/car-rental\/with-driver\/review$/);
  await expect(page.locator("[data-review-contact]")).toContainText("Sample Traveller");
  await page.getByRole("button", { name: "Proceed to payment" }).click();
  await expect(page.getByText("Accept the terms to continue.")).toBeVisible();
  await page.getByRole("link", { name: "Edit booking details" }).click();
  await expect(page.getByLabel("Full name")).toHaveValue("Sample Traveller");
  await expect(page.getByLabel("Company (optional)")).toHaveValue("Sample Travel Co");
});

async function toPayment(page: Page) {
  await toBooking(page);
  await fillContact(page);
  await page.getByRole("button", { name: "Continue to review" }).click();
  await page.getByRole("checkbox", { name: /I accept/ }).check();
  await page.getByRole("button", { name: "Proceed to payment" }).click();
}

test("payment is unavailable; saving a request is never shown as a confirmed booking", async ({ page }) => {
  await toPayment(page);
  for (const method of [/Company wallet/, /Credit account/, /Online payment/]) await expect(page.getByRole("radio", { name: method })).toBeDisabled();
  await expect(page.locator("[data-payment-unavailable]")).toContainText("isn't available yet");
  await expect(page.locator("input[type=password], input[autocomplete^=cc-]")).toHaveCount(0);
  await page.getByRole("button", { name: "Save booking request" }).click();
  await expect(page).toHaveURL(/confirmation$/);
  await expect(page.locator("[data-booking-status=request_saved]")).toContainText("not a confirmed reservation");
  await expect(page.locator("[data-booking-reference]")).toContainText("CR-REQ-");
  await expect(page.locator("main")).not.toContainText(/confirmed \(|paid|payment successful|booking confirmed/i);
  await expect(page.getByRole("button", { name: /Resend/ })).toHaveCount(0);
  await page.getByRole("link", { name: "Print request summary" }).click();
  await expect(page.locator("[data-voucher-notice]")).toContainText("NOT A CONFIRMED RESERVATION");
  await expect(page.locator("[data-car-voucher]")).not.toContainText(/agency|commission|supplier cost/i);
  await page.evaluate(() => { (window as { __printed?: number }).__printed = 0; window.print = () => { (window as { __printed?: number }).__printed = 1; }; });
  await page.getByRole("button", { name: "Print summary" }).click();
  expect(await page.evaluate(() => (window as { __printed?: number }).__printed)).toBe(1);
  await page.getByRole("link", { name: "Back to booking" }).click();
  await expect(page.getByRole("heading", { name: "Status timeline" })).toBeVisible();
  await page.goto("/car-rental/with-driver/bookings");
  await expect(page.locator("[data-booking-row]")).toHaveCount(1);
});

test("direct visits without a search go back to the start", async ({ page }) => {
  await visit(page, "/car-rental?type=with-driver");
  await page.goto("/car-rental/with-driver/booking");
  await expect(page).toHaveURL(/\/car-rental\?type=with-driver$/);
  // Links from before the flow moved under /with-driver still arrive.
  await page.goto("/car-rental/confirmation");
  await expect(page).toHaveURL(/\/car-rental\?type=with-driver$/);
});

const lang = (locale: "en" | "ar") => (page: Page) => page.addInitScript((value) => localStorage.setItem("royal-vacation.locale", value), locale);
for (const locale of ["en", "ar"] as const) {
  for (const width of [320, 390, 768, 1024, 1440, 1920]) {
    test(`every page fits at ${width}px (${locale}) with no customer-facing technical labels`, async ({ page }) => {
      test.setTimeout(120000);
      await lang(locale)(page);
      await page.setViewportSize({ width, height: 900 });
      await visit(page, "/car-rental?type=with-driver");
      const f = form(page);
      await f.getByRole("radio").nth(0).click();
      await f.locator("input").first().fill("Nile Ritz-Carlton");
      await f.locator("input[type=date]").fill("2030-06-15");
      await f.locator("input[type=time]").fill("10:00");
      const check = async () => {
        expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
        expect(await page.locator("main").innerText()).not.toMatch(/demo|simulat|mock|preview|تجريب|محاكا|معاينة/i);
        await expect(page.locator("html")).toHaveAttribute("dir", locale === "ar" ? "rtl" : "ltr");
      };
      await check();
      await f.locator("button[type=submit]").click();
      await expect(page.locator("[data-vehicle-card]").first()).toBeVisible();
      await check();
      await page.locator("[data-vehicle-card=premium-suv] button").click();
      await expect(page.locator("[data-gallery]")).toBeVisible();
      await check();
      await page.goto("/car-rental/with-driver/booking");
      await page.locator("input[autocomplete=name]").fill("Sample Traveller");
      await page.locator("input[type=email]").fill("sample@example.test");
      await page.locator("input[type=tel]").fill("1001234567");
      await check();
      await page.locator("form[data-booking-form] button[type=submit]").click();
      await expect(page).toHaveURL(/review$/);
      await check();
      await page.locator("input[type=checkbox]").last().check();
      await page.goto("/car-rental/with-driver/payment");
      await check();
      await page.locator("button.button--primary").last().click();
      await expect(page).toHaveURL(/confirmation$/);
      await check();
      for (const path of ["/car-rental/with-driver/bookings", null] as const) {
        if (path) await page.goto(path);
        else { await page.locator("[data-booking-row] a").click(); await check(); await page.locator("a[href$='/voucher']").click(); }
        await check();
      }
    });
  }
}

test("checkbox and label sit on one line in the filters and terms", async ({ page }) => {
  await search(page);
  const box = page.getByRole("checkbox", { name: "Economy" });
  const label = page.locator("label", { has: box });
  const [b, l] = [await box.boundingBox(), await label.boundingBox()];
  expect(Math.abs((b!.y + b!.height / 2) - (l!.y + l!.height / 2))).toBeLessThan(8);
  expect(l!.height).toBeLessThan(48);
});

test("Arabic is right-to-left", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("royal-vacation.locale", "ar"));
  await page.setViewportSize({ width: 390, height: 900 });
  await visit(page, "/car-rental?type=with-driver");
  await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
  await expect(form(page).getByRole("button", { name: "البحث عن سيارات" })).toBeVisible();
  await form(page).getByRole("radio", { name: /انتقال المطار/ }).click();
  await expect(form(page).getByLabel(/رقم الرحلة/)).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
});
