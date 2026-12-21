import { expect, test, type Page, type Request } from "@playwright/test";
import { amountToCents, parseBankSnapshot, usableIban } from "../src/features/finance/bank-transfer";

/*
 * The bank transfer (not live yet: no real money) against MOCKED /b2b/wallet-topups replies, on the API build (port 4176 calls
 * api.royal.test only). The feature is disabled on staging, so none of this is accepted live yet.
 */
const APP = "http://127.0.0.1:4176";
const COMPANY = "8f14e45f-ceea-467a-9575-3c4b1f0b5c1a";
const TOKEN = "12|mocked-sanctum-token";
const BOOKING = "b6f0c1d2-0000-4000-8000-000000000001";
const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "Accept, Authorization, Content-Type, X-Locale, Idempotency-Key", "Access-Control-Allow-Methods": "GET, POST, OPTIONS" };
const profile = { message: "ok", data: { user: { id: 7, name: "Laila Hassan", email: "laila@example.com" }, company: { id: COMPANY, name: "Nile Gate Tours", legal_name: "Nile Gate Tours LLC", display_name: "Nile Gate Tours", status: "approved", account_currency: "USD", preferred_locale: "en", country_code: "EG", city: "Alexandria", address: "1 Corniche Road", business_type: "travel_agency", registration_no: "CR-1", tax_no: null, employee_count: 12 }, membership: { role_code: "company_admin", status: "active" } } };
const price = { verified: true, selling_price: "450.00", agency_purchase_price: "414.18", currency: "USD", price_on_request: false };
const customers = { current_page: 1, data: [{ id: "9a1b2c3d-4e5f-4a6b-8c7d-0e1f2a3b4c5d", first_name: "Nour", last_name: "Adel", email: "nour@example.test", phone: null, created_at: "2030-11-01T10:00:00+00:00", updated_at: "2030-11-01T10:00:00+00:00" }], last_page: 1, per_page: 20, total: 1 };
const draft = { customer_id: customers.data[0].id, order_id: "o-1", order_no: "ORD-TEST0000000001", booking_id: BOOKING, booking_no: "HTL-TEST0000000001", status: "draft", currency: "USD", customer_total: "450.00", agency_purchase_price: "414.18", next_step: "confirm", payment_collected: false, supplier_booking_created: false };
const roomsUrl = `${APP}/hotels/rooms/8675779?${new URLSearchParams({ destination: "dubai", nationality: "EG", checkIn: "2030-12-10", checkOut: "2030-12-12", rooms: JSON.stringify([{ adults: 1, childAges: [] }]) })}`;
const account = { id: 1, bank_name: "Test Bank", account_name: "Royal Test Account", account_number: "000123456789", iban: "EG000000000000000000000000001" };
const request = (status: string, extra: Record<string, unknown> = {}) => ({ id: 41, reference: "BT-TEST-0041", amount_cents: 41418, currency: "USD", bank_snapshot: JSON.stringify(account), status, expires_at: new Date(Date.now() + 600_000).toISOString(), has_receipt: status !== "instructions", ...extra });
const PNG = { name: "receipt.png", mimeType: "image/png", buffer: Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64") };

type Reply = { status?: number; json?: unknown; abort?: boolean };
type Handler = (request: Request, call: number) => Reply;
interface Options { locale?: "en" | "ar"; accounts?: Handler; instructions?: Handler; submit?: Handler; show?: Handler; status?: Handler }

async function mock(page: Page, options: Options = {}) {
  const calls = { accounts: [] as Request[], instructions: [] as Request[], submit: [] as Request[], show: [] as Request[], status: [] as Request[], confirm: [] as Request[], draft: [] as Request[] };
  await page.addInitScript(({ token, companyId, locale }) => {
    if (!sessionStorage.getItem("royal-travel.b2b-session.v1")) sessionStorage.setItem("royal-travel.b2b-session.v1", JSON.stringify({ token, expiresAt: Date.now() + 3_600_000, companyId }));
    localStorage.setItem("royal-vacation.locale", locale);
  }, { token: TOKEN, companyId: COMPANY, locale: options.locale ?? "en" });
  await page.route("https://api.royal.test/**", async (route) => {
    const incoming = route.request();
    if (incoming.method() === "OPTIONS") return route.fulfill({ status: 204, headers: cors });
    const path = new URL(incoming.url()).pathname;
    const reply = (value: Reply) => (value.abort ? route.abort("connectionrefused") : route.fulfill({ status: value.status ?? 200, headers: cors, json: value.json ?? {} }));
    const handle = (name: keyof typeof calls, handler: Handler | undefined) => { calls[name].push(incoming); return reply(handler ? handler(incoming, calls[name].length) : { status: 500 }); };
    if (path === "/api/v1/b2b/me") return reply({ json: profile });
    if (path === "/api/v1/b2b/notifications/unread-count") return reply({ json: { unread_count: 0 } });
    if (path === "/api/v1/foundation-check") return reply({ json: { locale: "en", direction: "ltr" } });
    if (path.endsWith("/rooms")) return reply({ json: { hotel_hid: 8675779, rooms_token: "a".repeat(48), expires_in_seconds: 900, total: 1, rooms: [{ rate_index: 0, room_name: "Test Room", bedding_type: "double", meal_name: "breakfast", has_breakfast: true, price, selectable: true, booking_enabled: false }] } });
    if (path.endsWith("/rooms/select")) return reply({ json: { selection_token: "b".repeat(48), expires_in_seconds: 600, room_name: "Test Room", price, next_step: "prebook" } });
    if (path.endsWith("/rooms/prebook")) return reply({ json: { status: "rechecked", review_token: "c".repeat(48), expires_in_seconds: 600, price_changed: false, review_required: true, room_name: "Test Room", price, booking_enabled: false } });
    if (path === "/api/v1/b2b/customers") return reply({ json: customers });
    if (path === "/api/v1/b2b/bookings/draft") { calls.draft.push(incoming); return reply({ status: 201, json: draft }); }
    if (path === `/api/v1/b2b/bookings/${BOOKING}`) return reply({ json: { data: { ...draft, confirmation_state: null, confirmed_at: null, can_resume_draft: true, guests: [] } } });
    if (path.endsWith("/confirm")) return handle("confirm", undefined);
    if (path === `/api/v1/b2b/bookings/${BOOKING}/status`) return handle("status", options.status);
    if (path === "/api/v1/b2b/wallet-topups/bank-accounts") return handle("accounts", options.accounts ?? (() => ({ json: [account] })));
    if (path === "/api/v1/b2b/wallet-topups/instructions") return handle("instructions", options.instructions ?? (() => ({ status: 201, json: request("instructions") })));
    if (path === "/api/v1/b2b/wallet-topups/41/submit") return handle("submit", options.submit ?? (() => ({ json: request("pending") })));
    if (path === "/api/v1/b2b/wallet-topups/41") return handle("show", options.show ?? (() => ({ json: request("pending") })));
    return reply({ status: 404 });
  });
  return calls;
}

const button = (page: Page, en: string, ar: string) => page.getByRole("button", { name: new RegExp(`^(${en}|${ar})$`) });
async function toPayment(page: Page, chooseBank = true) {
  await page.goto(roomsUrl);
  await button(page, "Select room", "اختيار الغرفة").click();
  await button(page, "Continue to guest details", "المتابعة إلى بيانات الضيوف").click();
  await page.locator("[data-customer-picker]").getByRole("radio", { name: "Nour Adel" }).check();
  await page.locator("[data-draft-contact] input[type=tel]").fill("+201000000001");
  const row = page.locator("[data-guest]").first();
  await row.locator("input:not([type=radio])").nth(0).fill("Laila");
  await row.locator("input:not([type=radio])").nth(1).fill("Hassan");
  await button(page, "Continue to cancellation policy", "المتابعة إلى سياسة الإلغاء").click();
  await page.locator("[data-policy-acknowledgement] input[type=checkbox]").check();
  await button(page, "Continue to Payment Details", "المتابعة إلى بيانات الدفع").click();
  // Wallet and Bank Transfer are both offered and neither is preselected: the transfer starts with the Bank card.
  if (chooseBank) await page.locator('[data-payment-method="bank-transfer"] > label').click();
}
const create = (page: Page) => button(page, "Continue to Bank Transfer", "المتابعة إلى التحويل البنكي").click();
const panel = (page: Page) => page.locator("[data-bank-transfer]");
async function sendReceipt(page: Page) {
  await panel(page).locator("input[type=file]").setInputFiles(PNG);
  await button(page, "Submit Payment Receipt", "إرسال إيصال الدفع").click();
}

test("helpers: cents are computed without floating point, and a bad bank snapshot is rejected", () => {
  expect(amountToCents("414.18")).toBe(41418);
  expect(amountToCents("0.29")).toBe(29);
  expect(amountToCents("4.5")).toBe(450);
  expect(amountToCents("1000")).toBe(100000);
  for (const bad of ["", "0", "1.234", "-5", "abc", null]) expect(amountToCents(bad)).toBeNull();
  expect(parseBankSnapshot(JSON.stringify(account))?.iban).toBe(account.iban);
  for (const bad of ["{", "[]", "null", "{}", null]) expect(parseBankSnapshot(bad)).toBeNull();
  expect(usableIban(account.iban)).toBe(account.iban);
  expect(usableIban("EG38 0019 0005 0000 0000 2631 8000 2")).toBe("EG38 0019 0005 0000 0000 2631 8000 2");
  for (const bad of ["non", "none", "-", "N/A", "0000", "", null]) expect(usableIban(bad)).toBeNull();
});

test("Wallet and Bank Transfer are both offered, nothing is preselected, and the Bank card shows its account", async ({ page }) => {
  const calls = await mock(page);
  await toPayment(page, false);
  await expect(page.locator("[data-payment-method]")).toHaveCount(2);
  await expect(page.locator('[data-payment-method] input[name$="-method"]:checked')).toHaveCount(0);
  await expect(button(page, "Choose a payment method", "اختر طريقة الدفع")).toBeDisabled();
  await page.locator('[data-payment-method="bank-transfer"] > label').click();
  await expect(page.locator("[data-bank-accounts]")).toContainText("Test Bank");
  await expect(page.locator("[data-bank-accounts] input")).toBeChecked();
  await expect(page.locator("[data-booking-step=payment]")).not.toContainText(/InstaPay|Fawry/i);
  expect(calls.accounts).toHaveLength(1);
  expect(calls.draft).toHaveLength(0);
});

test("with several accounts one must be chosen", async ({ page }) => {
  const calls = await mock(page, { accounts: () => ({ json: [account, { ...account, id: 2, bank_name: "Second Bank" }] }) });
  await toPayment(page);
  const submit = button(page, "Continue to Bank Transfer", "المتابعة إلى التحويل البنكي");
  await expect(submit).toBeDisabled();
  // Each account is one row: the radio sits beside the bank's name.
  const [radio, name] = await Promise.all([page.locator("[data-bank-accounts] input").first().boundingBox(), page.locator("[data-bank-accounts] strong").first().boundingBox()]);
  expect(Math.abs(radio!.y + radio!.height / 2 - (name!.y + name!.height / 2))).toBeLessThan(20);
  await page.locator("[data-bank-accounts]").getByRole("radio", { name: /Second Bank/ }).check();
  await submit.click();
  await expect(panel(page)).toHaveAttribute("data-bank-transfer", "instructions");
  expect(calls.instructions[0].postDataJSON().bank_account_id).toBe(2);
});

test("disabled on the server: the Bank card says so, asks only once, and the wallet stays the one way to pay", async ({ page }) => {
  const calls = await mock(page, { accounts: () => ({ status: 403, json: { message: "SERVER WORDING" } }) });
  await toPayment(page, false);
  await expect(page.locator("[data-bank-unavailable]")).toHaveText("Bank transfer is currently unavailable");
  await expect(page.getByText("SERVER WORDING")).toHaveCount(0);
  await expect(page.locator('[data-payment-method="bank-transfer"] input[value=bank_transfer]')).toBeDisabled();
  await expect(page.locator("[data-payment-unavailable]")).toHaveCount(0);
  await expect(button(page, "Pay with Wallet & Book", "ادفع بالمحفظة واحجز")).toBeVisible();
  await expect(page.locator("[data-confirm-view]")).toHaveCount(0);
  expect(calls.accounts).toHaveLength(1);
  expect(calls.instructions).toHaveLength(0);
  expect(calls.draft).toHaveLength(0);
});

test("the booking page asks for a transfer for a draft that has none", async ({ page }) => {
  const calls = await mock(page);
  await page.goto(`${APP}/bookings/${BOOKING}`);
  const start = page.locator("[data-transfer-start]");
  await expect(start).toContainText("Test Bank");
  expect(calls.instructions).toHaveLength(0);
  await start.getByRole("button", { name: "Get transfer details" }).dblclick();
  await expect(panel(page)).toHaveAttribute("data-bank-transfer", "instructions");
  expect(calls.instructions).toHaveLength(1);
  expect(calls.instructions[0].postDataJSON()).toMatchObject({ booking_id: BOOKING, amount_cents: 41418, bank_account_id: 1 });
  await expect(page.locator("body")).not.toContainText("414.18");
});

test("request → bank details → receipt → Admin review → approval is followed, and nothing is confirmed by the client", async ({ page }) => {
  await page.clock.install();
  let approved = false;
  const calls = await mock(page, {
    show: () => ({ json: request(approved ? "approved" : "pending", approved ? { confirmation_state: "processing" } : {}) }),
    status: () => ({ json: { booking_id: BOOKING, status: "draft", confirmation_state: "processing", confirmed_at: null } }),
  });
  await toPayment(page);
  await expect(page.locator("[data-bank-accounts]")).toContainText("Test Bank");
  await create(page);

  await expect(panel(page)).toHaveAttribute("data-bank-transfer", "instructions");
  expect(calls.draft).toHaveLength(1);
  const body = calls.instructions[0].postDataJSON();
  expect(body).toEqual({ bank_account_id: 1, booking_id: BOOKING, amount_cents: 41418, request_key: expect.stringMatching(/^bt_[0-9a-f]{32}$/) });
  expect(calls.instructions[0].headers().authorization).toBe(`Bearer ${TOKEN}`);
  for (const [key, value] of [["customer-price", "450.00"], ["reference", "BT-TEST-0041"], ["bank", "Test Bank"], ["account-name", "Royal Test Account"], ["account-number", account.account_number], ["iban", account.iban]]) {
    await expect(panel(page).locator(`[data-transfer-detail=${key}]`)).toContainText(value);
  }
  await expect(panel(page).locator("[data-transfer-detail=expires]")).toBeVisible();
  await expect(panel(page)).not.toContainText("414.18"); // the agency price is sent, never shown
  await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
  await panel(page).getByRole("button", { name: "Copy IBAN" }).click();
  await expect(panel(page).getByRole("button", { name: "IBAN copied" })).toBeVisible();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(account.iban);
  // No wallet confirmation is offered.
  await expect(page.locator("[data-confirm-view]")).toHaveCount(0);

  // Production wording: no test labels and no acknowledgement box, and no "not live" warning banner.
  await expect(panel(page)).not.toContainText(/Test only|Bank Transfer — Test/);
  await expect(panel(page).locator("input[type=checkbox]")).toHaveCount(0);
  await expect(panel(page).locator("[data-payment-not-live]")).toHaveCount(0);
  await expect(panel(page)).not.toContainText(/Payments aren't live yet|Don't send real money/);

  const send = button(page, "Submit Payment Receipt", "إرسال إيصال الدفع");
  await expect(send).toBeDisabled();
  await panel(page).locator("input[type=file]").setInputFiles({ name: "notes.pdf", mimeType: "application/pdf", buffer: Buffer.from("x") });
  await expect(panel(page).getByRole("alert")).toContainText("JPEG, PNG or WebP");
  await expect(send).toBeDisabled();
  await panel(page).locator("input[type=file]").setInputFiles(PNG);
  const chosen = panel(page).locator("[data-receipt-chosen]");
  await expect(chosen).toContainText("receipt.png");
  await expect(chosen).toContainText("1 KB");
  await expect(chosen.getByRole("img", { name: "Preview of the chosen receipt" })).toHaveJSProperty("naturalWidth", 1);
  await chosen.getByRole("button", { name: "Remove" }).click();
  await expect(chosen).toHaveCount(0);
  await expect(send).toBeDisabled();
  // Picking the same file again, then replacing it through the button's file chooser.
  await panel(page).locator("input[type=file]").setInputFiles(PNG);
  const [chooser] = await Promise.all([page.waitForEvent("filechooser"), chosen.getByRole("button", { name: "Replace" }).click()]);
  await chooser.setFiles({ ...PNG, name: "second.png" });
  await expect(chosen).toContainText("second.png");
  // Dropping an image onto the box works too.
  const dropped = await page.evaluateHandle(() => { const data = new DataTransfer(); data.items.add(new File([new Uint8Array(2048)], "dropped.jpg", { type: "image/jpeg" })); return data; });
  await chosen.dispatchEvent("drop", { dataTransfer: dropped });
  await expect(chosen).toContainText("dropped.jpg");
  await panel(page).locator("input[type=file]").setInputFiles({ name: "huge.png", mimeType: "image/png", buffer: Buffer.alloc(5 * 1024 * 1024 + 1) });
  await expect(panel(page).getByRole("alert")).toContainText("5 MB");
  await expect(send).toBeDisabled();
  await panel(page).locator("input[type=file]").setInputFiles(PNG);
  expect(calls.submit).toHaveLength(0); // choosing, replacing or dropping a file sends nothing
  await send.dblclick();
  await expect(panel(page)).toHaveAttribute("data-bank-transfer", "pending");
  expect(calls.submit).toHaveLength(1);
  const sent = calls.submit[0];
  expect(sent.headers()["content-type"]).toMatch(/^multipart\/form-data; boundary=/);
  const multipart = sent.postDataBuffer()!.toString("latin1");
  expect(multipart).toContain('name="accept_price"\r\n\r\n1');
  expect(multipart).toContain('name="receipt"; filename="receipt.png"');
  await expect(panel(page).locator("input[type=file]")).toHaveCount(0); // no replacement
  // The pending screen: not confirmed, a five-stage timeline from the backend's state, no upload form.
  const screen = panel(page).locator("[data-payment-screen=pending]");
  await expect(screen.locator("[data-chip=booking]")).toContainText("Not confirmed yet");
  await expect(screen.locator("[data-chip=payment]")).toContainText("Pending verification");
  // The Result step has no summary sidebar; the stay is in the page itself.
  await expect(page.locator("[data-booking-summary]")).toHaveCount(0);
  await expect(screen.locator("[data-stay-summary]")).toContainText("Test Room");
  await expect(screen.locator("[data-result-policy]")).toBeVisible();
  await expect(screen.locator("[data-summary=customer-price]")).toContainText("450.00");
  await expect(screen.locator("[data-payment-timeline] li")).toHaveCount(5);
  await expect(screen.locator("[data-stage=receipt]")).toHaveAttribute("data-state", "done");
  await expect(screen.locator("[data-stage=verification]")).toHaveAttribute("data-state", "current");
  await expect(screen.locator("[data-stage=confirmed]")).toHaveAttribute("data-state", "upcoming");
  await expect(screen.locator("[data-receipt-card]")).toBeVisible();
  await expect(panel(page)).not.toContainText("414.18");
  await expect(page.getByRole("button", { name: "Submit Payment Receipt" })).toHaveCount(0);

  approved = true;
  await page.clock.runFor(16_000);
  await expect(panel(page)).toHaveAttribute("data-bank-transfer", "approved");
  // Approval alone never reads as a confirmed booking.
  const after = panel(page).locator("[data-payment-screen=processing]");
  await expect(after.locator("[data-chip=booking]")).toContainText("Not confirmed yet");
  await expect(after.locator("[data-stage=verification]")).toHaveAttribute("data-state", "done");
  await expect(after.locator("[data-stage=supplier]")).toHaveAttribute("data-state", "processing");
  await expect(after.locator("[data-stage=confirmed]")).toHaveAttribute("data-state", "upcoming");
  expect(calls.confirm).toHaveLength(0);

  // Polling is bounded, and leaving the screen ends it.
  await page.clock.runFor(11 * 60_000);
  const bounded = calls.show.length;
  await page.clock.runFor(60_000);
  expect(calls.show).toHaveLength(bounded);
  // The booking page follows the same request, by id.
  await page.getByRole("link", { name: "View My Booking" }).click();
  await expect(panel(page)).toHaveAttribute("data-bank-transfer", "approved");
  expect(calls.instructions).toHaveLength(1);
  await page.getByRole("link", { name: "Back to my bookings" }).click();
  await expect(page).toHaveURL(/\/bookings(\?.*)?$/);
  await expect(panel(page)).toHaveCount(0);
  await page.clock.runFor(1_000); // anything already in flight has been sent
  const left = calls.show.length;
  await page.clock.runFor(60_000);
  expect(calls.show).toHaveLength(left);
  expect(calls.confirm).toHaveLength(0);
});

test("an unanswered request is retried with the same key and payload", async ({ page }) => {
  const calls = await mock(page, { instructions: (_, call) => (call === 1 ? { status: 503 } : { status: 201, json: request("instructions") }) });
  await toPayment(page);
  await create(page);
  await expect(panel(page).locator("[data-transfer-failure=unavailable]")).toBeVisible();
  await button(page, "Try again", "حاول مرة أخرى").click();
  await expect(panel(page)).toHaveAttribute("data-bank-transfer", "instructions");
  expect(calls.instructions[1].postDataJSON()).toEqual(calls.instructions[0].postDataJSON());
  expect(calls.draft).toHaveLength(1);
});

test("a failed upload keeps the file; a lost reply is checked before sending again", async ({ page }) => {
  const calls = await mock(page, {
    submit: (_, call) => (call === 1 ? { status: 422, json: { errors: { receipt: ["SERVER WORDING"] } } } : { abort: true }),
    show: (_, call) => ({ json: request(call === 1 ? "pending" : "pending") }),
  });
  await toPayment(page);
  await create(page);
  await sendReceipt(page);
  await expect(panel(page).locator("[data-transfer-failure=validation]")).toContainText("Choose a JPEG, PNG or WebP image");
  await expect(panel(page).locator("[data-receipt-chosen]")).toContainText("receipt.png");
  await expect(page.getByText("SERVER WORDING")).toHaveCount(0);
  await button(page, "Try submitting again", "حاول الإرسال مرة أخرى").click();
  // The second reply is lost, but the request shows the receipt arrived: it isn't sent a third time.
  await expect(panel(page)).toHaveAttribute("data-bank-transfer", "pending");
  expect(calls.submit).toHaveLength(2);
});

test("missing or placeholder bank values are left out, never filled in", async ({ page }) => {
  const placeholder = { ...account, iban: "non" };
  await mock(page, { instructions: () => ({ status: 201, json: request("instructions", { bank_snapshot: JSON.stringify({ ...placeholder, account_name: "" }) }) }) });
  await toPayment(page);
  await create(page);
  await expect(panel(page).locator("[data-transfer-detail=account-number]")).toContainText(account.account_number);
  await expect(panel(page).locator("[data-transfer-detail=iban]")).toHaveCount(0);
  await expect(panel(page).locator("[data-transfer-detail=account-name]")).toHaveCount(0);
  await expect(panel(page)).not.toContainText("IBAN");
});

test("an expired offer asks for fresh pricing", async ({ page }) => {
  await mock(page, { instructions: () => ({ status: 410 }) });
  await toPayment(page);
  await create(page);
  await expect(panel(page).locator("[data-transfer-expired]")).toContainText("expired");
  await expect(panel(page).getByRole("button", { name: "Refresh rates" })).toBeVisible();
});

test("a rejected transfer shows the reason and no other way to pay", async ({ page }) => {
  await mock(page, { submit: () => ({ json: request("rejected", { rejection_reason: "Unreadable receipt" }) }) });
  await toPayment(page);
  await create(page);
  await sendReceipt(page);
  await expect(panel(page).locator("[data-rejection-reason]")).toContainText("Unreadable receipt");
  await expect(panel(page).locator("[data-payment-screen=rejected]")).toContainText("Don't transfer again until Royal Vacation tells you how to proceed.");
  await expect(panel(page).locator("[data-stage=verification]")).toHaveAttribute("data-state", "failed");
  await expect(panel(page).locator("input[type=file]")).toHaveCount(0); // no resubmission is offered
  await expect(page.locator("[data-confirm-view]")).toHaveCount(0);
});

test("after approval the supplier's real state decides: confirming, confirmed, or not confirmed", async ({ page }) => {
  let view: Record<string, unknown> = { booking_id: BOOKING, status: "draft", confirmation_state: "processing", confirmed_at: null };
  await mock(page, {
    show: () => ({ json: request("approved", { confirmation_state: "processing" }) }),
    status: () => ({ json: view }),
  });
  await toPayment(page);
  await create(page);
  await sendReceipt(page);
  await button(page, "Refresh status", "تحديث الحالة").click();
  await expect(panel(page).locator("[data-payment-screen=processing]")).toBeVisible();
  await expect(panel(page).locator("[data-not-confirmed]")).toBeVisible();
  // The supplier did not confirm: the screen says so and offers support, never a confirmation.
  view = { booking_id: BOOKING, status: "failed", confirmation_state: "failed", confirmed_at: null };
  await button(page, "Refresh status", "تحديث الحالة").click();
  const failed = panel(page).locator("[data-payment-screen=failed]");
  await expect(failed).toContainText("Booking Not Confirmed");
  await expect(failed.locator("[data-stage=supplier]")).toHaveAttribute("data-state", "failed");
  await expect(failed.getByRole("link", { name: "Contact Support" })).toBeVisible();
});

test("confirmed shows when status and state both say so; the confirmation time only dates it", async ({ page }) => {
  await mock(page, {
    show: () => ({ json: request("approved", { confirmation_state: "confirmed" }) }),
    status: () => ({ json: { booking_id: BOOKING, status: "confirmed", confirmation_state: "confirmed", confirmed_at: null } }),
  });
  await toPayment(page);
  await create(page);
  await sendReceipt(page);
  // No confirmation time: still confirmed (the date is left out, nothing is invented).
  await button(page, "Refresh status", "تحديث الحالة").click();
  const undated = panel(page).locator("[data-payment-screen=confirmed]");
  await expect(undated).toContainText("Your booking is confirmed!");
  await expect(undated.locator("[data-confirmed-on]")).toHaveCount(0);
  await expect(page.locator("[data-booking-summary]")).toHaveCount(0);
  await expect(undated.locator("[data-stay-summary]")).toBeVisible();
  await expect(undated.locator("[data-result-policy]")).toBeVisible();
  await expect(undated.locator("[data-stage=confirmed]")).toHaveAttribute("data-state", "done");
  await expect(undated.locator("[data-not-confirmed]")).toHaveCount(0);
});

test("a submitted receipt is not expired by a timer and a refresh keeps the pending screen", async ({ page }) => {
  await page.clock.install();
  await mock(page, {
    instructions: () => ({ status: 201, json: request("instructions", { expires_at: new Date(Date.now() + 120_000).toISOString() }) }),
    submit: () => ({ json: request("pending", { expires_at: new Date(Date.now() + 120_000).toISOString() }) }),
  });
  await toPayment(page);
  await create(page);
  await expect(panel(page).locator("[data-transfer-countdown]")).toBeVisible();
  await expect(panel(page).locator("[data-transfer-expiry-note]")).toContainText("doesn't hold the room");
  await sendReceipt(page);
  await page.clock.runFor(10 * 60_000);
  await expect(panel(page).locator("[data-payment-screen=pending]")).toBeVisible();
  await expect(panel(page).locator("[data-transfer-expired]")).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Your booking is confirmed!" })).toHaveCount(0);
});

for (const [width, locale] of [[320, "en"], [390, "ar"], [1440, "en"]] as const) {
  test(`${locale} ${width}px: the pending screen fits and keeps 44px actions`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await mock(page, { locale });
    await toPayment(page);
    await create(page);
    await sendReceipt(page);
    const screen = panel(page).locator("[data-payment-screen=pending]");
    await expect(screen).toBeVisible();
    await expect(page.locator("html")).toHaveAttribute("dir", locale === "ar" ? "rtl" : "ltr");
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
    for (const control of await screen.locator("a.button, button").all()) {
      expect((await control.boundingBox())!.height).toBeGreaterThanOrEqual(43.5);
    }
    if (process.env.SHOTS_DIR) await page.screenshot({ path: `${process.env.SHOTS_DIR}/pending-${locale}-${width}.png`, fullPage: true });
  });
}

for (const width of [320, 768, 1440, 1920]) {
  test(`Arabic ${width}px: the transfer is right to left and fits`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await mock(page, { locale: "ar" });
    await toPayment(page);
    await create(page);
    await expect(panel(page)).toContainText("تحويل بنكي");
    await expect(panel(page)).toHaveAttribute("data-bank-transfer", "instructions");
    await expect(panel(page)).toHaveAttribute("data-bank-transfer", "instructions");
    await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
    await panel(page).locator("input[type=file]").setInputFiles({ ...PNG, name: "a-very-long-receipt-file-name-".repeat(4) + ".png" });
    await expect(panel(page).locator("[data-receipt-chosen]")).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
    await page.screenshot({ path: `test-results/bank-transfer-ar-${width}.png`, fullPage: true });
  });
}

// Visual review only: runs when SHOTS_DIR is set, and writes screenshots of each payment state.
test("screenshots of every payment state", async ({ browser }) => {
  test.skip(!process.env.SHOTS_DIR, "set SHOTS_DIR to capture screenshots");
  test.setTimeout(240_000);
  const dir = process.env.SHOTS_DIR!;
  const states: [string, Record<string, unknown>, Record<string, unknown> | null][] = [
    ["approved", { status: "approved" }, null],
    ["confirming", { status: "approved", confirmation_state: "processing" }, { booking_id: BOOKING, status: "draft", confirmation_state: "processing", confirmed_at: null }],
    ["confirmed", { status: "approved", confirmation_state: "confirmed" }, { booking_id: BOOKING, status: "confirmed", confirmation_state: "confirmed", confirmed_at: "2026-12-17T10:00:00Z" }],
    ["failed", { status: "approved", confirmation_state: "failed" }, { booking_id: BOOKING, status: "failed", confirmation_state: "failed", confirmed_at: null }],
    ["rejected", { status: "rejected", rejection_reason: "The amount on the receipt doesn't match." }, null],
  ];
  for (const [width, locale] of [[1440, "en"], [390, "en"], [390, "ar"]] as const) {
    const page = await browser.newPage({ viewport: { width, height: 900 } });
    const stateNow = { current: states[0] };
    await mock(page, {
      locale,
      show: () => ({ json: request(String(stateNow.current[1].status), stateNow.current[1]) }),
      status: () => ({ json: stateNow.current[2] ?? { booking_id: BOOKING, status: "draft", confirmation_state: null, confirmed_at: null } }),
    });
    await toPayment(page);
    await page.waitForTimeout(1000);
    await page.screenshot({ path: `${dir}/01-review-${locale}-${width}.png`, fullPage: true });
    await create(page);
    await page.waitForTimeout(1000);
    await page.screenshot({ path: `${dir}/02-instructions-${locale}-${width}.png`, fullPage: true });
    await panel(page).locator("input[type=file]").setInputFiles(PNG);
    await expect(panel(page).locator("[data-receipt-chosen]")).toBeVisible();
    await page.waitForTimeout(1000);
    await page.screenshot({ path: `${dir}/03-receipt-preview-${locale}-${width}.png`, fullPage: true });
    await sendReceipt(page);
    await expect(panel(page).locator("[data-payment-screen=pending]")).toBeVisible();
    await page.waitForTimeout(1000);
    await page.screenshot({ path: `${dir}/04-pending-${locale}-${width}.png`, fullPage: true });
    for (const state of states) {
      stateNow.current = state;
      await page.goto(`${APP}/bookings/${BOOKING}`);
      await expect(panel(page).locator("[data-payment-screen]")).toHaveAttribute("data-payment-status", String(state[1].status));
      await page.waitForTimeout(900);
      await page.screenshot({ path: `${dir}/05-${state[0]}-booking-${locale}-${width}.png`, fullPage: true });
    }
    await page.close();
  }
});

/* Screenshots for visual review: only when asked (BANK_SHOTS=<folder>), never part of a normal run. */
for (const locale of ["en", "ar"] as const) {
  test(`screenshots: bank transfer pending and confirmed (${locale})`, async ({ page }) => {
    const dir = process.env.BANK_SHOTS;
    test.skip(!dir, "set BANK_SHOTS to a folder to capture");
    test.setTimeout(300_000);
    let confirmedAt: string | null = null;
    let phase: "pending" | "approved" = "pending";
    await mock(page, {
      locale,
      show: () => ({ json: request(phase, phase === "approved" ? { confirmation_state: "confirmed" } : {}) }),
      status: () => ({ json: { booking_id: BOOKING, status: confirmedAt ? "confirmed" : "draft", confirmation_state: confirmedAt ? "confirmed" : "processing", confirmed_at: confirmedAt } }),
    });
    await toPayment(page);
    await create(page);
    await expect(panel(page)).toHaveAttribute("data-bank-transfer", "instructions");
    await sendReceipt(page);
    await expect(panel(page)).toHaveAttribute("data-bank-transfer", /pending|review/);
    for (const width of [1920, 1440, 1280, 1024, 768, 390, 375, 320]) {
      await page.setViewportSize({ width, height: 900 });
      await page.waitForTimeout(200);
      if ([1440, 768, 390, 320].includes(width)) await page.screenshot({ path: `${dir}/${locale}/bank-pending-${width}.png`, fullPage: true });
    }
    phase = "approved";
    confirmedAt = "2030-12-01T10:00:00Z";
    await button(page, "Refresh status", "تحديث الحالة").click();
    await expect(page.locator("[data-payment-screen=confirmed]")).toBeVisible();
    for (const width of [1920, 1440, 1280, 1024, 768, 390, 375, 320]) {
      await page.setViewportSize({ width, height: 900 });
      await page.waitForTimeout(200);
      if ([1440, 768, 390, 320].includes(width)) await page.screenshot({ path: `${dir}/${locale}/bank-confirmed-${width}.png`, fullPage: true });
    }
  });
}
