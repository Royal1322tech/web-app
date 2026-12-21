import { expect, test, type Page, type Request } from "@playwright/test";
import { decimalToMinor, payLaterOption, readCheckout, readPaymentOptions } from "../src/features/finance/currency-checkout";
import { walletChargeCents, walletReadinessFor } from "../src/features/finance/wallet-rules";

/*
 * FIX-01: multi-currency checkout (USD, EGP, SAR), against MOCKED api.royal.test replies (port 4176). No real booking,
 * payment, debit or bank transfer. The server's `checkout` block carries the selected-currency total and the separate
 * USD wallet charge; the screen shows those and never converts. Agency price is never shown.
 */
const APP = "http://127.0.0.1:4176";
const COMPANY = "8f14e45f-ceea-467a-9575-3c4b1f0b5c1a";
const TOKEN = "12|mocked-sanctum-token";
const BOOKING = "b6f0c1d2-0000-4000-8000-000000000001";
const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "Accept, Authorization, Content-Type, X-Locale, Idempotency-Key", "Access-Control-Allow-Methods": "GET, POST, OPTIONS" };
const profile = { message: "ok", data: { user: { id: 7, name: "Laila Hassan", email: "laila@example.com" }, company: { id: COMPANY, name: "Nile Gate Tours", legal_name: "Nile Gate Tours LLC", display_name: "Nile Gate Tours", status: "approved", account_currency: "USD", preferred_locale: "en", country_code: "EG", city: "Alexandria", address: "1 Corniche Road", business_type: "travel_agency", registration_no: "CR-1", tax_no: null, employee_count: 12 }, membership: { role_code: "company_admin", status: "active" } } };
const customers = { current_page: 1, data: [{ id: "9a1b2c3d-4e5f-4a6b-8c7d-0e1f2a3b4c5d", first_name: "Nour", last_name: "Adel", email: "nour@example.test", phone: null, created_at: "2030-11-01T10:00:00+00:00", updated_at: "2030-11-01T10:00:00+00:00" }], last_page: 1, per_page: 20, total: 1 };
const draft = { customer_id: customers.data[0].id, order_id: "o-1", order_no: "ORD-TEST0000000001", booking_id: BOOKING, booking_no: "HTL-TEST0000000001", status: "draft", currency: "USD", customer_total: "450.00", agency_purchase_price: "414.18", next_step: "confirm", payment_collected: false, supplier_booking_created: false };
const roomsUrl = `${APP}/hotels/rooms/8675779?${new URLSearchParams({ destination: "dubai", nationality: "EG", checkIn: "2030-12-10", checkOut: "2030-12-12", rooms: JSON.stringify([{ adults: 1, childAges: [] }]) })}`;
const account = { id: 1, bank_name: "Test Bank", account_name: "Royal Test Account", account_number: "000123456789", iban: null };
const finance = (availableCents: number, currency = "USD") => ({ account: { currency, wallet_cents: availableCents, wallet_reserved_cents: 0, wallet_available_cents: availableCents, credit_limit_cents: 0, credit_used_cents: 0, credit_available_cents: 0, credit_frozen: false, total_available_cents: availableCents }, entries: [] });
const confirmedReply = (extra: Record<string, unknown> = {}) => ({ booking_id: BOOKING, status: "confirmed", confirmation_state: "confirmed", confirmed_at: "2030-12-01T10:00:00+00:00", payment: { mode: "pay_now", status: "paid", deadline_at: null, paid_at: "2030-12-01T09:59:30+00:00", under_review: false, cancellation_state: null, documents: { invoice_available: true, voucher_available: false } }, ...extra });
const PREFS = "royal-vacation.travel-preferences";
type Currency = "USD" | "EGP" | "SAR";
const AMOUNT: Record<Currency, { amount: string; minor: number; wallet: number }> = {
  USD: { amount: "450.00", minor: 45000, wallet: 45000 },
  EGP: { amount: "2750.00", minor: 275000, wallet: 5500 },
  SAR: { amount: "206.25", minor: 20625, wallet: 5500 },
};
const checkoutFor = (currency: Currency, extra: Record<string, unknown> = {}) => ({ currency, amount: AMOUNT[currency].amount, amount_minor: AMOUNT[currency].minor, wallet_currency: "USD", wallet_amount_minor: AMOUNT[currency].wallet, ...extra });
const priceFor = (currency: Currency) => ({ verified: true, selling_price: AMOUNT[currency].amount, agency_purchase_price: "414.18", currency, price_on_request: false });
const transfer = (currency: Currency, status = "instructions", extra: Record<string, unknown> = {}) => ({ id: 41, reference: "BT-REF-1", amount_cents: AMOUNT[currency].minor, currency, wallet_credit_cents: AMOUNT[currency].wallet, exchange_rate: "50.000000000000", bank_snapshot: JSON.stringify({ bank_name: "Test Bank", account_name: "Royal Test Account", account_number: "000123456789", iban: null, currency }), status, expires_at: "2030-12-01T10:10:00+00:00", has_receipt: false, rejection_reason: null, confirmation_state: null, ...extra });

type Reply = { status?: number; json?: unknown; abort?: boolean };
type Handler = (request: Request, call: number) => Reply;
interface Options {
  currency?: Currency; checkout?: unknown; paymentOptions?: unknown; locale?: "en" | "ar"; prefs?: Currency;
  finance?: Handler; draft?: Handler; confirm?: Handler; status?: Handler; accounts?: Handler; instructions?: Handler; pay?: Handler; booking?: Handler;
}
const names = ["finance", "draft", "confirm", "status", "accounts", "instructions", "pay", "rooms", "prebook", "booking"] as const;

async function mock(page: Page, options: Options = {}) {
  const calls = Object.fromEntries(names.map((name) => [name, [] as Request[]])) as Record<(typeof names)[number], Request[]>;
  const currency = options.currency ?? "EGP";
  const checkout = "checkout" in options ? options.checkout : checkoutFor(currency);
  await page.addInitScript(({ token, companyId, locale, prefs, key }) => {
    if (!sessionStorage.getItem("royal-travel.b2b-session.v1")) sessionStorage.setItem("royal-travel.b2b-session.v1", JSON.stringify({ token, expiresAt: Date.now() + 3_600_000, companyId }));
    localStorage.setItem("royal-vacation.locale", locale);
    if (!localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify({ currency: prefs, nationality: "EG" }));
  }, { token: TOKEN, companyId: COMPANY, locale: options.locale ?? "en", prefs: options.prefs ?? currency, key: PREFS });
  const rate = priceFor(currency);
  await page.route("https://api.royal.test/**", async (route) => {
    const incoming = route.request();
    if (incoming.method() === "OPTIONS") return route.fulfill({ status: 204, headers: cors });
    const url = new URL(incoming.url());
    const path = url.pathname;
    const reply = (value: Reply) => (value.abort ? route.abort("connectionrefused") : route.fulfill({ status: value.status ?? 200, headers: cors, json: value.json ?? {} }));
    const handle = (name: (typeof names)[number], handler: Handler | undefined, fallback: Reply) => { calls[name].push(incoming); return reply(handler ? handler(incoming, calls[name].length) : fallback); };
    const statusReply = (extra: Record<string, unknown> = {}) => ({ ...confirmedReply(), ...(checkout ? { checkout } : {}), ...extra });
    if (path === "/api/v1/b2b/me") return reply({ json: profile });
    if (path === "/api/v1/b2b/notifications/unread-count") return reply({ json: { unread_count: 0 } });
    if (path === "/api/v1/foundation-check") return reply({ json: { locale: "en", direction: "ltr" } });
    if (path === "/api/v1/b2b/finance") return handle("finance", options.finance, { json: finance(100_000) });
    if (path.endsWith("/rooms/select")) return reply({ json: { selection_token: "b".repeat(48), expires_in_seconds: 600, room_name: "Test Room", price: rate, next_step: "prebook" } });
    if (path.endsWith("/rooms/prebook")) { calls.prebook.push(incoming); return reply({ json: { status: "rechecked", review_token: "c".repeat(48), expires_in_seconds: 600, price_changed: false, review_required: true, room_name: "Test Room", price: rate, booking_enabled: false, ...(checkout ? { checkout } : {}), ...("paymentOptions" in options ? { payment_options: options.paymentOptions } : { payment_options: [{ mode: "pay_now", deadline_at: null }] }) } }); }
    if (path.endsWith("/rooms")) { calls.rooms.push(incoming); const body = incoming.postDataJSON() as { currency?: Currency }; const shown = body.currency ?? currency; return reply({ json: { hotel_hid: 8675779, rooms_token: "a".repeat(48), expires_in_seconds: 900, total: 1, rooms: [{ rate_index: 0, room_name: "Test Room", bedding_type: "double", meal_name: "breakfast", has_breakfast: true, price: priceFor(shown), selectable: true, booking_enabled: false }] } }); }
    if (path === "/api/v1/b2b/customers") return reply({ json: customers });
    if (path === "/api/v1/b2b/bookings/draft") return handle("draft", options.draft, { status: 201, json: { ...draft, ...(checkout ? { checkout } : {}), payment: { mode: "pay_now", status: "unpaid", amount_minor: 45000, currency: "USD", deadline_at: null, paid_at: null, can_pay: false, under_review: false, cancellation_state: null, documents: { invoice_available: false, voucher_available: false } } } });
    if (path === `/api/v1/b2b/bookings/${BOOKING}/confirm`) return handle("confirm", options.confirm, { json: statusReply() });
    if (path === `/api/v1/b2b/bookings/${BOOKING}/status`) return handle("status", options.status, { json: statusReply() });
    if (path === `/api/v1/b2b/bookings/${BOOKING}/pay`) return handle("pay", options.pay, { json: { data: { booking_id: BOOKING, payment: { ...confirmedReply().payment, status: "paid", can_pay: false } } } });
    if (path === `/api/v1/b2b/bookings/${BOOKING}`) return handle("booking", options.booking, { json: { data: { ...draft, status: "confirmed", confirmation_state: "confirmed", confirmed_at: "2030-12-01T10:00:00+00:00", can_resume_draft: false, guests: [], ...(checkout ? { checkout } : {}) } } });
    if (path === "/api/v1/b2b/wallet-topups/bank-accounts") return handle("accounts", options.accounts, { json: [{ ...account, currency: url.searchParams.get("currency") ?? "USD", is_active: true }, { ...account, id: 2, bank_name: "Closed Bank", currency: url.searchParams.get("currency") ?? "USD", is_active: false }, { ...account, id: 3, bank_name: "Other Currency Bank", currency: "SAR", is_active: true }] });
    if (path === "/api/v1/b2b/wallet-topups/instructions") return handle("instructions", options.instructions, { status: 201, json: transfer(currency) });
    if (path === "/api/v1/b2b/wallet-topups/41") return reply({ json: transfer(currency, "instructions") });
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
const card = (page: Page, which: "wallet" | "bank-transfer" | "pay-later") => page.locator(`[data-payment-method=${which}] > label`);
const payButton = (page: Page) => page.locator("[data-pay-action]");
const result = (page: Page) => page.locator("[data-booking-result]");

test("helpers: the checkout block is read as sent, and anything inconsistent is dropped", () => {
  expect(readCheckout(checkoutFor("EGP"))).toMatchObject({ currency: "EGP", amount: "2750.00", amount_minor: 275000, wallet_amount_minor: 5500 });
  expect(readCheckout({ ...checkoutFor("EGP"), amount: 2750 })).toBeNull(); // the amount is a decimal string, as the contract says
  expect(readCheckout(checkoutFor("EGP", { amount_minor: 275001 }))).toBeNull();
  expect(readCheckout(checkoutFor("EGP", { currency: "EUR" }))).toBeNull();
  expect(readCheckout(checkoutFor("EGP", { wallet_currency: "EGP" }))).toBeNull();
  expect(readCheckout(checkoutFor("EGP", { wallet_amount_minor: 0 }))).toBeNull();
  expect(readCheckout(null)).toBeNull();
  expect(decimalToMinor("2750.00")).toBe(275000);
  expect(decimalToMinor("0.5")).toBe(50);
  expect(decimalToMinor("abc")).toBeNull();
  // The wallet is compared with wallet_amount_minor (USD cents), never with the local amount.
  expect(walletChargeCents(readCheckout(checkoutFor("EGP")), "2750.00", "EGP")).toBe(5500);
  expect(walletReadinessFor(5500, 5500)).toBe("sufficient");
  expect(walletReadinessFor(5499, 5500)).toBe("insufficient");
  expect(walletReadinessFor(100_000, null)).toBe("unknown");
  // Without a checkout, only a USD price qualifies.
  expect(walletChargeCents(null, "450.00", "USD")).toBe(45000);
  expect(walletChargeCents(null, "2750.00", "EGP")).toBeNull();
});

test("helpers: Pay Later is offered only when advertised and still ahead of its deadline", () => {
  const options = readPaymentOptions([{ mode: "pay_now", deadline_at: null }, { mode: "pay_later", deadline_at: "2030-12-05T10:00:00+00:00" }, { mode: "pay_later", deadline_at: null }, { mode: "installments" }, "x"]);
  expect(options.map((option) => option.mode)).toEqual(["pay_now", "pay_later"]);
  expect(payLaterOption(options, Date.parse("2030-12-01T00:00:00Z"))?.deadline_at).toBe("2030-12-05T10:00:00+00:00");
  expect(payLaterOption(options, Date.parse("2030-12-06T00:00:00Z"))).toBeNull();
  expect(payLaterOption(readPaymentOptions([{ mode: "pay_now", deadline_at: null }]), 0)).toBeNull();
  expect(readPaymentOptions(undefined)).toEqual([]);
});

for (const currency of ["EGP", "SAR"] as const) {
  test(`${currency}: the rooms request carries the currency; payment shows the local total and the separate USD wallet charge`, async ({ page }) => {
    const calls = await mock(page, { currency });
    await toPayment(page);
    expect(calls.rooms[0].postDataJSON()).toMatchObject({ currency });
    await expect(page.locator("[data-price=customer-preview]")).toContainText(`${currency} ${Number(AMOUNT[currency].amount).toFixed(2)}`);
    await card(page, "wallet").click();
    await expect(page.locator("[data-price=wallet-charge]")).toContainText("USD 55.00");
    await expect(page.locator("[data-wallet-charge]")).toContainText("USD 55.00");
    await expect(page.locator("[data-wallet-unsupported]")).toHaveCount(0);
    await expect(page.locator("[data-sidebar-wallet-charge]")).toContainText("USD 55.00");
    await expect(page.locator("body")).not.toContainText("414.18");
  });
}

test("the wallet is checked against the USD charge: 54.99 is short, 55.00 is enough", async ({ page }) => {
  await mock(page, { finance: () => ({ json: finance(5499) }) });
  await toPayment(page);
  await card(page, "wallet").click();
  await expect(page.locator("[data-wallet-chip]")).toHaveAttribute("data-wallet-chip", "insufficient");
  await expect(payButton(page)).toBeDisabled();
  const ok = await page.context().newPage();
  await mock(ok, { finance: () => ({ json: finance(5500) }) });
  await toPayment(ok);
  await card(ok, "wallet").click();
  await expect(ok.locator("[data-wallet-chip]")).toHaveAttribute("data-wallet-chip", "sufficient");
  await expect(payButton(ok)).toBeEnabled();
});

test("EGP wallet payment: one draft without payment_mode, one confirm, Booking Confirmed in EGP", async ({ page }) => {
  const calls = await mock(page);
  await toPayment(page);
  await card(page, "wallet").click();
  await payButton(page).dblclick();
  await expect(result(page)).toHaveAttribute("data-booking-result", "confirmed");
  expect(calls.draft).toHaveLength(1);
  expect(calls.draft[0].postDataJSON()).not.toHaveProperty("payment_mode");
  expect(calls.draft[0].headers()["idempotency-key"]).toMatch(/^draft_[a-f0-9]{32}$/);
  expect(calls.confirm).toHaveLength(1);
  expect(calls.confirm[0].postDataJSON()).toEqual({ accept_price: true });
  await expect(page.locator("[data-summary=customer-price]")).toContainText("EGP 2750.00");
  await expect(page.locator("body")).not.toContainText("414.18");
});

test("a checkout that is missing or inconsistent leaves EGP unpayable instead of guessing", async ({ page }) => {
  const calls = await mock(page, { checkout: null });
  await toPayment(page);
  await expect(page.locator("[data-wallet-unsupported]")).toBeVisible();
  await expect(card(page, "wallet").locator("input")).toBeDisabled();
  await expect(page.locator("[data-bank-method-unavailable]")).toBeVisible();
  expect(calls.finance).toHaveLength(0);
  expect(calls.accounts).toHaveLength(0);
});

test("a legacy USD review without a checkout still pays with the wallet from its customer price", async ({ page }) => {
  const calls = await mock(page, { currency: "USD", checkout: null });
  await toPayment(page);
  await card(page, "wallet").click();
  await expect(page.locator("[data-price=wallet-charge]")).toHaveCount(0);
  await payButton(page).click();
  await expect(result(page)).toHaveAttribute("data-booking-result", "confirmed");
  expect(calls.confirm).toHaveLength(1);
});

test("a draft settled at another amount than the one accepted is never confirmed", async ({ page }) => {
  const calls = await mock(page, { draft: () => ({ status: 201, json: { ...draft, checkout: checkoutFor("EGP", { amount: "2800.00", amount_minor: 280000, wallet_amount_minor: 5600 }) } }) });
  await toPayment(page);
  await card(page, "wallet").click();
  await payButton(page).click();
  await expect(result(page)).toHaveAttribute("data-booking-result", "price-changed");
  expect(calls.confirm).toHaveLength(0);
});

test("changing the currency restarts discovery with a new rooms request and drops the review", async ({ page }) => {
  const calls = await mock(page, { currency: "USD", checkout: null });
  await page.goto(roomsUrl);
  await button(page, "Select room", "اختيار الغرفة").click();
  await expect(page.locator("[data-rooms-state=review]")).toBeVisible();
  expect(calls.rooms).toHaveLength(1);
  expect(calls.rooms[0].postDataJSON()).toMatchObject({ currency: "USD" });
  await page.evaluate((key) => { localStorage.setItem(key, JSON.stringify({ currency: "EGP", nationality: "EG" })); window.dispatchEvent(new Event("rv-preferences")); }, PREFS);
  await expect.poll(() => calls.rooms.length).toBe(2);
  expect(calls.rooms[1].postDataJSON()).toMatchObject({ currency: "EGP" });
  await expect(page.locator("[data-rooms-state=review]")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Select room" })).toBeVisible();
});

test("bank transfer in EGP asks for EGP accounts, shows only active ones, and sends exactly checkout.amount_minor", async ({ page }) => {
  const calls = await mock(page);
  await toPayment(page);
  await card(page, "bank-transfer").click();
  expect(new URL(calls.accounts[0].url()).searchParams.get("currency")).toBe("EGP");
  await expect(page.locator("[data-bank-accounts]")).toContainText("Test Bank");
  await expect(page.locator("[data-bank-accounts]")).not.toContainText("Closed Bank");
  await expect(page.locator("[data-bank-accounts]")).not.toContainText("Other Currency Bank");
  await payButton(page).click();
  await expect(page.locator("[data-transfer-detail=customer-price]")).toContainText("EGP 2750.00");
  await expect(page.locator("[data-transfer-detail=wallet-credit]")).toContainText("USD 55.00");
  expect(calls.instructions).toHaveLength(1);
  expect(calls.instructions[0].postDataJSON()).toMatchObject({ currency: "EGP", amount_cents: 275000, booking_id: BOOKING });
  expect(calls.confirm).toHaveLength(0);
});

test("a bank transfer whose instructions come back for another amount is never shown", async ({ page }) => {
  await mock(page, { instructions: () => ({ status: 201, json: transfer("EGP", "instructions", { amount_cents: 270000 }) }) });
  await toPayment(page);
  await card(page, "bank-transfer").click();
  await payButton(page).click();
  await expect(page.locator("[data-transfer-detail=bank-name], [data-transfer-detail=account-number]")).toHaveCount(0);
  await expect(page.getByRole("alert").first()).toBeVisible();
});

test("Pay Later appears only when the price check advertises it; choosing it drafts with payment_mode and confirms without a wallet hold", async ({ page }) => {
  const without = await mock(page);
  await toPayment(page);
  await expect(page.locator("[data-payment-method=pay-later]")).toHaveCount(0);
  expect(without.draft).toHaveLength(0);

  const later = await page.context().newPage();
  const calls = await mock(later, { paymentOptions: [{ mode: "pay_now", deadline_at: null }, { mode: "pay_later", deadline_at: "2099-12-05T10:00:00+00:00" }], finance: () => ({ json: finance(0) }), confirm: () => ({ json: { ...confirmedReply({ payment: { ...confirmedReply().payment, mode: "pay_later", status: "unpaid", can_pay: true, deadline_at: "2099-12-05T10:00:00+00:00", paid_at: null } }), checkout: checkoutFor("EGP") } }) });
  await toPayment(later);
  await card(later, "pay-later").click();
  await expect(later.locator("[data-pay-later-charge]")).toContainText("USD 55.00");
  await expect(later.locator("[data-price=wallet-charge]")).toContainText("USD 55.00");
  await expect(payButton(later)).toBeEnabled();
  await payButton(later).dblclick();
  await expect(result(later)).toHaveAttribute("data-booking-result", "confirmed");
  expect(calls.draft).toHaveLength(1);
  expect(calls.draft[0].postDataJSON()).toMatchObject({ payment_mode: "pay_later" });
  expect(calls.confirm).toHaveLength(1);
  expect(calls.pay).toHaveLength(0);
  await expect(later.locator("[data-summary=method]")).toContainText("Pay Later");
  await expect(later.locator("[data-summary=payment-status]")).toContainText("Not paid yet");
});

test("Pay Later is hidden once its deadline has passed", async ({ page }) => {
  await mock(page, { paymentOptions: [{ mode: "pay_later", deadline_at: "2020-01-01T00:00:00+00:00" }, { mode: "pay_now", deadline_at: null }] });
  await toPayment(page);
  await expect(page.locator("[data-payment-method=pay-later]")).toHaveCount(0);
});

const payable = (extra: Record<string, unknown> = {}) => ({ ...confirmedReply({ payment: { ...confirmedReply().payment, mode: "pay_later", status: "unpaid", can_pay: true, deadline_at: "2099-12-05T10:00:00+00:00", paid_at: null } }), checkout: checkoutFor("EGP"), ...extra });
async function openBooking(page: Page, options: Options) {
  const calls = await mock(page, options);
  await page.goto(`${APP}/bookings/${BOOKING}`);
  await expect(page.locator("[data-live-booking]")).toBeVisible();
  return calls;
}

test("Booking Details: the EGP total, the USD wallet charge, and one Pay Later payment per click", async ({ page }) => {
  let paid = false;
  const calls = await openBooking(page, { status: () => ({ json: paid ? confirmedReply({ checkout: checkoutFor("EGP") }) : payable() }), pay: () => { paid = true; return { json: { data: { booking_id: BOOKING, payment: { ...confirmedReply().payment, status: "paid", can_pay: false } } } }; } });
  const info = page.locator("[data-payment-info]");
  await expect(info).toContainText("EGP 2750.00");
  await expect(info.locator("[data-payment-wallet-charge]")).toContainText("USD 55.00");
  await expect(info.locator("[data-pay-later-action]")).toContainText("USD 55.00");
  await expect(page.locator("body")).not.toContainText("414.18");
  await info.locator("[data-pay-later-button]").dblclick();
  await expect(info.locator("[data-pay-later-action]")).toHaveCount(0);
  expect(calls.pay).toHaveLength(1);
  expect(calls.pay[0].postData()).toBeNull();
  await expect(info.locator("[data-payment-status-line]")).toContainText("Paid");
});

for (const [code, status, expected] of [["INSUFFICIENT_WALLET_BALANCE", 422, "insufficient_wallet"], ["PAYMENT_WINDOW_EXPIRED", 409, "window_expired"], ["PAY_LATER_TERMS_CHANGED", 409, "terms_changed"], ["BOOKING_NOT_PAYABLE", 409, "not_payable"]] as const) {
  test(`Pay Later ${code} has its own message and nothing is paid twice`, async ({ page }) => {
    const calls = await openBooking(page, { status: () => ({ json: payable() }), pay: () => ({ status, json: { code, message: "x" } }) });
    await page.locator("[data-pay-later-button]").click();
    await expect(page.locator(`[data-pay-later-failure=${expected}]`)).toBeVisible();
    expect(calls.pay).toHaveLength(1);
    if (expected === "insufficient_wallet") await expect(page.locator("[data-pay-later-failure]").getByRole("link", { name: "Top Up Wallet" })).toBeVisible();
  });
}

test("Pay Later with a dropped connection reads the status instead of paying again", async ({ page }) => {
  const calls = await openBooking(page, { status: () => ({ json: payable() }), pay: () => ({ abort: true }) });
  const before = calls.status.length;
  await page.locator("[data-pay-later-button]").click();
  await expect(page.locator("[data-pay-later-failure=uncertain]")).toBeVisible();
  await expect.poll(() => calls.status.length).toBeGreaterThan(before);
  expect(calls.pay).toHaveLength(1);
});

test("a booking without can_pay, and a historical booking without a checkout, show no payment button and the legacy USD total", async ({ page }) => {
  await openBooking(page, { currency: "USD", checkout: null, status: () => ({ json: confirmedReply() }), booking: () => ({ json: { data: { ...draft, status: "confirmed", confirmation_state: "confirmed", confirmed_at: "2030-12-01T10:00:00+00:00", can_resume_draft: false, guests: [] } } }) });
  const info = page.locator("[data-payment-info]");
  await expect(info).toContainText("USD 450.00");
  await expect(info.locator("[data-payment-wallet-charge]")).toHaveCount(0);
  await expect(page.locator("[data-pay-later-action]")).toHaveCount(0);
});

for (const locale of ["en", "ar"] as const) {
  for (const width of [375, 768, 1280]) {
    test(`${locale} ${width}px: the EGP payment step has no sideways scroll`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await mock(page, { locale, paymentOptions: [{ mode: "pay_now", deadline_at: null }, { mode: "pay_later", deadline_at: "2099-12-05T10:00:00+00:00" }] });
      await page.goto(roomsUrl);
      await page.getByRole("button", { name: /^(Select room|اختيار الغرفة)$/ }).click();
      await page.getByRole("button", { name: /^(Continue to guest details|المتابعة إلى بيانات الضيوف)$/ }).click();
      await page.locator("[data-customer-picker]").getByRole("radio", { name: "Nour Adel" }).check();
      await page.locator("[data-draft-contact] input[type=tel]").fill("+201000000001");
      const row = page.locator("[data-guest]").first();
      await row.locator("input:not([type=radio])").nth(0).fill("Laila");
      await row.locator("input:not([type=radio])").nth(1).fill("Hassan");
      await page.getByRole("button", { name: /^(Continue to cancellation policy|المتابعة إلى سياسة الإلغاء)$/ }).click();
      await page.locator("[data-policy-acknowledgement] input[type=checkbox]").check();
      await page.getByRole("button", { name: /^(Continue to Payment Details|المتابعة إلى بيانات الدفع)$/ }).click();
      await card(page, "pay-later").click();
      await expect(page.locator("[data-pay-later-details]")).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
    });
  }
}
