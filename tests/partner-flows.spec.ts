import { expect, test, type Page } from "@playwright/test";
import { visit } from "./helpers/demo-login";

/* Partner registration, car listing and application tracking: local, simulated flows (port 4179). */
test.use({ baseURL: "http://127.0.0.1:4179" });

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
const country = async (page: Page, name: string) => { await page.locator("#pf-country").click(); await page.locator("#pf-country").fill(name); await page.locator("#pf-country").press("Enter"); };
/** Latin words on an Arabic page that are neither typed by the visitor nor codes and file formats. */
const untranslated = (page: Page) => page.locator("main").evaluate((main) => {
  let text = (main as HTMLElement).innerText;
  for (const typed of [/\S+@example\.test/g, /\S+\.png/g, /LOCAL-[A-Z0-9]+/g, /Sample (Travel Co|Person|Bank|Owner|Driver|Street|Sedan|Town)/g, /Nasr City office/g, /ABC 123/g, /WVWZZZ\w+/g, /(CR|TX)-\d+/g, /\bEG\d+/g, /Comprehensive\.|Late fee applies\.|Reviewed with the insurer\.|Free up to 24 hours before\./g, /Sample|Sedan|White|Lyon/g]) text = text.replace(typed, " ");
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
  const flow = await page.locator("[data-partner-form]").getAttribute("data-partner-form");
  // Every step of both workflows shares the frame: the hero, the sidebar and a heading with its icon.
  await expect(page.locator("[data-partner-hero]")).toBeVisible();
  await expect(page.locator("[data-registration-sidebar] li[data-state=current]")).toHaveCount(1);
  await expect(page.locator("[data-partner-form] header h2")).toBeVisible();
  await expect(page.locator("[data-partner-form] header svg").first()).toBeVisible();
  await fits(page, `${flow}-${number}`);
};
const stored = (page: Page) => page.evaluate(() => JSON.stringify({ ...sessionStorage }) + JSON.stringify({ ...localStorage }));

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

async function agencyToReview(page: Page) {
  await visit(page, "/transportation/add-your-car/travel-agency");
  await next(page);
  await expect(page.locator("#pf-companyName")).toBeFocused();
  await expect(page.locator("[data-error-summary]")).toBeVisible();
  await fill(page, { companyName: "Sample Travel Co", commercialNumber: "CR-445566", taxNumber: "TX-778899", businessEmail: "office@example.test", businessPhone: "1001234567" });
  await select(page, { businessType: "travel_agency" });
  await page.locator("#pf-country").click();
  expect(await page.getByRole("option").count(), "every country is offered").toBeGreaterThan(200);
  await page.locator("#pf-country").press("Escape");
  await country(page, "Egypt");
  await next(page);
  await step(page, 2);
  await fill(page, { repName: "Sample Person", repMobile: "1001234567", repEmail: "rep@example.test", idNumber: "29001011234567", birthDate: "1990-01-01" });
  await select(page, { jobTitle: "owner" });
  await check(page, "idType", "gender");
  await next(page);
  await step(page, 3);
  await expect(page.locator("[data-partner-form]")).toContainText(/not verified|غير موثق/);
  await file(page, "crFile").setInputFiles({ name: "notes.txt", mimeType: "text/plain", buffer: Buffer.from("x") });
  await message(page, "Only PDF, JPG or PNG files up to 10 MB are accepted.", "تُقبل ملفات PDF أو JPG أو PNG حتى 10 ميجابايت فقط.");
  await file(page, "crFile").setInputFiles({ name: "big.pdf", mimeType: "application/pdf", buffer: Buffer.alloc(10 * 1024 * 1024 + 1) });
  await expect(page.locator("[data-file-field=crFile] li")).toHaveCount(0);
  await upload(page, "crFile", "tourismFile", "taxFile");
  await button(page, "Remove crFile.png", "حذف crFile.png").click();
  await next(page);
  await step(page, 3);
  await upload(page, "crFile");
  await next(page);
  await step(page, 4);
  await country(page, "Egypt");
  await fill(page, { governorate: "Sample", city: "Sample", address: "1 Sample Street" });
  await check(page, "coverage-specific", "services");
  await next(page);
  await message(page, "Select at least one city.", "اختر مدينة واحدة على الأقل.");
  const cities = page.locator("[data-city-picker]");
  await cities.getByRole("searchbox").fill("Alexandria");
  await cities.getByRole("checkbox", { name: L("Alexandria", "الإسكندرية") }).check();
  await expect(button(page, "Remove Alexandria", "حذف الإسكندرية")).toBeVisible();
  await cities.getByRole("searchbox").fill("Sample Town");
  await cities.getByRole("searchbox").press("Enter");
  await expect(button(page, "Remove Sample Town", "حذف Sample Town")).toBeVisible();
  await next(page);
  await step(page, 5);
  await fill(page, { accountHolder: "Sample Travel Co", bankName: "Sample Bank", accountNumber: "1234567890", iban: "EG380019000500000000263180002" });
  expect(await page.locator("#pf-accountCurrency option:not([value=''])").count()).toBe(6);
  await select(page, { accountCurrency: "EGP" });
  await next(page);
  await step(page, 6);
}

async function ownerToCar(page: Page, market = "Egypt") {
  const egypt = market === "Egypt";
  await visit(page, "/transportation/add-your-car/car-owner");
  await check(page, "ownerType", "drives-no");
  await fits(page, "owner-1");
  await fill(page, { fullName: "Sample Owner", email: "owner@example.test", mobile: "1001234567" });
  await country(page, market);
  await next(page);
  await step(page, 2);
  await check(page, "idType");
  await fill(page, { idNumber: "29001011234567" });
  if (egypt) {
    await expect(file(page, "recordFile")).toHaveCount(1);
    await upload(page, "idFile", "recordFile");
  } else {
    await expect(file(page, "recordFile")).toHaveCount(0);
    await fill(page, { licenceExpiry: "2035-01-01" });
    await upload(page, "idFile", "licenceFile");
  }
  await next(page);
  await step(page, 3);
  await fill(page, { governorate: "Sample", city: "Sample", address: "1 Sample Street" });
  await next(page);
  await step(page, 4);
  await fill(page, { accountHolder: "Sample Owner", bankName: "Sample Bank", accountNumber: "1234567890", iban: "EG380019000500000000263180002" });
  await select(page, { accountCurrency: "EGP" });
  await next(page);
  await step(page, 5);
  await next(page);
  await message(page, "Add at least 1: Driver.", "أضف على الأقل 1: السائق.");
  await button(page, "Add Driver", "إضافة سائق").click();
  const driver = page.locator("[data-list=drivers] [data-list-item]");
  await driver.locator("[id$=-name]").fill("Sample Driver");
  await driver.locator("input[type=tel]").fill("1001234567");
  await driver.locator("[id$=-address]").fill("2 Sample Street");
  await driver.locator("input[type=date]").fill("2020-01-01");
  const docs = driver.locator("[data-file-input]");
  await expect(docs).toHaveCount(egypt ? 4 : 3);
  for (let index = 0; index < await docs.count(); index += 1) await docs.nth(index).setInputFiles(image(`driver-${index}.png`));
  await next(page);
  await message(page, "This licence has expired. Enter a valid one.", "هذه الرخصة منتهية. أدخل رخصة سارية.");
  await driver.locator("input[type=date]").fill("2035-01-01");
  await next(page);
  await step(page, 6);
  await check(page, "acceptAccuracy");
  await button(page, "Continue to your car", "المتابعة إلى سيارتك").click();
  await expect(page).toHaveURL(/car-owner\/vehicle$/);
}

test("a car owner outside Egypt needs a licence but no Egyptian certificate", async ({ page }) => {
  await ownerToCar(page, "France");
});

async function ownerAndListing(page: Page) {
  await ownerToCar(page);
  await expect(page.locator("[data-progress]")).toHaveText(L("1 of 7", "1 من 7"));
  await fits(page, "listing-1");
  await fill(page, { brand: "Sample", model: "Sedan", year: "2019", color: "White", seats: "5", doors: "4", luggage: "3", plate: "ABC 123", vin: "WVWZZZ1JZXW000001", odometer: "25000" });
  await select(page, { category: "sedan", transmission: "automatic", fuel: "petrol" });
  await next(page);
  await message(page, "The model year must be 2020 or newer.", "يجب أن تكون سنة الصنع 2020 أو أحدث.");
  await fill(page, { year: "2022" });
  await next(page);
  await step(page, 2);
  await upload(page, "photoFront", "photoBack", "photoRight", "vehicleLicence", "ownershipProof", "insurance");
  await next(page);
  await step(page, 2);
  await upload(page, "photoLeft");
  await file(page, "photoExtra").setInputFiles(Array.from({ length: 7 }, (_, index) => image(`extra-${index}.png`)));
  await expect(page.locator("[data-file-field=photoExtra] li")).toHaveCount(6);
  await next(page);
  await step(page, 3);
  await country(page, "Egypt");
  await fill(page, { city: "Sample" });
  await check(page, "delivery");
  await button(page, "Add pickup location", "إضافة مكان استلام").click();
  await page.locator("[data-list=pickup] input").fill("Nasr City office");
  await next(page);
  await expect(page.locator("#pf-deliveryFee")).toHaveAttribute("aria-invalid", "true");
  await fill(page, { deliveryFee: "100" });
  await next(page);
  await step(page, 4);
  // Vehicle prices take the approved currencies only (the bank account keeps its own, wider list).
  expect(await page.locator("#pf-currency option:not([value=''])").evaluateAll((all) => all.map((option) => (option as HTMLOptionElement).value))).toEqual(["EGP", "SAR", "USD"]);
  await select(page, { currency: "SAR" });
  await fill(page, { daily: "200", weekly: "1200", monthly: "4000", minDays: "5", maxDays: "2", securityDeposit: "500", extraKmFee: "2", lateFee: "50" });
  await check(page, "availability");
  await button(page, "Block Dates", "حجب تواريخ").click();
  await button(page, "Block Dates", "حجب تواريخ").click();
  const blocks = page.locator("[data-list=blocks] [data-list-item]");
  for (const at of [0, 1]) { await blocks.nth(at).locator("input[type=date]").first().fill("2030-01-01"); await blocks.nth(at).locator("input[type=date]").last().fill("2030-01-05"); }
  await next(page);
  await message(page, "The maximum can't be shorter than the minimum.", "لا يمكن أن يكون الأقصى أقل من الأدنى.");
  await message(page, "This period overlaps another one.", "هذه الفترة تتداخل مع فترة أخرى.");
  await button(page, "Remove Blocked period 2", "حذف فترة محجوبة 2").click();
  await fill(page, { maxDays: "30" });
  await expect(page.locator("[data-calendar] [data-status=booked]")).toHaveCount(1);
  await next(page);
  await step(page, 5);
  await expect(page.locator("[data-partner-form] textarea").first()).toHaveValue("");
  await fill(page, { minAge: "21", cancellationPolicy: "Free up to 24 hours before.", insurancePolicy: "Comprehensive.", latePolicy: "Late fee applies.", damagePolicy: "Reviewed with the insurer." });
  await select(page, { licenceRule: "either" });
  await check(page, "fuelPolicy", "mileagePolicy");
  await next(page);
  await expect(page.locator("#pf-kmPerDay")).toHaveAttribute("aria-invalid", "true");
  await fill(page, { kmPerDay: "200" });
  await next(page);
  await step(page, 6);
  const review = page.locator("[data-partner-form]");
  await expect(review).toContainText("Sample Owner");
  await expect(review).toContainText("Sample Driver");
  await expect(review).not.toContainText("29001011234567");
  await expect(review).not.toContainText("EG380019000500000000263180002");
  await button(page, "Submit for Approval", "إرسال للموافقة").click();
  await message(page, "Confirm this to continue.", "أكّد هذا للمتابعة.");
  await page.locator("[data-partner-form] fieldset input[type=checkbox]").first().check();
  await check(page, "acceptAccuracy", "acceptTerms", "acceptLegal");
  await button(page, "Submit for Approval", "إرسال للموافقة").click();
  await expect(page.locator("[data-submitted]")).toContainText(/Application Submitted Successfully!|تم إرسال طلبك بنجاح!/);
  await fits(page, "listing-confirmation");
  await expect(page.locator("[data-timeline] li[data-state=upcoming]")).toHaveCount(3);
  const saved = await stored(page);
  for (const secret of ["29001011234567", "EG3800190005", "1234567890", "recordFile", "vehicleLicence"]) expect(saved).not.toContain(secret);
  await page.getByRole("link", { name: L("Track My Application", "تتبع طلبي") }).click();
  await expect(page.locator("main")).toContainText("Sample Sedan 2022");
  await fits(page, "tracking-details");
  await page.goBack();
  await button(page, "Add Another Car", "إضافة سيارة أخرى").click();
  await expect(page.locator("#pf-brand")).toHaveValue("");
}

async function agencyFlow(page: Page) {
  await agencyToReview(page);
  const review = page.locator("[data-partner-form]");
  await expect(review).toContainText("Sample Travel Co");
  await expect(review).toContainText("•••• 7890");
  await expect(review).toContainText("Sample Town");
  await expect(review).not.toContainText("1234567890");
  await expect(review).not.toContainText("29001011234567");
  await button(page, "Save as Draft", "حفظ كمسودة").click();
  await expect(page.locator("[data-draft-status]")).toContainText(/are not saved|لا تُحفظ/);
  const draft = await stored(page);
  expect(draft).toContain("Sample Travel Co");
  for (const secret of ["1234567890", "29001011234567", "EG3800190005", "CR-445566", "crFile", "Sample Bank", "Sample Person", "rep@example.test", "office@example.test", "1001234567", "1 Sample Street"]) expect(draft).not.toContain(secret);
  await button(page, "Edit Company Information", "تعديل بيانات الشركة").click();
  await step(page, 1);
  await expect(page.locator("#pf-companyName")).toHaveValue("Sample Travel Co");
  await page.goBack();
  await step(page, 6);
  await button(page, "Submit Registration", "إرسال التسجيل").click();
  await message(page, "Confirm this to continue.", "أكّد هذا للمتابعة.");
  await check(page, "acceptTerms");
  await button(page, "Submit Registration", "إرسال التسجيل").dblclick();
  await expect(page.locator("[data-submitted]")).toContainText(/Registration Submitted Successfully!|تم إرسال التسجيل بنجاح!/);
  await expect(page.locator("[data-submitted]")).toContainText(/Nothing was sent to Royal Vacation|لم يُرسل أي شيء/);
  await fits(page, "agency-confirmation");
  await expect(page.locator("[data-application-id]")).toContainText("LOCAL-");
  await page.getByRole("link", { name: L("Track Application Status", "تتبع حالة الطلب") }).click();
  await expect(page.locator("[data-timeline] li").first()).toHaveAttribute("aria-current", "step");
  await expect(page.locator("[data-timeline] li[data-state=upcoming]")).toHaveCount(3);
  await page.goto("/transportation/applications");
  await expect(page.locator("[data-application-row]")).toHaveCount(1);
  await fits(page, "tracking-list");
}

/* The whole walk runs in each language: every step is checked at phone, tablet and desktop widths. */
for (const locale of ["en", "ar"] as const) {
  test.describe(locale === "ar" ? "Arabic, right to left" : "English", () => {
    test.beforeEach(async ({ page }) => { await page.addInitScript((value) => localStorage.setItem("royal-vacation.locale", value), locale); });
    test(`a travel agency registers in six steps with masked review and one local submission (${locale})`, async ({ page }) => {
      test.setTimeout(150000);
      await agencyFlow(page);
    });
    test(`an owner registers, lists a car in seven steps and tracks it (${locale})`, async ({ page }) => {
      test.setTimeout(180000);
      await ownerAndListing(page);
    });
  });
}

test("direct visits: listing needs an owner, an unknown application is reported", async ({ page }) => {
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
      await expect(page.locator("[data-partner-hero]")).toBeVisible();
      await expect(page.locator("html")).toHaveAttribute("dir", locale === "ar" ? "rtl" : "ltr");
      for (const width of [320, 390, 768, 1024, 1440, 1920]) {
        await page.setViewportSize({ width, height: 900 });
        expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), `${path} ${width}`).toBeLessThanOrEqual(0);
      }
    }
  });
}
