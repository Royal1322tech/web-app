import { useEffect, useId, useState } from "react";
import { Link, Navigate, useNavigate, useParams } from "react-router-dom";
import { BrandLogo } from "@/components/brand-logo";
import { BackLink } from "@/components/ui/back-link";
import { Icon } from "@/components/ui/icon";
import { useLocale } from "@/features/localization/locale-provider";
import { cancellationPolicy, dialCodes, vehicles as inventory, tripPolicy } from "./mock-data";
import { getCarRentalService } from "./service";
import { carDemo, useCarDemo } from "./store";
import { Counter, dateLabel, Dl, Notice, LocationMap, MiniVehicle, PolicyBox, PriceSummary, serviceMeta, Shell, Stepper, styles, tripRows, useText } from "./ui";
import { validateBooking, type Errors } from "./validation";
import type { DemoBooking, Quote, SearchCriteria, Vehicle } from "./types";

/** The live quote for the chosen vehicle, through the service boundary. */
function useQuote(vehicle: Vehicle | undefined, criteria: SearchCriteria | null) {
  const [quote, setQuote] = useState<Quote | null>(null);
  useEffect(() => {
    if (!vehicle || !criteria) return;
    let live = true;
    void getCarRentalService().quote(vehicle.id, criteria).then((value) => { if (live) setQuote(value); });
    return () => { live = false; };
  }, [vehicle, criteria]);
  return quote;
}
function useDraft() {
  const state = useCarDemo();
  const vehicle = inventory.find((item) => item.id === state.vehicleId);
  const quote = useQuote(vehicle, state.criteria);
  return { state, vehicle, quote };
}
const trail = (t: (en: string, ar: string) => string) => [{ to: "/transportation", label: t("Car with driver", "سيارة مع سائق") }];

/* ---------- 4. Booking details ---------- */
export function CarWithDriverBooking() {
  const { t, locale } = useText();
  const navigate = useNavigate();
  const { state, vehicle, quote } = useDraft();
  const [errors, setErrors] = useState<Errors>({});
  const [submitted, setSubmitted] = useState(false);
  const id = useId();
  if (!state.criteria || !vehicle) return <Navigate to={state.criteria ? "/transportation/with-driver/search" : "/transportation"} replace />;
  const { contact, passengers, luggage } = state;
  const check = (c = contact, p = passengers, l = luggage) => validateBooking(c, p, l, vehicle, t);
  const change = (patch: Partial<typeof contact>) => { const next = { ...contact, ...patch }; carDemo.setBooking({ contact: next }); if (submitted) setErrors(check(next)); };
  const props = (key: string) => ({ id: `${id}-${key}`, "aria-invalid": errors[key] ? true : undefined, "aria-describedby": errors[key] ? `${id}-${key}-error` : undefined });
  const msg = (key: string) => errors[key] ? <span id={`${id}-${key}-error`} className={styles.fieldError} role="alert">{errors[key]}</span> : null;
  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    setSubmitted(true);
    const found = check();
    setErrors(found);
    const first = Object.keys(found)[0];
    if (first) document.getElementById(`${id}-${first}`)?.focus(); else navigate("/transportation/with-driver/review");
  };
  return (
    <Shell title={t("Booking details", "تفاصيل الحجز")} trail={trail(t)}>
      <Stepper current={2} />
      <div className={styles.layout}>
        <form className={styles.stack} onSubmit={submit} noValidate data-booking-form>
          <section className={styles.card}>
            <h2>{t("Trip information", "معلومات الرحلة")}</h2>
            <Dl rows={tripRows(state.criteria, t, locale)} />
            <LocationMap criteria={state.criteria} label={t("Trip map", "خريطة الرحلة")} />
            <div className={styles.fields}>
              <Counter id={`${id}-passengers`} label={t("Passengers", "الركاب")} value={passengers} min={1} max={vehicle.seats} onChange={(value) => { carDemo.setBooking({ passengers: value }); if (submitted) setErrors(check(contact, value, luggage)); }} error={errors.passengers} />
              <Counter id={`${id}-luggage`} label={t("Luggage", "الحقائب")} value={luggage} min={0} max={vehicle.bags} onChange={(value) => { carDemo.setBooking({ luggage: value }); if (submitted) setErrors(check(contact, passengers, value)); }} error={errors.luggage} />
            </div>
          </section>
          <section className={styles.card}>
            <h2>{t("Passenger & contact details", "بيانات الراكب والتواصل")}</h2>
            <div className={styles.fields}>
              <label className={`${styles.field} ${styles.full}`}>{t("Full name", "الاسم الكامل")}<input className="input" {...props("fullName")} value={contact.fullName} onChange={(event) => change({ fullName: event.target.value })} autoComplete="name" maxLength={120} />{msg("fullName")}</label>
              <label className={`${styles.field} ${styles.full}`}>{t("Email", "البريد الإلكتروني")}<input className="input" type="email" dir="ltr" {...props("email")} value={contact.email} onChange={(event) => change({ email: event.target.value })} autoComplete="email" maxLength={254} />{msg("email")}</label>
              <div className={styles.full}>
                <span className={styles.field} id={`${id}-phone-label`}>{t("Phone", "الهاتف")}</span>
                <div style={{ display: "grid", gridTemplateColumns: "110px minmax(0, 1fr)", gap: "var(--space-2)" }}>
                  <select aria-label={t("Country code", "رمز الدولة")} value={contact.dial} onChange={(event) => change({ dial: event.target.value })} dir="ltr">{dialCodes.map((code) => <option key={code} value={code}>{code}</option>)}</select>
                  <input className="input" type="tel" inputMode="tel" dir="ltr" {...props("phone")} aria-labelledby={`${id}-phone-label`} value={contact.phone} onChange={(event) => change({ phone: event.target.value })} autoComplete="tel-national" maxLength={20} />
                </div>
                {msg("phone")}
              </div>
              <label className={`${styles.field} ${styles.full}`}>{t("Company (optional)", "الشركة (اختياري)")}<input className="input" {...props("company")} value={contact.company} onChange={(event) => change({ company: event.target.value })} autoComplete="organization" maxLength={120} />{msg("company")}</label>
              <label className={`${styles.field} ${styles.full}`}>{t("Special requests (optional)", "طلبات خاصة (اختياري)")}<textarea className="input" {...props("requests")} value={contact.requests} onChange={(event) => change({ requests: event.target.value })} maxLength={300} /><small>{contact.requests.length}/300</small>{msg("requests")}</label>
            </div>
          </section>
          {submitted && Object.keys(errors).length > 0 && <p className={styles.formErrors} role="alert">{t("Please correct the highlighted fields.", "يرجى تصحيح الحقول المحددة.")}</p>}
          <div className={styles.actionsSplit}>
            <Link to={`/transportation/with-driver/vehicles/${vehicle.id}`} className="button button--outline">{t("Back", "رجوع")}</Link>
            <button type="submit" className="button button--primary">{t("Continue to review", "المتابعة إلى المراجعة")}</button>
          </div>
        </form>
        <aside><MiniVehicle vehicle={vehicle} />{quote && <PriceSummary quote={quote} />}<PolicyBox /></aside>
      </div>
    </Shell>
  );
}

/* ---------- 5. Review ---------- */
export function CarWithDriverReview() {
  const { t, bi, locale } = useText();
  const navigate = useNavigate();
  const { state, vehicle, quote } = useDraft();
  const [showError, setShowError] = useState(false);
  const termsId = useId();
  if (!state.criteria || !vehicle) return <Navigate to={state.criteria ? "/transportation/with-driver/search" : "/transportation"} replace />;
  if (Object.keys(validateBooking(state.contact, state.passengers, state.luggage, vehicle, t)).length) return <Navigate to="/transportation/with-driver/booking" replace />;
  const { contact } = state;
  return (
    <Shell title={t("Review & confirm", "المراجعة والتأكيد")} trail={trail(t)}>
      <Notice />
      <Stepper current={3} />
      <div className={styles.layout}>
        <div className={styles.stack}>
          <MiniVehicle vehicle={vehicle} />
          <section className={styles.card}><h2>{t("Trip information", "معلومات الرحلة")}</h2><Dl rows={tripRows(state.criteria, t, locale)} /><LocationMap criteria={state.criteria} label={t("Trip map", "خريطة الرحلة")} /></section>
          <section className={styles.card} data-review-contact>
            <div className={styles.cardTitle}><h2>{t("Passenger & contact", "الراكب والتواصل")}</h2></div>
            <Dl rows={[
              [t("Full name", "الاسم الكامل"), <bdi key="n">{contact.fullName}</bdi>], [t("Email", "البريد الإلكتروني"), <bdi key="e" dir="ltr">{contact.email}</bdi>],
              [t("Phone", "الهاتف"), <bdi key="p" dir="ltr">{contact.dial} {contact.phone}</bdi>],
              ...(contact.company ? [[t("Company", "الشركة"), <bdi key="c">{contact.company}</bdi>] as [string, React.ReactNode]] : []),
              ...(contact.requests ? [[t("Special requests", "طلبات خاصة"), <bdi key="r">{contact.requests}</bdi>] as [string, React.ReactNode]] : []),
              [t("Passengers / luggage", "الركاب / الحقائب"), `${state.passengers} / ${state.luggage}`],
            ]} />
            <Link to="/transportation/with-driver/booking" className="button button--outline">{t("Edit booking details", "تعديل بيانات الحجز")}</Link>
          </section>
          <section className={styles.card}><h2>{t("Cancellation terms", "شروط الإلغاء")}</h2><PolicyBox /><ul className={styles.list}>{tripPolicy.map((item) => <li key={item.en}>{bi(item)}</li>)}</ul></section>
          <div className={styles.stack}>
            <label className={styles.check} htmlFor={termsId}><input id={termsId} type="checkbox" checked={state.termsAccepted} aria-invalid={showError && !state.termsAccepted ? true : undefined} aria-describedby={showError && !state.termsAccepted ? `${termsId}-error` : undefined} onChange={(event) => { carDemo.setTerms(event.target.checked); }} />{t("I accept the cancellation policy and trip terms.", "أوافق على سياسة الإلغاء وشروط الرحلة.")}</label>
            {showError && !state.termsAccepted && <span id={`${termsId}-error`} className={styles.fieldError} role="alert">{t("Accept the terms to continue.", "وافق على الشروط للمتابعة.")}</span>}
          </div>
          <div className={styles.actionsSplit}>
            <Link to="/transportation/with-driver/booking" className="button button--outline">{t("Back", "رجوع")}</Link>
            <button type="button" className="button button--primary" onClick={() => { if (!state.termsAccepted) { setShowError(true); document.getElementById(termsId)?.focus(); } else navigate("/transportation/with-driver/payment"); }}>{t("Proceed to payment", "المتابعة إلى الدفع")}</button>
          </div>
        </div>
        <aside>{quote && <PriceSummary quote={quote} />}</aside>
      </div>
    </Shell>
  );
}

/* ---------- 6. Payment (not available yet) ---------- */
export function CarWithDriverPayment() {
  const { t } = useText();
  const navigate = useNavigate();
  const { state, vehicle, quote } = useDraft();
  const [busy, setBusy] = useState(false);
  if (!state.criteria || !vehicle) return <Navigate to={state.criteria ? "/transportation/with-driver/search" : "/transportation"} replace />;
  if (!state.termsAccepted) return <Navigate to="/transportation/with-driver/review" replace />;
  const save = async () => {
    if (!quote || !state.criteria) return;
    setBusy(true);
    const booking = await getCarRentalService().saveRequest({ criteria: state.criteria, draft: { vehicleId: vehicle.id, contact: state.contact, passengers: state.passengers, luggage: state.luggage }, quote });
    carDemo.addBooking(booking);
    navigate("/transportation/with-driver/confirmation");
  };
  const methods = [[t("Company wallet", "محفظة الشركة"), t("Not available yet.", "غير متاح حاليًا.")], [t("Credit account", "حساب الائتمان"), t("Not available yet.", "غير متاح حاليًا.")], [t("Online payment", "الدفع الإلكتروني"), t("Not available yet. No card details are collected.", "غير متاح حاليًا. لا يتم جمع بيانات البطاقة.")]];
  return (
    <Shell title={t("Payment", "الدفع")} trail={trail(t)}>
      <Stepper current={4} />
      <div className={styles.layout}>
        <div className={styles.stack}>
          <fieldset className={`${styles.card} ${styles.methods}`} style={{ display: "grid" }}>
            <legend>{t("Payment method", "طريقة الدفع")}</legend>
            {methods.map(([name, note]) => (
              // The label text sits in nested elements (title and note); the control is nested in the label.
              // eslint-disable-next-line jsx-a11y/label-has-associated-control
              <label key={name} className={styles.method} aria-disabled="true"><input type="radio" name="method" disabled /><span><strong>{name}</strong><small>{note}</small></span></label>
            ))}
          </fieldset>
          <section className={styles.card} data-payment-unavailable>
            <h2>{t("Online payment isn't available yet", "الدفع الإلكتروني غير متاح حاليًا")}</h2>
            <p>{t("Save your request, then contact our team to complete the booking. Nothing is charged or reserved yet.", "احفظ طلبك ثم تواصل مع فريقنا لإتمام الحجز. لا يتم خصم أو حجز أي شيء حتى الآن.")}</p>
          </section>
          <div className={styles.actionsSplit}>
            <Link to="/transportation/with-driver/review" className="button button--outline">{t("Back to review", "العودة إلى المراجعة")}</Link>
            <button type="button" className="button button--primary" disabled={busy || !quote} aria-busy={busy} onClick={() => void save()}>{busy ? t("Saving…", "جارٍ الحفظ…") : t("Save booking request", "حفظ طلب الحجز")}</button>
          </div>
        </div>
        <aside><MiniVehicle vehicle={vehicle} />{quote && <PriceSummary quote={quote} />}</aside>
      </div>
    </Shell>
  );
}

/* ---------- Shared booking views ---------- */
export function useStatusText() {
  const { t } = useLocale();
  return () => t("Request saved · not confirmed", "تم حفظ الطلب · غير مؤكد");
}
function BookingFacts({ booking }: { booking: DemoBooking }) {
  const { t, money, locale } = useText();
  const vehicle = inventory.find((item) => item.id === booking.draft.vehicleId);
  const status = useStatusText();
  return (
    <>
      {vehicle && <MiniVehicle vehicle={vehicle} />}
      <section className={styles.card}><h2>{t("Trip information", "معلومات الرحلة")}</h2><Dl rows={tripRows(booking.criteria, t, locale)} /></section>
      <section className={styles.card}>
        <h2>{t("Passenger & contact", "الراكب والتواصل")}</h2>
        <Dl rows={[[t("Full name", "الاسم الكامل"), <bdi key="n">{booking.draft.contact.fullName}</bdi>], [t("Email", "البريد الإلكتروني"), <bdi key="e" dir="ltr">{booking.draft.contact.email}</bdi>], [t("Phone", "الهاتف"), <bdi key="p" dir="ltr">{booking.draft.contact.dial} {booking.draft.contact.phone}</bdi>]]} />
      </section>
      <section className={styles.card}>
        <h2>{t("Payment", "الدفع")}</h2>
        <Dl rows={[[t("Status", "الحالة"), <span key="s" className={styles.pill} data-tone="pending">{status()}</span>], [t("Payment", "الدفع"), t("Not taken", "لم يتم التحصيل")], [t("Indicative total (customer price)", "الإجمالي الاسترشادي (سعر العميل)"), <span key="m" className={styles.money}>{money(booking.quote.totalCents)}</span>]]} />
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

/* ---------- 7. Request saved (no confirmation until a booking service exists) ---------- */
export function CarWithDriverConfirmation() {
  const { t, locale } = useText();
  const booking = useCurrent();
  if (!booking) return <Navigate to="/transportation" replace />;
  return (
    <Shell title={t("Booking request", "طلب الحجز")} trail={trail(t)}>
      <Stepper current={5} />
      <div className={styles.banner} data-tone="pending" data-booking-status={booking.status}>
        <Icon name="hourglass" aria-hidden="true" />
        <div><h2>{t("Booking request saved", "تم حفظ طلب الحجز")}</h2><p>{t("This is not a confirmed reservation yet, and nothing has been charged. Contact our team to complete your booking.", "هذا ليس حجزًا مؤكدًا بعد، ولم يتم خصم أي مبلغ. تواصل مع فريقنا لإتمام حجزك.")}</p><span className={styles.muted}>{dateLabel(booking.createdAt.slice(0, 10), booking.createdAt.slice(11, 16), locale)}</span></div>
        <CopyReference value={booking.reference} />
      </div>
      <div className={styles.layout}>
        <div className={styles.stack}><BookingFacts booking={booking} /></div>
        <aside>
          <PriceSummary quote={booking.quote} />
          <div className={`${styles.card} ${styles.actions}`} style={{ display: "grid" }}>
            <Link to="/contact" className="button button--primary"><Icon name="headset" aria-hidden="true" />{t("Contact our team", "تواصل مع فريقنا")}</Link>
            <Link to={`/transportation/with-driver/bookings/${booking.id}/voucher`} className="button button--outline"><Icon name="printer" aria-hidden="true" />{t("Print request summary", "طباعة ملخص الطلب")}</Link>
            <Link to="/transportation/with-driver/bookings" className="button button--outline" onClick={() => carDemo.resetDraft()}>{t("View my car bookings", "عرض حجوزات السيارات")}</Link>
            <Link to="/" className="button button--outline" onClick={() => carDemo.resetDraft()}><Icon name="home" aria-hidden="true" />{t("Back to home", "العودة إلى الرئيسية")}</Link>
          </div>
        </aside>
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
          <section className={styles.voucherSection}><h3>{t("Trip", "الرحلة")}</h3><Dl rows={tripRows(booking.criteria, t, locale)} /></section>
          <section className={styles.voucherSection}><h3>{t("Passenger", "الراكب")}</h3><Dl rows={[[t("Name", "الاسم"), <bdi key="n">{c.fullName}</bdi>], [t("Email", "البريد الإلكتروني"), <bdi key="e" dir="ltr">{c.email}</bdi>], [t("Phone", "الهاتف"), <bdi key="p" dir="ltr">{c.dial} {c.phone}</bdi>], [t("Passengers / luggage", "الركاب / الحقائب"), `${booking.draft.passengers} / ${booking.draft.luggage}`]]} /></section>
          <section className={styles.voucherSection}><h3>{t("Price", "السعر")}</h3><Dl rows={[[t("Status", "الحالة"), t("Not confirmed · payment not taken", "غير مؤكد · لم يتم التحصيل")], [t("Indicative total (customer price)", "الإجمالي الاسترشادي (سعر العميل)"), money(booking.quote.totalCents)]]} /></section>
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
      <div className={styles.head}><h1>{t("My car bookings", "حجوزات السيارات")}</h1><p>{t("Your saved requests. They aren't confirmed reservations yet.", "طلباتك المحفوظة. وهي ليست حجوزات مؤكدة بعد.")}</p></div>
      {bookings.length === 0 ? <div className={styles.state} data-state="empty"><strong>{t("No car bookings yet", "لا توجد حجوزات سيارات بعد")}</strong><Link to="/transportation" className="button button--primary">{t("Search vehicles", "البحث عن سيارات")}</Link></div> : (
        <ul className={styles.results}>{bookings.map((booking) => { const vehicle = inventory.find((item) => item.id === booking.draft.vehicleId); return (
          <li key={booking.id} className={styles.bookingRow} data-booking-row>
            <div><h3>{vehicle ? bi(vehicle.name) : ""} · <bdi dir="ltr">{booking.reference}</bdi></h3><p className={styles.muted}>{t(serviceMeta[booking.criteria.service].en, serviceMeta[booking.criteria.service].ar)} · {dateLabel(booking.criteria.date, booking.criteria.time, "en")} · {money(booking.quote.totalCents)}</p><span className={styles.pill} data-tone="pending">{status()}</span></div>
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
