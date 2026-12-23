import { expect, test, type Page } from "@playwright/test";
import { visit } from "./helpers/demo-login";

/* Transportation motion (port 4179, the build with the car-with-driver demo). Motion is decoration:
   these check that nothing shifts, nothing stays hidden, reduced motion switches it off, and the
   existing controls still work. */
test.use({ baseURL: "http://127.0.0.1:4179" });
test.beforeEach(async ({ page }) => {
  await page.route("https://tile.openstreetmap.org/**", (route) => route.fulfill({ status: 204 }));
  await page.addInitScript(() => { (window as { __carDemoDelayMs?: number }).__carDemoDelayMs = 0; });
});

const overflow = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
const box = async (page: Page, selector: string) => (await page.locator(selector).first().boundingBox())!;

test("landing: hero words and service cards end fully visible, with no console errors", async ({ page }) => {
  const errors: string[] = [];
  page.on("console", (message) => { if (message.type() === "error") errors.push(message.text()); });
  page.on("pageerror", (error) => errors.push(error.message));
  await visit(page, "/transportation");
  const cards = page.locator(".rental-service-card");
  await expect(cards).toHaveCount(2);
  await page.waitForTimeout(900); // longest entrance: 56 ms stagger + 320 ms
  for (const locator of [page.getByRole("heading", { level: 1 }), cards.nth(0), cards.nth(1), page.locator(".transport-landing-hero__text")]) {
    expect(await locator.evaluate((node) => getComputedStyle(node).opacity)).toBe("1");
  }
  await expect(page.getByTestId("service-cards-reveal")).toHaveAttribute("data-tm-reveal", "in");
  expect(errors.filter((text) => !/tile\.openstreetmap|Failed to load resource/.test(text))).toEqual([]);
});

test("a hovered or pressed card keeps its size, and navigation still works", async ({ page }) => {
  await visit(page, "/transportation");
  await page.waitForTimeout(900);
  const card = page.locator(".rental-service-card").first();
  const before = await card.boundingBox();
  await card.hover();
  await page.waitForTimeout(500);
  const hovered = await card.boundingBox();
  expect(hovered!.width).toBeCloseTo(before!.width, 0);
  expect(hovered!.height).toBeCloseTo(before!.height, 0);
  // The picture zooms inside its clipped frame; the card itself does not grow.
  expect(await card.evaluate((node) => getComputedStyle(node).overflow)).toBe("hidden");
  await card.click();
  await expect(page).toHaveURL(/\/transportation\/chauffeur$/);
});

test("a card below the fold enters once when scrolled to, and stays visible", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 600 });
  await visit(page, "/transportation");
  const wrapper = page.getByTestId("service-cards-reveal");
  await expect(wrapper).toHaveAttribute("data-tm-reveal", /armed|in/);
  await page.locator(".rental-service-card").last().scrollIntoViewIfNeeded();
  await expect(wrapper).toHaveAttribute("data-tm-reveal", "in");
  await page.waitForTimeout(700);
  expect(await page.locator(".rental-service-card").last().evaluate((node) => getComputedStyle(node).opacity)).toBe("1");
});

test("the Why Choose, How It Works and banner sections enter when scrolled to, then stay visible", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 600 });
  await visit(page, "/transportation");
  for (const [id, item] of [["landing-why-reveal", ".rental-why li"], ["landing-how-reveal", ".rental-steps li"], ["landing-banner-reveal", ".rental-banner"]] as const) {
    const wrapper = page.getByTestId(id);
    await expect(wrapper).toHaveAttribute("data-tm-reveal", /armed|in/);
    await wrapper.scrollIntoViewIfNeeded();
    await wrapper.locator(item).last().scrollIntoViewIfNeeded();
    await expect(wrapper).toHaveAttribute("data-tm-reveal", "in");
    await page.waitForTimeout(700); // 56 ms stagger (capped) + 320 ms
    for (const node of await wrapper.locator(item).all()) expect(await node.evaluate((element) => getComputedStyle(element).opacity), id).toBe("1");
  }
  // Scrolling away and back does not hide them again.
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.getByTestId("landing-banner-reveal").scrollIntoViewIfNeeded();
  await expect(page.getByTestId("landing-banner-reveal")).toHaveAttribute("data-tm-reveal", "in");
  expect(await page.locator(".rental-banner").evaluate((node) => getComputedStyle(node).opacity)).toBe("1");
});

test("reduced motion: the landing sections are never held back", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.setViewportSize({ width: 390, height: 600 });
  await visit(page, "/transportation");
  for (const id of ["service-cards-reveal", "landing-why-reveal", "landing-how-reveal", "landing-banner-reveal"]) {
    await expect(page.getByTestId(id)).not.toHaveAttribute("data-tm-reveal", /.+/);
  }
  for (const selector of [".rental-why li", ".rental-steps li", ".rental-banner"]) {
    expect(await page.locator(selector).first().evaluate((node) => getComputedStyle(node).opacity), selector).toBe("1");
  }
});

for (const colorScheme of ["light"] as const) {
  test(`reduced motion (${colorScheme}): no entrance, hover or slide animation runs`, async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce", colorScheme });
    await visit(page, "/transportation");
    const names = await page.evaluate(() => [".transport-landing-hero__copy > *", ".transport-landing-hero__copy > *", ".rental-service-card"].map((selector) => getComputedStyle(document.querySelector(selector)!).animationName));
    expect(names).toEqual(["none", "none", "none"]);
    await expect(page.locator("[data-tm-reveal]")).toHaveCount(0); // never armed, so nothing is held back
    await visit(page, "/transportation/chauffeur");
    expect(await page.locator(".rental-hero__slide img").first().evaluate((node) => getComputedStyle(node).transform)).toBe("none");
    await expect(page.locator("[data-hero-toggle]")).toHaveCount(0); // nothing rotates, so nothing to pause
  });
}

test("the chauffeur hero keeps rotating and its pause control works", async ({ page }) => {
  await visit(page, "/transportation/chauffeur");
  const toggle = page.locator("[data-hero-toggle]");
  await expect(toggle).toBeVisible();
  const slides = page.locator(".rental-hero__slide");
  await expect(slides.first()).toHaveAttribute("data-active", "true");
  expect(await slides.first().locator("img").evaluate((node) => getComputedStyle(node).transform)).not.toBe("none"); // settling, or settled at scale 1
  await toggle.click();
  await expect(toggle).toHaveAttribute("aria-label", /Play image rotation/);
  await toggle.click();
  await expect(toggle).toHaveAttribute("aria-label", /Pause image rotation/);
  await expect(page.locator("main h1, h1").first()).toBeVisible();
});

for (const locale of ["en", "ar"] as const) {
  for (const width of [320, 375, 390, 768, 1024, 1280, 1440]) {
    test(`${locale} ${width}px: landing and chauffeur fit, without shifting after the entrance`, async ({ page }) => {
      await page.addInitScript((value) => localStorage.setItem("royal-vacation.locale", value), locale);
      await page.setViewportSize({ width, height: 900 });
      await visit(page, "/transportation");
      await expect(page.locator("html")).toHaveAttribute("dir", locale === "ar" ? "rtl" : "ltr");
      const early = await box(page, ".rental-service-card");
      await page.waitForTimeout(900);
      const late = await box(page, ".rental-service-card");
      expect(Math.abs(late.x - early.x)).toBeLessThanOrEqual(1); // x and size never move; only opacity and a short rise
      expect(Math.abs(late.width - early.width)).toBeLessThanOrEqual(1);
      expect(await overflow(page)).toBeLessThanOrEqual(0);
      await visit(page, "/transportation/chauffeur");
      await page.waitForTimeout(900);
      expect(await overflow(page)).toBeLessThanOrEqual(0);
    });
  }
}

test("results: cards enter, a hover keeps their size, skeletons show only while loading", async ({ page }) => {
  await page.addInitScript(() => { (window as { __carDemoDelayMs?: number }).__carDemoDelayMs = 300; });
  await visit(page, "/transportation/with-driver");
  const form = page.locator("[data-car-search]");
  await form.getByRole("radio", { name: /Hourly/ }).click();
  await form.getByLabel(/Pick-up location|Hotel or address/).fill("Nile Ritz-Carlton");
  await form.getByLabel("Date").fill("2030-06-15");
  await form.getByLabel("Time").fill("10:00");
  await form.getByRole("button", { name: "Search Cars" }).click();
  await expect(page.locator("[data-state=loading]")).toBeVisible();
  const cards = page.locator("[data-vehicle-card]");
  await expect(cards.first()).toBeVisible();
  await expect(page.locator("[data-state=loading]")).toHaveCount(0);
  await page.waitForTimeout(900);
  for (const card of await cards.all()) expect(await card.evaluate((node) => getComputedStyle(node).opacity)).toBe("1");
  const before = await cards.first().boundingBox();
  await cards.first().hover();
  await page.waitForTimeout(400);
  const after = await cards.first().boundingBox();
  expect(after!.width).toBeCloseTo(before!.width, 0);
  expect(after!.height).toBeCloseTo(before!.height, 0);
  expect(await overflow(page)).toBeLessThanOrEqual(0);
});

test("search fields keep focus styles and show validation feedback without moving the layout", async ({ page }) => {
  await visit(page, "/transportation/with-driver");
  const form = page.locator("[data-car-search]");
  const input = form.getByLabel(/Pick-up location|Hotel or address/).first();
  await input.focus();
  await expect(input).toBeFocused();
  expect(await input.evaluate((node) => getComputedStyle(node).boxShadow)).not.toBe("none");
  await form.getByRole("button", { name: "Search Cars" }).click();
  await expect(form.getByRole("alert").first()).toBeVisible();
  expect(await overflow(page)).toBeLessThanOrEqual(0);
});

// Visual review only: runs when SHOTS_DIR is set. Writes screenshots, an entrance filmstrip and a short recording.
test("screenshots and recording of the Transportation motion", async ({ browser }) => {
  test.skip(!process.env.SHOTS_DIR, "set SHOTS_DIR to capture");
  test.setTimeout(240_000);
  const dir = process.env.SHOTS_DIR!;
  for (const [name, viewport, locale, reduced] of [["desktop-en", { width: 1440, height: 900 }, "en", false], ["mobile-en", { width: 390, height: 844 }, "en", false], ["mobile-ar", { width: 390, height: 844 }, "ar", false], ["desktop-reduced", { width: 1440, height: 900 }, "en", true]] as const) {
    const context = await browser.newContext({ baseURL: "http://127.0.0.1:4179", viewport, reducedMotion: reduced ? "reduce" : "no-preference", recordVideo: name === "desktop-en" ? { dir, size: { width: 1280, height: 640 } } : undefined });
    const page = await context.newPage();
    await page.route("https://tile.openstreetmap.org/**", (route) => route.fulfill({ status: 204 }));
    await page.addInitScript((value) => localStorage.setItem("royal-vacation.locale", value), locale);
    await visit(page, "/transportation");
    await page.screenshot({ path: `${dir}/landing-${name}-entering.png` });
    await page.waitForTimeout(1000);
    await page.screenshot({ path: `${dir}/landing-${name}.png`, fullPage: true });
    if (name === "desktop-en") {
      await page.locator(".rental-service-card").first().hover();
      await page.waitForTimeout(600);
      await page.screenshot({ path: `${dir}/landing-card-hover.png` });
      await visit(page, "/transportation/chauffeur");
      await page.waitForTimeout(1500);
      await page.screenshot({ path: `${dir}/chauffeur-hero.png` });
      await page.waitForTimeout(5500);
      await page.screenshot({ path: `${dir}/chauffeur-hero-next.png` });
      await visit(page, "/transportation/with-driver");
      await page.waitForTimeout(800);
      await page.locator("[data-car-search]").getByRole("button", { name: "Search Cars" }).click();
      await page.waitForTimeout(500);
      await page.screenshot({ path: `${dir}/search-validation.png` });
    }
    await context.close();
  }
});
