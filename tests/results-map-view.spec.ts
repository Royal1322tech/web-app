import { expect, test, type Page, type Request } from "@playwright/test";
import { toMapRequest } from "../src/features/hotels/api/b2b-hotel-map";
import { haversineKm } from "../src/features/hotels/lib/geo";

/*
 * "View on map" on the search results page, against MOCKED replies on the API build (port 4176,
 * api.royal.test). Map tiles are answered locally. Nothing reaches staging or OpenStreetMap.
 */
const APP = "http://127.0.0.1:4176";
const COMPANY = "8f14e45f-ceea-467a-9575-3c4b1f0b5c1a";
const TOKEN = "12|mocked-sanctum-token";
const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "Accept, Authorization, Content-Type, X-Locale", "Access-Control-Allow-Methods": "GET, POST, OPTIONS" };
const profile = { message: "ok", data: { user: { id: 7, name: "Laila Hassan", email: "laila@example.com" }, company: { id: COMPANY, name: "Nile Gate Tours", legal_name: "Nile Gate Tours LLC", display_name: "Nile Gate Tours", status: "approved", account_currency: "USD", preferred_locale: "en", country_code: "EG", city: "Alexandria", address: "1 Corniche Road", business_type: "travel_agency", registration_no: "CR-1", tax_no: null, employee_count: 12 }, membership: { role_code: "company_admin", status: "active" } } };
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==", "base64");
const ROOMS = JSON.stringify([{ adults: 2, childAges: [] }]);
const stay = (destination: string) => new URLSearchParams({ destination, nationality: "EG", checkIn: "2030-12-06", checkOut: "2030-12-09", rooms: ROOMS }).toString();

// A searched place (Places details) and its hotels.
const HOSPITAL = { name: "Dubai Hospital", address: "Al Baraha, Dubai", latitude: 25.2836, longitude: 55.3198 };
const CLINIC_NEAR = { hid: 9301, name: "Baraha Inn", stars: 3, latitude: 25.2850, longitude: 55.3210, image: null, address: "5 Baraha St" };
const CLINIC_FAR = { hid: 9302, name: "Creek Side Hotel", stars: 4, latitude: 25.2700, longitude: 55.3000, image: null, address: "6 Creek St" };

const area = (slug: string, name_en: string, name_ar: string, latitude: number, longitude: number, radius_km: number, is_default = false) =>
  ({ city: "dubai", city_name_en: "Dubai", city_name_ar: "دبي", slug, name_en, name_ar, latitude, longitude, radius_km, is_default });
const DOWNTOWN = area("downtown-dubai", "Downtown Dubai", "وسط مدينة دبي", 25.1972, 55.2744, 3, true);
const BUSINESS_BAY = area("business-bay", "Business Bay", "الخليج التجاري", 25.185, 55.265, 2.5);
const DEIRA = area("deira", "Deira", "ديرة", 25.2711, 55.3075, 3);
const DUBAI_CITY = { type: "city", slug: "dubai", city: "dubai", name_en: "Dubai", name_ar: "دبي", latitude: 25.2048, longitude: 55.2708, radius_km: 10 };
const PARIS_CITY = { type: "city", slug: "paris", city: "paris", name_en: "Paris", name_ar: "باريس", latitude: 48.8566, longitude: 2.3522, radius_km: 10 };
const asReference = (value: ReturnType<typeof area>) => ({ type: "area", slug: value.slug, city: value.city, name_en: value.name_en, name_ar: value.name_ar, latitude: value.latitude, longitude: value.longitude, radius_km: value.radius_km });

// Far: listed first by the supplier. Near: closest to the Downtown centre.
const FAR = { hid: 9001, name: "Far Tower Hotel", stars: 4, latitude: 25.215, longitude: 55.29, image: null, address: "1 Far Street" };
const NEAR = { hid: 9002, name: "Near Fountain Hotel", stars: 5, latitude: 25.201, longitude: 55.279, image: null, address: "2 Near Street" };
const BAY = { hid: 9101, name: "Bay Canal Hotel", stars: 4, latitude: 25.186, longitude: 55.266, image: null, address: "3 Canal Street" };
const PARIS_HOTEL = { hid: 9201, name: "Seine Hotel", stars: 3, latitude: 48.86, longitude: 2.35, image: null, address: "4 Rue Test" };

type MapReply = (body: Record<string, unknown>) => unknown;
const defaultMap: MapReply = (body) => {
  if (body.latitude !== undefined) return { area: null, reference: { type: "place", name_en: HOSPITAL.name, latitude: HOSPITAL.latitude, longitude: HOSPITAL.longitude, radius_km: Number(body.radius) / 1000 }, data: { hotels: [CLINIC_FAR, CLINIC_NEAR], total: 2, located: 2, without_location: 0, truncated: false } };
  if (body.area === "downtown-dubai") return { area: DOWNTOWN, reference: asReference(DOWNTOWN), data: { hotels: [FAR, NEAR], total: 5, located: 2, without_location: 3, truncated: false } };
  if (body.area === "business-bay") return { area: BUSINESS_BAY, reference: asReference(BUSINESS_BAY), data: { hotels: [BAY], total: 1, located: 1, without_location: 0, truncated: false } };
  if (body.destination === "paris") return { area: null, reference: PARIS_CITY, data: { hotels: [PARIS_HOTEL], total: 2, located: 1, without_location: 1, truncated: false } };
  return { area: null, reference: DUBAI_CITY, data: { hotels: [FAR, NEAR, BAY], total: 9, located: 3, without_location: 6, truncated: false } };
};

const listHotel = (index: number) => ({ result_index: index, hid: 7000 + index, name: `List Hotel ${index + 1}`, address: `${index + 1} List Street`, stars: 4, image: null,
  rooms: [{ room_name: "Junior Suite", meal_name: "breakfast", has_breakfast: true, bedding_type: null, selling_price: null, booking_enabled: false }], pricing_status: "unverified", booking_enabled: false });
const searchReply = { success: true, code: "HOTEL_SEARCH_PREVIEW", message: "preview", data: { hotels: [listHotel(0), listHotel(1)], total: 2, page: 1, per_page: 20, currency: "USD", pricing_verified: false, booking_enabled: false } };

type PlacesReply = (request: Request, url: URL) => { status?: number; json: unknown };
const defaultPlaces: PlacesReply = (request, url) => url.pathname.endsWith("/suggest")
  ? { json: { data: [{ place_id: "ChIJ-hospital", name: HOSPITAL.name, address: HOSPITAL.address }] } }
  : { json: { data: HOSPITAL } };

async function mock(page: Page, { map = defaultMap, mapStatus = 200, places = defaultPlaces }: { map?: MapReply; mapStatus?: number; places?: PlacesReply } = {}, locale: "en" | "ar" = "en") {
  const maps: Request[] = [];
  const placeCalls: Request[] = [];
  const searches: Request[] = [];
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
    const url = new URL(request.url());
    const path = url.pathname;
    if (path === "/api/v1/b2b/me") return route.fulfill({ status: 200, headers: cors, json: profile });
    if (path === "/api/v1/foundation-check") return route.fulfill({ status: 200, headers: cors, json: { locale, direction: locale === "ar" ? "rtl" : "ltr" } });
    if (path === "/api/v1/b2b/notifications/unread-count") return route.fulfill({ status: 200, headers: cors, json: { unread_count: 0 } });
    if (path === "/api/v1/b2b/destinations") return route.fulfill({ status: 200, headers: cors, json: { success: true, code: "OK", data: [] } });
    if (path === "/api/v1/b2b/hotels/search") { searches.push(request); return route.fulfill({ status: 200, headers: cors, json: searchReply }); }
    if (request.method() === "GET" && path === "/api/v1/b2b/hotel-areas") {
      const dubai = url.searchParams.get("city") === "dubai";
      return route.fulfill({ status: 200, headers: cors, json: { success: true, code: "OK", sandbox_only: true, defaults: dubai ? { dubai: "downtown-dubai" } : {}, data: dubai ? [DOWNTOWN, BUSINESS_BAY, DEIRA] : [] } });
    }
    if (request.method() === "POST" && path === "/api/v1/b2b/hotels/map") {
      maps.push(request);
      if (mapStatus !== 200) return route.fulfill({ status: mapStatus, headers: cors, json: { success: false, code: "DESTINATION_NOT_MAPPABLE", message: "The map is not available for this destination." } });
      return route.fulfill({ status: 200, headers: cors, json: { success: true, code: "HOTEL_AREA_MAP", ...(map(request.postDataJSON()) as object) } });
    }
    if (request.method() === "GET" && path.startsWith("/api/v1/b2b/places/")) {
      placeCalls.push(request);
      const reply = places(request, url);
      return route.fulfill({ status: reply.status ?? 200, headers: cors, json: reply.json });
    }
    const match = /^\/api\/v1\/b2b\/hotels\/(\d+)\/rooms$/.exec(path);
    if (request.method() === "POST" && match) return route.fulfill({ status: 200, headers: cors, json: { hotel_hid: Number(match[1]), rooms_token: "rooms-token-A", expires_in_seconds: 900, total: 0, rooms: [], hotel: { latitude: null, longitude: null } } });
    unexpected.push(`${request.method()} ${path}`);
    return route.fulfill({ status: 500, headers: cors, json: {} });
  });
  return { maps, searches, all, unexpected, placeCalls };
}

const cards = (page: Page) => page.locator("[data-map-list] [data-map-card]");
const km = (from: { latitude: number; longitude: number }, to: { latitude: number; longitude: number }) => haversineKm(from, to).toFixed(1);

async function openMapFromResults(page: Page, destination = "dubai") {
  await page.goto(`${APP}/search?${stay(destination)}`);
  await page.locator("[data-view-on-map]").click();
  await expect(page.locator("[data-results-map]")).toBeVisible();
}
async function chooseDowntown(page: Page, typed = "down") {
  await page.locator("#map-location").fill(typed);
  await page.locator("[data-area-option='downtown-dubai']").click();
  await expect(page.locator("[data-location-chip='downtown-dubai']")).toBeVisible();
}

test.describe("View on map (results page)", () => {
  test("helpers: the map body has the stay and the target only", () => {
    const criteria = { destination: "dubai", nationality: "EG", checkIn: "2030-12-06", checkOut: "2030-12-09", rooms: [{ adults: 2, childAges: [7] }] };
    expect(toMapRequest({ destination: "dubai" }, criteria, "en")).toEqual({ destination: "dubai", checkin: "2030-12-06", checkout: "2030-12-09", residency: "eg", language: "en", guests: [{ adults: 2, children: [7] }] });
    expect(toMapRequest({ area: "deira", destination: "dubai" }, criteria, "ar")).toMatchObject({ area: "deira", destination: "dubai", language: "ar" });
  });

  test("the button next to the count opens the map for the same search; Back returns to the list without a new search", async ({ page }) => {
    const api = await mock(page);
    await page.goto(`${APP}/search?${stay("dubai")}`);
    await expect(page.getByRole("heading", { name: "2 hotels in Dubai" })).toBeVisible();
    await page.locator("[data-view-on-map]").click();

    await expect(page).toHaveURL(/view=map/);
    const url = new URL(page.url());
    for (const [key, value] of new URLSearchParams(stay("dubai"))) expect(url.searchParams.get(key)).toBe(value);
    await expect(cards(page)).toHaveCount(3);
    // City centre by default: destination + stay only (no area, no coordinates, no radius).
    expect(api.maps[0].postDataJSON()).toEqual({ destination: "dubai", checkin: "2030-12-06", checkout: "2030-12-09", residency: "eg", language: "en", guests: [{ adults: 2, children: [] }] });
    await expect(page.locator("#api-hotel-results")).toBeHidden();

    await page.goBack();
    await expect(page.locator("[data-results-map]")).toHaveCount(0);
    await expect(page.getByRole("heading", { name: "2 hotels in Dubai" })).toBeVisible();
    expect(api.searches).toHaveLength(1);
    expect(api.unexpected).toEqual([]);
  });

  test("a chosen area: chip, distances from its centre, count, nearest first, distance pins and sort", async ({ page }) => {
    await mock(page);
    await openMapFromResults(page);
    await expect(page.locator("[data-location-chip]")).toHaveCount(0);
    await expect(page.locator("[data-distance-reference=city]")).toContainText("Distances from the city centre");
    await chooseDowntown(page);
    await expect(page.locator("[data-location-chip='downtown-dubai']")).toContainText("Downtown Dubai");
    await expect(page.locator("[data-distance-reference=area]")).toContainText("Distances from the centre of Downtown Dubai");
    await expect(page.locator("[data-distance-reference=area]")).toContainText("Straight-line, approximate");
    await expect(page.locator("[data-map-count]")).toHaveText("5 hotels, 3 without location yet");
    await expect(page.locator("[data-map-partial]")).toContainText("3 hotels have no location yet");
    await expect(cards(page).nth(0)).toContainText("Near Fountain Hotel");
    await expect(cards(page).nth(0)).toContainText(`${km(DOWNTOWN, NEAR)} km from the centre of Downtown Dubai`);
    await expect(cards(page).nth(0).getByRole("button", { name: "View location" })).toBeEnabled();
    await expect(page.locator(".leaflet-marker-icon.hotel-map-marker")).toHaveCount(2);
    await expect(page.locator('.leaflet-marker-icon[title="Near Fountain Hotel"]')).toHaveText(`${km(DOWNTOWN, NEAR)} km`);
    // Every pin is a distance only: no price, no currency.
    for (const label of await page.locator(".leaflet-marker-icon.hotel-map-marker").allTextContents()) expect(label).toMatch(/^\d+\.\d km$/);

    await page.locator("#map-sort").selectOption("supplier");
    await expect(cards(page).nth(0)).toContainText("Far Tower Hotel");
  });

  test("typing an area of this city changes the hotels and distances", async ({ page }) => {
    const api = await mock(page);
    await openMapFromResults(page);
    await page.locator("#map-location").fill("busi");
    await page.locator("[data-area-option='business-bay']").click();

    await expect(page).toHaveURL(/area=business-bay/);
    await expect(page.locator("[data-location-chip='business-bay']")).toBeVisible();
    await expect(cards(page)).toHaveCount(1);
    await expect(cards(page).nth(0)).toContainText(`${km(BUSINESS_BAY, BAY)} km from the centre of Business Bay`);
    expect(api.maps.at(-1)!.postDataJSON()).toMatchObject({ area: "business-bay", destination: "dubai" });

    // Arabic names match too; only this city's areas are offered.
    await page.locator("#map-location").fill("ديرة");
    await expect(page.locator("[data-area-option]")).toHaveText(["Deira"]);
  });

  test("removing the chip returns to the city centre; no current-location control and geolocation is never requested", async ({ page }) => {
    await page.addInitScript(() => {
      (window as unknown as { __geoCalls: number }).__geoCalls = 0;
      const count = () => { (window as unknown as { __geoCalls: number }).__geoCalls += 1; };
      Object.defineProperty(navigator, "geolocation", { configurable: true, value: { getCurrentPosition: count, watchPosition: count, clearWatch: () => {} } });
    });
    const api = await mock(page);
    await openMapFromResults(page);
    await chooseDowntown(page);
    await page.getByRole("button", { name: "Remove Downtown Dubai" }).click();
    await expect(page.locator("[data-distance-reference=city]")).toContainText("Distances from the city centre");
    await expect(cards(page)).toHaveCount(3);
    expect(Object.keys(api.maps.at(-1)!.postDataJSON())).not.toContain("area");
    await expect(page).not.toHaveURL(/area=/);
    await expect(page.locator("[data-use-my-location]")).toHaveCount(0);
    await expect(page.getByText("Use my current location")).toHaveCount(0);
    expect(await page.evaluate(() => (window as unknown as { __geoCalls: number }).__geoCalls)).toBe(0);
  });

  test("Search for a place: suggest + details share one session token, nearby search sends lat/lng/radius only, nearest first; clear returns to the city centre", async ({ page }) => {
    const api = await mock(page);
    await openMapFromResults(page);
    await chooseDowntown(page);
    await page.locator("#map-place").pressSequentially("dubai hosp", { delay: 20 });
    await page.locator("[data-place-option]").filter({ hasText: "Dubai Hospital" }).click();

    await expect(page.locator("[data-place-chip]")).toContainText("Dubai Hospital");
    await expect(page.locator("[data-location-chip]")).toHaveCount(0); // a place replaces the area
    await expect(page.locator("[data-distance-reference=place]")).toContainText("Distances from Dubai Hospital");
    await expect(page.locator("[data-distance-reference=place]")).toContainText("Straight-line, approximate");
    await expect(cards(page).nth(0)).toContainText("Baraha Inn");
    await expect(cards(page).nth(0)).toContainText(`${km(HOSPITAL, CLINIC_NEAR)} km from Dubai Hospital`);

    const suggests = api.placeCalls.filter((r) => r.url().includes("/suggest"));
    const details = api.placeCalls.filter((r) => r.url().includes("/details"));
    expect(details).toHaveLength(1);
    const suggestParams = new URL(suggests.at(-1)!.url()).searchParams;
    const detailParams = new URL(details[0].url()).searchParams;
    expect(suggestParams.get("q")).toBe("dubai hosp");
    expect(suggestParams.get("destination")).toBe("dubai");
    expect(suggestParams.get("language")).toBe("en");
    expect(suggestParams.get("session_token")).toMatch(/^[0-9a-f-]{36}$/);
    expect(detailParams.get("place_id")).toBe("ChIJ-hospital");
    expect(detailParams.get("session_token")).toBe(suggestParams.get("session_token"));
    const body = api.maps.at(-1)!.postDataJSON();
    expect(body).toMatchObject({ destination: "dubai", latitude: HOSPITAL.latitude, longitude: HOSPITAL.longitude, radius: 2000 });
    expect(Object.keys(body)).not.toContain("area");
    expect(page.url()).not.toContain("session_token");

    // Radius change: a new nearby search with an integer radius in metres.
    await page.locator("#map-radius").selectOption("5000");
    await expect.poll(() => api.maps.at(-1)!.postDataJSON().radius).toBe(5000);

    // A new search uses a fresh session token.
    await page.locator("#map-place").pressSequentially("hospital", { delay: 20 });
    await expect(page.locator("[data-place-option]")).toHaveCount(1);
    const fresh = new URL(api.placeCalls.filter((r) => r.url().includes("/suggest")).at(-1)!.url()).searchParams.get("session_token");
    expect(fresh).not.toBe(suggestParams.get("session_token"));

    // Clear: back to the city centre (destination only).
    await page.getByRole("button", { name: "Clear Dubai Hospital" }).click();
    await expect(page.locator("[data-distance-reference=city]")).toBeVisible();
    const last = api.maps.at(-1)!.postDataJSON();
    for (const key of ["area", "latitude", "longitude", "radius"]) expect(Object.keys(last)).not.toContain(key);
    expect(api.unexpected).toEqual([]);
  });

  test("Search for a place: empty, 404, 422, 429, 503 and 403 replies are explained", async ({ page }) => {
    let mode: { suggest?: [number, unknown]; details?: [number, unknown] } = { suggest: [200, { data: [] }] };
    await mock(page, { places: (request, url) => {
      const [status, json] = (url.pathname.endsWith("/suggest") ? mode.suggest : mode.details) ?? [200, { data: [{ place_id: "p1", name: "Dubai Hospital" }] }];
      return { status, json };
    } });
    await openMapFromResults(page);
    const input = page.locator("#map-place");
    await input.pressSequentially("zzz", { delay: 20 });
    await expect(page.locator("[data-place-state=empty]")).toBeVisible();

    for (const [status, state] of [[422, "invalid"], [429, "rate_limited"], [503, "unavailable"], [403, "forbidden"]] as const) {
      mode = { suggest: [status, { message: "x" }] };
      await input.fill(`q${status}`);
      await expect(page.locator(`[data-place-state=${state}]`)).toBeVisible();
    }

    mode = { details: [404, { message: "Not found" }] };
    await input.fill("dubai hospital");
    await page.locator("[data-place-option]").first().click();
    // A 404 on details means the suggestion (opaque ID) expired: suggestions are refreshed, nothing is chosen.
    await expect(page.locator("[data-place-state=expired]")).toContainText("expired");
    await expect(page.locator("[data-place-chip]")).toHaveCount(0);
  });

  test("real staging reply for Dubai Hospital (area null, nameless place reference, null stars/image) renders hotels, marker, radius and nearest-first distances", async ({ page }) => {
    const REAL = JSON.parse(`{"success":true,"code":"HOTEL_AREA_MAP","message":"Hotels available in the area. Prices are shown on the rooms page.","area":null,"reference":{"type":"place","destination":"dubai","latitude":25.2848034,"longitude":55.3215493,"radius_km":2},"data":{"hotels":[{"hid":7800877,"name":"Avani Deira Dubai Hotel","stars":5,"latitude":25.270908,"longitude":55.329517,"image":"https:\\/\\/cdn.worldota.net\\/t\\/640x400\\/content\\/7f\\/cd\\/7fcd65a7664becb76378d7be752f8dc0919fb621.jpeg","address":"Deira, Abu Baker Al Siddique Road, 36, Dubai"},{"hid":10698574,"name":"Nim's Apartment 104","stars":null,"latitude":25.27295,"longitude":55.31622,"image":null,"address":"Al Mateena Street, Dubai"}],"total":3,"located":2,"without_location":1,"truncated":false}}`);
    const REF = { latitude: 25.2848034, longitude: 55.3215493 };
    await mock(page, { map: (body) => (body.latitude !== undefined ? REAL : defaultMap(body)) });
    await openMapFromResults(page);
    await page.locator("#map-place").pressSequentially("dubai hosp", { delay: 20 });
    await page.locator("[data-place-option]").filter({ hasText: "Dubai Hospital" }).click();

    await expect(page.locator("[data-map-state]")).toHaveCount(0); // no "unavailable" error
    await expect(cards(page)).toHaveCount(2);
    await expect(cards(page).nth(0)).toContainText("Nim's Apartment 104"); // nearest first
    await expect(cards(page).nth(0)).toContainText(`${km(REF, { latitude: 25.27295, longitude: 55.31622 })} km from Dubai Hospital`);
    await expect(cards(page).nth(1)).toContainText("Avani Deira Dubai Hotel");
    await expect(cards(page).nth(1)).toContainText(`${km(REF, { latitude: 25.270908, longitude: 55.329517 })} km from Dubai Hospital`);
    await expect(page.locator("[data-map-count]")).toContainText("3 hotels, 1 without location yet");
    await expect(page.locator("[data-distance-reference=place]")).toContainText("Distances from Dubai Hospital");
    await expect(page.locator("[data-map-radius]")).toContainText("Radius 2 km");
    await expect(page.locator(".leaflet-marker-icon.area-map-place")).toHaveCount(1); // the selected place's own marker
    await expect(page.locator(".leaflet-marker-icon.hotel-map-marker")).toHaveCount(2);
  });

  const nearbyReply = (hotels: Array<[number, string, number, number]>): MapReply => (body) => body.latitude === undefined ? defaultMap(body) : ({
    success: true, code: "HOTEL_AREA_MAP", area: null,
    reference: { type: "place", destination: "dubai", latitude: 25.2848034, longitude: 55.3215493, radius_km: 2 },
    data: { hotels: hotels.map(([hid, name, latitude, longitude]) => ({ hid, name, stars: null, latitude, longitude, image: null, address: null })), total: hotels.length, located: hotels.length, without_location: 0, truncated: false },
  });
  const chooseHospital = async (page: Page) => {
    await openMapFromResults(page);
    await page.locator("#map-place").pressSequentially("dubai hosp", { delay: 20 });
    await page.locator("[data-place-option]").filter({ hasText: "Dubai Hospital" }).click();
    await expect(cards(page).first()).toBeVisible();
  };
  /** Every pin, cluster and the place marker lies inside the map container. */
  const allInside = (page: Page) => page.evaluate(() => {
    const box = document.querySelector("[data-area-map] .leaflet-container")!.getBoundingClientRect();
    return [...document.querySelectorAll("[data-area-map] .leaflet-marker-icon")].every((el) => {
      const r = el.getBoundingClientRect();
      return r.left >= box.left - 1 && r.right <= box.right + 1 && r.top >= box.top - 1 && r.bottom <= box.bottom + 1;
    });
  });

  test("the map refits after a viewport resize and an orientation change, and clusters stay correct while zooming and resizing", async ({ page }) => {
    // A and B ~20 m apart (cluster at the fitted zoom); C ~1.4 km away.
    await mock(page, { map: nearbyReply([[1, "Pin A", 25.2700, 55.3160], [2, "Pin B", 25.27018, 55.3160], [3, "Pin C", 25.2850, 55.3300]]) });
    await page.setViewportSize({ width: 1280, height: 800 });
    await chooseHospital(page);
    await page.locator("[data-area-map]").scrollIntoViewIfNeeded();
    await expect(page.locator(".area-map-cluster")).toHaveCount(1);
    await expect(page.locator(".area-map-cluster")).toHaveText("2");
    await expect(page.locator(".leaflet-marker-icon.hotel-map-marker")).toHaveCount(1);
    await expect.poll(() => allInside(page)).toBe(true);

    // Phone portrait, then landscape: everything is refitted into the new size.
    for (const size of [{ width: 390, height: 844 }, { width: 844, height: 390 }, { width: 1280, height: 800 }]) {
      await page.setViewportSize(size);
      if (size.width < 900) await page.locator("[data-pane-button=map]").click();
      await expect(page.locator(".area-map-cluster")).toHaveCount(1);
      await expect(page.locator(".leaflet-marker-icon.hotel-map-marker")).toHaveCount(1);
      await expect.poll(() => allInside(page)).toBe(true);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    }

    // Zooming in splits the cluster (click zooms to its hotels, so all three pins show); a resize afterwards keeps the user's view and the pins.
    await page.locator(".area-map-cluster").click();
    await expect(page.locator(".area-map-cluster")).toHaveCount(0);
    await expect(page.locator(".leaflet-marker-icon.hotel-map-marker")).toHaveCount(3);
    await page.setViewportSize({ width: 1100, height: 760 });
    await expect(page.locator(".area-map-cluster")).toHaveCount(0);
    await expect(page.locator(".leaflet-marker-icon.hotel-map-marker")).toHaveCount(3);
  });

  test("Arabic (RTL): controls, chip, radius and states lay out right-to-left without overflow; the map stays LTR", async ({ page }) => {
    await mock(page, { map: nearbyReply([[1, "Pin A", 25.2700, 55.3160], [3, "Pin C", 25.2850, 55.3300]]) }, "ar");
    for (const size of [{ width: 1280, height: 800 }, { width: 390, height: 844 }]) {
      await page.setViewportSize(size);
      await page.goto(`${APP}/search?${stay("dubai")}`);
      await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
      await page.locator("[data-view-on-map]").click();
      await page.locator("#map-place").pressSequentially("dubai hosp", { delay: 20 });
      await page.locator("[data-place-option]").filter({ hasText: "Dubai Hospital" }).click();
      await expect(page.locator("[data-map-radius]")).toContainText("النطاق 2 كم");
      await expect(page.locator("[data-distance-reference=place]")).toContainText("المسافات من");
      await expect(page.locator("[data-area-map] > div").first()).toHaveAttribute("dir", "ltr");
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
      // RTL order: the Location field starts on the right, so it sits to the right of the Search-for-a-place field.
      if (size.width >= 1100) {
        const loc = await page.locator("[data-location-filter]").boundingBox();
        const plc = await page.locator("[data-place-search] > div").first().boundingBox();
        expect(loc!.x).toBeGreaterThan(plc!.x);
      }
      // The chip's clear control stays inside the field box.
      const box = await page.locator("[data-place-chip]").boundingBox();
      const field = await page.locator("[data-place-search] > div").first().boundingBox();
      expect(box!.x).toBeGreaterThanOrEqual(field!.x - 1);
      expect(box!.x + box!.width).toBeLessThanOrEqual(field!.x + field!.width + 1);
    }
  });

  test("a failed map request shows a retry panel (not a blank page) and Retry recovers", async ({ page }) => {
    let status = 503;
    await mock(page, { map: (body) => defaultMap(body), mapStatus: 200 });
    await page.route("https://api.royal.test/api/v1/b2b/hotels/map", async (route) => {
      if (status === 503) return route.fulfill({ status: 503, headers: { "access-control-allow-origin": "*" }, json: { message: "down" } });
      return route.fallback();
    });
    await openMapFromResults(page);
    await expect(page.locator("[data-map-state=unavailable]")).toBeVisible();
    await expect(page.locator("[data-map-retry]")).toBeVisible();
    status = 200;
    await page.locator("[data-map-retry]").click();
    await expect(cards(page).first()).toBeVisible();
  });

  test("a city without curated areas uses the city centre (no chip)", async ({ page }) => {
    const api = await mock(page);
    await openMapFromResults(page, "paris");
    await expect(page.locator("[data-location-chip]")).toHaveCount(0);
    await expect(page.locator("[data-location-city]")).toHaveText("All of Paris");
    await expect(page.locator("#map-location")).toHaveCount(0);
    await expect(page.locator("[data-distance-reference=city]")).toBeVisible();
    await expect(cards(page).nth(0)).toContainText(`${km(PARIS_CITY, PARIS_HOTEL)} km from the city centre`);
    expect(api.maps[0].postDataJSON()).toMatchObject({ destination: "paris" });
    expect(Object.keys(api.maps[0].postDataJSON())).not.toContain("area");
    await expect(page.locator("[data-use-my-location]")).toHaveCount(0);
  });

  test("split layout; card hover highlights its pin and a pin click highlights and scrolls to its card", async ({ page }) => {
    await mock(page);
    await openMapFromResults(page);
    await chooseDowntown(page);
    const list = await page.locator("[data-map-list-pane]").boundingBox();
    const map = await page.locator("[data-map-pane]").boundingBox();
    expect(list && map && list.x < map.x && map.width > list.width).toBe(true);
    await expect(page.locator("[data-map-pane]")).toHaveCSS("position", "sticky");

    await cards(page).filter({ hasText: "Far Tower Hotel" }).hover();
    await expect(page.locator('.leaflet-marker-icon[title="Far Tower Hotel"]')).toHaveClass(/hotel-map-marker--active/);

    await page.locator('.leaflet-marker-icon[title="Near Fountain Hotel"]').click();
    await expect(cards(page).filter({ hasText: "Near Fountain Hotel" })).toHaveAttribute("data-active", "true");
    const popup = page.locator("[data-area-map-popup='9002']");
    await expect(popup).toContainText("★★★★★");
    await expect(popup).toContainText(`${km(DOWNTOWN, NEAR)} km from the centre of Downtown Dubai`);
    await popup.getByRole("link", { name: "View rooms" }).click();
    await expect(page).toHaveURL(/\/hotels\/rooms\/9002\?/);
    expect(new URL(page.url()).searchParams.get("checkIn")).toBe("2030-12-06");
    await expect(page.locator("[data-hotel-intro] [data-hotel-location]").getByRole("button", { name: "View location" })).toBeEnabled();
  });

  test("mobile: a List | Map toggle shows one pane at a time", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await mock(page);
    await openMapFromResults(page);
    await chooseDowntown(page);
    await expect(page.locator("[data-pane-button=list]")).toHaveAttribute("aria-pressed", "true");
    await expect(page.locator("[data-map-list-pane]")).toBeVisible();
    await expect(page.locator("[data-map-pane]")).toBeHidden();
    await page.locator("[data-pane-button=map]").click();
    await expect(page.locator("[data-map-pane]")).toBeVisible();
    await expect(page.locator("[data-map-list-pane]")).toBeHidden();
    await expect(page.locator(".leaflet-marker-icon.hotel-map-marker")).toHaveCount(2);
  });

  test("no hotel with a location still shows the map, the reference and an explanation", async ({ page }) => {
    await mock(page, { map: () => ({ area: DOWNTOWN, reference: asReference(DOWNTOWN), data: { hotels: [], total: 4, located: 0, without_location: 4, truncated: false } }) });
    await openMapFromResults(page);
    await expect(page.locator("[data-area-map]")).toBeVisible();
    await expect(page.locator(".leaflet-marker-icon.hotel-map-event--reference")).toHaveCount(1);
    await expect(page.locator("path.leaflet-interactive")).toHaveCount(1); // the area circle
    await expect(page.locator("[data-map-partial]")).toContainText("4 hotels have no location yet");
    await expect(page.locator("[data-map-count]")).toHaveText("4 hotels, 4 without location yet");
  });

  test("a destination that can't be mapped is explained", async ({ page }) => {
    await mock(page, { mapStatus: 422 });
    await openMapFromResults(page);
    await expect(page.locator("[data-map-state=not_mappable]")).toBeVisible();
  });

  test("Arabic (RTL): button, chip, area names and distance wording", async ({ page }) => {
    await mock(page, {}, "ar");
    await page.goto(`${APP}/search?${stay("dubai")}`);
    await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
    await page.getByRole("button", { name: "عرض على الخريطة" }).click();
    await expect(page.locator("[data-distance-reference=city]")).toContainText("المسافات من وسط المدينة");
    await expect(page.getByLabel("ابحث عن مكان")).toBeVisible();
    await chooseDowntown(page, "وسط");
    await expect(page.locator("[data-location-chip='downtown-dubai']")).toContainText("وسط مدينة دبي");
    await expect(page.locator("[data-distance-reference=area]")).toContainText("المسافات من وسط وسط مدينة دبي");
    await expect(page.locator("[data-distance-reference=area]")).toContainText("مسافة مباشرة تقريبية");
    await expect(cards(page).first().getByRole("link", { name: /عرض الغرف/ })).toBeVisible();
    await expect(page.getByRole("button", { name: "استخدم موقعي الحالي" })).toHaveCount(0);
  });
});

test("map cards show the saved state from is_favorite in the map reply, with no per-card favourite requests", async ({ page }) => {
  const api = await mock(page, { map: (body) => {
    const reply = defaultMap(body) as { data: { hotels: Record<string, unknown>[] } };
    return { ...reply, data: { ...reply.data, hotels: reply.data.hotels.map((hotel) => ({ ...hotel, is_favorite: hotel.hid === NEAR.hid })) } };
  } });
  await openMapFromResults(page);
  await chooseDowntown(page);
  await expect(page.locator(`[data-map-card="${NEAR.hid}"] [data-favourite="hotel:${NEAR.hid}"]`)).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator(`[data-map-card="${FAR.hid}"] [data-favourite="hotel:${FAR.hid}"]`)).toHaveAttribute("aria-pressed", "false");
  const box = await page.locator(`[data-map-card="${NEAR.hid}"] [data-favourite]`).boundingBox();
  expect(Math.round(box!.height)).toBeGreaterThanOrEqual(44);
  expect(api.all.filter((request) => request.url().includes("/favorites/"))).toHaveLength(0);
  expect(api.unexpected).toEqual([]);
});
