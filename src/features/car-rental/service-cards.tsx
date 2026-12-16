import { Link } from "react-router-dom";
import { Icon, type IconName } from "@/components/ui/icon";
import { ResponsiveImage } from "@/components/ui/responsive-image";
import { useLocale } from "@/features/localization/locale-provider";

export interface ServiceCardData {
  to: string;
  image: string;
  en: string;
  ar: string;
  description: string;
  descriptionAr: string;
  action: string;
  actionAr: string;
  /** A small badge between the picture and the words. */
  icon?: IconName;
}

/** Equal-size image cards: a balanced pair on wide screens, one column on phones. */
export function ServiceCards({ services, fullFrame, sizes = "(max-width: 800px) min(92vw, 520px), 470px" }: { services: readonly ServiceCardData[]; fullFrame?: boolean; sizes?: string }) {
  const { t } = useLocale();
  return (
    <div className={services.length === 1 ? "rental-service-cards rental-service-cards--one" : "rental-service-cards"}>
      {services.map((service) => (
        <Link key={service.to} to={service.to} className="rental-service-card">
          <ResponsiveImage src={service.image} alt="" width={640} height={360} sizes={sizes} fullFrame={fullFrame} />
          <span className="rental-service-card__body">
            {service.icon && <span className="rental-service-card__icon" aria-hidden="true"><Icon name={service.icon} /></span>}
            <strong>{t(service.en, service.ar)}</strong>
            <small>{t(service.description, service.descriptionAr)}</small>
            <span className="rental-service-card__action">{t(service.action, service.actionAr)}<Icon name="arrowRight" aria-hidden="true" /></span>
          </span>
        </Link>
      ))}
    </div>
  );
}
