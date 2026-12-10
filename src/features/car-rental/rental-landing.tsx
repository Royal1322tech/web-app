import { lazy, Suspense } from "react";
import { Link, Navigate, useNavigate, useSearchParams } from "react-router-dom";
import { useLocale } from "@/features/localization/locale-provider";
import { Icon } from "@/components/ui/icon";
import { ResponsiveImage } from "@/components/ui/responsive-image";
import { RentalHeroCarousel } from "./rental-hero-carousel";
import { RentalCriteriaForm } from "./rental-flow";
import { rentalQuery } from "./rental-model";
import { carRentalDemoEnabled } from "./with-driver/config";
// Car with driver is added to this page when its flag is on; otherwise none of its code is loaded.
const DriverSearch = carRentalDemoEnabled ? lazy(async () => ({ default: (await import("./with-driver/landing")).DriverSearch })) : null;
const DriverSections = carRentalDemoEnabled ? lazy(async () => ({ default: (await import("./with-driver/landing")).DriverSections })) : null;
const driverService = { to: "/car-rental?type=with-driver#car-search", image: "/images/services/private-chauffeur.jpg", en: "Car with Driver", ar: "سيارة مع سائق", description: "Hourly, half or full day, point to point, airport and intercity trips with a driver.", descriptionAr: "رحلات مع سائق بالساعة أو بنصف يوم أو يوم كامل، وبين نقطتين، ومن المطار، وبين المدن.", action: "Choose a service", actionAr: "اختر الخدمة" };
// Private Chauffeur is no longer listed here: it opened the same enquiry as Airport Transfers. Its
// enquiry route still works for existing links.
const services = [
  { to: "/car-rental/search", image: "/images/rental/suv.webp", en: "Self-Drive Rental", ar: "تأجير قيادة ذاتية", description: "Compare vehicle categories at indicative daily rates.", descriptionAr: "قارن فئات السيارات بأسعار يومية استرشادية.", action: "Browse vehicles", actionAr: "تصفح السيارات" },
  { to: "/contact?subject=airport-transfers", image: "/images/home/cinematic/airport-transfers.png", en: "Airport Transfers", ar: "انتقالات المطار", description: "Share arrival or departure details in a structured enquiry.", descriptionAr: "شارك تفاصيل الوصول أو المغادرة في استفسار منظم.", action: "Prepare an enquiry", actionAr: "جهز استفسارًا" },
];
export function RentalLanding() {
  const { t } = useLocale();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  // The old Chauffeur / Transfers tab link now goes straight to the existing enquiry.
  if (params.get("service") === "chauffeur") return <Navigate to="/contact?subject=private-chauffeur" replace />;
  const withDriver = DriverSearch !== null && params.get("type") === "with-driver";
  const cards = carRentalDemoEnabled ? [...services, driverService] : services;
  return <div className="rental-landing rental-reference-shell">
    <RentalHeroCarousel title={t("Car Rental for your clients", "تأجير السيارات لعملائك")} />
    <section id="car-search" className="rental-integrated-search" aria-label={t("Search rental vehicles", "البحث عن سيارات للتأجير")}>
      {DriverSearch && <nav className="rental-search-types" aria-label={t("Rental type", "نوع التأجير")}>
        <Link to="/car-rental" replace preventScrollReset aria-current={withDriver ? undefined : "true"}><Icon name="car" aria-hidden="true" />{t("Self-drive", "قيادة ذاتية")}</Link>
        <Link to="/car-rental?type=with-driver" replace preventScrollReset aria-current={withDriver ? "true" : undefined}><Icon name="user" aria-hidden="true" />{t("Car with driver", "سيارة مع سائق")}</Link>
      </nav>}
      {withDriver && DriverSearch
        ? <Suspense fallback={<p className="rental-search-loading" role="status">{t("Loading…", "جارٍ التحميل…")}</p>}><DriverSearch /></Suspense>
        : <RentalCriteriaForm onSubmit={criteria => navigate(`/car-rental/search?${rentalQuery(criteria)}`)} />}
    </section>
    <section className="rental-services" aria-labelledby="rental-services-title">
      <div className="rental-intro"><p className="rental-kicker">{t("ROYAL VACATION · FOR TRAVEL PROFESSIONALS", "رويال فاكيشن · لمحترفي السفر")}</p><h2 id="rental-services-title">{t("Ground transport for every itinerary", "نقل بري لكل برنامج رحلة")}</h2><p>{t("Browse self-drive vehicles at indicative daily rates, or prepare an enquiry for airport transfers.", "تصفح سيارات القيادة الذاتية بأسعار يومية استرشادية، أو جهز استفسارًا لانتقالات المطار.")}</p></div>
      <div className={carRentalDemoEnabled ? "rental-service-cards" : "rental-service-cards rental-service-cards--two"}>
        {cards.map((service) => <Link key={service.to} to={service.to} className="rental-service-card">
          <ResponsiveImage src={service.image} alt="" width={640} height={400} sizes="(max-width: 800px) min(92vw, 520px), 420px" />
          <span className="rental-service-card__body"><strong>{t(service.en, service.ar)}</strong><small>{t(service.description, service.descriptionAr)}</small><span className="rental-service-card__action">{t(service.action, service.actionAr)}<Icon name="arrowRight" /></span></span>
        </Link>)}
      </div>
    </section>
    {DriverSections && <Suspense fallback={null}><DriverSections /></Suspense>}
  </div>;
}
