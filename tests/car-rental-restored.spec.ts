import { expect, test } from "@playwright/test";
import { visit } from "./helpers/demo-login";

/* Car with driver is an addition: with its flag on (port 4179), the original Car Rental module stays complete. */
test.use({ baseURL: "http://127.0.0.1:4179" });

test("the landing page keeps its original content and adds car with driver beside it", async ({ page }) => {
  await visit(page, "/car-rental");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Car Rental for your clients");
  const search = page.locator("#car-search");
  for (const name of [/^Pickup location/, /^Return location/]) await expect(search.getByRole("combobox", { name })).toBeVisible();
  for (const label of ["Pickup date", "Return date"]) await expect(search.getByLabel(label, { exact: true })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Ground transport for every itinerary" })).toBeVisible();
  const cards = page.locator(".rental-service-card");
  await expect(cards).toHaveCount(3);
  await expect(cards.nth(0)).toContainText("Self-Drive Rental");
  await expect(cards.nth(0)).toHaveAttribute("href", "/car-rental/search");
  await expect(cards.nth(1)).toContainText("Airport Transfers");
  await expect(cards.nth(1)).toHaveAttribute("href", "/contact?subject=airport-transfers");
  await expect(cards.nth(2)).toContainText("Car with Driver");

  const driver = page.locator("[data-car-rental-driver]");
  for (const [name, ride] of [["Hourly Rental", "hourly"], ["Half / Full Day", "half_full_day"], ["Point to Point", "point_to_point"], ["Airport Transfer", "airport"], ["Intercity Transfer", "intercity"]])
    await expect(driver.locator(`a[href="/car-rental?type=with-driver&ride=${ride}#car-search"]`)).toContainText(name);
  for (const category of ["Economy", "Luxury", "SUV", "Van", "Minibus"]) await expect(driver.locator("section[aria-labelledby=cwd-cats]").getByText(category, { exact: true })).toBeVisible();
  await expect(driver.getByRole("link", { name: "List your car" })).toHaveAttribute("href", "/car-rental/list-your-car");
});

test("the search switches between self-drive and car with driver", async ({ page }) => {
  await visit(page, "/car-rental");
  const search = page.locator("#car-search");
  const types = search.getByRole("navigation", { name: "Rental type" });
  await expect(types.getByRole("link", { name: "Self-drive" })).toHaveAttribute("aria-current", "true");
  await types.getByRole("link", { name: "Car with driver" }).click();
  await expect(page).toHaveURL(/\/car-rental\?type=with-driver$/);
  await expect(search.locator("[data-car-search]")).toBeVisible();
  await expect(search.getByLabel("Return date")).toHaveCount(0);
  await types.getByRole("link", { name: "Self-drive" }).click();
  await expect(search.getByLabel("Return date")).toBeVisible();
  // A service card opens the driver search with that service selected.
  await page.locator("[data-car-rental-driver]").getByRole("link", { name: /Intercity Transfer/ }).click();
  await expect(search.getByRole("radio", { name: /Intercity/ })).toBeChecked();
});

test("the self-drive journey still runs from search to payment review", async ({ page }) => {
  await visit(page, "/car-rental");
  const search = page.locator("#car-search");
  await search.getByLabel("Pickup date", { exact: true }).fill("2027-03-10");
  await search.getByLabel("Return date", { exact: true }).fill("2027-03-13");
  await search.getByRole("button", { name: "Search vehicles", exact: true }).click();
  await expect(page).toHaveURL(/\/car-rental\/search\?.*start=2027-03-10/);
  await page.getByRole("link", { name: "View vehicle", exact: true }).first().click();
  await expect(page).toHaveURL(/\/car-rental\/vehicles\//);
  await page.getByRole("button", { name: "Select vehicle", exact: true }).click();
  await page.getByRole("checkbox").check();
  await page.getByRole("link", { name: "Continue to driver information" }).click();
  await expect(page).toHaveURL(/\/car-rental\/driver/);
  await page.getByLabel("Driver name", { exact: true }).fill("Sample Driver");
  await page.getByLabel("Driver email", { exact: true }).fill("driver@example.com");
  await page.getByLabel("Driver phone", { exact: true }).fill("+20 100 000 0000");
  await page.getByRole("checkbox").check();
  await page.getByRole("button", { name: "Continue to review booking" }).click();
  await expect(page).toHaveURL(/\/car-rental\/review$/);
  await page.getByRole("checkbox", { name: /I have reviewed the cancellation/ }).check();
  await page.getByRole("link", { name: "Continue to payment review" }).click();
  await expect(page).toHaveURL(/\/car-rental\/payment/);
});

test("self-drive and driver bookings have their own pages, and old links still arrive", async ({ page }) => {
  await visit(page, "/car-rental/bookings");
  await expect(page).toHaveURL(/\/car-rental\/bookings$/);
  await page.getByRole("link", { name: "Driver requests" }).click();
  await expect(page).toHaveURL(/\/car-rental\/with-driver\/bookings$/);
  await page.goto("/car-rental/with-driver");
  await expect(page).toHaveURL(/\/car-rental\?type=with-driver$/);
  await page.goto("/car-rental?service=chauffeur");
  await expect(page).toHaveURL(/\/contact\?subject=private-chauffeur$/);
});
