import { expect, test, type Page, type Request } from "@playwright/test";

/*
 * Contact Us → POST /api/v1/contact-enquiries (docs/contact-enquiries-api.md) on the API build (port
 * 4176) against MOCKED replies on api.royal.test. No enquiry reaches staging.
 */
const APP = "http://127.0.0.1:4176";
const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "Accept, Authorization, Content-Type, X-Locale, Idempotency-Key", "Access-Control-Allow-Methods": "GET, POST, OPTIONS", "Access-Control-Expose-Headers": "Retry-After" };
const REFERENCE = "CE-33333333-3333-4333-8333-333333333333";
const receipt = { reference: REFERENCE, status: "received", message: "Your enquiry has been stored for Royal review." };
type Reply = { status?: number; json?: unknown; abort?: boolean; delay?: Promise<void>; headers?: Record<string, string> };

async function mock(page: Page, reply: (request: Request, call: number) => Reply, locale: "en" | "ar" = "en") {
  const calls: Request[] = [];
  await page.addInitScript((value) => localStorage.setItem("royal-vacation.locale", value), locale);
  await page.route("https://api.royal.test/**", async (route) => {
    const request = route.request();
    if (request.method() === "OPTIONS") return route.fulfill({ status: 204, headers: cors });
    const path = new URL(request.url()).pathname;
    if (path === "/api/v1/contact-enquiries" && request.method() === "POST") {
      calls.push(request);
      const next = reply(request, calls.length);
      if (next.delay) await next.delay;
      if (next.abort) return route.abort("connectionrefused");
      return route.fulfill({ status: next.status ?? 201, headers: { ...cors, ...next.headers }, json: next.json ?? receipt });
    }
    if (path === "/api/v1/foundation-check") return route.fulfill({ headers: cors, json: { locale: "en", direction: "ltr" } });
    return route.fulfill({ status: 404, headers: cors, json: {} });
  });
  return calls;
}
async function fill(page: Page, values: Partial<Record<"name" | "email" | "agency" | "subject" | "phone" | "message", string>> = {}) {
  const all = { name: "Synthetic Visitor", email: "visitor@example.test", agency: "Example Travel", subject: "Partnership enquiry", phone: "1001234567", message: "Please contact us about a travel partnership.", ...values };
  for (const [key, value] of Object.entries(all)) await page.locator(`#enquiry-${key}`).fill(value);
}
const send = (page: Page) => page.locator("[data-contact-form=api]").getByRole("button", { name: /^(Send enquiry|إرسال الاستفسار)$/ });
const keyOf = (request: Request) => request.headers()["idempotency-key"];
const overflow = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

test.describe("Contact Us enquiries (mocked API)", () => {
  test("201: sends the documented body with an Idempotency-Key and shows the reference", async ({ page }) => {
    const calls = await mock(page, () => ({ status: 201 }));
    await page.goto(`${APP}/contact`);
    await expect(page.getByRole("button", { name: "Prepare enquiry" })).toHaveCount(0);
    await fill(page, { name: "  Synthetic Visitor  " });
    await send(page).click();
    const status = page.locator("[data-contact-state=received]");
    await expect(status.getByRole("heading", { name: "Enquiry received successfully." })).toBeFocused();
    await expect(status).toContainText("Your enquiry has been received for Royal review.");
    await expect(status.locator("[data-contact-reference]")).toHaveText(REFERENCE);
    await expect(status).not.toContainText(/email (was )?(sent|delivered)|replied|we will reply|confirmation email/i);
    expect(calls).toHaveLength(1);
    expect(calls[0].postDataJSON()).toEqual({ name: "Synthetic Visitor", email: "visitor@example.test", subject: "Partnership enquiry", message: "Please contact us about a travel partnership.", phone: "+201001234567", country: "EG", company: "Example Travel" });
    expect(keyOf(calls[0])).toMatch(/^[A-Za-z0-9_-]{16,128}$/);
    expect(calls[0].headers()["authorization"]).toBeUndefined();
    expect(calls[0].headers()["accept"]).toContain("application/json");
    // WhatsApp and email stay available as alternatives.
    await expect(page.getByRole("complementary").locator('a[href="https://wa.me/201070724143"]')).toBeVisible();
    // A new enquiry afterwards starts empty with a fresh key.
    await status.getByRole("button", { name: "Send another enquiry" }).click();
    await expect(page.locator("#enquiry-name")).toHaveValue("");
    await fill(page);
    await send(page).click();
    await expect(page.locator("[data-contact-state=received]")).toBeVisible();
    expect(keyOf(calls[1])).not.toBe(keyOf(calls[0]));
  });

  test("optional phone, company and country are left out when blank", async ({ page }) => {
    const calls = await mock(page, () => ({}));
    await page.goto(`${APP}/contact`);
    await fill(page, { phone: "", agency: "   " });
    await send(page).click();
    await expect(page.locator("[data-contact-state=received]")).toBeVisible();
    expect(Object.keys(calls[0].postDataJSON()).sort()).toEqual(["email", "message", "name", "subject"]);
  });

  test("network error and 503 keep the details; retries reuse the same key and payload; a replay 200 is success", async ({ page }) => {
    const calls = await mock(page, (_request, call) => call === 1 ? { abort: true } : call === 2 ? { status: 503, json: { message: "Unable to store your enquiry. Retry with the same Idempotency-Key." } } : { status: 200 });
    await page.goto(`${APP}/contact`);
    await fill(page);
    await send(page).click();
    await expect(page.locator("[data-contact-failure=network]")).toContainText("won't be duplicated");
    await expect(page.locator("#enquiry-message")).toHaveValue("Please contact us about a travel partnership.");
    await send(page).click();
    await expect(page.locator("[data-contact-failure=unavailable]")).toBeVisible();
    await expect(page.locator("body")).not.toContainText("Retry with the same Idempotency-Key");
    await expect(page.locator("#enquiry-name")).toHaveValue("Synthetic Visitor");
    await send(page).click();
    await expect(page.locator("[data-contact-reference]")).toHaveText(REFERENCE);
    expect(calls).toHaveLength(3);
    expect(new Set(calls.map(keyOf)).size).toBe(1);
    expect(new Set(calls.map((call) => call.postData())).size).toBe(1);
  });

  test("changing the details after a failure sends a new key", async ({ page }) => {
    const calls = await mock(page, (_request, call) => call === 1 ? { status: 503 } : {});
    await page.goto(`${APP}/contact`);
    await fill(page);
    await send(page).click();
    await expect(page.locator("[data-contact-failure=unavailable]")).toBeVisible();
    await page.locator("#enquiry-subject").fill("A different subject");
    await send(page).click();
    await expect(page.locator("[data-contact-state=received]")).toBeVisible();
    expect(keyOf(calls[1])).not.toBe(keyOf(calls[0]));
    expect(calls[1].postDataJSON().subject).toBe("A different subject");
  });

  test("a double click sends one request and the button shows it is sending", async ({ page }) => {
    let release!: () => void;
    const held = new Promise<void>((resolve) => { release = resolve; });
    const calls = await mock(page, () => ({ delay: held }));
    await page.goto(`${APP}/contact`);
    await fill(page);
    await send(page).dblclick();
    await expect(page.getByRole("button", { name: "Sending…" })).toBeDisabled();
    await page.locator("[data-contact-form=api]").evaluate((form: HTMLFormElement) => form.requestSubmit());
    release();
    await expect(page.locator("[data-contact-state=received]")).toBeVisible();
    expect(calls).toHaveLength(1);
  });

  test("422: the API's field messages appear beside the fields; values are kept", async ({ page }) => {
    const message = "The email field must be a valid email address.";
    await mock(page, () => ({ status: 422, json: { message, errors: { email: [message], company: ["The company field must not be greater than 160 characters."] } } }));
    await page.goto(`${APP}/contact`);
    await fill(page);
    await send(page).click();
    await expect(page.locator("[data-contact-failure=validation]")).toBeVisible();
    await expect(page.locator("#enquiry-email-error")).toHaveText(message);
    await expect(page.locator("#enquiry-agency-error")).toHaveText("The company field must not be greater than 160 characters.");
    await expect(page.locator("#enquiry-email")).toHaveAttribute("aria-invalid", "true");
    await expect(page.locator("#enquiry-email")).toBeFocused();
    await expect(page.locator("#enquiry-email")).toHaveValue("visitor@example.test");
  });

  test("409: no silent new key; resending keeps the key, and only 'Send as a new enquiry' replaces it", async ({ page }) => {
    const calls = await mock(page, (_request, call) => call <= 2 ? { status: 409, json: { message: "Idempotency key already used for a different enquiry." } } : {});
    await page.goto(`${APP}/contact`);
    await fill(page);
    await send(page).click();
    await expect(page.locator("[data-contact-failure=conflict]")).toContainText("nothing new was stored");
    await send(page).click();
    await expect.poll(() => calls.length).toBe(2);
    expect(keyOf(calls[1])).toBe(keyOf(calls[0]));
    await page.getByRole("button", { name: "Send as a new enquiry" }).click();
    await expect(page.locator("[data-contact-state=received]")).toBeVisible();
    expect(keyOf(calls[2])).not.toBe(keyOf(calls[0]));
  });

  test("429 honours Retry-After: a countdown blocks sending, then the same key is retried", async ({ page }) => {
    const calls = await mock(page, (_request, call) => call === 1 ? { status: 429, json: { message: "Too Many Attempts." }, headers: { "Retry-After": "2" } } : { status: 200 });
    await page.goto(`${APP}/contact`);
    await fill(page);
    await send(page).click();
    await expect(page.locator("[data-contact-failure=rate_limited] [data-contact-wait]")).toBeVisible();
    await expect(send(page)).toBeDisabled();
    await expect(send(page)).toBeEnabled({ timeout: 5000 });
    await send(page).click();
    await expect(page.locator("[data-contact-state=received]")).toBeVisible();
    expect(keyOf(calls[1])).toBe(keyOf(calls[0]));
  });

  test("Arabic RTL: messages in Arabic and no sideways scroll from 320 to 1920px", async ({ page }) => {
    await mock(page, (_request, call) => call === 1 ? { status: 503 } : {}, "ar");
    await page.goto(`${APP}/contact`);
    await fill(page);
    await send(page).click();
    await expect(page.locator("[data-contact-failure=unavailable]")).toContainText("تعذر التأكد من حفظ استفسارك");
    expect(await page.evaluate(() => document.documentElement.dir)).toBe("rtl");
    for (const width of [320, 375, 390, 430, 768, 820, 1024, 1280, 1440, 1920]) {
      await page.setViewportSize({ width, height: 900 });
      expect(await overflow(page), `failure at ${width}`).toBeLessThanOrEqual(0);
    }
    await send(page).click();
    await expect(page.getByRole("heading", { name: "تم استلام الاستفسار بنجاح." })).toBeVisible();
    await expect(page.locator("[data-contact-state=received]")).toContainText("تم استلام استفسارك لمراجعته من فريق رويال.");
    for (const width of [320, 390, 844, 1024, 1920]) {
      await page.setViewportSize({ width, height: width === 844 ? 390 : 900 });
      expect(await overflow(page), `receipt at ${width}`).toBeLessThanOrEqual(0);
    }
  });
});
