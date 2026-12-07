import { expect, type Page } from "@playwright/test";
/** True on a signed-in phone (<768px): the bottom bar and the Profile hub replace the header menu. */
export async function bottomNavHeader(page: Page) {
  const width = page.viewportSize()?.width ?? 1280;
  if (width >= 768) return false;
  await expect(page.locator("h1").first()).toBeVisible(); // the page (and its shell) has rendered
  return (await page.locator("[data-mobile-bottom-nav]").count()) > 0;
}
/** Opens the header tools where the header has them. Signed-in phones have none (logo-only header). */
export async function openHeaderTools(page: Page) {
  if (await bottomNavHeader(page)) return;
  const language = page.locator('header button[aria-label="Language"], header button[aria-label="اللغة"]');
  await expect(language).toBeAttached();
  if (!(await language.isVisible())) {
    await page
      .locator('header button[aria-controls~="home-navigation"], header button[aria-controls="public-navigation"]')
      .click();
  }
}
export async function closeHeaderMenu(page: Page) {
  const toggle = page.locator(
    'header button[aria-controls~="home-navigation"], header button[aria-controls="public-navigation"]',
  );
  if (
    (await toggle.isVisible()) &&
    (await toggle.getAttribute("aria-expanded")) === "true"
  )
    await toggle.click();
}

export async function selectLanguage(page: Page, locale: string) {
  const languageButton = () => page.getByRole("button", { name: /^(Language|اللغة)$/ });
  if ((await bottomNavHeader(page)) && !(await languageButton().isVisible())) {
    // Signed-in phones change the language in the Profile hub, then return to the same page.
    const back = page.url();
    await page.goto("/profile");
    await choose(page, locale);
    await page.goto(back);
    await expect(page.locator("html")).toHaveAttribute("lang", locale);
    return;
  }
  await openHeaderTools(page);
  await choose(page, locale);
}
async function choose(page: Page, locale: string) {
  await page.getByRole("button", { name: /^(Language|اللغة)$/ }).click();
  await page.getByRole("region", { name: /^(Language|اللغة)$/ }).getByRole("button", { name: locale === "ar" ? "العربية" : "English", exact: true }).click();
  await expect(page.locator("html")).toHaveAttribute("lang", locale);
}

/** Opens the Nationality and currency control: the header on tablets and desktop, the Profile hub on signed-in phones. */
export async function openTravelPreferences(page: Page) {
  if (await bottomNavHeader(page)) {
    await page.goto("/profile");
    await expect(page.locator("[data-profile-preferences]")).toBeVisible();
    return;
  }
  await openHeaderTools(page);
}
