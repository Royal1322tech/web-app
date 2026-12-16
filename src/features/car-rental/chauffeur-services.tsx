import { useLocale } from "@/features/localization/locale-provider";
import { RentalHeroCarousel } from "./rental-hero-carousel";
import { ServiceCards, type ServiceCardData } from "./service-cards";
import { carRentalDemoEnabled } from "./with-driver/config";
import "./rental-flow.css";

/** The existing airport transfer enquiry (unchanged), now entered from here. */
const airport: ServiceCardData = {
  to: "/contact?subject=airport-transfers",
  image: "/images/home/cinematic/airport-transfers.png",
  en: "Airport Transfer",
  ar: "انتقال المطار",
  description: "Share arrival or departure details in a structured service enquiry.",
  descriptionAr: "شارك تفاصيل الوصول أو المغادرة في استفسار منظم.",
  action: "Prepare an enquiry",
  actionAr: "جهز استفسارًا",
};
const bookYourCar: ServiceCardData = {
  to: "/transportation/with-driver",
  image: "/images/services/private-chauffeur.jpg",
  en: "Book Your Car",
  ar: "احجز سيارتك",
  description: "Hourly, half or full day, point to point, airport and intercity trips with a professional driver.",
  descriptionAr: "رحلات مع سائق محترف بالساعة أو بنصف يوم أو يوم كامل، وبين نقطتين، ومن المطار، وبين المدن.",
  action: "Choose a service",
  actionAr: "اختر الخدمة",
};

export function ChauffeurServices() {
  const { t } = useLocale();
  return (
    <div className="rental-landing rental-reference-shell">
      <RentalHeroCarousel
        title={t("Chauffeur Services", "خدمات النقل بسائق")}
        kicker={t("ROYAL VACATION · CHAUFFEUR SERVICES", "رويال فاكيشن · خدمات النقل بسائق")}
        subtitle={t("Choose how your clients travel: an airport transfer, or a car with a professional driver.", "اختر كيف يسافر عملاؤك: انتقال من المطار أو سيارة مع سائق محترف.")}
      />
      <section className="rental-services" aria-labelledby="chauffeur-services-title">
        <div className="rental-intro">
          <h2 id="chauffeur-services-title">{t("Select a chauffeur service", "اختر خدمة النقل بسائق")}</h2>
          <p>{carRentalDemoEnabled ? t("Prepare an airport transfer enquiry, or book a car with a driver.", "جهز استفسار انتقال من المطار، أو احجز سيارة مع سائق.") : t("Prepare an enquiry for airport transfers.", "جهز استفسارًا لانتقالات المطار.")}</p>
        </div>
        <ServiceCards services={carRentalDemoEnabled ? [airport, bookYourCar] : [airport]} />
      </section>
    </div>
  );
}
