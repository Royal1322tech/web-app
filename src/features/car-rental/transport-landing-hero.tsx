import { Breadcrumb } from "@/components/ui/breadcrumb";
import { Icon, type IconName } from "@/components/ui/icon";
import { ResponsiveImage } from "@/components/ui/responsive-image";
import { useLocale } from "@/features/localization/locale-provider";
import "./transport-motion.css";

export interface HeroBadge { icon: IconName; en: string; ar: string }

/**
 * The Transportation landing hero: one photograph, edge to edge, dark on the side the English words
 * sit on. It is never mirrored: in Arabic it moves to the left and fades into the navy behind the words.
 */
export function TransportLandingHero({ title, kicker, subtitle, badges }: { title: string; kicker: string; subtitle: string; badges?: readonly HeroBadge[] }) {
  const { t } = useLocale();
  return (
    <section className="transport-landing-hero" aria-labelledby="rental-hero-title">
      <div className="transport-landing-hero__media">
        <ResponsiveImage src="/images/transportation/landing-hero.webp" alt="" width={2172} height={724} sizes="100vw" eager fullFrame />
      </div>
      <div className="transport-landing-hero__copy">
        <Breadcrumb label={t("Breadcrumb", "مسار التنقل")} homeLabel={t("Home", "الرئيسية")} items={[]} current={t("Transportation", "خدمات النقل")} />
        <p className="transport-landing-hero__kicker">{kicker}</p>
        <h1 id="rental-hero-title">{title}</h1>
        <p className="transport-landing-hero__text">{subtitle}</p>
        {badges && <ul className="rental-hero-badges">{badges.map((badge) => <li key={badge.en}><Icon name={badge.icon} aria-hidden="true" />{t(badge.en, badge.ar)}</li>)}</ul>}
      </div>
    </section>
  );
}
