import { expect, test, type Page, type Request } from "@playwright/test";
import { pickDate } from "./helpers/date-picker";
import { citySlug, fetchHotelSuggestions } from "../src/features/hotels/api/b2b-hotel-suggest";

/*
 * "Search by hotel name" under the home search form, against MOCKED replies on the API build
 * (port 4176, api.royal.test). Nothing reaches staging.
 */
const APP = "http://127.0.0.1:4176";
const COMPANY = "8f14e45f-ceea-467a-9575-3c4b1f0b5c1a";
const TOKEN = "12|mocked-sanctum-token";
const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "Accept, Authorization, Content-Type, X-Locale", "Access-Control-Allow-Methods": "GET, POST, OPTIONS" };
const profile = { message: "ok", data: { user: { id: 7, name: "Laila Hassan", email: "laila@example.com" }, company: { id: COMPANY, name: "Nile Gate Tours", legal_name: "Nile Gate Tours LLC", display_name: "Nile Gate Tours", status: "approved", account_currency: "USD", preferred_locale: "en", country_code: "EG", city: "Alexandria", address: "1 Corniche Road", business_type: "travel_agency", registration_no: "CR-1", tax_no: null, employee_count: 12 }, membership: { role_code: "company_admin", status: "active" } } };

const suggestion = (hid: number, name: string, extra: Record<string, unknown> = {}) => ({
  hid, name, address: `${hid} Sheikh Mohammed bin Rashid Blvd`, city: "Dubai", country_code: "AE", stars: 5,
  latitude: 25.1972, longitude: 55.2744, image: null, ...extra,
});
const emptySearch = { success: true, code: "HOTEL_SEARCH_PREVIEW", message: "preview", data: { hotels: [], total: 0, page: 1, per_page: 20, currency: "USD", pricing_verified: false, booking_enabled: false } };
const price = { verified: true, selling_price: "108.15", agency_purchase_price: "103.00", currency: "USD", price_on_request: false, taxes_at_property: [] };
const roomsReply = (hid: number) => ({ hotel_hid: hid, rooms_token: "rooms-token-A", expires_in_seconds: 900, total: 1, hotel: { latitude: null, longitude: null },
  rooms: [{ rate_index: 0, room_name: "Test Room 1", bedding_type: "double", meal_name: "breakfast", has_breakfast: true, price, selectable: true, booking_enabled: false }] });

async function mock(page: Page, suggest: (request: Request) => unknown, locale: "en" | "ar" = "en") {
  const suggests: Request[] = [];
  const rooms: Request[] = [];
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
    if (path === "/api/v1/b2b/hotels/search") return route.fulfill({ status: 200, headers: cors, json: emptySearch }); // home page's own sections
    if (path === "/api/v1/topRated") return route.fulfill({ status: 200, headers: cors, json: { data: [] } }); // home page's own sections
    if (path === "/api/v1/b2b/destinations") return route.fulfill({ status: 200, headers: cors, json: { success: true, code: "OK", data: [] } });
    if (request.method() === "GET" && path === "/api/v1/b2b/hotels/suggest") { suggests.push(request); return route.fulfill({ status: 200, headers: cors, json: suggest(request) }); }
    const match = /^\/api\/v1\/b2b\/hotels\/(\d+)\/rooms$/.exec(path);
    if (request.method() === "POST" && match) { rooms.push(request); return route.fulfill({ status: 200, headers: cors, json: roomsReply(Number(match[1])) }); }
    unexpected.push(`${request.method()} ${path}`);
    return route.fulfill({ status: 500, headers: cors, json: {} });
  });
  return { suggests, rooms, unexpected };
}

const okSuggest = () => ({ success: true, code: "OK", scope: "sandbox_known", data: [suggestion(10700720, "Burj View Hotel"), suggestion(9770235, "Grand Burj Residence", { stars: 4, latitude: null, longitude: null })] });

test.describe("Search by hotel name", () => {
  test("helpers: suggestions are validated and the city becomes a slug", async () => {
    expect(citySlug("Los Angeles")).toBe("los-angeles");
    expect(citySlug("Dubai")).toBe("dubai");
    expect(citySlug("دبي")).toBeNull();
    expect(citySlug(null)).toBeNull();
    expect(typeof fetchHotelSuggestions).toBe("function");
  });

  test("the mode switch sits under the form; destination search stays the default", async ({ page }) => {
    await mock(page, okSuggest);
    await page.goto(APP + "/");
    const modes = page.locator("[data-search-modes]");
    await expect(modes.getByRole("button", { name: "Search by destination" })).toHaveAttribute("aria-pressed", "true");
    await expect(modes.getByRole("button", { name: "Hotel name" })).toHaveAttribute("aria-pressed", "false");
    await expect(page.locator("#hotel-name")).toHaveCount(0);
    await expect(page.locator("#destination")).toBeVisible();
  });

  test("choosing a suggestion only selects it (no navigation, no dates needed yet); Search then opens its rooms", async ({ page }) => {
    const api = await mock(page, okSuggest);
    await page.goto(APP + "/");
    await page.locator("[data-search-modes]").getByRole("button", { name: "Hotel name" }).click();
    await page.locator("#hotel-name").pressSequentially("burj", { delay: 30 });
    const options = page.locator("[data-hotel-name-search]").getByRole("option");
    await expect(options).toHaveCount(2);
    expect(api.suggests).toHaveLength(1);
    expect(Object.fromEntries(new URL(api.suggests[0].url()).searchParams)).toEqual({ q: "burj", language: "en", limit: "10" });
    expect(api.suggests[0].headers()["authorization"]).toBe(`Bearer ${TOKEN}`);
    await expect(options.first()).toContainText("5-star");

    await page.locator("#hotel-name").press("ArrowDown");
    await page.locator("#hotel-name").press("Enter");
    // Selecting never navigates or requires dates by itself.
    await expect(page).toHaveURL(APP + "/");
    expect(api.rooms).toHaveLength(0);

    await pickDate(page, "check-in", "2030-12-06");
    await pickDate(page, "check-out", "2030-12-09");
    await page.locator("#hotel-search").getByRole("button", { name: "Search", exact: true }).click();
    await expect(page).toHaveURL(/\/hotels\/rooms\/10700720\?/);
    const url = new URL(page.url());
    expect(url.searchParams.get("checkIn")).toBe("2030-12-06");
    expect(url.searchParams.get("checkOut")).toBe("2030-12-09");
    expect(url.searchParams.get("destination")).toBe("dubai");
    expect(JSON.parse(url.searchParams.get("rooms") ?? "[]")).toEqual([{ adults: 2, childAges: [] }]);
    // Router state: the header shows the hotel's name and its "View location" link at once.
    await expect(page.locator("[data-hotel-intro] h1")).toHaveText("Burj View Hotel");
    await expect(page.locator("[data-hotel-intro] [data-hotel-location] [data-view-location=map]").getByRole("button", { name: "View location" })).toBeEnabled();
    await expect.poll(() => api.rooms.length).toBe(1);
    expect(api.rooms[0].postDataJSON()).toMatchObject({ checkin: "2030-12-06", checkout: "2030-12-09", residency: "eg" });
    expect(api.unexpected).toEqual([]);

    // Hard refresh: the hotel's name survives even though router state is gone.
    await page.reload();
    await expect(page.locator("[data-hotel-intro] h1")).toHaveText("Burj View Hotel");
  });

  test("switching to Hotel name right after load stays switched once the session and page data settle", async ({ page }) => {
    await mock(page, okSuggest);
    await page.goto(APP + "/", { waitUntil: "commit" });
    const nameMode = page.locator("[data-search-modes]").getByRole("button", { name: "Hotel name" });
    await nameMode.click(); // as soon as it is clickable
    await page.waitForLoadState("networkidle");
    await expect(nameMode).toHaveAttribute("aria-pressed", "true");
    await expect(page.locator("#hotel-name")).toBeVisible();
    await expect(page.locator("#destination")).toHaveCount(0); // the hotel takes the destination's place
  });

  test("a hotel without suggestion coordinates uses the rooms reply's; with none at all, no location is invented and no area map is requested", async ({ page }) => {
    const api = await mock(page, okSuggest);
    let hotelCoords: { latitude: number | null; longitude: number | null } = { latitude: 25.21, longitude: 55.28 };
    await page.route(/\/api\/v1\/b2b\/hotels\/9770235\/rooms$/, (route) => route.request().method() === "OPTIONS"
      ? route.fulfill({ status: 204, headers: cors })
      : route.fulfill({ status: 200, headers: cors, json: { ...roomsReply(9770235), hotel: hotelCoords } }));
    await page.goto(APP + "/");
    await page.locator("[data-search-modes]").getByRole("button", { name: "Hotel name" }).click();
    await page.locator("#hotel-name").pressSequentially("burj", { delay: 30 });
    await page.locator("[data-hotel-name-search]").getByRole("option", { name: /Grand Burj Residence/ }).click();
    await pickDate(page, "check-in", "2030-12-06");
    await pickDate(page, "check-out", "2030-12-09");
    await page.locator("#hotel-search").getByRole("button", { name: "Search", exact: true }).click();
    await expect(page).toHaveURL(/\/hotels\/rooms\/9770235\?/);
    await expect(page.locator("[data-hotel-intro] h1")).toHaveText("Grand Burj Residence");
    // The rooms reply's coordinates open the in-site map.
    await expect(page.locator("[data-hotel-intro] [data-hotel-location] [data-view-location=map]").getByRole("button", { name: "View location" })).toBeEnabled();

    hotelCoords = { latitude: null, longitude: null };
    await page.reload();
    await expect(page.locator("[data-hotel-intro] h1")).toHaveText("Grand Burj Residence");
    // No coordinates anywhere: no location is invented, and View location is unavailable.
    await expect(page.locator("[data-hotel-intro] [data-hotel-location] [data-view-location=unavailable] button")).toBeDisabled();
    expect(api.unexpected).toEqual([]); // never POST /b2b/hotels/map for a single hotel
  });

  test("Search without a selected hotel asks the user to pick one from the list; dates are validated only on Search", async ({ page }) => {
    const api = await mock(page, okSuggest);
    await page.goto(APP + "/");
    await page.locator("[data-search-modes]").getByRole("button", { name: "Hotel name" }).click();
    // Typed text with no selection: Search explains it instead of falling back to destination search.
    await page.locator("#hotel-name").pressSequentially("burj", { delay: 30 });
    await page.locator("#hotel-search").getByRole("button", { name: "Search", exact: true }).click();
    await expect(page.locator("#hotel-name-error")).toHaveText("Choose a hotel from the suggestions first.");
    await expect(page).toHaveURL(APP + "/");
    expect(api.rooms).toHaveLength(0);
    expect(api.unexpected).toEqual([]);

    // A selection, then editing the text afterwards invalidates it.
    await page.locator("#hotel-name").click();
    await page.locator("[data-hotel-name-search]").getByRole("option", { name: /Burj View Hotel/ }).click();
    await page.locator("#hotel-name").pressSequentially(" x");
    await page.locator("#hotel-search").getByRole("button", { name: "Search", exact: true }).click();
    await expect(page.locator("#hotel-name-error")).toHaveText("Choose a hotel from the suggestions first.");

    // A valid selection but missing dates: Search shows the existing date validation, not a date-first custom message.
    await page.locator("#hotel-name").fill("");
    await page.locator("#hotel-name").pressSequentially("burj", { delay: 30 });
    await page.locator("#hotel-name").click();
    await page.locator("[data-hotel-name-search]").getByRole("option", { name: /Burj View Hotel/ }).click();
    await page.locator("#hotel-search").getByRole("button", { name: "Search", exact: true }).click();
    await expect(page.locator("#check-in-error")).toBeVisible();
    await expect(page).toHaveURL(APP + "/");
    expect(api.rooms).toHaveLength(0);
  });

  test("short queries send nothing; empty and error replies are explained", async ({ page }) => {
    let reply: unknown = { success: true, code: "OK", data: [] };
    const api = await mock(page, () => reply);
    await page.goto(APP + "/");
    await page.locator("[data-search-modes]").getByRole("button", { name: "Hotel name" }).click();
    const input = page.locator("#hotel-name");
    await input.pressSequentially("b");
    await page.waitForTimeout(600);
    expect(api.suggests).toHaveLength(0);
    await input.pressSequentially("zz");
    await expect(page.locator("[data-hotel-name-state=empty]")).toBeVisible();

    reply = { data: "not a list" };
    await input.fill("bur");
    await expect(page.locator("[data-hotel-name-state=unavailable]")).toBeVisible();
  });

  test("Arabic (RTL): labels, Arabic query and names", async ({ page }) => {
    const api = await mock(page, () => ({ success: true, code: "OK", data: [suggestion(10700720, "فندق إطلالة برج")] }), "ar");
    await page.goto(APP + "/");
    await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
    await page.locator("[data-search-modes]").getByRole("button", { name: "اسم الفندق" }).click();
    await expect(page.locator("label[for=hotel-name]")).toHaveText("اسم الفندق");
    await page.locator("#hotel-name").pressSequentially("برج", { delay: 30 });
    await expect(page.locator("[data-hotel-name-search]").getByRole("option", { name: /فندق إطلالة برج/ })).toBeVisible();
    expect(new URL(api.suggests[0].url()).searchParams.get("language")).toBe("ar");
  });
});
