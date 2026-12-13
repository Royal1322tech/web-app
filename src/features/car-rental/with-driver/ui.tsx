import { lazy, Suspense, useEffect, useRef, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { Icon, type IconName } from "@/components/ui/icon";
import { ResponsiveImage } from "@/components/ui/responsive-image";
import { CatalogShell } from "@/features/hotels/components/catalog-shell";
import { useLocale } from "@/features/localization/locale-provider";
import { cancellationPolicy } from "./mock-data";
import { cityOf, countryOf } from "./validation";
import type { Bilingual, Quote, SearchCriteria, Vehicle, VehicleFeature } from "./types";
import styles from "./with-driver.module.css";

export { styles };
export const TripMap = lazy(() => import("./trip-map"));

export const usd = (cents: number, locale: string) => new Intl.NumberFormat(locale === "ar" ? "ar-EG" : "en-US", { style: "currency", currency: "USD" }).format(cents / 100);
export function useText() { const { t, locale } = useLocale(); return { t, locale, bi: (value: Bilingual) => (locale === "ar" ? value.ar : value.en), money: (cents: number) => usd(cents, locale) }; }

export function Notice() {
  const { t } = useLocale();
  return <p className={styles.demoNotice} role="note" data-car-notice><Icon name="info" aria-hidden="true" /><span>{t("Prices are indicative. Contact our team to complete a booking.", "الأسعار استرشادية. تواصل مع فريقنا لإتمام الحجز.")}</span></p>;
}

export function Shell({ title, children, trail, hideBreadcrumb }: { title: string; children: ReactNode; trail?: readonly { to: string; label: string }[]; hideBreadcrumb?: boolean }) {
  return <CatalogShell title={title} trail={trail} hideBreadcrumb={hideBreadcrumb}><div className={styles.page} data-car-rental-driver>{children}</div></CatalogShell>;
}

const stepNames: [string, string][] = [["Vehicle", "السيارة"], ["Trip details", "تفاصيل الرحلة"], ["Review", "المراجعة"], ["Payment", "الدفع"], ["Request saved", "حفظ الطلب"]];
/** Same states as the hotel booking steps: current = primary, done = success with a tick, upcoming = neutral. */
export function Stepper({ current }: { current: 1 | 2 | 3 | 4 | 5 }) {
  const { t } = useLocale();
  return (
    <ol className={styles.steps} aria-label={t("Booking progress", "خطوات الحجز")}>
      {stepNames.map(([en, ar], index) => {
        const state = index + 1 < current ? "done" : index + 1 === current ? "current" : "upcoming";
        return <li key={en} data-state={state} aria-current={state === "current" ? "step" : undefined}><span className={styles.stepMark} aria-hidden="true">{state === "done" ? <Icon name="check" /> : index + 1}</span><span>{t(en, ar)}</span></li>;
      })}
    </ol>
  );
}

export const serviceMeta: Record<SearchCriteria["service"], { icon: IconName; en: string; ar: string; descEn: string; descAr: string }> = {
  hourly: { icon: "clock", en: "Hourly Rental", ar: "تأجير بالساعة", descEn: "A car and driver by the hour, 2 to 12 hours.", descAr: "سيارة وسائق بالساعة، من 2 إلى 12 ساعة." },
  half_full_day: { icon: "calendar", en: "Half / Full Day", ar: "نصف / يوم كامل", descEn: "A car with a driver for half a day or a full day.", descAr: "سيارة مع سائق لنصف يوم أو يوم كامل." },
  point_to_point: { icon: "pin", en: "Point to Point", ar: "من نقطة إلى نقطة", descEn: "A direct transfer between two places in the city.", descAr: "انتقال مباشر بين مكانين داخل المدينة." },
  airport: { icon: "plane", en: "Airport Transfer", ar: "انتقال المطار", descEn: "Pick-up from or drop-off to the airport.", descAr: "استقبال من المطار أو توصيل إليه." },
  intercity: { icon: "car", en: "Intercity Transfer", ar: "انتقال بين المدن", descEn: "A transfer from one city to another.", descAr: "انتقال من مدينة إلى أخرى." },
};

export const featureMeta: Record<VehicleFeature, { icon: IconName; en: string; ar: string }> = {
  ac: { icon: "snowflake", en: "Air conditioning", ar: "تكييف" }, wifi: { icon: "wifi", en: "Wi-Fi", ar: "واي فاي" }, child_seat: { icon: "childSeat", en: "Child seat on request", ar: "مقعد أطفال عند الطلب" },
  large_luggage: { icon: "luggage", en: "Large luggage space", ar: "مساحة حقائب كبيرة" }, leather: { icon: "armchair", en: "Leather seats", ar: "مقاعد جلدية" }, water: { icon: "bottle", en: "Bottled water", ar: "مياه معبأة" }, usb: { icon: "usb", en: "USB charging", ar: "شحن USB" },
};
/** The icon only decorates; the feature's name beside it is what's read out. */
export function FeatureIcon({ feature }: { feature: VehicleFeature }) {
  return <Icon name={featureMeta[feature].icon} className={styles.featureIcon} data-feature-icon={featureMeta[feature].icon} aria-hidden="true" />;
}
export const categoryName: Record<Vehicle["category"], Bilingual> = {
  economy: { en: "Economy", ar: "اقتصادية" }, luxury: { en: "Luxury", ar: "فاخرة" }, suv: { en: "SUV", ar: "دفع رباعي" }, family: { en: "Family", ar: "عائلية" }, van: { en: "Van", ar: "فان" }, minibus: { en: "Minibus", ar: "ميني باص" },
};

export function VehicleMedia({ vehicle, index = 0, eager = false, sizes = "(max-width: 899px) 92vw, 280px" }: { vehicle: Vehicle; index?: number; eager?: boolean; sizes?: string }) {
  const { t, bi } = useText();
  const src = vehicle.images[index];
  return (
    <div className={styles.media}>
      {src ? <ResponsiveImage src={src} alt={bi(vehicle.name)} width={640} height={427} sizes={sizes} eager={eager} /> : <div className={styles.noPhoto}><Icon name="car" aria-hidden="true" /><span>{t("Photo not available", "الصورة غير متوفرة")}</span></div>}
    </div>
  );
}

export function Facts({ vehicle }: { vehicle: Vehicle }) {
  const { t } = useText();
  return (
    <ul className={styles.facts}>
      <li><Icon name="users" aria-hidden="true" /><span>{t(`${vehicle.seats} passengers`, `${vehicle.seats} ركاب`)}</span></li>
      <li><Icon name="cart" aria-hidden="true" /><span>{t(`${vehicle.bags} bags`, `${vehicle.bags} حقائب`)}</span></li>
      <li><Icon name="user" aria-hidden="true" /><span>{t("Driver included", "السائق مشمول")}</span></li>
    </ul>
  );
}

export function Counter({ id, label, value, min, max, onChange, error }: { id: string; label: string; value: number; min: number; max: number; onChange: (value: number) => void; error?: string }) {
  const { t } = useLocale();
  return (
    <div className={styles.counter}>
      <span className={styles.field} id={`${id}-label`}>{label}</span>
      <div className={styles.counterRow} role="group" aria-labelledby={`${id}-label`} aria-describedby={error ? `${id}-error` : undefined}>
        <button type="button" aria-label={t(`Decrease ${label}`, `تقليل ${label}`)} disabled={value <= min} onClick={() => onChange(value - 1)}><Icon name="minus" aria-hidden="true" /></button>
        <output id={id} aria-live="polite">{value}</output>
        <button type="button" aria-label={t(`Increase ${label}`, `زيادة ${label}`)} disabled={value >= max} onClick={() => onChange(value + 1)}><Icon name="plus" aria-hidden="true" /></button>
      </div>
      {error && <span id={`${id}-error`} className={styles.fieldError} role="alert">{error}</span>}
    </div>
  );
}

export function dateLabel(date: string, time: string, locale: string) {
  const parsed = new Date(`${date}T${time || "00:00"}`);
  if (Number.isNaN(parsed.getTime())) return `${date} ${time}`;
  return new Intl.DateTimeFormat(locale === "ar" ? "ar-EG" : "en-GB", { dateStyle: "medium", ...(time ? { timeStyle: "short" } : {}) }).format(parsed);
}

export function tripRows(c: SearchCriteria, t: (en: string, ar: string) => string, locale: string): [string, ReactNode][] {
  const lang = locale === "ar" ? "ar" : "en";
  const city = cityOf(c.country, c.city);
  const rows: [string, ReactNode][] = [
    [t("Service", "الخدمة"), t(serviceMeta[c.service].en, serviceMeta[c.service].ar)],
    [t("Country / city", "الدولة / المدينة"), `${countryOf(c.country)?.name[lang] ?? ""} · ${city?.name[lang] ?? ""}`],
  ];
  if (c.service === "airport") rows.push([t("Direction", "الاتجاه"), c.direction === "departure" ? t("To the airport", "إلى المطار") : t("From the airport", "من المطار")], [t("Airport", "المطار"), city?.airport?.name[lang] ?? "—"]);
  rows.push([c.service === "airport" ? t("Hotel / address", "الفندق / العنوان") : t("Pick-up", "الاستلام"), <bdi key="p">{c.pickup.label}</bdi>]);
  if (c.dropoff?.label) rows.push([t("Drop-off", "التوصيل"), <bdi key="d">{c.dropoff.label}</bdi>]);
  if (c.toCity) rows.push([t("Destination city", "مدينة الوجهة"), cityOf(c.country, c.toCity)?.name[lang] ?? c.toCity]);
  if (c.flightNumber) rows.push([t("Flight number", "رقم الرحلة"), <bdi key="f" dir="ltr">{c.flightNumber}</bdi>]);
  rows.push([t("Date & time", "التاريخ والوقت"), dateLabel(c.date, c.time, locale)]);
  if (c.service === "hourly") rows.push([t("Duration", "المدة"), t(`${c.hours} hours`, `${c.hours} ساعات`)]);
  if (c.service === "half_full_day") rows.push([t("Duration", "المدة"), c.dayType === "full" ? t("Full day", "يوم كامل") : t("Half day", "نصف يوم")]);
  rows.push([t("Passengers", "الركاب"), String(c.passengers)], [t("Luggage", "الحقائب"), String(c.luggage)]);
  return rows;
}

export function Dl({ rows }: { rows: [string, ReactNode][] }) {
  return <dl className={styles.dl}>{rows.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>;
}

/** Customer price only: there is no agency or supplier amount anywhere in this module. */
export function PriceSummary({ quote, title }: { quote: Quote; title?: string }) {
  const { t, bi, money } = useText();
  return (
    <section className={styles.card} aria-label={title ?? t("Price summary", "ملخص السعر")} data-price-summary>
      <h2>{title ?? t("Price summary", "ملخص السعر")}</h2>
      <dl className={styles.dl}>{quote.lines.map((line) => <div key={line.label.en}><dt>{bi(line.label)}</dt><dd className={styles.money}>{money(line.cents)}</dd></div>)}</dl>
      <dl><div className={styles.total}><dt>{t("Indicative total (customer price)", "الإجمالي الاسترشادي (سعر العميل)")}</dt><dd data-total-price>{money(quote.totalCents)}</dd></div></dl>
      <p className={styles.muted}>{t("Indicative price, shown in US dollars.", "سعر استرشادي معروض بالدولار الأمريكي.")}</p>
    </section>
  );
}

export function PolicyBox() {
  const { bi } = useText();
  return <div className={styles.policy} data-cancellation-policy><strong><Icon name="shield" aria-hidden="true" />{bi(cancellationPolicy.title)}</strong><p>{bi(cancellationPolicy.text)}</p></div>;
}

export function MiniVehicle({ vehicle, quote }: { vehicle: Vehicle; quote?: Quote }) {
  const { t, bi, money } = useText();
  return (
    <section className={`${styles.card} ${styles.miniVehicle}`} aria-label={t("Selected vehicle", "السيارة المختارة")}>
      <VehicleMedia vehicle={vehicle} sizes="360px" />
      <h3>{bi(vehicle.name)}</h3>
      <Facts vehicle={vehicle} />
      {quote && <p className={styles.money}>{money(quote.totalCents)}</p>}
    </section>
  );
}

export function LocationMap({ criteria, label }: { criteria: SearchCriteria; label: string }) {
  const { t } = useLocale();
  const city = cityOf(criteria.country, criteria.city);
  if (!city) return null;
  const points = [criteria.pickup, criteria.dropoff].flatMap((place) => (place?.lat !== undefined && place.lng !== undefined ? [{ lat: place.lat, lng: place.lng, label: place.label }] : []));
  return (
    <div className={styles.mapPreview} aria-label={label} data-map-preview>
      <Suspense fallback={<p className={styles.mapNote} role="status">{t("Loading map…", "جارٍ تحميل الخريطة…")}</p>}>
        <TripMap centre={[city.lat, city.lng]} points={points} />
      </Suspense>
    </div>
  );
}

export function useFocusOnMount<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  useEffect(() => { ref.current?.focus(); }, []);
  return ref;
}

export function BackToSearch() { const { t } = useLocale(); return <Link className="button button--outline" to="/transportation/with-driver/search">{t("Check other vehicles", "تحقق من سيارات أخرى")}</Link>; }
