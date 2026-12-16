/*
 * Book Your Car: the start of the car-with-driver flow (Chauffeur Services > Book Your Car). It holds the
 * search, the rental packages and the vehicle categories; results, vehicle, booking and payment follow in
 * pages-search.tsx and pages-booking.tsx.
 */
import { Suspense, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { Icon, type IconName } from "@/components/ui/icon";
import { ResponsiveImage } from "@/components/ui/responsive-image";
import { vehicles } from "./mock-data";
import { mockTariff } from "./mock-tariffs";
import { SearchForm } from "./search-form";
import { carDemo, useCarDemo } from "./store";
import { FlowHero, Shell, styles, useText } from "./ui";
import { emptyCriteria } from "./validation";
import type { SearchCriteria, VehicleCategory } from "./types";
import { serviceTypes } from "./types";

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

/* The order of the design's fleet cards; the last two appear with "View all vehicles". */
const categories = ["luxury", "suv", "van", "minibus", "economy", "family"] as const satisfies readonly VehicleCategory[];
const trust: { icon: IconName; en: string; ar: string; noteEn: string; noteAr: string }[] = [
  { icon: "headset", en: "24/7 Support", ar: "دعم على مدار الساعة", noteEn: "Always here for you", noteAr: "بجانبك دائمًا" },
  { icon: "shield", en: "Safe & Reliable", ar: "آمن وموثوق", noteEn: "Professional drivers", noteAr: "سائقون محترفون" },
  { icon: "pin", en: "Flexible & Customizable", ar: "مرن وقابل للتخصيص", noteEn: "Tailored to your schedule", noteAr: "حسب جدولك" },
  { icon: "star", en: "Premium Experience", ar: "تجربة متميزة", noteEn: "Comfort, privacy and elegance", noteAr: "راحة وخصوصية وأناقة" },
];

/** The search, filled in from a package link (?ride, ?day, ?hours) when there is one. */
function PackageSearch({ category, onCategory }: { category: VehicleCategory | ""; onCategory: (category: VehicleCategory | "") => void }) {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const { criteria } = useCarDemo();
  const saved = criteria ?? emptyCriteria();
  const ride = serviceTypes.find((service) => service === params.get("ride"));
  const day = params.get("day") === "half" || params.get("day") === "full" ? (params.get("day") as "half" | "full") : undefined;
  const hours = /^\d{1,2}$/.test(params.get("hours") ?? "") && Number(params.get("hours")) >= 2 && Number(params.get("hours")) <= 12 ? Number(params.get("hours")) : undefined;
  const initial: SearchCriteria = ride ? { ...saved, service: ride, ...(day ? { dayType: day } : {}), ...(hours ? { hours } : {}) } : saved;
  return <SearchForm key={`${ride ?? "saved"}-${day ?? ""}-${hours ?? ""}`} initial={initial} category={category} onCategory={onCategory} onSearch={(next) => { carDemo.setCriteria(next); navigate("/transportation/with-driver/search", { state: { category } }); }} />;
}

function FleetCard({ id, hidden, onBook }: { id: VehicleCategory; hidden: boolean; onBook: () => void }) {
  const { t, bi, money, currency } = useText();
  const vehicle = vehicles.find((item) => item.category === id)!;
  const hourly = mockTariff(vehicle.id, currency)?.hour;
  return (
    <li className={styles.fleetCard} hidden={hidden}>
      <div className={styles.media}><ResponsiveImage src={`/images/rental/categories/${id}.webp`} alt="" width={1200} height={800} sizes="(max-width: 599px) 92vw, (max-width: 1099px) 46vw, 320px" /></div>
      <h3>{bi(categoryLabel[id])}</h3>
      <ul className={styles.fleetFacts}>
        <li><Icon name="user" aria-hidden="true" />{t(`Up to ${vehicle.seats}`, `حتى ${vehicle.seats}`)}</li>
        <li><Icon name="luggage" aria-hidden="true" />{t(`${vehicle.bags} Bags`, `${vehicle.bags} حقائب`)}</li>
        {vehicle.features.includes("ac") && <li><Icon name="snowflake" aria-hidden="true" />{t("A/C", "تكييف")}</li>}
        {vehicle.features.includes("wifi") && <li><Icon name="wifi" aria-hidden="true" />{t("Wi-Fi", "واي فاي")}</li>}
      </ul>
      <div className={styles.fleetFoot}>
        {hourly !== undefined && <p><small>{t("From", "من")}</small><span><b>{money(hourly, currency)}</b> {t("/ hour", "/ ساعة")}</span></p>}
        <button type="button" className="button button--primary" aria-label={t(`Book Now: ${bi(categoryLabel[id])}`, `احجز الآن: ${bi(categoryLabel[id])}`)} onClick={onBook}>{t("Book Now", "احجز الآن")}<Icon name="arrowRight" className={styles.flip} aria-hidden="true" /></button>
      </div>
    </li>
  );
}

export function BookYourCar() {
  const { t } = useText();
  const [category, setCategory] = useState<VehicleCategory | "">("");
  const [all, setAll] = useState(false);
  const book = (id: VehicleCategory) => { setCategory(id); const search = document.getElementById("car-search"); search?.scrollIntoView(); search?.querySelector<HTMLElement>("[aria-checked=true]")?.focus({ preventScroll: true }); };
  return (
    <Shell title={t("Book Your Car", "احجز سيارتك")} hero={
      <FlowHero title={t("Book Your", "احجز")} accent={t("Car", "سيارتك")}
        text={t("Book a car with a professional chauffeur and travel with comfort, safety and full flexibility.", "احجز سيارة مع سائق محترف وسافر براحة وأمان ومرونة كاملة.")}
        badges={[{ icon: "user", label: t("Professional Drivers", "سائقون محترفون") }, { icon: "car", label: t("Premium Fleet", "أسطول متميز") }, { icon: "calendar", label: t("Flexible Packages", "باقات مرنة") }]} />
    }>
      <div className={styles.landing} data-book-your-car>
        <section id="car-search" className={styles.overlap} aria-label={t("Search chauffeur service", "البحث عن خدمة سائق")}>
          <Suspense fallback={<p role="status">{t("Loading…", "جارٍ التحميل…")}</p>}><PackageSearch category={category} onCategory={setCategory} /></Suspense>
        </section>
        <ul className={styles.trustStrip} aria-label={t("Why Royal Vacation", "لماذا رويال فاكيشن")}>
          {trust.map((item) => <li key={item.en}><Icon name={item.icon} aria-hidden="true" /><span><strong>{t(item.en, item.ar)}</strong><small>{t(item.noteEn, item.noteAr)}</small></span></li>)}
        </ul>
        <section aria-labelledby="byc-fleet" className={styles.stack}>
          <div className={styles.barHead}>
            <div><h2 id="byc-fleet">{t("Our Available Cars", "سياراتنا المتاحة")}</h2><p>{t("Choose from a range of comfortable vehicles for every trip and occasion.", "اختر من مجموعة سيارات مريحة تناسب كل رحلة ومناسبة.")}</p></div>
            <button type="button" className={styles.linkButton} aria-expanded={all} onClick={() => setAll(!all)}>{all ? t("Show fewer", "عرض أقل") : t("View all vehicles", "عرض كل السيارات")}<Icon name="arrowRight" className={styles.flip} aria-hidden="true" /></button>
          </div>
          <ul className={styles.fleet}>{categories.map((id, index) => <FleetCard key={id} id={id} hidden={!all && index > 3} onBook={() => book(id)} />)}</ul>
          <p className={styles.muted}>{t("Images are representative. The vehicle model may differ.", "الصور للتوضيح فقط، وقد يختلف طراز السيارة.")}</p>
        </section>
        <section aria-labelledby="byc-packages" className={styles.stack}>
          <div className={styles.barHead}><div><h2 id="byc-packages">{t("Our Rental Packages", "باقات التأجير")}</h2><p>{t("Choose the package that fits your travel needs.", "اختر الباقة التي تناسب احتياجات رحلتك.")}</p></div></div>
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
      </div>
    </Shell>
  );
}

const categoryLabel: Record<VehicleCategory, { en: string; ar: string }> = {
  economy: { en: "Standard Sedan", ar: "سيدان عادية" }, luxury: { en: "Business Class", ar: "درجة رجال الأعمال" }, suv: { en: "Luxury SUV", ar: "دفع رباعي فاخرة" },
  family: { en: "Family Car", ar: "سيارة عائلية" }, van: { en: "Executive Van", ar: "فان تنفيذي" }, minibus: { en: "Minibus", ar: "ميني باص" },
};
