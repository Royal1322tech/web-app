import { useEffect, useId, useRef, useState } from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import { BackLink } from "@/components/ui/back-link";
import { SystemState } from "@/components/ui/system-state";
import { b2bSession, useB2BSession } from "@/features/auth/b2b-session";
import { CatalogShell } from "@/features/hotels/components/catalog-shell";
import { mealLabel } from "@/features/hotels/lib/live-hotels";
import { readStayQuery } from "@/features/hotels/lib/stay-query";
import { useLocale } from "@/features/localization/locale-provider";
import { ApiError } from "@/lib/api/client";
import { useB2BResource } from "@/lib/api/use-b2b-resource";
import { formatCalendarDate } from "@/lib/format-date";
import { stayDateIssue, toLocalDay } from "@/lib/stay-dates";
import "@/features/demo/workspace.css";
import {
  classifyOfflineError,
  fetchOffers,
  formatMinor,
  isDefinitiveSubmitFailure,
  newOfflineKey,
  offersQuery,
  offlineFailureText,
  requestQuote,
  submitOfflineBooking,
  type OfflineFailure,
  type OfflineQuote,
  type OfflineSubmitted,
  type OfflineStay,
} from "../api/b2b-offline";
import type { OfflineCard } from "../api/offline-cards";
import { AWAITING, offlineHeadline } from "../offline-labels";
import { useBankAccounts } from "@/features/finance/use-bank-accounts";
import { clearPending, readPending, savePending, type PendingSubmission } from "../pending-submission";
import { OfflineBankTransfer } from "./offline-bank-transfer";
import { OfflineBoundary } from "./offline-boundary";
import { OfflinePhoto } from "./offline-photo";
import { OfflineRequestForm, type OfflineDetails } from "./offline-request-form";
import rooms from "@/features/hotels/components/hotel-rooms-page.module.css";
import styles from "./offline.module.css";

const QUOTE_LIFETIME_MS = 15 * 60 * 1000;
const clock = () => Date.now();

/** A Royal offline property: its offers for the searched stay, then price and terms, guests and the request. */
export function OfflineOffersPage() {
  const { t } = useLocale();
  const { propertyId = "" } = useParams();
  const [query] = useSearchParams();
  const session = useB2BSession();
  const scope = session.status === "active" ? `${session.identity.company.id}:${session.identity.user.id}` : "";
  const criteria = readStayQuery(query);
  const residency = criteria?.nationality?.trim().toLowerCase() ?? "";
  const valid = !!criteria && /^[a-z]{2}$/.test(residency) && !stayDateIssue(criteria.checkIn, criteria.checkOut, toLocalDay(new Date()))
    && criteria.rooms.every((room) => room.childAges.every((age) => age !== null && Number.isInteger(Number(age))));
  const stay: OfflineStay | null = valid ? {
    checkin: criteria.checkIn, checkout: criteria.checkOut, residency,
    rooms: criteria.rooms.map((room) => ({ adults: room.adults, children: room.childAges.map(Number) })),
  } : null;
  const back = criteria ? `/search?${query}` : "/search";
  const title = t("Royal offline deal", "عرض رويال المباشر");

  return (
    <CatalogShell title={title} trail={[{ to: back, label: t("Search Results", "نتائج البحث") }]}>
      <div className={rooms.page} data-offline-page>
        <BackLink to={back}>{t("Back to search results", "العودة إلى نتائج البحث")}</BackLink>
        {!stay || !scope
          ? <SystemState title={t("These offers can't be shown", "لا يمكن عرض هذه العروض")} description={t("The dates, nationality or guests in this link aren't valid. Search again to choose them.", "التواريخ أو الجنسية أو النزلاء في هذا الرابط غير صالحة. ابحث مرة أخرى لاختيارها.")}><Link className="button button--primary" to={back}>{t("Search hotels", "ابحث عن فنادق")}</Link></SystemState>
          : <OfflineBoundary key={`${scope}:${propertyId}:${offersQuery(stay)}`}><OfferFlow scope={scope} propertyId={propertyId} stay={stay} /></OfflineBoundary>}
      </div>
    </CatalogShell>
  );
}

type Stage = "offers" | "terms" | "guests";

function OfferFlow({ scope, propertyId, stay }: { scope: string; propertyId: string; stay: OfflineStay }) {
  const { t, locale } = useLocale();
  const lang = locale === "ar" ? "ar" : "en";
  const headingId = useId();
  const offers = useB2BResource<OfflineCard[], OfflineFailure>(`offline:${propertyId}:${offersQuery(stay)}`, (token, signal) => fetchOffers(propertyId, stay, { token, signal }), classifyOfflineError);
  const [stage, setStage] = useState<Stage>("offers");
  const [quote, setQuote] = useState<{ data: OfflineQuote; deadline: number } | null>(null);
  const [stale, setStale] = useState(false);
  const [accepted, setAccepted] = useState(false);
  const [repriced, setRepriced] = useState<{ from: number; to: number } | null>(null);
  const [acceptError, setAcceptError] = useState(false);
  const [quoting, setQuoting] = useState<string | null>(null);
  const [failure, setFailure] = useState<OfflineFailure | null>(null);
  const [sending, setSending] = useState(false);
  const [done, setDone] = useState<OfflineSubmitted | null>(null);
  // A request whose outcome is unknown, possibly from before a reload: it must be settled first.
  const [pending, setPending] = useState<PendingSubmission | null>(() => readPending(scope));
  const [now, setNow] = useState(clock);
  const busy = useRef(false);
  const quoteRequest = useRef<AbortController | null>(null);
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => () => quoteRequest.current?.abort(), []);

  // Bank transfer is offered only when the backend has USD accounts for it (a disabled feature answers 403/404).
  const bankAccounts = useBankAccounts(!!quote, lang, "USD");
  const bank = bankAccounts.state.status === "ready" ? "ready" : bankAccounts.state.status === "loading" ? "checking" : "unavailable";

  const expired = !!quote && (stale || now >= quote.deadline);
  useEffect(() => {
    if (!quote || done || expired) return;
    const timer = setInterval(() => setNow(clock()), 1000);
    return () => clearInterval(timer);
  }, [quote, done, expired]);

  // Each step (and the result) starts at its heading, for keyboard and screen reader users.
  const step = done ? "done" : stage;
  const first = useRef(true);
  useEffect(() => {
    if (first.current) { first.current = false; return; }
    const heading = root.current?.querySelector<HTMLElement>("[data-step-heading]");
    heading?.scrollIntoView({ block: "nearest" });
    heading?.focus({ preventScroll: true });
  }, [step]);

  async function getQuote(offerId: string) {
    const token = b2bSession.token();
    if (!token || quoteRequest.current) return;
    const controller = new AbortController();
    quoteRequest.current = controller;
    setQuoting(offerId);
    setFailure(null);
    try {
      const data = await requestQuote(offerId, stay, { token, signal: controller.signal, locale: lang });
      if (controller.signal.aborted) return;
      const received = clock();
      // The server decides expiry; this only greys the button out. A skewed device clock gets the full 15 minutes.
      const lifetime = Date.parse(data.expires_at) - received;
      setQuote({ data, deadline: received + (lifetime > 0 && lifetime <= QUOTE_LIFETIME_MS ? lifetime : QUOTE_LIFETIME_MS) });
      setNow(received);
      setStale(false);
      // A new price is shown next to the one already reviewed, and has to be accepted again.
      setRepriced(quote && quote.data.offer_id === data.offer_id && quote.data.total_minor !== data.total_minor ? { from: quote.data.total_minor, to: data.total_minor } : null);
      setAccepted(false);
      setAcceptError(false);
      setStage("terms");
    } catch (error) {
      if (controller.signal.aborted) return;
      const kind = classifyOfflineError(error);
      setFailure(kind);
      // The quote is only marked stale: the guest details stay for the next offer.
      if (kind === "inventory" || kind === "not_found") { setStale(true); setStage("offers"); offers.retry(); }
    } finally {
      if (quoteRequest.current === controller) quoteRequest.current = null;
      setQuoting(null);
    }
  }

  /** Sends one saved submission (new, or the same key and body again). Returns the server's field errors. */
  async function send(record: PendingSubmission) {
    const token = b2bSession.token();
    if (busy.current || !token) return null;
    busy.current = true;
    setSending(true);
    setFailure(null);
    savePending(record);
    try {
      const booking = await submitOfflineBooking(record.body, record.key, { token, locale: lang });
      clearPending();
      setPending(null);
      setDone(booking);
      return null;
    } catch (error) {
      const kind = classifyOfflineError(error);
      if (isDefinitiveSubmitFailure(kind)) { clearPending(); setPending(null); }
      else setPending(record);
      setFailure(kind);
      if (kind === "quote_expired" || kind === "quote_changed") { setStale(true); setAccepted(false); if (quote) setStage("terms"); }
      if (kind === "inventory") { setStale(true); setStage("offers"); offers.retry(); }
      // Unknown outcome: take the user to the one safe next action.
      if (!isDefinitiveSubmitFailure(kind)) requestAnimationFrame(() => root.current?.querySelector<HTMLElement>("[data-pending-submission]")?.focus());
      return kind === "validation" && error instanceof ApiError ? error.fieldErrors : null;
    } finally {
      busy.current = false;
      setSending(false);
    }
  }

  const submit = (details: OfflineDetails) => {
    if (!quote || expired || pending) return Promise.resolve(null);
    return send({
      scope,
      key: newOfflineKey(),
      hotelName: quote.data.hotel_name,
      body: { quote_token: quote.data.quote_token, accepted_total_minor: quote.data.total_minor, accepted_policy_version: quote.data.policy_version, ...details },
    });
  };

  const failureNote = failure && <p className={rooms.draftError} role="alert" data-offline-failure={failure}>{t(...offlineFailureText[failure])}</p>;

  if (done) {
    const awaitingTransfer = done.payment_status === "awaiting_transfer";
    const total = done.total_minor ?? quote?.data.total_minor ?? null;
    return (
      <div ref={root}>
        <section className={rooms.stepCard} data-offline-result aria-labelledby={headingId}>
          <h2 id={headingId} tabIndex={-1} data-step-heading>{awaitingTransfer ? t("Booking request created: complete your bank transfer", "تم إنشاء طلب الحجز: أكمل التحويل البنكي") : done.status === "pending" ? t(...AWAITING) : offlineHeadline(done, t)}</h2>
          {done.booking_no && <p>{t("Booking number", "رقم الحجز")}: <bdi dir="ltr">{done.booking_no}</bdi></p>}
          {awaitingTransfer ? (
            <p className={styles.hold}>{t("Nothing is held or confirmed yet. Transfer the total, upload your receipt, and wait for Royal's finance team to verify it. Uploading a receipt doesn't confirm the booking.", "لم يُحجز أو يتأكد شيء بعد. حوّل الإجمالي وارفع الإيصال وانتظر تحقق الفريق المالي في رويال. رفع الإيصال لا يؤكد الحجز.")}</p>
          ) : done.payment_status === "held" && (
            <p className={styles.hold}>{t("The booking amount is held in your company wallet. It isn't charged until Royal confirms; if Royal can't confirm, the hold is released.", "تم حجز مبلغ الحجز من محفظة شركتك. لن يُخصم حتى تؤكد رويال، وإذا تعذر التأكيد يُلغى الحجز على المبلغ.")}</p>
          )}
          <p className={rooms.note}>{t("Royal confirms this booking by hand with the hotel. You'll be notified when its status changes.", "تؤكد رويال هذا الحجز يدويًا مع الفندق. سيصلك إشعار عند تغير حالته.")}</p>
          {awaitingTransfer && total !== null && <OfflineBankTransfer bookingId={done.booking_id} totalMinor={total} hotelName={quote?.data.hotel_name} bookingNo={done.booking_no} />}
          <div className={styles.actions}>
            <Link className="button button--primary" to={`/bookings/${encodeURIComponent(done.booking_id)}`}>{t("View booking", "عرض الحجز")}</Link>
            <Link className="button button--outline" to="/bookings">{t("My Bookings", "حجوزاتي")}</Link>
          </div>
        </section>
      </div>
    );
  }

  const list = offers.state.status === "done" ? offers.state.data : null;
  const hotel = quote?.data.hotel_name ?? list?.[0]?.name ?? null;
  const remaining = quote ? Math.max(0, Math.floor((quote.deadline - now) / 1000)) : 0;
  const deadline = quote?.data.free_cancellation_until;
  const refresh = quote && (
    <div className={styles.notice} role="alert" data-quote-expired>
      <p>{t("This quote has expired. Your guest details are kept.", "انتهت صلاحية هذا العرض. بيانات الضيوف محفوظة.")}</p>
      <button type="button" className="button button--primary" disabled={quoting !== null} onClick={() => void getQuote(quote.data.offer_id)}>{quoting ? t("Loading…", "جارٍ التحميل…") : t("Refresh and review again", "تحديث ومراجعة مرة أخرى")}</button>
    </div>
  );

  return (
    <div ref={root} className={rooms.page}>
      {hotel && <header><h1><bdi>{hotel}</bdi></h1><p className={rooms.note}><bdi>{formatCalendarDate(stay.checkin, locale)}</bdi> – <bdi>{formatCalendarDate(stay.checkout, locale)}</bdi> · {t("Confirmed manually by Royal", "تؤكدها رويال يدويًا")}</p></header>}

      {pending && (
        <div className={styles.notice} role="alert" tabIndex={-1} data-pending-submission>
          <p><strong>{t("We don't know yet whether your last request reached Royal.", "لا نعرف بعد إن كان طلبك الأخير قد وصل إلى رويال.")}</strong> <bdi>{pending.hotelName}</bdi></p>
          <p>{t("Send the same request again: it can't create a second booking.", "أعد إرسال الطلب نفسه: لن يُنشئ حجزًا ثانيًا.")}</p>
          <div className={styles.actions}>
            <button type="button" className="button button--primary" disabled={sending} onClick={() => void send(pending)}>{sending ? t("Sending…", "جارٍ الإرسال…") : t("Send the same request again", "أعد إرسال الطلب نفسه")}</button>
            <Link className="button button--outline" to="/bookings">{t("Check My Bookings", "راجع حجوزاتي")}</Link>
          </div>
        </div>
      )}

      {stage === "offers" && (
        <section aria-labelledby={`${headingId}-offers`} className={rooms.page}>
          <h2 id={`${headingId}-offers`} tabIndex={-1} data-step-heading>{t("Available offers", "العروض المتاحة")}</h2>
          {failureNote}
          {offers.state.status === "loading" && <p className={rooms.note} role="status">{t("Loading offers…", "جارٍ تحميل العروض…")}</p>}
          {offers.state.status === "error" && (
            <div role="alert" data-offers-state={offers.state.failure}>
              <SystemState title={t("Offers couldn't be loaded", "تعذر تحميل العروض")} description={t(...offlineFailureText[offers.state.failure])} onRetry={["signed_out", "forbidden", "not_found"].includes(offers.state.failure) ? undefined : offers.retry} />
            </div>
          )}
          {list?.length === 0 && <div data-offers-state="empty"><SystemState title={t("No offers for this stay", "لا توجد عروض لهذه الإقامة")} description={t("Nothing is available for these dates and guests. Try other dates.", "لا يوجد ما هو متاح لهذه التواريخ وعدد النزلاء. جرّب تواريخ أخرى.")} /></div>}
          {!!list?.length && (
            <ul className={styles.offers}>
              {list.map((offer, index) => <Offer key={offer.offer_id} offer={offer} eager={index === 0} busy={quoting === offer.offer_id} disabled={quoting !== null || !offer.booking_enabled} onChoose={() => void getQuote(offer.offer_id)} />)}
            </ul>
          )}
        </section>
      )}

      {stage === "terms" && quote && (
        <section className={rooms.stepCard} aria-labelledby={`${headingId}-terms`} data-offline-quote>
          <h2 id={`${headingId}-terms`} tabIndex={-1} data-step-heading>{t("Booking terms", "شروط الحجز")}</h2>
          <dl className={rooms.reviewDetails}>
            <div data-offline-quote-total><dt>{t("Total price", "السعر الإجمالي")}</dt><dd><bdi dir="ltr">{formatMinor(quote.data.total_minor, quote.data.currency)}</bdi></dd></div>
            <div><dt>{t("Room", "الغرفة")}</dt><dd><bdi>{quote.data.room_name ?? t("Not provided", "غير متوفر")}</bdi></dd></div>
            <div><dt>{t("Board", "الوجبات")}</dt><dd>{quote.data.board ? mealLabel(quote.data.board, lang) : t("Not provided", "غير متوفر")}</dd></div>
            <div><dt>{t("Dates", "التواريخ")}</dt><dd><bdi>{formatCalendarDate(quote.data.checkin, locale)}</bdi> – <bdi>{formatCalendarDate(quote.data.checkout, locale)}</bdi></dd></div>
            <div><dt>{t("Rooms", "الغرف")}</dt><dd>{quote.data.rooms.length}</dd></div>
            <div><dt>{t("Adults / children", "البالغون / الأطفال")}</dt><dd><bdi dir="ltr">{quote.data.rooms.reduce((sum, room) => sum + room.adults, 0)} / {quote.data.rooms.reduce((sum, room) => sum + room.children.length, 0)}</bdi></dd></div>
            <div data-free-cancellation><dt>{t("Free cancellation until", "إلغاء مجاني حتى")}</dt><dd>{deadline && !Number.isNaN(Date.parse(deadline)) ? <><bdi>{new Date(deadline).toLocaleString(locale, { dateStyle: "medium", timeStyle: "short", timeZone: "UTC" })}</bdi> <bdi dir="ltr">(UTC)</bdi></> : t("No free-cancellation date provided", "لم يُحدد موعد للإلغاء المجاني")}</dd></div>
          </dl>
          <h3>{t("Offer conditions", "شروط العرض")}</h3>
          <p className={styles.terms} dir="auto">{quote.data.terms ?? t("No terms were provided for this offer.", "لم تُقدَّم شروط لهذا العرض.")}</p>
          <p className={styles.hold}>{t("Submitting doesn't confirm the booking. Royal confirms it by hand with the hotel. With the wallet, the total is held and charged only when the booking is confirmed; with a bank transfer, nothing is held until your transfer is verified.", "إرسال الطلب لا يؤكد الحجز. تؤكده رويال يدويًا مع الفندق. عند الدفع بالمحفظة يُحجز الإجمالي ولا يُخصم إلا عند التأكيد، وعند التحويل البنكي لا يُحجز شيء حتى يتم التحقق من التحويل.")}</p>
          {repriced && <p className={styles.notice} role="status" data-repriced>{t("The price changed since you last reviewed it:", "تغيّر السعر منذ آخر مراجعة:")} <bdi dir="ltr">{formatMinor(repriced.from, quote.data.currency)}</bdi> → <bdi dir="ltr">{formatMinor(repriced.to, quote.data.currency)}</bdi>. {t("Accept the new price to continue.", "وافق على السعر الجديد للمتابعة.")}</p>}
          {failureNote}
          {expired ? refresh : (
            <>
              <p className={rooms.note} data-quote-countdown>{t("This quote is valid for", "هذا العرض ساري لمدة")} <bdi dir="ltr">{Math.floor(remaining / 60)}:{String(remaining % 60).padStart(2, "0")}</bdi></p>
              <label className={styles.accept}>
                <input type="checkbox" checked={accepted} aria-invalid={acceptError || undefined} aria-describedby={acceptError ? `${headingId}-accept-error` : undefined} onChange={(event) => { setAccepted(event.target.checked); setAcceptError(false); }} />
                <span>{t("I accept these booking terms and Royal's price for this stay.", "أوافق على شروط الحجز هذه وعلى سعر رويال لهذه الإقامة.")}</span>
              </label>
              {acceptError && <p id={`${headingId}-accept-error`} className="field-error" role="alert">{t("Accept the terms to continue.", "وافق على الشروط للمتابعة.")}</p>}
            </>
          )}
          <div className={rooms.stepActions}>
            <button type="button" className="button button--outline" onClick={() => { setStage("offers"); setFailure(null); }}>{t("Back to offers", "العودة إلى العروض")}</button>
            {!expired && <button type="button" className="button button--primary" onClick={() => { if (!accepted) setAcceptError(true); else { setFailure(null); setStage("guests"); } }}>{t("Continue to guest details", "المتابعة إلى بيانات الضيوف")}</button>}
          </div>
        </section>
      )}

      {/* Kept mounted once a price was asked for, so the details survive going back or a new price. */}
      {quote && (
        <OfflineRequestForm rooms={stay.rooms} nationality={stay.residency} bank={bank} total={formatMinor(quote.data.total_minor, quote.data.currency)} hidden={stage !== "guests"} busy={sending} blocked={expired || !accepted || pending !== null} headingId={`${headingId}-guests`} onBack={() => setStage("terms")} onSubmit={submit}>
          {stage === "guests" && (expired ? refresh : failureNote)}
        </OfflineRequestForm>
      )}
    </div>
  );
}

function Offer({ offer, eager, busy, disabled, onChoose }: { offer: OfflineCard; eager: boolean; busy: boolean; disabled: boolean; onChoose: () => void }) {
  const { t, locale } = useLocale();
  const lang = locale === "ar" ? "ar" : "en";
  const titleId = useId();
  const [cover, ...more] = offer.photoIds;
  return (
    <li className={styles.offer} data-offline-offer={offer.offer_id} aria-labelledby={titleId}>
      <div className={styles.offerMedia}>
        <div className={styles.offerCover}><OfflinePhoto photoId={cover ?? null} alt={offer.room_name ?? offer.name} eager={eager} /></div>
        {more.length > 0 && <div className={styles.thumbs}>{more.slice(0, 3).map((id) => <div key={id}><OfflinePhoto photoId={id} /></div>)}</div>}
      </div>
      <div className={styles.offerBody}>
        <h3 id={titleId}><bdi>{offer.room_name ?? t("Room", "غرفة")}</bdi></h3>
        {offer.board && <p>{mealLabel(offer.board, lang)}</p>}
        {offer.address && <p className={styles.muted}><bdi>{offer.address}</bdi></p>}
        {offer.description && <p className={styles.muted} dir="auto">{offer.description}</p>}
        {offer.max_adults !== null && (
          <p className={styles.muted}>{t(`Max adults: ${offer.max_adults}`, `أقصى عدد بالغين: ${offer.max_adults}`)}{offer.max_children !== null && t(` · Max children: ${offer.max_children}`, ` · أقصى عدد أطفال: ${offer.max_children}`)}{offer.max_child_age !== null && !!offer.max_children && t(` · Child age up to ${offer.max_child_age}`, ` · عمر الطفل حتى ${offer.max_child_age}`)}</p>
        )}
        {offer.amenities.length > 0 && <ul className={styles.amenities} aria-label={t("Amenities", "المرافق")}>{offer.amenities.slice(0, 8).map((name) => <li key={name}><bdi>{name}</bdi></li>)}</ul>}
        <p className={styles.price} data-offline-offer-price><strong><bdi dir="ltr">{formatMinor(offer.price_minor, offer.currency)}</bdi></strong><small>{t("Total for the stay", "الإجمالي للإقامة")}</small></p>
        <button type="button" className="button button--primary" disabled={disabled} aria-describedby={titleId} onClick={onChoose}>{busy ? t("Loading…", "جارٍ التحميل…") : t("View terms and request", "عرض الشروط والطلب")}</button>
        {!offer.booking_enabled && <p className={styles.muted}>{t("This offer can't be requested right now.", "لا يمكن طلب هذا العرض حاليًا.")}</p>}
      </div>
    </li>
  );
}
