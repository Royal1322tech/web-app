/*
 * Book Your Car: the start of the car-with-driver flow (Chauffeur Services > Book Your Car). It holds the
 * search, the rental packages and the vehicle categories; results, vehicle, booking and payment follow in
 * pages-search.tsx and pages-booking.tsx.
 */
import { Suspense } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { Icon, type IconName } from "@/components/ui/icon";
import { ResponsiveImage } from "@/components/ui/responsive-image";
import { CatalogShell } from "@/features/hotels/components/catalog-shell";
import { RentalHeroCarousel, type HeroBadge } from "../rental-hero-carousel";
import { SearchForm } from "./search-form";
import { carDemo, useCarDemo } from "./store";
import { styles, useText } from "./ui";
import { emptyCriteria } from "./validation";
import type { SearchCriteria, VehicleCategory } from "./types";
import { serviceTypes } from "./types";
import "../rental-flow.css";

const badges: readonly HeroBadge[] = [
  { icon: "user", en: "Professional Drivers", ar: "سائقون محترفون" },
  { icon: "car", en: "Premium Fleet", ar: "أسطول متميز" },
  { icon: "calendar", en: "Flexible Packages", ar: "باقات مرنة" },
];

/* A package fills in the search; the two without a matching service go to the existing enquiry instead. */
interface Pack { id: string; icon: IconName; en: string; ar: string; noteEn: string; noteAr: string; search?: string; enquiry?: true }
const packages: Pack[] = [
  { id: "hourly", icon: "clock", en: "Hourly Rental", ar: "تأجير بالساعة", noteEn: "By the hour", noteAr: "بالساعة", search: "ride=hourly" },
  { id: "half", icon: "calendar", en: "Half Day", ar: "نصف يوم", noteEn: "4 hours", noteAr: "4 ساعات", search: "ride=half_full_day&day=half" },
  { id: "full", icon: "calendar", en: "Full Day", ar: "يوم كامل", noteEn: "8 hours", noteAr: "8 ساعات", search: "ride=half_full_day&day=full" },
  { id: "extended", icon: "clock", en: "Extended Day", ar: "يوم ممتد", noteEn: "12 hours", noteAr: "12 ساعة", search: "ride=hourly&hours=12" },
  { id: "multi", icon: "calendar", en: "Multi-Day", ar: "عدة أيام", noteEn: "Multiple days, by enquiry", noteAr: "عدة أيام، عبر استفسار", enquiry: true },
  { id: "custom", icon: "pin", en: "Custom Package", ar: "باقة مخصصة", noteEn: "Tailored to your needs, by enquiry", noteAr: "حسب احتياجك، عبر استفسار", enquiry: true },
];

const categories = ["economy", "luxury", "suv", "family", "van", "minibus"] as const satisfies readonly VehicleCategory[];
const trust: { icon: IconName; en: string; ar: string; noteEn: string; noteAr: string }[] = [
  { icon: "headset", en: "24/7 Support", ar: "دعم على مدار الساعة", noteEn: "Always here for you", noteAr: "بجانبك دائمًا" },
  { icon: "shield", en: "Safe & Reliable", ar: "آمن وموثوق", noteEn: "Professional drivers", noteAr: "سائقون محترفون" },
  { icon: "pin", en: "Flexible & Customizable", ar: "مرن وقابل للتخصيص", noteEn: "Tailored to your schedule", noteAr: "حسب جدولك" },
  { icon: "star", en: "Premium Experience", ar: "تجربة متميزة", noteEn: "Comfort, privacy and elegance", noteAr: "راحة وخصوصية وأناقة" },
];

/** The search, filled in from a package link (?ride, ?day, ?hours) when there is one. */
function PackageSearch() {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const { criteria } = useCarDemo();
  const saved = criteria ?? emptyCriteria();
  const ride = serviceTypes.find((service) => service === params.get("ride"));
  const day = params.get("day") === "half" || params.get("day") === "full" ? (params.get("day") as "half" | "full") : undefined;
  const hours = /^\d{1,2}$/.test(params.get("hours") ?? "") && Number(params.get("hours")) >= 2 && Number(params.get("hours")) <= 12 ? Number(params.get("hours")) : undefined;
  const initial: SearchCriteria = ride ? { ...saved, service: ride, ...(day ? { dayType: day } : {}), ...(hours ? { hours } : {}) } : saved;
  return <SearchForm key={`${ride ?? "saved"}-${day ?? ""}-${hours ?? ""}`} initial={initial} onSearch={(next) => { carDemo.setCriteria(next); navigate("/transportation/with-driver/search"); }} />;
}

export function BookYourCar() {
  const { t, bi } = useText();
  return (
    <CatalogShell title={t("Book Your Car", "احجز سيارتك")} showPreview={false}>
      <div className="rental-landing rental-reference-shell" data-book-your-car>
        <RentalHeroCarousel
          title={t("Car Rental with Chauffeur", "سيارة مع سائق خاص")}
          kicker={t("ROYAL VACATION · BOOK YOUR CAR", "رويال فاكيشن · احجز سيارتك")}
          subtitle={t("Enjoy a premium, comfortable and flexible transportation service with a professional driver, for business or leisure.", "استمتع بخدمة نقل متميزة ومريحة ومرنة مع سائق محترف، للأعمال أو الترفيه.")}
          badges={badges}
        />
        <section id="car-search" className="rental-integrated-search" aria-label={t("Search chauffeur service", "البحث عن خدمة سائق")}>
          <Suspense fallback={<p className="rental-search-loading" role="status">{t("Loading…", "جارٍ التحميل…")}</p>}><PackageSearch /></Suspense>
        </section>
        <div className={`${styles.page} ${styles.landingSections}`} data-car-rental-driver>
          <section aria-labelledby="byc-packages" className={styles.stack}>
            <div className={styles.sectionHead}><div><h2 id="byc-packages">{t("Our Rental Packages", "باقات التأجير")}</h2><p className={styles.muted}>{t("Choose the package that fits your travel needs.", "اختر الباقة التي تناسب احتياجات رحلتك.")}</p></div></div>
            <ul className={`${styles.serviceCards} ${styles.packages}`}>
              {packages.map((pack) => (
                <li key={pack.id}>
                  <Link className={styles.serviceCard} to={pack.enquiry ? "/contact?subject=car-with-driver" : `/transportation/with-driver?${pack.search}#car-search`} data-package={pack.id}>
                    <Icon name={pack.icon} aria-hidden="true" /><strong>{t(pack.en, pack.ar)}</strong><small>{t(pack.noteEn, pack.noteAr)}</small>
                  </Link>
                </li>
              ))}
            </ul>
          </section>
          <section aria-labelledby="byc-fleet" className={styles.stack}>
            <div className={styles.sectionHead}><div><h2 id="byc-fleet">{t("Our Fleet Categories", "فئات الأسطول")}</h2><p className={styles.muted}>{t("A wide range of vehicles to suit every trip and occasion.", "مجموعة واسعة من السيارات تناسب كل رحلة ومناسبة.")}</p></div></div>
            <ul className={styles.categories}>
              {categories.map((id) => (
                <li key={id} className={styles.category}>
                  <div className={styles.media}><ResponsiveImage src={`/images/rental/categories/${id}.webp`} alt="" width={1200} height={800} sizes="(max-width: 599px) 44vw, (max-width: 1199px) 30vw, 200px" /></div>
                  <strong>{bi(categoryLabel[id])}</strong>
                </li>
              ))}
            </ul>
            <p className={styles.muted}>{t("Images are representative. The vehicle model may differ.", "الصور للتوضيح فقط، وقد يختلف طراز السيارة.")}</p>
          </section>
          <ul className={styles.trustStrip} aria-label={t("Why Royal Vacation", "لماذا رويال فاكيشن")}>
            {trust.map((item) => <li key={item.en}><Icon name={item.icon} aria-hidden="true" /><span><strong>{t(item.en, item.ar)}</strong><small>{t(item.noteEn, item.noteAr)}</small></span></li>)}
          </ul>
        </div>
      </div>
    </CatalogShell>
  );
}

const categoryLabel: Record<VehicleCategory, { en: string; ar: string }> = {
  economy: { en: "Standard Sedan", ar: "سيدان عادية" }, luxury: { en: "Business Class", ar: "درجة رجال الأعمال" }, suv: { en: "Luxury SUV", ar: "دفع رباعي فاخرة" },
  family: { en: "Family Car", ar: "سيارة عائلية" }, van: { en: "Executive Van", ar: "فان تنفيذي" }, minibus: { en: "Minibus", ar: "ميني باص" },
};
