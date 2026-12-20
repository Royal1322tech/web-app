import { useEffect, useId, useRef } from "react";
import { Link } from "react-router-dom";
import { Icon, type IconName } from "@/components/ui/icon";
import type { BookingPayment, ConfirmationView } from "@/features/bookings/live/b2b-booking-confirm";
import { BookingConfirmedView, type ConfirmedStay, type ProgressRow } from "@/features/bookings/live/booking-confirmed-view";
import { paymentStatusText } from "@/features/bookings/live/booking-result-model";
import { useLocale } from "@/features/localization/locale-provider";
import type { Transfer } from "./bank-transfer";
import { isSettled, paymentProgress, type StageKey, type StageState, type Tone } from "./payment-progress";
import styles from "./payment-status.module.css";

type Text = [en: string, ar: string];

/** What the screen needs to name the booking. Every field is optional: a missing one is left out, never invented. */
export interface PaymentContext {
  bookingNo?: string | null;
  orderNo?: string | null;
  hotelName?: string | null;
  bookingHref: string;
  /** In the checkout the customer can go on to the booking or search again; on the booking page they are already there. */
  inCheckout: boolean;
  /** The stay as the checkout showed it; with it, a confirmed booking gets the full Booking Confirmed screen. */
  stay?: ConfirmedStay;
}

const hero: Record<Tone, { icon: IconName; badge: Text; title: Text; text: Text; notConfirmed: boolean }> = {
  pending: {
    icon: "clock",
    badge: ["Pending Verification", "قيد التحقق"],
    title: ["Payment Under Review", "الدفع قيد المراجعة"],
    text: ["Your payment receipt has been successfully submitted. Our finance team is currently reviewing your bank transfer.", "تم إرسال إيصال الدفع بنجاح. يراجع فريقنا المالي تحويلك البنكي حاليًا."],
    notConfirmed: true,
  },
  approved: {
    icon: "check",
    badge: ["Payment Approved", "تمت الموافقة على الدفع"],
    title: ["Payment Approved", "تمت الموافقة على الدفع"],
    text: ["Royal has approved your bank transfer. Approval alone doesn't confirm the hotel booking; it continues automatically.", "وافقت رويال على تحويلك البنكي. الموافقة وحدها لا تؤكد حجز الفندق؛ فالحجز يستمر تلقائيًا."],
    notConfirmed: true,
  },
  processing: {
    icon: "hourglass",
    badge: ["In progress", "قيد التنفيذ"],
    title: ["Confirming Your Booking", "جارٍ تأكيد حجزك"],
    text: ["Your payment is approved and the supplier is confirming your hotel booking.", "تمت الموافقة على دفعتك والمورد يؤكد حجز الفندق."],
    notConfirmed: true,
  },
  attention: {
    icon: "info",
    badge: ["Needs a check", "يحتاج إلى متابعة"],
    title: ["Booking Under Review", "الحجز قيد المراجعة"],
    text: ["Your payment is approved, but the supplier's result isn't confirmed yet. Check this booking again later, or contact support.", "تمت الموافقة على دفعتك، لكن نتيجة المورد لم تتأكد بعد. راجع هذا الحجز لاحقًا أو تواصل مع الدعم."],
    notConfirmed: true,
  },
  confirmed: {
    icon: "check",
    badge: ["Confirmed", "مؤكد"],
    title: ["Booking Confirmed", "تم تأكيد الحجز"],
    text: ["Your payment was approved and the hotel booking is confirmed. Open the booking to see its documents.", "تمت الموافقة على دفعتك وتم تأكيد حجز الفندق. افتح الحجز لعرض مستنداته."],
    notConfirmed: false,
  },
  failed: {
    icon: "close",
    badge: ["Not confirmed", "غير مؤكد"],
    title: ["Booking Not Confirmed", "لم يتم تأكيد الحجز"],
    text: ["Your payment was approved, but the hotel booking could not be confirmed. Contact support and quote your booking number. This page doesn't show a refund status.", "تمت الموافقة على دفعتك، لكن تعذر تأكيد حجز الفندق. تواصل مع الدعم واذكر رقم الحجز. هذه الصفحة لا تعرض حالة أي استرداد."],
    notConfirmed: true,
  },
  rejected: {
    icon: "close",
    badge: ["Rejected", "مرفوض"],
    title: ["Payment Receipt Rejected", "تم رفض إيصال الدفع"],
    text: ["Royal's finance team didn't accept the receipt. Nothing was added to the wallet.", "لم يقبل الفريق المالي في رويال الإيصال. لم يُضف أي رصيد للمحفظة."],
    notConfirmed: true,
  },
};

const stageLabel: Record<StageKey, Text> = {
  draft: ["Booking draft created", "تم إنشاء مسودة الحجز"],
  receipt: ["Payment receipt submitted", "تم إرسال إيصال الدفع"],
  verification: ["Payment verification", "التحقق من الدفع"],
  supplier: ["Supplier confirmation", "تأكيد المورد"],
  confirmed: ["Booking confirmed", "تأكيد الحجز"],
};

/** Words as well as colour: the state is never only a colour. */
const stateLabel: Record<StageState, Text> = {
  done: ["Completed", "مكتمل"],
  current: ["Current", "الحالية"],
  processing: ["In progress", "قيد التنفيذ"],
  upcoming: ["Upcoming", "قادمة"],
  failed: ["Not successful", "لم تنجح"],
};

const paymentStatusLabel: Record<"pending" | "approved" | "rejected", Text> = {
  pending: ["Pending verification", "قيد التحقق"],
  approved: ["Approved", "تمت الموافقة"],
  rejected: ["Rejected", "مرفوض"],
};

const bookingStatusLabel = (view: ConfirmationView | null): Text =>
  view === "confirmed" ? ["Confirmed", "مؤكد"] : view === "failed" ? ["Not confirmed", "غير مؤكد"] : ["Not confirmed yet", "لم يتأكد بعد"];

const stageIcon = (state: StageState): IconName => (state === "done" ? "check" : state === "failed" ? "close" : state === "processing" ? "hourglass" : state === "current" ? "clock" : "clock");

/**
 * The page a customer lands on once the receipt has been sent, and the same view whenever they come back.
 * It reports; it never confirms. Amounts shown are the customer's selling price only.
 */
export function PaymentStatusScreen({ transfer, view, customerPrice, currency, payment, confirmedAt, bookingId, context, busy, onRefresh }: {
  transfer: Transfer & { status: Exclude<Transfer["status"], "instructions"> };
  view: ConfirmationView | null;
  customerPrice: string | null;
  currency?: string | null;
  /** The backend's payment object for the booking, when it was read. */
  payment?: BookingPayment | null;
  confirmedAt?: string | null;
  bookingId?: string;
  context: PaymentContext;
  busy: boolean;
  onRefresh: () => void;
}) {
  const { t } = useLocale();
  const id = useId();
  const heading = useRef<HTMLHeadingElement>(null);
  const progress = paymentProgress(transfer.status, view);
  const content = hero[progress.tone];
  const settled = isSettled(transfer.status, view);
  const shownFor = useRef<string | null>(null);
  // Moving to this screen puts focus on its heading, once per tone.
  useEffect(() => {
    if (shownFor.current !== progress.tone) {
      if (shownFor.current === null) heading.current?.focus({ preventScroll: false });
      shownFor.current = progress.tone;
    }
  }, [progress.tone]);

  if (progress.tone === "confirmed" && context.stay && context.inCheckout && bookingId) {
    const rows: ProgressRow[] = progress.stages.map((stage) => ({ key: stage.key, state: stage.state, label: stageLabel[stage.key] }));
    return (
      <BookingConfirmedView
        method="bank_transfer"
        bookingId={bookingId}
        bookingNo={context.bookingNo ?? null}
        orderNo={context.orderNo ?? null}
        confirmedAt={confirmedAt ?? null}
        payment={payment}
        paymentStatus={paymentStatusText(payment, t) ?? t("Approved by Royal", "اعتمدتها رويال")}
        transferReference={transfer.reference}
        customerPrice={customerPrice}
        currency={currency ?? null}
        stay={context.stay}
        progress={rows}
        progressLabel={t("Booking progress", "مراحل الحجز")}
      />
    );
  }

  const summary: [string, Text, string | null, "ltr" | "auto"][] = [
    ["booking-number", ["Booking number", "رقم الحجز"], context.bookingNo ?? null, "ltr"],
    ["order-reference", ["Order reference", "مرجع الطلب"], context.orderNo ?? null, "ltr"],
    ["reference", ["Transfer reference", "مرجع التحويل"], transfer.reference, "ltr"],
    ["hotel", ["Hotel", "الفندق"], context.hotelName ?? null, "auto"],
    ["method", ["Payment method", "طريقة الدفع"], t("Bank transfer", "تحويل بنكي"), "auto"],
    ["customer-price", ["Customer selling price", "سعر البيع للعميل"], customerPrice, "ltr"],
    ["payment-status", ["Payment status", "حالة الدفع"], t(...paymentStatusLabel[transfer.status]), "auto"],
    ["booking-status", ["Booking status", "حالة الحجز"], t(...bookingStatusLabel(view)), "auto"],
  ];

  const next: Text[] = progress.tone === "rejected"
    ? [["Don't transfer again until Royal Vacation tells you how to proceed.", "لا تحوّل مرة أخرى قبل أن تخبرك رويال فاكيشن بالخطوة التالية."], ["The booking stays unconfirmed. A draft is not a reservation.", "يبقى الحجز غير مؤكد. المسودة ليست حجزًا."]]
    : progress.tone === "confirmed"
      ? [["Open the booking to see its voucher and invoice, when they are available.", "افتح الحجز لعرض القسيمة والفاتورة عند توفرهما."]]
      : progress.tone === "failed"
        ? [["Contact support and quote your booking number.", "تواصل مع الدعم واذكر رقم الحجز."], ["Don't pay again for this booking.", "لا تدفع مرة أخرى لهذا الحجز."]]
        : [
            ["Royal's finance team reviews the receipt you submitted.", "يراجع الفريق المالي في رويال الإيصال الذي أرسلته."],
            ["The booking stays unconfirmed until the supplier confirms it.", "يبقى الحجز غير مؤكد حتى يؤكده المورد."],
            ["You can safely leave this page and follow the booking later in My Bookings.", "يمكنك مغادرة هذه الصفحة بأمان ومتابعة الحجز لاحقًا من حجوزاتي."],
          ];

  const showSupport = progress.tone === "rejected" || progress.tone === "failed" || progress.tone === "attention";
  const reason = transfer.status === "rejected" ? transfer.rejection_reason : null;

  return (
    <div className={styles.screen} data-payment-screen={progress.tone} data-payment-status={transfer.status} aria-busy={busy}>
      <section className={styles.hero} data-tone={progress.tone} aria-labelledby={`${id}-title`}>
        <span className={styles.heroIcon} aria-hidden="true"><Icon name={content.icon} /></span>
        <div className={styles.heroText} role="status" aria-live="polite">
          <span className={styles.badge} data-payment-badge>{t(...content.badge)}</span>
          <h3 id={`${id}-title`} ref={heading} tabIndex={-1}>{t(...content.title)}</h3>
          <p>{t(...content.text)}</p>
          {content.notConfirmed && <p className={styles.notConfirmed} data-not-confirmed>{t("Your hotel booking is not confirmed yet.", "حجز الفندق لم يتأكد بعد.")}</p>}
          {reason && <p className={styles.reason} data-rejection-reason>{t("Reason", "السبب")}: <bdi>{reason}</bdi></p>}
        </div>
      </section>

      <div className={styles.columns}>
        <section className={styles.card} aria-labelledby={`${id}-summary`}>
          <h4 id={`${id}-summary`}>{t("Transaction summary", "ملخص العملية")}</h4>
          <dl className={styles.summary}>
            {summary.map(([key, label, value, dir]) => value && (
              <div key={key} data-transfer-detail={key} data-summary={key}>
                <dt>{t(...label)}</dt>
                <dd><bdi dir={dir}>{value}</bdi></dd>
              </div>
            ))}
          </dl>
        </section>

        <section className={styles.card} aria-labelledby={`${id}-timeline`}>
          <h4 id={`${id}-timeline`}>{t("Payment progress", "مراحل الدفع")}</h4>
          <ol className={styles.timeline} data-payment-timeline>
            {progress.stages.map((stage, index) => (
              <li key={stage.key} data-stage={stage.key} data-state={stage.state} aria-current={stage.state === "current" || stage.state === "processing" ? "step" : undefined} style={{ ["--i" as string]: index }}>
                <span className={styles.mark} aria-hidden="true"><Icon name={stageIcon(stage.state)} /></span>
                <span className={styles.stageText}>
                  <strong>{t(...stageLabel[stage.key])}</strong>
                  <small>{t(...stateLabel[stage.state])}</small>
                </span>
              </li>
            ))}
          </ol>
        </section>
      </div>

      <section className={`${styles.card} ${styles.receipt}`} aria-labelledby={`${id}-receipt`} data-receipt-card>
        <span className={styles.receiptIcon} aria-hidden="true"><Icon name="document" /></span>
        <div>
          <h4 id={`${id}-receipt`}>{t("Submitted receipt", "الإيصال المرسل")}</h4>
          <p>{t("Royal received your receipt. It can't be replaced from here, and this page doesn't show the image.", "استلمت رويال إيصالك. لا يمكن استبداله من هنا، ولا تعرض هذه الصفحة صورته.")}</p>
        </div>
      </section>

      <section className={`${styles.card} ${styles.next}`} aria-labelledby={`${id}-next`}>
        <h4 id={`${id}-next`}>{t("What happens next?", "ماذا بعد؟")}</h4>
        <ul>{next.map((line) => <li key={line[0]}>{t(...line)}</li>)}</ul>
      </section>

      <div className={styles.actions}>
        {context.inCheckout && <Link className="button button--primary" to={context.bookingHref}>{t("View My Booking", "عرض حجزي")}</Link>}
        {context.inCheckout && <Link className="button button--outline" to="/search">{t("Back to Hotel Search", "العودة إلى بحث الفنادق")}</Link>}
        {showSupport && <Link className="button button--outline" to="/contact">{t("Contact Support", "تواصل مع الدعم")}</Link>}
        {!settled && <button type="button" className="button button--outline" disabled={busy} onClick={onRefresh}>{busy ? t("Refreshing…", "جارٍ التحديث…") : t("Refresh status", "تحديث الحالة")}</button>}
      </div>
    </div>
  );
}
