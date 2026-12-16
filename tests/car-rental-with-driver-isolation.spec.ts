import { expect, test } from "@playwright/test";
import { visit } from "./helpers/demo-login";

/* The default build (no VITE_ENABLE_CAR_RENTAL_DEMO) must not contain the simulated flow. */
test("the default build has no car-with-driver demonstration", async ({ page }) => {
  await visit(page, "/transportation");
  await expect(page.locator("[data-car-notice], [data-car-search]")).toHaveCount(0);
  await expect(page.getByRole("link", { name: /Add Your Car/ })).toHaveCount(0);
  for (const path of ["add-your-car", "add-your-car/travel-agency", "add-your-car/car-owner", "add-your-car/car-owner/vehicle", "applications", "list-your-car", "with-driver/passengers"]) {
    await page.goto(`/transportation/${path}`);
    await expect(page.locator("[data-partner-hero], [data-partner-form], [data-booking-form]"), path).toHaveCount(0);
  }
  await page.goto("/transportation/with-driver/confirmation");
  await expect(page.locator("[data-booking-status]")).toHaveCount(0);
  const scripts = await page.evaluate(() => performance.getEntriesByType("resource").map((entry) => entry.name).join("\n"));
  expect(scripts).not.toMatch(/pages-booking|with-driver|partner|agency-[\w-]+\.js|listing|owner/);
});
