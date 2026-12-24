import { expect, test, type Page } from "@playwright/test";
import { visit } from "./helpers/demo-login";
import { mockTransportation } from "./helpers/transportation-mock";

/* TRANS-UI-04 (port 4179 build): Group Transportation as the third landing card, and the refreshed Car Owner and
   Travel Agency sidebar pictures. Behaviour and API contracts are covered by transportation-integration and partner-flows. */
test.use({ baseURL: process.env.PARTNER_BASE_URL ?? "http://127.0.0.1:4179" });
const overflow = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
const widths = [1920, 1440, 1280, 1024, 768, 430, 390, 375, 320];
const group = { en: { name: "Group Transportation", cta: "Prepare an enquiry" }, ar: { name: "نقل المجموعات", cta: "جهز استفسارًا" } };
const flows = [
  { name: "owner", path: "/transportation/add-your-car/car-owner", widest: "1603w", steps: 5 },
  { name: "agency", path: "/transportation/add-your-car/travel-agency", widest: "1536w", steps: 6 },
] as const;

for (const locale of ["en", "ar"] as const) {
  test.describe(locale === "ar" ? "Arabic, right to left" : "English", () => {
    test.beforeEach(async ({ page }) => {
      await mockTransportation(page);
      await page.addInitScript((value) => localStorage.setItem("royal-vacation.locale", value), locale);
    });

    test(`the landing shows Chauffeur, Add Your Car and Group Transportation in that order, and each opens its page (${locale})`, async ({ page }) => {
      await visit(page, "/transportation");
      const cards = page.locator(".rental-service-card");
      await expect(cards).toHaveCount(3);
      await expect(cards.nth(0)).toHaveAttribute("href", "/transportation/chauffeur");
      await expect(cards.nth(1)).toHaveAttribute("href", "/transportation/add-your-car");
      await expect(cards.nth(2)).toHaveAttribute("href", "/group-quotation");
      await expect(cards.nth(2).locator("strong")).toHaveText(group[locale].name);
      await expect(cards.nth(2).locator(".rental-service-card__action")).toContainText(group[locale].cta);
      await expect(cards.nth(2).locator("img")).toHaveJSProperty("complete", true);
      expect(await cards.nth(2).locator("img").evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(0);
      for (const [index, url] of [[0, /\/transportation\/chauffeur$/], [1, /\/transportation\/add-your-car$/], [2, /\/group-quotation$/]] as const) {
        await visit(page, "/transportation");
        await page.locator(".rental-service-card").nth(index).click();
        await expect(page).toHaveURL(url);
        await expect(page.locator("h1").first()).toBeVisible();
      }
    });

    test(`the Home page keeps its own Group Transportation card, with the same words and link (${locale})`, async ({ page }) => {
      await visit(page, "/");
      const card = page.locator("article", { has: page.getByRole("heading", { level: 3, name: group[locale].name }) });
      await expect(card).toHaveCount(1);
      const link = card.getByRole("link", { name: group[locale].cta });
      await expect(link).toHaveAttribute("href", "/group-quotation");
      await visit(page, "/transportation");
      const landing = page.locator(".rental-service-card").nth(2);
      expect((await landing.locator("small").innerText()).trim()).toBe((await (async () => { await visit(page, "/"); return card.locator("p").innerText(); })()).trim());
    });

    test(`the three cards fit and keep their layout from 320px to 1920px (${locale})`, async ({ page }) => {
      await visit(page, "/transportation");
      await page.locator(".rental-service-card").last().scrollIntoViewIfNeeded();
      await expect(page.getByTestId("service-cards-reveal")).toHaveAttribute("data-tm-reveal", "in");
      await page.waitForTimeout(900);
      for (const width of widths) {
        await page.setViewportSize({ width, height: 900 });
        const boxes = await page.locator(".rental-service-card").evaluateAll((els) => els.map((el) => { const r = el.getBoundingClientRect(); return { x: r.left, y: r.top + scrollY, w: r.width, h: r.height, right: r.right }; }));
        expect(boxes, `${width}px`).toHaveLength(3);
        expect(await overflow(page), `overflow at ${width}px`).toBeLessThanOrEqual(0);
        for (const box of boxes) { expect(box.x).toBeGreaterThanOrEqual(-0.5); expect(box.right).toBeLessThanOrEqual(width + 0.5); }
        if (width >= 1000) {
          for (const box of boxes.slice(1)) { expect(Math.abs(box.y - boxes[0].y)).toBeLessThan(2); expect(Math.abs(box.h - boxes[0].h)).toBeLessThan(2); expect(Math.abs(box.w - boxes[0].w)).toBeLessThan(2); }
        } else if (width > 640) {
          expect(Math.abs(boxes[0].y - boxes[1].y)).toBeLessThan(2);
          expect(boxes[2].y).toBeGreaterThan(boxes[0].y + boxes[0].h - 1);
        } else {
          expect(boxes[1].y).toBeGreaterThan(boxes[0].y + boxes[0].h - 1);
          expect(boxes[2].y).toBeGreaterThan(boxes[1].y + boxes[1].h - 1);
        }
        const button = await page.locator(".rental-service-card__action").nth(2).boundingBox();
        expect(button!.height, `${width}px touch target`).toBeGreaterThanOrEqual(44);
      }
    });

    test(`the Group card is keyboard reachable with a visible focus ring (${locale})`, async ({ page }) => {
      await visit(page, "/transportation");
      const card = page.locator(".rental-service-card").nth(2);
      await card.focus();
      await expect(card).toBeFocused();
      expect(await card.evaluate((el) => { const s = getComputedStyle(el); return s.outlineStyle !== "none" || s.boxShadow !== "none"; })).toBe(true);
      await page.keyboard.press("Enter");
      await expect(page).toHaveURL(/\/group-quotation$/);
    });

    for (const flow of flows) {
      test(`${flow.name} sidebar picture is the new one, loads, keeps its ratio and the progress list stays complete (${locale})`, async ({ page }) => {
        await visit(page, flow.path);
        await expect(page.locator("html")).toHaveAttribute("dir", locale === "ar" ? "rtl" : "ltr");
        const picture = page.locator("section[class*=introCard] img").first();
        await expect(picture).toBeVisible();
        await expect(picture).toHaveJSProperty("complete", true);
        expect(await picture.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(0);
        // The optimised variants come from the replaced file, whose width is the widest variant offered.
        expect(await picture.evaluate((img: HTMLImageElement) => img.srcset)).toContain(flow.widest);
        expect(await picture.evaluate((img) => getComputedStyle(img).objectFit)).toBe("cover");
        await expect(page.locator("nav ol li")).toHaveCount(flow.steps);
        // The Travel Agency page keeps its Registration Progress card with all six steps.
        if (flow.name === "agency") {
          await expect(page.locator("#ob-progress-title")).toHaveText(locale === "ar" ? "تقدم التسجيل" : "Registration Progress");
          await expect(page.locator("section[aria-labelledby=ob-progress-title] ol li")).toHaveCount(6);
        }
        for (const width of widths) {
          await page.setViewportSize({ width, height: 900 });
          expect(await overflow(page), `overflow at ${width}px`).toBeLessThanOrEqual(0);
        }
      });
    }
  });
}

test("the replacement pictures are the supplied files: WebP, correct size and the original aspect ratio", async ({ request }) => {
  for (const [file, ratio] of [["side-owner", 1603 / 981], ["side-agency", 1536 / 1024]] as const) {
    const response = await request.get(`/images/transportation/registration/${file}.webp`);
    expect(response.ok()).toBe(true);
    expect(response.headers()["content-type"]).toContain("image/webp");
    const body = await response.body();
    expect(body.subarray(0, 4).toString()).toBe("RIFF");
    expect(body.subarray(8, 12).toString()).toBe("WEBP");
    const sharp = (await import("sharp")).default;
    const meta = await sharp(body).metadata();
    expect(meta.width! / meta.height!).toBeCloseTo(ratio, 2);
    expect(body.length).toBeLessThan(250_000);
  }
});
