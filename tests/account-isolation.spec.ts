import { expect, test, type Page, type Route } from "@playwright/test";

/*
 * Account isolation for notifications and saved hotels: sign in as company A / user 7, sign out, sign
 * in as company B / user 8 in the same tab. API build (port 4176) against MOCKED replies keyed by the
 * Bearer token; replies and mutations from account A are held and released after the switch.
 */
const APP = "http://127.0.0.1:4176";
const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "Accept, Authorization, Content-Type, X-Locale", "Access-Control-Allow-Methods": "GET, POST, PATCH, DELETE, OPTIONS" };
const PASSWORD = "Correct-Horse-9!";
const ACCOUNTS = {
  a: { token: "11|token-company-a", email: "agent.a@example.test", company: "8f14e45f-ceea-467a-9575-3c4b1f0b5c1a", user: 7, name: "Agent Alpha", companyName: "Alpha Tours" },
  b: { token: "22|token-company-b", email: "agent.b@example.test", company: "1c2d3e4f-5a6b-4c7d-8e9f-0a1b2c3d4e5f", user: 8, name: "Agent Beta", companyName: "Beta Travel" },
} as const;
type Account = keyof typeof ACCOUNTS;
const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const notice = (n: number, who: string) => ({ id: uuid(n), type: "booking.confirmed", title: { en: `${who} notice ${n}`, ar: `${who} إشعار ${n}` }, body: { en: `${who} body`, ar: `${who} نص` }, data: {}, action_url: null, is_read: false, read_at: null, created_at: "2030-11-20T10:00:00+00:00" });
const profile = (account: Account) => { const a = ACCOUNTS[account]; return { message: "ok", data: { user: { id: a.user, name: a.name, email: a.email }, company: { id: a.company, name: a.companyName, legal_name: null, display_name: a.companyName, status: "approved", account_currency: "USD", preferred_locale: "en", country_code: "EG", city: "Cairo", address: "1 Test Road", business_type: "travel_agency", registration_no: "CR-1", tax_no: null, employee_count: 3 }, membership: { role_code: "company_admin", status: "active" } } }; };
const stay = new URLSearchParams({ destination: "dubai", nationality: "EG", checkIn: "2030-12-06", checkOut: "2030-12-09", rooms: JSON.stringify([{ adults: 2, childAges: [] }]) }).toString();
const searchHotel = (hid: number, is_favorite: boolean) => ({ result_index: hid, hid, name: `Hotel ${hid}`, address: `${hid} Street`, stars: 4, image: null, is_favorite, rooms: [{ room_name: "Junior Suite", meal_name: "breakfast", has_breakfast: true, bedding_type: null, selling_price: null, booking_enabled: false }], pricing_status: "unverified", booking_enabled: false });
const savedHotel = (hid: number) => ({ id: hid, hid, supplier_code: "ratehawk", is_favorite: true, created_at: "2030-11-20T10:00:00Z", name: `Hotel ${hid}`, address: `${hid} Street`, stars: 4, image: null, latitude: null, longitude: null });

/** Per-account server state; `hold` delays account A's matching requests until released. */
async function mock(page: Page) {
  const server = {
    notifications: { a: [notice(1, "Alpha"), notice(2, "Alpha"), notice(3, "Alpha")], b: [notice(9, "Beta")] } as Record<Account, ReturnType<typeof notice>[]>,
    flags: { a: { 101: true, 102: false }, b: { 101: false, 102: false } } as Record<Account, Record<number, boolean>>,
    saved: { a: [savedHotel(101)], b: [savedHotel(301)] } as Record<Account, ReturnType<typeof savedHotel>[]>,
    calls: [] as { account: Account | null; key: string }[],
    hold: null as null | ((key: string) => boolean),
    held: [] as Promise<void>[],
    release: () => {},
  };
  let open: () => void = () => {};
  const gate = new Promise<void>((resolve) => { open = resolve; });
  server.release = open;
  await page.route("https://api.royal.test/**", async (route: Route) => {
    const request = route.request();
    if (request.method() === "OPTIONS") return route.fulfill({ status: 204, headers: cors });
    const url = new URL(request.url());
    const key = `${request.method()} ${url.pathname.replace("/api/v1", "")}`;
    const auth = request.headers().authorization ?? "";
    const account = (Object.keys(ACCOUNTS) as Account[]).find((name) => auth === `Bearer ${ACCOUNTS[name].token}`) ?? null;
    server.calls.push({ account, key });
    if (key === "GET /foundation-check") return route.fulfill({ headers: cors, json: { locale: "en", direction: "ltr" } });
    if (key === "POST /b2b/auth/login") {
      const who = (request.postDataJSON() as { email: string }).email === ACCOUNTS.b.email ? "b" : "a";
      const a = ACCOUNTS[who];
      return route.fulfill({ headers: cors, json: { message: "Login successful.", token_type: "Bearer", access_token: a.token, expires_in: 3600, company_id: a.company, user: { id: a.user, name: a.name, email: a.email } } });
    }
    if (key === "POST /b2b/auth/logout") return route.fulfill({ headers: cors, json: { message: "Logged out successfully." } });
    if (!account) return route.fulfill({ status: 401, headers: cors, json: { message: "Unauthenticated." } });
    if (account === "a" && server.hold?.(key)) { const waiting = gate; server.held.push(waiting); await waiting; }
    if (key === "GET /b2b/me") return route.fulfill({ headers: cors, json: profile(account) });
    const items = server.notifications[account];
    if (key === "GET /b2b/notifications/unread-count") return route.fulfill({ headers: cors, json: { unread_count: items.filter((item) => !item.is_read).length } });
    if (key === "GET /b2b/notifications") return route.fulfill({ headers: cors, json: { current_page: 1, data: items, last_page: 1, per_page: 20, total: items.length } });
    const read = key.match(/^PATCH \/b2b\/notifications\/([0-9a-f-]+)\/read$/);
    if (read) { const item = items.find((entry) => entry.id === read[1])!; item.is_read = true; return route.fulfill({ headers: cors, json: { message: "ok", data: item } }); }
    if (key === "POST /b2b/hotels/search") return route.fulfill({ headers: cors, json: { success: true, code: "HOTEL_SEARCH_PREVIEW", message: "preview", data: { hotels: Object.entries(server.flags[account]).map(([hid, flag]) => searchHotel(Number(hid), flag)), total: 2, page: 1, per_page: 20, currency: "USD", pricing_verified: false, booking_enabled: false } } });
    if (key === "GET /b2b/favorites/hotels") return route.fulfill({ headers: cors, json: { success: true, data: { current_page: 1, data: server.saved[account], per_page: 24, total: server.saved[account].length, last_page: 1 } } });
    if (key === "POST /b2b/favorites/hotels") { server.flags[account][(request.postDataJSON() as { hid: number }).hid] = true; return route.fulfill({ status: 201, headers: cors, json: { success: true } }); }
    return route.fulfill({ status: 404, headers: cors, json: {} });
  });
  return server;
}

/** In the same document after a sign-out (no reload), so the previous account's late replies still arrive. */
async function signIn(page: Page, account: Account, inApp = false) {
  const a = ACCOUNTS[account];
  if (!inApp) await page.goto(`${APP}/login`);
  else if (!page.url().endsWith("/login")) await page.locator('a[href="/login"]').first().click();
  await expect(page).toHaveURL(`${APP}/login`);
  await page.getByLabel(/^Email$/).fill(a.email);
  await page.getByLabel("Password", { exact: true }).fill(PASSWORD);
  await page.getByLabel("Company ID").fill(a.company);
  await page.getByRole("button", { name: "Sign In", exact: true }).click();
  // Back to the page the user came from (home on a first sign-in).
  await expect(page).not.toHaveURL(/\/login/);
}
async function signOut(page: Page) {
  await page.getByRole("button", { name: "Account menu" }).click();
  await page.getByRole("region", { name: "Account menu" }).getByRole("button", { name: "Sign Out" }).click();
  await expect(page.getByRole("button", { name: "Account menu" })).toHaveCount(0);
}
const badge = (page: Page) => page.locator("header [data-notifications-link] [data-unread-badge]");
const notificationCalls = (server: Awaited<ReturnType<typeof mock>>) => server.calls.filter((call) => call.key.includes("/notifications"));

test.describe("account isolation (mocked API)", () => {
  test.beforeEach(async ({ page }) => { await page.setViewportSize({ width: 1280, height: 900 }); });

  test("notifications: the badge, list and late replies of the previous account never reach the next one; polling stops when signed out", async ({ page }) => {
    await page.clock.install();
    const server = await mock(page);
    const cancelled: string[] = [];
    page.on("requestfailed", (request) => { if (request.headers().authorization === `Bearer ${ACCOUNTS.a.token}`) cancelled.push(request.url()); });
    await signIn(page, "a");
    await expect(badge(page)).toHaveText("3");
    await page.goto(`${APP}/notifications`);
    await expect(page.locator("[data-notifications-list] > li")).toHaveCount(3);

    // Account A: a "mark read" and an unread-count check are still on their way when A signs out.
    server.hold = (key) => key.endsWith("/read") || key.endsWith("/unread-count");
    await page.locator(`[data-notification="${uuid(1)}"] [data-mark-read]`).click();
    await page.evaluate(() => window.dispatchEvent(new Event("focus")));
    await expect.poll(() => server.held.length).toBe(2);
    await signOut(page);
    await expect(badge(page)).toHaveCount(0);
    const before = notificationCalls(server).length;

    await signIn(page, "b", true);
    await expect(badge(page)).toHaveText("1");
    // Let A's held replies reach the page; B's state must not move.
    // A's mark-read reply still arrives; A's count check was cancelled when the account changed.
    const delivered = page.waitForResponse((response) => response.request().method() === "PATCH" && response.url().endsWith("/read"));
    server.release();
    await delivered;
    await expect.poll(() => cancelled.some((url) => url.endsWith("/unread-count"))).toBe(true);
    await page.evaluate(() => new Promise(requestAnimationFrame));
    await expect(badge(page)).toHaveText("1");
    await page.locator("header [data-notifications-link]").click();
    await expect(page.locator("[data-notifications-list] > li")).toHaveCount(1);
    await expect(page.locator("[data-notifications-list]")).toContainText("Beta notice 9");
    await expect(page.locator("body")).not.toContainText("Alpha notice");
    await expect(page.locator("[data-notifications-error]")).toHaveCount(0);
    // Everything after the switch went out with B's token.
    const after = notificationCalls(server).slice(before);
    expect(after.length).toBeGreaterThan(0);
    expect(after.filter((call) => call.account !== "b" && !call.key.endsWith("/read") && !call.key.endsWith("/unread-count"))).toEqual([]);
    expect(after.filter((call) => call.account === "a" && call.key.endsWith("/unread-count")).length).toBeLessThanOrEqual(1);

    // Signed out: no notification requests, however long the tab stays open or however often it is focused.
    await signOut(page);
    await expect(badge(page)).toHaveCount(0);
    const quiet = notificationCalls(server).length;
    await page.clock.runFor(180_000);
    await page.evaluate(() => window.dispatchEvent(new Event("focus")));
    await page.evaluate(() => window.dispatchEvent(new Event("online")));
    expect(notificationCalls(server)).toHaveLength(quiet);
  });

  test("saved hotels: flags, a pending save and the list of the previous account never reach the next one; local rooms stay per account", async ({ page }) => {
    const roomsA = `royal-vacation.favourites.v3:${ACCOUNTS.a.company}:${ACCOUNTS.a.user}`;
    await page.addInitScript((key) => {
      if (!localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify([{ kind: "room", hotelId: "101", roomId: "alpha suite", savedAt: "2030-01-01T00:00:00.000Z", live: { name: "Alpha Suite", address: null, stars: null, image: null, hotelName: "Hotel 101", bedding: null } }]));
    }, roomsA);
    const server = await mock(page);
    await signIn(page, "a");
    await page.goto(`${APP}/search?${stay}`);
    const heart = (hid: number) => page.locator(`[data-live-hotel] [data-favourite="hotel:${hid}"]`);
    await expect(heart(101)).toHaveAttribute("aria-pressed", "true");

    // Account A saves hotel 102; the request is still pending when A signs out.
    server.hold = (key) => key === "POST /b2b/favorites/hotels";
    await heart(102).click();
    await expect(heart(102)).toHaveAttribute("aria-pressed", "true");
    await expect.poll(() => server.held.length).toBe(1);
    await signOut(page);

    // B returns to the same search page, which searches again with B's token and shows B's flags.
    await signIn(page, "b", true);
    await expect(page).toHaveURL(/\/search\?/);
        await expect(heart(101)).toHaveAttribute("aria-pressed", "false");
    await expect(heart(102)).toHaveAttribute("aria-pressed", "false");
    const delivered = page.waitForResponse((response) => response.request().method() === "POST" && response.url().endsWith("/favorites/hotels"));
    server.release();
    expect((await delivered).status()).toBe(201);
    await page.evaluate(() => new Promise(requestAnimationFrame));
    await expect(heart(102)).toHaveAttribute("aria-pressed", "false");
    await expect(heart(102)).not.toHaveAttribute("aria-busy", /.*/);
    await expect(heart(101)).toHaveAttribute("aria-pressed", "false");
    await expect(page.locator("[data-favourites-toast]")).not.toContainText("saved");

    await page.goto(`${APP}/favourites`);
    const list = page.locator("[data-favourites-page]");
    await expect(list.locator("[data-favourite-card='hotel:301']")).toBeVisible();
    await expect(list.locator("[data-favourite-card='hotel:101']")).toHaveCount(0);
    await page.getByRole("tab", { name: /Rooms/ }).click();
    await expect(list.locator("[data-favourites-state=empty]")).toBeVisible();
    await expect(list).not.toContainText("Alpha Suite");
    // Account A's browser-saved room is kept for A.
    expect(await page.evaluate((key) => localStorage.getItem(key), roomsA)).toContain("Alpha Suite");
    // B's requests all carried B's token.
    expect(server.calls.filter((call) => call.key.startsWith("GET /b2b/favorites") && call.account !== "b")).toEqual([]);
  });
});
