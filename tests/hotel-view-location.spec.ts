import { expect, test, type Page, type Request } from "@playwright/test";
import { readCoordinate } from "../src/features/hotels/lib/map-link";
import { parseB2BHotelSearch } from "../src/features/hotels/api/b2b-hotel-search";

/*
 * "View location" on the B2B search cards and the rooms-page header, against MOCKED replies.
 * Nothing reaches staging: the build on port 4176 calls api.royal.test and every request is answered here.
 */
const APP = "http://127.0.0.1:4176";
const COMPANY = "8f14e45f-ceea-467a-9575-3c4b1f0b5c1a";
const TOKEN = "12|mocked-sanctum-token";
const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "Accept, Authorization, Content-Type, X-Locale", "Access-Control-Allow-Methods": "GET, POST, OPTIONS" };
const ROOMS = [{ adults: 2, childAges: [] }];
const stay = new URLSearchParams({ destination: "dubai", nationality: "EG", checkIn: "2030-12-06", checkOut: "2030-12-09", rooms: JSON.stringify(ROOMS) }).toString();
const searchUrl = `${APP}/search?${stay}`;
const roomsUrl = (hid: number) => `${APP}/hotels/rooms/${hid}?${stay}`;

const profile = { message: "ok", data: { user: { id: 7, name: "Laila Hassan", email: "laila@example.com" }, company: { id: COMPANY, name: "Nile Gate Tours", legal_name: "Nile Gate Tours LLC", display_name: "Nile Gate Tours", status: "approved", account_currency: "USD", preferred_locale: "en", country_code: "EG", city: "Alexandria", address: "1 Corniche Road", business_type: "travel_agency", registration_no: "CR-1", tax_no: null, employee_count: 12 }, membership: { role_code: "company_admin", status: "active" } } };

const card = (index: number, hid: number, coords: Record<string, unknown>) => ({
  result_index: index, hid, name: `Test Hotel ${index + 1}`, address: `${index + 1} Test Street`, stars: 4, image: null,
  rooms: [{ room_name: "Junior Suite", meal_name: "breakfast", has_breakfast: true, bedding_type: null, selling_price: null, booking_enabled: false }],
  pricing_status: "unverified", booking_enabled: false, ...coords,
});
const searchReply = (hotels: unknown[]) => ({ success: true, code: "HOTEL_SEARCH_PREVIEW", message: "preview", data: { hotels, total: hotels.length, page: 1, per_page: 20, currency: "USD", pricing_verified: false, booking_enabled: false } });
const price = { verified: true, selling_price: "108.15", agency_purchase_price: "103.00", currency: "USD", price_on_request: false, taxes_at_property: [] };
const roomsReply = (hid: number, extra: Record<string, unknown> = {}) => ({ hotel_hid: hid, rooms_token: "rooms-token-A", expires_in_seconds: 900, total: 1,
  rooms: [{ rate_index: 0, room_name: "Test Room 1", bedding_type: "double", meal_name: "breakfast", has_breakfast: true, price, selectable: true, booking_enabled: false }], ...extra });

/** Signed-in company session with mocked search, destinations and rooms. Records rooms calls. */
async function mock(page: Page, { search, rooms }: { search?: unknown; rooms?: (hid: number) => unknown }, locale: "en" | "ar" = "en") {
  const roomsCalls: Request[] = [];
  const unexpected: string[] = [];
  await page.addInitScript(({ token, companyId, locale }) => {
    if (!sessionStorage.getItem("royal-travel.b2b-session.v1")) sessionStorage.setItem("royal-travel.b2b-session.v1", JSON.stringify({ token, expiresAt: Date.now() + 3_600_000, companyId }));
    localStorage.setItem("royal-vacation.locale", locale);
  }, { token: TOKEN, companyId: COMPANY, locale });
  await page.route("https://api.royal.test/**", async (route) => {
    const request = route.request();
    if (request.method() === "OPTIONS") return route.fulfill({ status: 204, headers: cors });
    const path = new URL(request.url()).pathname;
    if (path === "/api/v1/b2b/me") return route.fulfill({ status: 200, headers: cors, json: profile });
    // Signed in, the header polls the unread notification count.
    if (path === "/api/v1/b2b/notifications/unread-count") return route.fulfill({ headers: cors, json: { unread_count: 0 } });
    if (path === "/api/v1/foundation-check") return route.fulfill({ status: 200, headers: cors, json: { locale, direction: locale === "ar" ? "rtl" : "ltr" } });
    if (request.method() === "GET" && path === "/api/v1/b2b/destinations") {
      return route.fulfill({ status: 200, headers: cors, json: { success: true, code: "OK", scope: "sandbox_known", data: [{ id: "dubai", type: "city", name: "Dubai", country: "United Arab Emirates", country_code: "AE", parent: null }] } });
    }
    if (request.method() === "POST" && path === "/api/v1/b2b/hotels/search" && search) return route.fulfill({ status: 200, headers: cors, json: search });
    const roomsMatch = /^\/api\/v1\/b2b\/hotels\/(\d+)\/rooms$/.exec(path);
    if (request.method() === "POST" && roomsMatch && rooms) {
      roomsCalls.push(request);
      return route.fulfill({ status: 200, headers: cors, json: rooms(Number(roomsMatch[1])) });
    }
    unexpected.push(`${request.method()} ${path}`);
    return route.fulfill({ status: 500, headers: cors, json: {} });
  });
  return { roomsCalls, unexpected };
}

/** "View location" opens the in-site map dialog (no link, no new tab) with the hotel's marker, name and address. */
async function expectEnabled(page: Page, scope: ReturnType<Page["locator"]>, hotel: { name: string; address?: string }, label = "View location") {
  const button = scope.getByRole("button", { name: label, exact: true });
  await expect(button).toBeEnabled();
  await expect(scope.locator("a[target=_blank]")).toHaveCount(0);
  const pages = page.context().pages().length;
  await button.click();
  const dialog = page.locator("dialog[data-hotel-location-dialog]");
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole("heading", { name: hotel.name })).toBeVisible();
  if (hotel.address) await expect(dialog).toContainText(hotel.address);
  await expect(dialog.locator(".leaflet-marker-icon")).toHaveCount(1);
  await expect(dialog.locator(".leaflet-marker-icon")).toHaveAttribute("title", hotel.name);
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await expect(button).toBeFocused();
  expect(page.context().pages().length).toBe(pages);
}

async function expectDisabled(scope: ReturnType<Page["locator"]>, tooltip = "Location unavailable", label = "View location") {
  const wrap = scope.locator("[data-view-location=unavailable]");
  await expect(wrap).toHaveAttribute("title", tooltip);
  const button = wrap.getByRole("button", { name: new RegExp(label) });
  await expect(button).toBeDisabled();
  await expect(scope.getByRole("link", { name: label })).toHaveCount(0);
  await expect(scope.getByRole("button", { name: label, exact: true })).toHaveCount(0);
}

test.describe("View location: helpers and schema", () => {
  test("reads only finite coordinates in range", () => {
    expect(readCoordinate(25.0753, 90)).toBe(25.0753);
    expect(readCoordinate(-90, 90)).toBe(-90);
    for (const value of [null, undefined, 91, -181, Number.NaN, Infinity, "25"]) expect(readCoordinate(value, value === -181 ? 180 : 90)).toBeNull();
  });

  test("search schema keeps valid coordinates and nulls anything else, including an older backend", () => {
    const parsed = parseB2BHotelSearch(searchReply([
      card(0, 1, { latitude: 25.0753, longitude: 55.1385 }),
      card(1, 2, { latitude: 95, longitude: "55" }),
      card(2, 3, {}),
    ]));
    expect(parsed.hotels.map((h) => [h.latitude, h.longitude])).toEqual([[25.0753, 55.1385], [null, null], [null, null]]);
  });
});

test.describe("View location: search result cards", () => {
  test("opens the in-site map when the card has coordinates, disabled with a tooltip when not", async ({ page }) => {
    const { unexpected } = await mock(page, { search: searchReply([
      card(0, 7001, { latitude: 25.0753, longitude: 55.1385 }),
      card(1, 7002, { latitude: null, longitude: null }),
      card(2, 7003, {}), // older backend: fields absent
    ]) });
    await page.goto(searchUrl);
    const cards = page.locator("[data-live-hotel]");
    await expect(cards).toHaveCount(3);
    // Only verified coordinates open the map; a name and address alone don't.
    await expectEnabled(page, cards.nth(0), { name: "Test Hotel 1", address: "1 Test Street" });
    await expectDisabled(cards.nth(1));
    await expectDisabled(cards.nth(2));
    // The rooms link is still there next to it.
    await expect(cards.nth(0).getByRole("link", { name: "View rooms" })).toBeVisible();
    expect(unexpected).toEqual([]);
  });

  test("Arabic (RTL) shows the translated label and tooltip", async ({ page }) => {
    await mock(page, { search: searchReply([card(0, 7101, { latitude: 48.87844, longitude: 2.35829 }), card(1, 7102, {})]) }, "ar");
    await page.goto(searchUrl);
    await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
    const cards = page.locator("[data-live-hotel]");
    await expectEnabled(page, cards.nth(0), { name: "Test Hotel 1", address: "1 Test Street" }, "عرض الموقع");
    await expectDisabled(cards.nth(1), "الموقع غير متاح", "عرض الموقع");
  });
});

test.describe("View location: rooms page header", () => {
  test("uses the search card's coordinates from router state first", async ({ page }) => {
    // The rooms reply has none: the header must still use the card's coordinates.
    const { roomsCalls } = await mock(page, {
      search: searchReply([card(0, 7201, { latitude: 25.0753, longitude: 55.1385 }), card(1, 7202, { latitude: 10, longitude: 10 })]),
      rooms: (hid) => roomsReply(hid, { hotel: { latitude: null, longitude: null } }),
    });
    await page.goto(searchUrl);
    await page.locator("[data-live-hotel]").first().getByRole("link", { name: "View rooms" }).click();
    await expect(page).toHaveURL(/\/hotels\/rooms\/7201\?/);
    await expect.poll(() => roomsCalls.length).toBe(1);
    await expectEnabled(page, page.locator("[data-hotel-intro] [data-hotel-location]"), { name: "Test Hotel 1", address: "1 Test Street" });
    // Other cards on the rooms page (similar hotels) do not get the button.
    await expect(page.locator("[data-similar-hotels] [data-view-location]")).toHaveCount(0);
  });

  test("falls back to the rooms reply's coordinates on a direct link or refresh (no name known: \"Hotel\")", async ({ page }) => {
    await mock(page, { rooms: (hid) => roomsReply(hid, { hotel: { latitude: 48.84324, longitude: 2.3136 } }) });
    await page.goto(roomsUrl(7301));
    await expectEnabled(page, page.locator("[data-hotel-intro] [data-hotel-location]"), { name: "Hotel" });
  });

  test("disabled with a tooltip when the backend has no coordinates or is an older version", async ({ page }) => {
    let reply: Record<string, unknown> = { hotel: { latitude: null, longitude: null } };
    await mock(page, { rooms: (hid) => roomsReply(hid, reply) });
    await page.goto(roomsUrl(7401));
    await expectDisabled(page.locator("[data-hotel-intro] [data-hotel-location]"));

    reply = {}; // older backend: no `hotel` field at all
    await page.goto(roomsUrl(7402));
    await expectDisabled(page.locator("[data-hotel-intro] [data-hotel-location]"));
    await expect(page.locator("[data-rooms-page] [data-rooms-state]").first()).toBeVisible();
  });
});

test.describe("Single-hotel map", () => {
  test("shows exactly one marker for the selected hotel, even when the search had other hotels; no horizontal overflow", async ({ page }) => {
    await mock(page, {
      search: searchReply([card(0, 7501, { latitude: 25.0753, longitude: 55.1385 }), card(1, 7502, { latitude: 25.2, longitude: 55.3 })]),
      rooms: (hid) => roomsReply(hid, { hotel: { latitude: null, longitude: null } }),
    });
    await page.goto(searchUrl);
    await page.locator("[data-live-hotel]").first().getByRole("link", { name: "View rooms" }).click();
    const map = page.locator("[data-hotel-map] [data-single-hotel-map]");
    await expect(map).toBeVisible();
    await expect(map.locator(".leaflet-marker-icon")).toHaveCount(1);
    await expect(map.locator(".leaflet-marker-icon")).toHaveAttribute("title", "Test Hotel 1");
    for (const size of [{ width: 390, height: 800 }, { width: 1280, height: 800 }]) {
      await page.setViewportSize(size);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    }
  });

  test("without coordinates no map is drawn and the reason is explained", async ({ page }) => {
    await mock(page, { rooms: (hid) => roomsReply(hid, { hotel: { latitude: null, longitude: null } }) });
    await page.goto(roomsUrl(7601));
    await expect(page.locator("[data-hotel-map-state=no-coordinates]")).toBeVisible();
    await expect(page.locator("[data-single-hotel-map]")).toHaveCount(0);
  });

  test("Arabic (RTL): the map renders and the note is translated", async ({ page }) => {
    await mock(page, { rooms: (hid) => roomsReply(hid, { hotel: { latitude: 48.84324, longitude: 2.3136 } }) }, "ar");
    await page.goto(roomsUrl(7701));
    await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
    await expect(page.locator("[data-single-hotel-map] .leaflet-marker-icon")).toHaveCount(1);
  });
});
