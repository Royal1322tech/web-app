import { expect, test, type Page } from "@playwright/test";
import { visit } from "./helpers/demo-login";
import { mockTransportation, type TransportationMock } from "./helpers/transportation-mock";

/* Transportation onboarding against the mocked API: availability, errors, uploads, statuses (port 4179). */
test.use({ baseURL: process.env.PARTNER_BASE_URL ?? "http://127.0.0.1:4179" });

const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64");
const image = (name: string) => ({ name, mimeType: "image/png", buffer: png });
const file = (page: Page, key: string) => page.locator(`[data-file-input="${key}"]`);
const upload = async (page: Page, ...keys: string[]) => { for (const key of keys) await file(page, key).setInputFiles(image(`${key}.png`)); };
const fill = async (page: Page, values: Record<string, string>) => { for (const [id, value] of Object.entries(values)) await page.locator(`#pf-${id}`).fill(value); };
const select = async (page: Page, values: Record<string, string>) => { for (const [id, value] of Object.entries(values)) await page.locator(`#pf-${id}`).selectOption(value); };
const combo = async (page: Page, id: string, value: string) => { const box = page.locator(`#pf-${id}`); await box.click(); await box.fill(value); await box.press("Tab"); };
const next = (page: Page) => page.locator("[data-partner-form] button[type=submit]").click();
const step = (page: Page, number: number) => expect(page.locator("[data-partner-form]")).toHaveAttribute("data-step", String(number));
const phone = "1001234567";
const chooseCountry = async (page: Page, id: string, name: string) => { const box = page.locator(`#pf-${id}`); await box.click(); await box.fill(name); await box.press("Enter"); };
const text = (en: string, ar: string, locale: string) => (locale === "ar" ? ar : en);

/** Steps 1 and 2 of the individual owner flow. */
async function ownerStepsOne(page: Page) {
  await visit(page, "/transportation/add-your-car/car-owner");
  await page.locator("[data-file-input=photo]").setInputFiles(image("owner.png"));
  await page.locator("#pf-idType").check();
  await fill(page, { fullName: "Sample Owner", email: "owner@example.test", mobile: phone, idNumber: "29001011234567", dob: "1990-01-01", region: "Sample Region", address: "1 Sample Street" });
  for (const id of ["nationality", "country"]) { const box = page.locator(`#pf-${id}`); await box.click(); await box.fill("Egypt"); await box.press("Enter"); }
  await combo(page, "city", "Sample");
  await next(page);
  await step(page, 2);
  await combo(page, "brand", "Sample");
  await combo(page, "model", "Sedan");
  await select(page, { year: "2022", color: "white", category: "sedan", transmission: "automatic", fuel: "petrol", ownership: "owned" });
  await fill(page, { seats: "5", luggage: "3", plate: "ABC 123", plateRegion: "Cairo", registrationExpiry: "2035-01-01", insuranceExpiry: "2035-01-01", vin: "WVWZZZ1JZXW000001", odometer: "25000" });
  await page.locator("#pf-ac").check();
  await upload(page, "photoFront", "photoBack", "photoRight", "photoLeft");
  await next(page);
  await step(page, 3);
}

/** The owner drives: fills the licence and leaves step 3 (which saves everything to the server). */
async function ownerDriverStep(page: Page) {
  await page.getByRole("radio", { name: /I will drive the vehicle myself|سأقود السيارة بنفسي/ }).check();
  await fill(page, { ownLicNumber: "L-1", ownLicIssue: "2015-01-01", licenceExpiry: "2035-01-01", ownLicExperience: "8", ownLicEmergencyName: "Sample Contact", ownLicEmergencyPhone: phone });
  await select(page, { ownLicType: "private" });
  const box = page.locator("#pf-ownLicCountry"); await box.click(); await box.fill("Egypt"); await box.press("Enter");
  await page.locator("#pf-ownLicLanguages").check();
}

const documentKeys = ["partner__identity_front", "partner__identity_back", "partner__criminal_record", "vehicle__registration_front", "vehicle__insurance", "driver__driving_license_front", "driver__driving_license_back"];
async function ownerDocuments(page: Page) {
  await upload(page, ...documentKeys);
  await page.locator("[data-expiry='vehicle__insurance']").fill("2035-01-01");
  await page.locator("[data-expiry='driver__driving_license_front']").fill("2035-01-01");
}
async function reachReview(page: Page) {
  await ownerStepsOne(page);
  await ownerDriverStep(page);
  await next(page);
  await step(page, 4);
  await ownerDocuments(page);
  await next(page);
  await step(page, 5);
}
const accept = async (page: Page) => { for (const id of ["acceptAccuracy", "acceptTerms", "acceptLegal"]) await page.locator(`#pf-${id}`).check(); };
const submitButton = (page: Page) => page.getByRole("button", { name: /^(Submit Registration|إرسال التسجيل)$/ });

/** Optional screenshots for visual review: only when PARTNER_SHOTS is set. */
async function snap(page: Page, name: string) {
  const shots = process.env.PARTNER_SHOTS;
  if (!shots) return;
  const size = page.viewportSize()!;
  const arabic = (await page.locator("html").getAttribute("dir")) === "rtl";
  for (const width of [1440, 390]) { await page.setViewportSize({ width, height: 900 }); await page.waitForTimeout(400); await page.screenshot({ path: `${shots}/${arabic ? "ar" : "en"}-${width}-${name}.png`, fullPage: true }); }
  await page.setViewportSize(size);
}
let mock!: TransportationMock;
for (const locale of ["en", "ar"] as const) {
  test.describe(locale === "ar" ? "Arabic, right to left" : "English", () => {
    test.beforeEach(async ({ page }) => {
      test.setTimeout(120000);
      await page.addInitScript((value) => localStorage.setItem("royal-vacation.locale", value), locale);
    });

    test(`registration is blocked with a clear message when no policy is configured (${locale})`, async ({ page }) => {
      mock = await mockTransportation(page, { policyConfigured: false });
      await visit(page, "/transportation/add-your-car/car-owner");
      await chooseCountry(page, "country", "Egypt");
      const notice = page.locator("[data-availability=policy]");
      await expect(notice).toContainText(text("Registration is currently unavailable for the selected country and partner type.", "التسجيل غير متاح حاليًا للدولة ونوع الشريك المحددين.", locale));
      await expect(page.locator("[data-submitted]")).toHaveCount(0);
      expect(mock.count("POST", /\/applications$/)).toBe(0);
      await snap(page, "notice-policy");
      expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
    });

    test(`a switched-off service explains itself and offers a retry (${locale})`, async ({ page }) => {
      mock = await mockTransportation(page, { optionsStatus: 503 });
      await visit(page, "/transportation/add-your-car/car-owner");
      await chooseCountry(page, "country", "Egypt");
      await expect(page.locator("[data-availability=unavailable], [data-availability=error]")).toBeVisible();
      mock.config.optionsStatus = 200;
      await page.locator("[data-availability] button").click();
      await expect(page.locator("[data-availability]")).toHaveCount(0);
      expect(mock.count("POST", /\/applications$/)).toBe(0);
    });
  });
}

test("a rate limit is announced, waits for Retry-After and never retries by itself", async ({ page }) => {
  mock = await mockTransportation(page);
  mock.inject({ match: /\/applications$/, method: "POST", status: 429, headers: { "Retry-After": "3" }, body: { message: "Too many." } });
  await ownerStepsOne(page);
  await ownerDriverStep(page);
  await next(page);
  await expect(page.locator("[data-stop=rate]")).toContainText(/3/);
  await step(page, 3);
  await page.waitForTimeout(1500);
  expect(mock.count("POST", /\/applications$/)).toBe(1);
  // After the wait the same action succeeds, and only then is the application created.
  await page.waitForTimeout(2200);
  await next(page);
  await step(page, 4);
  expect(mock.count("POST", /\/applications$/)).toBe(2);
});

test("an uncertain create (dropped connection) is not repeated without the visitor asking", async ({ page }) => {
  mock = await mockTransportation(page);
  await ownerStepsOne(page);
  await ownerDriverStep(page);
  await page.route(/\/api\/v1\/transportation\/applications$/, (route) => (route.request().method() === "POST" ? route.abort("connectionreset") : route.fallback()));
  await next(page);
  await expect(page.locator("[data-stop=uncertain]")).toBeVisible();
  await page.waitForTimeout(1500);
  expect(mock.count("POST", /\/applications$/)).toBe(0);
  await step(page, 3);
  await expect(page.locator("#pf-ownLicNumber")).toHaveValue("L-1");
});

for (const [label, status] of [["401 (expired token)", 401], ["404 (application unavailable)", 404]] as const) {
  test(`after a ${label} the application is never recreated by itself; a new one needs a confirmed click`, async ({ page }) => {
    mock = await mockTransportation(page);
    mock.inject({ match: /\/vehicles$/, method: "POST", status, body: { message: "Gone." } });
    await ownerStepsOne(page);
    await ownerDriverStep(page);
    await next(page);
    await expect(page.locator("[data-stop=session]")).toBeVisible();
    await step(page, 3);
    await expect(page.locator("#pf-ownLicNumber")).toHaveValue("L-1");
    expect(mock.count("POST", /\/applications$/)).toBe(1);
    // Trying again, even several times, never creates an application on its own.
    await next(page);
    await expect(page.locator("[data-stop=session]")).toBeVisible();
    await next(page);
    await page.waitForTimeout(800);
    expect(mock.count("POST", /\/applications$/)).toBe(1);
    expect(mock.count("POST", /\/vehicles$/)).toBe(1);
    // The B2B session is untouched: nobody is signed out and the page does not move.
    await expect(page).toHaveURL(/add-your-car\/car-owner/);
    await expect(page.locator("[data-stop=session]")).not.toContainText(/token|401|404|API/i);
    // Starting over asks first; cancelling changes nothing.
    await page.locator("[data-new-application]").click();
    await expect(page.locator("[data-confirm-new]")).toBeVisible();
    if (status === 401) await snap(page, "notice-session-confirm");
    await page.locator("[data-confirm-new]").getByRole("button", { name: /Cancel|إلغاء/ }).click();
    await next(page);
    await page.waitForTimeout(500);
    expect(mock.count("POST", /\/applications$/)).toBe(1);
    // Confirming allows exactly one new application, on the next save.
    await page.locator("[data-new-application]").click();
    await page.locator("[data-confirm-new-yes]").click();
    expect(mock.count("POST", /\/applications$/)).toBe(1);
    await next(page);
    await step(page, 4);
    expect(mock.count("POST", /\/applications$/)).toBe(2);
    await expect(page.locator("#pf-ownLicNumber, [data-upload-summary]").first()).toBeVisible();
  });
}

test("an agency drawer that meets an expired session does not create an application", async ({ page }) => {
  mock = await mockTransportation(page);
  await visit(page, "/transportation/add-your-car/travel-agency");
  await fill(page, { companyName: "Sample Travel Co", legalName: "Sample Travel Co Legal", commercialNumber: "CR-445566", transportationLicense: "TL-1", businessEmail: "office@example.test", businessPhone: phone, region: "Sample Region", address: "1 Sample Street" });
  await chooseCountry(page, "country", "Egypt");
  await combo(page, "city", "Sample");
  await next(page); await step(page, 2);
  await fill(page, { repName: "Sample Person", idNumber: "29001011234567" });
  await next(page); await step(page, 3);
  expect(mock.count("POST", /\/applications$/)).toBe(1);
  mock.inject({ match: /\/vehicles$/, method: "POST", status: 401, body: { message: "Unauthenticated." } });
  await page.locator("[data-add-vehicle]").click();
  await combo(page, "brand", "Sample"); await combo(page, "model", "Sedan");
  await select(page, { year: "2022", color: "white", category: "sedan", transmission: "automatic", fuel: "petrol", ownership: "owned" });
  await fill(page, { seats: "5", luggage: "3", plate: "ABC 123", plateRegion: "Cairo", registrationExpiry: "2035-01-01", insuranceExpiry: "2035-01-01", vin: "WVWZZZ1JZXW000001", odometer: "25000" });
  await page.locator("#pf-ac").check();
  await upload(page, "photoFront", "photoBack", "photoRight", "photoLeft");
  await page.locator("[data-save-vehicle]").click();
  await expect(page.locator("[data-drawer] [data-stop=session]")).toBeVisible();
  await page.locator("[data-save-vehicle]").click();
  await page.waitForTimeout(600);
  expect(mock.count("POST", /\/applications$/)).toBe(1);
  await expect(page.locator("[data-drawer]")).toBeVisible();
  await expect(page.locator("#pf-plate")).toHaveValue("ABC 123");
});

test("an unreadable creation reply is reported and not repeated by itself", async ({ page }) => {
  mock = await mockTransportation(page);
  await ownerStepsOne(page);
  await ownerDriverStep(page);
  mock.inject({ match: /\/applications$/, method: "POST", status: 200, body: { oops: true } });
  await next(page);
  await expect(page.locator("[data-stop]")).toBeVisible();
  await page.waitForTimeout(1200);
  expect(mock.count("POST", /\/applications$/)).toBe(1);
});

test("server field errors land on the field and move the visitor to its step", async ({ page }) => {
  mock = await mockTransportation(page);
  mock.inject({ match: /\/vehicles$/, method: "POST", status: 422, body: { message: "Invalid.", errors: { plate_number: ["The plate number has already been taken."] } } });
  await ownerStepsOne(page);
  await ownerDriverStep(page);
  await next(page);
  await step(page, 2);
  await expect(page.locator("#pf-plate")).toHaveAttribute("aria-invalid", "true");
  await expect(page.getByText(/already been taken/).first()).toBeVisible();
  await page.locator("#pf-plate").fill("XYZ 987");
  await next(page); await step(page, 3);
  await next(page); await step(page, 4);
});

test("a failed upload shows its reason and can be retried", async ({ page }) => {
  mock = await mockTransportation(page);
  await ownerStepsOne(page);
  await ownerDriverStep(page);
  await next(page);
  await step(page, 4);
  mock.inject({ match: /\/documents$/, file: /identity_front/, method: "POST", status: 422, body: { message: "Invalid.", errors: { file: ["The file could not be read."] } } });
  await upload(page, "partner__identity_front");
  await expect(page.locator("[data-file-field=partner__identity_front]")).toContainText(/Try again|إعادة المحاولة/);
  await snap(page, "upload-failed");
  await page.locator("[data-file-field=partner__identity_front]").getByRole("button", { name: /Try again|إعادة المحاولة/ }).click();
  await expect(page.locator("[data-file-field=partner__identity_front]")).not.toContainText(/Try again|إعادة المحاولة/);
  expect(mock.count("POST", /\/documents$/)).toBeGreaterThanOrEqual(2);
});

test("a document with an expiry date cannot be left without one", async ({ page }) => {
  mock = await mockTransportation(page);
  await ownerStepsOne(page);
  await ownerDriverStep(page);
  await next(page);
  await step(page, 4);
  await upload(page, ...documentKeys);
  await next(page);
  await expect(page.getByText(/expiry date|تاريخ انتهاء/i).first()).toBeVisible();
  await step(page, 4);
});

test("submit asks the server first and lists what is still missing without sending", async ({ page }) => {
  mock = await mockTransportation(page);
  await reachReview(page);
  mock.config.extraMissing = ["Upload the medical fitness certificate for the driver."];
  await accept(page);
  await submitButton(page).click();
  await expect(page.locator("[data-stop=incomplete]")).toContainText("medical fitness certificate");
  await expect(page.locator("[data-submitted]")).toHaveCount(0);
  expect(mock.count("POST", /\/submit$/)).toBe(0);
  mock.config.extraMissing = [];
  await submitButton(page).click();
  await expect(page.locator("[data-submitted]")).toBeVisible();
  expect(mock.count("POST", /\/submit$/)).toBe(1);
});

test("a locked application (409) is reported and nothing is submitted twice", async ({ page }) => {
  mock = await mockTransportation(page);
  await reachReview(page);
  mock.inject({ match: /\/submit$/, method: "POST", status: 409, body: { message: "Locked." } });
  await accept(page);
  await submitButton(page).click();
  await expect(page.locator("[data-stop=locked]")).toBeVisible();
  await expect(page.locator("[data-submitted]")).toHaveCount(0);
  expect(mock.count("POST", /\/submit$/)).toBe(1);
});

test("a dropped connection while submitting is reported and the answers stay", async ({ page }) => {
  mock = await mockTransportation(page);
  await reachReview(page);
  await page.route(/\/submit$/, (route) => route.abort("connectionreset"));
  await accept(page);
  await submitButton(page).click();
  await expect(page.locator("[data-stop]")).toBeVisible();
  await expect(page.locator("[data-submitted]")).toHaveCount(0);
  await expect(page.locator("[data-partner-form]")).toContainText("Sample Owner");
});

test("every status from the server is shown, and only update_required reopens the application", async ({ page }) => {
  test.setTimeout(240000);
  mock = await mockTransportation(page);
  await reachReview(page);
  await accept(page);
  await submitButton(page).click();
  await expect(page.locator("[data-submitted]")).toBeVisible();
  await page.getByRole("link", { name: /Track My Application|تتبّع طلبي/ }).click();
  const statuses = ["pending", "under_review", "update_required", "inspection_scheduled", "inspection_failed", "pending_final_approval", "approved", "rejected", "withdrawn", "draft"];
  for (const status of statuses) {
    mock.setStatus(status, status === "update_required" || status === "draft");
    await page.goBack();
    await page.getByRole("link", { name: /Track My Application|تتبّع طلبي/ }).click();
    await expect(page.locator("[data-current-status]")).toHaveAttribute("data-current-status", status);
    await expect(page.locator("[data-status-text]")).not.toBeEmpty();
    if (["update_required", "inspection_failed", "approved", "rejected"].includes(status)) await snap(page, `tracking-${status}`);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), status).toBeLessThanOrEqual(0);
    const reopen = page.getByRole("button", { name: /Update My Application|تحديث طلبي/ });
    if (status === "update_required") await expect(reopen).toBeVisible(); else await expect(reopen).toHaveCount(0);
    // Approval is not activation, and nothing about inspections is invented.
    if (status === "approved") await expect(page.locator("main")).not.toContainText(/you can now receive bookings|activated/i);
  }
});

test("update_required reopens the form, and the corrected application is submitted again", async ({ page }) => {
  test.setTimeout(240000);
  mock = await mockTransportation(page);
  await reachReview(page);
  await accept(page);
  await submitButton(page).click();
  await expect(page.locator("[data-submitted]")).toBeVisible();
  mock.setStatus("update_required", true);
  await page.getByRole("link", { name: /Track My Application|تتبّع طلبي/ }).click();
  await page.getByRole("button", { name: /Update My Application|تحديث طلبي/ }).click();
  await expect(page.locator("[data-partner-form]")).toBeVisible();
  await step(page, 5);
  await expect(page.locator("#pf-fullName")).toHaveCount(0);
  await accept(page);
  await submitButton(page).click();
  await expect(page.locator("[data-submitted]")).toBeVisible();
  expect(mock.count("POST", /\/submit$/)).toBe(2);
  expect(mock.count("POST", /\/applications$/)).toBe(1);
});
