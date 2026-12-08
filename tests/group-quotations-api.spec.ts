import { expect, test, type Page, type Request } from "@playwright/test";
import { groupQuotationFormSchema, groupQuotationPayload } from "../src/features/group-requests/group-quotations-api";
import type { GroupFormValues } from "../src/features/group-requests/group-request-types";
import { fillGroupTrip } from "./helpers/group-quotation";

const APP = "http://127.0.0.1:4176";
const COMPANY = "8f14e45f-ceea-467a-9575-3c4b1f0b5c1a";
const ID = "a0000000-0000-4000-8000-000000000001";
const ID2 = "a0000000-0000-4000-8000-000000000002";
const endpoint = "/api/v1/b2b/group-quotations";
const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "Accept, Authorization, Content-Type, X-Locale", "Access-Control-Allow-Methods": "GET, POST, OPTIONS" };
const record = { id: ID, request_no: "GQ-SERVER-001", status: "new", destination: "Luxor", travel_start_date: "2030-11-20", travel_end_date: "2030-11-20", passengers: 10000, rooms_needed: 0, requested_services: "Hotels and transportation", name: "Laila Hassan", email: "laila@example.com", agency_company: "Nile Gate Tours", subject: "Group quotation request", message: "Travel requirements", created_at: "2026-11-30T10:00:00Z", updated_at: "2026-11-30T11:00:00Z" };
const profile = { data: { user: { id: 7, name: record.name, email: record.email }, company: { id: COMPANY, name: record.agency_company, status: "approved" }, membership: { role_code: "company_admin", status: "active" } } };
type Reply = { status?: number; json?: unknown; abort?: boolean; delay?: Promise<void> };
async function mockApi(page: Page, handle: (request: Request) => Reply = () => ({ json: { success: true, data: record } }), locale = "en") {
  const calls: Request[] = [];
  const unexpected: string[] = [];
  await page.addInitScript(({ companyId, locale }) => {
    if (!sessionStorage.getItem("royal-travel.b2b-session.v1")) sessionStorage.setItem("royal-travel.b2b-session.v1", JSON.stringify({ token: "mock-group-session", expiresAt: Date.now() + 3600000, companyId }));
    localStorage.setItem("royal-vacation.locale", locale);
  }, { companyId: COMPANY, locale });
  await page.route("https://api.royal.test/**", async route => {
    const request = route.request();
    if (request.method() === "OPTIONS") return route.fulfill({ status: 204, headers: cors });
    const path = new URL(request.url()).pathname;
    if (path === "/api/v1/b2b/me") return route.fulfill({ headers: cors, json: profile });
    // Signed in, the header polls the unread notification count.
    if (path === "/api/v1/b2b/notifications/unread-count") return route.fulfill({ headers: cors, json: { unread_count: 0 } });
    if (path === "/api/v1/foundation-check") return route.fulfill({ headers: cors, json: { locale, direction: locale === "ar" ? "rtl" : "ltr" } });
    if (!path.startsWith(endpoint)) { unexpected.push(`${request.method()} ${path}`); return route.fulfill({ status: 500, headers: cors, json: {} }); }
    calls.push(request);
    const reply = handle(request);
    if (reply.delay) await reply.delay;
    if (reply.abort) return route.abort("connectionfailed");
    return route.fulfill({ status: reply.status ?? 200, headers: cors, json: reply.json ?? {} });
  });
  return { calls, unexpected };
}
const values: GroupFormValues = { name: "Laila Hassan", email: "laila@example.com", agency: "Nile Gate Tours", subject: "Group quotation request", message: "Travel requirements", destination: "Luxor", start: "2030-11-20", end: "2030-11-20", passengers: "10000", rooms: "0", service: "both", phone: "", phoneCountry: "" };
const schema = () => groupQuotationFormSchema(en => en);
const submitButton = (page: Page) => page.locator('.wizard-actions button[type="submit"]');
async function ready(page: Page) {
  await page.goto(`${APP}/group-quotation`);
  await fillGroupTrip(page, { destination: values.destination, passengers: values.passengers, start: values.start, end: values.end });
  await expect(page.locator("#enquiry-name")).toHaveValue(values.name);
  await expect(page.locator("#enquiry-email")).toHaveValue(values.email);
  await expect(page.locator("#enquiry-agency")).toHaveValue(values.agency);
  await page.locator("#enquiry-message").fill(values.message);
  await page.getByRole("button", { name: "Next step", exact: true }).click();
  await expect(submitButton(page)).toBeVisible();
}

test.describe("group quotation contract", () => {
  test("exact payload, services as strings, zero rooms, same-day dates and maximum counts", () => {
    expect(schema().safeParse(values).success).toBe(true);
    expect(schema().safeParse({ ...values, rooms: "10000" }).success).toBe(true);
    expect(groupQuotationPayload(values)).toEqual({ destination: "Luxor", travel_start_date: values.start, travel_end_date: values.end, passengers: 10000, rooms_needed: 0, requested_services: "Hotels and transportation", name: values.name, email: values.email, agency_company: values.agency, subject: values.subject, message: values.message });
    for (const [service, expected] of [["hotels", "Hotels"], ["transport", "Transportation"]] as const) expect(groupQuotationPayload({ ...values, service }).requested_services).toBe(expected);
  });
  for (const field of ["destination", "start", "end", "passengers", "rooms", "name", "email", "agency", "subject", "message"] as const) test(`${field} is required`, () => {
    expect(schema().safeParse({ ...values, [field]: "" }).success).toBe(false);
  });
  for (const field of ["destination", "name", "agency", "subject", "message"] as const) test(`${field} accepts its documented maximum`, () => {
    const max = field === "message" ? 10000 : 255;
    expect(schema().safeParse({ ...values, [field]: "x".repeat(max) }).success).toBe(true);
    expect(schema().safeParse({ ...values, [field]: "x".repeat(max + 1) }).success).toBe(false);
  });
  test("invalid email, dates, fractional and out-of-range counts are rejected", () => {
    for (const change of [{ email: "invalid" }, { email: `${"a".repeat(250)}@x.test` }, { start: "2020-01-01" }, { start: "2030-02-30" }, { end: "2030-11-19" }, { passengers: "0" }, { passengers: "10001" }, { passengers: "1.5" }, { rooms: "-1" }, { rooms: "10001" }, { rooms: "0.5" }]) expect(schema().safeParse({ ...values, ...change }).success).toBe(false);
  });
});

test("real response reference, one POST during double submission, UUID details and refreshed list", async ({ page }) => {
  let release!: () => void;
  const gate = new Promise<void>(resolve => { release = resolve; });
  const { calls, unexpected } = await mockApi(page, request => request.method() === "POST"
    ? { status: 201, delay: gate, json: { success: true, data: { id: ID, request_no: record.request_no, status: "new" } } }
    : { json: { success: true, data: { current_page: 1, last_page: 1, per_page: 20, total: 1, data: [record] } } });
  await ready(page);
  await submitButton(page).dblclick();
  await expect(submitButton(page)).toBeDisabled();
  expect(calls).toHaveLength(1);
  expect(calls[0].postDataJSON()).toEqual(groupQuotationPayload(values));
  expect(calls[0].headers().authorization).toBe("Bearer mock-group-session");
  release();
  await expect(page.locator(".group-result h2")).toHaveText("Your group request is submitted");
  await expect(page.locator(".group-result__reference strong")).toHaveText(record.request_no);
  await expect(page.getByRole("link", { name: "View request details" })).toHaveAttribute("href", `/group-requests/${ID}`);
  await page.getByRole("link", { name: "View My Requests" }).click();
  await expect(page.locator("tbody tr")).toHaveCount(1);
  await expect(page.locator("tbody tr")).toContainText(record.request_no);
  await expect(page.getByRole("link", { name: `View ${record.request_no}` })).toBeInViewport();
  expect(calls.filter(request => request.method() === "GET")).toHaveLength(1);
  expect(unexpected).toEqual([]);
});

for (const [backend, frontend, step] of [["destination", "destination", "Trip Details"], ["email", "email", "Group & Contact"], ["requested_services", "service", "Trip Details"]] as const) test(`422 ${backend} errors return to the field without losing values`, async ({ page }) => {
  const { calls } = await mockApi(page, () => ({ status: 422, json: { errors: { [backend]: ["Backend field error"] } } }));
  await ready(page); await submitButton(page).click();
  await expect(page.locator(".wizard-step:not([hidden]) h2")).toContainText(step);
  await expect(page.locator(".wizard-step:not([hidden]) .field-error")).toContainText("This value wasn't accepted");
  expect(await page.locator("#enquiry-message").inputValue()).toBe(values.message);
  if (frontend !== "service") await expect(page.locator(`#enquiry-${frontend}`)).toHaveAttribute("aria-invalid", "true");
  expect(calls).toHaveLength(1);
});
for (const status of [403, 429, 500, "network", "malformed"] as const) test(`submission ${status} is never retried automatically`, async ({ page }) => {
  const { calls } = await mockApi(page, () => status === "network" ? { abort: true } : { status: typeof status === "number" ? status : 201, json: {} });
  await ready(page); await submitButton(page).click();
  await expect(page.getByRole("alert")).toBeVisible();
  const ambiguous = status === 500 || status === "network" || status === "malformed";
  if (ambiguous) { await expect(page.getByRole("alert")).toContainText("Submission could not be confirmed"); await expect(submitButton(page)).toBeDisabled(); }
  else await expect(submitButton(page)).toBeEnabled();
  await expect(page.locator("#enquiry-message")).toHaveValue(values.message);
  expect(calls).toHaveLength(1);
});

test("401 uses the existing session expiry flow", async ({ page }) => {
  await mockApi(page, () => ({ status: 401 }));
  await page.goto(`${APP}/group-requests`);
  await expect(page).toHaveURL(/\/login$/);
  await expect(page.getByText("Your session has ended. Please sign in again.", { exact: true })).toBeVisible();
  expect(await page.evaluate(() => sessionStorage.getItem("royal-travel.b2b-session.v1"))).toBeNull();
});

test("server pagination, UUID navigation, direct details and refresh are read-only", async ({ page }) => {
  const { calls, unexpected } = await mockApi(page, request => {
    const url = new URL(request.url());
    if (url.pathname === `${endpoint}/${ID}`) return { json: { success: true, data: record } };
    const current = Number(url.searchParams.get("page"));
    return { json: { success: true, data: { current_page: current, last_page: 2, per_page: 1, total: 2, data: [{ ...record, id: current === 1 ? ID2 : ID, request_no: `GQ-PAGE-${current}` }] } } };
  });
  await page.goto(`${APP}/group-requests`);
  await expect(page.locator("tbody tr")).toHaveCount(1);
  await expect(page.locator("tbody tr")).toContainText("GQ-PAGE-1");
  await page.getByRole("button", { name: "Next", exact: true }).click();
  await expect(page.locator("tbody tr")).toContainText("GQ-PAGE-2");
  await expect(page.getByRole("button", { name: "Next", exact: true })).toBeDisabled();
  await page.getByRole("link", { name: "View GQ-PAGE-2" }).click();
  await expect(page).toHaveURL(`${APP}/group-requests/${ID}`);
  await expect(page.locator(".group-detail")).toContainText(record.message);
  await expect(page.locator(".group-detail")).not.toContainText(COMPANY);
  await page.reload();
  await expect(page.locator(".group-detail__head")).toContainText(record.request_no);
  const rooms = page.locator(".group-detail dl > div").filter({ has: page.locator("dt", { hasText: "Rooms needed" }) });
  await expect(rooms.locator("dd")).toHaveText("0");
  expect(calls.every(request => request.method() === "GET")).toBe(true);
  expect(calls.filter(request => new URL(request.url()).pathname.endsWith(ID))).toHaveLength(2);
  expect(unexpected).toEqual([]);
});
for (const status of [403, 404, 429, 500, "network"] as const) test(`details ${status} displays a safe error and supports read retry`, async ({ page }) => {
  let failing = true;
  const { calls } = await mockApi(page, () => failing ? status === "network" ? { abort: true } : { status } : { json: { success: true, data: record } });
  await page.goto(`${APP}/group-requests/${ID}`);
  await expect(page.getByRole("heading", { name: "Request unavailable" })).toBeVisible();
  failing = false;
  await page.getByRole("button", { name: "Try Again" }).click();
  await expect(page.locator(".group-detail")).toBeVisible();
  expect(calls).toHaveLength(2);
});
test("empty list uses server results without sample records", async ({ page }) => {
  await mockApi(page, () => ({ json: { success: true, data: { current_page: 1, last_page: 1, per_page: 20, total: 0, data: [] } } }));
  await page.goto(`${APP}/group-requests`);
  await expect(page.getByRole("heading", { name: "No group requests yet" })).toBeVisible();
  await expect(page.locator("tbody tr")).toHaveCount(0);
});

for (const locale of ["en", "ar"] as const) test(`${locale}: statuses, all pages and fields fit desktop, tablet and mobile`, async ({ page }, testInfo) => {
  const statuses = ["new", "in_review", "quotation_sent", "accepted", "rejected", "completed", "cancelled", "future_status"];
  await mockApi(page, request => ({ json: { success: true, data: new URL(request.url()).pathname === endpoint ? { current_page: 1, last_page: 1, per_page: 20, total: 8, data: statuses.map((status, i) => ({ ...record, id: `a0000000-0000-4000-8000-00000000000${i + 1}`, status })) } : record } }), locale);
  for (const width of [1440, 820, 390]) {
    await page.setViewportSize({ width, height: 1000 });
    for (const [path, selector] of [["/group-quotation", ".group-wizard"], ["/group-requests", ".group-table"], [`/group-requests/${ID}`, ".group-detail"]]) {
      await page.goto(APP + path); await expect(page.locator(selector)).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1);
      await page.screenshot({ path: testInfo.outputPath(`${locale}-${width}-${selector.slice(1)}.png`), fullPage: true });
      if (path === "/group-requests") {
        await expect(page.locator(".group-status")).toHaveText(locale === "en" ? ["New", "In Review", "Quotation Sent", "Accepted", "Rejected", "Completed", "Cancelled", "Unknown status"] : ["جديد", "قيد المراجعة", "تم إرسال عرض السعر", "مقبول", "مرفوض", "مكتمل", "ملغي", "حالة غير معروفة"]);
      }
      await expect(page.locator("html")).toHaveAttribute("dir", locale === "ar" ? "rtl" : "ltr");
    }
  }
});

test("requests from a previous user cannot appear in a new session", async ({ page }) => {
  let secondSession = false;
  const { calls } = await mockApi(page, () => ({ json: { success: true, data: { current_page: 1, last_page: 1, per_page: 20, total: secondSession ? 0 : 1, data: secondSession ? [] : [record] } } }));
  await page.goto(`${APP}/group-requests`);
  await expect(page.locator("tbody tr")).toContainText(record.request_no);
  secondSession = true;
  // A separately verified mocked session, as when another user signs in in this tab.
  await page.route("https://api.royal.test/api/v1/b2b/me", route => route.fulfill({ headers: cors, json: { data: { ...profile.data, user: { id: 8, name: "Other agent", email: "other@example.test" } } } }));
  await page.evaluate(() => {
    const stored = JSON.parse(sessionStorage.getItem("royal-travel.b2b-session.v1")!);
    sessionStorage.setItem("royal-travel.b2b-session.v1", JSON.stringify({ ...stored, token: "different-mocked-session" }));
  });
  await page.reload();
  await expect(page.getByRole("heading", { name: "No group requests yet" })).toBeVisible();
  await expect(page.locator("body")).not.toContainText(record.request_no);
  expect(calls.at(-1)!.headers().authorization).toBe("Bearer different-mocked-session");
});

test("leaving a pending list cancels it, and a later list shows only the latest result", async ({ page }) => {
  let release!: () => void;
  const gate = new Promise<void>(resolve => { release = resolve; });
  let first = true;
  const { calls } = await mockApi(page, () => {
    const old = first; first = false;
    return { delay: old ? gate : undefined, json: { success: true, data: { current_page: 1, last_page: 1, per_page: 20, total: old ? 1 : 0, data: old ? [record] : [] } } };
  });
  await page.goto(`${APP}/group-requests`);
  await expect.poll(() => calls.length).toBe(1);
  await page.getByRole("link", { name: "New Group Request" }).click();
  await expect(page.locator(".group-wizard")).toBeVisible();
  release();
  await page.getByRole("link", { name: "My Group Requests", exact: true }).click();
  await expect(page.getByRole("heading", { name: "No group requests yet" })).toBeVisible();
  await expect(page.locator("tbody tr")).toHaveCount(0);
  expect(calls).toHaveLength(2);
});

test("missing profile information stays empty and can be completed by the user", async ({ page }) => {
  await mockApi(page);
  await page.route("https://api.royal.test/api/v1/b2b/me", route => route.fulfill({ headers: cors, json: { data: { ...profile.data, user: { id: 7, name: "", email: "" }, company: { ...profile.data.company, name: "" } } } }));
  await page.goto(`${APP}/group-quotation`);
  await fillGroupTrip(page);
  for (const field of ["name", "email", "agency"]) await expect(page.locator(`#enquiry-${field}`)).toHaveValue("");
  await page.getByRole("button", { name: "Next step", exact: true }).click();
  await expect(page.locator("#enquiry-name")).toHaveAttribute("aria-invalid", "true");
  for (const field of ["name", "email", "agency", "message"] as const) await page.locator(`#enquiry-${field}`).fill(values[field]);
  await page.getByRole("button", { name: "Next step", exact: true }).click();
  await expect(submitButton(page)).toBeVisible();
});

test("the browser accepts 10000 rooms and serializes single selected services", async ({ page }) => {
  const { calls } = await mockApi(page, () => ({ status: 201, json: { success: true, data: { id: ID, request_no: record.request_no, status: "new" } } }));
  await page.goto(`${APP}/group-quotation`);
  await page.locator("#enquiry-rooms").fill("10000");
  await page.getByRole("radio", { name: "Transportation", exact: true }).check();
  await fillGroupTrip(page);
  await page.locator("#enquiry-message").fill(values.message);
  await page.getByRole("button", { name: "Next step", exact: true }).click();
  await submitButton(page).click();
  await expect(page.locator(".group-result")).toBeVisible();
  expect(calls[0].postDataJSON()).toMatchObject({ rooms_needed: 10000, requested_services: "Transportation" });
});
