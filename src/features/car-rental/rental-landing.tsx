import { Navigate, useSearchParams } from "react-router-dom";
import { useLocale } from "@/features/localization/locale-provider";
import { TransportLandingHero, type HeroBadge } from "./transport-landing-hero";
import { LandingExtras } from "./landing-extras";
import { ServiceCards, type ServiceCardData } from "./service-cards";
import { groupTransportation } from "@/features/home/group-transportation";
import { carRentalDemoEnabled } from "./with-driver/config";
import "./rental-flow.css";
import "./rental-landing.css";

/** The Transportation landing page: the hero and its entry points: Chauffeur Services, Add Your Car and Group Transportation. Everything else lives behind them. */
export const transportationBadges: readonly HeroBadge[] = [
  { icon: "shield", en: "Safe & Reliable", ar: "آمن وموثوق" },
  { icon: "clock", en: "On Time", ar: "في الموعد" },
  { icon: "calendar", en: "Flexible Options", ar: "خيارات مرنة" },
];

const chauffeur: ServiceCardData = {
  to: "/transportation/chauffeur",
  image: "/images/rental/book-your-car-chauffeur-hero.webp",
  icon: "userOutline",
  en: "Chauffeur Services",
  ar: "خدمات النقل بسائق",
  description: "Airport transfers and professional drivers for business, leisure and special occasions.",
  descriptionAr: "انتقالات المطار وسائقون محترفون للأعمال والسياحة والمناسبات الخاصة.",
  action: "Explore services",
  actionAr: "استكشف الخدمات",
};
// Add Your Car leads to the partner flows (src/features/partner); they need the same
// temporary-data flag as car with driver. Without the flag only Chauffeur Services is offered.
const addYourCar: ServiceCardData = {
  to: "/transportation/add-your-car",
  image: "/images/transportation/add-your-car.webp",
  icon: "car",
  en: "Add Your Car",
  ar: "أضف سيارتك",
  description: "Register as a travel agency or car owner and offer your vehicles through Royal Vacation.",
  descriptionAr: "سجّل كوكالة سفر أو مالك سيارة وقدّم سياراتك عبر رويال فاكيشن.",
  action: "Add your car",
  actionAr: "أضف سيارتك",
};

// The same Group Transportation service as the Home page card: same picture, words, icon and enquiry.
const group: ServiceCardData = {
  to: groupTransportation.to,
  image: groupTransportation.image,
  icon: groupTransportation.icon,
  en: groupTransportation.en,
  ar: groupTransportation.ar,
  description: groupTransportation.description,
  descriptionAr: groupTransportation.descriptionAr,
  action: groupTransportation.cta[0],
  actionAr: groupTransportation.cta[1],
};

export function RentalLanding() {
  const { t } = useLocale();
  const [params] = useSearchParams();
  // The old Chauffeur / Transfers tab link goes straight to the existing enquiry.
  if (params.get("service") === "chauffeur") return <Navigate to="/contact?subject=private-chauffeur" replace />;
  return (
    <div className="rental-landing rental-reference-shell">
      <TransportLandingHero
        title={t("Transportation Services", "خدمات النقل")}
        kicker={t("ROYAL VACATION · TRANSPORTATION", "رويال فاكيشن · خدمات النقل")}
        subtitle={t("Premium transportation solutions for a comfortable, reliable and seamless travel experience.", "حلول نقل متميزة لتجربة سفر مريحة وموثوقة وسلسة.")}
        badges={transportationBadges}
      />
      <section className="rental-services" aria-labelledby="rental-services-title">
        <div className="rental-intro">
          <h2 id="rental-services-title">{t("How can we help you travel?", "كيف يمكننا مساعدتك في السفر؟")}</h2>
          <p>{t("Choose a chauffeur service for your clients, or add your own vehicles.", "اختر خدمة نقل بسائق لعملائك، أو أضف سياراتك.")}</p>
        </div>
        <ServiceCards services={carRentalDemoEnabled ? [chauffeur, addYourCar, group] : [chauffeur, group]} sizes="(max-width: 800px) min(92vw, 560px), (max-width: 1099px) 46vw, 400px" fullFrame />
      </section>
      <LandingExtras />
    </div>
  );
}
