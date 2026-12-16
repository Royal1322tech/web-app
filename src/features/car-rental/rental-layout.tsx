import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { useLocale } from "@/features/localization/locale-provider";
import { Workspace } from "@/features/demo/shared";
import { Icon } from "@/components/ui/icon";
import { ResponsiveImage } from "@/components/ui/responsive-image";
import { carRentalDemoEnabled } from "./with-driver/config";
import { HeroFrame } from "./hero-slides";
import { TransportHero } from "./transport-hero";
import "./rental-flow.css";

/** The frame of the Transportation enquiry pages: hero, progress, local links and the page content. */
export function RentalShell({
  title,
  children,
  customProgress,
  publicHeader = false,
  airport = false,
}: {
  title: string;
  children: ReactNode;
  customProgress?: ReactNode;
  publicHeader?: boolean;
  /** The airport enquiry has its own rotating photographs. */
  airport?: boolean;
}) {
  const { t } = useLocale();
  return (
    <Workspace title={title} hideHeading showPreview={false} publicHeader={publicHeader} accountNavigation={false} hideBreadcrumb bleed>
      <div className="rental-reference-shell rental-reference-shell--page">
        <TransportHero variant="photo" ratio={airport ? 1672 / 941 : 1.5} title={title} current={title}
          trail={[{ to: "/transportation", label: t("Transportation", "خدمات النقل") }, { to: "/transportation/chauffeur", label: t("Chauffeur Services", "خدمات السائق الخاص") }]}
          text={t("A considered journey, from arrival to departure.", "رحلة مدروسة من الوصول إلى المغادرة.")}
          media={airport ? <HeroFrame set="airport" /> : <ResponsiveImage src="/images/rental/luxury-arrival.webp" alt="" width={1536} height={1024} sizes="(max-width: 1099px) 100vw, 720px" eager fullFrame />} />
        <div className="rental-page-body">
          {customProgress}
          <nav className="rental-nav" aria-label={t("Transportation navigation", "التنقل في خدمات النقل")}>
            <Link to="/transportation"><Icon name="car" aria-hidden="true" />{t("Transportation", "خدمات النقل")}</Link>
            {carRentalDemoEnabled && <Link to="/transportation/with-driver/bookings"><Icon name="document" aria-hidden="true" />{t("Driver requests", "طلبات السائق")}</Link>}
          </nav>
          {children}
        </div>
      </div>
    </Workspace>
  );
}

export function NumberedHeading({ number, icon, title, description }: { number: number; icon: "people" | "pin" | "document" | "car" | "shield"; title: string; description?: string }) {
  return <div className="rental-numbered-heading"><span className="rental-section-number">{number}</span><Icon name={icon} /><div><h2>{title}</h2>{description && <p>{description}</p>}</div></div>;
}
