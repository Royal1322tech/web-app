import { expect, test, type Page, type Route } from "@playwright/test";

/*
 * Saved hotels on the server (GET/POST/DELETE /api/v1/b2b/favorites/hotels) with real sign-in, on the
 * API build (port 4176) against MOCKED replies. Rooms stay in the browser. Nothing reaches staging.
 */
const APP = "http://127.0.0.1:4176";
const COMPANY = "8f14e45f-ceea-467a-9575-3c4b1f0b5c1a";
const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "Accept, Authorization, Content-Type, X-Locale", "Access-Control-Allow-Methods": "GET, POST, DELETE, OPTIONS", "Access-Control-Expose-Headers": "Retry-After" };
const profile = { message: "ok", data: { user: { id: 7, name: "Laila Hassan", email: "laila@example.com" }, company: { id: COMPANY, name: "Nile Gate Tours", legal_name: null, display_name: "Nile Gate Tours", status: "approved", account_currency: "USD", preferred_locale: "en", country_code: "EG", city: "Alexandria", address: "1 Corniche Road", business_type: "travel_agency", registration_no: "CR-1", tax_no: null, employee_count: 12 }, membership: { role_code: "company_admin", status: "active" } } };
const stay = new URLSearchParams({ destination: "dubai", nationality: "EG", checkIn: "2030-12-06", checkOut: "2030-12-09", rooms: JSON.stringify([{ adults: 2, childAges: [] }]) }).toString();
const hotel = (hid: number, is_favorite: boolean) => ({ result_index: hid, hid, name: `Hotel ${hid}`, address: `${hid} Test Street`, stars: 4, image: null, is_favorite, rooms: [{ room_name: "Junior Suite", meal_name: "breakfast", has_breakfast: true, bedding_type: null, selling_price: null, booking_enabled: false }], pricing_status: "unverified", booking_enabled: false });
const saved = (hid: number) => ({ id: hid, hid, supplier_code: "ratehawk", is_favorite: true, created_at: "2030-11-20T10:00:00Z", name: `Hotel ${hid}`, address: `${hid} Test Street`, stars: 4, image: null, latitude: null, longitude: null });

type Write = (route: Route, method: string, hid: number) => Promise<void> | void;
async function signedIn(page: Page, options: { flags?: Record<number, boolean>; write?: Write; list?: (pageNo: number) => unknown; rooms?: Promise<void> } = {}) {
  const calls: string[] = [];
  const flags = options.flags ?? { 101: false, 102: true };
  await page.addInitScript((companyId) => {
    if (!sessionStorage.getItem("royal-travel.b2b-session.v1")) sessionStorage.setItem("royal-travel.b2b-session.v1", JSON.stringify({ token: "12|mocked", expiresAt: Date.now() + 3_600_000, companyId }));
  }, COMPANY);
  await page.route("https://api.royal.test/**", async (route) => {
    const request = route.request();
    if (request.method() === "OPTIONS") return route.fulfill({ status: 204, headers: cors });
    const url = new URL(request.url());
    const path = url.pathname;
    if (path === "/api/v1/b2b/me") return route.fulfill({ headers: cors, json: profile });
    if (path === "/api/v1/b2b/hotels/search") return route.fulfill({ headers: cors, json: { success: true, code: "HOTEL_SEARCH_PREVIEW", message: "preview", data: { hotels: Object.entries(flags).map(([hid, flag]) => hotel(Number(hid), flag)), total: Object.keys(flags).length, page: 1, per_page: 20, currency: "USD", pricing_verified: false, booking_enabled: false } } });
    const rooms = path.match(/^\/api\/v1\/b2b\/hotels\/(\d+)\/rooms$/);
    if (rooms) {
      await options.rooms;
      return route.fulfill({ headers: cors, json: { hotel_hid: Number(rooms[1]), hotel: { is_favorite: false, latitude: null, longitude: null }, rooms_token: "rooms-token-A", expires_in_seconds: 900, total: 0, rooms: [] } });
    }
    if (path.startsWith("/api/v1/b2b/favorites/hotels")) {
      calls.push(`${request.method()} ${path}${url.search}${request.method() === "POST" ? ` ${request.postData()}` : ""}`);
      if (request.method() === "GET") return route.fulfill({ headers: cors, json: options.list ? options.list(Number(url.searchParams.get("page") ?? 1)) : { success: true, data: { current_page: 1, data: [], per_page: 24, total: 0, last_page: 1 } } });
      const hid = request.method() === "POST" ? (request.postDataJSON() as { hid: number }).hid : Number(path.split("/").pop());
      if (options.write) return options.write(route, request.method(), hid);
      return route.fulfill({ status: request.method() === "POST" ? 201 : 200, headers: cors, json: { success: true } });
    }
    return route.fulfill({ headers: cors, json: { locale: "en", direction: "ltr" } });
  });
  return calls;
}
const heart = (page: Page, hid: number) => page.locator(`[data-live-hotel] [data-favourite="hotel:${hid}"]`);
const toast = (page: Page) => page.locator("[data-favourites-toast]");

test.describe("saved hotels on the server (mocked API)", () => {
  test("search flags set every heart with no per-card request; save and remove go by hid", async ({ page }) => {
    const calls = await signedIn(page);
    await page.goto(`${APP}/search?${stay}`);
    await expect(heart(page, 101)).toHaveAttribute("aria-pressed", "false");
    await expect(heart(page, 102)).toHaveAttribute("aria-pressed", "true");
    expect(calls).toEqual([]);
    await heart(page, 101).click();
    await expect(heart(page, 101)).toHaveAttribute("aria-pressed", "true");
    await heart(page, 102).click();
    await expect(heart(page, 102)).toHaveAttribute("aria-pressed", "false");
    await expect.poll(() => calls.length).toBe(2);
    expect(calls).toEqual(['POST /api/v1/b2b/favorites/hotels {"hid":101,"language":"en"}', "DELETE /api/v1/b2b/favorites/hotels/102"]);
  });

  test("rapid clicks send one request while it is in flight", async ({ page }) => {
    let release: () => void = () => {};
    const gate = new Promise<void>((resolve) => { release = resolve; });
    const calls = await signedIn(page, { write: async (route) => { await gate; await route.fulfill({ status: 201, headers: cors, json: { success: true } }); } });
    await page.goto(`${APP}/search?${stay}`);
    await heart(page, 101).click();
    await expect(heart(page, 101)).toHaveAttribute("aria-busy", "true");
    await heart(page, 101).click();
    await heart(page, 101).click();
    release();
    await expect(heart(page, 101)).not.toHaveAttribute("aria-busy", /.*/);
    await expect(heart(page, 101)).toHaveAttribute("aria-pressed", "true");
    expect(calls.filter((call) => call.startsWith("POST"))).toHaveLength(1);
  });

  test("a failed save (503) is rolled back and says so", async ({ page }) => {
    await signedIn(page, { write: (route) => route.fulfill({ status: 503, headers: cors, json: { success: false, message: "Supplier unavailable" } }) });
    await page.goto(`${APP}/search?${stay}`);
    await heart(page, 101).click();
    await expect(toast(page)).toHaveText("Favourites couldn't be updated. Please try again.");
    await expect(heart(page, 101)).toHaveAttribute("aria-pressed", "false");
  });

  test("429: rolled back, then no further requests until the wait is over", async ({ page }) => {
    const calls = await signedIn(page, { write: (route) => route.fulfill({ status: 429, headers: { ...cors, "Retry-After": "60" }, json: { message: "Too Many Attempts." } }) });
    await page.goto(`${APP}/search?${stay}`);
    await heart(page, 101).click();
    await expect(toast(page)).toHaveText("Too many changes at once. Wait a minute, then try again.");
    await expect(heart(page, 101)).toHaveAttribute("aria-pressed", "false");
    await heart(page, 102).click();
    await expect(heart(page, 102)).toHaveAttribute("aria-pressed", "true");
    expect(calls.filter((call) => !call.startsWith("GET"))).toHaveLength(1);
  });

  test("an older reply can't undo a newer change (rooms reply arriving after a save)", async ({ page }) => {
    let release: () => void = () => {};
    const rooms = new Promise<void>((resolve) => { release = resolve; });
    await signedIn(page, { rooms });
    await page.goto(`${APP}/hotels/rooms/101?${stay}`);
    const intro = page.locator("[data-hotel-intro] [data-favourite='hotel:101']");
    await expect(intro).toHaveAttribute("aria-pressed", "false");
    await intro.click();
    await expect(intro).toHaveAttribute("aria-pressed", "true");
    await expect(toast(page)).toHaveText("Hotel saved to favourites");
    const reply = page.waitForResponse((response) => response.url().endsWith("/api/v1/b2b/hotels/101/rooms"));
    release();
    expect((await (await reply).json()).hotel.is_favorite).toBe(false);
    await expect(page.locator("[data-hotel-intro]")).toBeVisible();
    await expect(intro).toHaveAttribute("aria-pressed", "true");
  });

  test("old browser-saved hotels are neither shown nor uploaded; rooms stay local and kept", async ({ page }) => {
    const key = `royal-vacation.favourites.v3:${COMPANY}:7`;
    const legacy = [
      { kind: "hotel", hotelId: "555", savedAt: "2030-01-01T00:00:00.000Z", live: { name: "Old Local Hotel", address: null, stars: null, image: null, hotelName: null, bedding: null } },
      { kind: "room", hotelId: "101", roomId: "junior suite", savedAt: "2030-01-01T00:00:00.000Z", live: { name: "Junior Suite", address: null, stars: null, image: null, hotelName: "Hotel 101", bedding: null } },
    ];
    await page.addInitScript(([storageKey, items]) => { if (!localStorage.getItem(storageKey)) localStorage.setItem(storageKey, items); }, [key, JSON.stringify(legacy)] as const);
    const calls = await signedIn(page, { list: () => ({ success: true, data: { current_page: 1, data: [saved(102)], per_page: 24, total: 1, last_page: 1 } }) });
    await page.goto(`${APP}/favourites`);
    const list = page.locator("[data-favourites-page]");
    await expect(list.locator("[data-favourite-card='hotel:102']")).toContainText("Hotel 102");
    await expect(list).not.toContainText("Old Local Hotel");
    await page.getByRole("tab", { name: /Rooms/ }).click();
    await expect(list.locator("[data-favourite-card='room:101:junior suite']")).toContainText("Junior Suite");
    // Removing the room keeps the old hotel entry stored as it was.
    await list.locator("[data-favourite-card='room:101:junior suite'] [data-favourite]").click();
    await expect(list.locator("[data-favourites-state=empty]")).toBeVisible();
    const stored = await page.evaluate((storageKey) => localStorage.getItem(storageKey), key);
    expect(stored).toContain("Old Local Hotel");
    expect(stored).not.toContain("junior suite");
    expect(calls.filter((call) => !call.startsWith("GET"))).toEqual([]);
  });

  test("Favourites page: server list paged, removal by hid drops the card, availability is fresh", async ({ page }) => {
    const calls = await signedIn(page, { list: (pageNo) => ({ success: true, data: { current_page: pageNo, data: pageNo === 1 ? Array.from({ length: 24 }, (_, i) => saved(200 + i)) : [saved(300)], per_page: 24, total: 25, last_page: 2 } }) });
    await page.goto(`${APP}/favourites`);
    const cards = page.locator("[data-server-favourites] [data-favourite-card]");
    await expect(cards).toHaveCount(24);
    await expect(page.getByRole("tab", { name: /Hotels/ })).toContainText("25");
    await cards.first().locator("[data-favourite]").click();
    await expect(cards).toHaveCount(23);
    await expect(page.getByRole("tab", { name: /Hotels/ })).toContainText("24");
    expect(calls).toContain("DELETE /api/v1/b2b/favorites/hotels/200");
    await expect(cards.first().getByRole("link", { name: "Check availability" })).toHaveAttribute("href", /^\/hotels\/rooms\/201\?/);
    await page.locator("[data-favourites-pager]").getByRole("button", { name: "Next" }).click();
    await expect(cards).toHaveCount(1);
    expect(calls).toContain("GET /api/v1/b2b/favorites/hotels?page=2&per_page=24");
  });

  test("Favourites page error with retry, and Arabic phone layout fits", async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 800 });
    let first = true;
    await page.addInitScript(() => localStorage.setItem("royal-vacation.locale", "ar"));
    await signedIn(page, { list: () => { if (first) { first = false; return { nope: true }; } return { success: true, data: { current_page: 1, data: [saved(102)], per_page: 24, total: 1, last_page: 1 } }; } });
    await page.goto(`${APP}/favourites`);
    await expect(page.locator("[data-favourites-state=error]")).toContainText("تعذر تحميل المفضلة");
    await page.getByRole("button", { name: "حاول مرة أخرى" }).click();
    await expect(page.locator("[data-favourite-card='hotel:102']")).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
  });
});
