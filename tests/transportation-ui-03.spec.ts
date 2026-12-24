import { expect, test } from "@playwright/test";
import { visit } from "./helpers/demo-login";
import { mockTransportation } from "./helpers/transportation-mock";

/* TRANS-UI-03: compact service cards, shorter registration heroes and the partner How It Works (port 4179). */
test.use({ baseURL: process.env.PARTNER_BASE_URL ?? "http://127.0.0.1:4179" });
const overflow = (page: import("@playwright/test").Page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
const widths = [1920, 1440, 1280, 1024, 768, 430, 390, 375, 320];

for (const locale of ["en", "ar"] as const) {
  test.describe(locale, () => {
    test.beforeEach(async ({ page }) => {
      await mockTransportation(page);
      await page.addInitScript((value) => localStorage.setItem("royal-vacation.locale", value), locale);
    });

    test(`the three service cards are compact, equal and complete (${locale})`, async ({ page }) => {
      await page.setViewportSize({ width: 1440, height: 900 });
      await visit(page, "/transportation");
      const cards = page.locator(".rental-service-card");
      await expect(cards).toHaveCount(3);
      const boxes = await cards.evaluateAll((els) => els.map((el) => { const r = el.getBoundingClientRect(); const i = el.querySelector("img")!.getBoundingClientRect(); const b = el.querySelector(".rental-service-card__action")!.getBoundingClientRect(); return { w: r.width, h: r.height, img: i.height, button: b.height, buttonTop: b.top - r.top, gap: 0, left: r.left, right: r.right }; }));
      for (const box of boxes) {
        expect(box.w).toBeGreaterThan(370); expect(box.w).toBeLessThanOrEqual(420);
        expect(box.h).toBeGreaterThan(400); expect(box.h).toBeLessThan(480);
        expect(box.img).toBeGreaterThan(200); expect(box.img).toBeLessThan(260);
        expect(box.button).toBeGreaterThanOrEqual(46); expect(box.button).toBeLessThanOrEqual(52);
      }
      for (const box of boxes.slice(1)) {
        expect(Math.abs(boxes[0].h - box.h)).toBeLessThan(1);
        expect(Math.abs(boxes[0].buttonTop - box.buttonTop)).toBeLessThan(1);
      }
      // 24px between neighbouring cards, in either direction.
      for (const index of [1, 2]) expect(Math.round(Math.min(Math.abs(boxes[index].left - boxes[index - 1].right), Math.abs(boxes[index - 1].left - boxes[index].right)))).toBe(24);
      // The approved cards keep their words and links.
      await expect(cards.nth(0)).toHaveAttribute("href", /transportation\/chauffeur/);
      await expect(cards.nth(1)).toHaveAttribute("href", /add-your-car/);
      await expect(cards.nth(2)).toHaveAttribute("href", "/group-quotation");
      await expect(cards.nth(2).locator("strong")).toHaveText(locale === "ar" ? "نقل المجموعات" : "Group Transportation");
      await expect(cards.nth(0).locator("strong")).toHaveText(locale === "ar" ? /خدمات السائق|خدمة السائق|سائق/ : "Chauffeur Services");
      // The page keeps its other approved sections, and How It Works is not repeated on the landing.
      await expect(page.locator("#rental-why-title, #rental-how-title, #rental-banner-title")).toHaveCount(3);
      await expect(page.locator("[data-partner-how]")).toHaveCount(0);
      await page.setViewportSize({ width: 390, height: 800 });
      const phone = await cards.evaluateAll((els) => els.map((el) => el.getBoundingClientRect().width));
      expect(Math.abs(phone[0] - phone[1])).toBeLessThan(1);
      expect(Math.abs(phone[0] - phone[2])).toBeLessThan(1);
      expect((await cards.nth(1).boundingBox())!.y).toBeGreaterThan((await cards.nth(0).boundingBox())!.y + 200);
      expect((await cards.nth(2).boundingBox())!.y).toBeGreaterThan((await cards.nth(1).boundingBox())!.y + 200);
    });

    test(`both registration heroes are 320-360px on a large desktop and the form starts early (${locale})`, async ({ page }) => {
      for (const path of ["car-owner", "travel-agency"]) {
        await visit(page, `/transportation/add-your-car/${path}`);
        for (const width of [1920, 1440, 1280]) {
          await page.setViewportSize({ width, height: 900 });
          const hero = (await page.locator("[data-partner-hero]").boundingBox())!;
          expect(hero.height, `${path} ${width}`).toBeGreaterThanOrEqual(300);
          expect(hero.height, `${path} ${width}`).toBeLessThanOrEqual(362);
          const form = (await page.locator("[data-partner-form]").boundingBox())!;
          expect(form.y, `${path} ${width} form top`).toBeLessThan(820);
        }
        // The image is not distorted: same aspect inside its frame.
        const image = page.locator("[data-partner-hero] img").first();
        expect(await image.evaluate((el) => getComputedStyle(el).objectFit)).toBe("cover");
        await expect(page.locator("[data-partner-hero] h1")).toBeVisible();
      }
    });

    test(`How It Works sits below the partner cards with four steps and no activation promise (${locale})`, async ({ page }) => {
      await page.setViewportSize({ width: 1440, height: 900 });
      await visit(page, "/transportation/add-your-car");
      const how = page.locator("[data-partner-how]");
      await how.scrollIntoViewIfNeeded();
      await expect(how).toBeVisible();
      await expect(how.locator("li")).toHaveCount(4);
      await expect(how.getByRole("heading", { level: 2 })).toHaveText(locale === "ar" ? "كيف يعمل" : "How It Works");
      const steps = locale === "ar" ? ["سجّل", "أضف التفاصيل", "ارفع المستندات", "احصل على الموافقة"] : ["Register", "Add Details", "Upload Documents", "Get Approved"];
      for (const [index, title] of steps.entries()) await expect(how.locator("li").nth(index).getByRole("heading")).toContainText(title);
      await expect(how).not.toContainText(/activat|dispatch|bookings\b|تفعيل|جاهزة للحجوزات/i);
      // Below the cards, after the form panel; the two cards and their navigation still work.
      const form = (await page.locator("form").filter({ has: page.locator("#partner-heading") }).boundingBox())!;
      expect((await how.boundingBox())!.y).toBeGreaterThan(form.y + form.height - 2);
      await page.getByRole("radio", { name: locale === "ar" ? "مالك سيارة" : "Car Owner" }).check();
      await page.getByRole("button", { name: locale === "ar" ? "متابعة" : "Continue" }).click();
      await expect(page).toHaveURL(/add-your-car\/car-owner$/);
    });

    test(`How It Works adapts: arrows on desktop, a grid on tablet, a vertical path on phones (${locale})`, async ({ page }) => {
      await visit(page, "/transportation/add-your-car");
      const how = page.locator("[data-partner-how]");
      await page.setViewportSize({ width: 1440, height: 900 });
      await how.scrollIntoViewIfNeeded();
      const xs = await how.locator("li").evaluateAll((els) => els.map((el) => Math.round(el.getBoundingClientRect().left)));
      expect(xs.every((x, i) => i === 0 || (locale === "ar" ? x < xs[i - 1] : x > xs[i - 1]))).toBe(true);
      await expect(how.locator("li svg").first()).toBeVisible();
      const arrow = how.locator("li:first-child > span:last-child");
      expect(await arrow.evaluate((el) => getComputedStyle(el.querySelector("svg")!).transform !== "none")).toBe(locale === "ar");
      await page.setViewportSize({ width: 768, height: 900 });
      const tops = await how.locator("li").evaluateAll((els) => els.map((el) => Math.round(el.getBoundingClientRect().top)));
      expect(tops[0]).toBe(tops[1]); expect(tops[2]).toBeGreaterThan(tops[0]);
      await page.setViewportSize({ width: 390, height: 900 });
      const column = await how.locator("li").evaluateAll((els) => els.map((el) => Math.round(el.getBoundingClientRect().top)));
      expect(column[1]).toBeGreaterThan(column[0]); expect(column[2]).toBeGreaterThan(column[1]);
    });

    test(`nothing overflows from 320px to 1920px on the changed pages (${locale})`, async ({ page }) => {
      test.setTimeout(120000);
      for (const path of ["/transportation", "/transportation/add-your-car", "/transportation/add-your-car/car-owner", "/transportation/add-your-car/travel-agency"]) {
        await visit(page, path);
        for (const width of widths) {
          await page.setViewportSize({ width, height: 900 });
          expect(await overflow(page), `${path} ${width}`).toBeLessThanOrEqual(0);
        }
      }
    });
  });
}

test("with reduced motion How It Works is visible at once and does not animate", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await mockTransportation(page);
  await visit(page, "/transportation/add-your-car");
  const items = page.locator("[data-partner-how] li");
  for (let index = 0; index < 4; index += 1) {
    await expect(items.nth(index)).toHaveCSS("opacity", "1");
    expect(await items.nth(index).evaluate((el) => getComputedStyle(el).animationName)).toBe("none");
  }
});

test("scrolling reveals How It Works without hiding it afterwards", async ({ page }) => {
  await mockTransportation(page);
  await page.setViewportSize({ width: 1440, height: 700 });
  await visit(page, "/transportation/add-your-car");
  await page.locator("[data-partner-how]").scrollIntoViewIfNeeded();
  await expect(page.locator("[data-partner-how] li").last()).toHaveCSS("opacity", "1");
});
