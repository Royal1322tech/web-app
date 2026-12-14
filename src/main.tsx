import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { RouterProvider } from "react-router-dom";
import { router } from "./app/router";
import { apiAuthEnabled } from "./features/auth/auth-config";
import { b2bSession } from "./features/auth/b2b-session";
import { apiHotelSearchEnabled } from "./features/hotels/hotel-search-config";
import "./app/globals.css";
import "./app/brand.css";
import "./app/fonts.css";

// A restored sign-in is confirmed (GET /b2b/me) while the page's code downloads, not after it.
// The session gate calls the same idempotent start(), so this adds no request.
if (apiAuthEnabled) void b2bSession.start();
// Home's public top-rated list is asked for alongside that check instead of after it, for a stored
// sign-in only. No token is sent; the section picks up the same request.
if (apiHotelSearchEnabled && location.pathname === "/" && b2bSession.getSnapshot().status === "verifying") {
  void import("./features/hotels/lib/top-rated-request").then((requests) => requests.prefetchHomeTopRated()).catch(() => undefined);
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <RouterProvider router={router} />
  </StrictMode>,
);

// English pages don't need the full Arabic font to render. It's fetched when the user reaches for a
// language control (hover, focus or touch), or in the background once the page's main content has
// painted and the browser is idle, so the first switch to Arabic doesn't show a fallback font.
// Arabic pages request it immediately anyway.
let arabicFontRequested = false;
const loadArabicFont = () => {
  if (arabicFontRequested) return;
  arabicFontRequested = true;
  for (const type of ["pointerover", "focusin", "touchstart"]) document.removeEventListener(type, warmArabicFont, true);
  void document.fonts.load('16px "Noto Sans Arabic"', "عربي").catch(() => undefined);
};
const warmArabicFont = (event: Event) => {
  if (event.target instanceof Element && event.target.closest('[lang="ar"], .language-trigger, .welcome-language')) loadArabicFont();
};
for (const type of ["pointerover", "focusin", "touchstart"]) document.addEventListener(type, warmArabicFont, { capture: true, passive: true });
const whenIdle = (task: () => void) => ("requestIdleCallback" in window ? window.requestIdleCallback(task, { timeout: 5000 }) : setTimeout(task, 1000));
if (PerformanceObserver.supportedEntryTypes?.includes("largest-contentful-paint")) {
  const observer = new PerformanceObserver(() => {
    observer.disconnect();
    setTimeout(() => whenIdle(loadArabicFont), 2000);
  });
  observer.observe({ type: "largest-contentful-paint", buffered: true });
} else {
  window.addEventListener("load", () => setTimeout(() => whenIdle(loadArabicFont), 2000), { once: true });
}
