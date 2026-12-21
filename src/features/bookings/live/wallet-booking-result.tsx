import { useEffect, useId, useRef } from "react";
import { Link } from "react-router-dom";
import { Icon, type IconName } from "@/components/ui/icon";
import { useLocale } from "@/features/localization/locale-provider";
import { formatMoney } from "@/lib/money";
import status from "@/features/finance/payment-status.module.css";
import { canReconcile, type BookingPayment, type ConfirmFailure, type ConfirmationView } from "./b2b-booking-confirm";
import { BookingConfirmedView, ProgressTimeline, StaySummary, StatusChips, type ConfirmedStay, type ProgressRow } from "./booking-confirmed-view";
import { paymentStatusText, walletProgress, type WalletStage } from "./booking-result-model";
import { useBookingConfirmation } from "./use-booking-confirmation";
import styles from "./booking-confirmed.module.css";

type Text = [string, string];
type Tone = "pending" | "processing" | "attention" | "failed";

const stageLabel: Record<WalletStage["key"], Text> = {
  created: ["Booking created", "تم إنشاء الحجز"],
  wallet: ["Wallet payment", "الدفع من المحفظة"],
  supplier: ["Supplier confirmation", "تأكيد المورد"],
  confirmed: ["Booking confirmed", "تأكيد الحجز"],
};

export const walletRows = (stages: WalletStage[]): ProgressRow[] => stages.map((stage) => ({
  key: stage.key,
  state: stage.state,
  label: stage.key === "wallet" && stage.held ? ["Wallet amount held", "تم حجز المبلغ في المحفظة"] : stageLabel[stage.key],
}));

interface Screen { tone: Tone; icon: IconName; badge: Text; title: Text; text: Text }

const viewScreen: Partial<Record<ConfirmationView, Screen>> = {
  draft: { tone: "processing", icon: "hourglass", badge: ["In progress", "قيد التنفيذ"], title: ["Confirming your booking", "جارٍ تأكيد حجزك"], text: ["Your booking is being processed automatically. Please do not submit another booking for the same stay.", "يجري تجهيز حجزك تلقائيًا. يرجى عدم إرسال حجز آخر للإقامة نفسها."] },
  wallet_held: { tone: "processing", icon: "hourglass", badge: ["In progress", "قيد التنفيذ"], title: ["Confirming your booking", "جارٍ تأكيد حجزك"], text: ["Your booking is being processed automatically. Please do not submit another booking for the same stay.", "يجري تجهيز حجزك تلقائيًا. يرجى عدم إرسال حجز آخر للإقامة نفسها."] },
  preparing: { tone: "processing", icon: "hourglass", badge: ["In progress", "قيد التنفيذ"], title: ["Preparing confirmation", "جارٍ تجهيز التأكيد"], text: ["The supplier is preparing the booking. This page updates automatically. Please do not submit another booking for the same stay.", "يجهّز المورد الحجز. تتحدث هذه الصفحة تلقائيًا. يرجى عدم إرسال حجز آخر للإقامة نفسها."] },
  processing: { tone: "processing", icon: "hourglass", badge: ["In progress", "قيد التنفيذ"], title: ["Supplier processing", "المورد يعالج الحجز"], text: ["The supplier is processing the booking. This page updates automatically. Please do not submit another booking for the same stay.", "يعالج المورد الحجز. تتحدث هذه الصفحة تلقائيًا. يرجى عدم إرسال حجز آخر للإقامة نفسها."] },
  finalizing: { tone: "processing", icon: "hourglass", badge: ["In progress", "قيد التنفيذ"], title: ["Finalizing booking outcome", "جارٍ إنهاء نتيجة الحجز"], text: ["The booking wasn't completed. We're finalizing the outcome; this page updates automatically. Don't create another booking for the same stay yet.", "لم يكتمل الحجز. نُنهي النتيجة الآن وتتحدث هذه الصفحة تلقائيًا. لا تنشئ حجزًا آخر للإقامة نفسها بعد."] },
  manual_review: { tone: "attention", icon: "shield", badge: ["Under review", "قيد المراجعة"], title: ["Booking under review", "الحجز قيد المراجعة"], text: ["Royal Vacation is reviewing this booking with the supplier. Don't create another booking for the same stay.", "تراجع رويال فاكيشن هذا الحجز مع المورد. لا تنشئ حجزًا آخر للإقامة نفسها."] },
  failed: { tone: "failed", icon: "close", badge: ["Not confirmed", "غير مؤكد"], title: ["Booking not confirmed", "لم يتم تأكيد الحجز"], text: ["The hotel booking wasn't confirmed. Open the booking to see its current status, or contact support and quote the booking number. Don't book the same stay again before you have checked.", "لم يتم تأكيد حجز الفندق. افتح الحجز لمعرفة حالته الحالية، أو تواصل مع الدعم واذكر رقم الحجز. لا تحجز الإقامة نفسها مرة أخرى قبل التحقق."] },
  other: { tone: "attention", icon: "info", badge: ["Status updated", "تم تحديث الحالة"], title: ["Status updated", "تم تحديث الحالة"], text: ["Open the booking to see its current status.", "افتح الحجز لمعرفة حالته الحالية."] },
};

/** A confirmation request that was answered with an error: what happened, and only the actions that are safe. */
const failureScreen: Partial<Record<ConfirmFailure, Screen & { retry?: boolean; refreshRates?: boolean; wallet?: boolean; support?: boolean }>> = {
  insufficient_funds: { tone: "failed", icon: "wallet", badge: ["Not charged", "لم يُخصم"], title: ["Insufficient wallet balance", "رصيد المحفظة غير كافٍ"], text: ["Your wallet doesn't have enough available balance for this booking. Nothing was charged and the hotel isn't booked. Top up your wallet and try again, or pay by bank transfer from the booking page.", "رصيد محفظتك المتاح لا يكفي لهذا الحجز. لم يُخصم أي مبلغ ولم يُحجز الفندق. اشحن محفظتك وحاول مرة أخرى، أو ادفع بالتحويل البنكي من صفحة الحجز."], retry: true, wallet: true },
  disabled: { tone: "failed", icon: "lock", badge: ["Not available", "غير متاح"], title: ["Wallet payment isn't available", "الدفع بالمحفظة غير متاح"], text: ["Booking confirmation isn't available for your account right now. Nothing was charged. Contact support or ask your company administrator.", "تأكيد الحجز غير متاح لحسابك حاليًا. لم يُخصم أي مبلغ. تواصل مع الدعم أو مع مسؤول شركتك."], support: true },
  signed_out: { tone: "failed", icon: "lock", badge: ["Signed out", "تم تسجيل الخروج"], title: ["Your session has ended", "انتهت جلستك"], text: ["Sign in again, then open My Bookings to see this booking's status before doing anything else.", "سجّل الدخول مرة أخرى ثم افتح حجوزاتي لمعرفة حالة هذا الحجز قبل أي إجراء آخر."] },
  expired: { tone: "pending", icon: "clock", badge: ["Expired", "منتهٍ"], title: ["The price check expired", "انتهت صلاحية التحقق من السعر"], text: ["Nothing was charged. Refresh the rates and choose the room again.", "لم يُخصم أي مبلغ. حدّث الأسعار واختر الغرفة مرة أخرى."], refreshRates: true },
  not_found: { tone: "failed", icon: "info", badge: ["Not found", "غير موجود"], title: ["Booking not found", "الحجز غير موجود"], text: ["This booking wasn't found in your company.", "لم يُعثر على هذا الحجز في شركتك."], support: true },
  validation: { tone: "attention", icon: "info", badge: ["Not accepted", "لم يُقبل"], title: ["The booking wasn't accepted", "لم يُقبل الحجز"], text: ["The confirmation wasn't accepted. Open the booking to check it, or contact support.", "لم يُقبل التأكيد. افتح الحجز للتحقق منه أو تواصل مع الدعم."], support: true },
  rate_limited: { tone: "pending", icon: "clock", badge: ["Please wait", "يرجى الانتظار"], title: ["Too many requests", "طلبات كثيرة"], text: ["Wait a moment before trying again. Nothing was charged.", "انتظر لحظة قبل المحاولة مرة أخرى. لم يُخصم أي مبلغ."], retry: true },
  contact_configuration: { tone: "attention", icon: "info", badge: ["Unavailable", "غير متاح"], title: ["Confirmation is unavailable", "التأكيد غير متاح"], text: ["Booking confirmation is unavailable due to a Royal configuration issue. Please contact support and try again later.", "تعذّر تأكيد الحجز بسبب إعداد لدى Royal. يرجى التواصل مع الدعم والمحاولة لاحقًا."], support: true },
  unavailable: { tone: "attention", icon: "info", badge: ["Unavailable", "غير متاح"], title: ["Confirmation isn't available right now", "التأكيد غير متاح حاليًا"], text: ["Open the booking to see its current status before trying anything else.", "افتح الحجز لمعرفة حالته الحالية قبل أي محاولة أخرى."], support: true },
};

const bookingStatus = (view: ConfirmationView): Text =>
  view === "confirmed" ? ["Confirmed", "مؤكد"] : view === "failed" ? ["Not confirmed", "غير مؤكد"] : ["Not confirmed yet", "لم يتأكد بعد"];

/** The payment chip's colour, from the payment object only: paid is good, a pause or an unpaid state is not. */
const paymentTone = (payment: BookingPayment | null): "good" | "wait" | "bad" | "none" =>
  !payment ? "none" : payment.under_review ? "wait" : payment.status === "paid" ? "good" : payment.status === "held" ? "wait" : payment.status === "expired" || payment.status === "void" ? "bad" : "none";

/**
 * The result of "Pay with Wallet & Book". The confirmation request is sent once, by the click that
 * created this screen (the hook's `autoSend`); a reload, a revisit or a failed request never sends it
 * again on its own. It reports the backend's answer: confirmed only when the backend says confirmed, and
 * an unresolved supplier outcome is followed (7 s status reads for 3 minutes), never shown as a failure.
 */
export function WalletBookingResult({ bookingId, bookingNo, orderNo, customerTotal, currency, method = "wallet", stay, priceChanged, onRefreshRates, onViewChange }: {
  bookingId: string;
  bookingNo: string | null;
  orderNo: string | null;
  customerTotal: string | null;
  currency: string | null;
  /** "pay_later": the booking is confirmed first and paid afterwards from the booking page. */
  method?: "wallet" | "pay_later";
  stay: ConfirmedStay;
  /** The draft's customer total differs from the price the customer accepted: nothing is sent. */
  priceChanged: boolean;
  onRefreshRates: () => void;
  onViewChange?: (view: ConfirmationView) => void;
}) {
  const { t, locale } = useLocale();
  const id = useId();
  const lang = locale === "ar" ? "ar" : "en";
  const follow = useBookingConfirmation(bookingId, null, lang, !priceChanged);
  const { state, view, busy, failure, polling, windowEnded, waitSeconds, send, readStatus } = follow;
  useEffect(() => { onViewChange?.(view); }, [view, onViewChange]);
  const bookingHref = `/bookings/${encodeURIComponent(bookingId)}`;
  const payment = state?.payment ?? null;
  const rows = walletRows(walletProgress(view, payment));
  const heading = useRef<HTMLHeadingElement>(null);
  const shown = useRef<string | null>(null);
  const kind = priceChanged ? "price" : view === "confirmed" ? "confirmed" : view === "draft" && failure && failureScreen[failure.kind] && busy !== "status" ? `failure:${failure.kind}` : `view:${view}`;
  useEffect(() => {
    if (shown.current !== kind) { if (shown.current !== null && kind !== "confirmed") heading.current?.focus(); shown.current = kind; }
  }, [kind]);

  if (view === "confirmed") {
    return (
      <BookingConfirmedView
        method={method}
        bookingId={bookingId}
        bookingNo={bookingNo}
        orderNo={orderNo}
        confirmedAt={state?.confirmed_at ?? null}
        payment={payment}
        customerPrice={customerTotal}
        currency={currency}
        stay={stay}
        progress={rows}
        progressLabel={t("Booking progress", "مراحل الحجز")}
      />
    );
  }

  const failed = !priceChanged && view === "draft" && failure ? failureScreen[failure.kind] : undefined;
  const screen: Screen & { retry?: boolean; refreshRates?: boolean; wallet?: boolean; support?: boolean } = priceChanged
    ? { tone: "pending", icon: "info", badge: ["Price changed", "تغيّر السعر"], title: ["The price changed", "تغيّر السعر"], text: ["The booking price is different from the price you accepted. Nothing was charged and the booking wasn't confirmed. Refresh the rates to review the new price.", "سعر الحجز يختلف عن السعر الذي وافقت عليه. لم يُخصم أي مبلغ ولم يُؤكد الحجز. حدّث الأسعار لمراجعة السعر الجديد."], refreshRates: true }
    : failed ?? viewScreen[view] ?? viewScreen.other!;
  const open = !priceChanged && !failed && (view === "draft" || view === "wallet_held" || view === "preparing" || view === "processing" || view === "finalizing");
  const summary: [string, Text, string | null, "ltr" | "auto"][] = [
    ["booking-number", ["Booking reference", "مرجع الحجز"], bookingNo, "ltr"],
    ["method", ["Payment method", "طريقة الدفع"], method === "pay_later" ? t("Pay Later", "ادفع لاحقًا") : t("Royal Wallet", "محفظة رويال"), "auto"],
    ["customer-price", ["Customer selling price", "سعر البيع للعميل"], customerTotal ? formatMoney(customerTotal, currency) : null, "ltr"],
    ["payment-status", ["Payment status", "حالة الدفع"], paymentStatusText(payment, t) ?? t("Not reported yet", "لم يُبلَّغ بعد"), "auto"],
    ["booking-status", ["Booking status", "حالة الحجز"], t(...bookingStatus(view)), "auto"],
  ];
  const alert = !!failed || priceChanged;
  return (
    <div className={`${status.screen} ${styles.stack}`} data-booking-result={priceChanged ? "price-changed" : failed ? "failure" : view} data-result-method={method} aria-busy={!!busy}>
      <section className={status.hero} data-tone={screen.tone} aria-labelledby={`${id}-title`}>
        <span className={status.heroIcon} aria-hidden="true"><Icon name={screen.icon} /></span>
        <div className={status.heroText} role={alert ? "alert" : "status"} aria-live={alert ? "assertive" : "polite"}>
          <span className={status.badge} data-result-badge>{t(...screen.badge)}</span>
          <h3 id={`${id}-title`} ref={heading} tabIndex={-1}>{t(...screen.title)}</h3>
          <p>{t(...screen.text)}</p>
          {!priceChanged && !failed && <StatusChips payment={{ text: paymentStatusText(payment, t), tone: paymentTone(payment) }} booking={t(...bookingStatus(view))} bookingTone={view === "failed" ? "bad" : "wait"} />}
          {!priceChanged && failed && view !== "failed" && <p className={status.notConfirmed} data-not-confirmed>{t("Your hotel booking is not confirmed yet.", "حجز الفندق لم يتأكد بعد.")}</p>}
        </div>
      </section>

      {(failure && !failed) || polling || windowEnded ? (
        <div className={styles.notes}>
          {failure && !failed && (
            <div className={styles.warn} role="alert" data-confirm-failure={failure.kind}>
              <p>{failure.kind === "conflict" ? t("This booking is already being confirmed. Its current status is shown here.", "هذا الحجز قيد التأكيد بالفعل. حالته الحالية معروضة هنا.")
                : failure.kind === "uncertain" ? t("We couldn't get the supplier's answer, so we're reading the booking status instead of confirming again.", "تعذر الحصول على رد المورد، لذلك نقرأ حالة الحجز بدلًا من التأكيد مرة أخرى.")
                : t("The booking status couldn't be read just now. Try refreshing it.", "تعذرت قراءة حالة الحجز الآن. حاول تحديثها.")}</p>
            </div>
          )}
          {polling && <p className={styles.panelNote}>{t("Checking the status automatically…", "يتم التحقق من الحالة تلقائيًا…")}</p>}
          {windowEnded && <p className={styles.panelNote}>{t("Still in progress. Check again later; don't create another booking for the same stay.", "ما زال قيد المعالجة. تحقق لاحقًا، ولا تنشئ حجزًا آخر للإقامة نفسها.")}</p>}
        </div>
      ) : null}

      <ProgressTimeline rows={rows} label={t("Booking progress", "مراحل الحجز")} />

      <div className={styles.twoCol}>
        <StaySummary stay={stay} titleId={`${id}-stay`} />
        <section className={status.card} aria-labelledby={`${id}-summary`}>
          <h4 id={`${id}-summary`}>{t("Booking summary", "ملخص الحجز")}</h4>
          <dl className={status.summary}>
            {summary.map(([key, label, value, dir]) => value && <div key={key} data-summary={key} data-emphasis={key === "customer-price" || undefined}><dt>{t(...label)}</dt><dd><bdi dir={dir}>{value}</bdi></dd></div>)}
          </dl>
        </section>
      </div>

      <div className={status.actions}>
        {screen.retry && (
          <button type="button" className="button button--primary" disabled={!!busy || waitSeconds > 0} onClick={() => void send()} data-action="retry-wallet">
            {busy === "confirm" ? t("Paying…", "جارٍ الدفع…") : waitSeconds > 0 ? t(`Try again in ${waitSeconds}s`, `حاول مرة أخرى بعد ${waitSeconds} ثانية`) : t("Try again", "حاول مرة أخرى")}
          </button>
        )}
        {screen.wallet && <Link className="button button--outline" to="/wallet">{t("Top Up Wallet", "شحن المحفظة")}</Link>}
        {screen.refreshRates && <button type="button" className="button button--primary" onClick={onRefreshRates}>{t("Refresh rates", "تحديث الأسعار")}</button>}
        {!failed && !priceChanged && canReconcile(view) && (
          // Not while the status is being followed automatically: a second confirmation must not race it.
          <button type="button" className="button button--primary" disabled={!!busy || polling || waitSeconds > 0} data-confirm-locked={polling || undefined} onClick={() => void send()}>
            {busy === "confirm" ? t("Checking with supplier…", "جارٍ التحقق مع المورد…") : t("Check with supplier", "التحقق مع المورد")}
          </button>
        )}
        {!priceChanged && !failed && view !== "failed" && (
          <button type="button" className="button button--outline" disabled={!!busy} onClick={() => void readStatus()}>
            {busy === "status" ? t("Refreshing…", "جارٍ التحديث…") : t("Refresh Status", "تحديث الحالة")}
          </button>
        )}
        <Link className={screen.retry || screen.refreshRates ? "button button--outline" : "button button--primary"} to={bookingHref} data-action="view-booking">{t("View My Booking", "عرض حجزي")}</Link>
        {(screen.support || view === "failed" || view === "manual_review") && <Link className="button button--outline" to="/contact">{t("Contact Support", "تواصل مع الدعم")}</Link>}
        {/* Not offered while the outcome is open: a new search could lead to a second booking for the same stay. */}
        {(!open && view !== "manual_review" && view !== "finalizing") && <Link className="button button--outline" to="/search">{t("Back to Hotel Search", "العودة إلى بحث الفنادق")}</Link>}
      </div>
    </div>
  );
}
