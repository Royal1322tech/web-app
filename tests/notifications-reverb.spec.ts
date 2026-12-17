import { expect, test, type Page, type Request, type WebSocketRoute } from "@playwright/test";

/*
 * Reverb notification hints (backend reverb-client-handoff, aad16b6) on the Reverb-enabled test build
 * (port 4180). The WebSocket to the reserved host ws.royal.test is answered here with the Pusher
 * protocol (page.routeWebSocket) and the REST API is mocked: no real socket, key or staging host.
 */
const APP = "http://127.0.0.1:4180";
const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "Accept, Authorization, Content-Type, X-Locale", "Access-Control-Allow-Methods": "GET, POST, PATCH, DELETE, OPTIONS" };
const PASSWORD = "Correct-Horse-9!";
const ACCOUNTS = {
  a: { token: "11|token-a", email: "agent.a@example.test", company: "8f14e45f-ceea-467a-9575-3c4b1f0b5c1a", user: 7 },
  b: { token: "22|token-b", email: "agent.b@example.test", company: "1c2d3e4f-5a6b-4c7d-8e9f-0a1b2c3d4e5f", user: 8 },
} as const;
type Account = keyof typeof ACCOUNTS;
const channelOf = (account: Account) => `private-b2b.company.${ACCOUNTS[account].company}.user.${ACCOUNTS[account].user}`;
const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const item = (n: number, who = "Alpha") => ({ id: uuid(n), type: "booking.confirmed", title: { en: `${who} notice ${n}`, ar: `${who} ${n}` }, body: { en: "Body", ar: "نص" }, data: [], action_url: null, is_read: false, read_at: null, created_at: "2030-11-20T10:00:00+00:00" });

interface Socket { route: WebSocketRoute; sent: Record<string, unknown>[]; closed: boolean; socketId: string }
async function setup(page: Page, options: { authStatus?: number; refuseSocket?: boolean } = {}) {
  const server = {
    items: { a: [item(1), item(2)], b: [item(9, "Beta")] } as Record<Account, ReturnType<typeof item>[]>,
    calls: [] as { account: Account | null; key: string }[],
    auth: [] as Request[],
    sockets: [] as Socket[],
    /** While true, new connections are closed with "retry later" (Pusher close code 4100). */
    refuse: false,
  };
  const accountOf = (request: Request) => (Object.keys(ACCOUNTS) as Account[]).find((name) => request.headers().authorization === `Bearer ${ACCOUNTS[name].token}`) ?? null;
  await page.route("https://api.royal.test/**", (route) => {
    const request = route.request();
    if (request.method() === "OPTIONS") return route.fulfill({ status: 204, headers: cors });
    const url = new URL(request.url());
    const key = `${request.method()} ${url.pathname.replace("/api/v1", "")}`;
    const account = accountOf(request);
    server.calls.push({ account, key });
    if (key === "GET /foundation-check") return route.fulfill({ headers: cors, json: { locale: "en", direction: "ltr" } });
    if (key === "POST /b2b/auth/login") {
      const body = request.postDataJSON() as { email: string; company_id: string };
      const who: Account = body.email === ACCOUNTS.b.email ? "b" : "a";
      // The login reply echoes company_id in the caller's casing (handoff §3.1).
      return route.fulfill({ headers: cors, json: { message: "ok", token_type: "Bearer", access_token: ACCOUNTS[who].token, expires_in: 3600, company_id: body.company_id, user: { id: ACCOUNTS[who].user, name: "Agent", email: body.email } } });
    }
    if (key === "POST /b2b/auth/logout") return route.fulfill({ headers: cors, json: { message: "ok" } });
    if (!account) return route.fulfill({ status: 401, headers: cors, json: { message: "Unauthenticated." } });
    if (key === "GET /b2b/me") {
      const a = ACCOUNTS[account];
      return route.fulfill({ headers: cors, json: { message: "ok", data: { user: { id: a.user, name: "Agent", email: a.email }, company: { id: a.company, name: "Co", legal_name: null, display_name: "Co", status: "approved", account_currency: "USD", preferred_locale: "en", country_code: "EG", city: "Cairo", address: "x", business_type: "travel_agency", registration_no: "1", tax_no: null, employee_count: 1 }, membership: { role_code: "company_admin", status: "active" } } } });
    }
    if (key === "POST /broadcasting/auth") {
      server.auth.push(request);
      if (options.authStatus) return route.fulfill({ status: options.authStatus, headers: cors, json: { message: "Forbidden." } });
      const body = request.postDataJSON() as { socket_id: string; channel_name: string };
      return route.fulfill({ headers: cors, json: { auth: `test-public-key:signature-for-${body.socket_id}` } });
    }
    const items = server.items[account];
    if (key === "GET /b2b/notifications/unread-count") return route.fulfill({ headers: cors, json: { unread_count: items.filter((entry) => !entry.is_read).length } });
    if (key === "GET /b2b/notifications") return route.fulfill({ headers: cors, json: { current_page: 1, data: items, last_page: 1, per_page: 20, total: items.length } });
    return route.fulfill({ status: 404, headers: cors, json: {} });
  });
  await page.routeWebSocket(/^wss:\/\/ws\.royal\.test(:443)?\/app\/test-public-key/, (ws) => {
    // TLS only: the connection is always wss://.
    if (!ws.url().startsWith("wss://")) throw new Error(`Not TLS: ${ws.url()}`);
    const socket: Socket = { route: ws, sent: [], closed: false, socketId: `1234.${5678 + server.sockets.length}` };
    server.sockets.push(socket);
    ws.onClose(() => { socket.closed = true; });
    if (options.refuseSocket) { void ws.close({ code: 4000, reason: "unavailable" }); return; }
    if (server.refuse) { void ws.close({ code: 4100, reason: "over capacity" }); return; }
    ws.onMessage((message) => {
      const frame = JSON.parse(String(message)) as { event: string; data?: { channel?: string; auth?: string } };
      socket.sent.push(frame);
      if (frame.event === "pusher:subscribe") ws.send(JSON.stringify({ event: "pusher_internal:subscription_succeeded", channel: frame.data?.channel, data: "{}" }));
      if (frame.event === "pusher:ping") ws.send(JSON.stringify({ event: "pusher:pong", data: "{}" }));
    });
    // 120s is the client's own maximum. A test that jumps the clock must stay under it: a ping sent during
    // the jump can't be answered in time, so the client would drop the connection and reconnect.
    ws.send(JSON.stringify({ event: "pusher:connection_established", data: JSON.stringify({ socket_id: socket.socketId, activity_timeout: 120 }) }));
  });
  page.on("websocket", (ws) => { if (!ws.url().startsWith("wss://ws.royal.test")) throw new Error(`Unexpected WebSocket ${ws.url()}`); });
  return server;
}
type Server = Awaited<ReturnType<typeof setup>>;
const subscribes = (socket: Socket) => socket.sent.filter((frame) => frame.event === "pusher:subscribe") as { data: { channel: string; auth: string } }[];
const count = (server: Server, key: string) => server.calls.filter((call) => call.key === key).length;
const hint = (socket: Socket, channel: string, event = "notification.changed", payload: unknown = { refresh_notifications: true }) =>
  socket.route.send(JSON.stringify({ event, channel, data: JSON.stringify(payload) }));

async function signIn(page: Page, account: Account, companyId: string = ACCOUNTS[account].company, inApp = false) {
  if (!inApp) await page.goto(`${APP}/login`);
  else await page.locator('a[href="/login"]').first().click();
  await page.getByLabel(/^Email$/).fill(ACCOUNTS[account].email);
  await page.getByLabel("Password", { exact: true }).fill(PASSWORD);
  await page.getByLabel("Company ID").fill(companyId);
  await page.getByRole("button", { name: "Sign In", exact: true }).click();
  await expect(page).not.toHaveURL(/\/login/);
}
const badge = (page: Page) => page.locator("header [data-notifications-link] [data-unread-badge]");

test.describe("Reverb notification hints (mocked WebSocket)", () => {
  test.beforeEach(async ({ page }) => { await page.setViewportSize({ width: 1280, height: 900 }); });

  test("one connection subscribes to the lowercase /me channel with Bearer auth; '.notification.changed' refetches the list and count, payload ignored", async ({ page }) => {
    const server = await setup(page);
    // Typed in capitals: the login reply echoes it, /b2b/me returns lowercase; the session stays and the channel is lowercase.
    await signIn(page, "a", ACCOUNTS.a.company.toUpperCase());
    await expect(badge(page)).toHaveText("2");
    await expect.poll(() => server.sockets.length).toBe(1);
    const socket = server.sockets[0];
    await expect.poll(() => subscribes(socket).length).toBe(1);
    expect(subscribes(socket)[0].data).toEqual({ channel: channelOf("a"), auth: `test-public-key:signature-for-${socket.socketId}` });
    const auth = server.auth[0];
    expect(auth.headers().authorization).toBe(`Bearer ${ACCOUNTS.a.token}`);
    expect(auth.headers().accept).toBe("application/json");
    expect(auth.postDataJSON()).toEqual({ socket_id: socket.socketId, channel_name: channelOf("a") });
    expect(auth.url()).toBe("https://api.royal.test/api/v1/broadcasting/auth");

    await page.locator("header [data-notifications-link]").click();
    await expect(page.locator("[data-notifications-list] > li")).toHaveCount(2);
    const lists = count(server, "GET /b2b/notifications");
    const counts = count(server, "GET /b2b/notifications/unread-count");

    // A namespaced name (what a missing leading dot would listen for) is not the event.
    await hint(socket, channelOf("a"), "App\\Events\\notification\\changed");
    // A burst of real hints, with a payload that must never be shown: one refetch of each.
    server.items.a.unshift(item(3));
    for (let i = 0; i < 5; i++) await hint(socket, channelOf("a"), "notification.changed", { refresh_notifications: true, title: "PAYLOAD-NOT-CONTENT" });
    await expect(page.locator("[data-notifications-list] > li")).toHaveCount(3);
    await expect(badge(page)).toHaveText("3");
    expect(count(server, "GET /b2b/notifications")).toBe(lists + 1);
    expect(count(server, "GET /b2b/notifications/unread-count")).toBe(counts + 1);
    await expect(page.locator("body")).not.toContainText("PAYLOAD-NOT-CONTENT");
    // In-app navigation keeps the one connection and subscription.
    await page.getByRole("link", { name: "My Bookings" }).first().click();
    await page.locator("header [data-notifications-link]").click();
    expect(server.sockets).toHaveLength(1);
    expect(subscribes(socket)).toHaveLength(1);
  });

  test("polling pauses while subscribed and resumes when the socket drops; a reconnect re-authorizes and refetches", async ({ page }) => {
    await page.clock.install();
    const server = await setup(page);
    await signIn(page, "a");
    await expect.poll(() => server.sockets.length ? subscribes(server.sockets[0]).length : 0).toBe(1);
    // The catch-up refetch after subscribing may still be on its way. A hint sent now is handled after the
    // subscription reply (same socket, in order), so once its change shows, nothing from subscribing is left.
    server.items.a.unshift(item(3));
    await expect.poll(async () => {
      await hint(server.sockets[0], channelOf("a"));
      await page.clock.runFor(1_000);
      return badge(page).textContent();
    }).toBe("3");
    // Then, with the count stable, nothing more is requested while subscribed.
    let seen = -1;
    await expect.poll(async () => {
      await page.clock.runFor(1_000);
      const now = count(server, "GET /b2b/notifications/unread-count");
      const stable = now === seen;
      seen = now;
      return stable;
    }).toBe(true);
    const before = count(server, "GET /b2b/notifications/unread-count");
    await page.clock.runFor(90_000); // past one 60s poll
    expect(count(server, "GET /b2b/notifications/unread-count")).toBe(before);
    expect(server.sockets).toHaveLength(1);

    // The server drops the connection and refuses reconnects for now: the count is polled again.
    server.refuse = true;
    await server.sockets[0].route.close({ code: 4200, reason: "restart" });
    // The close reaches the page asynchronously, and the poll timer only asks "is it live?" when it fires, so
    // one big jump can land before the page has seen the drop (a loaded CI machine). Advance the clock in steps
    // until the page has seen it: a 60s tick after that polls again. A stuck "live" flag still fails (20s).
    await expect.poll(async () => { await page.clock.runFor(5_000); return count(server, "GET /b2b/notifications/unread-count"); }, { timeout: 20_000 }).toBeGreaterThan(before);
    expect(server.sockets.slice(1).every((socket) => subscribes(socket).length === 0)).toBe(true);
    // The server accepts again: pusher-js reconnects with a fresh signature for its socket id, and catches up.
    const lists = count(server, "GET /b2b/notifications/unread-count");
    server.refuse = false;
    // pusher-js may try more than one socket; exactly one new connection ends up subscribed and open.
    const resubscribed = () => server.sockets.slice(1).filter((socket) => subscribes(socket).length > 0);
    await expect.poll(async () => { await page.clock.runFor(5_000); return resubscribed().length; }, { timeout: 15_000 }).toBe(1);
    const again = resubscribed()[0];
    expect(again.closed).toBe(false);
    expect(server.sockets.filter((socket) => !socket.closed)).toEqual([again]);
    expect(subscribes(again)).toHaveLength(1);
    expect(subscribes(again)[0].data).toEqual({ channel: channelOf("a"), auth: `test-public-key:signature-for-${again.socketId}` });
    await page.clock.runFor(1_000);
    await expect.poll(() => count(server, "GET /b2b/notifications/unread-count")).toBeGreaterThan(lists);
  });

  test("returning to the tab refetches the list and count once", async ({ page }) => {
    const server = await setup(page);
    await signIn(page, "a");
    await expect.poll(() => server.sockets.length ? subscribes(server.sockets[0]).length : 0).toBe(1);
    await page.locator("header [data-notifications-link]").click();
    await expect(page.locator("[data-notifications-list] > li")).toHaveCount(2);
    const lists = count(server, "GET /b2b/notifications");
    server.items.a.unshift(item(4));
    await page.evaluate(() => { for (let i = 0; i < 3; i++) document.dispatchEvent(new Event("visibilitychange")); });
    await expect(page.locator("[data-notifications-list] > li")).toHaveCount(3);
    expect(count(server, "GET /b2b/notifications")).toBe(lists + 1);
  });

  test("sign-out leaves the channel and closes the socket; the next account gets its own channel, and old hints are ignored", async ({ page }) => {
    await page.clock.install();
    const server = await setup(page);
    await signIn(page, "a");
    await expect.poll(() => server.sockets.length ? subscribes(server.sockets[0]).length : 0).toBe(1);
    const first = server.sockets[0];
    await page.getByRole("button", { name: "Account menu" }).click();
    await page.getByRole("region", { name: "Account menu" }).getByRole("button", { name: "Sign Out" }).click();
    await expect.poll(() => first.closed).toBe(true);
    expect(first.sent.some((frame) => frame.event === "pusher:unsubscribe" && (frame.data as { channel: string }).channel === channelOf("a"))).toBe(true);
    await expect(badge(page)).toHaveCount(0);

    await signIn(page, "b", ACCOUNTS.b.company, true);
    await expect(badge(page)).toHaveText("1");
    await expect.poll(() => server.sockets.length).toBe(2);
    const second = server.sockets[1];
    await expect.poll(() => subscribes(second).length).toBe(1);
    expect(subscribes(second)[0].data.channel).toBe(channelOf("b"));
    expect(server.auth[server.auth.length - 1].headers().authorization).toBe(`Bearer ${ACCOUNTS.b.token}`);
    // A hint for A's channel on B's socket changes nothing for B (after B's own catch-up refetch).
    await page.clock.runFor(1_000);
    await expect(badge(page)).toHaveText("1");
    const lists = count(server, "GET /b2b/notifications/unread-count");
    await hint(second, channelOf("a"));
    await page.clock.runFor(1_000);
    expect(count(server, "GET /b2b/notifications/unread-count")).toBe(lists);
    await expect(badge(page)).toHaveText("1");
  });

  for (const failure of ["refused socket", "403 channel auth"] as const) {
    test(`${failure}: notifications keep working over REST with polling`, async ({ page }) => {
      await page.clock.install();
      const server = await setup(page, failure === "refused socket" ? { refuseSocket: true } : { authStatus: 403 });
      await signIn(page, "a");
      await expect(badge(page)).toHaveText("2");
      const before = count(server, "GET /b2b/notifications/unread-count");
      server.items.a.unshift(item(5));
      await page.clock.runFor(61_000);
      await expect(badge(page)).toHaveText("3");
      expect(count(server, "GET /b2b/notifications/unread-count")).toBeGreaterThan(before);
      await page.locator("header [data-notifications-link]").click();
      await expect(page.locator("[data-notifications-list] > li")).toHaveCount(3);
      await expect(page).toHaveURL(/\/notifications$/);
    });
  }
});
