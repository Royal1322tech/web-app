import { expect, test } from "@playwright/test";
import { visit } from "./helpers/demo-login";

/* The default build (no VITE_ENABLE_CAR_RENTAL_DEMO) must not contain the simulated flow. */
test("the default build has no car-with-driver demonstration", async ({ page }) => {
  await visit(page, "/transportation");
  await expect(page.locator("[data-car-notice], [data-car-search]")).toHaveCount(0);
  await page.goto("/transportation/with-driver/confirmation");
  await expect(page.locator("[data-booking-status]")).toHaveCount(0);
  const scripts = await page.evaluate(() => performance.getEntriesByType("resource").map((entry) => entry.name).join("\n"));
  expect(scripts).not.toMatch(/pages-booking|with-driver/);
});
