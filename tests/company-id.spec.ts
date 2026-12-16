import { expect, test, type Page } from "@playwright/test";

/* The Company ID on My Profile, from GET /api/v1/b2b/me (MOCKED; the API build on port 4174). */
const APP = "http://127.0.0.1:4174";
const FIRST = "8f14e45f-ceea-467a-9575-3c4b1f0b5c1a";
const SECOND = "1c9a2b7e-4d31-4f0a-9c55-7e2a6b8d0f11";
const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "Accept, Authorization, Content-Type, X-Locale", "Access-Control-Allow-Methods": "GET, POST, OPTIONS" };
const me = (id: string | undefined) => ({ message: "ok", data: { user: { id: 7, name: "Laila Hassan", email: "laila@example.com" }, company: { ...(id === undefined ? {} : { id }), name: "Nile Gate Tours", status: "approved" }, membership: { role_code: "company_admin", status: "active" } } });

async function signedIn(page: Page, { locale = "en", companyId = FIRST, reply = companyId as string | null }: { locale?: "en" | "ar"; companyId?: string; reply?: string | null } = {}) {
  const calls = { me: 0, id: reply };
  await page.addInitScript(({ companyId, locale }) => {
    if (!sessionStorage.getItem("royal-travel.b2b-session.v1")) sessionStorage.setItem("royal-travel.b2b-session.v1", JSON.stringify({ token: "12|mocked", expiresAt: Date.now() + 3_600_000, companyId }));
    localStorage.setItem("royal-vacation.locale", locale);
  }, { companyId, locale });
  await page.route("https://api.royal.test/**", (route) => {
    const request = route.request();
    if (request.method() === "OPTIONS") return route.fulfill({ status: 204, headers: cors });
    const path = new URL(request.url()).pathname;
    if (path === "/api/v1/b2b/me") { calls.me++; return route.fulfill({ headers: cors, json: me(calls.id ?? undefined) }); }
    return route.fulfill({ headers: cors, json: { locale: "en", direction: "ltr" } });
  });
  return calls;
}
const field = (page: Page) => page.locator("[data-profile-company] [data-company-id]");
const overflow = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

test("shows the whole UUID read-only and copies exactly it, without another profile request", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"], { origin: APP });
  const calls = await signedIn(page);
  await page.goto(`${APP}/profile`);
  await expect(field(page).locator("dt")).toHaveText("Company ID");
  await expect(field(page).locator("[data-company-id-value]")).toHaveText(FIRST);
  await expect(field(page).locator("input, textarea, [contenteditable]")).toHaveCount(0);
  await expect(field(page).getByRole("status")).toHaveText("");
  const before = calls.me;
  const copy = field(page).getByRole("button", { name: "Copy Company ID" });
  await copy.focus();
  await page.keyboard.press("Enter");
  await expect(field(page).getByRole("status")).toHaveText("Company ID copied.");
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(FIRST);
  expect(calls.me).toBe(before);
});

test("a clipboard failure says how to copy by hand", async ({ page }) => {
  await page.addInitScript(() => Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText: () => Promise.reject(new Error("denied")) } }));
  await signedIn(page);
  await page.goto(`${APP}/profile`);
  await field(page).getByRole("button", { name: "Copy Company ID" }).click();
  await expect(field(page).getByRole("status")).toHaveText("Couldn't copy. Select the ID and copy it manually.");
  await expect(field(page).locator("[data-company-id-value]")).toHaveText(FIRST);
});

test("a profile without a company ID shows no substitute", async ({ page }) => {
  // The session contract requires data.company.id: without it the profile isn't accepted at all.
  await signedIn(page, { reply: null });
  await page.goto(`${APP}/profile`);
  await expect(page.locator("main")).not.toContainText("Loading your profile");
  await expect(page.locator("[data-company-id-value]")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Copy Company ID" })).toHaveCount(0);
  await expect(page.locator("main")).not.toContainText(FIRST);
});

test("another company's session never shows the previous ID", async ({ page }) => {
  const calls = await signedIn(page);
  await page.goto(`${APP}/profile`);
  await expect(field(page)).toContainText(FIRST);
  calls.id = SECOND;
  await page.evaluate((companyId) => sessionStorage.setItem("royal-travel.b2b-session.v1", JSON.stringify({ token: "13|mocked", expiresAt: Date.now() + 3_600_000, companyId })), SECOND);
  await page.reload();
  await expect(field(page).locator("[data-company-id-value]")).toHaveText(SECOND);
  await expect(page.locator("main")).not.toContainText(FIRST);
});

for (const [locale, width] of [["ar", 320], ["en", 320], ["ar", 768], ["ar", 1440]] as const) {
  test(`${locale} ${width}px: the UUID stays left to right and fits`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await signedIn(page, { locale });
    await page.goto(`${APP}/profile?view=details`);
    const value = field(page).locator("[data-company-id-value]");
    await expect(value).toHaveText(FIRST);
    await expect(value).toHaveAttribute("dir", "ltr");
    await expect(field(page).locator("dt")).toHaveText(locale === "ar" ? "معرّف الشركة" : "Company ID");
    expect(await value.evaluate((node) => getComputedStyle(node).textOverflow)).toBe("clip");
    expect(await value.evaluate((node) => node.scrollWidth - node.clientWidth)).toBeLessThanOrEqual(0);
    expect(await overflow(page)).toBeLessThanOrEqual(0);
    const button = await field(page).getByRole("button").boundingBox();
    expect(button!.height).toBeGreaterThanOrEqual(44);
  });
}
