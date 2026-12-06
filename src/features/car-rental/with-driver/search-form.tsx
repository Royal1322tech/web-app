import { Suspense, useEffect, useId, useRef, useState, type KeyboardEvent } from "react";
import { Icon } from "@/components/ui/icon";
import { localToday } from "@/features/home/schemas/hotel-search.schema";
import { useLocale } from "@/features/localization/locale-provider";
import { countries } from "./mock-data";
import { cityOf, countryOf, normalizeCriteria, validateCriteria, type Errors } from "./validation";
import { Counter, serviceMeta, styles, TripMap } from "./ui";
import { serviceTypes, type Place, type SearchCriteria, type ServiceType } from "./types";

type Field = "pickup" | "dropoff";

function LocationDialog({ criteria, field, onClose, onSave }: { criteria: SearchCriteria; field: Field; onClose: () => void; onSave: (place: Place) => void }) {
  const { t, locale } = useLocale();
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const city = cityOf(criteria.country, criteria.city);
  const existing = criteria[field];
  const [point, setPoint] = useState<{ lat: number; lng: number } | null>(existing?.lat !== undefined && existing.lng !== undefined ? { lat: existing.lat, lng: existing.lng } : null);
  const [label, setLabel] = useState(existing?.label ?? "");
  useEffect(() => { const dialog = ref.current; if (dialog && !dialog.open) dialog.showModal(); }, []);
  if (!city) return null;
  const title = field === "pickup" ? t("Select pick-up location", "اختيار موقع الاستلام") : t("Select drop-off location", "اختيار موقع التوصيل");
  const onKey = (event: KeyboardEvent) => { if (event.key === "Escape") onClose(); };
  return (
    <dialog ref={ref} className={styles.dialog} aria-labelledby={titleId} onClose={onClose} onKeyDown={onKey} data-location-dialog>
      <div className={styles.dialogHead}>
        <div><h2 id={titleId}>{title}</h2><p>{t("Tap the map to drop a pin, then confirm. No address lookup is used: describe the place in the field below.", "المس الخريطة لوضع دبوس ثم أكد. لا يوجد بحث عناوين: اكتب وصف المكان في الحقل أدناه.")}</p></div>
        <button type="button" className={styles.iconButton} onClick={onClose} aria-label={t("Close", "إغلاق")}><Icon name="close" aria-hidden="true" /></button>
      </div>
      <div className={styles.dialogMap}>
        <Suspense fallback={<p className={styles.mapNote} role="status">{t("Loading map…", "جارٍ تحميل الخريطة…")}</p>}>
          <TripMap centre={[city.lat, city.lng]} points={point ? [{ ...point, label: label || title }] : []} onPick={(lat, lng) => setPoint({ lat, lng })} />
        </Suspense>
      </div>
      <div className={styles.dialogFoot}>
        <label className={styles.field}>{t("Place name or address", "اسم المكان أو العنوان")}
          <input className="input" value={label} onChange={(event) => setLabel(event.target.value)} maxLength={140} placeholder={t(`e.g. a hotel in ${city.name.en}`, `مثال: فندق في ${city.name.ar}`)} />
        </label>
        {point && <p className={styles.selected}><Icon name="pin" aria-hidden="true" /><bdi dir="ltr">{point.lat.toFixed(5)}, {point.lng.toFixed(5)}</bdi></p>}
        <div className={styles.actions}>
          <button type="button" className="button button--primary" disabled={!label.trim()} onClick={() => onSave({ label: label.trim(), ...(point ?? {}) })}>{t("Confirm location", "تأكيد الموقع")}</button>
          <button type="button" className="button button--outline" onClick={onClose}>{t("Cancel", "إلغاء")}</button>
        </div>
        <span hidden>{locale}</span>
      </div>
    </dialog>
  );
}

export function SearchForm({ initial, onSearch }: { initial: SearchCriteria; onSearch: (criteria: SearchCriteria) => void }) {
  const { t, locale } = useLocale();
  const lang = locale === "ar" ? "ar" : "en";
  const [c, setC] = useState<SearchCriteria>(initial);
  const [errors, setErrors] = useState<Errors>({});
  const [submitted, setSubmitted] = useState(false);
  const [picking, setPicking] = useState<Field | null>(null);
  const id = useId();
  const country = countryOf(c.country);
  const patch = (change: Partial<SearchCriteria>) => {
    const next = { ...c, ...change };
    setC(next);
    if (submitted) setErrors(validateCriteria(next, t));
  };
  const setService = (service: ServiceType) => patch({ service });
  const needsDropoff = c.service === "point_to_point" || c.service === "intercity";
  const city = cityOf(c.country, c.city);
  const err = (key: string) => errors[key];
  const props = (key: string) => ({ id: `${id}-${key}`, "aria-invalid": err(key) ? true : undefined, "aria-describedby": err(key) ? `${id}-${key}-error` : undefined });
  const msg = (key: string) => err(key) ? <span id={`${id}-${key}-error`} className={styles.fieldError} role="alert">{err(key)}</span> : null;
  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    setSubmitted(true);
    const found = validateCriteria(c, t);
    setErrors(found);
    if (Object.keys(found).length === 0) onSearch(normalizeCriteria(c));
    else document.getElementById(`${id}-${Object.keys(found)[0]}`)?.focus();
  };
  const onRadioKey = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
    const step = event.key === "ArrowRight" || event.key === "ArrowDown" ? (lang === "ar" && event.key === "ArrowRight" ? -1 : 1) : event.key === "ArrowLeft" || event.key === "ArrowUp" ? (lang === "ar" && event.key === "ArrowLeft" ? 1 : -1) : 0;
    if (!step) return;
    event.preventDefault();
    const next = serviceTypes[(index + step + serviceTypes.length) % serviceTypes.length];
    setService(next);
    document.getElementById(`${id}-service-${next}`)?.focus();
  };
  const flat = Object.values(errors);

  return (
    <form className={`${styles.card} ${styles.search}`} onSubmit={submit} noValidate aria-label={t("Search vehicles with a driver", "البحث عن سيارات مع سائق")} data-car-search>
      <div role="radiogroup" aria-label={t("Service type", "نوع الخدمة")} className={styles.serviceTabs}>
        {serviceTypes.map((service, index) => (
          <button key={service} id={`${id}-service-${service}`} type="button" role="radio" aria-checked={c.service === service} tabIndex={c.service === service ? 0 : -1} className={styles.serviceTab} onClick={() => setService(service)} onKeyDown={(event) => onRadioKey(event, index)}>
            <Icon name={serviceMeta[service].icon} aria-hidden="true" />{t(serviceMeta[service].en, serviceMeta[service].ar)}
          </button>
        ))}
      </div>

      <div className={styles.searchGrid}>
        <div className={styles.fields}>
          <label className={styles.field}>{t("Country", "الدولة")}
            <select {...props("country")} value={c.country} onChange={(event) => { const next = countries.find((item) => item.id === event.target.value)!; patch({ country: next.id, city: next.cities[0].id, toCity: undefined, pickup: { label: "" }, dropoff: undefined }); }}>
              {countries.map((item) => <option key={item.id} value={item.id}>{item.name[lang]}</option>)}
            </select>{msg("country")}
          </label>
          <label className={styles.field}>{c.service === "intercity" ? t("From city", "من مدينة") : t("City", "المدينة")}
            <select {...props("city")} value={c.city} onChange={(event) => patch({ city: event.target.value, pickup: { label: "" }, dropoff: undefined })}>
              {country?.cities.map((item) => <option key={item.id} value={item.id}>{item.name[lang]}</option>)}
            </select>{msg("city")}
          </label>

          {c.service === "intercity" && (
            <label className={styles.field}>{t("To city", "إلى مدينة")}
              <select {...props("toCity")} value={c.toCity ?? ""} onChange={(event) => patch({ toCity: event.target.value || undefined })}>
                <option value="">{t("Select destination city", "اختر مدينة الوجهة")}</option>
                {country?.cities.filter((item) => item.id !== c.city).map((item) => <option key={item.id} value={item.id}>{item.name[lang]}</option>)}
              </select>{msg("toCity")}
            </label>
          )}

          {c.service === "airport" && (
            <fieldset className={`${styles.field} full ${styles.full}`} style={{ border: 0, padding: 0, margin: 0 }}>
              <legend>{t("Direction", "الاتجاه")}</legend>
              <div className={styles.actions}>
                {(["arrival", "departure"] as const).map((value) => (
                  <label key={value} className={styles.check}><input type="radio" name={`${id}-direction`} checked={(c.direction ?? "arrival") === value} onChange={() => patch({ direction: value })} />{value === "arrival" ? t("From the airport", "من المطار") : t("To the airport", "إلى المطار")}</label>
                ))}
              </div>
              <small>{city?.airport?.name[lang]}</small>
            </fieldset>
          )}

          <div className={`${styles.full}`}>
            <label className={styles.field} htmlFor={`${id}-pickup`}>{c.service === "airport" ? t("Hotel or address", "الفندق أو العنوان") : t("Pick-up location", "موقع الاستلام")}</label>
            <div className={styles.withAction}>
              <input className="input" {...props("pickup")} value={c.pickup.label} onChange={(event) => patch({ pickup: { label: event.target.value } })} maxLength={140} autoComplete="off" placeholder={t("Hotel, address or landmark", "فندق أو عنوان أو معلم")} />
              <button type="button" className={styles.iconButton} aria-label={t("Choose pick-up on the map", "اختيار الاستلام على الخريطة")} onClick={() => setPicking("pickup")}><Icon name="pin" aria-hidden="true" /></button>
            </div>
            {msg("pickup")}
          </div>
          {needsDropoff && (
            <div className={styles.full}>
              <label className={styles.field} htmlFor={`${id}-dropoff`}>{t("Drop-off location", "موقع التوصيل")}</label>
              <div className={styles.withAction}>
                <input className="input" {...props("dropoff")} value={c.dropoff?.label ?? ""} onChange={(event) => patch({ dropoff: { label: event.target.value } })} maxLength={140} autoComplete="off" placeholder={t("Hotel, address or landmark", "فندق أو عنوان أو معلم")} />
                <button type="button" className={styles.iconButton} aria-label={t("Choose drop-off on the map", "اختيار التوصيل على الخريطة")} onClick={() => setPicking("dropoff")}><Icon name="pin" aria-hidden="true" /></button>
              </div>
              {msg("dropoff")}
            </div>
          )}
          {c.service === "airport" && (
            <label className={`${styles.field} ${styles.full}`}>{t("Flight number (optional)", "رقم الرحلة (اختياري)")}
              <input className="input" {...props("flightNumber")} value={c.flightNumber ?? ""} onChange={(event) => patch({ flightNumber: event.target.value })} maxLength={10} dir="ltr" autoComplete="off" placeholder="MS 123" />{msg("flightNumber")}
            </label>
          )}

          <label className={`${styles.field} ${styles.third}`}>{t("Date", "التاريخ")}
            <input type="date" className="input" {...props("date")} min={localToday()} value={c.date} onChange={(event) => patch({ date: event.target.value })} />{msg("date")}
          </label>
          <label className={`${styles.field} ${styles.third}`}>{t("Time", "الوقت")}
            <input type="time" className="input" {...props("time")} value={c.time} onChange={(event) => patch({ time: event.target.value })} />{msg("time")}
          </label>
          {c.service === "hourly" && (
            <label className={`${styles.field} ${styles.third}`}>{t("Duration", "المدة")}
              <select {...props("hours")} value={c.hours ?? 4} onChange={(event) => patch({ hours: Number(event.target.value) })}>
                {Array.from({ length: 11 }, (_, i) => i + 2).map((hours) => <option key={hours} value={hours}>{t(`${hours} hours`, `${hours} ساعات`)}</option>)}
              </select>{msg("hours")}
            </label>
          )}
          {c.service === "half_full_day" && (
            <label className={`${styles.field} ${styles.third}`}>{t("Duration", "المدة")}
              <select {...props("dayType")} value={c.dayType ?? "full"} onChange={(event) => patch({ dayType: event.target.value as "half" | "full" })}>
                <option value="half">{t("Half day (5 hours)", "نصف يوم (5 ساعات)")}</option>
                <option value="full">{t("Full day (10 hours)", "يوم كامل (10 ساعات)")}</option>
              </select>{msg("dayType")}
            </label>
          )}
          <div className={styles.third}><Counter id={`${id}-passengers`} label={t("Passengers", "الركاب")} value={c.passengers} min={1} max={16} onChange={(passengers) => patch({ passengers })} error={err("passengers")} /></div>
          <div className={styles.third}><Counter id={`${id}-luggage`} label={t("Luggage", "الحقائب")} value={c.luggage} min={0} max={10} onChange={(luggage) => patch({ luggage })} error={err("luggage")} /></div>
        </div>

        <aside className={styles.mapCard} aria-label={t("Location map", "خريطة الموقع")}>
          <div className={styles.mapPreview} data-map-preview>
            {city && <Suspense fallback={<p className={styles.mapNote} role="status">{t("Loading map…", "جارٍ تحميل الخريطة…")}</p>}>
              <TripMap centre={[city.lat, city.lng]} points={[c.pickup, c.dropoff].flatMap((place) => (place?.lat !== undefined && place.lng !== undefined ? [{ lat: place.lat, lng: place.lng, label: place.label }] : []))} />
            </Suspense>}
          </div>
          <p className={styles.muted}>{t("Use the pin buttons to mark exact places. The map shows no route, distance or travel time.", "استخدم أزرار الدبوس لتحديد الأماكن بدقة. لا تعرض الخريطة مسارًا أو مسافة أو وقت رحلة.")}</p>
        </aside>
      </div>

      {submitted && flat.length > 0 && <p className={styles.formErrors} role="alert">{t("Please correct the highlighted fields.", "يرجى تصحيح الحقول المحددة.")}</p>}
      <div className={styles.actions}><button type="submit" className="button button--primary button--lg"><Icon name="search" aria-hidden="true" />{t("Search vehicles", "البحث عن سيارات")}</button></div>
      {picking && <LocationDialog criteria={c} field={picking} onClose={() => setPicking(null)} onSave={(place) => { patch({ [picking]: place } as Partial<SearchCriteria>); setPicking(null); }} />}
    </form>
  );
}
