import { expect, test, type Page, type Request } from "@playwright/test";
import { pollDelay } from "../src/features/bookings/live/poll-schedule";
import { walletReadiness, walletSupportsCurrency } from "../src/features/finance/wallet-rules";
import { documentStates, paymentStatusText, walletProgress } from "../src/features/bookings/live/booking-result-model";

/*
 * Royal Wallet payment and the Booking Confirmed screen, against MOCKED api.royal.test replies (port 4176).
 * Nothing here is a real booking or a real debit. The wallet pays the full Customer Selling Price (owner,
 * 2026-12-20); the backend alone debits, so these tests check what the screen asks, shows and refuses.
 */
const APP = "http://127.0.0.1:4176";
const COMPANY = "8f14e45f-ceea-467a-9575-3c4b1f0b5c1a";
const TOKEN = "12|mocked-sanctum-token";
const BOOKING = "b6f0c1d2-0000-4000-8000-000000000001";
const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "Accept, Authorization, Content-Type, X-Locale, Idempotency-Key", "Access-Control-Allow-Methods": "GET, POST, OPTIONS" };
const profile = { message: "ok", data: { user: { id: 7, name: "Laila Hassan", email: "laila@example.com" }, company: { id: COMPANY, name: "Nile Gate Tours", legal_name: "Nile Gate Tours LLC", display_name: "Nile Gate Tours", status: "approved", account_currency: "USD", preferred_locale: "en", country_code: "EG", city: "Alexandria", address: "1 Corniche Road", business_type: "travel_agency", registration_no: "CR-1", tax_no: null, employee_count: 12 }, membership: { role_code: "company_admin", status: "active" } } };
// The agency price differs from the Customer Selling Price by design; the wallet pays the Customer Selling Price and the agency price is never shown.
const price = { verified: true, selling_price: "450.00", agency_purchase_price: "414.18", currency: "USD", price_on_request: false };
const customers = { current_page: 1, data: [{ id: "9a1b2c3d-4e5f-4a6b-8c7d-0e1f2a3b4c5d", first_name: "Nour", last_name: "Adel", email: "nour@example.test", phone: null, created_at: "2030-11-01T10:00:00+00:00", updated_at: "2030-11-01T10:00:00+00:00" }], last_page: 1, per_page: 20, total: 1 };
const draft = { customer_id: customers.data[0].id, order_id: "o-1", order_no: "ORD-TEST0000000001", booking_id: BOOKING, booking_no: "HTL-TEST0000000001", status: "draft", currency: "USD", customer_total: "450.00", agency_purchase_price: "414.18", next_step: "confirm", payment_collected: false, supplier_booking_created: false };
const roomsUrl = `${APP}/hotels/rooms/8675779?${new URLSearchParams({ destination: "dubai", nationality: "EG", checkIn: "2030-12-10", checkOut: "2030-12-12", rooms: JSON.stringify([{ adults: 1, childAges: [] }]) })}`;
const account = { id: 1, bank_name: "Test Bank", account_name: "Royal Test Account", account_number: "000123456789", iban: null };
const finance = (availableCents: number, currency = "USD") => ({ account: { currency, wallet_cents: availableCents, wallet_reserved_cents: 0, wallet_available_cents: availableCents, credit_limit_cents: 0, credit_used_cents: 0, credit_available_cents: 0, credit_frozen: false, total_available_cents: availableCents }, entries: [] });
const confirmedReply = (extra: Record<string, unknown> = {}) => ({ booking_id: BOOKING, status: "confirmed", confirmation_state: "confirmed", confirmed_at: "2030-12-01T10:00:00+00:00", payment: { mode: "pay_now", status: "paid", deadline_at: null, paid_at: "2030-12-01T09:59:30+00:00", under_review: false, cancellation_state: null, documents: { invoice_available: true, voucher_available: false } }, ...extra });
const processingReply = (extra: Record<string, unknown> = {}) => ({ booking_id: BOOKING, status: "draft", confirmation_state: "processing", confirmed_at: null, payment: null, ...extra });

type Reply = { status?: number; json?: unknown; abort?: boolean; delay?: number };
type Handler = (request: Request, call: number) => Reply;
interface Options { locale?: "en" | "ar"; finance?: Handler; confirm?: Handler; status?: Handler; draft?: Handler; price?: typeof price }

async function mock(page: Page, options: Options = {}) {
  const calls = { finance: [] as Request[], confirm: [] as Request[], status: [] as Request[], draft: [] as Request[], maxStatusInflight: 0 };
  let inflight = 0;
  await page.addInitScript(({ token, companyId, locale }) => {
    if (!sessionStorage.getItem("royal-travel.b2b-session.v1")) sessionStorage.setItem("royal-travel.b2b-session.v1", JSON.stringify({ token, expiresAt: Date.now() + 3_600_000, companyId }));
    localStorage.setItem("royal-vacation.locale", locale);
  }, { token: TOKEN, companyId: COMPANY, locale: options.locale ?? "en" });
  const rate = options.price ?? price;
  await page.route("https://api.royal.test/**", async (route) => {
    const incoming = route.request();
    if (incoming.method() === "OPTIONS") return route.fulfill({ status: 204, headers: cors });
    const path = new URL(incoming.url()).pathname;
    const reply = async (value: Reply) => {
      if (value.delay) await new Promise((resolve) => setTimeout(resolve, value.delay));
      return value.abort ? route.abort("connectionrefused") : route.fulfill({ status: value.status ?? 200, headers: cors, json: value.json ?? {} });
    };
    const handle = async (name: "finance" | "confirm" | "status" | "draft", handler: Handler | undefined, fallback: Reply) => {
      calls[name].push(incoming);
      if (name === "status") { inflight += 1; calls.maxStatusInflight = Math.max(calls.maxStatusInflight, inflight); }
      try { return await reply(handler ? handler(incoming, calls[name].length) : fallback); } finally { if (name === "status") inflight -= 1; }
    };
    if (path === "/api/v1/b2b/me") return reply({ json: profile });
    if (path === "/api/v1/b2b/notifications/unread-count") return reply({ json: { unread_count: 0 } });
    if (path === "/api/v1/foundation-check") return reply({ json: { locale: "en", direction: "ltr" } });
    if (path === "/api/v1/b2b/finance") return handle("finance", options.finance, { json: finance(100_000) });
    if (path.endsWith("/rooms")) return reply({ json: { hotel_hid: 8675779, rooms_token: "a".repeat(48), expires_in_seconds: 900, total: 1, rooms: [{ rate_index: 0, room_name: "Test Room", bedding_type: "double", meal_name: "breakfast", has_breakfast: true, price: rate, selectable: true, booking_enabled: false }] } });
    if (path.endsWith("/rooms/select")) return reply({ json: { selection_token: "b".repeat(48), expires_in_seconds: 600, room_name: "Test Room", price: rate, next_step: "prebook" } });
    if (path.endsWith("/rooms/prebook")) return reply({ json: { status: "rechecked", review_token: "c".repeat(48), expires_in_seconds: 600, price_changed: false, review_required: true, room_name: "Test Room", price: rate, booking_enabled: false } });
    if (path === "/api/v1/b2b/customers") return reply({ json: customers });
    if (path === "/api/v1/b2b/bookings/draft") return handle("draft", options.draft, { status: 201, json: draft });
    if (path === `/api/v1/b2b/bookings/${BOOKING}/confirm`) return handle("confirm", options.confirm, { json: confirmedReply() });
    if (path === `/api/v1/b2b/bookings/${BOOKING}/status`) return handle("status", options.status, { json: confirmedReply() });
    if (path === "/api/v1/b2b/wallet-topups/bank-accounts") return reply({ json: [account] });
    if (path.includes("/cancellation-") || path.endsWith("/cancellation-policy")) return reply({ status: 404 });
    return reply({ status: 404 });
  });
  return calls;
}

const button = (page: Page, en: string, ar: string) => page.getByRole("button", { name: new RegExp(`^(${en}|${ar})$`) });
async function toPayment(page: Page) {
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
}
const methodRadio = (page: Page, which: "wallet" | "bank") => page.locator(`[data-payment-method=${which === "wallet" ? "wallet" : "bank-transfer"}] > label > input`);
// The radio itself is visually hidden; people choose a card by pressing its label.
const methodCard = (page: Page, which: "wallet" | "bank") => page.locator(`[data-payment-method=${which === "wallet" ? "wallet" : "bank-transfer"}] > label`);
const chooseWallet = async (page: Page) => { await methodCard(page, "wallet").click(); };
const payButton = (page: Page) => page.locator("[data-pay-action]");
const result = (page: Page) => page.locator("[data-booking-result]");

test("helpers: the wallet is compared with the Customer Selling Price in integer cents", () => {
  expect(walletReadiness(100_000, "450.00")).toBe("sufficient");
  expect(walletReadiness(45_000, "450.00")).toBe("sufficient");
  expect(walletReadiness(44_999, "450.00")).toBe("insufficient");
  expect(walletReadiness(0, "450.00")).toBe("zero");
  expect(walletReadiness(-5, "450.00")).toBe("zero");
  expect(walletReadiness(100_000, null)).toBe("unknown");
  // The worked example: USD 1,000.00 against USD 618.00 can pay it.
  expect(walletReadiness(100_000, "618.00")).toBe("sufficient");
  expect(walletSupportsCurrency("USD")).toBe(true);
  for (const other of ["SAR", "EGP", "", null]) expect(walletSupportsCurrency(other)).toBe(false);
});

test("helpers: progress and documents follow the backend's payment object only", () => {
  const payment = (status: string, vouchers = false) => ({ mode: null, status, deadline_at: null, paid_at: null, under_review: false, cancellation_state: null, documents: { invoice_available: false, voucher_available: vouchers } });
  const states = (view: Parameters<typeof walletProgress>[0], p: ReturnType<typeof payment> | null) => walletProgress(view, p).map((stage) => stage.state);
  expect(states("confirmed", payment("paid"))).toEqual(["done", "done", "done", "done"]);
  // Confirmed without a payment object: the wallet step is "not reported", never guessed.
  expect(states("confirmed", null)).toEqual(["done", "unknown", "done", "done"]);
  expect(states("processing", null)).toEqual(["done", "processing", "processing", "upcoming"]);
  expect(walletProgress("processing", payment("held"))[1]).toMatchObject({ state: "done", held: true });
  expect(walletProgress("processing", payment("paid"))[1].held).toBe(false);
  expect(states("failed", null)).toEqual(["done", "failed", "failed", "failed"]);
  expect(documentStates(null)).toEqual({ voucher: "unknown", invoice: "unknown" });
  expect(documentStates(payment("paid", true))).toEqual({ voucher: "issued", invoice: "preparing" });
  expect(paymentStatusText(null, (en) => en)).toBeNull();
  expect(paymentStatusText(payment("paid"), (en) => en)).toBe("Paid");
});

test("both methods are offered, nothing is chosen for you, and choosing sends nothing", async ({ page }) => {
  const calls = await mock(page);
  await toPayment(page);
  await expect(page.locator("[data-payment-method=wallet]")).toContainText("Royal Wallet");
  await expect(page.locator("[data-payment-method=wallet]")).toContainText("Pay directly using your company wallet.");
  await expect(page.locator("[data-payment-method=bank-transfer]")).toContainText("Bank Transfer");
  await expect(methodRadio(page, "wallet")).not.toBeChecked();
  await expect(methodRadio(page, "bank")).not.toBeChecked();
  await expect(payButton(page)).toBeDisabled();
  await expect(payButton(page)).toHaveText("Choose a payment method");

  await chooseWallet(page);
  await expect(payButton(page)).toHaveText("Pay with Wallet & Book");
  await expect(payButton(page)).toBeEnabled();
  await methodCard(page, "bank").click();
  await expect(payButton(page)).toHaveText("Continue to Bank Transfer");
  await expect(page.locator("[data-bank-accounts]")).toContainText("Test Bank");
  await chooseWallet(page);
  expect(calls.draft).toHaveLength(0);
  expect(calls.confirm).toHaveLength(0);
  // The review (guest, dates, contact) is still there after switching.
  await expect(page.locator("[data-booking-step=payment]")).toContainText("Laila Hassan");
  await expect(page.locator("[data-price=customer-preview]")).toContainText("USD 450.00");
});

test("the wallet card shows the balance and never the agency price or a remaining balance", async ({ page }) => {
  await mock(page);
  await toPayment(page);
  await chooseWallet(page);
  const card = page.locator("[data-payment-method=wallet]");
  await expect(card.locator("[data-wallet-balance]")).toContainText("USD 1000.00");
  await expect(card.locator("[data-wallet-chip=sufficient]")).toContainText("Sufficient balance");
  await expect(card).toContainText("USD");
  await expect(card).not.toContainText(/remaining|amount payable|agency/i);
});

test("an insufficient balance blocks the payment, explains, and offers a top-up or the bank", async ({ page }) => {
  const calls = await mock(page, { finance: () => ({ json: finance(10_000) }) });
  await toPayment(page);
  await chooseWallet(page);
  await expect(page.locator("[data-wallet-chip=insufficient]")).toBeVisible();
  await expect(page.locator("[data-wallet-insufficient]")).toContainText("isn't enough");
  await expect(page.locator("[data-wallet-insufficient]").getByRole("link", { name: "Top Up Wallet" })).toHaveAttribute("href", "/wallet");
  await expect(payButton(page)).toBeDisabled();
  // Nothing is switched for the customer.
  await expect(methodRadio(page, "wallet")).toBeChecked();
  await page.locator("[data-wallet-insufficient]").getByRole("button", { name: "Use Bank Transfer instead" }).click();
  await expect(methodRadio(page, "bank")).toBeChecked();
  await expect(payButton(page)).toBeEnabled();
  expect(calls.draft).toHaveLength(0);
});

test("a zero balance, an unavailable wallet and a restricted account each have their own state", async ({ page }) => {
  await mock(page, { finance: () => ({ json: finance(0) }) });
  await toPayment(page);
  await chooseWallet(page);
  await expect(page.locator("[data-wallet-chip=zero]")).toContainText("Zero balance");
  await expect(payButton(page)).toBeDisabled();
});

test("wallet unavailable: the payment can't be sent and the bank is offered", async ({ page }) => {
  const calls = await mock(page, { finance: () => ({ status: 503, json: {} }) });
  await toPayment(page);
  await chooseWallet(page);
  await expect(page.locator("[data-wallet-state=unavailable]")).toContainText("temporarily unavailable");
  await expect(payButton(page)).toBeDisabled();
  expect(calls.draft).toHaveLength(0);
});

test("an account that can't see the balance may still pay: the backend checks the balance", async ({ page }) => {
  const calls = await mock(page, { finance: () => ({ status: 403, json: {} }) });
  await toPayment(page);
  await chooseWallet(page);
  await expect(page.locator("[data-wallet-state=restricted]")).toContainText("can't view the wallet balance");
  await expect(payButton(page)).toBeEnabled();
  await payButton(page).click();
  await expect(result(page)).toHaveAttribute("data-booking-result", "confirmed");
  expect(calls.confirm).toHaveLength(1);
});

test("a wallet in another currency than the booking can't pay it", async ({ page }) => {
  await mock(page, { finance: () => ({ json: finance(100_000, "EUR") }) });
  await toPayment(page);
  await chooseWallet(page);
  await expect(page.locator("[data-wallet-currency-mismatch]")).toBeVisible();
  await expect(payButton(page)).toBeDisabled();
});

test("a booking in SAR can't use the wallet and says why", async ({ page }) => {
  const calls = await mock(page, { price: { ...price, currency: "SAR" } });
  await toPayment(page);
  await expect(page.locator("[data-wallet-unsupported]")).toContainText("USD");
  await expect(methodRadio(page, "wallet")).toBeDisabled();
  expect(calls.finance).toHaveLength(0);
});

test("paying with the wallet confirms once and goes straight to Booking Confirmed", async ({ page }) => {
  const calls = await mock(page);
  await toPayment(page);
  await chooseWallet(page);
  await payButton(page).dblclick();
  await expect(result(page)).toHaveAttribute("data-booking-result", "confirmed");
  expect(calls.draft).toHaveLength(1);
  expect(calls.confirm).toHaveLength(1);
  expect(calls.confirm[0].postDataJSON()).toEqual({ accept_price: true });
  // The full Customer Selling Price is what the screen shows; the wallet charge isn't a separate figure.
  const screen = page.locator("[data-booking-result=confirmed]");
  await expect(screen.getByRole("heading", { name: "Your booking is confirmed!" })).toBeVisible();
  await expect(screen.locator("[data-booking-reference-value]")).toHaveText("HTL-TEST0000000001");
  await expect(screen.locator("[data-summary=method]")).toContainText("Royal Wallet");
  await expect(screen.locator("[data-summary=payment-status]")).toContainText("Paid");
  await expect(screen.locator("[data-summary=customer-price]")).toContainText("USD 450.00");
  await expect(screen.locator("[data-stay-summary]")).toContainText("Test Room");
  await expect(screen.locator("[data-document=invoice]")).toHaveAttribute("data-document-state", "issued");
  await expect(screen.locator("[data-document=voucher]")).toHaveAttribute("data-document-state", "preparing");
  await expect(screen.locator("[data-booking-progress] li")).toHaveCount(4);
  await expect(screen).not.toContainText(/payment under review|manual|approval/i);
  await expect(screen.getByRole("link", { name: "View My Booking" })).toHaveAttribute("href", `/bookings/${BOOKING}`);
  await expect(page.locator("body")).not.toContainText("414.18");
  // The balance isn't touched by the screen: no read after paying beyond the one before it.
  expect(calls.finance.length).toBeLessThanOrEqual(3);
});

test("the balance is read again right before paying, and a changed balance stops it", async ({ page }) => {
  const calls = await mock(page, { finance: (_request, call) => ({ json: finance(call === 1 ? 100_000 : 5_000) }) });
  await toPayment(page);
  await chooseWallet(page);
  await expect(page.locator("[data-wallet-chip=sufficient]")).toBeVisible();
  await payButton(page).click();
  await expect(page.locator("[data-wallet-notice=changed]")).toContainText("balance changed");
  await expect(page.locator("[data-wallet-chip=insufficient]")).toBeVisible();
  expect(calls.draft).toHaveLength(0);
  expect(calls.confirm).toHaveLength(0);
});

test("an agency price below the Customer Selling Price never blocks the booking and is never shown", async ({ page }) => {
  const calls = await mock(page, { draft: () => ({ status: 201, json: { ...draft, agency_purchase_price: "400.00" } }) });
  await toPayment(page);
  await chooseWallet(page);
  await expect(payButton(page)).toBeEnabled();
  await payButton(page).click();
  await expect(result(page)).toHaveAttribute("data-booking-result", "confirmed");
  expect(calls.confirm).toHaveLength(1);
  await expect(page.locator("body")).not.toContainText(/414\.18|400\.00/);
});

test("a draft with another price than the accepted one is never confirmed", async ({ page }) => {
  const calls = await mock(page, { draft: () => ({ status: 201, json: { ...draft, customer_total: "470.00", agency_purchase_price: "430.00" } }) });
  await toPayment(page);
  await chooseWallet(page);
  await payButton(page).click();
  await expect(result(page)).toHaveAttribute("data-booking-result", "price-changed");
  await expect(result(page)).toContainText("The price changed");
  await expect(result(page).getByRole("button", { name: "Refresh rates" })).toBeVisible();
  expect(calls.confirm).toHaveLength(0);
});

test("a processing booking stays pending, is followed from 1.5 seconds on, and confirms only when the backend says so", async ({ page }) => {
  await page.clock.install();
  const calls = await mock(page, { confirm: () => ({ json: processingReply() }), status: (_request, call) => ({ json: call < 3 ? processingReply() : confirmedReply() }) });
  await toPayment(page);
  await chooseWallet(page);
  await payButton(page).click();
  await expect(result(page)).toHaveAttribute("data-booking-result", "processing");
  await expect(result(page)).toContainText("Please do not submit another booking for the same stay");
  await expect(result(page)).not.toContainText("Your booking is confirmed");
  await expect(result(page).locator("[data-summary=payment-status]")).toContainText("Not reported yet");
  await expect(result(page).getByRole("link", { name: "Back to Hotel Search" })).toHaveCount(0);
  // The first read comes after 1.5 s (not 7 s), the next after 2 s more, the next after 3 s more.
  await page.clock.runFor(1_600);
  await expect(result(page)).toHaveAttribute("data-booking-result", "processing");
  expect(calls.status).toHaveLength(1);
  await page.clock.runFor(2_100);
  await expect(result(page)).toHaveAttribute("data-booking-result", "processing");
  expect(calls.status).toHaveLength(2);
  await page.clock.runFor(3_100);
  await expect(result(page)).toHaveAttribute("data-booking-result", "confirmed");
  expect(calls.confirm).toHaveLength(1);
  expect(calls.status).toHaveLength(3);
});

test("Wallet amount held is said only when the payment object says held", async ({ page }) => {
  await mock(page, { confirm: () => ({ json: processingReply({ confirmation_state: "prepared", payment: { status: "held", under_review: false, documents: { invoice_available: false, voucher_available: false } } }) }) });
  await toPayment(page);
  await chooseWallet(page);
  await payButton(page).click();
  await expect(result(page).locator("[data-booking-progress]")).toContainText("Wallet amount held");
});

test("finalizing a failed supplier outcome is not shown as a failure", async ({ page }) => {
  await mock(page, { confirm: () => ({ json: processingReply({ confirmation_state: "failure_received" }) }) });
  await toPayment(page);
  await chooseWallet(page);
  await payButton(page).click();
  await expect(result(page)).toContainText("Finalizing booking outcome");
  await expect(result(page)).not.toContainText("Booking not confirmed");
  await expect(result(page).getByRole("link", { name: "Back to Hotel Search" })).toHaveCount(0);
});

test("a failed booking says it wasn't confirmed and promises no refund", async ({ page }) => {
  await mock(page, { confirm: () => ({ json: { booking_id: BOOKING, status: "failed", confirmation_state: "failed", confirmed_at: null, payment: null } }) });
  await toPayment(page);
  await chooseWallet(page);
  await payButton(page).click();
  await expect(result(page)).toContainText("Booking not confirmed");
  await expect(result(page)).not.toContainText(/refund(ed)? (will|has)|released/i);
  await expect(result(page).getByRole("link", { name: "Contact Support" })).toBeVisible();
});

test("insufficient funds at the backend: nothing is booked, and trying again is a separate click", async ({ page }) => {
  const calls = await mock(page, { confirm: (_request, call) => (call === 1 ? { status: 422, json: { message: "no", errors: { wallet: ["Not enough"] } } } : { json: confirmedReply() }) });
  await toPayment(page);
  await chooseWallet(page);
  await payButton(page).click();
  await expect(result(page)).toHaveAttribute("data-booking-result", "failure");
  await expect(result(page)).toContainText("Insufficient wallet balance");
  await expect(result(page).getByRole("link", { name: "Top Up Wallet" })).toHaveAttribute("href", "/wallet");
  await page.waitForTimeout(500);
  expect(calls.confirm).toHaveLength(1);
  await result(page).locator("[data-action=retry-wallet]").click();
  await expect(result(page)).toHaveAttribute("data-booking-result", "confirmed");
  expect(calls.confirm).toHaveLength(2);
  expect(calls.draft).toHaveLength(1);
});

test("a 409 reads the status instead of confirming again", async ({ page }) => {
  await page.clock.install();
  const calls = await mock(page, { confirm: () => ({ status: 409, json: { message: "already" } }), status: () => ({ json: processingReply() }) });
  await toPayment(page);
  await chooseWallet(page);
  await payButton(page).click();
  await expect(result(page)).toHaveAttribute("data-booking-result", "processing");
  await page.clock.runFor(15_000);
  expect(calls.confirm).toHaveLength(1);
  expect(calls.status.length).toBeGreaterThanOrEqual(1);
});

test("a dropped connection during the confirmation reads the status and never resends", async ({ page }) => {
  await page.clock.install();
  const calls = await mock(page, { confirm: () => ({ abort: true }), status: (_request, call) => ({ json: call < 2 ? processingReply() : confirmedReply() }) });
  await toPayment(page);
  await chooseWallet(page);
  await payButton(page).click();
  await expect(result(page).locator("[data-chip=booking]")).toContainText("Not confirmed yet");
  await expect(result(page)).not.toContainText("Booking not confirmed");
  await page.clock.runFor(15_000);
  await expect(result(page)).toHaveAttribute("data-booking-result", "confirmed");
  expect(calls.confirm).toHaveLength(1);
});

/*
 * ETG-02: wallet settlement compatibility. The wallet checkout reuses the ETG-01/ETG-06 confirmation logic, so the same
 * rules hold: one confirm, status reads after anything unclear, the backend's payment object as the only source of
 * truth, and "confirmed" only when status, state and time all say so. Mocked replies only; nothing is booked or charged.
 */
test("ETG-02: a 409 is followed by status reads until the backend settles it, with one confirm", async ({ page }) => {
  await page.clock.install();
  const calls = await mock(page, { confirm: () => ({ status: 409, json: { message: "already" } }), status: (_request, call) => ({ json: call < 3 ? processingReply() : confirmedReply() }) });
  await toPayment(page);
  await chooseWallet(page);
  await payButton(page).click();
  await expect(result(page)).toHaveAttribute("data-booking-result", "processing");
  await expect(result(page)).not.toContainText("Your booking is confirmed");
  await page.clock.runFor(30_000);
  await expect(result(page)).toHaveAttribute("data-booking-result", "confirmed");
  expect(calls.confirm).toHaveLength(1);
  expect(calls.status.length).toBeGreaterThanOrEqual(3);
  expect(calls.draft).toHaveLength(1);
});

test("ETG-02: failure_received is finalizing, polling continues, and the settled outcome is shown", async ({ page }) => {
  await page.clock.install();
  const calls = await mock(page, { confirm: () => ({ json: processingReply({ confirmation_state: "failure_received" }) }), status: (_request, call) => ({ json: call < 2 ? processingReply({ confirmation_state: "failure_received" }) : confirmedReply() }) });
  await toPayment(page);
  await chooseWallet(page);
  await payButton(page).click();
  await expect(result(page)).toContainText("Finalizing booking outcome");
  await expect(result(page)).not.toContainText("Booking not confirmed");
  await page.clock.runFor(2_000); // first read (1.5 s): still failure_received
  await expect(result(page)).toContainText("Finalizing booking outcome");
  await page.clock.runFor(7_000); // the next reads settle it
  await expect(result(page)).toHaveAttribute("data-booking-result", "confirmed");
  expect(calls.confirm).toHaveLength(1);
});

test("ETG-02: coming back online reads the status once and never confirms again", async ({ page }) => {
  await page.clock.install();
  let settled = false;
  const calls = await mock(page, { confirm: () => ({ abort: true }), status: () => ({ json: settled ? confirmedReply() : processingReply() }) });
  await toPayment(page);
  await chooseWallet(page);
  await payButton(page).click();
  await expect(result(page).locator("[data-chip=booking]")).toContainText("Not confirmed yet");
  await page.clock.runFor(1_600); // the first status read: still processing
  await expect(result(page)).toHaveAttribute("data-booking-result", "processing");
  const seen = calls.status.length;
  settled = true;
  await page.context().setOffline(true);
  await page.context().setOffline(false);
  await expect(result(page)).toHaveAttribute("data-booking-result", "confirmed");
  expect(calls.status.length).toBeGreaterThan(seen);
  expect(calls.confirm).toHaveLength(1);
});

test("a confirmed status and state without the optional confirmation time still show Booking Confirmed at once", async ({ page }) => {
  const calls = await mock(page, { confirm: () => ({ json: confirmedReply({ confirmed_at: null }) }) });
  await toPayment(page);
  await chooseWallet(page);
  await payButton(page).click();
  await expect(result(page)).toHaveAttribute("data-booking-result", "confirmed");
  await expect(result(page)).toContainText("Your booking is confirmed");
  // The date row is simply left out; nothing is invented, and nothing is read again or sent again.
  await expect(result(page).locator("[data-confirmed-on]")).toHaveCount(0);
  await expect(result(page).locator("[data-summary=confirmed-at]")).toHaveCount(0);
  expect(calls.confirm).toHaveLength(1);
  expect(calls.status).toHaveLength(0);
});

test("a confirmed status with the state still processing is not shown as confirmed", async ({ page }) => {
  await mock(page, { confirm: () => ({ json: confirmedReply({ confirmation_state: "processing" }) }) });
  await toPayment(page);
  await chooseWallet(page);
  await payButton(page).click();
  await expect(result(page)).not.toHaveAttribute("data-booking-result", "confirmed");
  await expect(result(page)).not.toContainText("Your booking is confirmed");
});

test("ETG-02: the payment object decides the wallet wording; the agency price and any balance change are never shown", async ({ page }) => {
  await mock(page, { confirm: () => ({ json: confirmedReply() }) });
  await toPayment(page);
  await chooseWallet(page);
  await payButton(page).click();
  await expect(result(page)).toHaveAttribute("data-booking-result", "confirmed");
  await expect(result(page).locator("[data-summary=customer-price]")).toContainText("450.00");
  await expect(page.locator("body")).not.toContainText("414.18");
  await expect(page.locator("body")).not.toContainText(/agency (purchase )?price|amount payable|remaining balance/i);
});

test("a reload during processing starts nothing: no second draft and no second payment", async ({ page }) => {
  const calls = await mock(page, { confirm: () => ({ json: processingReply() }) });
  await toPayment(page);
  await chooseWallet(page);
  await payButton(page).click();
  await expect(result(page)).toHaveAttribute("data-booking-result", "processing");
  await page.reload();
  // The room list is back (a reload never resumes a checkout), and nothing was sent again.
  await expect(page.getByRole("heading", { name: "Rooms & Boards" })).toBeVisible();
  await expect(page.locator("[data-booking-result]")).toHaveCount(0);
  expect(calls.draft).toHaveLength(1);
  expect(calls.confirm).toHaveLength(1);
});

test("Arabic desktop and phone: the wallet card and the confirmed screen fit with no sideways scroll", async ({ page }) => {
  await mock(page, { locale: "ar" });
  await toPayment(page);
  await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
  await chooseWallet(page);
  await expect(page.locator("[data-payment-method=wallet]")).toContainText("محفظة رويال");
  await expect(payButton(page)).toHaveText("ادفع بالمحفظة واحجز");
  const overflow = () => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(await overflow()).toBeLessThanOrEqual(0);
  await payButton(page).click();
  await expect(result(page)).toHaveAttribute("data-booking-result", "confirmed");
  await expect(result(page)).toContainText("تم تأكيد حجزك!");
  for (const width of [1280, 768, 390, 375, 320]) {
    await page.setViewportSize({ width, height: 900 });
    expect(await overflow(), `${width}px`).toBeLessThanOrEqual(0);
  }
});

test("English phone: payment cards and the confirmed screen have no sideways scroll, with 44px targets", async ({ page }) => {
  await mock(page);
  await page.setViewportSize({ width: 375, height: 800 });
  await toPayment(page);
  await chooseWallet(page);
  const overflow = () => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(await overflow()).toBeLessThanOrEqual(0);
  const target = await payButton(page).boundingBox();
  expect(target!.height).toBeGreaterThanOrEqual(43.9);
  await payButton(page).click();
  await expect(result(page)).toHaveAttribute("data-booking-result", "confirmed");
  expect(await overflow()).toBeLessThanOrEqual(0);
});

test("keyboard: the payment methods are one radio group", async ({ page }) => {
  await mock(page);
  await toPayment(page);
  await methodRadio(page, "wallet").focus();
  await page.keyboard.press("Space");
  await expect(methodRadio(page, "wallet")).toBeChecked();
  await page.keyboard.press("ArrowDown");
  await expect(methodRadio(page, "bank")).toBeChecked();
});

test("polling schedule: quick start, backing off, never above the status limit", () => {
  expect(pollDelay(0)).toBe(1500);
  const delays = Array.from({ length: 40 }, (_, attempt) => pollDelay(attempt));
  for (let i = 1; i < delays.length; i += 1) expect(delays[i]).toBeGreaterThanOrEqual(delays[i - 1]);
  expect(delays.at(-1)).toBe(10_000);
  // Any 60 seconds hold at most 12 reads (the endpoint allows 30 a minute).
  let busiest = 0;
  for (let from = 0; from < delays.length; from += 1) {
    let at = 0, count = 0;
    for (let i = from; i < delays.length && at < 60_000; i += 1) { at += delays[i]; if (at <= 60_000) count += 1; }
    busiest = Math.max(busiest, count);
  }
  expect(busiest).toBeLessThanOrEqual(12);
});

test("status reads never overlap, even when the reply is slow", async ({ page }) => {
  await page.clock.install();
  const calls = await mock(page, { confirm: () => ({ json: processingReply() }), status: () => ({ json: processingReply(), delay: 1200 }) });
  await toPayment(page);
  await chooseWallet(page);
  await payButton(page).click();
  await expect(result(page)).toHaveAttribute("data-booking-result", "processing");
  for (let i = 0; i < 6; i += 1) { await page.clock.runFor(5_000); await page.waitForTimeout(1_400); }
  expect(calls.status.length).toBeGreaterThanOrEqual(2);
  expect(calls.maxStatusInflight).toBe(1);
  expect(calls.confirm).toHaveLength(1);
});

test("polling stops at a terminal state and at the end of the three-minute window", async ({ page }) => {
  await page.clock.install();
  const done = await mock(page, { confirm: () => ({ json: processingReply() }), status: () => ({ json: confirmedReply() }) });
  await toPayment(page);
  await chooseWallet(page);
  await payButton(page).click();
  await page.clock.runFor(2_000);
  await expect(result(page)).toHaveAttribute("data-booking-result", "confirmed");
  const seen = done.status.length;
  await page.clock.runFor(120_000);
  expect(done.status).toHaveLength(seen);
});

test("a supplier that stays quiet: the reads stop after three minutes, and nothing is confirmed again", async ({ page }) => {
  await page.clock.install();
  const calls = await mock(page, { confirm: () => ({ json: processingReply() }), status: () => ({ json: processingReply() }) });
  await toPayment(page);
  await chooseWallet(page);
  await payButton(page).click();
  await page.clock.runFor(185_000);
  await expect(result(page).getByText("Still in progress. Check again later")).toBeVisible();
  const seen = calls.status.length;
  expect(seen).toBeLessThanOrEqual(30);
  await page.clock.runFor(120_000);
  expect(calls.status).toHaveLength(seen);
  expect(calls.confirm).toHaveLength(1);
  // The manual refresh stays available, and it reads (it never confirms).
  await result(page).getByRole("button", { name: "Refresh Status" }).click();
  await expect.poll(() => calls.status.length).toBe(seen + 1);
  expect(calls.confirm).toHaveLength(1);
});

/* The Result step has no booking-summary sidebar in any state; the earlier steps keep it. */
const resultStates: [string, Options][] = [
  ["supplier processing", { confirm: () => ({ json: processingReply() }) }],
  ["finalizing", { confirm: () => ({ json: processingReply({ confirmation_state: "failure_received" }) }) }],
  ["manual review", { confirm: () => ({ json: processingReply({ confirmation_state: "form_unknown" }) }) }],
  ["failed", { confirm: () => ({ json: { booking_id: BOOKING, status: "failed", confirmation_state: "failed", confirmed_at: null, payment: null } }) }],
  ["confirmed", { confirm: () => ({ json: confirmedReply() }) }],
  ["backend refusal (insufficient funds)", { confirm: () => ({ status: 422, json: { errors: { wallet: ["Insufficient wallet balance."] } } }) }],
];
for (const [name, options] of resultStates) {
  test(`Result step, ${name}: no summary sidebar, everything essential in the page, no agency price`, async ({ page }) => {
    await mock(page, options);
    await toPayment(page);
    // Step 4 still has the sidebar.
    await expect(page.locator("[data-booking-summary]")).toBeVisible();
    await chooseWallet(page);
    await payButton(page).click();
    await expect(result(page)).toBeVisible();
    await expect(page.locator("[data-booking-stage]")).toHaveAttribute("data-booking-stage", "5");
    await expect(page.locator("[data-booking-summary]")).toHaveCount(0);
    await expect(page.locator("[data-booking-stage] aside")).toHaveCount(0);
    for (const fact of ["Test Room", "Dec 10, 2030", "Dec 12, 2030", "Laila Hassan"]) await expect(result(page)).toContainText(fact);
    await expect(result(page).locator("[data-result-policy]")).toContainText("Cancellation policy");
    await expect(result(page).locator("[data-summary=customer-price], [data-stay-summary]").first()).toBeVisible();
    await expect(page.locator("body")).not.toContainText(/414\.18|agency (purchase )?price|amount payable|remaining balance/i);
  });
}

test("Booking Confirmed: success hero, reference copy with feedback, stay, payment, documents and the actions", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await mock(page, { confirm: () => ({ json: confirmedReply() }) });
  await toPayment(page);
  await chooseWallet(page);
  await payButton(page).click();
  const screen = result(page);
  await expect(screen).toHaveAttribute("data-booking-result", "confirmed");
  await expect(screen.getByRole("heading", { name: "Your booking is confirmed!" })).toBeVisible();
  await expect(screen.locator("[data-confirmed-on]")).toContainText("Dec 1, 2030");
  await expect(screen.locator("[data-booking-reference-value]")).toHaveText("HTL-TEST0000000001");
  await screen.getByRole("button", { name: "Copy booking reference" }).click();
  await expect(screen.getByRole("button", { name: "Booking reference copied" })).toBeVisible();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe("HTL-TEST0000000001");
  for (const fact of ["Hotel and stay", "Meal plan", "Nights", "Lead guest", "Laila Hassan", "Payment summary", "Royal Wallet", "Paid", "USD 450.00", "Booking documents"]) await expect(screen).toContainText(fact);
  await expect(screen.locator("[data-document=invoice]")).toHaveAttribute("data-document-state", "issued");
  await expect(screen.locator("[data-document=voucher]")).toHaveAttribute("data-document-state", "preparing");
  await expect(screen.getByRole("link", { name: "View My Booking" })).toHaveAttribute("href", `/bookings/${BOOKING}`);
  await expect(screen.getByRole("link", { name: "Back to Hotel Search" })).toBeVisible();
});

for (const locale of ["en", "ar"] as const) {
  test(`${locale}: every result screen fits all eight widths, with no horizontal scroll or overlapping cards`, async ({ page }) => {
    test.setTimeout(120_000);
    await mock(page, { locale, confirm: () => ({ json: processingReply() }), status: () => ({ json: processingReply() }) });
    await toPayment(page);
    await chooseWallet(page);
    await payButton(page).click();
    await expect(result(page)).toBeVisible();
    for (const width of [1920, 1440, 1280, 1024, 768, 390, 375, 320]) {
      await page.setViewportSize({ width, height: 900 });
      await page.waitForTimeout(150);
      expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), `${width}`).toBeLessThanOrEqual(0);
      const cards = await page.evaluate(() => [...document.querySelectorAll("[data-booking-result] > section, [data-booking-result] > div")].map((node) => { const r = node.getBoundingClientRect(); return [r.top, r.bottom, r.left, r.right]; }));
      for (let i = 1; i < cards.length; i += 1) expect(cards[i][0], `${width} card ${i}`).toBeGreaterThanOrEqual(cards[i - 1][0] - 1);
      expect(cards.every(([, , left, right]) => left >= -1 && right <= width + 1), `${width}`).toBe(true);
    }
    if (locale === "ar") await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
  });
}

test("reduced motion: the processing ring, the progress bar and the entrance do not animate", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await mock(page, { confirm: () => ({ json: processingReply() }), status: () => ({ json: processingReply() }) });
  await toPayment(page);
  await chooseWallet(page);
  await payButton(page).click();
  await expect(result(page)).toBeVisible();
  const names = await page.evaluate(() => {
    const hero = document.querySelector("[data-booking-result] section")!;
    const mark = hero.querySelector("span[aria-hidden]")!;
    return [getComputedStyle(document.querySelector("[data-booking-result]")!).animationName, getComputedStyle(mark, "::after").animationName, getComputedStyle(hero, "::before").animationName];
  });
  expect(names).toEqual(["none", "none", "none"]);
});

/*
 * Screenshots for visual review: only when asked (WALLET_SHOTS=<folder>), never part of a normal run.
 * Every scenario is captured in English and Arabic; the key ones at all eight widths.
 */
const SHOT_WIDTHS = [1920, 1440, 1280, 1024, 768, 390, 375, 320];
const FEW_WIDTHS = [1440, 768, 390];
for (const locale of ["en", "ar"] as const) {
  test(`screenshots: wallet checkout and results (${locale})`, async ({ page }) => {
    const dir = process.env.WALLET_SHOTS;
    test.skip(!dir, "set WALLET_SHOTS to a folder to capture");
    test.setTimeout(600_000);
    const shoot = async (name: string, widths: number[], target?: string) => {
      for (const width of widths) {
        await page.setViewportSize({ width, height: 900 });
        await page.waitForTimeout(250);
        await page.screenshot({ path: `${dir}/${locale}/${name}-${width}.png`, fullPage: true });
      }
      void target;
    };
    // Step 04: both cards, the wallet chosen with a sufficient balance, then the bank.
    await mock(page, { locale });
    await toPayment(page);
    await shoot("step4-nothing-chosen", FEW_WIDTHS);
    await chooseWallet(page);
    await shoot("step4-wallet-sufficient", SHOT_WIDTHS);
    await methodCard(page, "bank").click();
    await shoot("step4-bank-selected", FEW_WIDTHS);
    await chooseWallet(page);
    await page.setViewportSize({ width: 1440, height: 1000 });
    await payButton(page).click();
    await expect(result(page)).toHaveAttribute("data-booking-result", "confirmed");
    await shoot("booking-confirmed", SHOT_WIDTHS);
  });

  test(`screenshots: wallet states and outcomes (${locale})`, async ({ browser }) => {
    const dir = process.env.WALLET_SHOTS;
    test.skip(!dir, "set WALLET_SHOTS to a folder to capture");
    test.setTimeout(600_000);
    const scenarios: [string, Options, boolean][] = [
      ["step4-wallet-insufficient", { finance: () => ({ json: finance(10_000) }) }, false],
      ["step4-wallet-zero", { finance: () => ({ json: finance(0) }) }, false],
      ["step4-wallet-unavailable", { finance: () => ({ status: 503, json: {} }) }, false],
      ["result-processing", { confirm: () => ({ json: processingReply() }) }, true],
      ["result-finalizing", { confirm: () => ({ json: processingReply({ confirmation_state: "failure_received" }) }) }, true],
      ["result-manual-review", { confirm: () => ({ json: processingReply({ confirmation_state: "form_unknown" }) }) }, true],
      ["result-failed", { confirm: () => ({ json: { booking_id: BOOKING, status: "failed", confirmation_state: "failed", confirmed_at: null, payment: null } }) }, true],
      ["result-insufficient-at-backend", { confirm: () => ({ status: 422, json: { errors: { wallet: ["Insufficient wallet balance."] } } }) }, true],
    ];
    for (const [name, options, pay] of scenarios) {
      const context = await browser.newContext();
      const shot = await context.newPage();
      await mock(shot, { ...options, locale });
      await toPayment(shot);
      await chooseWallet(shot);
      if (pay) await payButton(shot).click();
      await shot.waitForTimeout(600);
      for (const width of FEW_WIDTHS) {
        await shot.setViewportSize({ width, height: 900 });
        await shot.waitForTimeout(250);
        await shot.screenshot({ path: `${dir}/${locale}/${name}-${width}.png`, fullPage: true });
      }
      await context.close();
    }
  });
}
