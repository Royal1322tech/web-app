import { expect, test, type Page } from "@playwright/test";
import { visit } from "./helpers/demo-login";

/* Partner registration, car listing and application tracking: local, simulated flows (port 4179). */
test.use({ baseURL: process.env.PARTNER_BASE_URL ?? "http://127.0.0.1:4179" });

test.beforeEach(({ page }) => { page.setDefaultTimeout(20000); });
const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64");
const image = (name: string) => ({ name, mimeType: "image/png", buffer: png });
const file = (page: Page, key: string) => page.locator(`[data-file-input="${key}"]`);
const upload = async (page: Page, ...keys: string[]) => { for (const key of keys) await file(page, key).setInputFiles(image(`${key}.png`)); };
const fill = async (page: Page, values: Record<string, string>) => { for (const [id, value] of Object.entries(values)) await page.locator(`#pf-${id}`).fill(value); };
const select = async (page: Page, values: Record<string, string>) => { for (const [id, value] of Object.entries(values)) await page.locator(`#pf-${id}`).selectOption(value); };
const check = async (page: Page, ...ids: string[]) => { for (const id of ids) await page.locator(`#pf-${id}`).check(); };
const next = (page: Page) => page.locator("[data-partner-form] button[type=submit]").click();
const widths = [320, 390, 768, 1440];
/** Matches a control or message by its English or Arabic wording, so one walk covers both languages. */
const L = (en: string, ar: string) => new RegExp(`^(?:${[en, ar].map((text) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|")})$`);
const button = (page: Page, en: string, ar: string) => page.getByRole("button", { name: L(en, ar) });
const message = (page: Page, en: string, ar: string) => expect(page.getByText(L(en, ar)).first()).toBeVisible();
const countryOf = async (page: Page, id: string, name: string) => { await page.locator(`#pf-${id}`).click(); await page.locator(`#pf-${id}`).fill(name); await page.locator(`#pf-${id}`).press("Enter"); };
const country = (page: Page, name: string) => countryOf(page, "country", name);
/** Latin words on an Arabic page that are neither typed by the visitor nor codes and file formats. */
const untranslated = (page: Page) => page.locator("main").evaluate((main) => {
  let text = (main as HTMLElement).innerText;
  for (const typed of [/•••• \S+/g, /\S+@example\.test/g, /\S+\.png/g, /LOCAL-[A-Z0-9]+/g, /Sample (Travel Co|Person|Bank|Owner|Driver|Street|Sedan|Town)/g, /Nasr City office/g, /ABC 123/g, /WVWZZZ\w+/g, /(CR|TX)-\d+/g, /\bEG\d+/g, /Comprehensive\.|Late fee applies\.|Reviewed with the insurer\.|Free up to 24 hours before\./g, /Sample|Sedan|White|Lyon/g]) text = text.replace(typed, " ");
  const allowed = new Set(["PDF", "JPG", "PNG", "IBAN", "VIN", "Mada", "USD", "EGP", "SAR", "AED", "EUR", "KWD"]);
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
    for (const width of [1280, 390]) {
      await page.setViewportSize({ width, height: 900 });
      await page.waitForTimeout(700); // let the step's short entrance finish
      await page.screenshot({ path: `${shots}/${arabic ? "ar" : "en"}-${width}-${name}.png`, fullPage: true });
    }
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


/* ---------- Individual owner: five steps ---------- */
async function ownerFlow(page: Page, market = "Egypt") {
  const egypt = market === "Egypt";
  await visit(page, "/transportation/add-your-car/car-owner");
  await step(page, 1);
  await expect(page.locator("[data-partner-form] [data-step]")).toHaveCount(0);
  await next(page);
  await expect(page.locator("[data-error-summary]")).toBeVisible();
  await check(page, "ownerType", "idType", "gender");
  await file(page, "photo").setInputFiles(image("owner.png"));
  await fill(page, { fullName: "Sample Owner", email: "owner@example.test", mobile: sample.phone, idNumber: sample.id, dob: "1990-01-01", governorate: "Sample", city: "Sample", address: "1 Sample Street", accountHolder: "Sample Owner", bankName: "Sample Bank", accountNumber: "1234567890", iban: sample.iban });
  await countryOf(page, "nationality", "Egypt");
  await country(page, market);
  await select(page, { accountCurrency: "EGP" });
  await next(page);
  await step(page, 2);
  // The whole former listing (details, photos, locations, prices, policies) is one step.
  await fill(page, { brand: "Sample", model: "Sedan", year: "2019", color: "White", seats: "5", doors: "4", luggage: "3", plate: "ABC 123", vin: "WVWZZZ1JZXW000001", odometer: "25000", registrationExpiry: "2035-01-01", insuranceCompany: "Sample Bank", insuranceExpiry: "2035-01-01" });
  await select(page, { category: "sedan", transmission: "automatic", fuel: "petrol" });
  await upload(page, "photoFront", "photoBack", "photoRight", "photoLeft");
  await countryOf(page, "pickupCountry", "Egypt");
  await fill(page, { pickupCity: "Sample" });
  await button(page, "Add pickup location", "إضافة مكان استلام").click();
  await page.locator("[data-list=pickup] input").fill("Nasr City office");
  await select(page, { currency: "SAR" });
  await fill(page, { daily: "200", weekly: "1200", monthly: "4000", minDays: "2", maxDays: "30", securityDeposit: "500", extraKmFee: "2", lateFee: "50", minAge: "21", cancellationPolicy: "Free up to 24 hours before.", insurancePolicy: "Comprehensive.", latePolicy: "Late fee applies.", damagePolicy: "Reviewed with the insurer." });
  await select(page, { licenceRule: "either" });
  await check(page, "availability", "fuelPolicy", "mileagePolicy");
  await next(page);
  await message(page, "The model year must be 2020 or newer.", "يجب أن تكون سنة الصنع 2020 أو أحدث.");
  await expect(page.locator("#pf-year")).toBeFocused();
  await fill(page, { year: "2022" });
  await next(page);
  await expect(page.locator("#pf-kmPerDay")).toHaveAttribute("aria-invalid", "true");
  await fill(page, { kmPerDay: "200" });
  await next(page);
  await step(page, 3);
  // Driver mode cards: another driver, with its own form.
  await expect(page.getByRole("radio")).toHaveCount(2);
  await page.getByRole("radio", { name: /Assign another driver|تعيين سائق آخر/ }).check();
  if (!egypt) await fill(page, { licenceExpiry: "2035-01-01" });
  await next(page);
  await message(page, "Add at least 1: Driver.", "أضف على الأقل 1: السائق.");
  await page.locator("[data-add-driver]").click();
  const driver = page.locator("[data-list=drivers] [data-list-item]");
  await driver.locator("[data-file-input$='.photo']").setInputFiles(image("driver.png"));
  await driver.locator("[id$=-name]").fill("Sample Driver");
  await driver.locator("input[type=tel]").fill(sample.phone);
  await driver.locator("[id$=-nationality]").click(); await driver.locator("[id$=-nationality]").fill("Egypt"); await driver.locator("[id$=-nationality]").press("Enter");
  await driver.locator("[id$=-idNumber]").fill(sample.id);
  await driver.locator("[id$=-dob]").fill("1985-05-05");
  await driver.locator("input[type=radio]").first().check();
  await driver.locator("[id$=-country]").click(); await driver.locator("[id$=-country]").fill("Egypt"); await driver.locator("[id$=-country]").press("Enter");
  await driver.locator("[id$=-city]").fill("Sample");
  await driver.locator("[id$=-address]").fill("2 Sample Street");
  await driver.locator("[id$=-licenceExpiry]").fill("2020-01-01");
  await driver.locator("[id$=-licNumber]").fill("L-12345");
  await driver.locator("[id$=-licType]").selectOption("private");
  await driver.locator("[id$=-licIssue]").fill("2015-01-01");
  await driver.locator("[id$=-licExperience]").selectOption("3-5");
  await next(page);
  await message(page, "This licence has expired. Enter a valid one.", "هذه الرخصة منتهية. أدخل رخصة سارية.");
  await driver.locator("[id$=-licenceExpiry]").fill("2035-01-01");
  await next(page);
  await step(page, 4);
  await expect(page.locator("[data-driver-docs]")).toHaveCount(1);
  await next(page);
  await expect(page.locator("[data-error-summary]")).toBeVisible();
  await upload(page, "idFile", "idBackFile", "vehicleLicence", "ownershipProof", "insurance");
  if (egypt) await upload(page, "recordFile");
  else await upload(page, "licenceFile");
  for (const key of ["idFile", "licenceFile", "authorizationFile", ...(egypt ? ["recordFile"] : [])]) await file(page, `drivers.${await page.locator("[data-driver-docs]").getAttribute("data-driver-docs")}.${key}`).setInputFiles(image(`${key}.png`));
  await next(page);
  await step(page, 5);
  const review = page.locator("[data-partner-form]");
  await expect(review).toContainText("Sample Owner");
  await expect(review).toContainText("Sample Driver");
  await expect(review).not.toContainText(sample.id);
  await expect(review).not.toContainText(sample.iban);
  await expect(review).not.toContainText("1234567890");
  await button(page, "Edit Owner Details", "تعديل بيانات المالك").click();
  await step(page, 1);
  await expect(page.locator("#pf-fullName")).toHaveValue("Sample Owner");
  await page.goBack();
  await step(page, 5);
  await check(page, "assigned");
  await button(page, "Submit Registration", "إرسال التسجيل").click();
  await message(page, "Confirm this to continue.", "أكّد هذا للمتابعة.");
  await check(page, "acceptAccuracy", "acceptTerms", "acceptLegal");
  await button(page, "Submit Registration", "إرسال التسجيل").dblclick();
  await expect(page.locator("[data-submitted]")).toBeVisible();
  await expect(page.locator("main")).not.toContainText(/simulat|demo|تجريب|not connected/i);
  await fits(page, "owner-confirmation");
  const saved = await stored(page);
  for (const secret of [sample.id, "EG3800190005", "1234567890", "Sample Owner", "Sample Bank", "owner@example.test", sample.phone]) expect(saved, secret).not.toContain(secret);
  await page.getByRole("link", { name: L("Track My Application", "تتبّع طلبي") }).click();
  await expect(page.locator("main")).toContainText("Sample Sedan 2022");
  await fits(page, "tracking-details");
  await page.goBack();
  await button(page, "Add Another Car", "أضف سيارة أخرى").click();
  await expect(page.locator("#pf-fullName")).toHaveValue("");
}

/* ---------- Agency: six steps with vehicle and driver tables ---------- */
async function agencyThroughVehicle(page: Page) {
  await visit(page, "/transportation/add-your-car/travel-agency");
  await step(page, 1);
  await next(page);
  await expect(page.locator("#pf-companyName")).toBeFocused();
  await expect(page.locator("[data-error-summary]")).toBeVisible();
  await fill(page, { companyName: "Sample Travel Co", commercialNumber: "CR-445566", taxNumber: "TX-778899", businessEmail: "office@example.test", businessPhone: sample.phone, governorate: "Sample", city: "Sample", address: "1 Sample Street", accountHolder: "Sample Travel Co", bankName: "Sample Bank", accountNumber: "1234567890", iban: sample.iban });
  await select(page, { businessType: "travel_agency", accountCurrency: "EGP" });
  await page.locator("#pf-country").click();
  expect(await page.getByRole("option").count(), "every country is offered").toBeGreaterThan(200);
  await page.locator("#pf-country").press("Escape");
  await country(page, "Egypt");
  await check(page, "coverage-specific", "services");
  await next(page);
  await message(page, "Select at least one city.", "اختر مدينة واحدة على الأقل.");
  const cities = page.locator("[data-city-picker]");
  await cities.getByRole("searchbox").fill("Sample Town");
  await cities.getByRole("searchbox").press("Enter");
  await expect(button(page, "Remove Sample Town", "حذف Sample Town")).toBeVisible();
  await next(page);
  await step(page, 2);
  await file(page, "repPhoto").setInputFiles(image("rep.png"));
  await fill(page, { repName: "Sample Person", repMobile: sample.phone, repEmail: "rep@example.test", idNumber: sample.id, birthDate: "1990-01-01", repCity: "Sample", repAddress: "1 Sample Street" });
  await select(page, { jobTitle: "owner", authorization: "owner" });
  await countryOf(page, "nationality", "Egypt");
  await countryOf(page, "repCountry", "Egypt");
  await check(page, "idType", "gender");
  await next(page);
  await step(page, 3);
  await next(page);
  await message(page, "Add at least one vehicle.", "أضف سيارة واحدة على الأقل.");
  await expect(page.locator("[data-state=empty]")).toBeVisible();
  // Add a vehicle in the drawer: leaving it with edits asks first.
  await page.locator("[data-add-vehicle]").click();
  await expect(inDrawer(page)).toBeVisible();
  await fill(page, { brand: "Sample" });
  await page.keyboard.press("Escape");
  await expect(inDrawer(page).getByRole("alertdialog")).toBeVisible();
  await button(page, "Keep editing", "متابعة التعديل").click();
  await fill(page, { model: "Sedan", year: "2022", color: "White", seats: "5", plate: "ABC 123", registrationNumber: "R-1", registrationExpiry: "2035-01-01", insuranceCompany: "Sample Bank", policyNumber: "P-1", insuranceExpiry: "2035-01-01", vin: "WVWZZZ1JZXW000001", luggage: "3" });
  await select(page, { category: "sedan", transmission: "automatic", fuel: "petrol", registrationType: "private", condition: "good" });
  await inDrawer(page).locator("[data-save-vehicle]").click();
  await expect(inDrawer(page)).toBeVisible();
  await expect(inDrawer(page).locator("[role=alert]").first()).toBeVisible();
  await upload(page, "photoFront", "photoBack", "photoRight", "photoLeft");
  await saveDrawer(page, "vehicle");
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
  await upload(page, "photo");
  await fill(page, { name: "Sample Driver", idNumber: sample.id, dob: "1985-05-05", phone: sample.phone, licenceExpiry: "2035-01-01" });
  await countryOf(page, "nationality", "Egypt");
  await select(page, { vehicle: await page.locator("#pf-vehicle option:not([value=''])").first().getAttribute("value") ?? "" });
  await saveDrawer(page, "driver");
  await expect(page.locator("[data-table=drivers] tbody tr")).toHaveCount(1);
  await expect(page.locator("[data-table=drivers]")).toContainText("•••• 4567");
  await expect(page.locator("[data-table=drivers]")).not.toContainText(sample.id);
  await next(page);
  await step(page, 5);
  await expect(page.locator("[data-vehicle-docs]")).toHaveCount(1);
  await expect(page.locator("[data-driver-docs]")).toHaveCount(1);
  await next(page);
  await expect(page.locator("[data-error-summary]")).toBeVisible();
  await file(page, "crFile").setInputFiles({ name: "notes.txt", mimeType: "text/plain", buffer: Buffer.from("x") });
  await message(page, "Only PDF, JPG or PNG files up to 10 MB are accepted.", "تُقبل ملفات PDF أو JPG أو PNG حتى 10 ميجابايت فقط.");
  await file(page, "crFile").setInputFiles({ name: "big.pdf", mimeType: "application/pdf", buffer: Buffer.alloc(10 * 1024 * 1024 + 1) });
  await expect(page.locator("[data-file-field=crFile] li")).toHaveCount(0);
  await upload(page, "crFile", "tourismFile", "taxFile");
  const vehicleId = await page.locator("[data-vehicle-docs]").getAttribute("data-vehicle-docs");
  const driverId = await page.locator("[data-driver-docs]").getAttribute("data-driver-docs");
  await upload(page, `vehicles.${vehicleId}.registrationFile`, `vehicles.${vehicleId}.insuranceFile`, `drivers.${driverId}.licenceFile`, `drivers.${driverId}.idFile`, `drivers.${driverId}.recordFile`);
  await next(page);
  await step(page, 6);
  const review = page.locator("[data-partner-form]");
  await expect(review).toContainText("Sample Travel Co");
  await expect(review).toContainText("Sample Town");
  await expect(review).toContainText("•••• 7890");
  await expect(review).not.toContainText("1234567890");
  await expect(review).not.toContainText(sample.id);
  await button(page, "Save as Draft", "حفظ كمسودة").click();
  const draft = await stored(page);
  for (const secret of ["1234567890", sample.id, "EG3800190005", "CR-445566", "Sample Bank", "Sample Person", "rep@example.test", "office@example.test", sample.phone, "1 Sample Street", "ABC 123", "Sample Driver"]) expect(draft, secret).not.toContain(secret);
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
  await expect(page.locator("main")).not.toContainText(/simulat|demo|تجريب|not connected/i);
  await expect(page.locator("[data-count=vehicles]")).toHaveText(/^(1|١)$/);
  await expect(page.locator("[data-application-id]")).toContainText("LOCAL-");
  await fits(page, "agency-confirmation");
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

test("a car owner outside Egypt needs a licence but no Egyptian certificate", async ({ page }) => {
  test.setTimeout(240000);
  await ownerFlow(page, "France");
});

test("editing and deleting a vehicle keeps its drivers consistent", async ({ page }) => {
  test.setTimeout(240000);
  await agencyThroughVehicle(page);
  await page.locator("[data-table=vehicles]").getByRole("button", { name: /^(View|عرض) / }).click();
  await expect(inDrawer(page)).toContainText("Sample");
  await inDrawer(page).getByRole("button", { name: L("Edit", "تعديل") }).click();
  await fill(page, { color: "Black" });
  await saveDrawer(page, "vehicle");
  await expect(page.locator("[data-table=vehicles]")).toContainText("Black");
  await page.locator("[data-table=vehicles]").getByRole("button", { name: /^(Delete|حذف) / }).click();
  await page.locator("[data-confirm-delete]").click();
  await expect(page.locator("[data-state=empty]")).toBeVisible();
});

test("direct visits: the old listing address redirects, an unknown application is reported", async ({ page }) => {
  await visit(page, "/transportation");
  await page.goto("/transportation/add-your-car/car-owner/vehicle");
  await expect(page).toHaveURL(/add-your-car\/car-owner$/);
  await page.goto("/transportation/applications");
  await expect(page.locator("[data-state=empty]")).toBeVisible();
  await page.goto("/transportation/applications/LOCAL-NONE");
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
