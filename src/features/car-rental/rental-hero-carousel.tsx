import { useRef } from "react";
import { useHeroRotation } from "@/components/motion/use-hero-rotation";
import { Icon, type IconName } from "@/components/ui/icon";
import { ResponsiveImage } from "@/components/ui/responsive-image";
import { useLocale } from "@/features/localization/locale-provider";

const INTERVAL_MS = 4000;
const slides = [
  { src: "/images/rental/luxury-arrival.webp", width: 1536, height: 1024, position: "center 57%" },
  { src: "/images/rental/hero-open-road.jpg", width: 2200, height: 1467, position: "center 55%" },
  { src: "/images/rental/hero-city-dusk.jpg", width: 2200, height: 1468, position: "center 50%" },
  { src: "/images/rental/hero-sedan-motion.jpg", width: 2200, height: 1467, position: "center 60%" },
] as const;

/**
 * Transportation hero with a decorative background that crossfades every few seconds and holds still on
 * hover or focus. Timing and image loading live in useHeroRotation.
 */
export interface HeroBadge { icon: IconName; en: string; ar: string }
function useSlides({ fullFrame, sizes }: { fullFrame?: boolean; sizes: string }) {
  const root = useRef<HTMLElement>(null);
  const { index, running, isLoaded } = useHeroRotation(root, { count: slides.length, intervalMs: INTERVAL_MS });
  const layers = slides.map((slide, position) => (
    <div key={slide.src} className="rental-hero__slide" data-slide={position} data-active={position === index} data-motion={running} aria-hidden="true">
      {isLoaded(position) && (
        <ResponsiveImage src={slide.src} alt="" width={slide.width} height={slide.height} sizes={sizes} fullFrame={fullFrame} eager={position === 0} loading="eager" style={{ objectPosition: slide.position }} />
      )}
    </div>
  ));
  return { root, layers };
}

/** The same crossfading photos as a picture frame for the shared Transportation hero, never cropped. */
export function RentalSlideFrame() {
  const { root, layers } = useSlides({ fullFrame: true, sizes: "(max-width: 1099px) 100vw, 720px" });
  return <section ref={root} className="rental-hero--carousel rental-hero__frame" aria-hidden="true">{layers}</section>;
}

export function RentalHeroCarousel({ title, kicker, subtitle, badges }: { title: string; kicker?: string; subtitle?: string; badges?: readonly HeroBadge[] }) {
  const { t } = useLocale();
  const { root, layers } = useSlides({ sizes: "(max-width: 1320px) 100vw, 1280px" });

  return (
    <section ref={root} className="rental-hero rental-hero--carousel" aria-labelledby="rental-hero-title">
      {layers}
      <div className="rental-hero-copy">
        <p className="rental-kicker">{kicker ?? t("ROYAL VACATION · THE ROAD AHEAD", "رويال فاكيشن · رحلتك القادمة")}</p>
        <h1 id="rental-hero-title">{title}</h1>
        <p>{subtitle ?? t("A considered journey, from arrival to departure.", "رحلة مدروسة من الوصول إلى المغادرة.")}</p>
        {badges && <ul className="rental-hero-badges">{badges.map((badge) => <li key={badge.en}><Icon name={badge.icon} aria-hidden="true" />{t(badge.en, badge.ar)}</li>)}</ul>}
      </div>
    </section>
  );
}
