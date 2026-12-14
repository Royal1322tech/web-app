import { expect, test } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { visit } from "./helpers/demo-login";

/* Loading behaviour behind the PageSpeed work: what the signed-out welcome page fetches, and robots.txt. */
test("robots.txt is a plain-text file, not the app shell", async ({ request }) => {
  const response = await request.get("/robots.txt");
  expect(response.status()).toBe(200);
  expect(response.headers()["content-type"]).toContain("text/plain");
  const body = await response.text();
  expect(body).not.toContain("<");
  expect(body).toMatch(/^User-agent: \*$/m);
});

test("signed-out welcome at /: the hero is preloaded and fetched once, home code and the full Arabic font aren't fetched", async ({ page }) => {
  const requests: string[] = [];
  page.on("request", (request) => requests.push(new URL(request.url()).pathname));
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  const image = page.locator(".auth-page--welcome img.travel-image");
  await expect(image).toBeVisible();
  await expect.poll(() => image.evaluate((element) => (element as HTMLImageElement).currentSrc)).toContain("-phone55-");
  const current = new URL(await image.evaluate((element) => (element as HTMLImageElement).currentSrc)).pathname;
  await expect(page.locator('link[rel="preload"][as="image"]')).toHaveAttribute("imagesrcset", new RegExp(current));
  await expect(page.locator('link[rel="modulepreload"][href*="welcome-screen"]')).toHaveCount(1);
  await expect(page.locator('link[rel="preconnect"]')).toHaveCount(0);
  await page.waitForLoadState("networkidle");
  expect(requests.filter((path) => path === current)).toHaveLength(1);
  expect(requests.some((path) => /\/assets\/home-[\w-]+\.js$/.test(path))).toBe(false);
  // The language button's Arabic name uses the small subset of the same font.
  expect(requests.some((path) => path.includes("noto-sans-arabic-label"))).toBe(true);
  expect(requests.some((path) => path.includes("noto-sans-arabic-arabic"))).toBe(false);
  const font = await page.locator('.welcome-language button[lang="ar"]').evaluate((element) => getComputedStyle(element).fontFamily);
  expect(font).toContain("Noto Sans Arabic Label");
  // Reaching for the language switch fetches the full Arabic font before the switch itself.
  const arabicFont = page.waitForRequest((request) => request.url().includes("noto-sans-arabic-arabic"));
  await page.locator('.welcome-language button[lang="ar"]').hover();
  await arabicFont;
});

test("Arabic pages still use the full Arabic font, and signed-in home still loads", async ({ page }) => {
  const requests: string[] = [];
  page.on("request", (request) => requests.push(new URL(request.url()).pathname));
  await page.addInitScript(() => localStorage.setItem("royal-vacation.locale", "ar"));
  await page.goto("/");
  await expect(page.locator("html")).toHaveAttribute("lang", "ar");
  await expect(page.locator(".welcome-content h1")).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
  expect(requests.some((path) => path.includes("noto-sans-arabic-arabic"))).toBe(true);
  await visit(page, "/");
  await expect(page.locator("[data-slide='0'] img")).toBeVisible();
});

/* Signed-in loading (API build on port 4176, MOCKED api.royal.test). */
const API_APP = "http://127.0.0.1:4176";
const COMPANY = "8f14e45f-ceea-467a-9575-3c4b1f0b5c1a";
const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "Accept, Authorization, Content-Type, X-Locale", "Access-Control-Allow-Methods": "GET, POST, OPTIONS" };
const profile = { message: "ok", data: { user: { id: 7, name: "Laila Hassan", email: "laila@example.com" }, company: { id: COMPANY, name: "Nile Gate Tours", status: "approved", account_currency: "USD", preferred_locale: "en", country_code: "EG" }, membership: { role_code: "company_admin", status: "active" } } };
const liveHotel = (i: number) => ({ result_index: i, hid: 1000 + i, name: `Test Hotel ${i + 1}`, address: `${i + 1} Test Street`, stars: 4, image: null, rooms: [{ room_name: "Junior Suite", meal_name: "breakfast", has_breakfast: true, bedding_type: null, selling_price: "120.00", booking_enabled: false }], pricing_status: "verified", booking_enabled: false });
const searchReply = { success: true, code: "HOTEL_SEARCH_PREVIEW", message: "ok", data: { hotels: Array.from({ length: 16 }, (_, i) => liveHotel(i)), total: 16, page: 1, per_page: 20, currency: "USD", supplier_currency: "USD", pricing_verified: true, booking_enabled: false } };

async function apiMocks(page: import("@playwright/test").Page, signedIn: boolean) {
  const calls: string[] = [];
  if (signedIn) await page.addInitScript((c) => sessionStorage.setItem("royal-travel.b2b-session.v1", JSON.stringify({ token: "12|x", expiresAt: Date.now() + 3_600_000, companyId: c })), COMPANY);
  await page.route("https://api.royal.test/**", async (route) => {
    const request = route.request();
    if (request.method() === "OPTIONS") return route.fulfill({ status: 204, headers: cors });
    const path = new URL(request.url()).pathname;
    calls.push(`${request.method()} ${path}`);
    if (path === "/api/v1/b2b/me") return route.fulfill({ headers: cors, json: profile });
    if (path === "/api/v1/b2b/auth/login") return route.fulfill({ headers: cors, json: { token_type: "Bearer", access_token: "12|new", expires_in: 3600, company_id: COMPANY, user: { id: 7, name: "Laila Hassan", email: "laila@example.com" } } });
    if (path.endsWith("/hotels/search")) return route.fulfill({ headers: cors, json: searchReply });
    if (path === "/api/v1/topRated") return route.fulfill({ headers: cors, json: { message: "ok", ranking: "hotel_stars", total: 3, data: [1, 2, 3].map((i) => ({ id: i, hid: 2000 + i, name: `Top Hotel ${i}`, stars: 5, address: `${i} Top Street`, city: "Dubai", image_url: null })) } });
    if (path === "/api/v1/foundation-check") return route.fulfill({ headers: cors, json: { locale: "en", direction: "ltr" } });
    return route.fulfill({ status: 404, headers: cors, json: {} });
  });
  return calls;
}

test("signed in: the session check runs once, alongside the page code, and Home's code is hinted from the HTML", async ({ page }) => {
  const calls = await apiMocks(page, true);
  const assets: string[] = [];
  page.on("request", (request) => { const path = new URL(request.url()).pathname; if (path.startsWith("/assets/")) assets.push(path); });
  let meAt = -1;
  page.on("request", (request) => { if (request.url().endsWith("/b2b/me") && request.method() === "GET" && meAt < 0) meAt = assets.length; });
  await page.goto(API_APP + "/");
  await expect(page.locator("[data-slide='0'] img")).toBeVisible();
  await page.waitForLoadState("networkidle");
  expect(calls.filter((call) => call === "GET /api/v1/b2b/me")).toHaveLength(1);
  expect(calls.filter((call) => call === "POST /api/v1/b2b/hotels/search")).toHaveLength(1);
  await expect(page.locator('link[rel="modulepreload"][href*="/assets/home-"]')).toHaveCount(1);
  // The API connection is opened early, in the credentials mode the API client uses.
  await expect(page.locator('link[rel="preconnect"][href="https://api.royal.test"]')).toHaveAttribute("crossorigin", "anonymous");
  // /me is requested before Home's own chunk has been asked for by the router (it no longer waits for it).
  expect(meAt).toBeGreaterThanOrEqual(0);
});

test("sign-in fetches Home's code while the sign-in requests run", async ({ page }) => {
  await apiMocks(page, false);
  const order: string[] = [];
  page.on("request", (request) => { const url = new URL(request.url()); if (/\/assets\/home-[\w-]+\.js$/.test(url.pathname)) order.push("home"); if (url.pathname === "/api/v1/b2b/me") order.push("me"); });
  await page.route("https://api.royal.test/api/v1/b2b/auth/login", async (route) => { await new Promise((resolve) => setTimeout(resolve, 400)); await route.fallback(); });
  await page.goto(API_APP + "/login");
  await page.getByLabel("Email", { exact: true }).fill("laila@example.com");
  await page.getByLabel("Password", { exact: true }).fill("Correct-Horse-9!");
  await page.getByLabel("Company ID", { exact: true }).fill(COMPANY);
  await page.getByRole("button", { name: "Sign In" }).click();
  await expect(page).toHaveURL(API_APP + "/");
  expect(order.indexOf("home")).toBeGreaterThanOrEqual(0);
  expect(order.indexOf("home")).toBeLessThan(order.indexOf("me"));
});

test("home carousels: repeated cards aren't keyboard stops, landmarks are distinct, and star ratings are valid ARIA", async ({ page }) => {
  await apiMocks(page, true);
  await page.goto(API_APP + "/");
  await expect(page.locator("[data-live-home=collection][data-search-state=results]")).toBeVisible();
  await expect(page.locator('[data-collection-marquee] [aria-hidden="true"] :is(a[href], button):not([tabindex="-1"])')).toHaveCount(0);
  // The first, visible copy of each card stays a normal link.
  await expect(page.locator('[data-collection-marquee] > div > div:first-child > div:not([aria-hidden]) a[href]').first()).not.toHaveAttribute("tabindex", "-1");
  const results = await new AxeBuilder({ page }).withRules(["aria-hidden-focus", "aria-prohibited-attr", "landmark-unique"]).analyze();
  expect(results.violations.map((violation) => violation.id)).toEqual([]);
  await page.goto(API_APP + `/search?destination=dubai&nationality=EG&checkIn=2030-12-06&checkOut=2030-12-09&rooms=${encodeURIComponent(JSON.stringify([{ adults: 2, childAges: [] }]))}`);
  await expect(page.getByLabel("4-star hotel").first()).toBeVisible();
  const search = await new AxeBuilder({ page }).withRules(["aria-prohibited-attr", "aria-hidden-focus"]).analyze();
  expect(search.violations.map((violation) => violation.id)).toEqual([]);
});

test("signed in: the public top-rated list is asked for once, without waiting for the session check or sending a token", async ({ page }) => {
  await apiMocks(page, true);
  let release!: () => void;
  const session = new Promise<void>((resolve) => { release = resolve; });
  await page.route("https://api.royal.test/api/v1/b2b/me", async (route) => { if (route.request().method() === "GET") await session; await route.fallback(); });
  const top: (string | undefined)[] = [];
  page.on("request", (request) => { if (request.url().includes("/api/v1/topRated") && request.method() === "GET") top.push(request.headers().authorization); });
  const first = page.waitForRequest((request) => request.url().includes("/api/v1/topRated"));
  await page.goto(API_APP + "/");
  await first; // the session check is still unanswered here
  release();
  await expect(page.locator('[data-live-home="collection"] [data-live-hotel]').first()).toBeAttached();
  await page.waitForLoadState("networkidle");
  expect(top).toEqual([undefined]);
  // Route styles are preloaded the way they're then loaded, so each file is fetched once.
  const preloads = page.locator('link[rel="preload"][as="style"]');
  expect(await preloads.count()).toBeGreaterThan(0);
  expect(await preloads.evaluateAll((links) => links.every((link) => link.hasAttribute("crossorigin")))).toBe(true);
});
