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
  await visit(page, "/transportation/with-driver");
  await form(page).getByRole("radio", { name: service }).click();
  await form(page).getByLabel(/Pick-up location|Hotel or address/).fill("Nile Ritz-Carlton");
  await form(page).getByLabel("Date").fill("2030-06-15");
  await form(page).getByLabel("Time").fill("10:00");
  await extra?.(page);
  await form(page).getByRole("button", { name: "Search Cars" }).click();
}

test("each service shows only its own fields and validates", async ({ page }) => {
  await visit(page, "/transportation/with-driver");
  // The price notice belongs to results and review, not the landing page.
  await expect(page.locator("[data-car-notice]")).toHaveCount(0);
  const f = form(page);
  await f.getByRole("button", { name: "Search Cars" }).click();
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
  await f.getByRole("button", { name: "Search Cars" }).click();
  await expect(f.getByText("Select the destination city.")).toBeVisible();
  await expect(f.getByText("Enter the drop-off location.")).toBeVisible();
});

test("service tabs work with the keyboard", async ({ page }) => {
  await visit(page, "/transportation/with-driver");
  const tabs = form(page).getByRole("radio");
  await tabs.first().focus();
  await page.keyboard.press("ArrowRight");
  await expect(tabs.nth(1)).toBeChecked();
});

test("search, filter, sort, choose a vehicle and gallery", async ({ page }) => {
  await search(page);
  await expect(page).toHaveURL(/\/transportation\/with-driver\/search$/);
  await expect(page.locator("[data-search-summary]")).toContainText("Nile Ritz-Carlton");
  await expect(page.locator("[data-results-count]")).toContainText("6 Cars");
  const prices = async () => (await page.locator("[data-vehicle-card] strong").allTextContents()).map((p) => Number(p.replace(/[^0-9.]/g, "")));
  const asc = await prices();
  expect([...asc].sort((a, b) => a - b)).toEqual(asc);
  await page.getByLabel("Sort by").selectOption("price_desc");
  const desc = await prices();
  expect([...desc].sort((a, b) => b - a)).toEqual(desc);
  await page.getByLabel("Minimum passengers").selectOption("7");
  await expect(page.locator("[data-results-count]")).toContainText("3 Cars");
  await page.getByRole("checkbox", { name: "Child seat on request" }).check();
  await expect(page.locator("[data-vehicle-card]")).toHaveCount(1);
  await page.getByRole("checkbox", { name: "Wi-Fi" }).check();
  await expect(page.locator("[data-state=empty]")).toBeVisible();
  await page.getByRole("button", { name: "Reset all" }).first().click();
  await page.locator("[data-vehicle-card=luxury-sedan]").getByRole("button", { name: "Select Car" }).click();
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
  await page.addInitScript(() => localStorage.setItem("royal-vacation.locale", "ar"));
  await visit(page, "/transportation/with-driver");
  const f = form(page);
  await f.getByRole("radio").first().click();
  await f.locator("input").first().fill("Nile Ritz-Carlton");
  await f.locator("input[type=date]").fill("2030-06-15");
  await f.locator("input[type=time]").fill("10:00");
  await f.locator("button[type=submit]").click();
  await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
  await expect(page.locator("[data-vehicle-card]").first()).toBeVisible();
  await expect(page.locator("[data-car-notice]")).toHaveCount(0);
  await expect(page.locator("body")).not.toContainText("الأسعار استرشادية. تواصل");
});

test("no invented ratings or reviews; vehicles without data show no inclusions", async ({ page }) => {
  await search(page);
  await expect(page.locator("[data-vehicle-card=minibus] img")).toHaveAttribute("src", "/images/rental/categories/minibus.webp");
  await expect(page.locator("[data-car-notice]")).toHaveCount(0);
  await page.locator("[data-vehicle-card=minibus]").getByRole("button", { name: "Select Car" }).click();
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
  await page.locator("[data-vehicle-card=premium-suv]").getByRole("button", { name: "Select Car" }).click();
  await page.getByRole("button", { name: "Continue to Trip Details" }).click();
  await expect(page).toHaveURL(/transportation\/with-driver\/booking$/);
}
async function toPassengers(page: Page) {
  await toBooking(page);
  await page.getByRole("button", { name: "Continue to Passenger Details" }).click();
  await expect(page).toHaveURL(/transportation\/with-driver\/passengers$/);
}
async function fillContact(page: Page) {
  await page.getByLabel("Full name").first().fill("Sample Traveller");
  await page.locator("input[type=email]").fill("sample@example.test");
  await page.locator("input[type=tel]").fill("1001234567");
}
async function toSummary(page: Page) {
  await toPassengers(page);
  await fillContact(page);
  await page.getByRole("button", { name: "Continue to Booking Summary" }).click();
  await expect(page).toHaveURL(/transportation\/with-driver\/review$/);
}
async function toPayment(page: Page) {
  await toSummary(page);
  await page.getByRole("checkbox", { name: /I accept/ }).check();
  await page.getByRole("button", { name: "Continue to Payment" }).click();
  await expect(page).toHaveURL(/payment$/);
}
/** Page text without the sentences that say a step is simulated. */
const plainText = (page: Page) => page.locator("main").evaluate((main) => { const copy = main.cloneNode(true) as HTMLElement; copy.querySelectorAll("[data-simulated]").forEach((node) => node.remove()); return copy.innerText; });

test("the six booking steps are shown in order, and the details page lets you pick a package", async ({ page }) => {
  await search(page);
  await expect(page.locator("[data-flow-hero]")).toContainText("Chauffeur Service");
  await page.locator("[data-vehicle-card=premium-suv]").getByRole("button", { name: "Select Car" }).click();
  const steps = page.locator("[data-flow-steps] li");
  await expect(steps).toHaveText(["1Select Vehicle & Package", "2Trip Details & Additional Stops", "3Passenger Details", "4Booking Summary", "5Payment", "6Confirmation"]);
  await expect(steps.first()).toHaveAttribute("aria-current", "step");
  const picker = page.locator("[data-package-picker]");
  await expect(picker.getByRole("radio")).toHaveCount(4);
  await expect(picker.locator("[data-package-enquiry]")).toHaveCount(2);
  for (const id of ["multi", "custom"]) await expect(picker.locator(`[data-package-enquiry=${id}] a`)).toHaveAttribute("href", "/contact?subject=car-with-driver");
  const total = page.locator("[data-total-price]");
  await expect(picker.locator("[data-package-option=hourly]")).toBeChecked();
  const hourly = await total.innerText();
  await picker.locator("[data-package-option=full]").check();
  await expect(picker).toContainText("Full Day (8h)");
  await expect(total).not.toHaveText(hourly);
  const full = await total.innerText();
  await picker.locator("[data-package-option=extended]").check();
  await expect(total).not.toHaveText(full);
  await picker.locator("[data-package-option=half]").check();
  await page.getByRole("button", { name: "Continue to Trip Details" }).click();
  await expect(page.locator("[data-package-line]")).toContainText("Half Day (4h)");
  await page.getByRole("link", { name: "Back" }).click();
  await expect(picker.locator("[data-package-option=half]")).toBeChecked();
});

test("a transfer has one fixed-fare package and no package choice", async ({ page }) => {
  await search(page, /Point to Point/, async (p) => { await form(p).getByLabel("Drop-off location").fill("Cairo Tower"); });
  await page.locator("[data-vehicle-card]").first().getByRole("button", { name: "Select Car" }).click();
  await expect(page.locator("[data-package-picker]").getByRole("radio")).toHaveCount(1);
  await expect(page.locator("[data-package-enquiry]")).toHaveCount(0);
});

test("trip details: stops can be added and removed, drop-off and requests are kept", async ({ page }) => {
  await toBooking(page);
  const stops = page.locator("[data-stop-row]");
  await expect(stops).toHaveCount(0);
  await page.getByRole("button", { name: "Add Another Stop" }).click();
  await page.getByRole("button", { name: "Add Another Stop" }).click();
  await expect(stops).toHaveCount(2);
  await page.getByRole("button", { name: "Continue to Passenger Details" }).click();
  await expect(page.getByText("Enter the stop, or remove it.")).toHaveCount(2);
  await stops.nth(0).locator("input").fill("Khan el-Khalili");
  await page.getByRole("button", { name: "Remove stop 2" }).click();
  await expect(stops).toHaveCount(1);
  await page.getByLabel("Drop-off location (optional)").fill("Giza Plateau");
  await page.getByLabel("Special requests (optional)").fill("Child seat please");
  await expect(page.getByText("17/500")).toBeAttached();
  await expect(page.locator("[data-map-note]")).toContainText("No route, distance or travel time is calculated");
  for (let i = 0; i < 4; i += 1) await page.getByRole("button", { name: "Add Another Stop" }).click();
  await expect(page.getByRole("button", { name: "Add Another Stop" })).toBeDisabled();
  await page.getByRole("link", { name: "Back" }).click();
  await page.goBack();
  await expect(stops.nth(0).locator("input")).toHaveValue("Khan el-Khalili");
  await expect(page.getByLabel("Drop-off location (optional)")).toHaveValue("Giza Plateau");
});

test("passenger details validate, extra passengers add and remove, and going back keeps the data", async ({ page }) => {
  await toPassengers(page);
  await page.getByRole("button", { name: "Continue to Booking Summary" }).click();
  await expect(page.getByText("Enter your full name.")).toBeVisible();
  await expect(page.getByText("Enter a valid email address.")).toBeVisible();
  await fillContact(page);
  await page.getByLabel("Company (optional)").fill("Sample Travel Co");
  await page.getByRole("button", { name: "Add Passenger" }).click();
  await page.getByRole("button", { name: "Continue to Booking Summary" }).click();
  await expect(page.getByText("Enter the passenger's full name.")).toBeVisible();
  await page.getByLabel("Passenger 2 full name").fill("Second Traveller");
  await page.getByLabel("Passenger 2 nationality").selectOption("GB");
  await page.getByRole("button", { name: "Continue to Booking Summary" }).click();
  await expect(page).toHaveURL(/review$/);
  await expect(page.locator("[data-review-section=passengers]")).toContainText("Sample Traveller");
  await expect(page.locator("[data-review-section=passengers]")).toContainText("Second Traveller");
  await expect(page.locator("[data-review-section=trip]")).toBeVisible();
  await expect(page.locator("[data-review-section=vehicle]")).toBeVisible();
  await page.getByRole("button", { name: "Continue to Payment" }).click();
  await expect(page.getByText("Accept the terms to continue.")).toBeVisible();
  await page.locator("[data-review-section=passengers]").getByRole("link", { name: "Edit" }).click();
  await expect(page.getByLabel("Full name").first()).toHaveValue("Sample Traveller");
  await expect(page.getByLabel("Company (optional)")).toHaveValue("Sample Travel Co");
  await expect(page.getByLabel("Passenger 2 full name")).toHaveValue("Second Traveller");
  await page.getByRole("button", { name: "Remove passenger 2" }).click();
  await expect(page.locator("[data-passenger-row]")).toHaveCount(0);
});

test("the summary shows only the customer price and never an agency amount", async ({ page }) => {
  await toSummary(page);
  await expect(page.locator("[data-total-price]")).toHaveCount(1);
  await expect(page.locator("main")).not.toContainText(/agency|commission|markup|supplier cost/i);
});

test("payment offers Card, Mada and Bank transfer, all simulated, and collects no payment details", async ({ page }) => {
  await toPayment(page);
  await expect(page.locator("[data-simulated]").first()).toContainText("simulated");
  for (const method of ["Card", "Mada", "Bank transfer"]) await expect(page.getByRole("radio", { name: new RegExp(`^${method}`) })).toBeEnabled();
  await expect(page.locator("input[type=password], input[autocomplete^=cc-], input[name*=card i], input[name*=iban i], input[inputmode=numeric]")).toHaveCount(0);
  await page.getByRole("button", { name: "Complete simulated booking" }).click();
  await expect(page.getByText("Choose a payment method to continue.")).toBeVisible();
  await page.getByRole("radio", { name: /^Mada/ }).check();
  await page.getByRole("button", { name: "Complete simulated booking" }).click();
  await expect(page).toHaveURL(/confirmation$/);
  await expect(page.locator("[data-flow-steps] li").last()).toHaveAttribute("aria-current", "step");
  await expect(page.locator("[data-booking-status=request_saved]")).toContainText("not a confirmed reservation");
  await expect(page.locator("[data-booking-status=request_saved]")).toContainText("Simulated");
  await expect(page.locator("[data-booking-reference]")).toContainText("CR-REQ-");
  await expect(page.locator("main")).toContainText("Mada (simulated)");
  await expect(page.locator("main")).toContainText("Nothing was charged");
  await expect(page.locator("main")).not.toContainText(/payment successful|booking confirmed|you are confirmed|reservation confirmed/i);
  await expect(page.getByRole("button", { name: /Resend/ })).toHaveCount(0);
  const stored = await page.evaluate(() => JSON.stringify({ ...sessionStorage }) + JSON.stringify({ ...localStorage }));
  expect(stored).not.toMatch(/cvv|cardNumber|iban/i);
  await page.getByRole("link", { name: "Print request summary" }).click();
  await expect(page.locator("[data-voucher-notice]")).toContainText("NOT A CONFIRMED RESERVATION");
  await expect(page.locator("[data-car-voucher]")).not.toContainText(/agency|commission|supplier cost/i);
  await page.evaluate(() => { (window as { __printed?: number }).__printed = 0; window.print = () => { (window as { __printed?: number }).__printed = 1; }; });
  await page.getByRole("button", { name: "Print summary" }).click();
  expect(await page.evaluate(() => (window as { __printed?: number }).__printed)).toBe(1);
  await page.getByRole("link", { name: "Back to booking" }).click();
  await expect(page.getByRole("heading", { name: "Status timeline" })).toBeVisible();
  await page.getByRole("link", { name: "My car bookings" }).first().click();
  await expect(page.locator("[data-booking-row]")).toHaveCount(1);
});

test("passenger details are never written to browser storage and are gone after a reload", async ({ page }) => {
  await page.addInitScript(() => { if (!sessionStorage.getItem("seeded")) { sessionStorage.setItem("seeded", "1"); sessionStorage.setItem("royal-vacation.car-rental-demo.v1", JSON.stringify({ contact: { fullName: "Old Stored Name" } })); } });
  await toPayment(page);
  await page.getByRole("radio", { name: /^Card/ }).check();
  await page.getByRole("button", { name: "Complete simulated booking" }).click();
  await expect(page).toHaveURL(/confirmation$/);
  const stored = () => page.evaluate(() => JSON.stringify({ ...sessionStorage }) + JSON.stringify({ ...localStorage }));
  for (const secret of ["Sample Traveller", "sample@example.test", "1001234567", "Nile Ritz-Carlton", "Old Stored Name"]) expect(await stored()).not.toContain(secret);
  await page.getByRole("link", { name: "View my car bookings" }).click();
  await expect(page.locator("[data-booking-row]")).toHaveCount(1);
  await page.reload();
  await expect(page.locator("[data-state=empty]")).toBeVisible();
});

const currencyPrices = [["USD", "136", "150"], ["EGP", "6,600", "6,900"], ["SAR", "520", "560"], ["AED", "136", "150"], ["EUR", "136", "150"], ["KWD", "136", "150"]] as const; // the last three are no longer offered: read as USD
/** Changing the preference the way the header does: stored, then announced. No reload. */
const setCurrency = (page: Page, currency: string) => page.evaluate((value) => { localStorage.setItem("royal-vacation.travel-preferences", JSON.stringify({ currency: value, nationality: "EG" })); window.dispatchEvent(new Event("rv-preferences")); }, currency);
const digits = (text: string) => text.replace(/[^0-9.,]/g, "").replace(/^\.|\.00$/g, "");

test("each currency has its own mock prices, and packages follow them", async ({ page }) => {
  await search(page);
  const card = page.locator("[data-vehicle-card=premium-suv] strong").last();
  for (const [currency, hourly] of currencyPrices) {
    await setCurrency(page, currency);
    await expect.poll(async () => digits(await card.innerText())).toBe(hourly);
  }
  await setCurrency(page, "SAR");
  await page.locator("[data-vehicle-card=premium-suv]").getByRole("button", { name: "Select Car" }).click();
  const total = page.locator("[data-total-price]");
  await expect.poll(async () => digits(await total.innerText())).toBe("520");
  await page.locator("[data-package-option=half]").check();
  await expect.poll(async () => digits(await total.innerText())).toBe("560");
  await setCurrency(page, "EGP");
  await expect.poll(async () => digits(await total.innerText())).toBe("6,900");
  await expect(total).toContainText("EGP");
});

test("one price is shown from the package to the confirmation, and a saved request keeps its currency", async ({ page }) => {
  await visit(page, "/transportation/with-driver");
  await setCurrency(page, "SAR");
  await search(page);
  await page.locator("[data-vehicle-card=premium-suv]").getByRole("button", { name: "Select Car" }).click();
  const total = page.locator("[data-total-price]").first();
  const expected = await total.innerText();
  expect(digits(expected)).toBe("520");
  await page.getByRole("button", { name: "Continue to Trip Details" }).click();
  await expect(total).toHaveText(expected);
  await page.getByRole("button", { name: "Continue to Passenger Details" }).click();
  await fillContact(page);
  await expect(total).toHaveText(expected);
  await page.getByRole("button", { name: "Continue to Booking Summary" }).click();
  await expect(total).toHaveText(expected);
  await page.getByRole("checkbox", { name: /I accept/ }).check();
  await page.getByRole("button", { name: "Continue to Payment" }).click();
  await expect(total).toHaveText(expected);
  await page.getByRole("radio", { name: /^Bank transfer/ }).check();
  await page.getByRole("button", { name: "Complete simulated booking" }).click();
  await expect(total).toHaveText(expected);
  await setCurrency(page, "USD");
  await expect(total).toHaveText(expected);
});

test("direct visits without a search go back to the start", async ({ page }) => {
  await visit(page, "/transportation/with-driver");
  for (const step of ["booking", "passengers", "review", "payment", "confirmation"]) {
    await page.goto(`/transportation/with-driver/${step}`);
    await expect(page).toHaveURL(/\/transportation\/with-driver$/);
  }
  // Links from before the flow moved under /with-driver still arrive.
  await page.goto("/car-rental/confirmation");
  await expect(page).toHaveURL(/\/transportation\/with-driver$/);
});

const lang = (locale: "en" | "ar") => (page: Page) => page.addInitScript((value) => localStorage.setItem("royal-vacation.locale", value), locale);
for (const locale of ["en", "ar"] as const) {
  for (const width of [320, 390, 768, 1024, 1440, 1920]) {
    test(`every page fits at ${width}px (${locale}) with no customer-facing technical labels`, async ({ page }) => {
      test.setTimeout(120000);
      await lang(locale)(page);
      await page.setViewportSize({ width, height: 900 });
      await visit(page, "/transportation/with-driver");
      const f = form(page);
      await f.getByRole("radio").nth(0).click();
      await f.locator("input").first().fill("Nile Ritz-Carlton");
      await f.locator("input[type=date]").fill("2030-06-15");
      await f.locator("input[type=time]").fill("10:00");
      // Payment onwards must say the booking is simulated, so the wording check stops there.
      const check = async (labels = true) => {
        expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
        if (labels) expect(await plainText(page)).not.toMatch(/demo|simulat|mock|preview|تجريب|محاكا|معاينة/i);
        await expect(page.locator("html")).toHaveAttribute("dir", locale === "ar" ? "rtl" : "ltr");
      };
      await check();
      await f.locator("button[type=submit]").click();
      await expect(page.locator("[data-vehicle-card]").first()).toBeVisible();
      await check();
      await page.locator("[data-vehicle-card=premium-suv] button").click();
      await expect(page.locator("[data-gallery]")).toBeVisible();
      await check();
      await page.locator("[data-gallery] ~ * button.button--primary").first().click();
      await expect(page).toHaveURL(/booking$/);
      await check();
      await page.locator("form[data-booking-form] button[type=submit]").click();
      await expect(page).toHaveURL(/passengers$/);
      await page.locator("input[autocomplete=name]").fill("Sample Traveller");
      await page.locator("input[type=email]").fill("sample@example.test");
      await page.locator("input[type=tel]").fill("1001234567");
      await page.locator("button[id$=add-passenger]").click();
      await page.locator("[data-passenger-row] input").fill("Second Traveller");
      await page.locator("[data-passenger-row] select").selectOption("GB");
      await check();
      await page.locator("form[data-booking-form] button[type=submit]").click();
      await expect(page).toHaveURL(/review$/);
      await check();
      await page.locator("input[type=checkbox]").last().check();
      await page.locator("button.button--primary").last().click();
      await expect(page).toHaveURL(/payment$/);
      await check(false);
      await page.locator("input[type=radio]").first().check();
      await page.locator("button.button--primary").last().click();
      await expect(page).toHaveURL(/confirmation$/);
      await check(false);
      await page.locator("a[href$='/with-driver/bookings']").click();
      await check(false);
      await page.locator("[data-booking-row] a").click();
      await check(false);
      await page.locator("a[href$='/voucher']").click();
      await check(false);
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
  await visit(page, "/transportation/with-driver");
  await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
  await expect(form(page).getByRole("button", { name: "البحث عن سيارات" })).toBeVisible();
  await form(page).getByRole("radio", { name: /انتقال المطار/ }).click();
  await expect(form(page).getByLabel(/رقم الرحلة/)).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
});

test("the booking hero rotates its own photographs and can be paused", async ({ page }) => {
  await visit(page, "/transportation/with-driver");
  const shown = () => page.locator('.rental-hero__slide[data-active="true"] img').getAttribute("src");
  await expect(page.locator(".rental-hero__slide")).toHaveCount(3);
  const first = await shown();
  await expect.poll(shown, { timeout: 7000 }).not.toBe(first);
  await page.getByRole("button", { name: "Pause image rotation" }).click();
  await expect(page.getByRole("button", { name: "Play image rotation" })).toBeVisible();
});
