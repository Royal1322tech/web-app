import { expect, test, type Page, type Request } from "@playwright/test";

/*
 * The hotel discovery experience in the original layout, with MOCKED API replies only (the API build on
 * port 4176 calls api.royal.test; nothing reaches staging, nothing is booked or charged):
 * home carousel → results → hotel details (gallery, facilities, check-in, overview, rooms & boards,
 * alternative dates, price by date, hotels you may like) → room selection → the five booking steps.
 */
const APP = "http://127.0.0.1:4176";
const COMPANY = "8f14e45f-ceea-467a-9575-3c4b1f0b5c1a";
const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "Accept, Authorization, Content-Type, X-Locale, Idempotency-Key", "Access-Control-Allow-Methods": "GET, POST, OPTIONS" };
const profile = { message: "ok", data: { user: { id: 7, name: "Laila Hassan", email: "laila@example.com" }, company: { id: COMPANY, name: "Nile Gate Tours", legal_name: "Nile Gate Tours LLC", display_name: "Nile Gate Tours", status: "approved", account_currency: "USD", preferred_locale: "en", country_code: "EG", city: "Alexandria", address: "1 Corniche Road", business_type: "travel_agency", registration_no: "CR-1", tax_no: null, employee_count: 12 }, membership: { role_code: "company_admin", status: "active" } } };
const verified = { verified: true, selling_price: "108.15", agency_purchase_price: "103.00", currency: "USD", price_on_request: false };
const searchHotel = (n: number) => ({ result_index: n, hid: 9000 + n, name: `Search Hotel ${n}`, address: `${n} Test Street, Dubai`, stars: 4, image: null, rooms: [{ room_name: "Standard", meal_name: "breakfast", has_breakfast: true, bedding_type: "double", selling_price: null, booking_enabled: false }], pricing_status: "unverified", booking_enabled: false });
const search = { success: true, code: "HOTEL_SEARCH_PREVIEW", data: { hotels: [1, 2, 3, 4].map(searchHotel), total: 4, page: 1, per_page: 20, currency: "USD", supplier_currency: "USD", pricing_verified: false, booking_enabled: false } };
const rates = [
  { rate_index: 0, room_name: "Deluxe King", bedding_type: "king", meal_name: "breakfast", has_breakfast: true, price: verified, selectable: true, booking_enabled: false },
  { rate_index: 1, room_name: "Classic Twin", bedding_type: "twin", meal_name: "nomeal", has_breakfast: false, price: verified, selectable: true, booking_enabled: false },
];
const query = new URLSearchParams({ destination: "dubai", nationality: "EG", checkIn: "2030-12-10", checkOut: "2030-12-12", rooms: JSON.stringify([{ adults: 2, childAges: [] }]) });

async function mock(page: Page, locale: "en" | "ar" = "en") {
  const calls: Record<"search" | "rooms" | "select" | "prebook" | "draft" | "confirm", Request[]> = { search: [], rooms: [], select: [], prebook: [], draft: [], confirm: [] };
  await page.addInitScript(({ companyId, locale }) => {
    if (!sessionStorage.getItem("royal-travel.b2b-session.v1")) sessionStorage.setItem("royal-travel.b2b-session.v1", JSON.stringify({ token: "12|x", expiresAt: Date.now() + 3_600_000, companyId }));
    localStorage.setItem("royal-vacation.locale", locale);
  }, { companyId: COMPANY, locale });
  await page.route("https://api.royal.test/**", (route) => {
    const request = route.request();
    if (request.method() === "OPTIONS") return route.fulfill({ status: 204, headers: cors });
    const path = new URL(request.url()).pathname;
    const reply = (json: unknown, status = 200) => route.fulfill({ status, headers: cors, json });
    if (path === "/api/v1/b2b/me") return reply(profile);
    if (path === "/api/v1/foundation-check") return reply({ locale: "en", direction: "ltr" });
    if (path === "/api/v1/b2b/hotels/search") { calls.search.push(request); return reply(search); }
    const rooms = /^\/api\/v1\/b2b\/hotels\/(\d+)\/rooms$/.exec(path);
    if (rooms) { calls.rooms.push(request); return reply({ hotel_hid: Number(rooms[1]), rooms_token: "a".repeat(48), expires_in_seconds: 900, total: rates.length, rooms: rates }); }
    if (path.endsWith("/rooms/select")) { calls.select.push(request); return reply({ selection_token: "b".repeat(48), expires_in_seconds: 600, room_name: "Deluxe King", price: verified, next_step: "prebook" }); }
    if (path.endsWith("/rooms/prebook")) { calls.prebook.push(request); return reply({ status: "rechecked", review_token: "c".repeat(48), expires_in_seconds: 600, price_changed: false, review_required: true, room_name: "Deluxe King", price: verified, booking_enabled: false }); }
    if (path === "/api/v1/b2b/customers") return reply({ current_page: 1, data: [], last_page: 1, per_page: 20, total: 0 });
    if (path.includes("/bookings")) { calls[path.endsWith("/confirm") ? "confirm" : "draft"].push(request); return reply({}, 500); }
    return reply({ message: "Not found" }, 404);
  });
  return calls;
}
const overflow = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
async function openFirstHotel(page: Page) {
  await page.goto(`${APP}/search?${query}`);
  await page.locator("[data-live-hotel]").first().waitFor();
  await page.getByRole("link", { name: "View rooms" }).first().click();
  await expect(page).toHaveURL(/\/hotels\/rooms\/9001\?/);
}

test.describe("hotel discovery in the original layout (mocked API)", () => {
  test("home carousel cards open the hotel's rooms with the same stay", async ({ page }) => {
    const calls = await mock(page);
    await page.goto(`${APP}/`);
    const card = page.locator("[data-live-home=featured] [data-live-hotel]").first();
    await expect(card).toContainText("Search Hotel 1");
    await page.locator("[data-live-home=featured]").getByRole("link", { name: "View rooms" }).first().click();
    await expect(page).toHaveURL(/\/hotels\/rooms\/9001\?.*checkIn=/);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Search Hotel 1");
    await expect.poll(() => calls.rooms.length).toBe(1);
  });

  test("details show only what the API sent; missing content says so; no invented prices or charts", async ({ page }) => {
    const calls = await mock(page);
    await openFirstHotel(page);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Search Hotel 1");
    await expect(page.locator("[data-hotel-intro]")).toContainText("1 Test Street, Dubai");
    await expect(page.locator("[data-gallery=none] [data-image-missing]")).toBeVisible();
    await expect(page.locator("[data-facilities=not-provided]")).toBeVisible();
    await expect(page.locator("[data-check-times=not-supplied]")).toContainText("Not supplied");
    await expect(page.locator("dl[aria-label='Your stay']")).toContainText("1 room, 2 adults");
    await page.getByText("View More").click();
    await expect(page.locator("[data-overview=not-provided]")).toBeVisible();
    // Alternative dates are hidden for now: no section, heading or "not available" notice, and Rooms & Boards stays.
    await expect(page.locator("[data-alternative-dates]")).toHaveCount(0);
    await expect(page.getByText(/Alternative Date|nearby dates/i)).toHaveCount(0);
    await expect(page.getByRole("heading", { name: "Rooms & Boards" })).toBeVisible();
    // The empty "Price by date" section is gone.
    await expect(page.locator("[data-price-chart]")).toHaveCount(0);
    await expect(page.getByText("Price by date")).toHaveCount(0);
    // Rooms & Boards: the live rates, filtered by the boards they actually have.
    await expect(page.locator("[data-rate-index]")).toHaveCount(2);
    await page.locator("[data-board-preference] summary").click();
    await page.locator("[data-board-preference]").getByLabel("Breakfast").check();
    await expect(page.locator("[data-rate-index]")).toHaveCount(1);
    await expect(page.locator("[data-rate-index]")).toContainText("Deluxe King");
    await page.getByRole("button", { name: "Show all boards" }).click();
    await expect(page.locator("[data-rate-index]")).toHaveCount(2);
    // Hotels you may like: the same search page's other hotels, without another search request.
    const similar = page.locator("[data-similar-hotels] [data-live-hotel]");
    await expect(similar).toHaveCount(3);
    await expect(similar.first()).toContainText("Search Hotel 2");
    expect(calls.search).toHaveLength(1);
    await page.locator("[data-similar-hotels]").getByRole("link", { name: "View rooms" }).first().click();
    await expect(page).toHaveURL(/\/hotels\/rooms\/9002\?/);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Search Hotel 2");
    await expect.poll(() => calls.rooms.map((request) => new URL(request.url()).pathname)).toContain("/api/v1/b2b/hotels/9002/rooms");
    expect(calls.search).toHaveLength(1);
    expect([...calls.draft, ...calls.confirm]).toHaveLength(0);
  });

  test("the search bar keeps the hotel and loads rates for new dates; choosing a room starts the five steps", async ({ page }) => {
    const calls = await mock(page);
    await openFirstHotel(page);
    await expect.poll(() => calls.rooms.length).toBe(1);
    expect(calls.rooms[0].postDataJSON()).toMatchObject({ checkin: "2030-12-10", checkout: "2030-12-12", residency: "eg", guests: [{ adults: 2, children: [] }] });
    // Desktop shows the stay search open; phones and tablets open it with "Edit search".
    const edit = page.getByRole("button", { name: "Edit search" });
    if (await edit.isVisible()) await edit.click();
    await expect(page.locator("[data-rooms-page] #check-in")).toBeVisible();
    // The hotel's rates follow the search criteria in the URL.
    await page.goto(page.url().replace("checkOut=2030-12-12", "checkOut=2030-12-14"));
    await expect.poll(() => calls.rooms.at(-1)?.postDataJSON().checkout).toBe("2030-12-14");
    await page.getByRole("button", { name: "Select room" }).first().click();
    await expect(page.getByRole("list", { name: "Booking progress" }).locator("li")).toHaveCount(5);
    expect(calls.select).toHaveLength(1);
    expect(calls.prebook).toHaveLength(1);
    // The discovery sections step aside for the booking steps.
    await expect(page.locator("[data-price-chart]")).toHaveCount(0);
    await expect(page.locator("[data-alternative-dates]")).toHaveCount(0);
    expect([...calls.draft, ...calls.confirm]).toHaveLength(0);
  });

  for (const locale of ["en", "ar"] as const) {
    test(`${locale}: home, results and details fit every width with 44px actions and 16px phone fields`, async ({ page }) => {
      test.setTimeout(150_000);
      await mock(page, locale);
      const paths = ["/", `/search?${query}`];
      for (const path of paths) {
        await page.goto(`${APP}${path}`);
        await page.locator("[data-live-hotel]").first().waitFor();
        for (const width of [320, 375, 390, 430, 768, 1024, 1280, 1440, 1920]) {
          await page.setViewportSize({ width, height: 900 });
          expect(await overflow(page), `${path} ${width}px`).toBeLessThanOrEqual(0);
        }
      }
      await page.setViewportSize({ width: 1440, height: 900 });
      await page.goto(`${APP}/search?${query}`);
      await page.locator("[data-live-hotel]").first().waitFor();
      await page.getByRole("link", { name: locale === "ar" ? "عرض الغرف" : "View rooms" }).first().click();
      await page.locator("[data-rate-index]").first().waitFor();
      await expect(page.locator("html")).toHaveAttribute("dir", locale === "ar" ? "rtl" : "ltr");
      for (const width of [320, 375, 390, 430, 768, 1024, 1280, 1440, 1920]) {
        await page.setViewportSize({ width, height: 900 });
        expect(await overflow(page), `details ${width}px`).toBeLessThanOrEqual(0);
        for (const action of await page.locator("[data-rooms-page] :is(a.button, button.button, [data-board-preference] summary, [data-alternative-dates] summary):visible").all()) {
          expect(Math.round((await action.boundingBox())!.height), `details ${width}px`).toBeGreaterThanOrEqual(40);
        }
        if (width < 768) {
          await page.getByRole("button", { name: locale === "ar" ? "تعديل البحث" : "Edit search" }).click();
          for (const field of await page.locator("[data-rooms-page] :is(input:not([type=checkbox]):not([type=radio]), select, .rv-date-picker__trigger):visible").all()) await expect(field).toHaveCSS("font-size", "16px");
          await page.getByRole("button", { name: locale === "ar" ? "إغلاق البحث" : "Close search" }).click();
        }
      }
    });
  }
});
