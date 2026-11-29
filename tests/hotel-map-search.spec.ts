import { expect, test, type Page, type Request } from "@playwright/test";
import { pickDate } from "./helpers/date-picker";
import { toAreaMapRequest } from "../src/features/hotels/api/b2b-hotel-map";
import { haversineKm } from "../src/features/hotels/lib/geo";

/*
 * "Search on map" under the home search form, against MOCKED replies on the API build (port 4176,
 * api.royal.test). Map tiles are answered locally. Nothing reaches staging or OpenStreetMap.
 */
const APP = "http://127.0.0.1:4176";
const COMPANY = "8f14e45f-ceea-467a-9575-3c4b1f0b5c1a";
const TOKEN = "12|mocked-sanctum-token";
const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "Accept, Authorization, Content-Type, X-Locale", "Access-Control-Allow-Methods": "GET, POST, OPTIONS" };
const profile = { message: "ok", data: { user: { id: 7, name: "Laila Hassan", email: "laila@example.com" }, company: { id: COMPANY, name: "Nile Gate Tours", legal_name: "Nile Gate Tours LLC", display_name: "Nile Gate Tours", status: "approved", account_currency: "USD", preferred_locale: "en", country_code: "EG", city: "Alexandria", address: "1 Corniche Road", business_type: "travel_agency", registration_no: "CR-1", tax_no: null, employee_count: 12 }, membership: { role_code: "company_admin", status: "active" } } };
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==", "base64");

// A distinctive user position, so it can be searched for in every request.
const USER = { latitude: 25.123456, longitude: 55.654321 };

const downtown = { city: "dubai", city_name_en: "Dubai", city_name_ar: "دبي", slug: "downtown-dubai", name_en: "Downtown Dubai", name_ar: "وسط مدينة دبي", latitude: 25.1972, longitude: 55.2744, radius_km: 3 };
const deira = { ...downtown, slug: "deira", name_en: "Deira", name_ar: "ديرة", latitude: 25.2711, longitude: 55.3075 };
const paris = { city: "paris", city_name_en: "Paris", city_name_ar: "باريس", slug: "paris-centre", name_en: "Paris Centre", name_ar: "وسط باريس", latitude: 48.8566, longitude: 2.3522, radius_km: 3 };
// Far: listed first by the supplier. Near: closest to the area centre.
const far = { hid: 9001, name: "Far Tower Hotel", stars: 4, latitude: 25.2150, longitude: 55.2900, image: null, address: "1 Far Street" };
const near = { hid: 9002, name: "Near Fountain Hotel", stars: 5, latitude: 25.2010, longitude: 55.2790, image: null, address: "2 Near Street" };
const mapReply = (extra: Record<string, unknown> = {}) => ({ success: true, code: "HOTEL_AREA_MAP", area: downtown,
  data: { hotels: [far, near], total: 5, located: 2, without_location: 3, truncated: false, ...extra } });
const emptySearch = { success: true, code: "HOTEL_SEARCH_PREVIEW", message: "preview", data: { hotels: [], total: 0, page: 1, per_page: 20, currency: "USD", pricing_verified: false, booking_enabled: false } };
const price = { verified: true, selling_price: "108.15", agency_purchase_price: "103.00", currency: "USD", price_on_request: false, taxes_at_property: [] };
const roomsReply = (hid: number) => ({ hotel_hid: hid, rooms_token: "rooms-token-A", expires_in_seconds: 900, total: 1, hotel: { latitude: null, longitude: null },
  rooms: [{ rate_index: 0, room_name: "Test Room 1", bedding_type: "double", meal_name: "breakfast", has_breakfast: true, price, selectable: true, booking_enabled: false }] });

async function mock(page: Page, { areas = [downtown, deira, paris], map = () => mapReply() }: { areas?: unknown[]; map?: (request: Request) => unknown } = {}, locale: "en" | "ar" = "en") {
  const maps: Request[] = [];
  const all: Request[] = [];
  const unexpected: string[] = [];
  page.on("request", (request) => all.push(request));
  await page.addInitScript(({ token, companyId, locale }) => {
    if (!sessionStorage.getItem("royal-travel.b2b-session.v1")) sessionStorage.setItem("royal-travel.b2b-session.v1", JSON.stringify({ token, expiresAt: Date.now() + 3_600_000, companyId }));
    localStorage.setItem("royal-vacation.locale", locale);
  }, { token: TOKEN, companyId: COMPANY, locale });
  await page.route("https://tile.openstreetmap.org/**", (route) => route.fulfill({ status: 200, contentType: "image/png", body: PNG }));
  await page.route("https://api.royal.test/**", async (route) => {
    const request = route.request();
    if (request.method() === "OPTIONS") return route.fulfill({ status: 204, headers: cors });
    const path = new URL(request.url()).pathname;
    if (path === "/api/v1/b2b/me") return route.fulfill({ status: 200, headers: cors, json: profile });
    if (path === "/api/v1/foundation-check") return route.fulfill({ status: 200, headers: cors, json: { locale, direction: locale === "ar" ? "rtl" : "ltr" } });
    if (path === "/api/v1/b2b/hotels/search") return route.fulfill({ status: 200, headers: cors, json: emptySearch });
    if (path === "/api/v1/b2b/destinations") return route.fulfill({ status: 200, headers: cors, json: { success: true, code: "OK", data: [] } });
    if (request.method() === "GET" && path === "/api/v1/b2b/hotel-areas") return route.fulfill({ status: 200, headers: cors, json: { success: true, code: "OK", sandbox_only: true, data: areas } });
    if (request.method() === "POST" && path === "/api/v1/b2b/hotels/map") { maps.push(request); return route.fulfill({ status: 200, headers: cors, json: map(request) }); }
    const match = /^\/api\/v1\/b2b\/hotels\/(\d+)\/rooms$/.exec(path);
    if (request.method() === "POST" && match) return route.fulfill({ status: 200, headers: cors, json: roomsReply(Number(match[1])) });
    unexpected.push(`${request.method()} ${path}`);
    return route.fulfill({ status: 500, headers: cors, json: {} });
  });
  return { maps, all, unexpected };
}

async function openMap(page: Page, withDates = true) {
  await page.goto(APP + "/");
  if (withDates) {
    await pickDate(page, "check-in", "2030-12-06");
    await pickDate(page, "check-out", "2030-12-09");
  }
  await page.locator("[data-search-modes]").getByRole("button", { name: /^(Map|الخريطة)$/ }).click();
}

const list = (page: Page) => page.locator("[data-map-list] li");

test.describe("Search on map", () => {
  test("helpers: the map request carries the stay and the area only", () => {
    const body = toAreaMapRequest("downtown-dubai", { destination: "map", nationality: "EG", checkIn: "2030-12-06", checkOut: "2030-12-09", rooms: [{ adults: 2, childAges: [7] }] }, "en");
    expect(body).toEqual({ area: "downtown-dubai", checkin: "2030-12-06", checkout: "2030-12-09", residency: "eg", language: "en", guests: [{ adults: 2, children: [7] }] });
    expect(haversineKm({ latitude: 0, longitude: 0 }, { latitude: 0, longitude: 1 })).toBeCloseTo(111.2, 1);
  });

  test("city and area pickers come from the areas API; the map request has the area and stay", async ({ page }) => {
    const api = await mock(page);
    await openMap(page);
    await expect(page.locator("#map-city option")).toHaveText(["Dubai", "Paris"]);
    await expect(page.locator("#map-area option")).toHaveText(["Downtown Dubai", "Deira"]);
    await page.locator("#map-city").selectOption("paris");
    await expect(page.locator("#map-area option")).toHaveText(["Paris Centre"]);
    await page.locator("#map-city").selectOption("dubai");
    await page.locator("#map-area").selectOption("downtown-dubai");
    await page.getByRole("button", { name: "Show hotels on map" }).click();
    await expect(list(page)).toHaveCount(2);
    expect(api.maps).toHaveLength(1);
    expect(api.maps[0].postDataJSON()).toEqual({ area: "downtown-dubai", checkin: "2030-12-06", checkout: "2030-12-09", residency: "eg", language: "en", guests: [{ adults: 2, children: [] }] });
    expect(api.maps[0].headers()["authorization"]).toBe(`Bearer ${TOKEN}`);
    expect(api.unexpected).toEqual([]);
  });

  test("markers, popup and list: distances from the area centre, sorted, labelled; View rooms opens the rooms page", async ({ page }) => {
    await mock(page);
    await openMap(page);
    await page.getByRole("button", { name: "Show hotels on map" }).click();

    await expect(page.locator("[data-distance-reference=area]")).toContainText("Distances from the centre of Downtown Dubai");
    await expect(page.locator("[data-distance-reference=area]")).toContainText("Straight-line, approximate");
    await expect(page.locator("[data-map-coverage]")).toContainText("2 hotels on the map in Downtown Dubai. 3 more hotels have no location yet");
    // Nearest first by default; one decimal.
    await expect(list(page).nth(0)).toContainText("Near Fountain Hotel");
    const nearKm = haversineKm(downtown, near).toFixed(1);
    const farKm = haversineKm(downtown, far).toFixed(1);
    await expect(list(page).nth(0)).toContainText(`${nearKm} km from the centre of Downtown Dubai`);
    await expect(list(page).nth(1)).toContainText(`${farKm} km from the centre of Downtown Dubai`);
    await page.locator("#map-sort").selectOption("supplier");
    await expect(list(page).nth(0)).toContainText("Far Tower Hotel");
    await page.locator("#map-sort").selectOption("distance");

    // Markers: one per hotel, plus the area centre.
    await expect(page.locator(".leaflet-marker-icon.hotel-map-marker")).toHaveCount(2);
    await page.locator('.leaflet-marker-icon[title="Near Fountain Hotel"]').click();
    const popup = page.locator("[data-area-map-popup='9002']");
    await expect(popup).toContainText("Near Fountain Hotel");
    await expect(popup).toContainText("★★★★★");
    await expect(popup).toContainText(`${nearKm} km from the centre of Downtown Dubai`);
    await popup.getByRole("link", { name: "View rooms" }).click();

    await expect(page).toHaveURL(/\/hotels\/rooms\/9002\?/);
    const url = new URL(page.url());
    expect(url.searchParams.get("destination")).toBe("dubai");
    expect(url.searchParams.get("checkIn")).toBe("2030-12-06");
    await expect(page.locator("[data-hotel-intro] h1")).toHaveText("Near Fountain Hotel");
    await expect(page.locator("[data-hotel-intro] [data-hotel-location] a")).toHaveAttribute("href", "https://www.google.com/maps/search/?api=1&query=25.201,55.279");
  });

  test("Use my current location: distances from the user, computed in the browser; the location is never sent", async ({ page, context }) => {
    await context.grantPermissions(["geolocation"], { origin: APP });
    await context.setGeolocation(USER);
    const api = await mock(page);
    await openMap(page);
    await page.getByRole("button", { name: "Show hotels on map" }).click();
    await expect(list(page)).toHaveCount(2);
    await page.getByRole("button", { name: "Use my current location" }).click();

    await expect(page.locator("[data-distance-reference=user]")).toContainText("Distances from your location");
    const nearKm = haversineKm(USER, near).toFixed(1);
    await expect(list(page).filter({ hasText: "Near Fountain Hotel" })).toContainText(`${nearKm} km from your location`);
    await expect(page.locator(".leaflet-marker-icon[title='Your location']")).toHaveCount(1);
    // Switching to the user's location sends nothing new.
    expect(api.maps).toHaveLength(1);

    // Back to the area centre.
    await page.getByRole("button", { name: "Use the area centre" }).click();
    await expect(page.locator("[data-distance-reference=area]")).toBeVisible();

    // No request of any kind (API, tiles, assets) carries the user's coordinates.
    const needles = ["25.123456", "55.654321", "25.12345", "55.65432"];
    for (const request of api.all) {
      const text = `${request.url()} ${request.postData() ?? ""}`;
      for (const needle of needles) expect(text, request.url()).not.toContain(needle);
    }
    for (const request of api.maps) expect(Object.keys(request.postDataJSON())).not.toContain("latitude");
  });

  test("geolocation denied: falls back to the area centre with a short message", async ({ page, context }) => {
    await context.clearPermissions();
    await mock(page);
    await openMap(page);
    await page.getByRole("button", { name: "Show hotels on map" }).click();
    await expect(list(page)).toHaveCount(2);
    await page.getByRole("button", { name: "Use my current location" }).click();
    await expect(page.locator("[data-geo-state]")).toContainText("distances are from the centre of Downtown Dubai");
    await expect(page.locator("[data-distance-reference=area]")).toBeVisible();
  });

  test("without dates nothing is requested and the dates are asked for", async ({ page }) => {
    const api = await mock(page);
    await openMap(page, false);
    await page.getByRole("button", { name: "Show hotels on map" }).click();
    await expect(page.locator("[data-map-search-state=stay]")).toHaveText("Choose your check-in and check-out dates above first.");
    await expect(page.locator("#check-in-error")).toBeVisible();
    expect(api.maps).toHaveLength(0);
  });

  test("empty area, truncated result and supplier errors are explained", async ({ page }) => {
    let reply: unknown = mapReply({ hotels: [], total: 4, located: 0, without_location: 4 });
    await mock(page, { map: () => reply });
    await openMap(page);
    await page.getByRole("button", { name: "Show hotels on map" }).click();
    await expect(page.locator("[data-map-search-state=empty]")).toBeVisible();
    await expect(page.locator("[data-map-coverage]")).toContainText("4 more hotels have no location yet");

    reply = mapReply({ truncated: true, located: 230 });
    await page.getByRole("button", { name: "Show hotels on map" }).click();
    await expect(page.locator("[data-map-coverage]")).toContainText("Showing the first 200.");

    reply = { success: false };
    await page.getByRole("button", { name: "Show hotels on map" }).click();
    await expect(page.locator("[data-map-search-state=unavailable]")).toBeVisible();
  });

  test("Arabic (RTL): labels, area names and distance wording", async ({ page }) => {
    await mock(page, {}, "ar");
    await openMap(page);
    await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
    await expect(page.locator("#map-area option").first()).toHaveText("وسط مدينة دبي");
    await page.getByRole("button", { name: "اعرض الفنادق على الخريطة" }).click();
    await expect(page.locator("[data-distance-reference=area]")).toContainText("المسافات من وسط وسط مدينة دبي");
    await expect(page.locator("[data-distance-reference=area]")).toContainText("مسافة مباشرة تقريبية");
    await expect(list(page).first().getByRole("link", { name: /عرض الغرف/ })).toBeVisible();
    await expect(page.getByRole("button", { name: "استخدم موقعي الحالي" })).toBeVisible();
  });
});
