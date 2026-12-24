import { expect, test, type Page } from "@playwright/test";
import { visit } from "./helpers/demo-login";
import { individualDocs, mockTransportation, type TransportationMock } from "./helpers/transportation-mock";

/* Partner registration and application tracking against the mocked Transportation API (port 4179). */
test.use({ baseURL: process.env.PARTNER_BASE_URL ?? "http://127.0.0.1:4179" });

let mock!: TransportationMock;
test.beforeEach(async ({ page }) => { page.setDefaultTimeout(20000); mock = await mockTransportation(page); });
const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64");
const image = (name: string) => ({ name, mimeType: "image/png", buffer: png });
const file = (page: Page, key: string) => page.locator(`[data-file-input="${key}"]`);
const upload = async (page: Page, ...keys: string[]) => { for (const key of keys) await file(page, key).setInputFiles(image(`${key}.png`)); };
const fill = async (page: Page, values: Record<string, string>) => { for (const [id, value] of Object.entries(values)) await page.locator(`#pf-${id}`).fill(value); };
const select = async (page: Page, values: Record<string, string>) => { for (const [id, value] of Object.entries(values)) await page.locator(`#pf-${id}`).selectOption(value); };
const check = async (page: Page, ...ids: string[]) => { for (const id of ids) await page.locator(`#pf-${id}`).check(); };
const next = (page: Page) => page.locator("[data-partner-form] button[type=submit]").click();
const widths = [320, 375, 390, 768, 1024, 1280, 1440, 1920];
/** Matches a control or message by its English or Arabic wording, so one walk covers both languages. */
const L = (en: string, ar: string) => new RegExp(`^(?:${[en, ar].map((text) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|")})$`);
const button = (page: Page, en: string, ar: string) => page.getByRole("button", { name: L(en, ar) });
const message = (page: Page, en: string, ar: string) => expect(page.getByText(L(en, ar)).first()).toBeVisible();
const countryOf = async (page: Page, id: string, name: string) => { await page.locator(`#pf-${id}`).click(); await page.locator(`#pf-${id}`).fill(name); await page.locator(`#pf-${id}`).press("Enter"); };
const country = (page: Page, name: string) => countryOf(page, "country", name);
/** A search select that also keeps typed text (city, vehicle make and model). */
const combo = async (page: Page, id: string, value: string) => { const box = page.locator(`#pf-${id}`); await box.click(); await box.fill(value); await box.press("Tab"); };
/** Latin words on an Arabic page that are neither typed by the visitor nor codes and file formats. */
const untranslated = (page: Page) => page.locator("main").evaluate((main) => {
  let text = (main as HTMLElement).innerText;
  for (const typed of [/•••• \S+/g, /\S+@example\.test/g, /\S+\.png/g, /LOCAL-[A-Z0-9]+/g, /APP-\d+/g, /Sample (Travel Co|Person|Bank|Owner|Driver|Street|Sedan|Town|Region|Contact)/g, /Nasr City office/g, /ABC 123/g, /WVWZZZ\w+/g, /(CR|TX)-\d+/g, /\bEG\d+/g, /Comprehensive\.|Late fee applies\.|Reviewed with the insurer\.|Free up to 24 hours before\./g, /Sample|Sedan|White|Lyon/g]) text = text.replace(typed, " ");
  const allowed = new Set(["PDF", "JPG", "PNG", "WEBP", "IBAN", "LLC", "VIN", "Mada", "USD", "EGP", "SAR", "AED", "EUR", "KWD"]);
  return [...new Set((text.match(/[A-Za-z]{2,}/g) ?? []).filter((word) => !allowed.has(word)))];
});
/** No horizontal overflow at phone, tablet and desktop widths; optionally a screenshot for visual review. */
async function fits(page: Page, name: string) {
  const size = page.viewportSize()!;
  for (const width of widths) {
    await page.setViewportSize({ width, height: 900 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), `${name} at ${width}px`).toBeLessThanOrEqual(0);
  }
  const arabicPage = (await page.locator("html").getAttribute("dir")) === "rtl";
  if (arabicPage) expect(await untranslated(page), `${name}: untranslated words`).toEqual([]);
  const shots = process.env.PARTNER_SHOTS;
  if (shots) {
    const arabic = (await page.locator("html").getAttribute("dir")) === "rtl";
    for (const width of [1440, 768, 390]) {
      await page.setViewportSize({ width, height: 900 });
      await page.waitForTimeout(700); // let the step's short entrance finish
      await page.screenshot({ path: `${shots}/${arabic ? "ar" : "en"}-${width}-${name}.png`, fullPage: true });
    }
  }
  await page.setViewportSize(size);
}
/** Optional screenshot of the current state (phone and desktop) for visual review: only when PARTNER_SHOTS is set. */
async function shoot(page: Page, name: string) {
  const shots = process.env.PARTNER_SHOTS;
  if (!shots) return;
  const size = page.viewportSize()!;
  const arabic = (await page.locator("html").getAttribute("dir")) === "rtl";
  for (const width of [1440, 768, 390]) {
    await page.setViewportSize({ width, height: 900 });
    await page.waitForTimeout(500);
    await page.screenshot({ path: `${shots}/${arabic ? "ar" : "en"}-${width}-${name}.png` });
  }
  await page.setViewportSize(size);
}
const step = async (page: Page, number: number) => {
  await expect(page.locator("[data-partner-form]")).toHaveAttribute("data-step", String(number));
  await expect(page.locator("[data-partner-hero]")).toBeVisible();
  await expect(page.locator("nav[aria-label] li[aria-current], nav li[data-state=current]").first()).toBeVisible();
  const flow = await page.locator("[data-partner-form]").getAttribute("data-partner-form");
  await expect(page.locator("[data-partner-form] header h2")).toBeVisible();
  await fits(page, `${flow}-${number}`);
};
const stored = (page: Page) => page.evaluate(() => JSON.stringify({ ...sessionStorage }) + JSON.stringify({ ...localStorage }));
const sample = { phone: "1001234567", id: "29001011234567", iban: "EG380019000500000000263180002" };
const inDrawer = (page: Page) => page.locator("[data-drawer]");
const saveDrawer = async (page: Page, which: "vehicle" | "driver") => { await inDrawer(page).locator(`[data-save-${which}]`).click(); await expect(inDrawer(page)).toHaveCount(0); };

test("Add Your Car asks for a partner type before continuing", async ({ page }) => {
  await visit(page, "/transportation");
  await page.getByRole("link", { name: /Add Your Car/ }).first().click();
  await expect(page).toHaveURL(/\/transportation\/add-your-car$/);
  await expect(page.getByRole("radio")).toHaveCount(2);
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page.getByText("Choose a partner type to continue.")).toBeVisible();
  await page.getByRole("radio", { name: "Car Owner" }).check();
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page).toHaveURL(/add-your-car\/car-owner$/);
});

test("the partner choice marks the selected card and keeps tracking within reach", async ({ page }) => {
  await visit(page, "/transportation/add-your-car");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Become a Rental Partner");
  const cards = page.locator("[data-partner-type]");
  const [first, second] = [await cards.nth(0).boundingBox(), await cards.nth(1).boundingBox()];
  expect(first!.width).toBeCloseTo(second!.width, 0);
  expect(first!.height).toBeCloseTo(second!.height, 0);
  await page.getByRole("radio", { name: "Travel Agency" }).focus();
  await page.keyboard.press("ArrowRight");
  await expect(page.getByRole("radio", { name: "Car Owner" })).toBeChecked();
  await expect(cards.nth(1)).toHaveCSS("background-color", "rgb(255, 248, 236)");
  await page.getByRole("link", { name: "Track Application Status" }).click();
  await expect(page).toHaveURL(/\/transportation\/applications$/);
});

test("the old listing address leads to the partner choice", async ({ page }) => {
  await visit(page, "/transportation");
  await page.goto("/transportation/list-your-car");
  await expect(page).toHaveURL(/\/transportation\/add-your-car$/);
  await page.goto("/car-rental/list-your-car");
  await expect(page).toHaveURL(/\/transportation\/add-your-car$/);
});


const formats = "JPG, PNG, WEBP, PDF";
/** The visitor chose a file the server's limits do not accept. */
const notAccepted = (page: Page) => message(page, `Only ${formats} files up to 10 MB are accepted.`, `تُقبل ملفات ${formats} حتى 10 ميجابايت فقط.`);
const secrets = [sample.id, "EG3800190005", "1234567890", "CR-445566", "Sample Owner", "Sample Bank", "Sample Person", "Sample Driver", "owner@example.test", "office@example.test", "rep@example.test", sample.phone, "1 Sample Street", "ABC 123", "WVWZZZ1JZXW000001"];
/** No personal detail and no application token in browser storage or in the address. */
const noTraces = async (page: Page) => {
  const saved = await stored(page);
  for (const secret of secrets) expect(saved, secret).not.toContain(secret);
  expect(saved).not.toMatch(/rttr_/);
  expect(page.url()).not.toMatch(/rttr_/);
};
const sentKeys = (call?: { body: Record<string, unknown> }) => Object.keys(call?.body ?? {});
const forbiddenKeys = ["status", "provider_id", "source", "approval_status", "operation_status", "bank_account", "bank_name", "iban", "account_holder", "gender_owner"];

/* ---------- Individual owner: five steps ---------- */
async function ownerFlow(page: Page, market = "Egypt", driverMode: "other" | "self" = "other") {
  await visit(page, "/transportation/add-your-car/car-owner");
  await step(page, 1);
  await expect(page.locator("[data-partner-form] [data-step]")).toHaveCount(0);
  // The Individual / Company selector and the Governorate field belong to other flows, not this one.
  await expect(page.locator("#pf-ownerType, #pf-companyName, #pf-governorate")).toHaveCount(0);
  // Bank details and the owner's gender have nowhere to be saved yet: the form does not collect them.
  await expect(page.locator("#pf-accountHolder, #pf-bankName, #pf-accountNumber, #pf-iban, #pf-accountCurrency, [data-field=gender]")).toHaveCount(0);
  await next(page);
  await expect(page.locator("[data-error-summary]")).toBeVisible();
  await message(page, "Enter full name.", "أدخل الاسم الكامل.");
  await check(page, "idType");
  await file(page, "photo").setInputFiles(image("owner.png"));
  await fill(page, { fullName: "Sample Owner", email: "owner@example.test", mobile: sample.phone, idNumber: sample.id, dob: "1990-01-01", region: "Sample Region", address: "1 Sample Street" });
  await page.locator("#pf-nationality").click();
  await shoot(page, "dropdown-nationality");
  await page.locator("#pf-nationality").press("Escape");
  await countryOf(page, "nationality", "Egypt");
  await country(page, market);
  await page.locator("#pf-city").click();
  await shoot(page, "dropdown-city");
  await page.locator("#pf-city").press("Escape");
  await combo(page, "city", "Sample");
  await next(page);
  await step(page, 2);
  // Transportation with a driver: no rental price, pickup, deposit, calendar or rental policy is asked.
  for (const removed of ["daily", "weekly", "monthly", "currency", "minDays", "maxDays", "securityDeposit", "extraKmFee", "lateFee", "minAge", "pickupCity", "delivery", "availability", "fuelPolicy", "mileagePolicy", "cancellationPolicy", "latePolicy", "damagePolicy", "extraTerms"]) await expect(page.locator(`#pf-${removed}`), removed).toHaveCount(0);
  await expect(page.locator("[data-partner-form]")).not.toContainText(/rental|pickup|deposit|seasonal|blocked dates|الإيجار|الاستلام|التأمين المسترد/i);
  // The vehicle details the API has no field for are not collected either.
  await expect(page.locator("#pf-registrationNumber, #pf-registrationType, #pf-insuranceCompany, #pf-policyNumber, #pf-doors, #pf-condition, #pf-description")).toHaveCount(0);
  await next(page);
  await message(page, "Select vehicle make.", "اختر ماركة السيارة.");
  await expect(page.locator("#pf-brand")).toBeFocused();
  await combo(page, "brand", "Sample");
  await combo(page, "model", "Sedan");
  await select(page, { year: "2022", color: "white", category: "sedan", transmission: "automatic", fuel: "petrol", ownership: "owned" });
  await fill(page, { seats: "5", luggage: "3", plate: "ABC 123", plateRegion: "Cairo", registrationExpiry: "2035-01-01", insuranceExpiry: "2035-01-01", vin: "WVWZZZ1JZXW000001", odometer: "25000" });
  await check(page, "ac");
  await upload(page, "photoFront", "photoBack");
  await next(page);
  await message(page, "Upload right side.", "ارفع الجانب الأيمن.");
  await upload(page, "photoRight", "photoLeft");
  await next(page);
  await step(page, 3);
  // Nothing is sent to the server before the owner has said who drives.
  expect(mock.count("POST", /\/applications$/)).toBe(0);
  await expect(page.getByRole("radio")).toHaveCount(2);
  await next(page);
  await message(page, "Select driver type.", "اختر نوع السائق.");
  if (driverMode === "self") {
    await page.getByRole("radio", { name: /I will drive the vehicle myself|سأقود السيارة بنفسي/ }).check();
    const own = page.locator("[data-driver-mode=self]");
    // The owner's details are reused, read only: no second set of personal fields.
    await expect(own).toContainText("Sample Owner");
    await expect(own).toContainText("•••• 4567");
    await expect(own).not.toContainText(sample.id);
    await expect(own.locator("[data-file-input]")).toHaveCount(0);
    await button(page, "Edit Owner Details", "تعديل بيانات المالك").waitFor();
    await expect(page.locator("[data-driver-mode=other]")).toHaveCount(0);
    await expect(page.locator("#pf-ownLicNumber")).toBeVisible();
    await next(page);
    await message(page, "Enter driver's license number.", "أدخل رقم رخصة القيادة.");
    await fill(page, { ownLicNumber: "L-1", ownLicIssue: "2015-01-01", licenceExpiry: "2035-01-01", ownLicExperience: "8", ownLicEmergencyName: "Sample Contact" });
    await page.locator("#pf-ownLicEmergencyPhone").fill(sample.phone);
    await select(page, { ownLicType: "private" });
    await countryOf(page, "ownLicCountry", "Egypt");
    await check(page, "ownLicLanguages");
    await next(page);
  } else {
    await page.getByRole("radio", { name: /Assign another driver|تعيين سائق آخر/ }).check();
    const driver = page.locator("[data-driver-mode=other]");
    await expect(driver).toBeVisible();
    await expect(page.locator("[data-driver-mode=self]")).toHaveCount(0);
    await next(page);
    await message(page, "Enter full name.", "أدخل الاسم الكامل.");
    await driver.locator("[data-file-input$='.photo']").setInputFiles(image("driver.png"));
    await driver.locator("[id$=-name]").fill("Sample Driver");
    await driver.locator("[id$=-phone]").fill(sample.phone);
    await driver.locator("[id$=-nationality]").click(); await driver.locator("[id$=-nationality]").fill("Egypt"); await driver.locator("[id$=-nationality]").press("Enter");
    await driver.locator("input[type=radio][name$=idType]").first().check();
    await driver.locator("[id$=-idNumber]").fill(sample.id);
    await driver.locator("[id$=-dob]").fill("1985-05-05");
    await driver.locator("[id$=-address]").fill("2 Sample Street");
    await driver.locator("[id$=-licenceExpiry]").fill("2020-01-01");
    await driver.locator("[id$=-licNumber]").fill("L-12345");
    await driver.locator("[id$=-licType]").selectOption("private");
    await driver.locator("[id$=-licCountry]").click(); await driver.locator("[id$=-licCountry]").fill("Egypt"); await driver.locator("[id$=-licCountry]").press("Enter");
    await driver.locator("[id$=-licIssue]").fill("2015-01-01");
    await driver.locator("[id$=-licExperience]").fill("4");
    await driver.locator("input[type=checkbox][name$=licLanguages]").first().check();
    await driver.locator("[id$=-licEmergencyName]").fill("Sample Contact");
    await driver.locator("[id$=-licEmergencyPhone]").fill(sample.phone);
    await next(page);
    await message(page, "This licence has expired. Enter a valid one.", "هذه الرخصة منتهية. أدخل رخصة سارية.");
    await driver.locator("[id$=-licenceExpiry]").fill("2035-01-01");
    await next(page);
  }
  await step(page, 4);
  // The owner, the vehicle, the driver and their link were saved once each when the driver step was done.
  expect(mock.count("POST", /\/applications$/)).toBe(1);
  expect(mock.count("POST", /\/vehicles$/)).toBe(1);
  expect(mock.count("POST", /\/drivers$/)).toBe(1);
  expect(mock.count("POST", /\/assignments$/)).toBe(1);
  await expect(page.locator("[data-group=driver-docs]")).toHaveCount(1);
  await expect(page.locator("[data-driver-docs]")).toHaveCount(driverMode === "other" ? 1 : 0);
  await expect(page.locator("[data-upload-summary]")).toBeVisible();
  await next(page);
  await expect(page.locator("[data-error-summary]")).toBeVisible();
  const partnerDocs = mock.config.documents(market === "Egypt" ? "EG" : "FR", "individual").filter((item) => item.subject_type === "partner").map((item) => item.document_type);
  await upload(page, ...partnerDocs.map((type) => `partner__${type}`), "vehicle__registration_front", "vehicle__insurance");
  await page.locator("[data-expiry='vehicle__insurance']").fill("2035-01-01");
  if (driverMode === "self") {
    await upload(page, "driver__driving_license_front", "driver__driving_license_back");
    await page.locator("[data-expiry='driver__driving_license_front']").fill("2035-01-01");
  } else {
    const driverKey = await page.locator("[data-driver-docs]").getAttribute("data-driver-docs");
    const driverDocs = mock.config.documents(market === "Egypt" ? "EG" : "FR", "individual").filter((item) => item.subject_type === "driver").map((item) => item.document_type);
    await upload(page, ...driverDocs.map((type) => `drivers.${driverKey}.driver__${type}`));
    await page.locator("[data-driver-docs] [data-expiry='driver__driving_license_front']").fill("2035-01-01");
  }
  await expect(page.locator("[data-upload-summary]")).toContainText(`${partnerDocs.length}/${partnerDocs.length}`);
  await next(page);
  await step(page, 5);
  expect(mock.count("POST", /\/documents$/)).toBeGreaterThanOrEqual(partnerDocs.length + 2);
  const review = page.locator("[data-partner-form]");
  await expect(review).toContainText("Sample Owner");
  if (driverMode === "other") await expect(review).toContainText("Sample Driver");
  await expect(review).not.toContainText(sample.id);
  await button(page, "Edit Owner Details", "تعديل بيانات المالك").click();
  await step(page, 1);
  await expect(page.locator("#pf-fullName")).toHaveValue("Sample Owner");
  await page.goBack();
  await step(page, 5);
  for (const [en, ar, to] of [["Edit Vehicle Details", "تعديل بيانات السيارة", 2], ["Edit Driver Details", "تعديل بيانات السائق", 3], ["Edit Documents", "تعديل المستندات", 4]] as const) {
    await button(page, en, ar).click();
    await step(page, to);
    await page.goBack();
    await step(page, 5);
  }
  await button(page, "Submit Registration", "إرسال التسجيل").click();
  await message(page, "Confirm this to continue.", "أكّد هذا للمتابعة.");
  await check(page, "acceptAccuracy", "acceptTerms", "acceptLegal");
  await button(page, "Submit Registration", "إرسال التسجيل").dblclick();
  await expect(page.locator("[data-submitted]")).toBeVisible();
  // One submission, even after a double click; the number on screen is the server's.
  expect(mock.count("POST", /\/submit$/)).toBe(1);
  expect(mock.count("POST", /\/applications$/)).toBe(1);
  // Nothing the server decides is ever sent, and phone numbers go out in international format.
  for (const call of mock.calls.filter((item) => item.method !== "GET" && !/\/documents$/.test(item.path))) for (const key of forbiddenKeys) expect(sentKeys(call), `${call.method} ${call.path}`).not.toContain(key);
  expect(String(mock.last("POST", /\/applications$/)!.body.phone)).toMatch(/^\+201001234567$/);
  await expect(page.locator("[data-application-id]")).toHaveText(mock.app!.no);
  await expect(page.locator("main")).not.toContainText(/simulat|demo|تجريب|not connected/i);
  await fits(page, "owner-confirmation");
  await noTraces(page);
  await page.getByRole("link", { name: L("Track My Application", "تتبّع طلبي") }).click();
  await expect(page.locator("main")).toContainText("Sample Sedan 2022");
  await expect(page.locator("[data-current-status]")).toHaveAttribute("data-current-status", "pending");
  await fits(page, "tracking-details");
  await page.goBack();
  await button(page, "Add Another Car", "أضف سيارة أخرى").click();
  await expect(page.locator("#pf-fullName")).toHaveValue("");
}

/* ---------- Agency: six steps with vehicle and driver tables ---------- */
async function agencyThroughVehicle(page: Page) {
  await visit(page, "/transportation/add-your-car/travel-agency");
  await step(page, 1);
  // What the API cannot save yet (bank details, business type, coverage, services, estimates) is not collected.
  await expect(page.locator("#pf-accountHolder, #pf-iban, #pf-businessType, #pf-website, #pf-vehicleCount, #pf-driverCount, #pf-coverage-all, [data-city-picker]")).toHaveCount(0);
  await next(page);
  await expect(page.locator("#pf-companyName")).toBeFocused();
  await expect(page.locator("[data-error-summary]")).toBeVisible();
  await fill(page, { companyName: "Sample Travel Co", legalName: "Sample Travel Co LLC", commercialNumber: "CR-445566", transportationLicense: "TL-1", businessEmail: "office@example.test", businessPhone: sample.phone, region: "Sample Region", address: "1 Sample Street" });
  await page.locator("#pf-country").click();
  expect(await page.getByRole("option").count(), "every country is offered").toBeGreaterThan(200);
  await page.locator("#pf-country").press("Escape");
  await country(page, "Egypt");
  await combo(page, "city", "Sample");
  await next(page);
  await step(page, 2);
  await expect(page.locator("#pf-repName")).toBeVisible();
  await expect(page.locator("#pf-repMobile, #pf-repEmail, #pf-birthDate, #pf-repPhoto, #pf-jobTitle")).toHaveCount(0);
  await next(page);
  await message(page, "Enter full name.", "أدخل الاسم الكامل.");
  await fill(page, { repName: "Sample Person", idNumber: sample.id });
  expect(mock.count("POST", /\/applications$/)).toBe(0);
  await next(page);
  await step(page, 3);
  // Company and representative together made the server draft.
  expect(mock.count("POST", /\/applications$/)).toBe(1);
  await next(page);
  await message(page, "Add at least one vehicle.", "أضف سيارة واحدة على الأقل.");
  await expect(page.locator("[data-state=empty]")).toBeVisible();
  // Add a vehicle in the drawer: leaving it with edits asks first.
  await page.locator("[data-add-vehicle]").click();
  await expect(inDrawer(page)).toBeVisible();
  await shoot(page, "drawer-vehicle-empty");
  // The drawer fills the screen height, scrolls inside and keeps its footer in view.
  const panel = await inDrawer(page).locator("[role=dialog]").boundingBox();
  expect(Math.round(panel!.y + panel!.height)).toBe(page.viewportSize()!.height);
  await expect(inDrawer(page).locator("[data-save-vehicle]")).toBeInViewport();
  await combo(page, "brand", "Sample");
  await page.keyboard.press("Escape");
  await expect(inDrawer(page).getByRole("alertdialog")).toBeVisible();
  await button(page, "Keep editing", "متابعة التعديل").click();
  await combo(page, "model", "Sedan");
  await fill(page, { seats: "5", odometer: "20000", plate: "ABC 123", plateRegion: "Cairo", registrationExpiry: "2035-01-01", insuranceExpiry: "2035-01-01", vin: "WVWZZZ1JZXW000001", luggage: "3" });
  await select(page, { year: "2022", color: "white", category: "sedan", transmission: "automatic", fuel: "petrol", ownership: "owned" });
  await inDrawer(page).locator("[data-save-vehicle]").click();
  await expect(inDrawer(page)).toBeVisible();
  await expect(inDrawer(page).locator("[role=alert]").first()).toBeVisible();
  expect(mock.count("POST", /\/vehicles$/)).toBe(0);
  await check(page, "ac");
  await upload(page, "photoFront", "photoBack", "photoRight", "photoLeft");
  await shoot(page, "drawer-vehicle-filled");
  await saveDrawer(page, "vehicle");
  expect(mock.count("POST", /\/vehicles$/)).toBe(1);
  await expect(page.locator("[data-table=vehicles] tbody tr")).toHaveCount(1);
  await expect(page.locator("[data-table=vehicles]")).toContainText("Sample Sedan");
}

async function agencyFlow(page: Page) {
  await agencyThroughVehicle(page);
  await next(page);
  await step(page, 4);
  await next(page);
  await message(page, "Add at least one driver.", "أضف سائقًا واحدًا على الأقل.");
  await page.locator("[data-add-driver]").click();
  await shoot(page, "drawer-driver-empty");
  await upload(page, "photo");
  await fill(page, { name: "Sample Driver", idNumber: sample.id, dob: "1985-05-05", phone: sample.phone, address: "2 Sample Street", licNumber: "L-12345", licIssue: "2015-01-01", licenceExpiry: "2035-01-01", licExperience: "5", licEmergencyName: "Sample Contact", licEmergencyPhone: sample.phone });
  await countryOf(page, "nationality", "Egypt");
  await countryOf(page, "licCountry", "Egypt");
  await select(page, { licType: "private" });
  await check(page, "idType", "licLanguages", "vehicle");
  await saveDrawer(page, "driver");
  expect(mock.count("POST", /\/drivers$/)).toBe(1);
  expect(mock.count("POST", /\/assignments$/)).toBe(1);
  await expect(page.locator("[data-table=drivers] tbody tr")).toHaveCount(1);
  await expect(page.locator("[data-table=drivers]")).toContainText("•••• 4567");
  await expect(page.locator("[data-table=drivers]")).not.toContainText(sample.id);
  await next(page);
  await step(page, 5);
  await expect(page.locator("[data-vehicle-docs]")).toHaveCount(1);
  await expect(page.locator("[data-driver-docs]")).toHaveCount(1);
  await expect(page.locator("[data-upload-summary]")).toContainText(/Company Documents|مستندات الشركة/);
  await next(page);
  await expect(page.locator("[data-error-summary]")).toBeVisible();
  await file(page, "partner__commercial_registration").setInputFiles({ name: "notes.txt", mimeType: "text/plain", buffer: Buffer.from("x") });
  await notAccepted(page);
  await file(page, "partner__commercial_registration").setInputFiles({ name: "big.pdf", mimeType: "application/pdf", buffer: Buffer.alloc(10 * 1024 * 1024 + 1) });
  await expect(page.locator("[data-file-field=partner__commercial_registration] li")).toHaveCount(0);
  await upload(page, "partner__commercial_registration", "partner__representative_identity_front", "partner__representative_identity_back", "partner__tax_certificate");
  const vehicleId = await page.locator("[data-vehicle-docs]").getAttribute("data-vehicle-docs");
  const driverId = await page.locator("[data-driver-docs]").getAttribute("data-driver-docs");
  await upload(page, `vehicles.${vehicleId}.vehicle__registration_front`, `vehicles.${vehicleId}.vehicle__insurance`, `drivers.${driverId}.driver__driving_license_front`, `drivers.${driverId}.driver__identity_front`);
  await page.locator("[data-vehicle-docs] [data-expiry='vehicle__insurance']").fill("2035-01-01");
  await page.locator("[data-driver-docs] [data-expiry='driver__driving_license_front']").fill("2035-01-01");
  await next(page);
  await step(page, 6);
  const review = page.locator("[data-partner-form]");
  await expect(review).toContainText("Sample Travel Co");
  await expect(review).toContainText("Sample Region");
  await expect(review).toContainText("•••• 5566");
  await expect(review).not.toContainText(sample.id);
  // Save as Draft saves on the server and says so: it is not a submission.
  await button(page, "Save as Draft", "حفظ كمسودة").click();
  await expect(page.locator("[data-draft-status]")).toContainText(mock.app!.no);
  await expect(page.locator("[data-submitted]")).toHaveCount(0);
  await noTraces(page);
  await page.getByRole("button", { name: /Edit Vehicles|تعديل السيارات/ }).click();
  await step(page, 3);
  await expect(page.locator("[data-table=vehicles] tbody tr")).toHaveCount(1);
  await page.goBack();
  await step(page, 6);
  await button(page, "Submit Registration", "إرسال التسجيل").click();
  await message(page, "Confirm this to continue.", "أكّد هذا للمتابعة.");
  await check(page, "acceptTerms");
  await button(page, "Submit Registration", "إرسال التسجيل").dblclick();
  await expect(page.locator("[data-submitted]")).toBeVisible();
  expect(mock.count("POST", /\/submit$/)).toBe(1);
  await expect(page.locator("main")).not.toContainText(/simulat|demo|تجريب|not connected/i);
  await expect(page.locator("[data-count=vehicles]")).toHaveText(/^(1|١)$/);
  await expect(page.locator("[data-application-id]")).toHaveText(mock.app!.no);
  await fits(page, "agency-confirmation");
  await noTraces(page);
  await page.getByRole("link", { name: L("Track My Application", "تتبّع طلبي") }).click();
  await expect(page.locator("main")).toContainText("Sample Travel Co");
  await fits(page, "tracking-details");
  await page.goto("/transportation/applications");
  await expect(page.locator("[data-application-row]")).toHaveCount(1);
  await fits(page, "tracking-list");
}

/* The whole walk runs in each language: every step is checked at phone, tablet and desktop widths. */
for (const locale of ["en", "ar"] as const) {
  test.describe(locale === "ar" ? "Arabic, right to left" : "English", () => {
    test.beforeEach(async ({ page }) => { await page.addInitScript((value) => localStorage.setItem("royal-vacation.locale", value), locale); });
    test(`a travel agency registers in six steps with tables, drawers and masked review (${locale})`, async ({ page }) => {
      test.setTimeout(240000);
      await agencyFlow(page);
    });
    test(`an individual owner registers in five steps and tracks the application (${locale})`, async ({ page }) => {
      test.setTimeout(240000);
      await ownerFlow(page);
    });
  });
}

test("the documents asked for follow the server's rules for the chosen country", async ({ page }) => {
  test.setTimeout(240000);
  mock.config.documents = (code, type) => (code === "FR" ? individualDocs.filter((item) => item.document_type !== "criminal_record") : type === "company" ? individualDocs : individualDocs);
  await ownerFlow(page, "France");
  expect(mock.calls.some((call) => call.method === "GET" && /country_code=FR&partner_type=individual/.test(call.path))).toBe(true);
});

test("an owner who drives the vehicle reuses the owner details and adds only the licence", async ({ page }) => {
  test.setTimeout(240000);
  await ownerFlow(page, "Egypt", "self");
  const driver = mock.last("POST", /\/drivers$/)!;
  expect(driver.body.is_partner_owner).toBe(true);
  // The server takes the owner's name, phone and identity from the owner record: none is repeated on the driver.
  for (const key of ["full_name", "phone", "identity_number", "date_of_birth", "address", "nationality_code"]) expect(driver.body, key).not.toHaveProperty(key);
});

test("a saved vehicle can be edited but never offers a delete", async ({ page }) => {
  test.setTimeout(240000);
  await agencyThroughVehicle(page);
  await expect(page.locator("[data-table=vehicles]").getByRole("button", { name: /^(Delete|حذف) / })).toHaveCount(0);
  await expect(page.locator("[data-saved-note]")).toBeVisible();
  await page.locator("[data-table=vehicles]").getByRole("button", { name: /^(View|عرض) / }).click();
  await expect(inDrawer(page)).toContainText("Sample");
  await inDrawer(page).getByRole("button", { name: L("Edit", "تعديل") }).click();
  await select(page, { color: "black" });
  await saveDrawer(page, "vehicle");
  expect(mock.count("PUT", /\/vehicles\/[^/]+$/)).toBe(1);
  expect(mock.last("PUT", /\/vehicles\/[^/]+$/)!.body.color).toBe("black");
  expect(mock.count("POST", /\/vehicles$/)).toBe(1);
  await expect(page.locator("[data-table=vehicles]")).toContainText("Sample Sedan");
});

test("the vehicle limit comes from the server: Add Vehicle stops at it and says why", async ({ page }) => {
  test.setTimeout(240000);
  mock.config.limits.vehicles = 1;
  await agencyThroughVehicle(page);
  await expect(page.locator("[data-add-vehicle]")).toBeDisabled();
  await expect(page.locator("[data-limit-note]")).toBeVisible();
});

test("direct visits: the old listing address redirects, an unknown application is reported", async ({ page }) => {
  await visit(page, "/transportation");
  await page.goto("/transportation/add-your-car/car-owner/vehicle");
  await expect(page).toHaveURL(/add-your-car\/car-owner$/);
  await page.goto("/transportation/applications");
  await expect(page.locator("[data-state=empty]")).toBeVisible();
  await page.goto("/transportation/applications/NONE");
  await expect(page.locator("[data-state=error]")).toBeVisible();
});

for (const locale of ["en", "ar"] as const) {
  test(`partner pages fit from 320px to 1920px in ${locale}`, async ({ page }) => {
    test.setTimeout(120000);
    await page.addInitScript((value) => localStorage.setItem("royal-vacation.locale", value), locale);
    await visit(page, "/transportation/add-your-car");
    for (const path of ["", "/travel-agency", "/travel-agency?step=3", "/car-owner"]) {
      await page.goto(`/transportation/add-your-car${path}`);
      if (path) await expect(page.locator("[data-partner-hero]")).toBeVisible();
      await expect(page.locator("html")).toHaveAttribute("dir", locale === "ar" ? "rtl" : "ltr");
      for (const width of [320, 390, 768, 1024, 1440, 1920]) {
        await page.setViewportSize({ width, height: 900 });
        expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), `${path} ${width}`).toBeLessThanOrEqual(0);
      }
    }
  });
}
