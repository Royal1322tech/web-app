import { Icon, type IconName } from "@/components/ui/icon";
import { useLocale } from "@/features/localization/locale-provider";
import { useHeroSlides } from "./hero-slides";

export interface HeroBadge { icon: IconName; en: string; ar: string }

/** The Transportation landing hero: full-bleed rotating photographs behind words that stay put. */
export function RentalHeroCarousel({ title, kicker, subtitle, badges }: { title: string; kicker?: string; subtitle?: string; badges?: readonly HeroBadge[] }) {
  const { t } = useLocale();
  const { root, layers } = useHeroSlides<HTMLElement>("landing", { sizes: "(max-width: 1320px) 100vw, 1280px" });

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
