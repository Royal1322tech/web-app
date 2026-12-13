import { expect, test, type Locator, type Page } from "@playwright/test";
import { visit } from "./helpers/demo-login";

/* Vehicle category images and the "List your car" partner application (car-with-driver build, port 4179). */
test.use({ baseURL: "http://127.0.0.1:4179" });

const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64");
const photo = { name: "front.png", mimeType: "image/png", buffer: png };
const pdf = (name: string) => ({ name, mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.4\n%%EOF\n") });
const step = (page: Page, n: number) => page.locator(`[data-list-car-step="${n}"]`);
const next = (page: Page) => page.locator("[data-list-car-step] button[type=submit]").click();
const overflow = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
const loaded = (image: Locator) => expect.poll(() => image.evaluate((el: HTMLImageElement) => el.complete && el.naturalWidth > 0)).toBe(true);

async function fillPersonal(page: Page) {
  await page.locator("#car-name").fill("Ahmed Mohamed");
  await page.locator("#car-email").fill("ahmed@example.com");
  await page.locator("#car-phone").fill("101 234 5678");
}
async function fillVehicle(page: Page) {
  await page.locator("#car-category").selectOption("van");
  await page.locator("#car-brand").fill("Mercedes-Benz");
  await page.locator("#car-model").fill("V-Class");
  await page.locator("#car-year").selectOption({ index: 2 });
  await page.locator("#car-colour").selectOption("black");
  await page.locator("#car-plate").fill("EGY 4829");
  await page.locator("#car-seats").selectOption("7");
  await page.locator("#car-bags").selectOption("6");
  await step(page, 2).getByText("Wi-Fi", { exact: true }).click();
  await step(page, 2).getByText("Airport Transfer", { exact: true }).click();
  await step(page, 2).getByText("Hourly Rental", { exact: true }).click();
  await page.locator("#car-photos").setInputFiles(photo);
}
async function fillDriver(page: Page) {
  await step(page, 3).getByText("I am the driver (same as personal details)").click();
  await expect(page.locator("#driver-name")).toHaveValue("Ahmed Mohamed");
  await expect(page.locator("#driver-name")).toBeDisabled();
  await page.locator("#driver-birth").fill("1990-03-15");
  await page.locator("#driver-nationality").fill("Egyptian");
  await page.locator("#driver-gender").selectOption("male");
  await page.locator("#driver-licence").fill("A1234567");
  await page.locator("#driver-expiry").fill("2035-03-15");
  await page.locator("#driver-experience").selectOption("5plus");
  await page.locator("#licence-front").setInputFiles(pdf("licence-front.pdf"));
  await page.locator("#licence-back").setInputFiles(pdf("licence-back.pdf"));
  await page.locator("#national-id").setInputFiles(pdf("id.pdf"));
}

test("every vehicle category has its own local image, and the landing page offers 'List your car'", async ({ page }) => {
  await visit(page, "/transportation");
  const images = page.locator("section[aria-labelledby=cwd-cats] img");
  await expect(images).toHaveCount(6);
  for (const [index, id] of ["economy", "luxury", "suv", "family", "van", "minibus"].entries()) {
    await expect(images.nth(index)).toHaveAttribute("src", `/images/rental/categories/${id}.webp`);
    await images.nth(index).scrollIntoViewIfNeeded();
    await loaded(images.nth(index));
  }
  await expect(page.locator("body")).not.toContainText(/photo not available|\bdemo\b|prototype|mock|frontend/i);
  await expect(page.locator("section[aria-labelledby=cwd-cats]")).toContainText("Images are representative");
  await page.getByRole("link", { name: "List your car" }).click();
  await expect(page).toHaveURL(/\/transportation\/list-your-car$/);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("List Your Car");
});

test("the six steps validate, keep their values, and end ready to send, never 'submitted'", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await visit(page, "/transportation/list-your-car");
  const writes: string[] = [];
  page.on("request", (request) => { if (request.method() !== "GET") writes.push(`${request.method()} ${request.url()}`); });

  await next(page);
  await expect(step(page, 1).getByText("Enter your full name.")).toBeVisible();
  await expect(page.locator("#car-name")).toBeFocused();
  await fillPersonal(page);
  await next(page);

  await expect(page.locator("#list-car-step")).toHaveText("Vehicle Details");
  await expect(page.locator("#list-car-step")).toBeFocused();
  await next(page);
  await expect(step(page, 2).getByText("Choose at least one service.")).toBeVisible();
  await expect(step(page, 2).getByText("Add at least one photo of the vehicle.")).toBeVisible();
  await page.locator("#car-photos").setInputFiles({ name: "notes.txt", mimeType: "text/plain", buffer: Buffer.from("x") });
  await expect(step(page, 2).getByText("Use a JPG, PNG or WebP image.")).toBeVisible();
  await fillVehicle(page);
  await expect(step(page, 2).getByRole("img", { name: "Vehicle photo 1" })).toBeVisible();
  await next(page);

  await next(page);
  await expect(step(page, 3).getByText("Add the front of the driving licence.")).toBeVisible();
  await page.locator("#licence-front").setInputFiles({ name: "big.pdf", mimeType: "application/pdf", buffer: Buffer.alloc(5 * 1024 * 1024 + 1) });
  await expect(step(page, 3).getByText("Each file must be 5 MB or smaller.")).toBeVisible();
  await fillDriver(page);
  await next(page);

  // The driver's documents are already listed here; removing one blocks the step until it is added again.
  await expect(step(page, 4)).toContainText("licence-front.pdf");
  await step(page, 4).getByRole("button", { name: "Remove Driving License (Front)" }).click();
  await next(page);
  await expect(step(page, 4).getByText("Add the vehicle registration.")).toBeVisible();
  await expect(step(page, 4).getByText("Add the front of the driving licence.")).toBeVisible();
  await page.locator("#docs-licence-front").setInputFiles(pdf("licence-front.pdf"));
  await page.locator("#registration").setInputFiles(pdf("registration.pdf"));
  await page.locator("#insurance").setInputFiles(pdf("insurance.pdf"));
  await next(page);

  // Only the chosen services ask for a price.
  await expect(step(page, 5).locator("input[id^=price-]")).toHaveCount(2);
  await next(page);
  await expect(step(page, 5).getByText("Enter a price above zero.")).toHaveCount(2);
  await page.locator("#price-airport").fill("45");
  await page.locator("#price-hourly").fill("20");
  await step(page, 5).getByText("Custom Schedule").click();
  await next(page);

  const review = step(page, 6);
  await expect(review.locator("[data-review='1']")).toContainText("ahmed@example.com");
  await expect(review.locator("[data-review='2']")).toContainText("Mercedes-Benz V-Class");
  await expect(review.locator("[data-review='5']")).toContainText("USD 45");
  await expect(review.locator("[data-review='5']")).toContainText("08:00–22:00");
  // Editing goes back with everything kept.
  await review.getByRole("button", { name: "Edit vehicle details" }).click();
  await expect(page.locator("#car-brand")).toHaveValue("Mercedes-Benz");
  await expect(step(page, 2).getByRole("img", { name: "Vehicle photo 1" })).toBeVisible();
  for (let i = 0; i < 4; i++) await next(page);

  // Both agreements are shown but inactive until the documents exist, and neither has to be accepted.
  for (const name of ["Terms & Conditions", "Partner Agreement"]) {
    const agreement = review.getByRole("link", { name });
    await expect(agreement).toHaveAttribute("aria-disabled", "true");
    expect(await agreement.getAttribute("href")).toBeNull();
  }
  await expect(review).toContainText("will be available soon.");
  await expect(review.getByRole("checkbox")).toHaveAccessibleName("I confirm that the information provided is accurate.");
  await expect(review.getByRole("button", { name: "Finish Application" })).toBeVisible();

  await next(page);
  await expect(review.getByText("Confirm that the information is accurate.")).toBeVisible();
  await review.getByText("I confirm that the information provided is accurate.").click();
  await next(page);
  const ready = page.locator("[data-list-car-ready]");
  await expect(ready.getByRole("heading", { name: "Your application is ready to send" })).toBeVisible();
  await expect(ready).toContainText("It hasn't been sent yet.");
  await expect(ready).not.toContainText(/application submitted|has been received|under review by/i);
  // Only the two ways on: no copy or WhatsApp buttons, and no small links under them.
  await expect(ready.getByRole("link")).toHaveCount(1);
  await expect(ready.getByRole("button")).toHaveCount(1);
  await expect(ready).not.toContainText(/copy summary|whatsapp/i);
  const home = ready.getByRole("link", { name: "Back to Home" });
  const another = ready.getByRole("button", { name: "List Another Vehicle" });
  await expect(home).toHaveAttribute("href", "/");
  const [a, b] = [await home.boundingBox(), await another.boundingBox()];
  expect(Math.abs((a?.width ?? 0) - (b?.width ?? 1e3))).toBeLessThanOrEqual(1);
  expect(Math.abs((a?.height ?? 0) - (b?.height ?? 1e3))).toBeLessThanOrEqual(1);
  // The success screen needs a server confirmation, so it can't appear yet.
  await expect(page.locator("[data-list-car-submitted]")).toHaveCount(0);
  // Nothing was uploaded, submitted or kept in the browser.
  expect(writes).toEqual([]);
  const stored = await page.evaluate(() => JSON.stringify([{ ...localStorage }, { ...sessionStorage }]));
  expect(stored).not.toMatch(/ahmed@example\.com|A1234567|EGY 4829|licence-front/i);
  await another.click();
  // A fresh application: step one, with nothing carried over, including later steps.
  await expect(page.locator("[data-list-car-step]")).toHaveAttribute("data-list-car-step", "1");
  for (const field of ["#car-name", "#car-email", "#car-phone"]) await expect(page.locator(field)).toHaveValue("");
  await fillPersonal(page);
  await next(page);
  for (const field of ["#car-brand", "#car-model", "#car-plate"]) await expect(page.locator(field)).toHaveValue("");
});

for (const [name, size] of [["phone", { width: 360, height: 780 }], ["tablet", { width: 820, height: 1180 }]] as const) {
  test(`Arabic, RTL on ${name}: steps fit without horizontal overflow`, async ({ page }) => {
    await page.setViewportSize(size);
    await page.addInitScript(() => localStorage.setItem("royal-vacation.locale", "ar"));
    await visit(page, "/transportation/list-your-car");
    await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("أضف سيارتك");
    expect(await overflow(page)).toBeLessThanOrEqual(0);
    await fillPersonal(page);
    await next(page);
    await expect(step(page, 2).getByRole("heading", { name: "بيانات السيارة" })).toBeVisible();
    await next(page);
    await expect(step(page, 2).getByRole("alert").first()).toBeVisible();
    expect(await overflow(page)).toBeLessThanOrEqual(0);
    const button = await step(page, 2).locator("button[type=submit]").boundingBox();
    expect(button?.height ?? 0).toBeGreaterThanOrEqual(44);
  });
}
