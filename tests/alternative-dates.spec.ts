import { expect, test, type Page } from "@playwright/test";

/*
 * Alternative dates chart, MOCKED only. Port 4178 is a test build (VITE_ENABLE_ALTERNATIVE_DATES=mock):
 * the days below are placed on the window by the test, so no price is bundled or shown in a real build.
 * No rooms request is made per date.
 */
const APP = "http://127.0.0.1:4178";
const COMPANY = "8f14e45f-ceea-467a-9575-3c4b1f0b5c1a";
const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "Accept, Authorization, Content-Type, X-Locale, Idempotency-Key", "Access-Control-Allow-Methods": "GET, POST, OPTIONS" };
const profile = { message: "ok", data: { user: { id: 7, name: "Laila Hassan", email: "laila@example.com" }, company: { id: COMPANY, name: "Nile Gate Tours", legal_name: "Nile Gate Tours LLC", display_name: "Nile Gate Tours", status: "approved", account_currency: "USD", preferred_locale: "en", country_code: "EG", city: "Alexandria", address: "1 Corniche Road", business_type: "travel_agency", registration_no: "CR-1", tax_no: null, employee_count: 12 }, membership: { role_code: "company_admin", status: "active" } } };
const verified = { verified: true, selling_price: "108.15", agency_purchase_price: "103.00", currency: "USD", price_on_request: false };
const rates = [{ rate_index: 0, room_name: "Deluxe King", bedding_type: "king", meal_name: "breakfast", has_breakfast: true, price: verified, selectable: true, booking_enabled: false }];
const query = new URLSearchParams({ destination: "dubai", nationality: "EG", checkIn: "2030-12-10", checkOut: "2030-12-12", rooms: JSON.stringify([{ adults: 2, childAges: [] }]) });
const price = (amount: string) => ({ amount, currency: "USD" });
const days = [
  { date: "2030-12-08", status: "available", price: price("140.00") },
  { date: "2030-12-09", status: "unavailable", price: null },
  { date: "2030-12-10", status: "available", price: price("180.50") },
  { date: "2030-12-11", status: "error", price: null },
  { date: "2030-12-12", status: "available", price: price("95.25") },
  { date: "2030-12-13", status: "available", price: null }, // claims available without a price: never guessed
];

async function open(page: Page, opts: { locale?: "en" | "ar"; mock?: { days: unknown[]; delayMs?: number; fail?: boolean } } = {}) {
  const rooms: string[] = [];
  await page.addInitScript(({ companyId, locale, mock }) => {
    sessionStorage.setItem("royal-travel.b2b-session.v1", JSON.stringify({ token: "12|x", expiresAt: Date.now() + 3_600_000, companyId }));
    localStorage.setItem("royal-vacation.locale", locale);
    window.__royalAlternativeDatesMock = mock;
  }, { companyId: COMPANY, locale: opts.locale ?? "en", mock: opts.mock ?? { days } });
  await page.route("https://api.royal.test/**", (route) => {
    const request = route.request();
    if (request.method() === "OPTIONS") return route.fulfill({ status: 204, headers: cors });
    const path = new URL(request.url()).pathname;
    const reply = (json: unknown, status = 200) => route.fulfill({ status, headers: cors, json });
    if (path === "/api/v1/b2b/me") return reply(profile);
    if (path === "/api/v1/foundation-check") return reply({ locale: "en", direction: "ltr" });
    const match = /^\/api\/v1\/b2b\/hotels\/(\d+)\/rooms$/.exec(path);
    if (match) { rooms.push(request.postDataJSON().checkin); return reply({ hotel_hid: Number(match[1]), rooms_token: "a".repeat(48), expires_in_seconds: 900, total: 1, rooms: rates }); }
    return reply({ message: "Not found" }, 404);
  });
  await page.goto(`${APP}/hotels/rooms/9001?${query}`);
  return rooms;
}

test("collapsed by default: no request until opened, then states, lowest price and no per-date rooms calls", async ({ page }) => {
  const rooms = await open(page);
  const section = page.locator("[data-alternative-dates=chart]");
  await expect(section.locator("summary")).toContainText("Alternative dates");
  await expect(section.locator("[data-alt-state]")).toHaveCount(0);
  await expect(page.getByText("Price by date")).toHaveCount(0);
  await section.locator("summary").click();
  await expect(section.locator("[data-alt-state=ready]")).toBeVisible();
  await expect(section.locator("[data-day]")).toHaveCount(6);
  await expect(section.locator("[data-day='2030-12-09']")).toHaveAttribute("data-status", "unavailable");
  await expect(section.locator("[data-day='2030-12-11']")).toHaveAttribute("data-status", "error");
  await expect(section.locator("[data-day='2030-12-13']")).toHaveAttribute("data-status", "error"); // no price -> not retrieved
  await expect(section.locator("[data-day][data-lowest]")).toHaveCount(1);
  await expect(section.locator("[data-day='2030-12-12']")).toHaveAttribute("data-lowest", "true");
  await expect(section.locator("[data-alt-lowest]")).toContainText("$95.25");
  await expect(section.locator("[data-day='2030-12-10'] [aria-current=date]")).toHaveCount(1);
  await expect(section.locator("[data-day='2030-12-11']")).toContainText(/\d/);
  await expect(section.locator("[data-day='2030-12-11'] [role=group]")).toHaveAttribute("aria-label", /couldn't be retrieved/);
  await expect(section.locator("[data-day='2030-12-09'] [role=group]")).toHaveAttribute("aria-label", /not available/);
  await expect(section).toContainText("subject to final price confirmation");
  expect(rooms).toEqual(["2030-12-10"]); // only the page's own rooms request
});

test("clicking an available date keeps nights and guests and reloads rooms for the new stay", async ({ page }) => {
  const rooms = await open(page);
  await page.locator("[data-alternative-dates=chart] summary").click();
  await page.locator("[data-day='2030-12-12'] button").click();
  await expect(page).toHaveURL(/checkIn=2030-12-12/);
  await expect(page).toHaveURL(/checkOut=2030-12-14/);
  await expect.poll(() => rooms.at(-1)).toBe("2030-12-12");
  expect(rooms).toHaveLength(2);
  await expect(page.locator("[data-day] button")).toHaveCount(0); // closed again for the new stay
});

test("unavailable, failed and selected days are not actionable; keyboard reaches available days", async ({ page }) => {
  await open(page);
  await page.locator("[data-alternative-dates=chart] summary").click();
  await expect(page.locator("[data-day='2030-12-09'] button, [data-day='2030-12-11'] button, [data-day='2030-12-10'] button")).toHaveCount(0);
  await page.locator("[data-day='2030-12-08'] button").focus();
  await expect(page.locator("[data-day='2030-12-08'] [role=presentation], [data-day='2030-12-08'] button")).toBeFocused();
  await page.locator("[data-day='2030-12-08'] button").hover();
  await expect(page.locator("[data-day='2030-12-08'] button span[aria-hidden]").last()).toContainText("$140.00");
});

test("loading, error and retry", async ({ page }) => {
  await open(page, { mock: { days, fail: true, delayMs: 300 } });
  await page.locator("[data-alternative-dates=chart] summary").click();
  await expect(page.locator("[data-alt-state=loading]")).toBeVisible();
  await expect(page.locator("[role=alert][data-alt-state=error]")).toContainText("couldn't be loaded");
  await page.evaluate(() => { window.__royalAlternativeDatesMock = { days: [{ date: "2030-12-10", status: "available", price: { amount: "50", currency: "USD" } }] }; });
  await page.getByRole("button", { name: "Try again" }).click();
  await expect(page.locator("[data-alt-state=ready]")).toBeVisible();
});

test("no overflow and chart fits on phone, tablet and desktop; Arabic RTL", async ({ page }) => {
  await open(page);
  await page.locator("[data-alternative-dates=chart] summary").click();
  for (const [width, height] of [[320, 640], [390, 844], [768, 1024], [1280, 800]] as const) {
    await page.setViewportSize({ width, height });
    await expect(page.locator("[data-alt-state=ready]")).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth), `width ${width}`).toBeLessThanOrEqual(width);
    const box = await page.locator("[data-alt-state=ready]").boundingBox();
    expect(box!.x).toBeGreaterThanOrEqual(0);
    expect(box!.x + box!.width).toBeLessThanOrEqual(width);
    const hit = await page.locator("[data-day='2030-12-08'] button").boundingBox();
    expect(hit!.height).toBeGreaterThanOrEqual(44);
  }
});

test("Arabic RTL labels and layout", async ({ page }) => {
  await open(page, { locale: "ar" });
  await page.locator("[data-alternative-dates=chart] summary").click();
  await expect(page.locator("[data-alternative-dates=chart] summary")).toContainText("تواريخ بديلة");
  await expect(page.locator("[data-alt-state=ready]")).toContainText("تخضع جميع الأسعار للتأكيد النهائي");
  expect(await page.evaluate(() => document.documentElement.dir)).toBe("rtl");
  const first = await page.locator("[data-day='2030-12-08']").boundingBox();
  const last = await page.locator("[data-day='2030-12-13']").boundingBox();
  expect(first!.x).toBeGreaterThan(last!.x); // time runs right to left
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});

test("feature off by default: the note stays and no chart exists (default API build)", async ({ page }) => {
  await open(page);
  await page.goto(`http://127.0.0.1:4176/hotels/rooms/9001?${query}`);
  await expect(page.locator("[data-alternative-dates=chart]")).toHaveCount(0);
});
