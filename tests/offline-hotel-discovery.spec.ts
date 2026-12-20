import { expect, test, type Page, type Request } from "@playwright/test";
import { pickDate } from "./helpers/date-picker";
import { parseOfflineProperties } from "../src/features/hotels/api/offline-property";

/*
 * Offline hotel discovery: a published Royal offline property shows up in the destination list
 * (`offline_properties`) and in the hotel-name list (`source: "offline"` rows), and opens the
 * existing offline offers page. Against MOCKED replies on the API build (port 4176); nothing
 * reaches staging, and no offline property may reach a supplier (RateHawk) endpoint.
 */
const APP = "http://127.0.0.1:4176";
const COMPANY = "8f14e45f-ceea-467a-9575-3c4b1f0b5c1a";
const TOKEN = "12|mocked-sanctum-token";
const PROPERTY = "98a72b1f-7f53-4332-a4ab-15e420448e51";
const OFFER = "aaaaaaaa-1111-4222-8333-444455556666";
const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "Accept, Authorization, Content-Type, X-Locale", "Access-Control-Allow-Methods": "GET, POST, OPTIONS" };
const profile = { message: "ok", data: { user: { id: 7, name: "Laila Hassan", email: "laila@example.com" }, company: { id: COMPANY, name: "Nile Gate Tours", legal_name: "Nile Gate Tours LLC", display_name: "Nile Gate Tours", status: "approved", account_currency: "USD", preferred_locale: "en", country_code: "EG", city: "Alexandria", address: "1 Corniche Road", business_type: "travel_agency", registration_no: "CR-1", tax_no: null, employee_count: 12 }, membership: { role_code: "company_admin", status: "active" } } };

const offlineRow = (overrides: Record<string, unknown> = {}) => ({
  source: "offline", property_id: PROPERTY, name: "* The Carlton Moscow", address: null, city: null, country_code: null, latitude: 55.7574662, longitude: 37.6130731, ...overrides,
});
const supplierRow = { hid: 10700720, name: "Carlton Dubai Hotel", address: "1 Sheikh Zayed Rd", city: "Dubai", country_code: "AE", stars: 5, latitude: 25.2, longitude: 55.27, image: null };
const dubai = { id: "dubai", type: "city", name: "Dubai", country: "United Arab Emirates", country_code: "AE", parent: null };
const emptySearch = { success: true, code: "HOTEL_SEARCH_PREVIEW", message: "preview", data: { hotels: [], total: 0, page: 1, per_page: 20, currency: "USD", pricing_verified: false, booking_enabled: false } };
const offerCard = {
  id: `offline:${PROPERTY}:${OFFER}`, source: "offline", property_key: `offline:${PROPERTY}`, property_id: PROPERTY, offer_id: OFFER, hid: null,
  name: "* The Carlton Moscow", address: "Moscow", stars: 5, latitude: 55.75, longitude: 37.61, board: "breakfast", kind: "hotel",
  description: null, room_name: "Deluxe Room", max_adults: 2, max_children: 1, max_child_age: 12, image: null, photos: [],
  price_minor: 13200, currency: "USD", booking_enabled: true, confirmation_mode: "manual",
};

type Replies = { destinations?: (request: Request) => unknown; suggest?: (request: Request) => unknown };
async function mock(page: Page, replies: Replies, locale: "en" | "ar" = "en") {
  const calls: { destinations: Request[]; suggest: Request[]; offers: Request[]; supplier: string[]; unexpected: string[] } = { destinations: [], suggest: [], offers: [], supplier: [], unexpected: [] };
  await page.addInitScript(({ token, companyId, locale }) => {
    if (!sessionStorage.getItem("royal-travel.b2b-session.v1")) sessionStorage.setItem("royal-travel.b2b-session.v1", JSON.stringify({ token, expiresAt: Date.now() + 3_600_000, companyId }));
    localStorage.setItem("royal-vacation.locale", locale);
  }, { token: TOKEN, companyId: COMPANY, locale });
  await page.route("https://api.royal.test/**", async (route) => {
    const request = route.request();
    if (request.method() === "OPTIONS") return route.fulfill({ status: 204, headers: cors });
    const path = new URL(request.url()).pathname;
    if (path === "/api/v1/b2b/me") return route.fulfill({ status: 200, headers: cors, json: profile });
    if (path === "/api/v1/b2b/notifications/unread-count") return route.fulfill({ headers: cors, json: { unread_count: 0 } });
    if (path === "/api/v1/foundation-check") return route.fulfill({ status: 200, headers: cors, json: { locale, direction: locale === "ar" ? "rtl" : "ltr" } });
    if (path === "/api/v1/topRated") return route.fulfill({ status: 200, headers: cors, json: { data: [] } });
    if (path === "/api/v1/b2b/hotels/search") { calls.supplier.push(`${request.method()} ${path}`); return route.fulfill({ status: 200, headers: cors, json: emptySearch }); }
    if (path === "/api/v1/b2b/destinations") { calls.destinations.push(request); return route.fulfill({ status: 200, headers: cors, json: replies.destinations?.(request) ?? { success: true, code: "OK", data: [] } }); }
    if (path === "/api/v1/b2b/hotels/suggest") { calls.suggest.push(request); return route.fulfill({ status: 200, headers: cors, json: replies.suggest?.(request) ?? { success: true, code: "OK", data: [] } }); }
    if (path === `/api/v1/b2b/offline-properties/${PROPERTY}/offers`) { calls.offers.push(request); return route.fulfill({ status: 200, headers: cors, json: { data: [offerCard] } }); }
    // Anything supplier-shaped (rooms, prebook, a hid lookup) is a failure of this fix.
    if (/\/b2b\/hotels\/\d+/.test(path) || /prebook|rooms/.test(path)) calls.supplier.push(`${request.method()} ${path}`);
    calls.unexpected.push(`${request.method()} ${path}`);
    return route.fulfill({ status: 500, headers: cors, json: {} });
  });
  return calls;
}

const search = (page: Page) => page.locator("#hotel-search").getByRole("button", { name: "Search", exact: true });
const bookingSearches = (calls: { supplier: string[] }) => calls.supplier.filter((entry) => !entry.endsWith("/b2b/hotels/search"));

test.describe("Offline hotel discovery", () => {
  test("parser: keeps valid offline rows, drops malformed ones, treats a missing list as empty", () => {
    expect(parseOfflineProperties(undefined)).toEqual([]);
    expect(parseOfflineProperties("nope")).toEqual([]);
    const rows = parseOfflineProperties([
      offlineRow(),
      offlineRow(), // the same property twice is listed once
      offlineRow({ property_id: "10700720" }), // a numeric hid is not an offline UUID
      offlineRow({ property_id: "not-a-uuid" }),
      offlineRow({ name: "  " }),
      { ...offlineRow({ property_id: "0f0e0d0c-1111-4222-8333-444455556666" }), source: "ratehawk" },
      null,
      offlineRow({ property_id: "0f0e0d0c-1111-4222-8333-444455556666", name: "Second", latitude: "x", address: "1 Tverskaya" }),
    ]);
    expect(rows.map((row) => row.name)).toEqual(["* The Carlton Moscow", "Second"]);
    expect(rows[1]).toMatchObject({ latitude: null, address: "1 Tverskaya", city: null });
  });

  test("destination list shows an offline property even when the supplier list is empty", async ({ page }) => {
    const calls = await mock(page, { destinations: () => ({ success: true, code: "OK", scope: "sandbox_known", data: [], offline_properties: [offlineRow()], source_status: { ratehawk: "available" } }) });
    await page.goto(APP + "/");
    await page.locator("#destination").pressSequentially("carlton", { delay: 30 });
    const option = page.locator("[data-destination-autocomplete]").getByRole("option");
    await expect(option).toHaveCount(1);
    await expect(option).toContainText("* The Carlton Moscow");
    await expect(option).toHaveAttribute("data-offline-property-id", PROPERTY);
    await expect(page.locator("[data-destination-state=empty]")).toHaveCount(0);
    expect(calls.destinations).toHaveLength(1);
  });

  test("a reply without offline_properties behaves as before: cities only, no offline group", async ({ page }) => {
    await mock(page, { destinations: () => ({ success: true, code: "OK", scope: "sandbox_known", data: [dubai] }) });
    await page.goto(APP + "/");
    await page.locator("#destination").pressSequentially("dub", { delay: 30 });
    const options = page.locator("[data-destination-autocomplete]").getByRole("option");
    await expect(options).toHaveCount(1);
    await expect(options.first()).toHaveAttribute("data-destination-id", "dubai");
    await expect(page.locator("[data-offline-group]")).toHaveCount(0);
    // Choosing the city still stores its id for the supplier search.
    await options.first().click();
    await expect(page.locator("[data-destination-autocomplete]")).toHaveAttribute("data-value", "dubai");
  });

  test("cities and a property are separate groups; the supplier being down is said, not hidden", async ({ page }) => {
    await mock(page, { destinations: () => ({ success: true, code: "OK", data: [dubai], offline_properties: [offlineRow()], source_status: { ratehawk: "unavailable" } }) });
    await page.goto(APP + "/");
    await page.locator("#destination").pressSequentially("carlton", { delay: 30 });
    const panel = page.locator("[data-destination-autocomplete]");
    await expect(panel.getByRole("option")).toHaveCount(2);
    await expect(panel.locator("li[role=presentation]")).toHaveText(["Cities and regions", "Hotels"]);
    await expect(panel.locator("[data-destination-state=supplier_unavailable]")).toBeVisible();
    // Keyboard: the property is the second option and can be chosen with Enter.
    await page.locator("#destination").press("ArrowDown");
    await page.locator("#destination").press("ArrowDown");
    await expect(panel.getByRole("option").nth(1)).toHaveAttribute("aria-selected", "true");
    await page.locator("#destination").press("Enter");
    await expect(page.locator("#destination")).toHaveValue("* The Carlton Moscow");
    await expect(panel).not.toHaveAttribute("data-value", /./);
  });

  test("selecting an offline property then asks for dates, and Search opens the offline offers page (no supplier call)", async ({ page }) => {
    const calls = await mock(page, { destinations: () => ({ success: true, code: "OK", data: [], offline_properties: [offlineRow()], source_status: { ratehawk: "available" } }) });
    await page.goto(APP + "/");
    await page.locator("#destination").pressSequentially("carlton", { delay: 30 });
    await page.locator("[data-destination-autocomplete]").getByRole("option").click();
    // Nothing navigates on selection, and Search with no dates asks for them instead of guessing.
    await expect(page).toHaveURL(APP + "/");
    await search(page).click();
    await expect(page).toHaveURL(APP + "/");
    await expect(page.locator("#check-in-error")).toBeVisible();
    expect(calls.offers).toHaveLength(0);

    await pickDate(page, "check-in", "2030-12-06");
    await pickDate(page, "check-out", "2030-12-09");
    await search(page).click();
    await expect(page).toHaveURL(new RegExp(`/offline-properties/${PROPERTY}/offers\\?`));
    const url = new URL(page.url());
    expect(url.searchParams.get("checkIn")).toBe("2030-12-06");
    expect(url.searchParams.get("checkOut")).toBe("2030-12-09");
    expect(url.searchParams.get("nationality")).toBeTruthy();
    expect(JSON.parse(url.searchParams.get("rooms") ?? "[]")).toEqual([{ adults: 2, childAges: [] }]);
    await expect(page.locator("[data-offline-page]")).toBeVisible();
    await expect.poll(() => calls.offers.length).toBeGreaterThan(0);
    const query = new URL(calls.offers[0].url()).searchParams;
    expect(query.get("checkin")).toBe("2030-12-06");
    expect(query.get("checkout")).toBe("2030-12-09");
    expect(query.get("residency")).toMatch(/^[a-z]{2}$/);
    expect(query.get("guests[0][adults]")).toBe("2");
    await expect(page.getByText("Deluxe Room").first()).toBeVisible();
    // The property never reached a supplier endpoint, and no hotel search was run for it.
    expect(bookingSearches(calls)).toEqual([]);
    expect(calls.unexpected).toEqual([]);
  });

  test("typing again after choosing a property clears it, so a stale property can't be opened", async ({ page }) => {
    const calls = await mock(page, { destinations: () => ({ success: true, code: "OK", data: [], offline_properties: [offlineRow()] }) });
    await page.goto(APP + "/");
    await page.locator("#destination").pressSequentially("carlton", { delay: 30 });
    await page.locator("[data-destination-autocomplete]").getByRole("option").click();
    await page.locator("#destination").fill("zz");
    await pickDate(page, "check-in", "2030-12-06");
    await pickDate(page, "check-out", "2030-12-09");
    await search(page).click();
    // Back to a plain destination search: it asks for a destination instead of opening the property.
    await expect(page).toHaveURL(APP + "/");
    await expect(page.locator("#destination-error")).toBeVisible();
    expect(calls.offers).toHaveLength(0);
  });

  test("hotel-name mode lists offline properties after supplier hotels, and opens each its own way", async ({ page }) => {
    const calls = await mock(page, { suggest: () => ({ success: true, code: "OK", scope: "sandbox_known", data: [supplierRow, offlineRow(), { ...offlineRow({ property_id: "12345" }) }, { source: "offline", name: "No id" }] }) });
    await page.goto(APP + "/");
    await page.locator("[data-search-modes]").getByRole("button", { name: "Hotel name" }).click();
    await page.locator("#hotel-name").pressSequentially("carlton", { delay: 30 });
    const options = page.locator("[data-hotel-name-search]").getByRole("option");
    // The two malformed offline rows are dropped.
    await expect(options).toHaveCount(2);
    await expect(options.nth(0)).toHaveAttribute("data-hotel-hid", "10700720");
    await expect(options.nth(1)).toHaveAttribute("data-offline-property-id", PROPERTY);
    await expect(options.nth(1)).toContainText("* The Carlton Moscow");

    await options.nth(1).click();
    await expect(page).toHaveURL(APP + "/");
    await pickDate(page, "check-in", "2030-12-06");
    await pickDate(page, "check-out", "2030-12-09");
    await search(page).click();
    await expect(page).toHaveURL(new RegExp(`/offline-properties/${PROPERTY}/offers\\?`));
    await expect(page.locator("[data-offline-page]")).toBeVisible();
    await expect.poll(() => calls.offers.length).toBeGreaterThan(0);
    expect(bookingSearches(calls)).toEqual([]);
    expect(calls.unexpected).toEqual([]);
  });

  test("hotel-name mode with only offline rows (no supplier hotel) still lists them", async ({ page }) => {
    await mock(page, { suggest: () => ({ success: true, code: "OK", data: [offlineRow()] }) });
    await page.goto(APP + "/");
    await page.locator("[data-search-modes]").getByRole("button", { name: "Hotel name" }).click();
    await page.locator("#hotel-name").pressSequentially("carlton", { delay: 30 });
    await expect(page.locator("[data-hotel-name-search]").getByRole("option")).toHaveCount(1);
    await expect(page.locator("[data-hotel-name-state=empty]")).toHaveCount(0);
  });

  test("Arabic: the offline property is listed and opens the offers page in RTL", async ({ page }) => {
    const calls = await mock(page, { destinations: () => ({ success: true, code: "OK", data: [dubai], offline_properties: [offlineRow({ name: "فندق كارلتون موسكو" })] }) }, "ar");
    await page.goto(APP + "/");
    await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
    await page.locator("#destination").pressSequentially("carl", { delay: 30 });
    const panel = page.locator("[data-destination-autocomplete]");
    await expect(panel.locator("li[role=presentation]")).toHaveText(["المدن والمناطق", "الفنادق"]);
    await panel.getByRole("option", { name: /فندق كارلتون موسكو/ }).click();
    await pickDate(page, "check-in", "2030-12-06");
    await pickDate(page, "check-out", "2030-12-09");
    await page.locator("#hotel-search").getByRole("button", { name: "بحث", exact: true }).click();
    await expect(page).toHaveURL(new RegExp(`/offline-properties/${PROPERTY}/offers\\?`));
    await expect.poll(() => calls.offers.length).toBeGreaterThan(0);
    expect(bookingSearches(calls)).toEqual([]);
  });

  test("the destination list stays inside a phone viewport", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await mock(page, { destinations: () => ({ success: true, code: "OK", data: [dubai], offline_properties: [offlineRow({ name: "A very long offline property name that has to wrap inside the list", address: "1 Tverskaya Street, Moscow, Russian Federation" })] }) });
    await page.goto(APP + "/");
    await page.locator("#destination").pressSequentially("carlton", { delay: 30 });
    const panel = page.locator("[data-destination-autocomplete]");
    await expect(panel.getByRole("option")).toHaveCount(2);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    const box = await panel.getByRole("option").nth(1).boundingBox();
    expect(box!.height).toBeGreaterThanOrEqual(44);
  });
});
