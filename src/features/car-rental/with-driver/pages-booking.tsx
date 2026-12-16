import { useEffect, useId, useMemo, useState } from "react";
import { Link, Navigate, useNavigate, useParams } from "react-router-dom";
import { BrandLogo } from "@/components/brand-logo";
import { BackLink } from "@/components/ui/back-link";
import { Icon, type IconName } from "@/components/ui/icon";
import { useLocale } from "@/features/localization/locale-provider";
import { cancellationPolicy, dialCodes, vehicles as inventory, tripPolicy } from "./mock-data";
import { getCarRentalService } from "./service";
import { carDemo, useCarDemo } from "./store";
import { countries as nationalityCountries } from "@/features/agency-registration/data/countries";
import { useTravelPreferences } from "@/features/preferences/travel-preferences";
import { BookingSummary, Counter, dateLabel, Dl, FlowHero, FLOW_START, flowTrail, LocationMap, PolicyBox, PriceSummary, serviceMeta, Shell, SimulatedNote, Stepper, styles, tripRows, useText, VehicleRow } from "./ui";
import { packageList, packageOf, transferPackage } from "./packages";
import { validateBooking, validateTrip, type Errors } from "./validation";
import type { AdditionalPassenger, BookingContact, DemoBooking, PaymentMethod, Quote, SearchCriteria, Vehicle } from "./types";

/** The live quote for the chosen vehicle, through the service boundary. */
function useQuote(vehicle: Vehicle | undefined, criteria: SearchCriteria | null) {
  const [quote, setQuote] = useState<Quote | null>(null);
  const { currency } = useText();
  useEffect(() => {
    if (!vehicle || !criteria) return;
    let live = true;
    void getCarRentalService().quote(vehicle.id, criteria, currency).then((value) => { if (live) setQuote(value); });
    return () => { live = false; };
  }, [vehicle, criteria, currency]);
  // A price in another currency is never shown while the new one is on its way.
  return quote?.currency === currency ? quote : null;
}
const crumbs = (t: (en: string, ar: string) => string) => flowTrail(t).slice(2);
function SectionHead({ icon, title, text, id }: { icon: IconName; title: string; text?: string; id?: string }) {
  return <div className={styles.sectionTitle}><Icon name={icon} aria-hidden="true" /><div><h2 id={id}>{title}</h2>{text && <p>{text}</p>}</div></div>;
}
function useDraft() {
  const state = useCarDemo();
  const vehicle = inventory.find((item) => item.id === state.vehicleId);
  const quote = useQuote(vehicle, state.criteria);
  return { state, vehicle, quote };
}
const trail = flowTrail;

/* ---------- Steps 2 to 5 of the six-step flow ---------- */
const BASE = "/transportation/with-driver";
const MAX_STOPS = 5;
const focusLater = (id: string) => window.setTimeout(() => document.getElementById(id)?.focus(), 0);

function useFlowGuard() {
  const draft = useDraft();
  return { ...draft, redirect: !draft.state.criteria || !draft.vehicle ? (draft.state.criteria ? `${BASE}/search` : FLOW_START) : null };
}
function Counted({ value, max }: { value: string; max: number }) {
  return <small className={styles.counterNote} aria-hidden="true">{value.length}/{max}</small>;
}
/** Nationality names come from the browser's own region names, in the page language. */
function NationalitySelect({ id, label, value, onChange, error, describedBy, autoComplete }: { id: string; label: string; value: string; onChange: (value: string) => void; error?: string; describedBy?: string; autoComplete?: string }) {
  const { t, locale } = useText();
  const options = useMemo(() => {
    const names = new Intl.DisplayNames([locale === "ar" ? "ar" : "en"], { type: "region" });
    return nationalityCountries.map((country) => ({ value: country.value, label: names.of(country.value) ?? country.label })).sort((a, b) => a.label.localeCompare(b.label, locale === "ar" ? "ar" : "en"));
  }, [locale]);
  return (
    <label className={styles.field}>{label}
      <select id={id} value={value} onChange={(event) => onChange(event.target.value)} aria-invalid={error ? true : undefined} aria-describedby={error ? `${id}-error` : describedBy} autoComplete={autoComplete}>
        <option value="">{t("Select nationality", "اختر الجنسية")}</option>
        {options.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
      </select>
      {error && <span id={`${id}-error`} className={styles.fieldError} role="alert">{error}</span>}
    </label>
  );
}
function PackageLine({ criteria }: { criteria: SearchCriteria }) {
  const { t, bi } = useText();
  const info = packageList.find((item) => item.id === packageOf(criteria)) ?? transferPackage;
  return <p className={styles.muted} data-package-line>{t("Package", "الباقة")}: <strong>{bi(info.name)}</strong></p>;
}

/* ---------- 2. Trip details and additional stops ---------- */
export function CarWithDriverBooking() {
  const { t, locale } = useText();
  const navigate = useNavigate();
  const { state, vehicle, quote, redirect } = useFlowGuard();
  const [errors, setErrors] = useState<Errors>({});
  const [submitted, setSubmitted] = useState(false);
  const id = useId();
  if (redirect || !state.criteria || !vehicle) return <Navigate to={redirect ?? FLOW_START} replace />;
  const criteria = state.criteria;
  const { stops, tripRequests, luggage } = state;
  const showDropoff = criteria.service !== "airport";
  const dropoffRequired = criteria.service === "point_to_point" || criteria.service === "intercity";
  const check = (nextStops = stops, nextRequests = tripRequests, nextCriteria = criteria): Errors => {
    const found = validateTrip(nextStops, nextRequests, t);
    if (!nextCriteria.pickup.label.trim()) found.pickup = t("Enter the pick-up location.", "أدخل موقع الاستلام.");
    if (dropoffRequired && !nextCriteria.dropoff?.label.trim()) found.dropoff = t("Enter the drop-off location.", "أدخل موقع التوصيل.");
    return found;
  };
  const refresh = (next: { stops?: string[]; requests?: string; criteria?: SearchCriteria }) => { if (submitted) setErrors(check(next.stops, next.requests, next.criteria)); };
  const setPlace = (key: "pickup" | "dropoff", label: string) => {
    // A typed place has no known coordinates, so any earlier ones are dropped rather than guessed.
    const next = { ...criteria, [key]: { label } } as SearchCriteria;
    carDemo.setCriteria(next); refresh({ criteria: next });
  };
  const setStops = (next: string[]) => { carDemo.setBooking({ stops: next }); refresh({ stops: next }); };
  const props = (key: string) => ({ id: `${id}-${key}`, "aria-invalid": errors[key] ? true : undefined, "aria-describedby": errors[key] ? `${id}-${key}-error` : undefined });
  const msg = (key: string) => errors[key] ? <span id={`${id}-${key}-error`} className={styles.fieldError} role="alert">{errors[key]}</span> : null;
  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    setSubmitted(true);
    const found = check();
    setErrors(found);
    const first = Object.keys(found)[0];
    if (first) document.getElementById(`${id}-${first}`)?.focus(); else navigate(`${BASE}/passengers`);
  };
  return (
    <Shell title={t("Trip Details & Additional Stops", "تفاصيل الرحلة والتوقفات")} hero={<FlowHero title={t("Trip Details & Additional Stops", "تفاصيل الرحلة والتوقفات")} text={t("Set your pick-up, drop-off and any stops.", "حدد الاستلام والتوصيل وأي توقفات.")} parents={crumbs(t)} />}>
      <div className={styles.overlap}><Stepper current={2} /></div>
      <div className={styles.layout}>
        <form className={styles.stack} onSubmit={submit} noValidate data-booking-form data-step="trip">
          <section className={styles.card}>
            <SectionHead icon="pin" title={t("Plan your trip", "خطط لرحلتك")} text={t("Where the chauffeur picks you up and takes you.", "أين يستلمك السائق وإلى أين يوصلك.")} />
            <Dl rows={tripRows(criteria, t, locale).filter(([label]) => ![t("Pick-up", "الاستلام"), t("Drop-off", "التوصيل"), t("Hotel / address", "الفندق / العنوان")].includes(label))} />
            <PackageLine criteria={criteria} />
            <div className={styles.fields}>
              <label className={`${styles.field} ${styles.full}`}>{criteria.service === "airport" ? t("Hotel or address", "الفندق أو العنوان") : t("Pick-up location", "موقع الاستلام")}
                <input className="input" {...props("pickup")} value={criteria.pickup.label} onChange={(event) => setPlace("pickup", event.target.value)} autoComplete="off" maxLength={160} />{msg("pickup")}</label>
              {showDropoff && <label className={`${styles.field} ${styles.full}`}>{dropoffRequired ? t("Drop-off location", "موقع التوصيل") : t("Drop-off location (optional)", "موقع التوصيل (اختياري)")}
                <input className="input" {...props("dropoff")} value={criteria.dropoff?.label ?? ""} onChange={(event) => setPlace("dropoff", event.target.value)} autoComplete="off" maxLength={160} />{msg("dropoff")}</label>}
            </div>
            <LocationMap criteria={criteria} label={t("Trip map", "خريطة الرحلة")} />
            <p className={styles.muted} data-map-note>{t("The map marks only the places you chose from a list. No route, distance or travel time is calculated.", "تعرض الخريطة الأماكن التي اخترتها من القائمة فقط. لا يتم حساب مسار أو مسافة أو زمن رحلة.")}</p>
          </section>
          <section className={styles.card} aria-labelledby={`${id}-stops`}>
            <SectionHead icon="plus" id={`${id}-stops`} title={t("Additional stops", "توقفات إضافية")} />
            {stops.length === 0 && <p className={styles.muted}>{t("No additional stops. Add one if the trip passes through other places.", "لا توجد توقفات إضافية. أضف توقفًا إذا كانت الرحلة تمر بأماكن أخرى.")}</p>}
            {stops.map((stop, index) => (
              <div key={index} className={styles.stopRow} data-stop-row>
                <label className={styles.field}>{t(`Stop ${index + 1}`, `التوقف ${index + 1}`)}
                  <input className="input" {...props(`stop-${index}`)} value={stop} onChange={(event) => setStops(stops.map((item, at) => (at === index ? event.target.value : item)))} autoComplete="off" maxLength={160} />{msg(`stop-${index}`)}</label>
                <button type="button" className={styles.iconButton} aria-label={t(`Remove stop ${index + 1}`, `حذف التوقف ${index + 1}`)} onClick={() => { setStops(stops.filter((_, at) => at !== index)); focusLater(`${id}-add-stop`); }}><Icon name="trash" aria-hidden="true" /></button>
              </div>
            ))}
            <div><button type="button" id={`${id}-add-stop`} className="button button--outline" disabled={stops.length >= MAX_STOPS} onClick={() => { setStops([...stops, ""]); focusLater(`${id}-stop-${stops.length}`); }}><Icon name="plus" aria-hidden="true" />{t("Add Another Stop", "إضافة توقف آخر")}</button>
              {stops.length >= MAX_STOPS && <small className={styles.muted}> {t(`Up to ${MAX_STOPS} stops.`, `حتى ${MAX_STOPS} توقفات.`)}</small>}</div>
          </section>
          <section className={styles.card}>
            <div className={styles.fields}>
              <div className={styles.full}><Counter id={`${id}-luggage`} label={t("Luggage", "الحقائب")} value={luggage} min={0} max={vehicle.bags} onChange={(value) => carDemo.setBooking({ luggage: value })} /></div>
              <label className={`${styles.field} ${styles.full}`}>{t("Special requests (optional)", "طلبات خاصة (اختياري)")}
                <textarea className="input" {...props("tripRequests")} value={tripRequests} onChange={(event) => { carDemo.setBooking({ tripRequests: event.target.value }); refresh({ requests: event.target.value }); }} maxLength={500} /><Counted value={tripRequests} max={500} />{msg("tripRequests")}</label>
            </div>
          </section>
          {submitted && Object.keys(errors).length > 0 && <p className={styles.formErrors} role="alert">{t("Please correct the highlighted fields.", "يرجى تصحيح الحقول المحددة.")}</p>}
          <div className={styles.actionsSplit}>
            <Link to={`${BASE}/vehicles/${vehicle.id}`} className="button button--outline">{t("Back", "رجوع")}</Link>
            <button type="submit" className="button button--primary">{t("Continue to Passenger Details", "المتابعة إلى بيانات الركاب")}</button>
          </div>
        </form>
        <aside><BookingSummary vehicle={vehicle} criteria={criteria} quote={quote} /></aside>
      </div>
    </Shell>
  );
}

/* ---------- 3. Passenger details ---------- */
export function CarWithDriverPassengers() {
  const { t } = useText();
  const navigate = useNavigate();
  const { state, vehicle, quote, redirect } = useFlowGuard();
  const { nationality: preferred } = useTravelPreferences();
  const [errors, setErrors] = useState<Errors>({});
  const [submitted, setSubmitted] = useState(false);
  const id = useId();
  const empty = !state.contact.nationality;
  useEffect(() => { if (empty) carDemo.setBooking({ contact: { ...carDemo.get().contact, nationality: preferred } }); }, [empty, preferred]);
  if (redirect || !state.criteria || !vehicle) return <Navigate to={redirect ?? FLOW_START} replace />;
  const criteria = state.criteria;
  const { contact, additional, luggage } = state;
  const total = (list = additional) => Math.max(criteria.passengers, 1 + list.length);
  const check = (c = contact, list = additional) => validateBooking(c, total(list), luggage, vehicle, t, list);
  const update = (patch: { contact?: typeof contact; additional?: typeof additional }) => {
    const nextContact = patch.contact ?? contact; const nextList = patch.additional ?? additional;
    carDemo.setBooking({ contact: nextContact, additional: nextList, passengers: total(nextList) });
    if (submitted) setErrors(check(nextContact, nextList));
  };
  const change = (patch: Partial<typeof contact>) => update({ contact: { ...contact, ...patch } });
  const props = (key: string) => ({ id: `${id}-${key}`, "aria-invalid": errors[key] ? true : undefined, "aria-describedby": errors[key] ? `${id}-${key}-error` : undefined });
  const msg = (key: string) => errors[key] ? <span id={`${id}-${key}-error`} className={styles.fieldError} role="alert">{errors[key]}</span> : null;
  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    setSubmitted(true);
    const found = check();
    setErrors(found);
    const first = Object.keys(found)[0];
    if (first) document.getElementById(`${id}-${first}`)?.focus(); else navigate(`${BASE}/review`);
  };
  const seatsLeft = vehicle.seats - total();
  return (
    <Shell title={t("Passenger Details", "بيانات الركاب")} hero={<FlowHero title={t("Passenger Details", "بيانات الركاب")} text={t("Tell us who is travelling.", "أخبرنا من سيسافر.")} parents={crumbs(t)} />}>
      <div className={styles.overlap}><Stepper current={3} /></div>
      <div className={styles.layout}>
        <form className={styles.stack} onSubmit={submit} noValidate data-booking-form data-step="passengers">
          <section className={styles.card}>
            <SectionHead icon="user" title={t("Primary passenger", "الراكب الأساسي")} text={t("The person responsible for this booking.", "الشخص المسؤول عن هذا الحجز.")} />
            <div className={styles.fields}>
              <label className={`${styles.field} ${styles.full}`}>{t("Full name", "الاسم الكامل")}<input className="input" {...props("fullName")} value={contact.fullName} onChange={(event) => change({ fullName: event.target.value })} autoComplete="name" maxLength={120} />{msg("fullName")}</label>
              <label className={`${styles.field} ${styles.full}`}>{t("Email", "البريد الإلكتروني")}<input className="input" type="email" dir="ltr" {...props("email")} value={contact.email} onChange={(event) => change({ email: event.target.value })} autoComplete="email" maxLength={254} />{msg("email")}</label>
              <div className={styles.full}>
                <span className={styles.field} id={`${id}-phone-label`}>{t("Phone", "الهاتف")}</span>
                <div className={styles.phoneRow}>
                  <select aria-label={t("Country code", "رمز الدولة")} value={contact.dial} onChange={(event) => change({ dial: event.target.value })} dir="ltr">{dialCodes.map((code) => <option key={code} value={code}>{code}</option>)}</select>
                  <input className="input" type="tel" inputMode="tel" dir="ltr" {...props("phone")} aria-labelledby={`${id}-phone-label`} value={contact.phone} onChange={(event) => change({ phone: event.target.value })} autoComplete="tel-national" maxLength={20} />
                </div>
                {msg("phone")}
              </div>
              <NationalitySelect id={`${id}-nationality`} label={t("Nationality", "الجنسية")} value={contact.nationality} onChange={(value) => change({ nationality: value })} error={errors.nationality} autoComplete="country" />
              <label className={styles.field}>{t("Company (optional)", "الشركة (اختياري)")}<input className="input" {...props("company")} value={contact.company} onChange={(event) => change({ company: event.target.value })} autoComplete="organization" maxLength={120} />{msg("company")}</label>
            </div>
          </section>
          <section className={styles.card} aria-labelledby={`${id}-more`}>
            <SectionHead icon="users" id={`${id}-more`} title={t("Additional passengers", "ركاب إضافيون")} />
            <p className={styles.muted}>{t(`This trip is for ${total()} ${total() === 1 ? "passenger" : "passengers"}. This vehicle seats ${vehicle.seats}.`, `هذه الرحلة لعدد ${total()} من الركاب. تتسع هذه السيارة لـ ${vehicle.seats}.`)}</p>
            {additional.map((person, index) => (
              <div key={person.id} className={styles.personRow} data-passenger-row>
                <label className={styles.field}>{t(`Passenger ${index + 2} full name`, `الاسم الكامل للراكب ${index + 2}`)}
                  <input className="input" {...props(`extra-${index}-name`)} value={person.name} onChange={(event) => update({ additional: additional.map((item, at) => (at === index ? { ...item, name: event.target.value } : item)) })} autoComplete="off" maxLength={120} />{msg(`extra-${index}-name`)}</label>
                <NationalitySelect id={`${id}-extra-${index}-nationality`} label={t(`Passenger ${index + 2} nationality`, `جنسية الراكب ${index + 2}`)} value={person.nationality} onChange={(value) => update({ additional: additional.map((item, at) => (at === index ? { ...item, nationality: value } : item)) })} error={errors[`extra-${index}-nationality`]} />
                <button type="button" className={styles.iconButton} aria-label={t(`Remove passenger ${index + 2}`, `حذف الراكب ${index + 2}`)} onClick={() => { update({ additional: additional.filter((_, at) => at !== index) }); focusLater(`${id}-add-passenger`); }}><Icon name="trash" aria-hidden="true" /></button>
              </div>
            ))}
            <div><button type="button" id={`${id}-add-passenger`} className="button button--outline" disabled={seatsLeft <= 0} onClick={() => { update({ additional: [...additional, { id: crypto.randomUUID(), name: "", nationality: "" }] }); focusLater(`${id}-extra-${additional.length}-name`); }}><Icon name="plus" aria-hidden="true" />{t("Add Passenger", "إضافة راكب")}</button>
              {seatsLeft <= 0 && <small className={styles.muted}> {t("The vehicle is full.", "السيارة ممتلئة.")}</small>}</div>
          </section>
          <section className={styles.card}>
            <label className={styles.field}>{t("Special requests (optional)", "طلبات خاصة (اختياري)")}
              <textarea className="input" {...props("requests")} value={contact.requests} onChange={(event) => change({ requests: event.target.value })} maxLength={500} /><Counted value={contact.requests} max={500} />{msg("requests")}</label>
          </section>
          {submitted && Object.keys(errors).length > 0 && <p className={styles.formErrors} role="alert">{t("Please correct the highlighted fields.", "يرجى تصحيح الحقول المحددة.")}</p>}
          <div className={styles.actionsSplit}>
            <Link to={`${BASE}/booking`} className="button button--outline">{t("Back", "رجوع")}</Link>
            <button type="submit" className="button button--primary">{t("Continue to Booking Summary", "المتابعة إلى ملخص الحجز")}</button>
          </div>
        </form>
        <aside><BookingSummary vehicle={vehicle} criteria={criteria} quote={quote} /></aside>
      </div>
    </Shell>
  );
}

/** Shared by the summary and the confirmation: what was chosen, in the order of the booking steps. */
function SummarySections({ criteria, vehicle, stops, tripRequests, contact, additional, edit }: { criteria: SearchCriteria; vehicle: Vehicle; stops: string[]; tripRequests: string; contact: BookingContact; additional: AdditionalPassenger[]; edit?: boolean }) {
  const { t, locale } = useText();
  const names = useMemo(() => new Intl.DisplayNames([locale === "ar" ? "ar" : "en"], { type: "region" }), [locale]);
  const nation = (code: string) => (code ? names.of(code) ?? code : "—");
  const section = (title: string, to: string, children: React.ReactNode, data?: string) => (
    <section className={styles.card} data-review-section={data}>
      <div className={styles.cardTitle}><Icon name={data === "vehicle" ? "car" : data === "trip" ? "pin" : "user"} aria-hidden="true" /><h2>{title}</h2>{edit && <Link to={to} className="button button--outline">{t("Edit", "تعديل")}</Link>}</div>
      {children}
    </section>
  );
  return (
    <>
      {section(t("Vehicle & package", "السيارة والباقة"), `${BASE}/vehicles/${vehicle.id}`, <><VehicleRow vehicle={vehicle} /><PackageLine criteria={criteria} /></>, "vehicle")}
      {section(t("Trip details", "تفاصيل الرحلة"), `${BASE}/booking`, <>
        <Dl rows={[...tripRows(criteria, t, locale), ...stops.map((stop, index): [string, React.ReactNode] => [t(`Stop ${index + 1}`, `التوقف ${index + 1}`), <bdi key={stop + index}>{stop}</bdi>]), ...(tripRequests ? [[t("Trip requests", "طلبات الرحلة"), <bdi key="tr">{tripRequests}</bdi>] as [string, React.ReactNode]] : [])]} />
        <LocationMap criteria={criteria} label={t("Trip map", "خريطة الرحلة")} />
      </>, "trip")}
      {section(t("Passenger details", "بيانات الركاب"), `${BASE}/passengers`, <Dl rows={[
        [t("Full name", "الاسم الكامل"), <bdi key="n">{contact.fullName}</bdi>], [t("Email", "البريد الإلكتروني"), <bdi key="e" dir="ltr">{contact.email}</bdi>],
        [t("Phone", "الهاتف"), <bdi key="p" dir="ltr">{contact.dial} {contact.phone}</bdi>], [t("Nationality", "الجنسية"), nation(contact.nationality)],
        ...(contact.company ? [[t("Company", "الشركة"), <bdi key="c">{contact.company}</bdi>] as [string, React.ReactNode]] : []),
        ...additional.map((person, index): [string, React.ReactNode] => [t(`Passenger ${index + 2}`, `الراكب ${index + 2}`), <bdi key={person.id}>{person.name} · {nation(person.nationality)}</bdi>]),
        ...(contact.requests ? [[t("Special requests", "طلبات خاصة"), <bdi key="r">{contact.requests}</bdi>] as [string, React.ReactNode]] : []),
        [t("Passengers / luggage", "الركاب / الحقائب"), `${criteria.passengers} / ${criteria.luggage}`],
      ]} />, "passengers")}
    </>
  );
}

/* ---------- 4. Booking summary ---------- */
export function CarWithDriverReview() {
  const { t, bi } = useText();
  const navigate = useNavigate();
  const { state, vehicle, quote, redirect } = useFlowGuard();
  const [showError, setShowError] = useState(false);
  const termsId = useId();
  if (redirect || !state.criteria || !vehicle) return <Navigate to={redirect ?? FLOW_START} replace />;
  const pax = Math.max(state.criteria.passengers, 1 + state.additional.length);
  if (Object.keys(validateBooking(state.contact, pax, state.luggage, vehicle, t, state.additional)).length) return <Navigate to={`${BASE}/passengers`} replace />;
  if (Object.keys(validateTrip(state.stops, state.tripRequests, t)).length) return <Navigate to={`${BASE}/booking`} replace />;
  const criteria = { ...state.criteria, luggage: state.luggage, passengers: pax };
  return (
    <Shell title={t("Booking Summary", "ملخص الحجز")} hero={<FlowHero title={t("Booking Summary", "ملخص الحجز")} text={t("Review your details and price before payment.", "راجع بياناتك والسعر قبل الدفع.")} parents={crumbs(t)} />}>
      <div className={styles.overlap}><Stepper current={4} /></div>
      <div className={styles.layout}>
        <div className={styles.stack} data-step="summary">
          <SummarySections criteria={criteria} vehicle={vehicle} stops={state.stops} tripRequests={state.tripRequests} contact={state.contact} additional={state.additional} edit />
        </div>
        <aside>
          <BookingSummary vehicle={vehicle} criteria={criteria} quote={quote} title={t("Price Breakdown", "تفاصيل السعر")} />
          <section className={styles.card}><SectionHead icon="calendar" title={t("Cancellation Policy", "سياسة الإلغاء")} /><PolicyBox /><ul className={styles.list}>{tripPolicy.map((item) => <li key={item.en}>{bi(item)}</li>)}</ul></section>
          <div className={styles.card}>
            <label className={styles.check} htmlFor={termsId}><input id={termsId} type="checkbox" checked={state.termsAccepted} aria-invalid={showError && !state.termsAccepted ? true : undefined} aria-describedby={showError && !state.termsAccepted ? `${termsId}-error` : undefined} onChange={(event) => { carDemo.setTerms(event.target.checked); }} />{t("I accept the cancellation policy and trip terms.", "أوافق على سياسة الإلغاء وشروط الرحلة.")}</label>
            {showError && !state.termsAccepted && <span id={`${termsId}-error`} className={styles.fieldError} role="alert">{t("Accept the terms to continue.", "وافق على الشروط للمتابعة.")}</span>}
            <button type="button" className="button button--primary" onClick={() => { if (!state.termsAccepted) { setShowError(true); document.getElementById(termsId)?.focus(); } else navigate(`${BASE}/payment`); }}>{t("Continue to Payment", "المتابعة إلى الدفع")}<Icon name="arrowRight" className={styles.flip} aria-hidden="true" /></button>
            <Link to={`${BASE}/passengers`} className="button button--outline">{t("Back", "رجوع")}</Link>
          </div>
        </aside>
      </div>
    </Shell>
  );
}

/* ---------- 5. Payment (simulated: nothing is charged and no payment details are collected) ---------- */
export function CarWithDriverPayment() {
  const { t } = useText();
  const navigate = useNavigate();
  const { state, vehicle, quote, redirect } = useFlowGuard();
  const [busy, setBusy] = useState(false);
  const [showError, setShowError] = useState(false);
  const group = useId();
  if (redirect || !state.criteria || !vehicle) return <Navigate to={redirect ?? FLOW_START} replace />;
  if (!state.termsAccepted) return <Navigate to={`${BASE}/review`} replace />;
  const methodIcon: Record<PaymentMethod, IconName> = { card: "wallet", mada: "coins", bank: "building" };
  const methods: { id: PaymentMethod; name: string; note: string }[] = [
    { id: "card", name: t("Card", "بطاقة"), note: t("Simulated. No card number or details are asked for or stored.", "محاكاة. لا يتم طلب أو حفظ رقم البطاقة أو بياناتها.") },
    { id: "mada", name: t("Mada", "مدى"), note: t("Simulated. No card number or details are asked for or stored.", "محاكاة. لا يتم طلب أو حفظ رقم البطاقة أو بياناتها.") },
    { id: "bank", name: t("Bank transfer", "تحويل بنكي"), note: t("Simulated. No transfer is made and no bank details are shown.", "محاكاة. لا يتم أي تحويل ولا تُعرض بيانات بنكية.") },
  ];
  const save = async () => {
    if (!state.paymentMethod) { setShowError(true); document.getElementById(`${group}-card`)?.focus(); return; }
    if (!quote || !state.criteria) return;
    setBusy(true);
    const pax = Math.max(state.criteria.passengers, 1 + state.additional.length);
    const criteria = { ...state.criteria, passengers: pax, luggage: state.luggage };
    const booking = await getCarRentalService().saveRequest({
      criteria,
      draft: { vehicleId: vehicle.id, contact: state.contact, passengers: pax, luggage: state.luggage, stops: state.stops, tripRequests: state.tripRequests, additional: state.additional, packageId: packageOf(state.criteria), paymentMethod: state.paymentMethod },
      quote,
    });
    carDemo.addBooking(booking);
    navigate(`${BASE}/confirmation`);
  };
  return (
    <Shell title={t("Payment", "الدفع")} hero={<FlowHero title={t("Payment", "الدفع")} text={t("Choose how you would pay.", "اختر طريقة الدفع.")} parents={crumbs(t)} />}>
      <div className={styles.overlap}><Stepper current={5} /></div>
      <div className={styles.layout}>
        <div className={styles.stack} data-step="payment">
          <section className={styles.card}>
            <SectionHead icon="wallet" title={t("Select Payment Method", "اختر طريقة الدفع")} text={t("Choose how you would pay for this trip.", "اختر طريقة دفع هذه الرحلة.")} />
            <SimulatedNote>{t("This payment step is simulated. Nothing is charged, no card or bank details are collected, and no real payment gateway is used.", "خطوة الدفع هذه محاكاة. لا يتم خصم أي مبلغ ولا تُجمع بيانات بطاقة أو بنك ولا تُستخدم بوابة دفع حقيقية.")}</SimulatedNote>
            <fieldset className={styles.methods} style={{ display: "grid" }} aria-describedby={showError ? `${group}-error` : undefined}>
              <legend className={styles.visuallyHidden}>{t("Payment method", "طريقة الدفع")}</legend>
              {methods.map((method) => (
                <label key={method.id} className={styles.method}><input id={`${group}-${method.id}`} type="radio" name={group} checked={state.paymentMethod === method.id} onChange={() => carDemo.setPaymentMethod(method.id)} /><Icon name={methodIcon[method.id]} aria-hidden="true" /><span><strong>{method.name}</strong><small>{method.note}</small></span></label>
              ))}
            </fieldset>
            {showError && <span id={`${group}-error`} className={styles.fieldError} role="alert">{t("Choose a payment method to continue.", "اختر طريقة دفع للمتابعة.")}</span>}
            <div><Link to={`${BASE}/review`} className="button button--outline">{t("Back", "رجوع")}</Link></div>
          </section>
        </div>
        <aside>
          <BookingSummary vehicle={vehicle} criteria={state.criteria} quote={quote} />
          <button type="button" className={`button button--primary ${styles.payButton}`} disabled={busy || !quote} aria-busy={busy} onClick={() => void save()}>{busy ? t("Saving…", "جارٍ الحفظ…") : t("Complete simulated booking", "إتمام الحجز التجريبي")}</button>
        </aside>
      </div>
    </Shell>
  );
}

/* ---------- Shared booking views ---------- */
export function useStatusText() {
  const { t } = useLocale();
  return () => t("Request saved · not confirmed", "تم حفظ الطلب · غير مؤكد");
}
const methodName = (method: PaymentMethod | undefined, t: (en: string, ar: string) => string) => method === "card" ? t("Card (simulated)", "بطاقة (محاكاة)") : method === "mada" ? t("Mada (simulated)", "مدى (محاكاة)") : method === "bank" ? t("Bank transfer (simulated)", "تحويل بنكي (محاكاة)") : t("Not taken", "لم يتم التحصيل");
function BookingFacts({ booking }: { booking: DemoBooking }) {
  const { t, money } = useText();
  const vehicle = inventory.find((item) => item.id === booking.draft.vehicleId);
  const status = useStatusText();
  const d = booking.draft;
  return (
    <>
      {vehicle && <SummarySections criteria={booking.criteria} vehicle={vehicle} stops={d.stops ?? []} tripRequests={d.tripRequests ?? ""} contact={d.contact} additional={d.additional ?? []} />}
      <section className={styles.card}>
        <h2>{t("Payment", "الدفع")}</h2>
        <Dl rows={[[t("Status", "الحالة"), <span key="s" className={styles.pill} data-tone="pending">{status()}</span>], [t("Payment", "الدفع"), methodName(d.paymentMethod, t)], [t("Charged", "المبلغ المخصوم"), t("Nothing was charged", "لم يتم خصم أي مبلغ")], [t("Total (customer price)", "الإجمالي (سعر العميل)"), <span key="m" className={styles.money}>{money(booking.quote.total, booking.quote.currency)}</span>]]} />
      </section>
      <section className={styles.card}><h2>{t("Cancellation policy", "سياسة الإلغاء")}</h2><PolicyBox /></section>
    </>
  );
}
function CopyReference({ value }: { value: string }) {
  const { t } = useLocale();
  const [copied, setCopied] = useState(false);
  return <span className={styles.reference}><small>{t("Request reference", "مرجع الطلب")}</small><strong data-booking-reference><bdi dir="ltr">{value}</bdi>
    <button type="button" className={styles.copy} aria-label={t("Copy reference", "نسخ المرجع")} onClick={() => { void navigator.clipboard?.writeText(value).then(() => setCopied(true)).catch(() => undefined); }}><Icon name="copy" aria-hidden="true" /></button></strong>
    <span role="status" className={styles.muted}>{copied ? t("Copied", "تم النسخ") : ""}</span></span>;
}
const useCurrent = () => { const state = useCarDemo(); return state.bookings.find((item) => item.id === state.currentBookingId); };

/* ---------- 6. Confirmation (simulated: no supplier has confirmed anything) ---------- */
export function CarWithDriverConfirmation() {
  const { t, locale } = useText();
  const status = useStatusText();
  const booking = useCurrent();
  if (!booking) return <Navigate to={FLOW_START} replace />;
  const vehicle = inventory.find((item) => item.id === booking.draft.vehicleId);
  const actions: [string, IconName, string, boolean][] = [
    [`/transportation/with-driver/bookings/${booking.id}/voucher`, "printer", t("Print request summary", "طباعة ملخص الطلب"), false],
    ["/transportation/with-driver/bookings", "car", t("View my car bookings", "عرض حجوزات السيارات"), true],
    ["/contact", "headset", t("Contact our team", "تواصل مع فريقنا"), false],
    ["/", "home", t("Back to home", "العودة إلى الرئيسية"), true],
  ];
  const next: [IconName, string, string][] = [
    ["document", t("Request saved", "تم حفظ الطلب"), t("Kept until the page is reloaded.", "يبقى حتى إعادة تحميل الصفحة.")],
    ["headset", t("Contact our team", "تواصل مع فريقنا"), t("To complete a booking.", "لإتمام الحجز.")],
    ["check", t("Await confirmation", "انتظر التأكيد"), t("No supplier has confirmed yet.", "لم يؤكد أي مورد بعد.")],
    ["car", t("Your trip", "رحلتك"), dateLabel(booking.criteria.date, booking.criteria.time, locale)],
  ];
  return (
    <Shell title={t("Confirmation", "التأكيد")} hero={<FlowHero title={t("Request Recorded", "تم تسجيل الطلب")} text={t("Your car with chauffeur request is saved.", "تم حفظ طلب السيارة مع السائق.")} parents={crumbs(t)} />}>
      <div className={styles.overlap}><Stepper current={6} /></div>
      <div className={styles.layout}>
        <div className={styles.stack}>
          <div className={`${styles.card} ${styles.confirmCard}`} data-booking-status={booking.status} data-step="confirmation">
            <span className={styles.confirmMark}><Icon name="check" aria-hidden="true" /></span>
            <h2 className={styles.confirmTitle}>{t("Simulated booking recorded", "تم تسجيل الحجز التجريبي")}</h2>
            <p>{t("This is a simulated confirmation. It is not a confirmed reservation: no supplier has confirmed this trip and nothing has been charged.", "هذا تأكيد تجريبي. وهو ليس حجزًا مؤكدًا: لم يؤكد أي مورد هذه الرحلة ولم يتم خصم أي مبلغ.")}</p>
            <div className={styles.referenceBar}><CopyReference value={booking.reference} /><span><small className={styles.muted}>{t("Booking status", "حالة الحجز")}</small><span className={styles.pill} data-tone="pending">{status()}</span></span></div>
            <ul className={styles.tiles}>{actions.map(([to, icon, label, reset]) => <li key={to}><Link to={to} onClick={reset ? () => carDemo.resetDraft() : undefined}><Icon name={icon} aria-hidden="true" />{label}</Link></li>)}</ul>
          </div>
          <section className={styles.card}>
            <SectionHead icon="arrowRight" title={t("Next Steps", "الخطوات التالية")} />
            <ol className={styles.nextSteps}>{next.map(([icon, title, text]) => <li key={title}><Icon name={icon} aria-hidden="true" /><strong>{title}</strong><small>{text}</small></li>)}</ol>
          </section>
          <BookingFacts booking={booking} />
        </div>
        <aside>{vehicle && <BookingSummary vehicle={vehicle} criteria={booking.criteria} quote={booking.quote} />}</aside>
      </div>
    </Shell>
  );
}

/* ---------- 8. Printable summary (a voucher only once a booking service confirms bookings) ---------- */
export function CarWithDriverVoucher() {
  const { t, bi, locale, money } = useText();
  const { id = "" } = useParams();
  const state = useCarDemo();
  const booking = state.bookings.find((item) => item.id === id);
  if (!booking) return <Navigate to="/transportation/with-driver/bookings" replace />;
  const vehicle = inventory.find((item) => item.id === booking.draft.vehicleId);
  const c = booking.draft.contact;
  return (
    <Shell title={t("Booking request summary", "ملخص طلب الحجز")} trail={[...trail(t), { to: "/transportation/with-driver/bookings", label: t("My car bookings", "حجوزات السيارات") }]}>
      <div data-car-voucher className={styles.stack}>
        <div className={`${styles.actionsSplit} ${styles.noPrint}`}>
          <BackLink to={`/transportation/with-driver/bookings/${booking.id}`}>{t("Back to booking", "العودة إلى الحجز")}</BackLink>
          <div className={styles.actions}>
            <button type="button" className="button button--primary" onClick={() => window.print()}><Icon name="printer" aria-hidden="true" />{t("Print summary", "طباعة الملخص")}</button>
            <button type="button" className="button button--outline" onClick={() => window.print()}><Icon name="document" aria-hidden="true" />{t("Download PDF", "تنزيل PDF")}</button>
          </div>
        </div>
        <p className={`${styles.muted} ${styles.noPrint}`}>{t("To save a PDF, choose “Save as PDF” in the print dialog.", "لحفظ ملف PDF، اختر «حفظ كملف PDF» في نافذة الطباعة.")}</p>
        <article className={styles.voucher} aria-label={t("Car with driver booking request summary", "ملخص طلب حجز سيارة مع سائق")}>
          <div className={styles.voucherHead}>
            <BrandLogo withName />
            <div className={styles.voucherMeta}><small>{t("Request reference", "مرجع الطلب")}</small><strong><bdi dir="ltr">{booking.reference}</bdi></strong><small>{dateLabel(booking.createdAt.slice(0, 10), "", locale)}</small></div>
          </div>
          <p className={styles.voucherDemo} role="note" data-voucher-notice>{t("NOT A CONFIRMED RESERVATION — this summary is not a travel voucher. No payment was taken and no supplier has confirmed the booking.", "ليس حجزًا مؤكدًا — هذا الملخص ليس قسيمة سفر. لم يتم تحصيل أي مبلغ ولم يؤكد أي مورد الحجز.")}</p>
          <h2>{t("Car with driver", "سيارة مع سائق")} · {t(serviceMeta[booking.criteria.service].en, serviceMeta[booking.criteria.service].ar)}</h2>
          <section className={styles.voucherSection}><h3>{t("Vehicle", "السيارة")}</h3>{vehicle && <Dl rows={[[t("Vehicle", "السيارة"), bi(vehicle.name)], [t("Capacity", "السعة"), t(`${vehicle.seats} passengers · ${vehicle.bags} bags`, `${vehicle.seats} ركاب · ${vehicle.bags} حقائب`)], [t("Driver", "السائق"), t("Professional driver", "سائق محترف")]]} />}</section>
          <section className={styles.voucherSection}><h3>{t("Trip", "الرحلة")}</h3><Dl rows={[...tripRows(booking.criteria, t, locale), ...(booking.draft.stops ?? []).map((stop, index): [string, React.ReactNode] => [t(`Stop ${index + 1}`, `التوقف ${index + 1}`), <bdi key={index}>{stop}</bdi>])]} /></section>
          <section className={styles.voucherSection}><h3>{t("Passenger", "الراكب")}</h3><Dl rows={[[t("Name", "الاسم"), <bdi key="n">{c.fullName}</bdi>], [t("Email", "البريد الإلكتروني"), <bdi key="e" dir="ltr">{c.email}</bdi>], [t("Phone", "الهاتف"), <bdi key="p" dir="ltr">{c.dial} {c.phone}</bdi>], [t("Passengers / luggage", "الركاب / الحقائب"), `${booking.draft.passengers} / ${booking.draft.luggage}`]]} /></section>
          <section className={styles.voucherSection}><h3>{t("Price", "السعر")}</h3><Dl rows={[[t("Status", "الحالة"), t("Not confirmed · payment not taken", "غير مؤكد · لم يتم التحصيل")], [t("Indicative total (customer price)", "الإجمالي الاسترشادي (سعر العميل)"), money(booking.quote.total, booking.quote.currency)]]} /></section>
          <section className={styles.voucherSection}><h3>{t("Cancellation policy", "سياسة الإلغاء")}</h3><p>{bi(cancellationPolicy.text)}</p></section>
          <section className={styles.voucherSection}><h3>{t("Terms", "الشروط")}</h3><ul className={styles.list}>{tripPolicy.map((item) => <li key={item.en}>{bi(item)}</li>)}</ul></section>
          <p className={styles.muted}>{t("Prepared by Royal Vacation.", "أعدّته رويال فاكيشن.")}</p>
        </article>
      </div>
    </Shell>
  );
}

/* ---------- 9. My car bookings ---------- */
export function CarWithDriverBookings() {
  const { t, bi, money } = useText();
  const { bookings } = useCarDemo();
  const status = useStatusText();
  return (
    <Shell title={t("My car bookings", "حجوزات السيارات")} trail={trail(t)}>
      <div className={styles.head}><h1>{t("My car bookings", "حجوزات السيارات")}</h1><p>{t("Your simulated requests. They aren't confirmed reservations, and they're cleared when the page is reloaded.", "طلباتك التجريبية. وهي ليست حجوزات مؤكدة، وتُمسح عند إعادة تحميل الصفحة.")}</p></div>
      {bookings.length === 0 ? <div className={styles.state} data-state="empty"><strong>{t("No car bookings yet", "لا توجد حجوزات سيارات بعد")}</strong><Link to="/transportation" className="button button--primary">{t("Search vehicles", "البحث عن سيارات")}</Link></div> : (
        <ul className={styles.results}>{bookings.map((booking) => { const vehicle = inventory.find((item) => item.id === booking.draft.vehicleId); return (
          <li key={booking.id} className={styles.bookingRow} data-booking-row>
            <div><h3>{vehicle ? bi(vehicle.name) : ""} · <bdi dir="ltr">{booking.reference}</bdi></h3><p className={styles.muted}>{t(serviceMeta[booking.criteria.service].en, serviceMeta[booking.criteria.service].ar)} · {dateLabel(booking.criteria.date, booking.criteria.time, "en")} · {money(booking.quote.total, booking.quote.currency)}</p><span className={styles.pill} data-tone="pending">{status()}</span></div>
            <Link to={`/transportation/with-driver/bookings/${booking.id}`} className="button button--outline">{t("View details", "عرض التفاصيل")}</Link>
          </li>); })}</ul>
      )}
    </Shell>
  );
}

export function CarWithDriverBookingDetails() {
  const { t, locale } = useText();
  const { id = "" } = useParams();
  const { bookings } = useCarDemo();
  const status = useStatusText();
  const booking = bookings.find((item) => item.id === id);
  if (!booking) return <Shell title={t("Booking not found", "الحجز غير موجود")} trail={trail(t)}><div className={styles.state} role="alert"><strong>{t("This booking wasn't found", "لم يتم العثور على هذا الحجز")}</strong><Link to="/transportation/with-driver/bookings" className="button button--outline">{t("My car bookings", "حجوزات السيارات")}</Link></div></Shell>;
  const stepName = { created: t("Booking created", "تم إنشاء الحجز"), payment: t("Payment", "الدفع"), confirmed: t("Confirmation", "التأكيد"), completed: t("Trip completed", "اكتملت الرحلة") };
  const stateText = { done: t("Done", "تم"), upcoming: t("Not started", "لم يبدأ") };
  return (
    <Shell title={t("Booking details", "تفاصيل الحجز")} trail={[...trail(t), { to: "/transportation/with-driver/bookings", label: t("My car bookings", "حجوزات السيارات") }]}>
      <div className={styles.banner} data-tone="pending">
        <div><h2>{status()}</h2><p>{t("Created", "تاريخ الإنشاء")}: {dateLabel(booking.createdAt.slice(0, 10), booking.createdAt.slice(11, 16), locale)}</p></div>
        <CopyReference value={booking.reference} />
      </div>
      <div className={styles.layout}>
        <div className={styles.stack}>
          <BookingFacts booking={booking} />
          <section className={styles.card}><h2>{t("Status timeline", "الجدول الزمني للحالة")}</h2>
            <ol className={styles.timeline}>{booking.timeline.map((event) => <li key={event.key} data-state={event.state}><span>{stepName[event.key]}</span><small>{stateText[event.state]}</small></li>)}</ol></section>
        </div>
        <aside>
          <PriceSummary quote={booking.quote} />
          <div className={`${styles.card} ${styles.actions}`} style={{ display: "grid" }}>
            <Link to={`/transportation/with-driver/bookings/${booking.id}/voucher`} className="button button--primary"><Icon name="printer" aria-hidden="true" />{t("Print request summary", "طباعة ملخص الطلب")}</Link>
            <Link to="/contact" className="button button--primary"><Icon name="headset" aria-hidden="true" />{t("Contact our team", "تواصل مع فريقنا")}</Link>
          </div>
        </aside>
      </div>
    </Shell>
  );
}
