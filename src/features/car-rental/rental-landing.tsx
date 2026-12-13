import { lazy, Suspense } from "react";
import { Link, Navigate, useSearchParams } from "react-router-dom";
import { useLocale } from "@/features/localization/locale-provider";
import { Icon } from "@/components/ui/icon";
import { ResponsiveImage } from "@/components/ui/responsive-image";
import { RentalHeroCarousel } from "./rental-hero-carousel";
import { carRentalDemoEnabled } from "./with-driver/config";
import "./rental-flow.css";
// Car with driver is on this page when its flag is on; otherwise none of its code is loaded.
const DriverSearch = carRentalDemoEnabled ? lazy(async () => ({ default: (await import("./with-driver/landing")).DriverSearch })) : null;
const DriverSections = carRentalDemoEnabled ? lazy(async () => ({ default: (await import("./with-driver/landing")).DriverSections })) : null;
const driverService = { to: "/transportation#car-search", image: "/images/services/private-chauffeur.jpg", en: "Car with Driver", ar: "سيارة مع سائق", description: "Hourly, half or full day, point to point, airport and intercity trips with a driver.", descriptionAr: "رحلات مع سائق بالساعة أو بنصف يوم أو يوم كامل، وبين نقطتين، ومن المطار، وبين المدن.", action: "Choose a service", actionAr: "اختر الخدمة" };
// Private Chauffeur is not listed here: it opens the same enquiry as Airport Transfers. Its enquiry
// route still works for existing links.
const airportService = { to: "/contact?subject=airport-transfers", image: "/images/home/cinematic/airport-transfers.png", en: "Airport Transfers", ar: "انتقالات المطار", description: "Share arrival or departure details in a structured enquiry.", descriptionAr: "شارك تفاصيل الوصول أو المغادرة في استفسار منظم.", action: "Prepare an enquiry", actionAr: "جهز استفسارًا" };
export function RentalLanding() {
  const { t } = useLocale();
  const [params] = useSearchParams();
  // The old Chauffeur / Transfers tab link now goes straight to the existing enquiry.
  if (params.get("service") === "chauffeur") return <Navigate to="/contact?subject=private-chauffeur" replace />;
  const services = carRentalDemoEnabled ? [driverService, airportService] : [airportService];
  return <div className="rental-landing rental-reference-shell">
    <RentalHeroCarousel title={t("Transportation for your clients", "خدمات النقل لعملائك")} />
    {DriverSearch && <section id="car-search" className="rental-integrated-search" aria-label={t("Search car with driver", "البحث عن سيارة مع سائق")}>
      <Suspense fallback={<p className="rental-search-loading" role="status">{t("Loading…", "جارٍ التحميل…")}</p>}><DriverSearch /></Suspense>
    </section>}
    <section className="rental-services" aria-labelledby="rental-services-title">
      <div className="rental-intro"><p className="rental-kicker">{t("ROYAL VACATION · FOR TRAVEL PROFESSIONALS", "رويال فاكيشن · لمحترفي السفر")}</p><h2 id="rental-services-title">{t("Ground transport for every itinerary", "نقل بري لكل برنامج رحلة")}</h2><p>{carRentalDemoEnabled
        ? t("Book a car with a driver, or prepare an enquiry for airport transfers.", "احجز سيارة مع سائق، أو جهز استفسارًا لانتقالات المطار.")
        : t("Prepare an enquiry for airport transfers.", "جهز استفسارًا لانتقالات المطار.")}</p></div>
      <div className={services.length === 1 ? "rental-service-cards rental-service-cards--one" : "rental-service-cards"}>
        {services.map((service) => <Link key={service.to} to={service.to} className="rental-service-card">
          <ResponsiveImage src={service.image} alt="" width={640} height={360} sizes="(max-width: 800px) min(92vw, 520px), 470px" />
          <span className="rental-service-card__body"><strong>{t(service.en, service.ar)}</strong><small>{t(service.description, service.descriptionAr)}</small><span className="rental-service-card__action">{t(service.action, service.actionAr)}<Icon name="arrowRight" /></span></span>
        </Link>)}
      </div>
    </section>
    {DriverSections && <Suspense fallback={null}><DriverSections /></Suspense>}
  </div>;
}
