import { lazy, Suspense, useEffect, useRef, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { Icon, type IconName } from "@/components/ui/icon";
import { ResponsiveImage } from "@/components/ui/responsive-image";
import { CatalogShell } from "@/features/hotels/components/catalog-shell";
import { useLocale } from "@/features/localization/locale-provider";
import { useTravelPreferences } from "@/features/preferences/travel-preferences";
import { cancellationPolicy } from "./mock-data";
import { cityOf, countryOf } from "./validation";
import type { Bilingual, Quote, SearchCriteria, Vehicle, VehicleFeature } from "./types";
import styles from "./with-driver.module.css";

export { styles };
export const TripMap = lazy(() => import("./trip-map"));

/** Mock amounts are whole units of their own currency (see mock-tariffs.ts): formatted, never converted. */
export const formatPrice = (amount: number, currency: string, locale: string) => new Intl.NumberFormat(locale === "ar" ? "ar-EG" : "en-US", { style: "currency", currency }).format(amount);
export function useText() {
  const { t, locale } = useLocale();
  const { currency } = useTravelPreferences();
  return { t, locale, currency, bi: (value: Bilingual) => (locale === "ar" ? value.ar : value.en), money: (amount: number, inCurrency: string) => formatPrice(amount, inCurrency, locale) };
}

/** Marks what is simulated. The text is read out and also lets tests tell simulated wording from the rest of the page. */
export function SimulatedNote({ children }: { children: ReactNode }) {
  return <p className={styles.demoNotice} role="note" data-simulated><Icon name="info" aria-hidden="true" /><span>{children}</span></p>;
}

export function Notice() {
  const { t } = useLocale();
  return <p className={styles.demoNotice} role="note" data-car-notice><Icon name="info" aria-hidden="true" /><span>{t("Prices are indicative. Contact our team to complete a booking.", "الأسعار استرشادية. تواصل مع فريقنا لإتمام الحجز.")}</span></p>;
}

/** With a hero, the page runs edge to edge under the header and the hero carries the breadcrumb and the h1. */
export function Shell({ title, children, trail, hideBreadcrumb, hero }: { title: string; children: ReactNode; trail?: readonly { to: string; label: string }[]; hideBreadcrumb?: boolean; hero?: ReactNode }) {
  return (
    <CatalogShell title={title} trail={trail} hideBreadcrumb={hideBreadcrumb || !!hero} bleed={!!hero}>
      {hero}
      <div className={hero ? `${styles.page} ${styles.contained}` : styles.page} data-car-rental-driver>{children}</div>
    </CatalogShell>
  );
}

const stepNames: [string, string][] = [["Select Vehicle & Package", "اختيار السيارة والباقة"], ["Trip Details & Additional Stops", "تفاصيل الرحلة والتوقفات"], ["Passenger Details", "بيانات الركاب"], ["Booking Summary", "ملخص الحجز"], ["Payment", "الدفع"], ["Confirmation", "التأكيد"]];
export type FlowStep = 1 | 2 | 3 | 4 | 5 | 6;
/** The six booking steps: done = success with a tick, current = primary, upcoming = neutral. */
export function Stepper({ current }: { current: FlowStep }) {
  const { t } = useLocale();
  return (
    <ol className={styles.steps} aria-label={t("Booking progress", "خطوات الحجز")} data-flow-steps>
      {stepNames.map(([en, ar], index) => {
        const state = index + 1 < current ? "done" : index + 1 === current ? "current" : "upcoming";
        return <li key={en} data-state={state} aria-current={state === "current" ? "step" : undefined}><span className={styles.stepMark} aria-hidden="true">{state === "done" ? <Icon name="check" /> : index + 1}</span><span>{t(en, ar)}</span></li>;
      })}
    </ol>
  );
}

/** The photo banner of every Book Your Car screen. The picture is shown whole, at its own aspect ratio. */
export function FlowHero({ title, accent, text, parents, badges }: { title: string; accent?: string; text?: string; parents?: readonly { to: string; label: string }[]; badges?: readonly { icon: IconName; label: string }[] }) {
  const { t } = useLocale();
  const links = [...flowTrail(t).slice(0, 2), ...(parents ?? [])];
  return (
    <div className={styles.hero} data-flow-hero>
      <ResponsiveImage className={styles.heroImage} src="/images/rental/book-your-car-hero.webp" alt="" width={2400} height={596} sizes="(max-width: 767px) 100vw, 64vw" eager />
      <div className={styles.heroCopy}>
        <nav className={styles.crumbs} aria-label={t("Breadcrumb", "مسار التنقل")}>
          <ol>{links.map((link) => <li key={link.to}><Link to={link.to}>{link.label}</Link></li>)}</ol>
        </nav>
        <h1>{title}{accent && <> <span>{accent}</span></>}</h1>
        {text && <p>{text}</p>}
        {badges && <ul className={styles.heroBadges}>{badges.map((badge) => <li key={badge.label}><Icon name={badge.icon} aria-hidden="true" />{badge.label}</li>)}</ul>}
      </div>
    </div>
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
      <dl className={styles.dl}>{quote.lines.map((line) => <div key={line.label.en}><dt>{bi(line.label)}</dt><dd className={styles.money}>{money(line.amount, quote.currency)}</dd></div>)}</dl>
      <dl><div className={styles.total}><dt>{t("Indicative total (customer price)", "الإجمالي الاسترشادي (سعر العميل)")}</dt><dd data-total-price>{money(quote.total, quote.currency)}</dd></div></dl>
      <p className={styles.muted} data-simulated>{t(`Simulated price in ${quote.currency}, set separately for each currency. No currency conversion is applied.`, `سعر تجريبي بعملة ${quote.currency} محدد لكل عملة على حدة. لا يتم تحويل العملات.`)}</p>
    </section>
  );
}

export function PolicyBox() {
  const { bi } = useText();
  return <div className={styles.policy} data-cancellation-policy><strong><Icon name="shield" aria-hidden="true" />{bi(cancellationPolicy.title)}</strong><p>{bi(cancellationPolicy.text)}</p></div>;
}

export function VehicleRow({ vehicle }: { vehicle: Vehicle }) {
  const { bi } = useText();
  return (
    <div className={styles.vehicleRow}>
      <VehicleMedia vehicle={vehicle} sizes="180px" />
      <div><h3>{bi(vehicle.name)}</h3><p className={styles.muted}>{bi(categoryName[vehicle.category])}</p></div>
    </div>
  );
}

/** The side card of the booking steps: vehicle, trip and the customer price. */
export function BookingSummary({ vehicle, criteria, quote, title }: { vehicle: Vehicle; criteria: SearchCriteria; quote: Quote | null; title?: string }) {
  const { t, bi, money, locale } = useText();
  const heading = title ?? t("Booking Summary", "ملخص الحجز");
  return (
    <section className={`${styles.card} ${styles.summaryCard}`} aria-label={heading} data-price-summary>
      <h2>{heading}</h2>
      <VehicleRow vehicle={vehicle} />
      <ul className={styles.tripList}>
        <li><Icon name="pin" aria-hidden="true" /><span>{t("Pick-up", "الاستلام")}: <bdi>{criteria.pickup.label}</bdi></span></li>
        {criteria.dropoff?.label && <li><Icon name="pin" aria-hidden="true" /><span>{t("Drop-off", "التوصيل")}: <bdi>{criteria.dropoff.label}</bdi></span></li>}
        <li><Icon name="calendar" aria-hidden="true" /><span>{dateLabel(criteria.date, criteria.time, locale)}</span></li>
      </ul>
      {quote && <>
        <dl className={styles.dl}>{quote.lines.map((line) => <div key={line.label.en}><dt>{bi(line.label)}</dt><dd className={styles.money}>{money(line.amount, quote.currency)}</dd></div>)}</dl>
        <dl className={styles.totalBox}><div><dt>{t("Total (customer price)", "الإجمالي (سعر العميل)")}</dt><dd data-total-price>{money(quote.total, quote.currency)}</dd></div></dl>
        <p className={styles.muted} data-simulated>{t(`Simulated price in ${quote.currency}. No currency conversion is applied.`, `سعر تجريبي بعملة ${quote.currency} دون تحويل عملات.`)}</p>
      </>}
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

/** Transportation > Chauffeur Services > Book Your Car. */
export const flowTrail = (t: (en: string, ar: string) => string) => [
  { to: "/transportation", label: t("Transportation", "خدمات النقل") },
  { to: "/transportation/chauffeur", label: t("Chauffeur Services", "خدمات السائق الخاص") },
  { to: "/transportation/with-driver", label: t("Book Your Car", "احجز سيارتك") },
];
export const FLOW_START = "/transportation/with-driver";

export function BackToSearch() { const { t } = useLocale(); return <Link className="button button--outline" to="/transportation/with-driver/search">{t("Check other vehicles", "تحقق من سيارات أخرى")}</Link>; }
