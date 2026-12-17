import { TransportReveal, tmItem } from "../transport-reveal";
import "../transport-motion.css";
import { useEffect, useId, useMemo, useState } from "react";
import { Link, Navigate, useLocation, useNavigate, useParams } from "react-router-dom";
import { Icon, type IconName } from "@/components/ui/icon";
import { ResponsiveImage } from "@/components/ui/responsive-image";
import { vehicles as inventory, tripPolicy } from "./mock-data";
import { getCarRentalService } from "./service";
import { carDemo, useCarDemo } from "./store";
import { BackToSearch, categoryName, dateLabel, Dl, Facts, FeatureIcon, featureMeta, FlowHero, FLOW_START, flowTrail, PolicyBox, Shell, serviceMeta, SimulatedNote, Stepper, styles, tripRows, useText, VehicleMedia } from "./ui";
import { applyPackage, isPackageService, packageList, packageOf, transferPackage, type PackageId } from "./packages";
import { type Quote, type Vehicle, type VehicleCategory, type VehicleFeature, type VehicleResult } from "./types";

/* ---------- 1 is the Transportation page (landing.tsx). 2. Results ---------- */
type Sort = "price_asc" | "price_desc" | "seats_desc";
interface Filters { categories: VehicleCategory[]; seats: number; bags: number; maxPrice: number | null; priceCurrency?: string; features: VehicleFeature[] }
const noFilters: Filters = { categories: [], seats: 0, bags: 0, maxPrice: null, features: [] };
const toggle = <T,>(list: T[], value: T) => (list.includes(value) ? list.filter((item) => item !== value) : [...list, value]);

export function applyFilters(results: VehicleResult[], f: Filters, sort: Sort): VehicleResult[] {
  const out = results.filter(({ vehicle, quote }) =>
    (!f.categories.length || f.categories.includes(vehicle.category)) && vehicle.seats >= f.seats && vehicle.bags >= f.bags &&
    (f.maxPrice === null || f.priceCurrency !== quote.currency || quote.total <= f.maxPrice) && f.features.every((feature) => vehicle.features.includes(feature)));
  return out.sort((a, b) => (sort === "price_asc" ? a.quote.total - b.quote.total : sort === "price_desc" ? b.quote.total - a.quote.total : b.vehicle.seats - a.vehicle.seats));
}

export function CarWithDriverResults() {
  const { t, bi, money, locale, currency } = useText();
  const navigate = useNavigate();
  const { criteria } = useCarDemo();
  const [result, setResult] = useState<{ key: string; results?: VehicleResult[] } | null>(null);
  const [attempt, setAttempt] = useState(0);
  const preset = (useLocation().state as { category?: VehicleCategory | "" } | null)?.category;
  const [filters, setFilters] = useState<Filters>(() => (preset ? { ...noFilters, categories: [preset] } : noFilters));
  const [view, setView] = useState<"list" | "grid">("list");
  const [sort, setSort] = useState<Sort>("price_asc");
  const [open, setOpen] = useState(false);
  const ids = useId();
  const key = criteria ? JSON.stringify(criteria) : "";
  // A reply only counts for the search (and retry) it was made for; anything else is still loading.
  const requestKey = `${key}#${currency}#${attempt}`;
  useEffect(() => {
    if (!criteria) return;
    const controller = new AbortController();
    getCarRentalService().searchVehicles(criteria, currency, controller.signal)
      .then((results) => { if (!controller.signal.aborted) setResult({ key: requestKey, results }); })
      .catch((error: unknown) => { if (!controller.signal.aborted && !(error instanceof DOMException)) setResult({ key: requestKey }); });
    return () => controller.abort();
    // The criteria object is compared by value through `requestKey`.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [requestKey]);
  const state: { status: "loading" } | { status: "error" } | { status: "done"; results: VehicleResult[] } =
    !result || result.key !== requestKey ? { status: "loading" } : result.results ? { status: "done", results: result.results } : { status: "error" };
  const all = useMemo(() => (result && result.key === requestKey && result.results ? result.results : []), [result, requestKey]);
  const shown = useMemo(() => applyFilters(all, filters, sort), [all, filters, sort]);
  if (!criteria) return <Navigate to={FLOW_START} replace />;
  const prices = all.map((item) => item.quote.total);
  const maxAll = prices.length ? Math.max(...prices) : 0;
  const minAll = prices.length ? Math.min(...prices) : 0;
  const cats = [...new Set(all.map((item) => item.vehicle.category))];
  const feats = [...new Set(all.flatMap((item) => item.vehicle.features))];
  const info = packageList.find((item) => item.id === packageOf(criteria)) ?? transferPackage;
  const cells: [IconName, string, string][] = [
    ["pin", t("Pick-up", "الاستلام"), criteria.pickup.label],
    ...(criteria.dropoff?.label ? [["pin", t("Drop-off", "التوصيل"), criteria.dropoff.label] as [IconName, string, string]] : []),
    [serviceMeta[criteria.service].icon, t("Service", "الخدمة"), t(serviceMeta[criteria.service].en, serviceMeta[criteria.service].ar)],
    ["calendar", t("Pick-up date & time", "تاريخ ووقت الاستلام"), dateLabel(criteria.date, criteria.time, locale)],
    ["users", t("Passengers / bags", "الركاب / الحقائب"), `${criteria.passengers} / ${criteria.luggage}`],
  ];
  const maxPrice = filters.priceCurrency === currency ? filters.maxPrice ?? maxAll : maxAll;
  return (
    <Shell title={t("Available Cars", "السيارات المتاحة")} hero={<FlowHero title={t("Available Cars", "السيارات المتاحة")} text={t("Browse and choose the car for your chauffeur-driven trip.", "تصفح واختر سيارة رحلتك مع السائق.")} parents={flowTrail(t).slice(2)} />}>
      <div className={`${styles.summaryBar} ${styles.overlap}`} data-search-summary>
        {cells.map(([icon, label, value]) => <span key={label} className={styles.cell}><Icon name={icon} aria-hidden="true" /><span><small>{label}</small><bdi>{value}</bdi></span></span>)}
        <Link to={FLOW_START} className="button button--primary"><Icon name="pencil" aria-hidden="true" />{t("Modify Search", "تعديل البحث")}</Link>
      </div>
      <div className={styles.resultsLayout}>
        <div className={`${styles.card} ${styles.filters}`} data-open={open} id={`${ids}-filters`} role="group" aria-label={t("Filters", "التصفية")}>
          <div className={styles.filtersHead}><h2>{t("Filters", "التصفية")}</h2><button type="button" className={styles.linkButton} onClick={() => setFilters(noFilters)}>{t("Reset all", "إعادة ضبط الكل")}</button></div>
          {maxAll > minAll && (
            <details className={styles.filterGroup} open><summary>{t("Price range", "نطاق السعر")}</summary>
              <div className={styles.range}>
                <input type="range" min={minAll} max={maxAll} step={1} value={maxPrice} onChange={(event) => setFilters({ ...filters, priceCurrency: currency, maxPrice: Number(event.target.value) >= maxAll ? null : Number(event.target.value) })} aria-label={t("Maximum price", "أقصى سعر")} aria-valuetext={money(maxPrice, currency)} />
                <div className={styles.rangeValue}><span>{money(minAll, currency)}</span><span>{money(maxPrice, currency)}</span></div>
              </div>
            </details>
          )}
          <details className={styles.filterGroup} open><summary>{t("Vehicle category", "فئة السيارة")}</summary>
            <label className={styles.check}><input type="checkbox" checked={!filters.categories.length} onChange={() => setFilters({ ...filters, categories: [] })} />{t("All categories", "كل الفئات")}</label>
            {cats.map((cat) => <label key={cat} className={styles.check}><input type="checkbox" checked={filters.categories.includes(cat)} onChange={() => setFilters({ ...filters, categories: toggle(filters.categories, cat) })} />{bi(categoryName[cat])} ({all.filter((item) => item.vehicle.category === cat).length})</label>)}
          </details>
          <details className={styles.filterGroup} open><summary>{t("Seats and luggage", "المقاعد والحقائب")}</summary>
            <label className={styles.field}>{t("Minimum passengers", "الحد الأدنى للركاب")}
              <select value={filters.seats} onChange={(event) => setFilters({ ...filters, seats: Number(event.target.value) })}>{[0, 3, 5, 7, 8, 16].map((n) => <option key={n} value={n}>{n === 0 ? t("Any", "أي عدد") : `${n}+`}</option>)}</select></label>
            <label className={styles.field}>{t("Minimum luggage", "الحد الأدنى للحقائب")}
              <select value={filters.bags} onChange={(event) => setFilters({ ...filters, bags: Number(event.target.value) })}>{[0, 2, 4, 5, 8, 10].map((n) => <option key={n} value={n}>{n === 0 ? t("Any", "أي عدد") : `${n}+`}</option>)}</select></label>
          </details>
          <details className={styles.filterGroup} open><summary>{t("Features", "المزايا")}</summary>
            {feats.map((feature) => <label key={feature} className={styles.check}><input type="checkbox" checked={filters.features.includes(feature)} onChange={() => setFilters({ ...filters, features: toggle(filters.features, feature) })} /><FeatureIcon feature={feature} />{t(featureMeta[feature].en, featureMeta[feature].ar)}</label>)}
          </details>
        </div>
        <div className={styles.stack}>
          <div className={styles.toolbar}>
            <h2 role="status" data-results-count>{state.status === "done" ? t(`${shown.length} Cars Found`, `${shown.length} سيارات متاحة`) : t("Searching…", "جارٍ البحث…")}</h2>
            <button type="button" className={`button button--outline ${styles.filterToggle}`} aria-expanded={open} aria-controls={`${ids}-filters`} onClick={() => setOpen(!open)}>{t("Filters", "التصفية")}</button>
            <div className={styles.toolbarEnd}>
              <label className={styles.sort}>{t("Sort by", "ترتيب حسب")}
                <select value={sort} onChange={(event) => setSort(event.target.value as Sort)}>
                  <option value="price_asc">{t("Price: low to high", "السعر: من الأقل")}</option><option value="price_desc">{t("Price: high to low", "السعر: من الأعلى")}</option><option value="seats_desc">{t("Capacity: largest", "السعة: الأكبر")}</option>
                </select></label>
              <div className={styles.viewToggle} role="group" aria-label={t("View", "العرض")}>
                <button type="button" aria-pressed={view === "grid"} aria-label={t("Grid view", "عرض شبكي")} onClick={() => setView("grid")}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h6v6h-6z" /></svg></button>
                <button type="button" aria-pressed={view === "list"} aria-label={t("List view", "عرض قائمة")} onClick={() => setView("list")}><Icon name="menu" aria-hidden="true" /></button>
              </div>
            </div>
          </div>
          {state.status === "loading" && <div aria-busy="true" className={styles.stack} data-state="loading"><div className={styles.skeleton} /><div className={styles.skeleton} /></div>}
          {state.status === "error" && <div className={styles.state} role="alert" data-state="error"><strong>{t("Vehicles couldn't be loaded", "تعذر تحميل السيارات")}</strong><span>{t("Please try again.", "يرجى المحاولة مرة أخرى.")}</span><button type="button" className="button button--primary" onClick={() => setAttempt(attempt + 1)}>{t("Try again", "حاول مرة أخرى")}</button></div>}
          {state.status === "done" && shown.length === 0 && <div className={styles.state} data-state="empty"><strong>{t("No vehicles match", "لا توجد سيارات مطابقة")}</strong><span>{all.length ? t("Relax a filter, or change the search.", "خفف إحدى التصفيات أو غيّر البحث.") : t("No vehicle fits this number of passengers and bags. Edit the search.", "لا توجد سيارة تناسب هذا العدد من الركاب والحقائب. عدّل البحث.")}</span>{all.length > 0 && <button type="button" className="button button--outline" onClick={() => setFilters(noFilters)}>{t("Reset all", "إعادة ضبط الكل")}</button>}</div>}
          {state.status === "done" && shown.length > 0 && (
            <TransportReveal>
            <ul className={styles.results} data-view={view}>
              {shown.map(({ vehicle, quote }, position) => (
                <li key={vehicle.id} className={styles.vehicle} data-vehicle-card={vehicle.id} {...tmItem(position)}>
                  <VehicleMedia vehicle={vehicle} />
                  <div className={styles.vehicleBody}>
                    <h3>{bi(vehicle.name)}</h3>
                    <p>{bi(categoryName[vehicle.category])}{vehicle.specs.year ? ` | ${vehicle.specs.year}` : ""}</p>
                    <Facts vehicle={vehicle} />
                    {vehicle.rating && <span className={styles.rating}><Icon name="star" aria-hidden="true" />{vehicle.rating.score} <span className={styles.muted}>({vehicle.rating.count})</span></span>}
                    <ul className={styles.chips}>{vehicle.features.map((feature) => <li key={feature}><FeatureIcon feature={feature} />{t(featureMeta[feature].en, featureMeta[feature].ar)}</li>)}</ul>
                    <ul className={styles.assurances}>
                      <li><Icon name="check" aria-hidden="true" />{t("Free cancellation up to 24 hours before pick-up", "إلغاء مجاني حتى 24 ساعة قبل الاستلام")}</li>
                      <li><Icon name="shield" aria-hidden="true" />{t("Professional chauffeur included", "سائق محترف مشمول")}</li>
                    </ul>
                  </div>
                  <div className={styles.priceBlock}>
                    <div className={styles.price}><small>{t("Customer price", "سعر العميل")}</small><strong>{money(quote.total, quote.currency)}</strong><small>{bi(info.name)}</small></div>
                    <button type="button" className="button button--primary" onClick={() => { carDemo.selectVehicle(vehicle.id); navigate(`/transportation/with-driver/vehicles/${vehicle.id}`); }}>{t("Select Car", "اختيار السيارة")}<Icon name="arrowRight" className={styles.flip} aria-hidden="true" /></button>
                  </div>
                </li>
              ))}
            </ul>
            </TransportReveal>
          )}
        </div>
      </div>
    </Shell>
  );
}

/* ---------- 3. Vehicle details and package ---------- */
/** Choosing a package changes the trip's service and duration, so the price and the summary follow it. */
function PackagePicker({ criteria }: { criteria: NonNullable<ReturnType<typeof useCarDemo>["criteria"]> }) {
  const { t, bi } = useText();
  const group = useId();
  const current = packageOf(criteria);
  const selectable = isPackageService(criteria);
  const info = packageList.find((item) => item.id === current) ?? transferPackage;
  const duration = criteria.service === "hourly" ? (current === "extended" ? t("12 hours", "12 ساعة") : t(`${criteria.hours} hours`, `${criteria.hours} ساعات`)) : bi(info.duration);
  const options = selectable ? packageList : [transferPackage];
  return (
    <section className={styles.card} aria-label={t("Package", "الباقة")} data-package-picker>
      <fieldset className={styles.packageList}>
        <legend>{t("Select your package", "اختر باقتك")}</legend>
        {options.map((option) => option.bookable ? (
          // The control is nested in its label; the title and the note are nested elements.
          // eslint-disable-next-line jsx-a11y/label-has-associated-control
          <label key={option.id} className={styles.package}>
            <input type="radio" name={group} checked={current === option.id} onChange={() => carDemo.setCriteria(applyPackage(criteria, option.id as PackageId))} data-package-option={option.id} />
            <span><strong>{bi(option.name)}</strong><small>{bi(option.duration)}</small></span>
          </label>
        ) : (
          <div key={option.id} className={styles.package} data-package-enquiry={option.id}>
            <span><strong>{bi(option.name)}</strong><small>{bi(option.duration)}</small></span>
            <Link to="/contact?subject=car-with-driver">{t("Request a quote", "اطلب عرض سعر")}</Link>
          </div>
        ))}
      </fieldset>
      <h3>{t("Package details", "تفاصيل الباقة")}</h3>
      <Dl rows={[[t("Package", "الباقة"), bi(info.name)], [t("Duration", "المدة"), duration]]} />
      <p className={styles.muted} data-package-terms data-simulated>{t("Included mileage, extra hour, extra kilometre and waiting charges are not specified in this simulated tariff. Our team confirms them with the supplier.", "الكيلومترات المشمولة وساعة الإضافة والكيلومتر الإضافي ورسوم الانتظار غير محددة في هذه التعريفة التجريبية. يؤكدها فريقنا مع المورد.")}</p>
    </section>
  );
}


type Tab = "policy" | "inclusions" | "cancellation" | "reviews";
export function CarWithDriverDetails() {
  const { t, bi, money, locale, currency } = useText();
  const { id = "" } = useParams();
  const navigate = useNavigate();
  const { criteria } = useCarDemo();
  const vehicle: Vehicle | undefined = inventory.find((item) => item.id === id);
  const [quote, setQuote] = useState<Quote | null>(null);
  const [similar, setSimilar] = useState<VehicleResult[]>([]);
  const [image, setImage] = useState(0);
  const [tab, setTab] = useState<Tab>("policy");
  useEffect(() => {
    if (!criteria || !vehicle) return;
    const service = getCarRentalService();
    let live = true;
    void service.quote(vehicle.id, criteria, currency).then((value) => { if (live) setQuote(value); });
    void service.similarVehicles(vehicle.id, criteria, currency).then((value) => { if (live) setSimilar(value); });
    return () => { live = false; };
  }, [criteria, vehicle, currency]);
  if (!criteria) return <Navigate to={FLOW_START} replace />;
  if (!vehicle) return <Shell title={t("Vehicle not found", "السيارة غير موجودة")}><div className={styles.state} role="alert"><strong>{t("This vehicle isn't available", "هذه السيارة غير متاحة")}</strong><BackToSearch /></div></Shell>;
  const count = Math.max(vehicle.images.length, 1);
  const tabs: [Tab, IconName, string][] = [["policy", "document", t("Trip Conditions", "شروط الرحلة")], ...(vehicle.inclusions ? [["inclusions", "check", t("Inclusions", "ما تشمله")] as [Tab, IconName, string]] : []), ["cancellation", "calendar", t("Cancellation Policy", "سياسة الإلغاء")], ...(vehicle.reviews?.length ? [["reviews", "star", t("Reviews", "التقييمات")] as [Tab, IconName, string]] : [])];
  const tabKeys = tabs.map(([key]) => key);
  const transmission = vehicle.transmission === "automatic" ? t("Automatic", "أوتوماتيك") : t("Manual", "عادي");
  const specs: [IconName, string, string][] = [
    ["car", t("Class", "الفئة"), bi(vehicle.specs.model)],
    ...(vehicle.specs.fuel ? [["wheel", t("Fuel type", "نوع الوقود"), bi(vehicle.specs.fuel)] as [IconName, string, string]] : []),
    ...(vehicle.specs.doors ? [["armchair", t("Doors", "الأبواب"), String(vehicle.specs.doors)] as [IconName, string, string]] : []),
    ["users", t("Seats", "المقاعد"), t(`${vehicle.seats} + Driver`, `${vehicle.seats} + السائق`)],
  ];
  return (
    <Shell title={bi(vehicle.name)} hero={<FlowHero title={t("Car Details", "تفاصيل السيارة")} text={t("Review the car, the package and the total price before booking.", "راجع السيارة والباقة والسعر الإجمالي قبل الحجز.")} parents={[...flowTrail(t).slice(2), { to: "/transportation/with-driver/search", label: t("Available Cars", "السيارات المتاحة") }]} />}>
      <div className={styles.overlap}><Stepper current={1} /></div>
      <div className={styles.detailGrid}>
        <div className={styles.gallery} data-gallery>
          <div className={styles.galleryMain}>
            <VehicleMedia vehicle={vehicle} index={image} eager sizes="(max-width: 899px) 92vw, 600px" />
            <span className={styles.classBadge}><Icon name="star" aria-hidden="true" />{bi(categoryName[vehicle.category])}</span>
            {count > 1 && <>
              <button type="button" className={styles.galleryNav} data-side="prev" aria-label={t("Previous photo", "الصورة السابقة")} onClick={() => setImage((image - 1 + count) % count)}><Icon name="back" aria-hidden="true" /></button>
              <button type="button" className={styles.galleryNav} data-side="next" aria-label={t("Next photo", "الصورة التالية")} onClick={() => setImage((image + 1) % count)}><Icon name="chevronEnd" aria-hidden="true" /></button>
              <span className={styles.galleryCount} aria-live="polite">{image + 1} / {count}</span>
            </>}
          </div>
          {vehicle.images.length > 1 && <ul className={styles.thumbs}>{vehicle.images.map((src, index) => <li key={src}><button type="button" aria-pressed={index === image} aria-label={t(`Photo ${index + 1}`, `الصورة ${index + 1}`)} onClick={() => setImage(index)}><ResponsiveImage src={src} alt="" width={160} height={107} sizes="110px" /></button></li>)}</ul>}
        </div>
        <div className={styles.info}>
          <div className={styles.detailTitle}><h2>{bi(vehicle.name)}</h2><p>{vehicle.specs.year ? `${vehicle.specs.year} | ` : ""}{bi(categoryName[vehicle.category])}</p></div>
          {vehicle.rating && <span className={styles.rating} data-rating><Icon name="star" aria-hidden="true" />{vehicle.rating.score} <span className={styles.muted}>({t(`${vehicle.rating.count} reviews`, `${vehicle.rating.count} تقييمًا`)})</span></span>}
          <p>{bi(vehicle.overview)}</p>
          <ul className={styles.iconFacts}>
            <li><Icon name="users" aria-hidden="true" />{t(`Up to ${vehicle.seats} passengers`, `حتى ${vehicle.seats} ركاب`)}</li>
            <li><Icon name="luggage" aria-hidden="true" />{t(`${vehicle.bags} bags`, `${vehicle.bags} حقائب`)}</li>
            {vehicle.features.slice(0, 2).map((feature) => <li key={feature}><FeatureIcon feature={feature} />{t(featureMeta[feature].en, featureMeta[feature].ar)}</li>)}
            <li><Icon name="gear" aria-hidden="true" />{transmission}</li>
          </ul>
          {vehicle.features.length > 2 && <ul className={styles.chips} aria-label={t("Key features", "المزايا الرئيسية")}>{vehicle.features.slice(2).map((feature) => <li key={feature}>{t(featureMeta[feature].en, featureMeta[feature].ar)}</li>)}</ul>}
          <h3 className={styles.subHeading}>{t("Vehicle Specifications", "مواصفات السيارة")}</h3>
          <dl className={styles.specTiles}>{specs.map(([icon, label, value]) => <div key={label}><Icon name={icon} aria-hidden="true" /><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
        </div>
        <div className={styles.packageArea}><PackagePicker criteria={criteria} /></div>
        <section className={`${styles.card} ${styles.summaryCard} ${styles.rentalSummary}`} aria-label={t("Rental Summary", "ملخص الحجز")}>
          <h2>{t("Rental Summary", "ملخص الحجز")}</h2>
          <Dl rows={tripRows(criteria, t, locale)} />
          {quote && <dl className={styles.totalBox}><div><dt>{t("Total price (customer price)", "السعر الإجمالي (سعر العميل)")}</dt><dd data-total-price>{money(quote.total, quote.currency)}</dd></div></dl>}
          <SimulatedNote>{t(`Prices here are simulated and are not supplier prices. They are shown in ${currency}. No currency conversion is applied.`, `الأسعار هنا تجريبية وليست أسعار الموردين، وتُعرض بعملة ${currency} دون تحويل عملات.`)}</SimulatedNote>
          <button type="button" className="button button--primary" disabled={!quote} onClick={() => { carDemo.selectVehicle(vehicle.id); navigate("/transportation/with-driver/booking"); }}>{t("Continue to Trip Details", "المتابعة إلى تفاصيل الرحلة")}<Icon name="arrowRight" className={styles.flip} aria-hidden="true" /></button>
          <BackToSearch />
        </section>
      </div>
      <section className={styles.card}>
        <div className={styles.tabs} role="tablist" aria-label={t("Vehicle information", "معلومات السيارة")}>
          {tabs.map(([key, icon, label]) => <button key={key} id={`tab-${key}`} type="button" role="tab" className={styles.tab} aria-selected={tab === key} aria-controls={`panel-${key}`} tabIndex={tab === key ? 0 : -1}
            onClick={() => setTab(key)} onKeyDown={(event) => { const dir = event.key === "ArrowRight" ? 1 : event.key === "ArrowLeft" ? -1 : 0; if (!dir) return; event.preventDefault(); const next = tabKeys[(tabKeys.indexOf(key) + dir * (locale === "ar" ? -1 : 1) + tabKeys.length) % tabKeys.length]; setTab(next); document.getElementById(`tab-${next}`)?.focus(); }}><Icon name={icon} aria-hidden="true" />{label}</button>)}
        </div>
        {tabKeys.map((key) => (
          <div key={key} role="tabpanel" id={`panel-${key}`} aria-labelledby={`tab-${key}`} className={styles.panel} tabIndex={0} hidden={tab !== key}>
            {key === "policy" && <div className={styles.conditions}>
              <ul className={styles.checkList}>{tripPolicy.map((item) => <li key={item.en}><Icon name="check" aria-hidden="true" />{bi(item)}</li>)}</ul>
              <div className={styles.important}><h3><Icon name="info" aria-hidden="true" />{t("Important Information", "معلومات مهمة")}</h3><p>{t("The car comes with a professional chauffeur. No driving licence or deposit is needed from you.", "السيارة مع سائق محترف. لا تحتاج إلى رخصة قيادة أو تأمين مسترد.")}</p></div>
            </div>}
            {key === "inclusions" && <ul className={styles.checkList} aria-label={t("Service inclusions", "ما تشمله الخدمة")} data-inclusions>{vehicle.inclusions!.map((item) => <li key={item.en}><Icon name="check" aria-hidden="true" />{bi(item)}</li>)}</ul>}
            {key === "cancellation" && <PolicyBox />}
            {key === "reviews" && vehicle.reviews?.map((review, index) => <div key={index} className={styles.review}><span className={styles.rating}><Icon name="star" aria-hidden="true" />{review.score}</span><p>{bi(review.text)}</p><small className={styles.muted}>{review.author}</small></div>)}
          </div>
        ))}
      </section>
      {similar.length > 0 && (
        <section className={styles.stack} aria-labelledby="similar-title">
          <div className={styles.barHead}><div><h2 id="similar-title">{t("Similar vehicles", "سيارات مشابهة")}</h2></div></div>
          <ul className={styles.similar}>
            {similar.map(({ vehicle: other, quote: q }) => <li key={other.id}><Link className={styles.similarCard} to={`/transportation/with-driver/vehicles/${other.id}`} onClick={() => carDemo.selectVehicle(other.id)}><VehicleMedia vehicle={other} sizes="(max-width: 599px) 92vw, 260px" /><h3>{bi(other.name)}</h3><Facts vehicle={other} /><span className={styles.money}>{money(q.total, q.currency)}</span></Link></li>)}
          </ul>
        </section>
      )}
    </Shell>
  );
}
