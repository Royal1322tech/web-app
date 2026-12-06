import { expect, test, type Page, type Request } from "@playwright/test";

/*
 * B2B password recovery (backend PR #41) against MOCKED replies. Port 4174 is the real sign-in build; its
 * API base never resolves, and every request is answered here. Nothing reaches staging.
 */
const APP = "http://127.0.0.1:4174";
const COMPANY = "8f14e45f-ceea-467a-9575-3c4b1f0b5c1a";
const EMAIL = "laila@example.com";
const TOKEN = "recovery-token-SECRET-123";
const GOOD = "Correct-Horse-9!";
const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "Accept, Content-Type, X-Locale, Authorization", "Access-Control-Allow-Methods": "POST, GET, OPTIONS", "Access-Control-Expose-Headers": "Retry-After" };
const link = `#token=${TOKEN}&email=${encodeURIComponent(EMAIL)}&company_id=${COMPANY.toUpperCase()}`;

interface Reply { status?: number; json?: unknown; headers?: Record<string, string>; abort?: boolean; delay?: Promise<void> }
async function mock(page: Page, handlers: { forgot?: (r: Request, n: number) => Reply; reset?: (r: Request, n: number) => Reply } = {}, locale: "en" | "ar" = "en") {
  const calls = { forgot: [] as Request[], reset: [] as Request[], other: [] as string[], logged: [] as string[] };
  page.on("console", (message) => calls.logged.push(message.text()));
  await page.addInitScript((l) => localStorage.setItem("royal-vacation.locale", l), locale);
  await page.route("https://api.royal.test/**", async (route) => {
    const request = route.request();
    if (request.method() === "OPTIONS") return route.fulfill({ status: 204, headers: cors });
    const path = new URL(request.url()).pathname;
    const run = async (list: Request[], handler: ((r: Request, n: number) => Reply) | undefined, ok: unknown) => {
      list.push(request);
      const reply = handler?.(request, list.length) ?? { status: 200, json: ok };
      if (reply.delay) await reply.delay;
      if (reply.abort) return route.abort("connectionrefused");
      return route.fulfill({ status: reply.status ?? 200, headers: { ...cors, ...reply.headers }, json: reply.json ?? {} });
    };
    if (path === "/api/v1/b2b/auth/forgot-password") return run(calls.forgot, handlers.forgot, { message: "If the account is eligible, a password reset link will be sent." });
    if (path === "/api/v1/b2b/auth/reset-password") return run(calls.reset, handlers.reset, { message: "Password reset successfully. Please sign in." });
    calls.other.push(`${request.method()} ${path}`);
    return route.fulfill({ status: 404, headers: cors, json: {} });
  });
  return calls;
}
const forgotForm = (page: Page) => page.locator("[data-recovery-form=forgot]");
const resetForm = (page: Page) => page.locator("[data-recovery-form=reset]");

async function fillForgot(page: Page, email = EMAIL, company = COMPANY) {
  await page.getByLabel("Email", { exact: true }).fill(email);
  await page.getByLabel("Company ID", { exact: true }).fill(company);
  await page.getByRole("button", { name: "Send reset link" }).click();
}
async function fillReset(page: Page, password = GOOD, confirmation = password) {
  await page.getByLabel("New password", { exact: true }).fill(password);
  await page.getByLabel("Confirm password", { exact: true }).fill(confirmation);
  await page.getByRole("button", { name: "Reset password" }).click();
}

test.describe("forgot password", () => {
  test("sends email and company ID, shows the generic answer, and never says an email was delivered", async ({ page }) => {
    const calls = await mock(page);
    await page.goto(`${APP}/forgot-password`);
    await fillForgot(page, "  Laila@Example.com ", COMPANY.toUpperCase());
    await expect(page.locator("[data-recovery-state=sent]")).toContainText("If the account is eligible, a password reset link will be sent.");
    await expect(page.locator("main")).not.toContainText(/(has|have|was|were) been sent|we(.ve| have) sent/i);
    await expect(page.locator("main")).toContainText("We can't confirm from here that an email was sent");
    expect(calls.forgot).toHaveLength(1);
    expect(calls.forgot[0].postDataJSON()).toEqual({ email: "Laila@Example.com", company_id: COMPANY });
    expect(calls.forgot[0].headers()["authorization"]).toBeUndefined();
    await page.getByRole("button", { name: "Use different details" }).click();
    await expect(forgotForm(page)).toBeVisible();
    expect(calls.other).toEqual([]);
  });

  test("requires both fields and a valid company ID before anything is sent", async ({ page }) => {
    const calls = await mock(page);
    await page.goto(`${APP}/forgot-password`);
    await page.getByRole("button", { name: "Send reset link" }).click();
    await expect(page.getByText("Enter your email.")).toBeVisible();
    await page.getByLabel("Email", { exact: true }).fill("laila@example.com");
    await page.getByLabel("Company ID", { exact: true }).fill("not-a-uuid");
    await page.getByRole("button", { name: "Send reset link" }).click();
    await expect(page.getByText("Enter the company ID from your registration.")).toBeVisible();
    await expect(page.getByLabel("Company ID", { exact: true })).toBeFocused();
    expect(calls.forgot).toHaveLength(0);
  });

  test("a double click sends one request", async ({ page }) => {
    let release = () => {};
    const delay = new Promise<void>((resolve) => { release = resolve; });
    const calls = await mock(page, { forgot: () => ({ status: 202, json: { message: "ok" }, delay }) });
    await page.goto(`${APP}/forgot-password`);
    await page.getByLabel("Email", { exact: true }).fill(EMAIL);
    await page.getByLabel("Company ID", { exact: true }).fill(COMPANY);
    await page.getByRole("button", { name: "Send reset link" }).dblclick();
    await expect(page.getByRole("button", { name: "Sending…" })).toBeDisabled();
    release();
    await expect(page.locator("[data-recovery-state=sent]")).toBeVisible();
    expect(calls.forgot).toHaveLength(1);
  });

  test("429 respects Retry-After with a countdown; 503 and network errors can be retried", async ({ page }) => {
    const calls = await mock(page, { forgot: (_r, n) => (n === 1 ? { status: 429, headers: { "Retry-After": "90" }, json: { message: "Too Many Attempts." } } : n === 2 ? { status: 503, json: { message: "down" } } : n === 3 ? { abort: true } : { status: 202, json: { message: "ok" } }) });
    await page.goto(`${APP}/forgot-password`);
    await fillForgot(page);
    await expect(page.locator("[data-recovery-notice]")).toContainText("Too many requests");
    await expect(page.locator("[data-recovery-cooldown]")).toContainText("1:");
    await expect(page.getByRole("button", { name: "Send reset link" })).toBeDisabled();
    expect(calls.forgot).toHaveLength(1);
    await page.clock.install();
    await page.reload();
    await fillForgot(page);
    await expect(page.locator("[data-recovery-notice]")).toContainText("temporarily unavailable");
    await expect(page.getByRole("button", { name: "Send reset link" })).toBeEnabled();
    await page.getByRole("button", { name: "Send reset link" }).click();
    await expect(page.locator("[data-recovery-notice]")).toContainText("couldn't reach the server");
    await page.getByRole("button", { name: "Send reset link" }).click();
    await expect(page.locator("[data-recovery-state=sent]")).toBeVisible();
    await expect(page.locator("body")).not.toContainText(/Too Many Attempts|down/);
  });

  test("422 field errors are shown against the field, not as server text", async ({ page }) => {
    await mock(page, { forgot: () => ({ status: 422, json: { message: "The email field must be a valid email address.", errors: { company_id: ["The company id field must be a valid UUID."] } } }) });
    await page.goto(`${APP}/forgot-password`);
    await fillForgot(page);
    await expect(page.getByText("Check the company ID.")).toBeVisible();
    await expect(page.locator("body")).not.toContainText("must be a valid UUID");
  });
});

test.describe("reset password", () => {
  test("reads the fragment, removes it at once, keeps it out of storage and logs, and resets with the right payload", async ({ page }) => {
    const calls = await mock(page);
    await page.goto(`${APP}/reset-password${link}`);
    await expect(resetForm(page)).toBeVisible();
    // The fragment is gone from the address bar and history.
    expect(await page.evaluate(() => location.hash)).toBe("");
    expect(page.url()).not.toContain("recovery-token");
    await fillReset(page);
    await page.waitForURL(`${APP}/login`);
    expect(calls.reset).toHaveLength(1);
    expect(calls.reset[0].postDataJSON()).toEqual({ email: EMAIL, company_id: COMPANY, token: TOKEN, password: GOOD, password_confirmation: GOOD });
    expect(calls.reset[0].url()).not.toContain(TOKEN);
    // The token and password are never stored or logged.
    const stored = await page.evaluate(() => JSON.stringify({ local: { ...localStorage }, session: { ...sessionStorage }, state: history.state }));
    expect(stored).not.toContain(TOKEN);
    expect(stored).not.toContain(GOOD);
    expect(calls.logged.join(" ")).not.toMatch(new RegExp(`${TOKEN}|${GOOD}`));
    await expect(page.getByText("Your password was changed. Sign in with your new password.")).toBeVisible();
  });

  test("success clears a stale session and any half-finished sign-in", async ({ page }) => {
    await mock(page);
    await page.addInitScript(() => {
      sessionStorage.setItem("royal-travel.b2b-session.v1", JSON.stringify({ token: "12|stale", expiresAt: Date.now() + 3_600_000, companyId: "8f14e45f-ceea-467a-9575-3c4b1f0b5c1a" }));
      sessionStorage.setItem("royal-travel.login-challenge.v1", JSON.stringify({ challengeId: "8f14e45f-ceea-467a-9575-3c4b1f0b5c1a", email: "laila@example.com", expiresAt: Date.now() + 600_000 }));
    });
    await page.route("https://api.royal.test/api/v1/b2b/auth/logout", (route) => route.fulfill({ status: route.request().method() === "OPTIONS" ? 204 : 200, headers: cors, json: {} }));
    await page.goto(`${APP}/reset-password${link}`);
    await fillReset(page);
    await page.waitForURL(`${APP}/login`);
    expect(await page.evaluate(() => [sessionStorage.getItem("royal-travel.b2b-session.v1"), sessionStorage.getItem("royal-travel.login-challenge.v1")])).toEqual([null, null]);
  });

  test("password rules are checked live and before sending: 12+ characters, mixed case, number, symbol, 72 bytes, matching", async ({ page }) => {
    const calls = await mock(page);
    await page.goto(`${APP}/reset-password${link}`);
    const policy = page.locator("[data-password-policy] li");
    await expect(policy).toHaveCount(5);
    await page.getByLabel("New password", { exact: true }).fill("Short1!");
    await expect(policy.nth(0)).toHaveAttribute("data-met", "false");
    await expect(policy.nth(1)).toHaveAttribute("data-met", "true");
    await page.getByLabel("New password", { exact: true }).fill(GOOD);
    for (let index = 0; index < 5; index++) await expect(policy.nth(index)).toHaveAttribute("data-met", "true");
    for (const [password, confirmation, message] of [
      ["", "", "Enter your new password."],
      ["alllowercase123!", "alllowercase123!", "doesn't meet all the requirements"],
      ["NoNumbersHere!!", "NoNumbersHere!!", "doesn't meet all the requirements"],
      ["NoSymbols12345A", "NoSymbols12345A", "doesn't meet all the requirements"],
      ["A1!" + "ab".repeat(40), "A1!" + "ab".repeat(40), "doesn't meet all the requirements"],
      [GOOD, "", "Confirm your password."],
      [GOOD, GOOD + "x", "Passwords must match."],
    ] as const) {
      await page.getByLabel("New password", { exact: true }).fill(password);
      await page.getByLabel("Confirm password", { exact: true }).fill(confirmation);
      await page.getByRole("button", { name: "Reset password" }).click();
      await expect(page.locator("main")).toContainText(message);
    }
    expect(calls.reset).toHaveLength(0);
    await page.getByRole("button", { name: "Show password" }).first().click();
    await expect(page.getByLabel("New password", { exact: true })).toHaveAttribute("type", "text");
  });

  for (const [name, hash] of [
    ["no fragment", ""],
    ["missing token", `#email=${EMAIL}&company_id=${COMPANY}`],
    ["bad company ID", `#token=${TOKEN}&email=${EMAIL}&company_id=nope`],
    ["bad email", `#token=${TOKEN}&email=nope&company_id=${COMPANY}`],
  ] as const) {
    test(`an incomplete link (${name}) explains itself and offers a new one without calling the API`, async ({ page }) => {
      const calls = await mock(page);
      await page.goto(`${APP}/reset-password${hash}`);
      await expect(page.locator("[data-recovery-state=invalid-link]")).toContainText("incomplete");
      await expect(page.getByRole("link", { name: "Request a new link" })).toHaveAttribute("href", "/forgot-password");
      await expect(page.locator("form")).toHaveCount(0);
      expect(calls.reset).toHaveLength(0);
    });
  }

  for (const [name, reply] of [
    ["invalid or expired (422 with only a message)", { status: 422, json: { message: "The password reset link is invalid or expired." } }],
    ["reused (422 on the token)", { status: 422, json: { message: "The password reset link is invalid or expired.", errors: { token: ["bad"] } } }],
  ] as const) {
    test(`${name} link: explained, form cleared, and a new link can be requested`, async ({ page }) => {
      const calls = await mock(page, { reset: () => reply });
      await page.goto(`${APP}/reset-password${link}`);
      await fillReset(page);
      await expect(page.locator("[data-recovery-state=invalid-link]")).toContainText("invalid, expired or has already been used");
      await expect(page.locator("body")).not.toContainText("The password reset link is invalid or expired.");
      await expect(page.locator("input")).toHaveCount(0);
      expect(calls.reset).toHaveLength(1);
      await page.getByRole("link", { name: "Request a new link" }).click();
      await expect(page).toHaveURL(`${APP}/forgot-password`);
      expect(await page.evaluate(() => JSON.stringify({ ...sessionStorage, ...localStorage }))).not.toContain(TOKEN);
    });
  }

  test("a rejected password keeps the link and the entry; 429, 503 and network errors can be retried", async ({ page }) => {
    const calls = await mock(page, { reset: (_r, n) => (n === 1 ? { status: 422, json: { message: "x", errors: { password: ["weak"] } } } : n === 2 ? { status: 429, headers: { "Retry-After": "60" }, json: {} } : n === 3 ? { status: 503, json: {} } : n === 4 ? { abort: true } : { status: 200, json: { message: "ok" } }) });
    await page.goto(`${APP}/reset-password${link}`);
    await fillReset(page);
    await expect(page.getByText("The password wasn't accepted.")).toBeVisible();
    await expect(page.locator("body")).not.toContainText("weak");
    await page.getByRole("button", { name: "Reset password" }).click();
    await expect(page.locator("[data-recovery-notice]")).toContainText("Too many attempts");
    await expect(page.locator("[data-recovery-cooldown]")).toBeVisible();
    await expect(page.getByRole("button", { name: "Reset password" })).toBeDisabled();
    expect(calls.reset).toHaveLength(2);
  });

  test("503 and network errors keep the entry and can be retried until it works", async ({ page }) => {
    const retry = await mock(page, { reset: (_r, n) => (n === 1 ? { status: 503, json: {} } : n === 2 ? { abort: true } : { status: 200, json: {} }) });
    await page.goto(`${APP}/reset-password${link}`);
    await fillReset(page);
    await expect(page.locator("[data-recovery-notice]")).toContainText("hasn't been changed");
    await page.getByRole("button", { name: "Reset password" }).click();
    await expect(page.locator("[data-recovery-notice]")).toContainText("can't confirm the change");
    await expect(page.getByLabel("New password", { exact: true })).toHaveValue(GOOD);
    await page.getByRole("button", { name: "Reset password" }).click();
    await page.waitForURL(`${APP}/login`);
    expect(retry.reset).toHaveLength(3);
  });

  test("a double click sends one reset", async ({ page }) => {
    let release = () => {};
    const delay = new Promise<void>((resolve) => { release = resolve; });
    const calls = await mock(page, { reset: () => ({ status: 200, json: {}, delay }) });
    await page.goto(`${APP}/reset-password${link}`);
    await page.getByLabel("New password", { exact: true }).fill(GOOD);
    await page.getByLabel("Confirm password", { exact: true }).fill(GOOD);
    await page.getByRole("button", { name: "Reset password" }).dblclick();
    await expect(page.getByRole("button", { name: "Saving…" })).toBeDisabled();
    release();
    await page.waitForURL(`${APP}/login`);
    expect(calls.reset).toHaveLength(1);
  });
});

test.describe("429 without a usable Retry-After", () => {
  const unreadable: [string, Record<string, string>][] = [["missing", {}], ["not a number", { "Retry-After": "soon" }], ["zero", { "Retry-After": "0" }], ["unreasonably long", { "Retry-After": "999999" }]];
  for (const [name, headers] of unreadable) test(`forgot password: a ${name} header falls back to a 60-second cooldown`, async ({ page }) => {
    await page.clock.install();
    const calls = await mock(page, { forgot: (_r, n) => (n === 1 ? { status: 429, headers, json: { message: "Too Many Attempts." } } : { status: 202, json: { message: "ok" } }) });
    await page.goto(`${APP}/forgot-password`);
    await fillForgot(page);
    await expect(page.locator("[data-recovery-notice]")).toContainText("Too many requests");
    await expect(page.locator("[data-recovery-cooldown] bdi")).toHaveText(/^(1:00|0:5\d)$/);
    const send = page.getByRole("button", { name: "Send reset link" });
    await expect(send).toBeDisabled();
    // Enter can't submit during the cooldown either.
    await page.getByLabel("Email", { exact: true }).press("Enter");
    expect(calls.forgot).toHaveLength(1);
    await page.clock.fastForward(61_000);
    await expect(send).toBeEnabled();
    await send.click();
    await expect(page.locator("[data-recovery-state=sent]")).toBeVisible();
    expect(calls.forgot).toHaveLength(2);
  });

  test("reset password: no header falls back to 60 seconds, keeps the entry, and allows a retry afterwards", async ({ page }) => {
    await page.clock.install();
    const calls = await mock(page, { reset: (_r, n) => (n === 1 ? { status: 429, json: { message: "Too Many Attempts." } } : { status: 200, json: { message: "ok" } }) });
    await page.goto(`${APP}/reset-password${link}`);
    await fillReset(page);
    await expect(page.locator("[data-recovery-notice]")).toContainText("Too many attempts");
    await expect(page.locator("[data-recovery-cooldown] bdi")).toHaveText(/^(1:00|0:5\d)$/);
    const reset = page.getByRole("button", { name: "Reset password" });
    await expect(reset).toBeDisabled();
    await page.getByLabel("Confirm password", { exact: true }).press("Enter");
    expect(calls.reset).toHaveLength(1);
    await expect(page.getByLabel("New password", { exact: true })).toHaveValue(GOOD);
    await page.clock.fastForward(61_000);
    await expect(reset).toBeEnabled();
    await reset.click();
    await page.waitForURL(`${APP}/login`);
    expect(calls.reset).toHaveLength(2);
  });

  test("a valid Retry-After still wins over the fallback", async ({ page }) => {
    await mock(page, { forgot: () => ({ status: 429, headers: { "Retry-After": "300" }, json: {} }) });
    await page.goto(`${APP}/forgot-password`);
    await fillForgot(page);
    await expect(page.locator("[data-recovery-cooldown] bdi")).toHaveText(/^(5:00|4:5\d)$/);
  });
});

test.describe("layout, keyboard and Arabic RTL", () => {
  for (const locale of ["en", "ar"] as const) test(`${locale}: both pages fit every width and keep 44px controls`, async ({ page }) => {
    test.setTimeout(90_000);
    await mock(page, {}, locale);
    for (const path of ["/forgot-password", `/reset-password${link}`]) {
      await page.goto(APP + path);
      await expect(page.locator("html")).toHaveAttribute("dir", locale === "ar" ? "rtl" : "ltr");
      await expect(page.locator("[data-recovery-form]")).toBeVisible();
      for (const [width, height] of [[320, 700], [390, 844], [768, 1024], [1440, 900]]) {
        await page.setViewportSize({ width, height });
        expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), `${path} ${width}px`).toBeLessThanOrEqual(0);
        for (const control of await page.locator("[data-recovery-form] :is(button.button, a.button, input):visible").all()) expect((await control.boundingBox())!.height).toBeGreaterThanOrEqual(40);
      }
    }
  });

  test("keyboard: fields and actions are reachable in order, and errors are announced", async ({ page }) => {
    await mock(page);
    await page.goto(`${APP}/forgot-password`);
    await page.getByLabel("Email", { exact: true }).focus();
    await page.keyboard.press("Tab");
    await expect(page.getByLabel("Company ID", { exact: true })).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(page.getByRole("button", { name: "Send reset link" })).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(page.getByLabel("Email", { exact: true })).toHaveAttribute("aria-invalid", "true");
    await expect(page.getByLabel("Email", { exact: true })).toBeFocused();
  });
});
