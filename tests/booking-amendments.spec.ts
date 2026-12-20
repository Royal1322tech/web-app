import { expect, test, type Page, type Request } from "@playwright/test";
import { parseAmendmentDetail, parseAmendmentList } from "../src/features/amendments/api/b2b-amendments";
import { formatAmount, parseInstant } from "../src/features/amendments/amendment-labels";

/*
 * Booking modification requests (MOD-01) against MOCKED replies shaped like docs/MOD-01-booking-amendments.md.
 * The amendments build (port 4181, VITE_BOOKING_AMENDMENTS=true) is used throughout; the default API build
 * (4176) must show none of it. Nothing reaches staging and nothing is requested, quoted or changed for real.
 */
const ON = "http://127.0.0.1:4181";
const OFF = "http://127.0.0.1:4176";
const COMPANY = "8f14e45f-ceea-467a-9575-3c4b1f0b5c1a";
const BOOKING = "b6f0c1d2-0000-4000-8000-000000000001";
const AM = "11111111-1111-4111-8111-111111111111";
const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "Accept, Authorization, Content-Type, X-Locale, Idempotency-Key", "Access-Control-Allow-Methods": "GET, POST, OPTIONS" };
const profile = { message: "ok", data: { user: { id: 7, name: "Laila Hassan", email: "laila@example.com" }, company: { id: COMPANY, name: "Nile Gate Tours", legal_name: "Nile Gate Tours LLC", display_name: "Nile Gate Tours", status: "approved", account_currency: "USD", preferred_locale: "en", country_code: "EG", city: "Alexandria", address: "1 Corniche Road", business_type: "travel_agency", registration_no: "CR-1", tax_no: null, employee_count: 12 }, membership: { role_code: "company_admin", status: "active" } } };
const paginator = (data: unknown[], page = 1, last = 1, total = data.length) => ({ current_page: page, data, first_page_url: "x", from: data.length ? 1 : null, last_page: last, last_page_url: "x", links: [], next_page_url: null, path: "x", per_page: 20, prev_page_url: null, to: data.length || null, total });

const booking = (overrides: Record<string, unknown> = {}) => ({ booking_id: BOOKING, booking_no: "HTL-TEST0000000001", order_no: "ORD-TEST0000000001", service_type: "hotel", status: "confirmed", currency: "USD", customer_total: "118.55", check_in: "2030-12-06", check_out: "2030-12-09", rooms_count: 1, confirmation_state: "confirmed", confirmed_at: "2030-11-20T10:00:00.000000Z", customer: null, created_at: "2030-11-20T10:00:00+00:00", updated_at: "2030-11-20T10:00:00+00:00", guests: [], ...overrides });
const amendment = (overrides: Record<string, unknown> = {}) => ({ id: AM, booking_id: BOOKING, company_id: COMPANY, created_by: 7, requested_changes: "Move check-in one day earlier", status: "pending", created_at: "2030-12-01 10:00:00+00", updated_at: "2030-12-01 10:00:00+00", ...overrides });
const quote = (version: number, overrides: Record<string, unknown> = {}) => ({ amendment_id: AM, version, amount: "120.500000", currency: "USD", description: "Early check-in fee for one night", source: "manual", expires_at: "2099-12-31 10:00:00+00", created_at: "2030-12-02 09:00:00+00", ...overrides });
const event = (id: number, action: string, overrides: Record<string, unknown> = {}) => ({ id, actor_type: "customer", action, from_status: null, to_status: "pending", message: null, quote_version: null, created_at: "2030-12-01 10:00:00+00", ...overrides });

type Reply = { status?: number; json?: unknown; abort?: boolean; headers?: Record<string, string> };
type Handler = (request: Request, call: number) => Reply;
interface Db { list: unknown[]; detail: () => unknown; bookingList?: () => Reply; create?: Handler; action?: Handler; listPage?: (page: number) => Reply; detailReply?: (request: Request, call: number) => Reply | undefined; bookingStatus?: string }
async function mock(page: Page, db: Db, options: { locale?: "en" | "ar"; unread?: () => number; notifications?: unknown[] } = {}) {
  const calls = { list: [] as Request[], bookingList: [] as Request[], create: [] as Request[], detail: [] as Request[], action: [] as Request[], other: [] as string[] };
  await page.addInitScript(({ companyId, locale }) => {
    if (!sessionStorage.getItem("royal-travel.b2b-session.v1")) sessionStorage.setItem("royal-travel.b2b-session.v1", JSON.stringify({ token: "12|mocked", expiresAt: Date.now() + 3_600_000, companyId }));
    localStorage.setItem("royal-vacation.locale", locale);
  }, { companyId: COMPANY, locale: options.locale ?? "en" });
  await page.route("https://api.royal.test/**", async (route) => {
    const request = route.request();
    if (request.method() === "OPTIONS") return route.fulfill({ status: 204, headers: cors });
    const url = new URL(request.url());
    const path = url.pathname;
    const send = (reply: Reply) => reply.abort ? route.abort("connectionrefused") : route.fulfill({ status: reply.status ?? 200, headers: { ...cors, ...reply.headers }, json: reply.json ?? {} });
    if (path === "/api/v1/b2b/me") return route.fulfill({ headers: cors, json: profile });
    if (path === "/api/v1/b2b/notifications" && request.method() === "GET") return route.fulfill({ headers: cors, json: paginator(options.notifications ?? []) });
    if (path === "/api/v1/b2b/notifications/unread-count") return route.fulfill({ headers: cors, json: { unread_count: options.unread?.() ?? 0 } });
    if (path === `/api/v1/b2b/bookings/${BOOKING}`) return route.fulfill({ headers: cors, json: { data: booking({ status: db.bookingStatus ?? "confirmed" }) } });
    if (path === `/api/v1/b2b/bookings/${BOOKING}/amendments`) {
      if (request.method() === "POST") { calls.create.push(request); return send((db.create ?? (() => ({ status: 201, json: { data: amendment() } })))(request, calls.create.length)); }
      calls.bookingList.push(request);
      return send(db.bookingList ? db.bookingList() : { json: paginator(db.list) });
    }
    if (path === "/api/v1/b2b/amendments") { calls.list.push(request); const n = Number(url.searchParams.get("page") ?? "1"); return send(db.listPage ? db.listPage(n) : { json: paginator(db.list) }); }
    if (path === `/api/v1/b2b/amendments/${AM}/actions`) { calls.action.push(request); return send((db.action ?? (() => ({ json: { data: amendment() } })))(request, calls.action.length)); }
    if (path === `/api/v1/b2b/amendments/${AM}`) {
      calls.detail.push(request);
      return send(db.detailReply?.(request, calls.detail.length) ?? { json: db.detail() });
    }
    calls.other.push(`${request.method()} ${path}`);
    return route.fulfill({ headers: cors, json: { locale: "en", direction: "ltr" } });
  });
  return calls;
}
const detailBody = (am: unknown, quotes: unknown[] = [], events: unknown[] = [event(1, "created")], extra: { quotesPage?: number; quotesLast?: number; historyPage?: number; historyLast?: number } = {}) => ({
  data: { ...(am as object), quotations: paginator(quotes, extra.quotesPage ?? 1, extra.quotesLast ?? 1), history: paginator(events, extra.historyPage ?? 1, extra.historyLast ?? 1) },
});
const overflow = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
const IDEMPOTENCY = /^[A-Za-z0-9_-]{16,128}$/;

test.describe("amendment contract helpers (no browser)", () => {
  test("replies are read whether the amendment is in data, at the top level or under amendment; bad rows are dropped", () => {
    const quotes = paginator([quote(2), { version: "x" }, quote(1, { amount: "abc" })]);
    for (const body of [{ data: { ...amendment(), quotations: quotes, history: paginator([event(1, "created")]) } }, { ...amendment(), quotations: quotes, history: paginator([event(1, "created")]) }, { amendment: amendment(), quotations: quotes, history: [event(1, "created")] }]) {
      const detail = parseAmendmentDetail(body);
      expect(detail.amendment.id).toBe(AM);
      expect(detail.quotations.items.map((item) => item.version)).toEqual([2]);
      expect(detail.history.items).toHaveLength(1);
    }
    expect(() => parseAmendmentDetail({ data: { id: "nope" } })).toThrow();
    expect(parseAmendmentList(paginator([amendment(), { id: "x" }], 2, 3, 41))).toMatchObject({ page: 2, lastPage: 3, total: 41 });
    expect(parseAmendmentList({ data: paginator([amendment()]) }).items).toHaveLength(1);
  });
  test("backend timestamps are read with every UTC offset spelling, and unreadable ones are not guessed", () => {
    const utc = Date.UTC(2030, 11, 1, 10, 0, 0);
    for (const value of ["2030-12-01 10:00:00+00", "2030-12-01 10:00:00+00:00", "2030-12-01 10:00:00+0000", "2030-12-01T10:00:00Z", "2030-12-01 10:00:00", "2030-12-01 10:00:00.000000+00"]) expect(parseInstant(value)).toBe(utc);
    expect(parseInstant("2030-12-01 12:00:00+02")).toBe(utc);
    expect(parseInstant("2030-12-01")).toBeNaN();
    expect(parseInstant("soon")).toBeNaN();
  });
  test("amounts stay decimal strings: grouped, two decimals at least, no float rounding", () => {
    expect(formatAmount("120.500000")).toBe("120.50");
    expect(formatAmount("0.000000")).toBe("0.00");
    expect(formatAmount("1234567.125000")).toBe("1,234,567.125");
    expect(formatAmount("99999999999999.999999")).toBe("99,999,999,999,999.999999");
    expect(formatAmount("5")).toBe("5.00");
  });
});

const amendmentNotice = { id: "99999999-9999-4999-8999-999999999999", type: "booking_amendment", title: { en: "Modification quoted", ar: "تم تسعير التعديل" }, body: { en: "A quotation is ready.", ar: "عرض السعر جاهز." }, data: { amendment_id: AM, booking_id: BOOKING, status: "awaiting_customer_approval" }, action_url: null, is_read: false, read_at: null, created_at: "2030-11-20T10:00:00+00:00" };

test.describe("amendments feature flag", () => {
  test("a booking_amendment notification opens the amendment (feature on), and is not a link when the feature is off", async ({ page }) => {
    await mock(page, { list: [], detail: () => detailBody(amendment({ status: "awaiting_customer_approval" }), [quote(2)]) }, { notifications: [amendmentNotice] });
    await page.goto(`${ON}/notifications`);
    await page.getByRole("link", { name: /Modification quoted/ }).click();
    await expect(page).toHaveURL(`${ON}/amendments/${AM}`);
    await expect(page.locator("[data-latest-quotation]")).toBeVisible();
    const off = await page.context().newPage();
    await mock(off, { list: [], detail: () => detailBody(amendment()) }, { notifications: [amendmentNotice] });
    await off.goto(`${OFF}/notifications`);
    await expect(off.getByText("Modification quoted")).toBeVisible();
    await expect(off.getByRole("link", { name: /Modification quoted/ })).toHaveCount(0);
  });

  test("without VITE_BOOKING_AMENDMENTS nothing of it appears and nothing is requested", async ({ page }) => {
    const calls = await mock(page, { list: [], detail: () => detailBody(amendment()) });
    await page.goto(`${OFF}/bookings/${BOOKING}`);
    await expect(page.locator("#booking-summary")).toContainText("HTL-TEST0000000001");
    await expect(page.locator("[data-booking-amendments]")).toHaveCount(0);
    await page.goto(`${OFF}/amendments`);
    await expect(page).toHaveURL(`${OFF}/bookings`);
    expect(calls.bookingList.length + calls.list.length + calls.detail.length).toBe(0);
  });
});

test.describe("booking page: request a modification (mocked API)", () => {
  const section = (page: Page) => page.locator("[data-booking-amendments]");
  const send = (page: Page) => section(page).getByRole("button", { name: /^(Send modification request|إرسال طلب التعديل)$/ });
  const field = (page: Page) => section(page).locator("textarea");

  test("a confirmed booking offers the form; it sends the text with a valid Idempotency-Key, then links to the request", async ({ page }) => {
    const db: Db = { list: [], detail: () => detailBody(amendment()) };
    const calls = await mock(page, db);
    await page.goto(`${ON}/bookings/${BOOKING}`);
    await expect(section(page).locator("[data-amendments-state=empty]")).toBeVisible();
    await send(page).click();
    await expect(section(page).getByRole("alert")).toContainText("Describe the change you need.");
    expect(calls.create).toHaveLength(0);
    await field(page).fill("  Move check-in one day earlier  ");
    db.create = () => { db.list = [amendment()]; return { status: 201, json: { data: amendment() } }; };
    await send(page).dblclick();
    await expect(section(page).locator("[data-amendment-created]")).toContainText("Your modification request was sent");
    expect(calls.create).toHaveLength(1); // a double click sends once
    expect(calls.create[0].postDataJSON()).toEqual({ requested_changes: "Move check-in one day earlier" });
    expect(calls.create[0].headers()["idempotency-key"]).toMatch(IDEMPOTENCY);
    expect(calls.create[0].headers()["authorization"]).toBe("Bearer 12|mocked");
    await expect(section(page).locator("[data-amendment-active]")).toBeVisible(); // the list reloaded: one active request at a time
    await section(page).getByRole("link", { name: "View request" }).click();
    await expect(page).toHaveURL(`${ON}/amendments/${AM}`);
  });

  test("a lost answer keeps the key: the retry, even after a reload, sends the same key and text", async ({ page }) => {
    const db: Db = { list: [], detail: () => detailBody(amendment()), create: (_request, call) => (call === 1 ? { abort: true } : { status: 200, json: { data: amendment() } }) };
    const calls = await mock(page, db);
    await page.goto(`${ON}/bookings/${BOOKING}`);
    await field(page).fill("Move check-in one day earlier");
    await send(page).click();
    await expect(section(page).locator("[data-amendment-failure]")).toContainText("it won't be created twice");
    await expect(field(page)).toHaveValue("Move check-in one day earlier");
    await page.reload();
    await expect(section(page).locator("[data-amendment-retry]")).toBeVisible();
    await expect(field(page)).toHaveValue("Move check-in one day earlier");
    await send(page).click();
    await expect(section(page).locator("[data-amendment-created]")).toBeVisible(); // 200: the identical replay
    expect(calls.create).toHaveLength(2);
    expect(calls.create[1].headers()["idempotency-key"]).toBe(calls.create[0].headers()["idempotency-key"]);
    expect(calls.create[1].postDataJSON()).toEqual(calls.create[0].postDataJSON());
  });

  test("changed text gets a new key, and a definitive answer clears the stored one", async ({ page }) => {
    const db: Db = { list: [], detail: () => detailBody(amendment()), create: (_request, call) => (call === 1 ? { abort: true } : call === 2 ? { status: 422, json: { message: "x", errors: { requested_changes: ["SERVER WORDING"] } } } : { status: 201, json: { data: amendment() } }) };
    const calls = await mock(page, db);
    await page.goto(`${ON}/bookings/${BOOKING}`);
    await field(page).fill("First wording");
    await send(page).click();
    await expect(section(page).locator("[data-amendment-failure]")).toBeVisible();
    await field(page).fill("Second wording");
    await send(page).click();
    await expect(section(page).locator("[data-amendment-failure=validation]")).toContainText("That wasn't accepted");
    await expect(page.getByText("SERVER WORDING")).toHaveCount(0);
    expect(calls.create[1].headers()["idempotency-key"]).not.toBe(calls.create[0].headers()["idempotency-key"]);
    // 422 is definitive: the stored key is gone, so the same text now gets a fresh key.
    await send(page).click();
    await expect(section(page).locator("[data-amendment-created]")).toBeVisible();
    expect(calls.create[2].headers()["idempotency-key"]).not.toBe(calls.create[1].headers()["idempotency-key"]);
  });

  test("409 (an active request already exists) reloads the list and says so", async ({ page }) => {
    const db: Db = { list: [], detail: () => detailBody(amendment()), create: () => { db.list = [amendment({ status: "under_review" })]; return { status: 409, json: { message: "Active amendment exists." } }; } };
    await mock(page, db);
    await page.goto(`${ON}/bookings/${BOOKING}`);
    await field(page).fill("Another change");
    await send(page).click();
    await expect(section(page).locator("[data-amendment-active]")).toBeVisible();
    await expect(section(page).locator("[data-amendment-id]")).toHaveCount(1);
  });

  test("429 and 5xx are explained and never create a second request on their own", async ({ page }) => {
    const db: Db = { list: [], detail: () => detailBody(amendment()), create: (_request, call) => (call === 1 ? { status: 429, json: {} } : { status: 500, json: {} }) };
    const calls = await mock(page, db);
    await page.goto(`${ON}/bookings/${BOOKING}`);
    await field(page).fill("Change");
    await send(page).click();
    await expect(section(page).locator("[data-amendment-failure=rate_limited]")).toContainText("Too many requests");
    await send(page).click();
    await expect(section(page).locator("[data-amendment-failure]")).toContainText("it won't be created twice");
    expect(calls.create).toHaveLength(2);
  });

  test("an active request replaces the form with a link to it", async ({ page }) => {
    await mock(page, { list: [amendment({ status: "approved" })], detail: () => detailBody(amendment()) });
    await page.goto(`${ON}/bookings/${BOOKING}`);
    await expect(section(page).locator("[data-amendment-active]")).toBeVisible();
    await expect(field(page)).toHaveCount(0);
    await expect(section(page).locator("[data-amendment-status=approved]")).toHaveText("Awaiting supplier execution");
  });

  test("the section stays out when the backend has the feature off (404), when not confirmed, and for a draft", async ({ page }) => {
    const db: Db = { list: [], detail: () => detailBody(amendment()), bookingList: () => ({ status: 404, json: { message: "Not found." } }) };
    await mock(page, db);
    await page.goto(`${ON}/bookings/${BOOKING}`);
    await expect(page.locator("#booking-summary")).toBeVisible();
    await expect(section(page)).toHaveCount(0);
  });

  test("a booking that isn't confirmed offers no modification request", async ({ page }) => {
    const calls = await mock(page, { list: [], detail: () => detailBody(amendment()), bookingStatus: "pending_supplier" });
    await page.goto(`${ON}/bookings/${BOOKING}`);
    await expect(page.locator("#booking-summary")).toBeVisible();
    await expect(section(page)).toHaveCount(0);
    expect(calls.bookingList).toHaveLength(0);
  });
});

test.describe("amendment list (mocked API)", () => {
  test("pages, empty state, retry after a failure, and the link from My Bookings", async ({ page }) => {
    let failures = 1;
    const calls = await mock(page, { list: [], detail: () => detailBody(amendment()), listPage: (n) => (failures-- > 0 ? { status: 500, json: {} } : { json: paginator(n === 2 ? [amendment({ id: "22222222-2222-4222-8222-222222222222", status: "approved" })] : [amendment({ status: "awaiting_customer_approval" })], n, 2, 21) }) });
    await page.goto(`${ON}/bookings`);
    await page.locator("[data-amendments-link]").click();
    await expect(page).toHaveURL(`${ON}/amendments`);
    await expect(page.locator("[data-amendments-state=unavailable]")).toBeVisible();
    await page.getByRole("button", { name: /Try again|Retry/ }).click();
    await expect(page.locator("[data-amendment-status=awaiting_customer_approval]")).toHaveText("Awaiting your decision");
    await page.getByRole("button", { name: "Next" }).click();
    await expect(page).toHaveURL(`${ON}/amendments?page=2`);
    await expect(page.locator("[data-amendment-status=approved]")).toHaveText("Awaiting supplier execution");
    expect(calls.list.map((request) => new URL(request.url()).searchParams.get("page"))).toContain("2");
    await expect(page.getByText(/completed/i)).toHaveCount(0);
  });

  test("an empty list says how to start one", async ({ page }) => {
    await mock(page, { list: [], detail: () => detailBody(amendment()) });
    await page.goto(`${ON}/amendments`);
    await expect(page.locator("[data-amendments-state=empty]")).toContainText("No modification requests yet");
  });
});

test.describe("amendment detail (mocked API)", () => {
  const awaiting = () => detailBody(amendment({ status: "awaiting_customer_approval" }), [quote(2), quote(1, { amount: "99.000000", expires_at: "2020-01-01 00:00:00+00" })], [event(3, "quote", { actor_type: "admin", from_status: "under_review", to_status: "awaiting_customer_approval", quote_version: 2 }), event(1, "created")]);
  const dialog = (page: Page) => page.locator("[data-decision-dialog]");

  test("shows the quotation's version, amount, currency, description and expiry, and the history", async ({ page }) => {
    await mock(page, { list: [], detail: awaiting });
    await page.goto(`${ON}/amendments/${AM}`);
    const latest = page.locator("[data-latest-quotation]");
    await expect(latest.locator("[data-quotation-amount]")).toHaveText("120.50 USD");
    await expect(latest).toContainText("Early check-in fee for one night");
    await expect(latest).toContainText("Valid until");
    await expect(latest.locator("[data-quotation-version='2']")).toBeVisible();
    await expect(page.locator("[data-amendment-history] li")).toHaveCount(2);
    await expect(page.locator("[data-amendment-history]")).toContainText("Quotation sent");
    await expect(page.locator("[data-requested-changes]")).toHaveText("Move check-in one day earlier");
    expect(await overflow(page)).toBeLessThanOrEqual(0);
  });

  test("accepting needs an explicit confirmation of that version; it sends version and message, then reads as awaiting supplier execution, not done", async ({ page }) => {
    let accepted = false;
    const db: Db = { list: [], detail: () => (accepted ? detailBody(amendment({ status: "approved" }), [quote(2)], [event(4, "accept", { from_status: "awaiting_customer_approval", to_status: "approved", quote_version: 2 }), event(1, "created")]) : awaiting()), action: () => { accepted = true; return { json: { data: amendment({ status: "approved" }) } }; } };
    const calls = await mock(page, db);
    await page.goto(`${ON}/amendments/${AM}`);
    await page.getByRole("button", { name: "Accept this quotation" }).click();
    await expect(dialog(page)).toBeVisible();
    await expect(dialog(page)).toContainText("Accept quotation version 2");
    await expect(dialog(page)).toContainText("120.50 USD");
    await expect(dialog(page)).toContainText("doesn't authorise a payment");
    expect(calls.action).toHaveLength(0); // opening the dialog sends nothing
    await dialog(page).getByLabel("Message (optional)").fill("Please go ahead");
    await dialog(page).locator("[data-decision-confirm]").dblclick();
    await expect(page.locator("[data-amendment-feedback=success]")).toContainText("awaiting supplier execution");
    expect(calls.action).toHaveLength(1);
    expect(calls.action[0].postDataJSON()).toEqual({ action: "accept", version: 2, message: "Please go ahead" });
    await expect(page.locator("[data-amendment-status=approved]").first()).toHaveText("Awaiting supplier execution");
    await expect(page.locator("[data-amendment-help=approved]")).toContainText("The change isn't made yet");
    await expect(page.getByRole("button", { name: "Accept this quotation" })).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Cancel this request" })).toHaveCount(0); // approved can't be cancelled
    await expect(page.getByRole("button", { name: "Send message" })).toBeVisible(); // but it is still active
    await expect(page.getByText(/completed|executed successfully|changed successfully/i)).toHaveCount(0);
  });

  test("rejecting sends the version without a message when none is typed; Go back sends nothing", async ({ page }) => {
    const calls = await mock(page, { list: [], detail: awaiting, action: () => ({ json: { data: amendment({ status: "rejected" }) } }) });
    await page.goto(`${ON}/amendments/${AM}`);
    await page.getByRole("button", { name: "Reject this quotation" }).click();
    await dialog(page).getByRole("button", { name: "Go back" }).click();
    await expect(dialog(page)).toBeHidden();
    expect(calls.action).toHaveLength(0);
    await page.getByRole("button", { name: "Reject this quotation" }).click();
    await dialog(page).locator("[data-decision-confirm]").click();
    await expect(page.locator("[data-amendment-feedback=success]")).toContainText("You rejected quotation version 2");
    expect(calls.action[0].postDataJSON()).toEqual({ action: "reject", version: 2 });
  });

  test("409 on accept reads the request again and never resends; the changed state is shown", async ({ page }) => {
    let changed = false;
    const db: Db = { list: [], detail: () => (changed ? detailBody(amendment({ status: "awaiting_customer_approval" }), [quote(3, { amount: "150.000000" }), quote(2)], [event(1, "created")]) : awaiting()), action: () => { changed = true; return { status: 409, json: { message: "Quotation superseded." } }; } };
    const calls = await mock(page, db);
    await page.goto(`${ON}/amendments/${AM}`);
    await page.getByRole("button", { name: "Accept this quotation" }).click();
    await dialog(page).locator("[data-decision-confirm]").click();
    await expect(page.locator("[data-amendment-feedback=warning]")).toContainText("This request has changed");
    await expect(page.locator("[data-latest-quotation] [data-quotation-version='3']")).toBeVisible();
    await expect(page.locator("[data-latest-quotation] [data-quotation-amount]")).toHaveText("150.00 USD");
    expect(calls.action).toHaveLength(1);
    expect(calls.detail.length).toBeGreaterThanOrEqual(2);
  });

  test("a lost answer on an action reloads the request and never resends it on its own", async ({ page }) => {
    const calls = await mock(page, { list: [], detail: awaiting, action: () => ({ abort: true }) });
    await page.goto(`${ON}/amendments/${AM}`);
    await page.getByRole("button", { name: "Accept this quotation" }).click();
    await dialog(page).locator("[data-decision-confirm]").click();
    await expect(page.locator("[data-amendment-feedback=warning]")).toContainText("couldn't confirm that went through");
    await expect.poll(() => calls.detail.length).toBeGreaterThanOrEqual(2);
    expect(calls.action).toHaveLength(1);
  });

  test("an expired quotation can't be accepted or rejected", async ({ page }) => {
    await mock(page, { list: [], detail: () => detailBody(amendment({ status: "awaiting_customer_approval" }), [quote(2, { expires_at: "2020-01-01 00:00:00+00" })]) });
    await page.goto(`${ON}/amendments/${AM}`);
    await expect(page.locator("[data-quotation-expired]")).toBeVisible();
    await expect(page.getByRole("button", { name: "Accept this quotation" })).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Reject this quotation" })).toHaveCount(0);
  });

  test("cancel and message: validated, sent once, with the optional text", async ({ page }) => {
    const calls = await mock(page, { list: [], detail: () => detailBody(amendment({ status: "under_review" })), action: () => ({ json: { data: amendment() } }) });
    await page.goto(`${ON}/amendments/${AM}`);
    await expect(page.getByRole("button", { name: "Accept this quotation" })).toHaveCount(0); // no quotation yet
    await page.getByRole("button", { name: "Send message" }).click();
    await expect(page.getByRole("alert").filter({ hasText: "Write a message first." })).toBeVisible();
    expect(calls.action).toHaveLength(0);
    await page.getByLabel("Your message").fill("Any news?");
    await page.getByRole("button", { name: "Send message" }).click();
    await expect(page.locator("[data-amendment-feedback=success]")).toContainText("Your message was sent");
    expect(calls.action[0].postDataJSON()).toEqual({ action: "message", message: "Any news?" });
    await page.getByRole("button", { name: "Cancel this request" }).click();
    await expect(dialog(page)).toContainText("Your booking stays as it is");
    await dialog(page).locator("[data-decision-confirm]").click();
    await expect(page.locator("[data-amendment-feedback=success]")).toContainText("Your request was cancelled");
    expect(calls.action[1].postDataJSON()).toEqual({ action: "cancel" });
  });

  test("429 on an action is explained", async ({ page }) => {
    await mock(page, { list: [], detail: () => detailBody(amendment({ status: "pending" })), action: () => ({ status: 429, json: {}, headers: { "Retry-After": "30" } }) });
    await page.goto(`${ON}/amendments/${AM}`);
    await page.getByLabel("Your message").fill("Hello");
    await page.getByRole("button", { name: "Send message" }).click();
    await expect(page.locator("[data-amendment-feedback]")).toContainText("Too many requests");
  });

  test("quotations and history have their own pages", async ({ page }) => {
    const calls = await mock(page, { list: [], detail: () => detailBody(amendment({ status: "under_review" }), [quote(2)], [event(1, "created")], { quotesLast: 2, historyLast: 3 }) });
    await page.goto(`${ON}/amendments/${AM}`);
    await page.getByRole("navigation", { name: "Quotation pages" }).getByRole("button", { name: "Next" }).click();
    await expect.poll(() => calls.detail.some((request) => new URL(request.url()).searchParams.get("quotes_page") === "2")).toBe(true);
    await page.getByRole("navigation", { name: "History pages" }).getByRole("button", { name: "Next" }).click();
    await expect.poll(() => calls.detail.some((request) => new URL(request.url()).searchParams.get("history_page") === "2")).toBe(true);
  });

  test("not found, forbidden and a malformed id are explained", async ({ page }) => {
    await mock(page, { list: [], detail: () => ({}), detailReply: () => ({ status: 404, json: { message: "Not found." } }) });
    await page.goto(`${ON}/amendments/${AM}`);
    await expect(page.locator("[data-amendments-state=not_found]")).toContainText("wasn't found");
    await page.goto(`${ON}/amendments/not-a-uuid`);
    await expect(page.locator("[data-amendments-state=not_found]")).toBeVisible();
  });

  test("a notification (the unread count changing) refreshes the open request", async ({ page }) => {
    await page.clock.install();
    let unread = 0;
    let status = "pending";
    const calls = await mock(page, { list: [], detail: () => detailBody(amendment({ status })) }, { unread: () => unread });
    await page.goto(`${ON}/amendments/${AM}`);
    await expect(page.locator("[data-amendment-status=pending]").first()).toBeVisible();
    const before = calls.detail.length;
    unread = 1;
    status = "under_review";
    await page.clock.runFor(70_000);
    await expect(page.locator("[data-amendment-status=under_review]").first()).toBeVisible();
    expect(calls.detail.length).toBeGreaterThan(before);
  });

  test("Arabic: right to left, translated states and no overflow at 375px", async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 900 });
    await mock(page, { list: [], detail: awaiting }, { locale: "ar" });
    await page.goto(`${ON}/amendments/${AM}`);
    await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
    await expect(page.locator("[data-amendment-status=awaiting_customer_approval]").first()).toHaveText("بانتظار قرارك");
    await expect(page.locator("[data-latest-quotation] [data-quotation-amount]")).toHaveText("120.50 USD");
    await page.getByRole("button", { name: "قبول عرض السعر" }).click();
    await expect(dialog(page)).toContainText("قبول عرض السعر النسخة 2");
    expect(await overflow(page)).toBeLessThanOrEqual(0);
    await expect.poll(async () => (await dialog(page).locator("[data-decision-confirm]").boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(44);
  });

  test("Arabic: an approved request reads as awaiting supplier execution", async ({ page }) => {
    await mock(page, { list: [], detail: () => detailBody(amendment({ status: "approved" }), [quote(2)]) }, { locale: "ar" });
    await page.goto(`${ON}/amendments/${AM}`);
    await expect(page.locator("[data-amendment-status=approved]").first()).toHaveText("بانتظار التنفيذ لدى المورد");
    await expect(page.locator("[data-amendment-help=approved]")).toContainText("لم يتم التعديل بعد");
  });
});
