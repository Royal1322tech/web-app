import { expect, test, type Page } from "@playwright/test";
import { visit } from "./helpers/demo-login";

/* Add Your Car registration design (port 4179): hero with its picture, connected stepper, side column, 44 px touch
   targets, direction-aware arrows, the drawer's keyboard behaviour and reduced motion. Behaviour is in partner-flows. */
test.use({ baseURL: process.env.PARTNER_BASE_URL ?? "http://127.0.0.1:4179" });

const flows = [
  { name: "agency", path: "/transportation/add-your-car/travel-agency", steps: 6, next: "Next: Representative Details", nextAr: "التالي: بيانات الممثل" },
  { name: "owner", path: "/transportation/add-your-car/car-owner", steps: 5, next: "Next: Vehicle Details", nextAr: "التالي: بيانات السيارة" },
] as const;
const overflow = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

for (const flow of flows) {
  for (const locale of ["en", "ar"] as const) {
    test(`${flow.name} ${locale}: hero picture, connected stepper, side column and no overflow from 320px to 1920px`, async ({ page }) => {
      await page.addInitScript((value) => localStorage.setItem("royal-vacation.locale", value), locale);
      await visit(page, flow.path);
      await expect(page.locator("html")).toHaveAttribute("dir", locale === "ar" ? "rtl" : "ltr");
      const hero = page.locator("[data-partner-hero]");
      await expect(hero.getByRole("heading", { level: 1 })).toBeVisible();
      await expect(hero.locator("img")).toHaveJSProperty("complete", true);
      await expect(page.locator("nav ol li")).toHaveCount(flow.steps);
      await expect(page.locator("nav ol li[data-state=current]")).toHaveCount(1);
      await expect(page.locator("[data-partner-form]").getByRole("button", { name: locale === "ar" ? flow.nextAr : flow.next })).toBeVisible();
      for (const width of [320, 375, 390, 768, 1024, 1280, 1440, 1920]) {
        await page.setViewportSize({ width, height: 900 });
        expect(await overflow(page), `overflow at ${width}px`).toBeLessThanOrEqual(0);
        const small = await page.locator("[data-partner-form] :is(button, a, input:not([type=file], [type=radio], [type=checkbox]), select, textarea)").evaluateAll((nodes) => nodes.filter((node) => {
          const box = ((node as HTMLElement).closest("[data-adorned]") ?? node).getBoundingClientRect();
          return box.width > 0 && box.height > 0 && box.height < 43.5 && getComputedStyle(node).position !== "absolute";
        }).map((node) => (node as HTMLElement).outerHTML.slice(0, 80)));
        expect(small, `touch targets at ${width}px`).toEqual([]);
      }
    });
  }
}

test("Arabic: numbers and codes stay left to right, arrows follow the writing direction", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("royal-vacation.locale", "ar"));
  await visit(page, flows[0].path);
  await expect(page.locator("#pf-businessPhone")).toHaveAttribute("dir", "ltr");
  await expect(page.locator("[data-field=businessPhone] [data-dial]")).toHaveAttribute("dir", "ltr");
  await expect(page.locator("#pf-iban, #pf-commercialNumber").first()).toHaveAttribute("dir", "ltr");
  await expect(page.locator("[data-partner-form] [data-next] svg")).toHaveCSS("transform", "matrix(-1, 0, 0, 1, 0, 0)");
});

test("reduced motion: nothing animates on the form, the stepper or the hero", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await visit(page, flows[1].path);
  const durations = await page.evaluate(() => ["[data-partner-form]", "[data-partner-hero] h1", "nav ol li button span"].map((selector) => {
    const style = getComputedStyle(document.querySelector(selector)!);
    return [style.animationDuration, style.transitionDuration];
  }));
  for (const [animation, transition] of durations) { expect(["0s", "1e-05s"]).toContain(animation); expect(["0s", "1e-05s"]).toContain(transition); }
});

test("the registration pages render without errors in the console", async ({ page }) => {
  const errors: string[] = [];
  page.on("console", (message) => { if (message.type() === "error") errors.push(message.text()); });
  page.on("pageerror", (error) => errors.push(error.message));
  for (const flow of flows) await visit(page, flow.path);
  await visit(page, "/transportation/applications");
  expect(errors.filter((text) => !/tile\.openstreetmap|Failed to load resource/.test(text))).toEqual([]);
});

const heroCopy = {
  owner: { path: "/transportation/add-your-car/car-owner", image: "hero-car-owner", en: ["Become a Car Owner Partner", "List your vehicle with Royal Vacation, manage your availability, and receive transportation booking requests."], ar: ["انضم إلينا كمالك سيارة", "أضف سيارتك إلى رويال فاكيشن، وتحكم في مواعيد إتاحتها واستقبل طلبات حجز خدمات النقل."] },
  agency: { path: "/transportation/add-your-car/travel-agency", image: "hero-agency-partner", en: ["Become an Agency Partner", "Register your company, manage your fleet and drivers, and grow your transportation business with Royal Vacation."], ar: ["انضم إلينا كشريك نقل", "سجّل شركتك، وأدر أسطول سياراتك وسائقيك، ووسّع نطاق أعمالك في خدمات النقل مع رويال فاكيشن."] },
} as const;
for (const [name, hero] of Object.entries(heroCopy)) {
  for (const locale of ["en", "ar"] as const) {
    test(`${name} ${locale}: hero uses the supplied original picture with its text as HTML`, async ({ page }) => {
      await page.addInitScript((value) => localStorage.setItem("royal-vacation.locale", value), locale);
      await visit(page, hero.path);
      const banner = page.locator("[data-partner-hero]");
      await expect(banner.getByRole("heading", { level: 1 })).toHaveText(hero[locale][0]);
      await expect(banner).toContainText(hero[locale][1]);
      await expect(banner.locator("p").first()).toHaveText(locale === "ar" ? "شريك النقل" : "Transportation Partner");
      const image = banner.locator("img");
      await expect(image).toHaveAttribute("src", new RegExp(`${hero.image}\\.webp$`));
      await expect(image).toHaveJSProperty("complete", true);
      // The original is 2172 x 724 and keeps its width/height attributes, so the page doesn't shift as it loads.
      await expect(image).toHaveAttribute("width", "2172");
      await expect(image).toHaveAttribute("height", "724");
      expect(await image.evaluate((node: HTMLImageElement) => node.naturalWidth)).toBeGreaterThanOrEqual(1024);
      for (const width of [1920, 1440, 1280, 1024, 768, 390, 375, 320]) {
        await page.setViewportSize({ width, height: 900 });
        expect(await overflow(page), `overflow at ${width}px`).toBeLessThanOrEqual(0);
        const available = await page.evaluate(() => document.documentElement.clientWidth);
        await expect.poll(async () => (await image.boundingBox())?.width ?? 0, { message: `picture spans the banner at ${width}px` }).toBeGreaterThanOrEqual(available - 1);
      }
    });
  }
}
