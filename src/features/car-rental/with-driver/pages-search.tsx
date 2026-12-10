import { useEffect, useId, useMemo, useState } from "react";
import { Link, Navigate, useNavigate, useParams } from "react-router-dom";
import { Icon } from "@/components/ui/icon";
import { ResponsiveImage } from "@/components/ui/responsive-image";
import { vehicles as inventory, tripPolicy } from "./mock-data";
import { getCarRentalService } from "./service";
import { carDemo, useCarDemo } from "./store";
import { SearchForm } from "./search-form";
import { BackToSearch, categoryName, Dl, Notice, Facts, featureMeta, PolicyBox, Shell, serviceMeta, styles, tripRows, useText, VehicleMedia } from "./ui";
import { emptyCriteria } from "./validation";
import { serviceTypes, type Quote, type SearchCriteria, type Vehicle, type VehicleCategory, type VehicleFeature, type VehicleResult } from "./types";

/* ---------- 1. Landing ---------- */
export function CarWithDriverLanding() {
  const { t, bi } = useText();
  const navigate = useNavigate();
  const { criteria } = useCarDemo();
  const [seed, setSeed] = useState(() => criteria ?? emptyCriteria());
  const [formKey, setFormKey] = useState(0);
  const pick = (service: SearchCriteria["service"]) => { setSeed((current) => ({ ...current, service })); setFormKey((key) => key + 1); document.getElementById("car-search")?.scrollIntoView({ block: "start" }); };
  const categories = ["economy", "luxury", "suv", "van", "minibus"] as const satisfies readonly VehicleCategory[];
  return (
    <Shell title={t("Car with driver", "سيارة مع سائق")}>
      <section className={styles.hero} aria-labelledby="cwd-title">
        <ResponsiveImage src="/images/rental/hero-open-road.jpg" alt="" width={1600} height={900} sizes="100vw" eager />
        <div className={styles.heroCopy}>
          <span className={styles.kicker}>{t("ROYAL VACATION · CAR WITH DRIVER", "رويال فاكيشن · سيارة مع سائق")}</span>
          <h1 id="cwd-title">{t("A professional driver for every journey", "سائق محترف لكل رحلة")}</h1>
          <p>{t("Hourly rental, full days, point-to-point, airport and intercity transfers. Choose the service, the trip and the vehicle.", "تأجير بالساعة، ويوم كامل، ونقل بين نقطتين، وانتقالات المطار والمدن. اختر الخدمة والرحلة والسيارة.")}</p>
          <ul className={styles.trust}>
            <li><Icon name="shield" aria-hidden="true" />{t("Free cancellation policy", "سياسة إلغاء مجانية")}</li>
            <li><Icon name="user" aria-hidden="true" />{t("Professional drivers", "سائقون محترفون")}</li>
            <li><Icon name="headset" aria-hidden="true" />{t("Support", "الدعم")}</li>
          </ul>
        </div>
      </section>
      <div id="car-search" tabIndex={-1}><SearchForm key={formKey} initial={seed} onSearch={(next) => { carDemo.setCriteria(next); navigate("/car-rental/search"); }} /></div>
      <section aria-labelledby="cwd-services" className={styles.stack}>
        <div className={styles.sectionHead}><h2 id="cwd-services">{t("Our services", "خدماتنا")}</h2></div>
        <ul className={styles.serviceCards}>
          {serviceTypes.map((service) => { const m = serviceMeta[service]; return (
            <li key={service}><button type="button" className={styles.serviceCard} onClick={() => pick(service)}><Icon name={m.icon} aria-hidden="true" /><strong>{t(m.en, m.ar)}</strong><small>{t(m.descEn, m.descAr)}</small></button></li>
          ); })}
        </ul>
      </section>
      <section aria-labelledby="cwd-cats" className={styles.stack}>
        <div className={styles.sectionHead}><h2 id="cwd-cats">{t("Vehicle categories", "فئات السيارات")}</h2></div>
        <ul className={styles.categories}>
          {categories.map((id) => (
            <li key={id} className={styles.category}>
              <div className={styles.media}><ResponsiveImage src={`/images/rental/categories/${id}.webp`} alt="" width={1200} height={800} sizes="(max-width: 599px) 44vw, (max-width: 1199px) 30vw, 220px" /></div>
              <strong>{bi(categoryName[id])}</strong>
            </li>
          ))}
        </ul>
        <p className={styles.muted}>{t("Images are representative. The vehicle model may differ.", "الصور للتوضيح فقط، وقد يختلف طراز السيارة.")}</p>
      </section>
      <section aria-labelledby="cwd-partner" className={styles.partner}>
        <Icon name="car" aria-hidden="true" />
        <div>
          <h2 id="cwd-partner">{t("Have a car? Become a transport partner", "لديك سيارة؟ كن شريك نقل")}</h2>
          <p>{t("List your vehicle and offer trips with a driver.", "أضف سيارتك وقدّم رحلات مع سائق.")}</p>
        </div>
        <Link className="button button--primary" to="/car-rental/list-your-car">{t("List your car", "أضف سيارتك")}</Link>
      </section>
    </Shell>
  );
}

/* ---------- 2. Results ---------- */
type Sort = "price_asc" | "price_desc" | "seats_desc";
interface Filters { categories: VehicleCategory[]; seats: number; bags: number; maxPrice: number | null; features: VehicleFeature[] }
const noFilters: Filters = { categories: [], seats: 0, bags: 0, maxPrice: null, features: [] };
const toggle = <T,>(list: T[], value: T) => (list.includes(value) ? list.filter((item) => item !== value) : [...list, value]);

export function applyFilters(results: VehicleResult[], f: Filters, sort: Sort): VehicleResult[] {
  const out = results.filter(({ vehicle, quote }) =>
    (!f.categories.length || f.categories.includes(vehicle.category)) && vehicle.seats >= f.seats && vehicle.bags >= f.bags &&
    (f.maxPrice === null || quote.totalCents <= f.maxPrice) && f.features.every((feature) => vehicle.features.includes(feature)));
  return out.sort((a, b) => (sort === "price_asc" ? a.quote.totalCents - b.quote.totalCents : sort === "price_desc" ? b.quote.totalCents - a.quote.totalCents : b.vehicle.seats - a.vehicle.seats));
}

export function CarWithDriverResults() {
  const { t, bi, money, locale } = useText();
  const navigate = useNavigate();
  const { criteria } = useCarDemo();
  const [result, setResult] = useState<{ key: string; results?: VehicleResult[] } | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [filters, setFilters] = useState<Filters>(noFilters);
  const [sort, setSort] = useState<Sort>("price_asc");
  const [open, setOpen] = useState(false);
  const ids = useId();
  const key = criteria ? JSON.stringify(criteria) : "";
  // A reply only counts for the search (and retry) it was made for; anything else is still loading.
  const requestKey = `${key}#${attempt}`;
  useEffect(() => {
    if (!criteria) return;
    const controller = new AbortController();
    getCarRentalService().searchVehicles(criteria, controller.signal)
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
  if (!criteria) return <Navigate to="/car-rental" replace />;
  const prices = all.map((item) => item.quote.totalCents);
  const maxAll = prices.length ? Math.max(...prices) : 0;
  const minAll = prices.length ? Math.min(...prices) : 0;
  const cats = [...new Set(all.map((item) => item.vehicle.category))];
  const feats = [...new Set(all.flatMap((item) => item.vehicle.features))];
  const summary = tripRows(criteria, t, locale);
  const pickSummary = [summary[0][1], summary.find(([label]) => label === t("Date & time", "التاريخ والوقت"))?.[1], (criteria.passengers === 1 ? t("1 passenger", "راكب واحد") : t(`${criteria.passengers} passengers`, `${criteria.passengers} ركاب`)), t(`${criteria.luggage} bags`, `${criteria.luggage} حقائب`)];
  return (
    <Shell title={t("Available vehicles", "السيارات المتاحة")} trail={[{ to: "/car-rental", label: t("Car with driver", "سيارة مع سائق") }]}>
      <Notice />
      <div className={styles.head}><h1>{t("Available vehicles", "السيارات المتاحة")}</h1></div>
      <div className={styles.summaryBar} data-search-summary>
        <span><Icon name={serviceMeta[criteria.service].icon} aria-hidden="true" />{pickSummary[0]}</span>
        <span><Icon name="pin" aria-hidden="true" /><bdi>{criteria.pickup.label}</bdi>{criteria.dropoff?.label && <> → <bdi>{criteria.dropoff.label}</bdi></>}</span>
        <span><Icon name="calendar" aria-hidden="true" />{pickSummary[1]}</span>
        <span><Icon name="users" aria-hidden="true" />{pickSummary[2]} · {pickSummary[3]}</span>
        <Link to="/car-rental" className="button button--outline"><Icon name="pencil" aria-hidden="true" />{t("Edit search", "تعديل البحث")}</Link>
      </div>
      <div className={styles.resultsLayout}>
        <div className={styles.filters} data-open={open} id={`${ids}-filters`} role="group" aria-label={t("Filters", "التصفية")}>
          <fieldset className={styles.filterGroup}><legend>{t("Vehicle type", "نوع السيارة")}</legend>
            {cats.map((cat) => <label key={cat} className={styles.check}><input type="checkbox" checked={filters.categories.includes(cat)} onChange={() => setFilters({ ...filters, categories: toggle(filters.categories, cat) })} />{bi(categoryName[cat])}</label>)}
          </fieldset>
          <fieldset className={styles.filterGroup}><legend>{t("Capacity", "السعة")}</legend>
            <label className={styles.field}>{t("Minimum passengers", "الحد الأدنى للركاب")}
              <select value={filters.seats} onChange={(event) => setFilters({ ...filters, seats: Number(event.target.value) })}>{[0, 3, 5, 7, 8, 16].map((n) => <option key={n} value={n}>{n === 0 ? t("Any", "أي عدد") : `${n}+`}</option>)}</select></label>
            <label className={styles.field}>{t("Minimum luggage", "الحد الأدنى للحقائب")}
              <select value={filters.bags} onChange={(event) => setFilters({ ...filters, bags: Number(event.target.value) })}>{[0, 2, 4, 5, 8, 10].map((n) => <option key={n} value={n}>{n === 0 ? t("Any", "أي عدد") : `${n}+`}</option>)}</select></label>
          </fieldset>
          {maxAll > minAll && (
            <fieldset className={styles.filterGroup}><legend>{t("Price range", "نطاق السعر")}</legend>
              <div className={styles.range}>
                <input type="range" min={minAll} max={maxAll} step={100} value={filters.maxPrice ?? maxAll} onChange={(event) => setFilters({ ...filters, maxPrice: Number(event.target.value) >= maxAll ? null : Number(event.target.value) })} aria-label={t("Maximum price", "أقصى سعر")} aria-valuetext={money(filters.maxPrice ?? maxAll)} />
                <div className={styles.rangeValue}><span>{money(minAll)}</span><span>{money(filters.maxPrice ?? maxAll)}</span></div>
              </div>
            </fieldset>
          )}
          <fieldset className={styles.filterGroup}><legend>{t("Features", "المزايا")}</legend>
            {feats.map((feature) => <label key={feature} className={styles.check}><input type="checkbox" checked={filters.features.includes(feature)} onChange={() => setFilters({ ...filters, features: toggle(filters.features, feature) })} />{t(featureMeta[feature].en, featureMeta[feature].ar)}</label>)}
          </fieldset>
          <button type="button" className="button button--outline" onClick={() => setFilters(noFilters)}>{t("Reset filters", "إعادة ضبط التصفية")}</button>
        </div>
        <div className={styles.stack}>
          <div className={styles.toolbar}>
            <h2 role="status" data-results-count>{state.status === "done" ? t(`${shown.length} vehicles available`, `${shown.length} سيارات متاحة`) : t("Searching…", "جارٍ البحث…")}</h2>
            <button type="button" className={`button button--outline ${styles.filterToggle}`} aria-expanded={open} aria-controls={`${ids}-filters`} onClick={() => setOpen(!open)}>{t("Filters", "التصفية")}</button>
            <label className={styles.sort}>{t("Sort by", "ترتيب حسب")}
              <select value={sort} onChange={(event) => setSort(event.target.value as Sort)}>
                <option value="price_asc">{t("Price: low to high", "السعر: من الأقل")}</option><option value="price_desc">{t("Price: high to low", "السعر: من الأعلى")}</option><option value="seats_desc">{t("Capacity: largest", "السعة: الأكبر")}</option>
              </select></label>
          </div>
          {state.status === "loading" && <div aria-busy="true" className={styles.stack} data-state="loading"><div className={styles.skeleton} /><div className={styles.skeleton} /></div>}
          {state.status === "error" && <div className={styles.state} role="alert" data-state="error"><strong>{t("Vehicles couldn't be loaded", "تعذر تحميل السيارات")}</strong><span>{t("Please try again.", "يرجى المحاولة مرة أخرى.")}</span><button type="button" className="button button--primary" onClick={() => setAttempt(attempt + 1)}>{t("Try again", "حاول مرة أخرى")}</button></div>}
          {state.status === "done" && shown.length === 0 && <div className={styles.state} data-state="empty"><strong>{t("No vehicles match", "لا توجد سيارات مطابقة")}</strong><span>{all.length ? t("Relax a filter, or change the search.", "خفف إحدى التصفيات أو غيّر البحث.") : t("No vehicle fits this number of passengers and bags. Edit the search.", "لا توجد سيارة تناسب هذا العدد من الركاب والحقائب. عدّل البحث.")}</span>{all.length > 0 && <button type="button" className="button button--outline" onClick={() => setFilters(noFilters)}>{t("Reset filters", "إعادة ضبط التصفية")}</button>}</div>}
          {state.status === "done" && shown.length > 0 && (
            <ul className={styles.results}>
              {shown.map(({ vehicle, quote }) => (
                <li key={vehicle.id} className={styles.vehicle} data-vehicle-card={vehicle.id}>
                  <VehicleMedia vehicle={vehicle} />
                  <div className={styles.vehicleBody}>
                    <h3>{bi(vehicle.name)}</h3>
                    <p>{bi(categoryName[vehicle.category])}</p>
                    <Facts vehicle={vehicle} />
                    {vehicle.rating && <span className={styles.rating}><Icon name="star" aria-hidden="true" />{vehicle.rating.score} <span className={styles.muted}>({vehicle.rating.count})</span></span>}
                    <ul className={styles.chips}>{vehicle.features.map((feature) => <li key={feature}>{t(featureMeta[feature].en, featureMeta[feature].ar)}</li>)}</ul>
                  </div>
                  <div className={styles.priceBlock}>
                    <div className={styles.price}><small>{t("Customer price", "سعر العميل")}</small><strong>{money(quote.totalCents)}</strong></div>
                    <button type="button" className="button button--primary" onClick={() => { carDemo.selectVehicle(vehicle.id); navigate(`/car-rental/vehicles/${vehicle.id}`); }}>{t("Select vehicle", "اختيار السيارة")}</button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </Shell>
  );
}

/* ---------- 3. Vehicle details ---------- */
type Tab = "overview" | "specs" | "policy" | "reviews";
export function CarWithDriverDetails() {
  const { t, bi, money, locale } = useText();
  const { id = "" } = useParams();
  const navigate = useNavigate();
  const { criteria } = useCarDemo();
  const vehicle: Vehicle | undefined = inventory.find((item) => item.id === id);
  const [quote, setQuote] = useState<Quote | null>(null);
  const [similar, setSimilar] = useState<VehicleResult[]>([]);
  const [image, setImage] = useState(0);
  const [tab, setTab] = useState<Tab>("overview");
  useEffect(() => {
    if (!criteria || !vehicle) return;
    const service = getCarRentalService();
    let live = true;
    void service.quote(vehicle.id, criteria).then((value) => { if (live) setQuote(value); });
    void service.similarVehicles(vehicle.id, criteria).then((value) => { if (live) setSimilar(value); });
    return () => { live = false; };
  }, [criteria, vehicle]);
  if (!criteria) return <Navigate to="/car-rental" replace />;
  if (!vehicle) return <Shell title={t("Vehicle not found", "السيارة غير موجودة")}><div className={styles.state} role="alert"><strong>{t("This vehicle isn't available", "هذه السيارة غير متاحة")}</strong><BackToSearch /></div></Shell>;
  const count = Math.max(vehicle.images.length, 1);
  const tabs: [Tab, string][] = [["overview", t("Overview", "نظرة عامة")], ["specs", t("Specifications", "المواصفات")], ["policy", t("Trip policy", "سياسة الرحلة")], ...(vehicle.reviews?.length ? [["reviews", t("Reviews", "التقييمات")] as [Tab, string]] : [])];
  const tabKeys = tabs.map(([key]) => key);
  return (
    <Shell title={bi(vehicle.name)} trail={[{ to: "/car-rental", label: t("Car with driver", "سيارة مع سائق") }, { to: "/car-rental/search", label: t("Available vehicles", "السيارات المتاحة") }]}>
      <div className={styles.detailGrid}>
        <div className={styles.gallery} data-gallery>
          <div className={styles.galleryMain}>
            <VehicleMedia vehicle={vehicle} index={image} eager sizes="(max-width: 899px) 92vw, 640px" />
            {count > 1 && <>
              <button type="button" className={styles.galleryNav} data-side="prev" aria-label={t("Previous photo", "الصورة السابقة")} onClick={() => setImage((image - 1 + count) % count)}><Icon name="back" aria-hidden="true" /></button>
              <button type="button" className={styles.galleryNav} data-side="next" aria-label={t("Next photo", "الصورة التالية")} onClick={() => setImage((image + 1) % count)}><Icon name="chevronEnd" aria-hidden="true" /></button>
              <span className={styles.galleryCount} aria-live="polite">{image + 1} / {count}</span>
            </>}
          </div>
          {vehicle.images.length > 1 && <ul className={styles.thumbs}>{vehicle.images.map((src, index) => <li key={src}><button type="button" aria-pressed={index === image} aria-label={t(`Photo ${index + 1}`, `الصورة ${index + 1}`)} onClick={() => setImage(index)}><ResponsiveImage src={src} alt="" width={160} height={107} sizes="88px" /></button></li>)}</ul>}
        </div>
        <div className={styles.stack}>
          <div className={styles.detailTitle}><h1>{bi(vehicle.name)}</h1><p>{bi(categoryName[vehicle.category])}</p></div>
          {vehicle.rating && <span className={styles.rating} data-rating><Icon name="star" aria-hidden="true" />{vehicle.rating.score} <span className={styles.muted}>({t(`${vehicle.rating.count} reviews`, `${vehicle.rating.count} تقييمًا`)})</span></span>}
          <ul className={styles.iconFacts}>
            <li><Icon name="users" aria-hidden="true" />{t(`${vehicle.seats} passengers`, `${vehicle.seats} ركاب`)}</li>
            <li><Icon name="cart" aria-hidden="true" />{t(`${vehicle.bags} bags`, `${vehicle.bags} حقائب`)}</li>
            <li><Icon name="car" aria-hidden="true" />{vehicle.transmission === "automatic" ? t("Automatic", "أوتوماتيك") : t("Manual", "عادي")}</li>
          </ul>
          <ul className={styles.chips} aria-label={t("Key features", "المزايا الرئيسية")}>{vehicle.features.map((feature) => <li key={feature}>{t(featureMeta[feature].en, featureMeta[feature].ar)}</li>)}</ul>
          {vehicle.inclusions && <section className={styles.stack} aria-label={t("Service inclusions", "ما تشمله الخدمة")} data-inclusions><h2 className={styles.muted}>{t("Included", "مشمول")}</h2><ul className={styles.inclusions}>{vehicle.inclusions.map((item) => <li key={item.en}><Icon name="check" aria-hidden="true" />{bi(item)}</li>)}</ul></section>}
          <section className={styles.card} aria-label={t("Trip summary", "ملخص الرحلة")}>
            <h2>{t("Trip summary", "ملخص الرحلة")}</h2>
            <Dl rows={tripRows(criteria, t, locale)} />
            {quote && <dl><div className={styles.total}><dt>{t("Customer price", "سعر العميل")}</dt><dd data-total-price>{money(quote.totalCents)}</dd></div></dl>}
            <div className={styles.actions}>
              <button type="button" className="button button--primary" disabled={!quote} onClick={() => { carDemo.selectVehicle(vehicle.id); navigate("/car-rental/booking"); }}>{t("Book now", "احجز الآن")}</button>
              <BackToSearch />
            </div>
          </section>
        </div>
      </div>
      <section className={styles.card}>
        <div className={styles.tabs} role="tablist" aria-label={t("Vehicle information", "معلومات السيارة")}>
          {tabs.map(([key, label]) => <button key={key} id={`tab-${key}`} type="button" role="tab" className={styles.tab} aria-selected={tab === key} aria-controls={`panel-${key}`} tabIndex={tab === key ? 0 : -1}
            onClick={() => setTab(key)} onKeyDown={(event) => { const dir = event.key === "ArrowRight" ? 1 : event.key === "ArrowLeft" ? -1 : 0; if (!dir) return; event.preventDefault(); const next = tabKeys[(tabKeys.indexOf(key) + dir * (locale === "ar" ? -1 : 1) + tabKeys.length) % tabKeys.length]; setTab(next); document.getElementById(`tab-${next}`)?.focus(); }}>{label}</button>)}
        </div>
        <div role="tabpanel" id={`panel-${tab}`} aria-labelledby={`tab-${tab}`} className={styles.panel} tabIndex={0}>
          {tab === "overview" && <><p>{bi(vehicle.overview)}</p><PolicyBox /></>}
          {tab === "specs" && <dl className={styles.specs}>
            <div><dt>{t("Class", "الفئة")}</dt><dd>{bi(vehicle.specs.model)}</dd></div>
            {vehicle.specs.year && <div><dt>{t("Model year", "سنة الصنع")}</dt><dd>{vehicle.specs.year}</dd></div>}
            {vehicle.specs.fuel && <div><dt>{t("Fuel", "الوقود")}</dt><dd>{bi(vehicle.specs.fuel)}</dd></div>}
            {vehicle.specs.doors && <div><dt>{t("Doors", "الأبواب")}</dt><dd>{vehicle.specs.doors}</dd></div>}
            <div><dt>{t("Transmission", "ناقل الحركة")}</dt><dd>{vehicle.transmission === "automatic" ? t("Automatic", "أوتوماتيك") : t("Manual", "عادي")}</dd></div>
          </dl>}
          {tab === "policy" && <><ul className={styles.list}>{tripPolicy.map((item) => <li key={item.en}>{bi(item)}</li>)}</ul><PolicyBox /></>}
          {tab === "reviews" && vehicle.reviews?.map((review, index) => <div key={index} className={styles.review}><span className={styles.rating}><Icon name="star" aria-hidden="true" />{review.score}</span><p>{bi(review.text)}</p><small className={styles.muted}>{review.author}</small></div>)}
        </div>
      </section>
      {similar.length > 0 && (
        <section className={styles.stack} aria-labelledby="similar-title">
          <div className={styles.sectionHead}><h2 id="similar-title">{t("Similar vehicles", "سيارات مشابهة")}</h2></div>
          <ul className={styles.similar}>
            {similar.map(({ vehicle: other, quote: q }) => <li key={other.id}><Link className={styles.similarCard} to={`/car-rental/vehicles/${other.id}`} onClick={() => carDemo.selectVehicle(other.id)}><VehicleMedia vehicle={other} sizes="(max-width: 599px) 92vw, 260px" /><h3>{bi(other.name)}</h3><Facts vehicle={other} /><span className={styles.money}>{money(q.totalCents)}</span></Link></li>)}
          </ul>
        </section>
      )}
    </Shell>
  );
}
