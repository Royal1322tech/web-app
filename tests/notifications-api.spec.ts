import { expect, test, type Page } from "@playwright/test";
import { notificationHref } from "../src/features/notifications/b2b-notifications";
import { pollIntervalMs, reverbConfig } from "../src/features/notifications/realtime-config";

/*
 * In-app notifications (GET/PATCH/DELETE /api/v1/b2b/notifications…) in the API build on port 4176,
 * against a MOCKED, stateful notification list. Never contacts staging or deletes real data.
 */
const APP = "http://127.0.0.1:4176";
const COMPANY = "8f14e45f-ceea-467a-9575-3c4b1f0b5c1a";
const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "Accept, Authorization, Content-Type, X-Locale", "Access-Control-Allow-Methods": "GET, POST, PATCH, DELETE, OPTIONS", "Access-Control-Expose-Headers": "Retry-After" };
const profile = { message: "ok", data: { user: { id: 7, name: "Laila Hassan", email: "laila@example.com" }, company: { id: COMPANY, name: "Nile Gate Tours", legal_name: "Nile Gate Tours LLC", display_name: "Nile Gate Tours", status: "approved", account_currency: "USD", preferred_locale: "en", country_code: "EG", city: "Alexandria", address: "1 Corniche Road", business_type: "travel_agency", registration_no: "CR-1", tax_no: null, employee_count: 12 }, membership: { role_code: "company_admin", status: "active" } } };
const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
type Item = Record<string, unknown> & { id: string; is_read: boolean };
const item = (n: number, extra: Record<string, unknown> = {}): Item => ({
  id: uuid(n), type: "booking.confirmed",
  title: { en: `Booking ${n} confirmed`, ar: `تم تأكيد الحجز ${n}` },
  body: { en: `Booking HTL-${n} is confirmed.`, ar: `تم تأكيد الحجز HTL-${n}.` },
  data: { booking_id: `b-${n}`, booking_no: `HTL-${n}` }, action_url: null, is_read: false, read_at: null,
  created_at: "2030-11-20T10:00:00+00:00", ...extra,
});
type Fail = Partial<Record<"list" | "count" | "read" | "readAll" | "delete", number>>;

async function signedIn(page: Page, items: Item[], options: { locale?: "en" | "ar"; fail?: Fail; signedOut?: boolean } = {}) {
  const store = { items: [...items], fail: { ...options.fail } as Fail };
  const calls: string[] = [];
  await page.addInitScript(({ companyId, locale, signedOut }) => {
    if (!signedOut && !sessionStorage.getItem("royal-travel.b2b-session.v1")) sessionStorage.setItem("royal-travel.b2b-session.v1", JSON.stringify({ token: "12|mocked", expiresAt: Date.now() + 3_600_000, companyId }));
    localStorage.setItem("royal-vacation.locale", locale);
  }, { companyId: COMPANY, locale: options.locale ?? "en", signedOut: options.signedOut ?? false });
  const unread = () => store.items.filter((entry) => !entry.is_read).length;
  await page.route("https://api.royal.test/**", (route) => {
    const request = route.request();
    if (request.method() === "OPTIONS") return route.fulfill({ status: 204, headers: cors });
    const url = new URL(request.url());
    const path = url.pathname;
    const method = request.method();
    if (path.startsWith("/api/v1/b2b/notifications")) calls.push(`${method} ${path}${url.search}`);
    const fail = (key: keyof Fail) => { const status = store.fail[key]; return status ? route.fulfill({ status, headers: cors, json: { message: "failed" } }) : null; };
    if (path === "/api/v1/b2b/me") return route.fulfill({ headers: cors, json: profile });
    if (path === "/api/v1/b2b/notifications/unread-count") return fail("count") ?? route.fulfill({ headers: cors, json: { unread_count: unread() } });
    if (path === "/api/v1/b2b/notifications/read-all" && method === "PATCH") {
      if (store.fail.readAll) return fail("readAll")!;
      const updated = unread();
      store.items.forEach((entry) => { entry.is_read = true; });
      return route.fulfill({ headers: cors, json: { message: "ok", updated_count: updated, unread_count: 0 } });
    }
    const one = path.match(/^\/api\/v1\/b2b\/notifications\/([0-9a-f-]+)(\/read)?$/);
    if (one && method === "PATCH") {
      if (store.fail.read) return fail("read")!;
      const found = store.items.find((entry) => entry.id === one[1]);
      if (!found) return route.fulfill({ status: 404, headers: cors, json: { message: "Not found" } });
      found.is_read = true;
      return route.fulfill({ headers: cors, json: { message: "ok", data: { ...found, read_at: "2030-11-21T10:00:00+00:00" } } });
    }
    if (one && method === "DELETE") {
      if (store.fail.delete) return fail("delete")!;
      store.items = store.items.filter((entry) => entry.id !== one[1]);
      return route.fulfill({ headers: cors, json: { message: "Deleted" } });
    }
    if (path === "/api/v1/b2b/notifications") {
      if (store.fail.list) return fail("list")!;
      const perPage = Number(url.searchParams.get("per_page") ?? 20);
      const pageNo = Number(url.searchParams.get("page") ?? 1);
      const list = url.searchParams.get("unread_only") ? store.items.filter((entry) => !entry.is_read) : store.items;
      const last = Math.max(1, Math.ceil(list.length / perPage));
      return route.fulfill({ headers: cors, json: { current_page: pageNo, data: list.slice((pageNo - 1) * perPage, pageNo * perPage), last_page: last, per_page: perPage, total: list.length } });
    }
    return route.fulfill({ headers: cors, json: { locale: "en", direction: "ltr" } });
  });
  page.on("dialog", (dialog) => { throw new Error(`Unexpected browser dialog: ${dialog.message()}`); });
  return { store, calls };
}
const overflow = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
const badge = (page: Page, scope: string) => page.locator(`${scope} [data-notifications-link] [data-unread-badge]`);

test.describe("notifications (mocked API)", () => {
  test("the same real unread count on the desktop header, the phone header and the Profile hub", async ({ page }) => {
    await signedIn(page, [item(1), item(2), item(3, { is_read: true })]);
    await page.goto(`${APP}/bookings`);
    await expect(badge(page, "header")).toHaveText("2");
    await expect(page.locator("header [data-notifications-link]")).toHaveAttribute("aria-label", "Notifications, 2 unread");

    await page.setViewportSize({ width: 390, height: 844 });
    await expect(badge(page, "[data-phone-header-tools]")).toHaveText("2");
    await page.goto(`${APP}/profile`);
    await expect(badge(page, "[data-mobile-profile]")).toHaveText("2");
  });

  test("list with All/Unread filter and distinct unread styling; malformed items are dropped", async ({ page }) => {
    await signedIn(page, [item(1), item(2, { is_read: true }), { id: "not-a-uuid", is_read: false, title: { en: "Bad" } } as Item]);
    await page.goto(`${APP}/notifications`);
    const rows = page.locator("[data-notifications-list] > li");
    await expect(rows).toHaveCount(2);
    await expect(rows.first()).toHaveAttribute("data-unread", "true");
    await expect(rows.nth(1)).not.toHaveAttribute("data-unread", /.*/);
    await expect(page.locator("[data-notifications-list]")).not.toContainText("Bad");
    await page.locator("[data-filter=unread]").click();
    await expect(page.locator("[data-filter=unread]")).toHaveAttribute("aria-pressed", "true");
    await expect(rows).toHaveCount(1);
    await expect(rows.first()).toContainText("Booking 1 confirmed");
  });

  test("mark one read: one request even on a double tap, and the badge follows", async ({ page }) => {
    const { calls } = await signedIn(page, [item(1), item(2)]);
    await page.goto(`${APP}/notifications`);
    await expect(badge(page, "header")).toHaveText("2");
    await page.locator(`[data-notification="${uuid(1)}"] [data-mark-read]`).dblclick();
    await expect(page.locator(`[data-notification="${uuid(1)}"]`)).not.toHaveAttribute("data-unread", /.*/);
    await expect(badge(page, "header")).toHaveText("1");
    expect(calls.filter((call) => call === `PATCH /api/v1/b2b/notifications/${uuid(1)}/read`)).toHaveLength(1);
  });

  test("mark all read clears the badge with one request", async ({ page }) => {
    const { calls } = await signedIn(page, [item(1), item(2), item(3)]);
    await page.goto(`${APP}/notifications`);
    await expect(badge(page, "header")).toHaveText("3");
    await page.locator("[data-mark-all]").click();
    await expect(badge(page, "header")).toHaveCount(0);
    await expect(page.locator("[data-notifications-list] > li[data-unread]")).toHaveCount(0);
    await expect(page.locator("[data-mark-all]")).toBeDisabled();
    expect(calls.filter((call) => call === "PATCH /api/v1/b2b/notifications/read-all")).toHaveLength(1);
  });

  test("delete asks in the page (no browser dialog): Keep does nothing, Delete removes it once", async ({ page }) => {
    const { calls } = await signedIn(page, [item(1), item(2)]);
    await page.goto(`${APP}/notifications`);
    const row = page.locator(`[data-notification="${uuid(1)}"]`);
    await row.locator("[data-delete]").click();
    await expect(row.locator("[data-delete-confirm]")).toContainText("Delete this notification?");
    await row.getByRole("button", { name: "Keep" }).click();
    await expect(row.locator("[data-delete-confirm]")).toHaveCount(0);
    expect(calls.filter((call) => call.startsWith("DELETE"))).toHaveLength(0);
    await row.locator("[data-delete]").click();
    await row.locator("[data-confirm-delete]").dblclick();
    await expect(row).toHaveCount(0);
    await expect(badge(page, "header")).toHaveText("1");
    expect(calls.filter((call) => call === `DELETE /api/v1/b2b/notifications/${uuid(1)}`)).toHaveLength(1);
  });

  test("failed mutations report an error and change nothing", async ({ page }) => {
    await signedIn(page, [item(1)], { fail: { read: 500, delete: 503, readAll: 500 } });
    await page.goto(`${APP}/notifications`);
    const row = page.locator(`[data-notification="${uuid(1)}"]`);
    await row.locator("[data-mark-read]").click();
    await expect(page.locator("[data-notifications-error]")).toHaveText("The notification couldn't be marked as read. Try again.");
    await expect(row).toHaveAttribute("data-unread", "true");
    await page.locator("[data-mark-all]").click();
    await expect(page.locator("[data-notifications-error]")).toHaveText("Notifications couldn't be marked as read. Try again.");
    await row.locator("[data-delete]").click();
    await row.locator("[data-confirm-delete]").click();
    await expect(page.locator("[data-notifications-error]")).toHaveText("The notification couldn't be deleted. Try again.");
    await expect(row).toBeVisible();
    await expect(badge(page, "header")).toHaveText("1");
  });

  test("error with retry, then the empty states", async ({ page }) => {
    const { store } = await signedIn(page, [], { fail: { list: 503 } });
    await page.goto(`${APP}/notifications`);
    await expect(page.locator("[data-notifications-state=error]")).toContainText("Notifications couldn't be loaded");
    store.fail.list = undefined;
    await page.getByRole("button", { name: /Try again|Retry/ }).click();
    await expect(page.locator("[data-notifications-state=empty]")).toContainText("No notifications yet");
    await page.locator("[data-filter=unread]").click();
    await expect(page.locator("[data-notifications-state=empty]")).toContainText("You’re all caught up");
  });

  test("pages through more than one page", async ({ page }) => {
    const { calls } = await signedIn(page, Array.from({ length: 25 }, (_, i) => item(i + 1)));
    await page.goto(`${APP}/notifications`);
    await expect(page.locator("[data-notifications-list] > li")).toHaveCount(20);
    await page.locator("[data-notifications-pager]").getByRole("button", { name: "Next" }).click();
    await expect(page.locator("[data-notifications-list] > li")).toHaveCount(5);
    await expect(page.locator("[data-notifications-pager]")).toContainText("Page 2 of 2");
    expect(calls).toContain("GET /api/v1/b2b/notifications?page=2&per_page=20");
  });

  test("links only to safe in-app pages", async ({ page }) => {
    await signedIn(page, [
      item(1, { action_url: "/wallet" }),
      item(2, { action_url: "https://evil.example/bookings/1", data: {} }),
      item(3, { action_url: "javascript:alert(1)", type: "wallet.credited", data: {} }),
      item(4, { action_url: null, data: { booking_id: "b6f0c1d2-0000-4000-8000-000000000001" } }),
      item(5, { action_url: "/admin/settings", type: "credit.frozen", data: {} }),
    ]);
    await page.goto(`${APP}/notifications`);
    const link = (n: number) => page.locator(`[data-notification="${uuid(n)}"] a`);
    await expect(link(1)).toHaveAttribute("href", "/wallet");
    await expect(link(2)).toHaveCount(0);
    await expect(link(3)).toHaveCount(0);
    await expect(link(4)).toHaveAttribute("href", "/bookings/b6f0c1d2-0000-4000-8000-000000000001");
    await expect(link(5)).toHaveCount(0);
  });

  test("polls every 60 s while visible, refreshes on focus, and never opens a WebSocket when Reverb is off", async ({ page }) => {
    await page.clock.install();
    const sockets: string[] = [];
    page.on("websocket", (socket) => sockets.push(socket.url()));
    const { store, calls } = await signedIn(page, [item(1)]);
    await page.goto(`${APP}/bookings`);
    await expect(badge(page, "header")).toHaveText("1");
    const counts = () => calls.filter((call) => call.endsWith("/unread-count")).length;
    const before = counts();
    store.items.push(item(2));
    await page.clock.runFor(60_000);
    await expect(badge(page, "header")).toHaveText("2");
    expect(counts()).toBe(before + 1);
    store.items.push(item(3));
    await page.evaluate(() => window.dispatchEvent(new Event("focus")));
    await expect(badge(page, "header")).toHaveText("3");
    expect(sockets).toHaveLength(0);
  });

  test("signed out: no notification requests at all", async ({ page }) => {
    const { calls } = await signedIn(page, [item(1)], { signedOut: true });
    await page.goto(`${APP}/`);
    await expect(page.locator("h1").first()).toBeVisible();
    expect(calls).toHaveLength(0);
  });

  for (const width of [320, 390, 768, 1280]) {
    test(`Arabic layout at ${width}px: RTL, localized text, no sideways scroll`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await signedIn(page, [item(1), item(2, { is_read: true })], { locale: "ar" });
      await page.goto(`${APP}/notifications`);
      await expect(page.locator("[data-notifications-list]")).toContainText("تم تأكيد الحجز 1");
      await expect(page.locator("[data-filter=unread]")).toContainText("غير مقروءة");
      await page.locator(`[data-notification="${uuid(1)}"] [data-delete]`).click();
      await expect(page.locator("[data-delete-confirm]")).toContainText("حذف هذا الإشعار؟");
      expect(await page.evaluate(() => document.documentElement.dir)).toBe("rtl");
      expect(await overflow(page)).toBeLessThanOrEqual(0);
      for (const target of await page.locator("[data-notifications-toolbar] button, [data-notifications-list] button").all()) {
        const box = await target.boundingBox();
        if (box) expect(Math.round(box.height)).toBeGreaterThanOrEqual(44);
      }
    });
  }
});

test.describe("notification settings and links (no browser)", () => {
  test("Reverb stays off unless enabled with a key, host and valid port; nothing is guessed", () => {
    expect(reverbConfig({})).toBeNull();
    expect(reverbConfig({ VITE_REVERB_ENABLED: "true" })).toBeNull();
    expect(reverbConfig({ VITE_REVERB_ENABLED: "false", VITE_REVERB_APP_KEY: "k", VITE_REVERB_HOST: "ws.example.test", VITE_REVERB_PORT: "443" })).toBeNull();
    expect(reverbConfig({ VITE_REVERB_ENABLED: "true", VITE_REVERB_APP_KEY: "k", VITE_REVERB_HOST: "ws.example.test", VITE_REVERB_PORT: "99999" })).toBeNull();
    expect(reverbConfig({ VITE_REVERB_ENABLED: "true", VITE_REVERB_APP_KEY: "k", VITE_REVERB_HOST: "https://ws.example.test", VITE_REVERB_PORT: "443" })).toBeNull();
    expect(reverbConfig({ VITE_REVERB_ENABLED: "true", VITE_REVERB_APP_KEY: "k", VITE_REVERB_HOST: "ws.example.test", VITE_REVERB_PORT: "443", VITE_REVERB_SCHEME: "ftp" })).toBeNull();
    expect(reverbConfig({ VITE_REVERB_ENABLED: "true", VITE_REVERB_APP_KEY: "k", VITE_REVERB_HOST: "ws.example.test", VITE_REVERB_PORT: "443" })).toEqual({ key: "k", host: "ws.example.test", port: 443, scheme: "https" });
  });

  test("polling defaults to 60 s and accepts only 15–600 s", () => {
    expect(pollIntervalMs({})).toBe(60_000);
    expect(pollIntervalMs({ VITE_NOTIFICATIONS_POLL_SECONDS: "30" })).toBe(30_000);
    expect(pollIntervalMs({ VITE_NOTIFICATIONS_POLL_SECONDS: "2" })).toBe(60_000);
    expect(pollIntervalMs({ VITE_NOTIFICATIONS_POLL_SECONDS: "abc" })).toBe(60_000);
  });

  test("action URLs: same-site listed paths only, with a booking fallback", () => {
    const origin = "https://app.example.test";
    const make = (action_url: string | null, type = "wallet.credited", data: Record<string, unknown> = {}) => ({ action_url, type, data });
    expect(notificationHref(make("/wallet"), origin)).toBe("/wallet");
    expect(notificationHref(make(`${origin}/points?x=1`), origin)).toBe("/points");
    expect(notificationHref(make("//evil.example/wallet"), origin)).toBeNull();
    expect(notificationHref(make("https://evil.example/wallet"), origin)).toBeNull();
    expect(notificationHref(make("javascript:alert(1)"), origin)).toBeNull();
    expect(notificationHref(make("/admin"), origin)).toBeNull();
    expect(notificationHref(make(null, "booking.cancelled", { booking_id: "abc-123" }), origin)).toBe("/bookings/abc-123");
    expect(notificationHref(make(null, "booking.cancelled", { booking_id: "../x" }), origin)).toBeNull();
    expect(notificationHref(make(null, "wallet.debited", { booking_id: "abc" }), origin)).toBeNull();
  });
});
