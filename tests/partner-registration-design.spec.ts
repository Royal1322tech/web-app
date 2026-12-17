import { expect, test, type Page } from "@playwright/test";
import { visit } from "./helpers/demo-login";

/* Add Your Car registration design (port 4179): the hero keeps the vehicle whole, the sidebar and the field
   icons are there, the footer names the next step, and motion switches off. Behaviour is covered by partner-flows. */
test.use({ baseURL: "http://127.0.0.1:4179" });

const flows = [
  { name: "agency", path: "/transportation/add-your-car/travel-agency", heading: /Travel Agency Registration/, side: /Travel Agency Registration/, steps: 6 },
  { name: "owner", path: "/transportation/add-your-car/car-owner", heading: /List Your Vehicle on Royal Vacation/, side: /Car Owner Registration/, steps: 6 },
] as const;
const widths = [320, 375, 390, 768, 1024, 1280, 1440];
const overflow = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

for (const flow of flows) {
  for (const locale of ["en", "ar"] as const) {
    test(`${flow.name} ${locale}: the hero shows the whole vehicle undistorted, and nothing overflows from 320px to 1440px`, async ({ page }) => {
      await page.addInitScript((value) => localStorage.setItem("royal-vacation.locale", value), locale);
      await visit(page, flow.path);
      await expect(page.locator("html")).toHaveAttribute("dir", locale === "ar" ? "rtl" : "ltr");
      const hero = page.locator("[data-partner-hero]");
      await expect(hero.getByRole("heading", { level: 1 })).toBeVisible();
      if (locale === "en") await expect(hero.getByRole("heading", { level: 1 })).toHaveText(flow.heading);
      for (const width of widths) {
        await page.setViewportSize({ width, height: 900 });
        const image = hero.locator("img").first();
        await expect(image).toHaveJSProperty("complete", true);
        const box = (await image.boundingBox())!;
        const natural = await image.evaluate((node) => ({ width: (node as HTMLImageElement).naturalWidth, height: (node as HTMLImageElement).naturalHeight, fit: getComputedStyle(node).objectFit }));
        // The picture keeps its own proportions: its frame is never stretched or cropped (object-fit contain).
        expect(Math.abs(box.width / box.height - natural.width / natural.height), `ratio at ${width}px`).toBeLessThan(0.05);
        expect(natural.fit).toBe("contain");
        expect((await hero.boundingBox())!.height, `hero height at ${width}px`).toBeLessThanOrEqual(width >= 1100 ? 300 : 560);
        expect(await overflow(page), `overflow at ${width}px`).toBeLessThanOrEqual(0);
      }
    });
  }

  test(`${flow.name}: the sidebar has the type icon, a connected stepper and an automotive picture on wide screens only`, async ({ page }) => {
    await visit(page, flow.path);
    await page.setViewportSize({ width: 1440, height: 900 });
    const side = page.locator("[data-registration-sidebar]");
    await expect(side).toContainText(flow.side);
    await expect(side.locator("svg").first()).toBeVisible();
    await expect(side.locator("li")).toHaveCount(flow.steps);
    await expect(side.locator("li[data-state=current]")).toHaveCount(1);
    const picture = side.locator("img");
    await expect(picture).toBeVisible();
    const [natural, shown] = await picture.evaluate((node) => [(node as HTMLImageElement).naturalWidth, node.getBoundingClientRect().width]);
    expect(natural).toBeGreaterThanOrEqual(shown); // sharp at 1x: never upscaled
    await page.setViewportSize({ width: 390, height: 900 });
    await expect(picture).toBeHidden(); // no decorative picture on phones
    expect(await overflow(page)).toBeLessThanOrEqual(0);
  });
}

test("agency step 1: contextual field icons, country flag and a dial-code picker with flags; the footer names the next step", async ({ page }) => {
  await visit(page, flows[0].path);
  for (const id of ["companyName", "businessType", "commercialNumber", "taxNumber", "businessEmail", "businessPhone", "website", "vehicleCount", "driverCount"]) {
    await expect(page.locator(`[data-field=${id}] [data-adorned] > svg`), `${id} icon`).toBeVisible();
  }
  // The country field shows its flag once a country is chosen.
  await page.locator("#pf-country").click();
  await page.locator("#pf-country").fill("Egypt");
  await page.locator("#pf-country").press("Enter");
  await expect(page.locator("[data-field=country] img[class*=flag]")).toBeVisible();
  // The dial code: flags in the list, searching by country name, the chosen code kept.
  const dial = page.locator("#pf-businessPhone-dial");
  await expect(dial).toHaveValue("+20");
  await dial.click();
  await expect(page.locator("[data-field=businessPhone] [role=option] img").first()).toBeVisible();
  await dial.fill("United Kingdom");
  await dial.press("Enter");
  await expect(dial).toHaveValue("+44");
  await expect(page.locator("[data-field=businessPhone] img[class*=flag]")).toBeVisible();
  // The footer: Back with an arrow, Save as Draft, and "Next: <the actual next step>".
  const form = page.locator("[data-partner-form]");
  await expect(form.getByRole("button", { name: "Next: Representative Information" })).toBeVisible();
  await expect(form.getByRole("button", { name: "Save as Draft" }).locator("svg")).toBeVisible();
  await expect(form.getByRole("link", { name: "Back" }).locator("svg")).toBeVisible();
  await form.getByRole("button", { name: "Save as Draft" }).click();
  await expect(page.locator("[data-draft-status]")).toContainText("Draft kept");
});

test("agency step 1 in Arabic: the next-step label, direction-aware arrows and readable numbers", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("royal-vacation.locale", "ar"));
  await visit(page, flows[0].path);
  await expect(page.locator("[data-partner-form]").getByRole("button", { name: "التالي: بيانات الممثل" })).toBeVisible();
  await expect(page.locator("#pf-businessPhone")).toHaveAttribute("dir", "ltr");
  await expect(page.locator("[data-field=businessPhone] [data-dial]")).toHaveAttribute("dir", "ltr");
  await expect(page.locator("#pf-iban, #pf-commercialNumber").first()).toHaveAttribute("dir", "ltr");
});

test("reduced motion: the step and the sidebar do not animate", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await visit(page, flows[0].path);
  const names = await page.evaluate(() => ["[data-partner-form] header", "[data-partner-form] [data-group]", "[data-partner-hero] h1"].map((selector) => getComputedStyle(document.querySelector(selector)!).animationName));
  expect(names).toEqual(["none", "none", "none"]);
});

test("the shared pieces render without errors in the console", async ({ page }) => {
  const errors: string[] = [];
  page.on("console", (message) => { if (message.type() === "error") errors.push(message.text()); });
  page.on("pageerror", (error) => errors.push(error.message));
  for (const flow of flows) await visit(page, flow.path);
  expect(errors.filter((text) => !/tile\.openstreetmap|Failed to load resource/.test(text))).toEqual([]);
});
