import { useEffect, useId, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { Icon, type IconName } from "@/components/ui/icon";
import { useLocale } from "@/features/localization/locale-provider";
import { formatCalendarDate, formatDateTime } from "@/lib/format-date";
import { formatMoney } from "@/lib/money";
import type { BookingPayment } from "./b2b-booking-confirm";
import { documentStates, paymentStatusText, type DocumentState } from "./booking-result-model";
import type { PolicyKind } from "./cancellation-policy-model";
import type { PaymentMethod } from "@/features/finance/payment-methods";
import status from "@/features/finance/payment-status.module.css";
import styles from "./booking-confirmed.module.css";

type Text = [string, string];

/** The stay as the checkout showed it. Every field may be missing: a missing one is left out, never invented. */
export interface ConfirmedStay {
  hotelName: string | null;
  address: string | null;
  image: string | null;
  roomName: string | null;
  mealName: string | null;
  checkin: string;
  checkout: string;
  nights: number | null;
  rooms: number | null;
  adults: number | null;
  children: number | null;
  leadGuest: string | null;
  requests: string | null;
  /** The cancellation terms the customer accepted in step 3 (the backend's own reading); null when none were supplied. */
  policy?: { kind: PolicyKind; title: string; detail: string | null; message: string | null } | null;
}

export interface ProgressRow { key: string; label: Text; state: "done" | "current" | "processing" | "upcoming" | "failed" | "unknown" }

const stateLabel: Record<ProgressRow["state"], Text> = {
  done: ["Completed", "مكتمل"],
  current: ["Current", "الحالية"],
  processing: ["In progress", "قيد التنفيذ"],
  upcoming: ["Upcoming", "قادمة"],
  failed: ["Not successful", "لم تنجح"],
  unknown: ["Not reported", "غير مُبلَّغ"],
};
const stateIcon: Record<ProgressRow["state"], IconName> = { done: "check", current: "clock", processing: "hourglass", upcoming: "clock", failed: "close", unknown: "info" };

/** The timeline both payment methods share. Words as well as colour: the state is never only a colour. */
export function ProgressTimeline({ rows, label, payment = false }: { rows: ProgressRow[]; label: string; /** The bank transfer's own timeline keeps its marker. */ payment?: boolean }) {
  const { t } = useLocale();
  const id = useId();
  return (
    <section className={`${status.card} ${status.progressCard}`} aria-labelledby={`${id}-progress`}>
      <h4 id={`${id}-progress`}>{label}</h4>
      <ol className={status.timeline} data-booking-progress data-payment-timeline={payment || undefined}>
        {rows.map((row, index) => (
          <li key={row.key} data-stage={row.key} data-state={row.state} aria-current={row.state === "current" || row.state === "processing" ? "step" : undefined} style={{ ["--i" as string]: index }}>
            <span className={status.mark} aria-hidden="true"><Icon name={stateIcon[row.state]} /></span>
            <span className={status.stageText}><strong>{t(...row.label)}</strong><small>{t(...stateLabel[row.state])}</small></span>
          </li>
        ))}
      </ol>
    </section>
  );
}

function HotelPhoto({ src }: { src: string | null }) {
  const [failed, setFailed] = useState(false);
  if (!src || failed) return <span className={styles.photoFallback} aria-hidden="true" data-photo-missing><Icon name="building" /></span>;
  return <img className={styles.photo} src={src} alt="" referrerPolicy="no-referrer" onError={() => setFailed(true)} />;
}

/** The hotel and the stay, from the checkout's own selection. Anything not known says "Not provided". */
export function StaySummary({ stay, titleId }: { stay: ConfirmedStay; titleId: string }) {
  const { t, locale } = useLocale();
  const lang = locale === "ar" ? "ar" : "en";
  const none = <span className={styles.missing}>{t("Not provided", "غير متوفر")}</span>;
  return (
    <section className={status.card} aria-labelledby={titleId} data-stay-summary>
      <h4 id={titleId}>{t("Hotel and stay", "الفندق والإقامة")}</h4>
      <div className={styles.hotel}>
        <HotelPhoto src={stay.image} />
        <div className={styles.hotelText}>
          {stay.hotelName ? <p className={styles.hotelName}><bdi>{stay.hotelName}</bdi></p> : <p className={styles.hotelName}>{t("Hotel booking", "حجز فندقي")}</p>}
          {stay.address
            ? <p className={styles.hotelMeta}><Icon name="pin" aria-hidden="true" /><bdi>{stay.address}</bdi></p>
            : !stay.hotelName && <p className={styles.hotelMeta}>{t("Hotel details aren't available for this booking.", "تفاصيل الفندق غير متاحة لهذا الحجز.")}</p>}
        </div>
      </div>
      <dl className={styles.facts}>
        <div className={styles.wide}><dt>{t("Room", "الغرفة")}</dt><dd>{stay.roomName ? <bdi>{stay.roomName}</bdi> : none}</dd></div>
        {stay.mealName && <div><dt>{t("Meal plan", "الوجبات")}</dt><dd><bdi>{stay.mealName}</bdi></dd></div>}
        <div><dt>{t("Check-in", "الوصول")}</dt><dd><bdi>{formatCalendarDate(stay.checkin, lang)}</bdi></dd></div>
        <div><dt>{t("Check-out", "المغادرة")}</dt><dd><bdi>{formatCalendarDate(stay.checkout, lang)}</bdi></dd></div>
        <div><dt>{t("Nights", "الليالي")}</dt><dd><bdi dir="ltr">{stay.nights ?? "—"}</bdi></dd></div>
        <div><dt>{t("Rooms", "الغرف")}</dt><dd><bdi dir="ltr">{stay.rooms ?? "—"}</bdi></dd></div>
        <div><dt>{t("Adults / children", "البالغون / الأطفال")}</dt><dd><bdi dir="ltr">{stay.adults === null ? "—" : `${stay.adults} / ${stay.children ?? 0}`}</bdi></dd></div>
        <div><dt>{t("Lead guest", "الضيف الرئيسي")}</dt><dd>{stay.leadGuest ? <bdi>{stay.leadGuest}</bdi> : none}</dd></div>
        {stay.requests && <div className={styles.wide} data-stay-requests><dt>{t("Special requests", "الطلبات الخاصة")}</dt><dd className={styles.requests} dir="auto">{stay.requests}</dd></div>}
      </dl>
      <PolicyStrip policy={stay.policy ?? null} />
    </section>
  );
}

const policyIcon: Record<PolicyKind, IconName> = { free: "check", free_expired: "clock", non_refundable: "close", partial_refund: "info", conditional: "info", unavailable: "shield" };

/** The cancellation terms as accepted in step 3: the title and deadline exactly as the checkout showed them. */
export function PolicyStrip({ policy }: { policy: ConfirmedStay["policy"] }) {
  const { t } = useLocale();
  if (!policy) return null;
  return (
    <div className={styles.policy} data-result-policy={policy.kind}>
      <span className={styles.policyIcon} aria-hidden="true"><Icon name={policyIcon[policy.kind]} /></span>
      <div>
        <p className={styles.policyLabel}>{t("Cancellation policy", "سياسة الإلغاء")}</p>
        <p className={styles.policyTitle}>{policy.title}</p>
        {policy.detail && <p className={styles.policyDetail} data-result-deadline><bdi>{policy.detail}</bdi></p>}
        {policy.message && <p className={styles.policyDetail}><bdi>{policy.message}</bdi></p>}
        {policy.kind === "unavailable" && <p className={styles.policyDetail}>{t("This doesn't mean the booking is non-refundable.", "هذا لا يعني أن الحجز غير قابل للاسترداد.")}</p>}
      </div>
    </div>
  );
}

/** Payment and booking status side by side: two different facts, never one blended message. */
export function StatusChips({ payment, booking, bookingTone }: { payment: { text: string | null; tone: "good" | "wait" | "bad" | "none" }; booking: string; bookingTone: "good" | "wait" | "bad" }) {
  const { t } = useLocale();
  return (
    <div className={styles.chips} data-status-chips>
      <span className={styles.chip} data-chip="payment" data-tone={payment.text ? payment.tone : "none"}><small>{t("Payment", "الدفع")}</small><strong>{payment.text ?? t("Not reported yet", "لم يُبلَّغ بعد")}</strong></span>
      <span className={styles.chip} data-chip="booking" data-tone={bookingTone} data-not-confirmed><small>{t("Booking", "الحجز")}</small><strong>{booking}</strong></span>
    </div>
  );
}

const docText: Record<DocumentState, Text> = {
  issued: ["Available", "متاح"],
  preparing: ["Being prepared", "قيد التجهيز"],
  unknown: ["Open to check", "افتحه للتحقق"],
};

/** Voucher and invoice cards. Availability is the backend's payment object; without it nothing is promised. */
export function DocumentCards({ payment, bookingHref }: { payment: BookingPayment | null | undefined; bookingHref: string }) {
  const { t } = useLocale();
  const id = useId();
  const states = documentStates(payment);
  const cards: { key: "voucher" | "invoice"; icon: IconName; title: Text; note: Text }[] = [
    { key: "voucher", icon: "document", title: ["Hotel Voucher", "قسيمة الفندق"], note: ["Open it to print or save as PDF.", "افتحها للطباعة أو الحفظ بصيغة PDF."] },
    { key: "invoice", icon: "clipboard", title: ["Booking Invoice", "فاتورة الحجز"], note: ["Open it to print or save as PDF.", "افتحها للطباعة أو الحفظ بصيغة PDF."] },
  ];
  return (
    <section className={status.card} aria-labelledby={`${id}-docs`} data-booking-documents>
      <h4 id={`${id}-docs`}>{t("Booking documents", "مستندات الحجز")}</h4>
      <div className={styles.docs}>
        {cards.map((card) => {
          const state = states[card.key];
          return (
            <article key={card.key} className={styles.doc} data-document={card.key} data-document-state={state}>
              <div className={styles.docHead}>
                <span className={styles.docIcon} aria-hidden="true"><Icon name={card.icon} /></span>
                <div className={styles.docTitle}>
                  <strong>{t(...card.title)}</strong>
                  <span className={styles.docState} data-state={state}><Icon name={state === "issued" ? "check" : state === "preparing" ? "hourglass" : "info"} aria-hidden="true" />{t(...docText[state])}</span>
                </div>
              </div>
              {state === "preparing"
                ? <p className={styles.docNote}>{t("This document isn't available yet. It appears on the booking page once Royal has issued it.", "هذا المستند غير متاح بعد. يظهر في صفحة الحجز بعد أن تُصدره رويال.")}</p>
                : <p className={styles.docNote}>{t(...card.note)}</p>}
              {state !== "preparing" && (
                <div className={styles.docActions}>
                  <Link className="button button--outline" to={`${bookingHref}/${card.key}`}><Icon name="eye" aria-hidden="true" />{t("View", "عرض")}</Link>
                </div>
              )}
            </article>
          );
        })}
      </div>
    </section>
  );
}

/**
 * The premium Booking Confirmed screen, for both payment methods. It is rendered only once the backend
 * says confirmed (status and confirmation state both). Payment facts come from the backend's payment
 * object or the verified transfer; the customer selling price is the only amount.
 */
export function BookingConfirmedView({ method, bookingId, bookingNo, orderNo, confirmedAt, payment, paymentStatus, transferReference, customerPrice, currency, stay, progress, progressLabel, extra }: {
  method: PaymentMethod | null;
  bookingId: string;
  bookingNo: string | null;
  orderNo: string | null;
  confirmedAt: string | null;
  payment: BookingPayment | null | undefined;
  /** Overrides the payment status line (a transfer's own verified status). */
  paymentStatus?: string | null;
  transferReference?: string | null;
  customerPrice: string | null;
  currency: string | null;
  stay: ConfirmedStay;
  progress: ProgressRow[];
  progressLabel: string;
  extra?: React.ReactNode;
}) {
  const { t, locale } = useLocale();
  const lang = locale === "ar" ? "ar" : "en";
  const id = useId();
  const heading = useRef<HTMLHeadingElement>(null);
  const [copied, setCopied] = useState(false);
  const bookingHref = `/bookings/${encodeURIComponent(bookingId)}`;
  // Moving to this screen puts focus on its heading, once.
  useEffect(() => { heading.current?.focus(); }, []);
  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(false), 2000);
    return () => clearTimeout(timer);
  }, [copied]);
  function copy() {
    if (!bookingNo) return;
    void navigator.clipboard?.writeText(bookingNo).then(() => setCopied(true), () => setCopied(false));
  }
  const methodLabel = method === "wallet" ? t("Royal Wallet", "محفظة رويال") : method === "bank_transfer" ? t("Bank Transfer", "تحويل بنكي") : method === "pay_later" ? t("Pay Later", "ادفع لاحقًا") : null;
  const payLine = paymentStatus ?? paymentStatusText(payment, t);
  const paidAt = payment?.paid_at ? formatDateTime(payment.paid_at, lang) : null;
  const rows: [string, Text, string | null, "ltr" | "auto"][] = [
    ["method", ["Payment method", "طريقة الدفع"], methodLabel, "auto"],
    ["payment-status", ["Payment status", "حالة الدفع"], payLine, "auto"],
    ["customer-price", ["Customer selling price", "سعر البيع للعميل"], customerPrice ? formatMoney(customerPrice, currency) : null, "ltr"],
    ["transaction", ["Transaction reference", "مرجع العملية"], transferReference ?? null, "ltr"],
    ["paid-at", ["Payment date", "تاريخ الدفع"], paidAt, "ltr"],
    ["confirmed-at", ["Confirmed on", "تاريخ التأكيد"], confirmedAt ? formatDateTime(confirmedAt, lang) : null, "ltr"],
    ["order", ["Order reference", "مرجع الطلب"], orderNo, "ltr"],
  ];
  const confirmedOn = confirmedAt ? formatDateTime(confirmedAt, lang) : null;
  return (
    <div className={`${status.screen} ${styles.stack}`} data-booking-result="confirmed" data-payment-screen="confirmed" data-result-method={method ?? undefined}>
      <section className={styles.successHero} aria-labelledby={`${id}-title`}>
        <span className={styles.successMark} aria-hidden="true">
          <svg className={styles.tick} viewBox="0 0 24 24"><circle cx="12" cy="12" r="10" /><path d="m7.5 12.5 3 3 6-7" /></svg>
        </span>
        <div className={styles.successText} role="status" aria-live="polite">
          <span className={status.badge} data-result-badge style={{ ["--tone" as string]: "var(--success, #12684d)" }}>{t("Confirmed", "مؤكد")}</span>
          <h3 id={`${id}-title`} ref={heading} tabIndex={-1}>{t("Your booking is confirmed!", "تم تأكيد حجزك!")}</h3>
          <p>{t("The hotel booking is confirmed. Keep the booking reference for any question about this stay.", "تم تأكيد حجز الفندق. احتفظ برقم الحجز لأي استفسار عن هذه الإقامة.")}</p>
          {confirmedOn && <p className={styles.confirmedOn} data-confirmed-on><Icon name="calendar" aria-hidden="true" />{t("Confirmed on", "تاريخ التأكيد")} <bdi dir="ltr">{confirmedOn}</bdi></p>}
        </div>
        {bookingNo && (
          <div className={styles.reference}>
            <span className={styles.refLabel}>{t("Booking reference", "رقم الحجز")}</span>
            <span className={styles.refCode} data-booking-reference-value><bdi dir="ltr">{bookingNo}</bdi></span>
            <button type="button" className={styles.copyBtn} data-copied={copied || undefined} onClick={copy} aria-label={copied ? t("Booking reference copied", "تم نسخ رقم الحجز") : t("Copy booking reference", "نسخ رقم الحجز")}>
              <Icon name={copied ? "check" : "copy"} aria-hidden="true" />{copied ? t("Copied", "تم النسخ") : t("Copy", "نسخ")}
            </button>
          </div>
        )}
      </section>

      <ProgressTimeline rows={progress} label={progressLabel} />

      <div className={styles.twoCol}>
        <StaySummary stay={stay} titleId={`${id}-stay`} />
        <section className={status.card} aria-labelledby={`${id}-payment`} data-payment-summary>
          <h4 id={`${id}-payment`}>{t("Payment summary", "ملخص الدفع")}</h4>
          <dl className={status.summary}>
            {rows.map(([key, label, value, dir]) => value && (
              <div key={key} data-summary={key} data-emphasis={key === "customer-price" || undefined}><dt>{t(...label)}</dt><dd><bdi dir={dir}>{value}</bdi></dd></div>
            ))}
          </dl>
        </section>
      </div>

      <DocumentCards payment={payment} bookingHref={bookingHref} />
      {extra}

      <div className={status.actions}>
        <Link className="button button--primary" to={bookingHref} data-action="view-booking">{t("View My Booking", "عرض حجزي")}</Link>
        <Link className="button button--outline" to="/search">{t("Back to Hotel Search", "العودة إلى بحث الفنادق")}</Link>
      </div>
    </div>
  );
}
