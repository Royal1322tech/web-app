import { expect, test, type Page } from "@playwright/test";
import { haversineKm } from "../src/features/hotels/lib/geo";

/*
 * "View location" opens the hotel on an in-site map (MOCKED API; map tiles answered locally).
 * Port 4176: no routing source (every real build). Port 4178: the test-only mocked driving route.
 */
const COMPANY = "8f14e45f-ceea-467a-9575-3c4b1f0b5c1a";
const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "Accept, Authorization, Content-Type, X-Locale", "Access-Control-Allow-Methods": "GET, POST, OPTIONS" };
const profile = { message: "ok", data: { user: { id: 7, name: "Laila Hassan", email: "laila@example.com" }, company: { id: COMPANY, name: "Nile Gate Tours", status: "approved", account_currency: "USD", preferred_locale: "en", country_code: "EG" }, membership: { role_code: "company_admin", status: "active" } } };
const HOTEL = { latitude: 25.2048, longitude: 55.2708 };
const MALL = { name: "Dubai Mall", latitude: 25.1985, longitude: 55.2796 };
const hotel = (i: number, coords: Record<string, unknown>) => ({ result_index: i, hid: 8000 + i, name: `Test Hotel ${i + 1}`, address: `${i + 1} Test Street`, stars: 4, image: null, rooms: [{ room_name: "Junior Suite", meal_name: "breakfast", has_breakfast: true, bedding_type: null, selling_price: null, booking_enabled: false }], pricing_status: "unverified", booking_enabled: false, ...coords });
const hotels = [hotel(0, HOTEL), hotel(1, { latitude: null, longitude: null }), ...Array.from({ length: 10 }, (_, i) => hotel(i + 2, { latitude: 25.1 + i / 100, longitude: 55.2 }))];
const search = { success: true, code: "HOTEL_SEARCH_PREVIEW", message: "preview", data: { hotels, total: hotels.length, page: 1, per_page: 20, currency: "USD", pricing_verified: false, booking_enabled: false } };
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=", "base64");
const stay = new URLSearchParams({ destination: "dubai", nationality: "EG", checkIn: "2030-12-06", checkOut: "2030-12-09", rooms: JSON.stringify([{ adults: 2, childAges: [] }]) });
const withPlace = new URLSearchParams({ ...Object.fromEntries(stay), place: MALL.name, plat: String(MALL.latitude), plng: String(MALL.longitude) });

async function mock(page: Page, locale: "en" | "ar" = "en") {
  const requests: string[] = [];
  page.on("request", (request) => requests.push(request.url()));
  await page.addInitScript(({ companyId, locale }) => {
    sessionStorage.setItem("royal-travel.b2b-session.v1", JSON.stringify({ token: "12|x", expiresAt: Date.now() + 3_600_000, companyId }));
    localStorage.setItem("royal-vacation.locale", locale);
  }, { companyId: COMPANY, locale });
  await page.route("https://tile.openstreetmap.org/**", (route) => route.fulfill({ contentType: "image/png", body: PNG }));
  await page.route("https://api.royal.test/**", (route) => {
    const request = route.request();
    if (request.method() === "OPTIONS") return route.fulfill({ status: 204, headers: cors });
    const path = new URL(request.url()).pathname;
    if (path === "/api/v1/b2b/me") return route.fulfill({ headers: cors, json: profile });
    if (path.endsWith("/hotels/search")) return route.fulfill({ headers: cors, json: search });
    if (path === "/api/v1/b2b/destinations") return route.fulfill({ headers: cors, json: { success: true, code: "OK", data: [] } });
    return route.fulfill({ status: 404, headers: cors, json: {} });
  });
  return requests;
}
const firstCard = (page: Page) => page.locator("[data-live-hotel]").first();
const dialog = (page: Page) => page.locator("dialog[data-hotel-location-dialog]");
const one = (value: number) => new Intl.NumberFormat("en", { minimumFractionDigits: 1, maximumFractionDigits: 1 }).format(value);

test.describe("hotel location dialog (no routing source)", () => {
  test("opens in the page with the hotel's marker, name and address; Escape closes it and keeps the results and scroll", async ({ page }) => {
    const requests = await mock(page);
    await page.goto(`http://127.0.0.1:4176/search?${stay}`);
    await expect(page.locator("[data-live-hotel]")).toHaveCount(12);
    // The map code isn't downloaded until a location is opened.
    expect(requests.some((url) => url.includes("hotel-location-dialog"))).toBe(false);
    await page.locator("[data-live-hotel]").nth(4).scrollIntoViewIfNeeded();
    const scroll = await page.evaluate(() => window.scrollY);
    const url = page.url();
    await page.locator("[data-live-hotel]").nth(4).getByRole("button", { name: "View location" }).click();
    await expect(dialog(page)).toBeVisible();
    await expect(dialog(page).getByRole("heading", { name: "Test Hotel 5" })).toBeVisible();
    await expect(dialog(page)).toContainText("5 Test Street");
    await expect(dialog(page).locator(".leaflet-marker-icon")).toHaveCount(1);
    // Zoom controls and a keyboard-focusable map.
    await expect(dialog(page).locator(".leaflet-control-zoom-in")).toBeVisible();
    await expect(dialog(page).locator(".leaflet-container")).toHaveAttribute("tabindex", "0");
    // No distances without a chosen place.
    await expect(dialog(page).locator("[data-location-distances]")).toHaveCount(0);
    await page.keyboard.press("Escape");
    await expect(dialog(page)).toHaveCount(0);
    await expect(page.locator("[data-live-hotel]").nth(4).getByRole("button", { name: "View location" })).toBeFocused();
    expect(await page.evaluate(() => window.scrollY)).toBe(scroll);
    expect(page.url()).toBe(url);
    expect(page.context().pages()).toHaveLength(1);
  });

  test("a chosen place shows the straight-line distance; driving distance and time say not available, and nothing is invented", async ({ page }) => {
    await mock(page);
    await page.goto(`http://127.0.0.1:4176/search?${withPlace}`);
    await firstCard(page).getByRole("button", { name: "View location" }).click();
    const facts = dialog(page).locator("[data-location-distances]");
    await expect(facts).toContainText("Dubai Mall");
    await expect(facts.locator("[data-straight-distance]")).toContainText(`${one(haversineKm(HOTEL, MALL))} km`);
    await expect(facts.locator("[data-driving-distance]")).toContainText("Not available yet");
    await expect(facts.locator("[data-driving-duration]")).toContainText("—");
    await expect(dialog(page).locator("path.leaflet-interactive")).toHaveCount(0);
    await expect(dialog(page).locator(".leaflet-marker-icon")).toHaveCount(2);
    await dialog(page).getByRole("button", { name: "Close map" }).click();
    await expect(dialog(page)).toHaveCount(0);
  });

  test("without coordinates the button is unavailable", async ({ page }) => {
    await mock(page);
    await page.goto(`http://127.0.0.1:4176/search?${stay}`);
    const second = page.locator("[data-live-hotel]").nth(1);
    await expect(second.locator("[data-view-location=unavailable]")).toHaveAttribute("title", "Location unavailable");
    await expect(second.getByRole("button", { name: /View location/ })).toBeDisabled();
  });

  for (const [locale, width, height] of [["en", 1440, 900], ["en", 390, 844], ["ar", 390, 844], ["ar", 1024, 768]] as const) {
    test(`${locale} ${width}px: modal on large screens, full screen on phones, no overflow`, async ({ page }) => {
      await page.setViewportSize({ width, height });
      await mock(page, locale);
      await page.goto(`http://127.0.0.1:4176/search?${withPlace}`);
      await firstCard(page).getByRole("button", { name: locale === "ar" ? "عرض الموقع" : "View location" }).click();
      await expect(dialog(page).locator(".leaflet-marker-icon").first()).toBeVisible();
      const box = (await dialog(page).boundingBox())!;
      if (width < 600) { expect(Math.round(box.width)).toBe(width); expect(Math.round(box.height)).toBe(height); }
      else {
        expect(box.width).toBeLessThan(width); expect(box.height).toBeLessThan(height);
        // Centred in the viewport (within a scrollbar width).
        expect(Math.abs(box.x + box.width / 2 - width / 2)).toBeLessThanOrEqual(10);
        expect(Math.abs(box.y + box.height / 2 - height / 2)).toBeLessThanOrEqual(10);
      }
      expect(await dialog(page).evaluate((element) => element.scrollWidth <= element.clientWidth)).toBe(true);
      await expect(dialog(page).getByRole("button", { name: locale === "ar" ? "إغلاق الخريطة" : "Close map" })).toBeVisible();
      if (locale === "ar") await expect(dialog(page).locator("[data-straight-distance]")).toContainText("المسافة المباشرة");
      for (const button of await dialog(page).locator("button").all()) if (await button.isVisible()) expect((await button.boundingBox())!.height).toBeGreaterThanOrEqual(30);
    });
  }
});

test.describe("hotel location dialog (mocked routing source, test build only)", () => {
  const route = { distance_meters: 12345, duration_seconds: 18 * 60, path: [[HOTEL.latitude, HOTEL.longitude], [25.201, 55.275], [MALL.latitude, MALL.longitude]] };

  test("shows road distance, estimated time and the route; reopening reuses the result", async ({ page }) => {
    await mock(page);
    await page.addInitScript((value) => { window.__royalRouteMock = { route: value as never, delayMs: 150 }; }, route);
    await page.goto(`http://127.0.0.1:4178/search?${withPlace}`);
    await firstCard(page).getByRole("button", { name: "View location" }).click();
    const facts = dialog(page).locator("[data-location-distances]");
    await expect(facts.locator("[data-driving-distance]")).toContainText("12.3 km");
    await expect(facts.locator("[data-driving-duration]")).toContainText("18 min");
    await expect(facts).toContainText("Estimated by road, without live traffic.");
    await expect(facts.locator("[data-straight-distance]")).toContainText(`${one(haversineKm(HOTEL, MALL))} km`);
    await expect(dialog(page).locator("path.leaflet-interactive")).toHaveCount(1);
    await page.keyboard.press("Escape");
    await firstCard(page).getByRole("button", { name: "View location" }).click();
    await expect(facts.locator("[data-driving-distance]")).toContainText("12.3 km");
    expect(await page.evaluate(() => window.__royalRouteMock?.calls)).toBe(1);
  });

  test("a routing failure is explained, can be retried, and doesn't block the page", async ({ page }) => {
    await mock(page);
    await page.addInitScript((value) => { window.__royalRouteMock = { route: value as never, fail: true }; }, route);
    await page.goto(`http://127.0.0.1:4178/search?${withPlace}`);
    await firstCard(page).getByRole("button", { name: "View location" }).click();
    const driving = dialog(page).locator("[data-driving-distance]");
    await expect(driving).toContainText("Couldn't be calculated.");
    await expect(dialog(page).locator("[data-straight-distance]")).toContainText("km");
    await page.evaluate(() => { window.__royalRouteMock!.fail = false; });
    await driving.getByRole("button", { name: "Try again" }).click();
    await expect(driving).toContainText("12.3 km");
    await page.keyboard.press("Escape");
    await expect(firstCard(page).getByRole("link", { name: "View rooms" })).toBeVisible();
  });
});
