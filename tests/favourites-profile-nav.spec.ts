import { expect, test, type Page } from "@playwright/test";
import { visit } from "./helpers/demo-login";

/*
 * Favourites (saved in this browser, per signed-in user and company), the phone Profile hub and the
 * phone bottom navigation. Demo build on 4173; the API parts use MOCKED replies on 4174/4176
 * (api.royal.test), nothing reaches staging.
 */
const search = "/search?destination=Sharm%20El%20Sheikh&nationality=EG&checkIn=2030-11-20&checkOut=2030-11-23&rooms=%5B%7B%22adults%22%3A2%2C%22childAges%22%3A%5B%5D%7D%5D";
const overflow = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
const toast = (page: Page) => page.locator("[data-favourites-toast]");

test.describe("favourites (demo build, browser storage)", () => {
  test("hotel heart saves without navigating, syncs across pages, persists and is removed from My Favourites", async ({ page }) => {
    await visit(page, search);
    const card = page.locator('article[class*="resultCard"]').first();
    const heart = card.locator("[data-favourite^='hotel:']");
    const key = await heart.getAttribute("data-favourite");
    const url = page.url();
    await expect(heart).toHaveAttribute("aria-pressed", "false");
    await heart.click();
    await expect(heart).toHaveAttribute("aria-pressed", "true");
    expect(page.url()).toBe(url);
    await expect(toast(page)).toContainText("Hotel saved to favourites");
    await page.reload();
    await expect(page.locator(`[data-favourite='${key}']`).first()).toHaveAttribute("aria-pressed", "true");
    await page.setViewportSize({ width: 1440, height: 1000 });
    await page.locator("header").getByRole("link", { name: "My Favourites" }).click();
    await expect(page).toHaveURL(/\/favourites$/);
    const saved = page.locator(`[data-favourite-card='${key}']`);
    await expect(saved).toBeVisible();
    await expect(saved.getByRole("link", { name: "Check availability" })).toBeVisible();
    await expect(page.locator("[data-favourites-page]")).not.toContainText(/\$\d/);
    await saved.locator("[data-favourite]").click();
    await expect(page.locator("[data-favourites-state=empty]")).toBeVisible();
    await page.getByRole("button", { name: "Account menu" }).click();
    await expect(page.getByRole("link", { name: "My Favourites" }).last()).toHaveAttribute("href", "/favourites");
  });

  test("rooms tab: a room heart on the hotel page, keyboard tabs and a fresh availability link", async ({ page }) => {
    await visit(page, "/hotels/eastern-al-montazah");
    const heart = page.locator("[data-favourite^='room:']").first();
    await heart.scrollIntoViewIfNeeded();
    await heart.click();
    await expect(heart).toHaveAttribute("aria-pressed", "true");
    await expect(toast(page)).toContainText("Room saved to favourites");
    await page.goto("/favourites");
    await page.getByRole("tab", { name: /Hotels/ }).focus();
    await page.keyboard.press("ArrowRight");
    await expect(page.getByRole("tab", { name: /Rooms/ })).toHaveAttribute("aria-selected", "true");
    await expect(page).toHaveURL(/tab=rooms/);
    const room = page.locator("[data-favourite-card^='room:']");
    await expect(room).toHaveCount(1);
    await expect(room).toContainText(/Eastern|Montazah/i);
    await expect(room.getByRole("link", { name: "Check availability" })).toHaveAttribute("href", "/hotels/eastern-al-montazah#rooms");
  });

  test("a failed save rolls back and says so", async ({ page }) => {
    await page.addInitScript(() => {
      const original = Storage.prototype.setItem;
      Storage.prototype.setItem = function (key: string, value: string) { if (key === "royal-vacation.favourites.v2") throw new Error("blocked"); return original.call(this, key, value); };
    });
    await visit(page, search);
    const heart = page.locator('article[class*="resultCard"]').first().locator("[data-favourite]");
    await heart.click();
    await expect(toast(page)).toContainText("couldn't be updated");
    await expect(heart).toHaveAttribute("aria-pressed", "false");
  });
});

test.describe("phone profile hub and bottom navigation (demo build)", () => {
  test("hub: identity, wallet and points, grouped menu, details view, desktop unchanged", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await visit(page, "/profile");
    const hub = page.locator("[data-mobile-profile]");
    await expect(hub.getByRole("heading", { name: "My Profile", level: 1 })).toBeVisible();
    await expect(hub.locator("[data-summary-card=wallet]")).toContainText("My Wallet");
    await expect(hub.locator("[data-summary-card=wallet]")).toContainText("$");
    await expect(hub.locator("[data-summary-card=points]")).toContainText(/\d/);
    for (const group of ["Account", "Bookings & Requests", "Finance", "Support"]) await expect(hub.getByRole("region", { name: group })).toBeVisible();
    for (const [name, href] of [["Settings", "/account/settings"], ["My Bookings", "/bookings"], ["My Rentals", "/car-rental/bookings"], ["My Tickets", "/tickets"], ["Group Quotations", "/group-quotation"], ["My Group Requests", "/group-requests"], ["Transactions", "/transactions"], ["Invoices", "/invoices"], ["Contact Us", "/contact"], ["Favourites", "/favourites"]]) {
      await expect(hub.getByRole("link", { name, exact: true })).toHaveAttribute("href", href);
    }
    expect(await overflow(page)).toBeLessThanOrEqual(0);
    await hub.getByRole("link", { name: "Personal Information", exact: true }).click();
    await expect(page).toHaveURL(/\/profile\?view=details$/);
    await expect(page.locator("[data-mobile-profile]")).toHaveCount(0);
    await expect(page.getByRole("heading", { name: "Personal information" })).toBeVisible();
    await page.setViewportSize({ width: 1024, height: 900 });
    await page.goto("/profile");
    await expect(page.locator("[data-mobile-profile]")).toHaveCount(0);
    await expect(page.locator("[data-mobile-bottom-nav]")).toBeHidden();
  });

  test("bottom navigation: active states on nested routes, hidden on focused flows, content not covered", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await visit(page, "/");
    const nav = page.locator("[data-mobile-bottom-nav]");
    await expect(nav).toBeVisible();
    await expect(nav.getByRole("link")).toHaveCount(5);
    const current = () => nav.locator("[aria-current=page]");
    await expect(current()).toHaveText("Home");
    for (const [path, label] of [["/hotels/eastern-al-montazah", "Hotels"], ["/car-rental", "Cars"], ["/bookings", "Bookings"], ["/car-rental/bookings", "Bookings"], ["/wallet", "Profile"], ["/favourites", "Profile"]] as const) {
      await page.goto(path);
      await expect(current()).toHaveText(label);
    }
    await nav.getByRole("link", { name: "Hotels" }).click();
    await expect(page).toHaveURL(/\/search/);
    await page.goBack();
    await expect(page).toHaveURL(/\/favourites$/);
    for (const path of ["/booking/summary", "/bookings/DEMO-1001/voucher"]) { await page.goto(path); await expect(nav).toHaveCount(0); }
    await page.goto("/profile");
    const logout = page.getByRole("button", { name: "Log Out" });
    await expect(page.locator("[data-mobile-profile]")).toBeVisible();
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
    await expect.poll(() => page.evaluate(() => Math.ceil(window.scrollY + window.innerHeight) >= document.documentElement.scrollHeight - 1)).toBe(true);
    const [button, bar] = [await logout.boundingBox(), await nav.boundingBox()];
    expect(button!.y + button!.height).toBeLessThanOrEqual(bar!.y);
    await logout.click();
    await expect(page).toHaveURL(/\/(welcome|login)/);
    await expect(nav).toHaveCount(0);
  });

  for (const locale of ["en", "ar"] as const) {
    test(`phone layouts fit (${locale})`, async ({ page }) => {
      await page.addInitScript((value) => localStorage.setItem("royal-vacation.locale", value), locale);
      await visit(page, "/profile");
      for (const width of [320, 375, 390, 430, 768]) {
        await page.setViewportSize({ width, height: 844 });
        for (const path of ["/profile", "/favourites", "/"]) {
          await page.goto(path);
          await expect(page.locator("html")).toHaveAttribute("dir", locale === "ar" ? "rtl" : "ltr");
          expect(await overflow(page), `${path} @${width}`).toBeLessThanOrEqual(0);
        }
      }
      await page.setViewportSize({ width: 390, height: 844 });
      await page.goto("/profile");
      await expect(page.locator("[data-mobile-profile] h1")).toHaveText(locale === "ar" ? "ملفي الشخصي" : "My Profile");
      await expect(page.locator("[data-mobile-bottom-nav] [aria-current=page]")).toHaveText(locale === "ar" ? "حسابي" : "Profile");
    });
  }
});

test.describe("phone profile hub with real sign-in (mocked API)", () => {
  test.use({ baseURL: "http://127.0.0.1:4174" });
  const COMPANY = "8f14e45f-ceea-467a-9575-3c4b1f0b5c1a";
  const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "Accept, Authorization, Content-Type, X-Locale", "Access-Control-Allow-Methods": "GET, PATCH, POST, OPTIONS" };
  const me = { message: "ok", data: { user: { id: 7, name: "Laila Hassan", email: "laila@example.com", phone: "+201001234567" }, company: { id: COMPANY, name: "Nile Gate Tours", legal_name: "Nile Gate Tours LLC", display_name: "Nile Gate Tours", status: "approved", account_currency: "USD", preferred_locale: "en", country_code: "EG", city: "Alexandria", address: "1 Corniche Road", business_type: "travel_agency", registration_no: "CR-1", tax_no: null, employee_count: 12 }, membership: { role_code: "company_admin", status: "active" } } };
  const finance = { account: { currency: "USD", wallet_cents: 150000, wallet_reserved_cents: 26550, wallet_available_cents: 123450, credit_limit_cents: 0, credit_used_cents: 0, credit_available_cents: 0, credit_frozen: false, total_available_cents: 123450 }, entries: [] };

  async function signedIn(page: Page, financeStatus = 200) {
    await page.addInitScript((companyId) => {
      if (!sessionStorage.getItem("royal-travel.b2b-session.v1")) sessionStorage.setItem("royal-travel.b2b-session.v1", JSON.stringify({ token: "12|mocked", expiresAt: Date.now() + 3_600_000, companyId }));
    }, COMPANY);
    await page.route("https://api.royal.test/**", async (route) => {
      const request = route.request();
      if (request.method() === "OPTIONS") return route.fulfill({ status: 204, headers: cors });
      const path = new URL(request.url()).pathname;
      if (path === "/api/v1/foundation-check") return route.fulfill({ headers: cors, json: { locale: "en", direction: "ltr" } });
      if (path === "/api/v1/b2b/me") return route.fulfill({ headers: cors, json: me });
      if (path === "/api/v1/b2b/finance") return route.fulfill({ status: financeStatus, headers: cors, json: financeStatus === 200 ? finance : { message: "Forbidden." } });
      if (path === "/api/v1/b2b/loyalty") return route.fulfill({ headers: cors, json: { company_id: COMPANY, balances: { pending: 0, available: 2500 }, transactions: [], redemption_enabled: false } });
      return route.fulfill({ status: 404, headers: cors, json: {} });
    });
  }

  test("real name, wallet balance, points, API-only links and Favourites", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await signedIn(page);
    await page.goto("/profile");
    const hub = page.locator("[data-mobile-profile]");
    await expect(hub.locator("[data-profile-identity]")).toContainText("Laila Hassan");
    await expect(hub.locator("[data-profile-identity]")).toContainText("Nile Gate Tours");
    await expect(hub.locator("[data-summary-card=wallet]")).toContainText("$1,234.50");
    await expect(hub.locator("[data-summary-card=points]")).toContainText("2,500");
    await expect(hub.getByRole("link", { name: "Incomplete Bookings" })).toHaveAttribute("href", "/bookings?view=incomplete");
    await expect(hub.getByRole("link", { name: "Reduce Price Requests" })).toHaveAttribute("href", "/price-requests");
    await expect(hub.getByRole("link", { name: "Customers" })).toHaveAttribute("href", "/customers");
    await expect(hub.getByRole("link", { name: "Favourites" })).toHaveAttribute("href", "/favourites");
  });

  test("an employee without wallet access sees why, not a made-up balance", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await signedIn(page, 403);
    await page.goto("/profile");
    await expect(page.locator("[data-summary-card=wallet]")).toContainText("Company administrators only");
    await expect(page.locator("[data-summary-card=wallet]")).not.toContainText("$");
  });
});

test.describe("favourites with real sign-in (mocked API, port 4176)", () => {
  const APP = "http://127.0.0.1:4176";
  const COMPANY = "8f14e45f-ceea-467a-9575-3c4b1f0b5c1a";
  const HID = 8675779;
  const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "Accept, Authorization, Content-Type, X-Locale", "Access-Control-Allow-Methods": "GET, POST, DELETE, OPTIONS" };
  const stay = new URLSearchParams({ destination: "dubai", nationality: "EG", checkIn: "2030-12-06", checkOut: "2030-12-09", rooms: JSON.stringify([{ adults: 2, childAges: [] }]) }).toString();
  const profile = (userId: number, companyId = COMPANY) => ({ message: "ok", data: { user: { id: userId, name: "Laila Hassan", email: "laila@example.com" }, company: { id: companyId, name: "Nile Gate Tours", legal_name: null, display_name: "Nile Gate Tours", status: "approved", account_currency: "USD", preferred_locale: "en", country_code: "EG", city: "Alexandria", address: "1 Corniche Road", business_type: "travel_agency", registration_no: "CR-1", tax_no: null, employee_count: 12 }, membership: { role_code: "company_admin", status: "active" } } });
  const card = { result_index: 0, hid: HID, name: "Test Hotel 1", address: "1 Test Street", stars: 4, image: null, rooms: [{ room_name: "Junior Suite", meal_name: "breakfast", has_breakfast: true, bedding_type: null, selling_price: null, booking_enabled: false }], pricing_status: "unverified", booking_enabled: false };
  const searchReply = { success: true, code: "HOTEL_SEARCH_PREVIEW", message: "preview", data: { hotels: [card], total: 1, page: 1, per_page: 20, currency: "USD", pricing_verified: false, booking_enabled: false } };
  const price = { verified: true, selling_price: "108.15", agency_purchase_price: "103.00", currency: "USD", price_on_request: false, taxes_at_property: [] };
  const roomsReply = { hotel_hid: HID, rooms_token: "rooms-token-A", expires_in_seconds: 900, total: 1, rooms: [{ rate_index: 0, room_name: "Test Room 1", bedding_type: "double", meal_name: "breakfast", has_breakfast: true, price, selectable: true, booking_enabled: false }] };

  /** The server's saved hotels for the signed-in user (GET/POST/DELETE /b2b/favorites/hotels), and the calls made. */
  type Server = { saved: Map<number, Record<string, unknown>>; calls: string[] };
  async function signedIn(page: Page, user = { id: 7, company: COMPANY }): Promise<Server> {
    const server: Server = { saved: new Map(), calls: [] };
    await page.addInitScript((companyId) => {
      if (!sessionStorage.getItem("royal-travel.b2b-session.v1")) sessionStorage.setItem("royal-travel.b2b-session.v1", JSON.stringify({ token: "12|mocked", expiresAt: Date.now() + 3_600_000, companyId }));
    }, user.company);
    await page.route("https://api.royal.test/**", async (route) => {
      const request = route.request();
      if (request.method() === "OPTIONS") return route.fulfill({ status: 204, headers: cors });
      const path = new URL(request.url()).pathname;
      if (path === "/api/v1/foundation-check") return route.fulfill({ headers: cors, json: { locale: "en", direction: "ltr" } });
      if (path === "/api/v1/b2b/me") return route.fulfill({ headers: cors, json: profile(user.id, user.company) });
      if (path === "/api/v1/b2b/hotels/search") return route.fulfill({ headers: cors, json: { ...searchReply, data: { ...searchReply.data, hotels: [{ ...card, is_favorite: server.saved.has(HID) }] } } });
      if (path === `/api/v1/b2b/hotels/${HID}/rooms`) return route.fulfill({ headers: cors, json: { ...roomsReply, hotel: { is_favorite: server.saved.has(HID), latitude: null, longitude: null } } });
      if (path.startsWith("/api/v1/b2b/favorites/hotels")) {
        server.calls.push(`${request.method()} ${path}${request.method() === "POST" ? ` ${request.postData()}` : ""}`);
        if (request.method() === "POST") {
          const { hid } = request.postDataJSON() as { hid: number };
          const existed = server.saved.has(hid);
          server.saved.set(hid, { id: 1, hid, supplier_code: "ratehawk", is_favorite: true, created_at: "2030-11-20T10:00:00Z", name: "Test Hotel 1", address: "1 Test Street", stars: 4, image: null, latitude: null, longitude: null });
          return route.fulfill({ status: existed ? 200 : 201, headers: cors, json: { success: true, data: server.saved.get(hid) } });
        }
        if (request.method() === "DELETE") { server.saved.delete(Number(path.split("/").pop())); return route.fulfill({ headers: cors, json: { success: true } }); }
        const items = [...server.saved.values()];
        return route.fulfill({ headers: cors, json: { success: true, data: { current_page: 1, data: items, per_page: 24, total: items.length, last_page: 1 } } });
      }
      return route.fulfill({ status: 404, headers: cors, json: {} });
    });
    return server;
  }

  test("hotel hearts save on the server, room hearts in this user's browser list; both survive a refresh and open a fresh rooms search", async ({ page }) => {
    const server = await signedIn(page);
    await page.goto(`${APP}/search?${stay}`);
    const heart = page.locator(`[data-live-hotel] [data-favourite="hotel:${HID}"]`);
    await expect(heart).toHaveAttribute("aria-pressed", "false");
    await heart.click();
    await expect(heart).toHaveAttribute("aria-pressed", "true");
    await expect(page).toHaveURL(/\/search\?/);
    await expect(toast(page)).toHaveText("Hotel saved to favourites");
    expect(server.calls).toEqual([`POST /api/v1/b2b/favorites/hotels {"hid":${HID},"language":"en"}`]);

    await page.locator("[data-live-hotel]").getByRole("link", { name: "View rooms" }).click();
    const roomHeart = page.locator('[data-favourite="room:8675779:test room 1"]');
    // The rooms reply says the hotel is saved: its heart is filled without another request.
    await expect(page.locator(`[data-hotel-intro] [data-favourite="hotel:${HID}"]`)).toHaveAttribute("aria-pressed", "true");
    await roomHeart.click();
    await expect(roomHeart).toHaveAttribute("aria-pressed", "true");

    // Rooms only, stable IDs and display details: no hotels, tokens, prices or rate indexes are stored.
    const stored = await page.evaluate((key) => localStorage.getItem(key), `royal-vacation.favourites.v3:${COMPANY}:7`);
    expect(stored).toContain('"kind":"room"');
    expect(stored).not.toContain('"kind":"hotel"');
    expect(stored).not.toMatch(/token|108\.15|103\.00|rate_index|price/i);
    expect(server.calls.filter((call) => call.startsWith("GET"))).toHaveLength(0);

    await page.goto(`${APP}/favourites`);
    await page.reload();
    const list = page.locator("[data-favourites-page]");
    await expect(list).toBeVisible();
    await expect(list).not.toContainText(/demo|mock|coming soon|sample/i);
    const hotelCard = list.locator(`[data-favourite-card="hotel:${HID}"]`);
    await expect(hotelCard).toContainText("Test Hotel 1");
    await expect(hotelCard).toContainText("1 Test Street");
    await expect(hotelCard.getByRole("link", { name: "Check availability" })).toHaveAttribute("href", new RegExp(`^/hotels/rooms/${HID}\\?`));
    await page.getByRole("tab", { name: /Rooms/ }).click();
    const roomCard = list.locator('[data-favourite-card="room:8675779:test room 1"]');
    await expect(roomCard).toContainText("Test Room 1");
    await expect(roomCard).toContainText("Test Hotel 1");
    await roomCard.getByRole("button", { name: "Remove Test Room 1 from favourites" }).click();
    await expect(roomCard).toHaveCount(0);
    await expect(list.locator("[data-favourites-state=empty]")).toBeVisible();
  });

  test("each user and company has a separate list; header, menu and phone profile link to it", async ({ page }) => {
    await page.addInitScript(([key, hid]) => {
      if (!localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify([{ kind: "hotel", hotelId: String(hid), savedAt: "2030-01-01T00:00:00.000Z", live: { name: "Other User Hotel", address: null, stars: null, image: null, hotelName: null, bedding: null } }]));
    }, [`royal-vacation.favourites.v3:${COMPANY}:99`, HID] as const);
    await signedIn(page, { id: 7, company: COMPANY });
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto(`${APP}/favourites`);
    await expect(page.locator("[data-favourites-state=empty]")).toBeVisible();
    await expect(page.getByText("Other User Hotel")).toHaveCount(0);
    await expect(page.locator('header a[href="/favourites"]').first()).toBeVisible();
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(`${APP}/profile`);
    await expect(page.locator("[data-mobile-profile]").getByRole("link", { name: "Favourites" })).toHaveAttribute("href", "/favourites");
    expect(await overflow(page)).toBeLessThanOrEqual(0);
  });

  test("room heart: a 20px icon right beside the room name, 44px target, no overlap, long names wrap (EN/AR)", async ({ page }) => {
    const long = "Executive Panoramic Suite With Separate Living Room And Sea View Balcony";
    await signedIn(page);
    await page.route(`https://api.royal.test/api/v1/b2b/hotels/${HID}/rooms`, (route) => route.request().method() === "OPTIONS" ? route.fulfill({ status: 204, headers: cors })
      : route.fulfill({ headers: cors, json: { ...roomsReply, total: 2, rooms: [roomsReply.rooms[0], { ...roomsReply.rooms[0], rate_index: 1, room_name: long }] } }));
    for (const locale of ["en", "ar"] as const) {
      await page.evaluate((value) => localStorage.setItem("royal-vacation.locale", value), locale).catch(() => undefined);
      await page.goto(`${APP}/hotels/rooms/${HID}?${stay}`);
      await page.evaluate((value) => localStorage.setItem("royal-vacation.locale", value), locale);
      await page.reload();
      for (const width of [320, 375, 390, 430, 768, 820, 1024, 1280, 1440, 1920]) {
        await page.setViewportSize({ width, height: 900 });
        for (const index of [0, 1]) {
          const rate = page.locator(`[data-rate-index="${index}"]`);
          const heart = rate.locator("[data-favourite]");
          const box = (await heart.boundingBox())!;
          const icon = (await heart.locator("svg").boundingBox())!;
          const title = (await rate.locator("h3").boundingBox())!;
          expect(box.width, `target ${width}`).toBeGreaterThanOrEqual(44);
          expect(box.height).toBeGreaterThanOrEqual(44);
          expect(icon.width).toBeGreaterThanOrEqual(18);
          expect(icon.width).toBeLessThanOrEqual(20);
          // Beside the name (the gap between the name and the icon is small), on the name's own line block.
          const gap = locale === "ar" ? title.x - (icon.x + icon.width) : icon.x - (title.x + title.width);
          expect(gap, `gap ${locale} ${width}`).toBeLessThanOrEqual(12);
          expect(gap).toBeGreaterThanOrEqual(0);
          for (const other of await rate.locator("button:not([data-favourite]), a, [class*=price]").all()) {
            if (!(await other.isVisible())) continue;
            const b = (await other.boundingBox())!;
            const overlap = icon.x < b.x + b.width && b.x < icon.x + icon.width && icon.y < b.y + b.height && b.y < icon.y + icon.height;
            expect(overlap, `heart overlaps a control at ${width}`).toBe(false);
          }
        }
        expect(await overflow(page), `overflow ${locale} ${width}`).toBeLessThanOrEqual(0);
      }
    }
    const heart = page.locator('[data-rate-index="1"] [data-favourite]');
    await expect(heart).toHaveAttribute("aria-pressed", "false");
    await heart.focus();
    await page.keyboard.press("Enter");
    await expect(heart).toHaveAttribute("aria-pressed", "true");
    expect(await heart.evaluate((node) => getComputedStyle(node).borderTopWidth)).toBe("0px");
    await page.reload();
    await expect(page.locator('[data-rate-index="1"] [data-favourite]')).toHaveAttribute("aria-pressed", "true");
  });
});
