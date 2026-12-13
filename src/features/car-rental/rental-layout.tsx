import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { useLocale } from "@/features/localization/locale-provider";
import { Workspace } from "@/features/demo/shared";
import { Icon } from "@/components/ui/icon";
import { carRentalDemoEnabled } from "./with-driver/config";
import "./rental-flow.css";

/** The frame of the Transportation enquiry pages: hero, local links and the page content. */
export function RentalShell({
  title,
  children,
  customProgress,
  publicHeader = false,
}: {
  title: string;
  children: ReactNode;
  customProgress?: ReactNode;
  publicHeader?: boolean;
}) {
  const { t } = useLocale();
  return (
    <Workspace title={title} hideHeading showPreview={false} publicHeader={publicHeader} accountNavigation={false}>
      <div className="rental-reference-shell">
        <section className="rental-hero rental-hero--compact">
          <img src="/images/rental/luxury-arrival.webp" alt="" width="1536" height="1024" />
          <div className="rental-hero-copy">
            <p className="rental-kicker">{t("ROYAL VACATION · THE ROAD AHEAD", "رويال فاكيشن · رحلتك القادمة")}</p>
            <h1>{title}</h1>
            <p>{t("A considered journey, from arrival to departure.", "رحلة مدروسة من الوصول إلى المغادرة.")}</p>
          </div>
          {customProgress}
        </section>
        <nav className="rental-nav" aria-label={t("Transportation navigation", "التنقل في خدمات النقل")}>
          <Link to="/transportation">{t("Transportation", "خدمات النقل")}</Link>
          {carRentalDemoEnabled && <Link to="/transportation/with-driver/bookings">{t("Driver requests", "طلبات السائق")}</Link>}
        </nav>
        {children}
      </div>
    </Workspace>
  );
}

export function NumberedHeading({ number, icon, title, description }: { number: number; icon: "people" | "pin" | "document" | "car" | "shield"; title: string; description?: string }) {
  return <div className="rental-numbered-heading"><span className="rental-section-number">{number}</span><Icon name={icon} /><div><h2>{title}</h2>{description && <p>{description}</p>}</div></div>;
}
