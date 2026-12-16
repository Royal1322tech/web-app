import { useRef, useState } from "react";
import { useHeroRotation } from "@/components/motion/use-hero-rotation";
import { useMediaEnvironment } from "@/components/motion/use-media-environment";
import { Icon } from "@/components/ui/icon";
import { ResponsiveImage } from "@/components/ui/responsive-image";
import { useLocale } from "@/features/localization/locale-provider";
import { heroSets, type HeroSet, type HeroSlide } from "./hero-sets";
import "./hero-slides.css";

const INTERVAL_MS = 5000;

/**
 * The crossfading photographs shared by the Transportation heroes, with their pause control. Only the
 * pictures change: the hero's words are never part of this. Timing and image loading live in
 * useHeroRotation; with reduced motion the first picture stays and there is nothing to pause.
 */
export function useHeroSlides<T extends HTMLElement>(set: HeroSet, { fullFrame, sizes }: { fullFrame?: boolean; sizes: string }) {
  const { t } = useLocale();
  const slides: readonly HeroSlide[] = heroSets[set];
  const root = useRef<T>(null);
  const [paused, setPaused] = useState(false);
  const { reduced } = useMediaEnvironment(root);
  const { index, isLoaded } = useHeroRotation(root, { count: slides.length, intervalMs: INTERVAL_MS, paused });
  const layers = (
    <>
      {slides.map((slide, position) => (
        <div key={slide.src} className="rental-hero__slide" data-slide={position} data-active={position === index} aria-hidden="true">
          {isLoaded(position) && (
            <ResponsiveImage src={slide.src} alt="" width={slide.width} height={slide.height} sizes={sizes} fullFrame={fullFrame} eager={position === 0} loading="eager" style={{ objectPosition: slide.position }} />
          )}
        </div>
      ))}
      {slides.length > 1 && !reduced && (
        <button type="button" className="hero-slides__toggle" data-hero-toggle aria-label={paused ? t("Play image rotation", "تشغيل تبديل الصور") : t("Pause image rotation", "إيقاف تبديل الصور")} onClick={() => setPaused(!paused)}>
          <Icon name={paused ? "play" : "pause"} aria-hidden="true" />
        </button>
      )}
    </>
  );
  return { root, layers };
}

/** The photographs as the picture of the shared Transportation hero. */
export function HeroFrame({ set, sizes = "(max-width: 1099px) 100vw, 820px" }: { set: HeroSet; sizes?: string }) {
  const { root, layers } = useHeroSlides<HTMLDivElement>(set, { fullFrame: true, sizes });
  return <div ref={root} className="rental-hero__frame">{layers}</div>;
}
