import { useId } from "react";
import { Link } from "react-router-dom";
import { Icon, type IconName } from "@/components/ui/icon";
import { ProgressTimeline, StatusChips, type ProgressRow } from "@/features/bookings/live/booking-confirmed-view";
import payment from "@/features/finance/payment-status.module.css";
import { useLocale } from "@/features/localization/locale-provider";
import type { OfflineBooking } from "../api/b2b-offline";
import { offlineStates } from "../offline-labels";
import { isOfflineSettled, offlineStageStates, offlineStages, offlineTransferView, type OfflineStageKey, type OfflineTransferView, type SubmittedTransfer } from "../offline-transfer-progress";

type Text = [en: string, ar: string];
type Tone = "pending" | "approved" | "processing" | "confirmed" | "rejected" | "failed" | "attention";

const hero: Record<OfflineTransferView, { tone: Tone; icon: IconName; badge: Text; title: Text; text: Text }> = {
  pending: {
    tone: "pending", icon: "clock", badge: ["Pending verification", "قيد التحقق"], title: ["Pending payment verification", "الدفع قيد التحقق"],
    text: ["Your receipt was sent. Royal's finance team is checking the transfer. A receipt doesn't confirm the payment or the reservation.", "تم إرسال إيصالك. يتحقق الفريق المالي في رويال من التحويل. الإيصال لا يؤكد الدفع ولا الحجز."],
  },
  rejected: {
    tone: "rejected", icon: "close", badge: ["Rejected", "مرفوض"], title: ["Transfer rejected", "تم رفض التحويل"],
    text: ["Royal's finance team didn't accept this transfer. Nothing was added to your wallet and the booking is not confirmed. You can start a new transfer for this booking.", "لم يقبل الفريق المالي في رويال هذا التحويل. لم يُضف أي رصيد لمحفظتك والحجز غير مؤكد. يمكنك بدء تحويل جديد لهذا الحجز."],
  },
  reserving: {
    tone: "approved", icon: "check", badge: ["Payment approved", "تمت الموافقة على الدفع"], title: ["Payment approved", "تمت الموافقة على الدفع"],
    text: ["Royal approved your transfer and credited your company wallet in USD. The booking amount is being held; the booking isn't with Royal for confirmation until that is done.", "وافقت رويال على تحويلك وأضافت الرصيد إلى محفظة شركتك بالدولار. يجري حجز مبلغ الحجز، ولا يصل الحجز إلى رويال للتأكيد قبل اكتمال ذلك."],
  },
  awaiting_confirmation: {
    tone: "processing", icon: "hourglass", badge: ["Awaiting Royal", "بانتظار رويال"], title: ["Awaiting Royal confirmation", "بانتظار تأكيد رويال"],
    text: ["The booking amount is held in your company wallet. Royal confirms this booking by hand with the hotel. The amount is charged only when Royal confirms it.", "مبلغ الحجز محجوز في محفظة شركتك. تؤكد رويال هذا الحجز يدويًا مع الفندق، ولا يُخصم المبلغ إلا عند تأكيدها."],
  },
  manual_review: {
    tone: "attention", icon: "info", badge: ["Under review", "قيد المراجعة"], title: ["Booking under manual review", "الحجز قيد المراجعة اليدوية"],
    text: ["Your transfer was approved and the funds stay in your company wallet. Royal is checking how to continue this booking. Nothing was changed or recalculated.", "تمت الموافقة على تحويلك وتبقى الأموال في محفظة شركتك. تراجع رويال كيفية متابعة هذا الحجز. لم يتغير شيء ولم يُعاد حساب أي مبلغ."],
  },
  closed: {
    tone: "failed", icon: "close", badge: ["Booking closed", "أُغلق الحجز"], title: ["Booking closed after approval", "أُغلق الحجز بعد الموافقة"],
    text: ["Your transfer was approved, but this booking had been cancelled or closed. No amount was held for it, and the credit stays available in your company wallet (USD).", "تمت الموافقة على تحويلك، لكن هذا الحجز كان قد أُلغي أو أُغلق. لم يُحجز أي مبلغ له ويبقى الرصيد متاحًا في محفظة شركتك (بالدولار)."],
  },
  hotel_rejected: {
    tone: "failed", icon: "close", badge: ["Not confirmed", "غير مؤكد"], title: ["Royal couldn't confirm this booking", "لم تتمكن رويال من تأكيد هذا الحجز"],
    text: ["Your transfer was approved, but Royal rejected this booking. Any held amount is released and the credit stays in your company wallet (USD). You can make a new request.", "تمت الموافقة على تحويلك، لكن رويال رفضت هذا الحجز. يُرفع الحجز عن أي مبلغ محجوز ويبقى الرصيد في محفظة شركتك (بالدولار). يمكنك تقديم طلب جديد."],
  },
  confirmed: {
    tone: "confirmed", icon: "check", badge: ["Confirmed", "مؤكد"], title: ["Booking confirmed by Royal", "أكدت رويال الحجز"],
    text: ["Royal confirmed this booking with the hotel. Open the booking to see its voucher and invoice.", "أكدت رويال هذا الحجز مع الفندق. افتح الحجز لعرض القسيمة والفاتورة."],
  },
};

const stageLabel: Record<OfflineStageKey, Text> = {
  request: ["Booking request created", "تم إنشاء طلب الحجز"],
  receipt: ["Payment receipt submitted", "تم إرسال إيصال الدفع"],
  verification: ["Payment verification", "التحقق من الدفع"],
  hold: ["Amount held in your wallet", "حجز المبلغ في محفظتك"],
  royal: ["Royal confirmation", "تأكيد رويال"],
  confirmed: ["Booking confirmed", "تأكيد الحجز"],
};

/** What follows a receipt for an offline booking. It reports the backend's states; it never confirms anything. */
export function OfflinePaymentStatus({ transfer, booking, customerPrice, walletCredit, bookingHref, busy, onRefresh, onReplace }: {
  transfer: SubmittedTransfer;
  booking: OfflineBooking | null;
  customerPrice: string | null;
  walletCredit: string | null;
  bookingHref: string;
  busy: boolean;
  onRefresh: () => void;
  /** A rejected transfer can be replaced by a new one for the same booking. */
  onReplace?: () => void;
}) {
  const { t } = useLocale();
  const id = useId();
  const view = offlineTransferView(transfer, booking);
  const content = hero[view];
  const stages = offlineStageStates(view);
  const rows: ProgressRow[] = offlineStages.map((key) => ({ key, state: stages[key], label: stageLabel[key] }));
  const states = booking ? offlineStates(booking, t) : [];
  const stateOf = (key: string) => states.find((item) => item.id === key)?.value ?? null;
  const summary: [string, Text, string | null][] = [
    ["booking-number", ["Booking number", "رقم الحجز"], booking?.booking_no ?? null],
    ["reference", ["Transfer reference", "مرجع التحويل"], transfer.reference],
    ["hotel", ["Hotel", "الفندق"], booking?.hotel_name ?? null],
    ["method", ["Payment method", "طريقة الدفع"], t("Bank transfer", "تحويل بنكي")],
    ["customer-price", ["Total price", "السعر الإجمالي"], customerPrice],
    ["wallet-credit", ["Credited to your wallet (USD)", "يُضاف إلى محفظتك (دولار)"], transfer.status === "approved" ? walletCredit : null],
    ["payment-status", ["Payment", "الدفع"], stateOf("payment")],
    ["royal-status", ["Royal confirmation", "تأكيد رويال"], stateOf("fulfillment")],
  ];
  return (
    <div className={payment.screen} data-offline-payment={view} data-payment-status={transfer.status} aria-busy={busy}>
      <section className={payment.hero} data-tone={content.tone} aria-labelledby={`${id}-title`}>
        <span className={payment.heroIcon} aria-hidden="true"><Icon name={content.icon} /></span>
        <div className={payment.heroText} role="status" aria-live="polite">
          <span className={payment.badge} data-payment-badge>{t(...content.badge)}</span>
          <h3 id={`${id}-title`}>{t(...content.title)}</h3>
          <p>{t(...content.text)}</p>
          <StatusChips
            payment={{ text: stateOf("payment"), tone: view === "rejected" || view === "closed" || view === "hotel_rejected" ? "bad" : view === "confirmed" || view === "awaiting_confirmation" ? "good" : "wait" }}
            booking={stateOf("fulfillment") ?? t("Not confirmed yet", "لم يتأكد بعد")}
            bookingTone={view === "confirmed" ? "good" : view === "hotel_rejected" || view === "closed" ? "bad" : "wait"}
          />
          {transfer.status === "rejected" && transfer.rejection_reason && <p className={payment.reason} data-rejection-reason>{t("Reason", "السبب")}: <bdi>{transfer.rejection_reason}</bdi></p>}
        </div>
      </section>
      <ProgressTimeline rows={rows} label={t("Payment progress", "مراحل الدفع")} payment />
      <section className={payment.card} aria-labelledby={`${id}-summary`}>
        <h4 id={`${id}-summary`}>{t("Transaction summary", "ملخص العملية")}</h4>
        <dl className={payment.summary}>
          {summary.map(([key, label, value]) => value && (
            <div key={key} data-summary={key} data-transfer-detail={key}><dt>{t(...label)}</dt><dd><bdi dir="auto">{value}</bdi></dd></div>
          ))}
        </dl>
      </section>
      <div className={payment.actions}>
        <Link className="button button--primary" to={bookingHref}>{t("View booking", "عرض الحجز")}</Link>
        {view === "rejected" && onReplace && <button type="button" className="button button--primary" data-replace-transfer onClick={onReplace}>{t("Start a new transfer", "بدء تحويل جديد")}</button>}
        {!isOfflineSettled(view) && <button type="button" className="button button--outline" disabled={busy} onClick={onRefresh}>{busy ? t("Refreshing…", "جارٍ التحديث…") : t("Refresh status", "تحديث الحالة")}</button>}
        {(view === "closed" || view === "hotel_rejected" || view === "manual_review") && <Link className="button button--outline" to="/contact">{t("Contact Support", "تواصل مع الدعم")}</Link>}
      </div>
    </div>
  );
}
