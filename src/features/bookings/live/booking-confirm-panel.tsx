import { useId } from "react";
import { Link } from "react-router-dom";
import { Icon, type IconName } from "@/components/ui/icon";
import { useLocale } from "@/features/localization/locale-provider";
import {
  canReconcile,
  paymentNote,
  type BookingConfirmation,
  type ConfirmFailure,
  type ConfirmationView,
} from "./b2b-booking-confirm";
import { useBookingConfirmation } from "./use-booking-confirmation";
import styles from "./booking-confirm.module.css";

type Text = [string, string];

/** A UTC instant from the backend, in the reader's local time. */
function formatDeadline(iso: string, lang: "en" | "ar") {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return new Intl.DateTimeFormat(lang === "ar" ? "ar-EG" : "en-GB", { dateStyle: "medium", timeStyle: "short" }).format(date);
}

const viewText: Record<ConfirmationView, { title: Text; text: Text }> = {
  draft: { title: ["Draft: not confirmed yet", "مسودة: لم يتم التأكيد بعد"], text: ["Nothing has been charged and no reservation has been made.", "لم يتم أي خصم ولم يُنشأ أي حجز."] },
  wallet_held: { title: ["Wallet amount held", "تم حجز المبلغ في المحفظة"], text: ["The amount is held in your wallet while the confirmation is prepared.", "المبلغ محجوز في محفظتك أثناء تجهيز التأكيد."] },
  preparing: { title: ["Preparing confirmation", "جارٍ تجهيز التأكيد"], text: ["The supplier is preparing the booking. This page updates automatically.", "يجهّز المورد الحجز. تتحدث هذه الصفحة تلقائيًا."] },
  processing: { title: ["Supplier processing", "المورد يعالج الحجز"], text: ["The supplier is processing the booking. This page updates automatically.", "يعالج المورد الحجز. تتحدث هذه الصفحة تلقائيًا."] },
  manual_review: { title: ["Manual review", "مراجعة يدوية"], text: ["Royal Vacation is reviewing this booking with the supplier. Don't create another booking for the same stay.", "تراجع رويال فاكيشن هذا الحجز مع المورد. لا تنشئ حجزًا آخر للإقامة نفسها."] },
  finalizing: { title: ["Finalizing booking outcome", "جارٍ إنهاء نتيجة الحجز"], text: ["The booking wasn't completed. We're finalizing the outcome; this page updates automatically. Don't create another booking for the same stay yet.", "لم يكتمل الحجز. نُنهي النتيجة الآن وتتحدث هذه الصفحة تلقائيًا. لا تنشئ حجزًا آخر للإقامة نفسها بعد."] },
  confirmed: { title: ["Booking confirmed", "تم تأكيد الحجز"], text: ["The supplier confirmed this booking.", "أكد المورد هذا الحجز."] },
  failed: { title: ["Booking not confirmed", "لم يتم تأكيد الحجز"], text: ["The confirmation expired or failed before the supplier finished it.", "انتهت صلاحية التأكيد أو فشل قبل أن يُكمله المورد."] },
  other: { title: ["Status updated", "تم تحديث الحالة"], text: ["See the booking details for its current status.", "اطّلع على تفاصيل الحجز لمعرفة حالته الحالية."] },
};

/** A status-appropriate icon only; it carries no logic of its own. */
const viewIcon: Record<ConfirmationView, IconName> = {
  draft: "clock", wallet_held: "lock", preparing: "hourglass", processing: "hourglass",
  manual_review: "shield", finalizing: "hourglass", confirmed: "check", failed: "close", other: "info",
};

const failureText: Record<ConfirmFailure, Text> = {
  signed_out: ["Your session has ended. Sign in again.", "انتهت جلستك. سجّل الدخول مرة أخرى."],
  disabled: ["Booking confirmation isn't available for your account or on this environment yet.", "تأكيد الحجز غير متاح لحسابك أو في هذه البيئة حاليًا."],
  insufficient_funds: ["Your wallet doesn't have enough available balance for this debit. Nothing was charged.", "لا يوجد رصيد متاح كافٍ في محفظتك لهذا الخصم. لم يتم أي خصم."],
  conflict: ["This booking is already being confirmed, or this draft can no longer be confirmed. Its current status is shown below.", "هذا الحجز قيد التأكيد بالفعل، أو لم يعد من الممكن تأكيد هذه المسودة. حالته الحالية معروضة أدناه."],
  expired: ["The price check for this draft has expired. Refresh the rates and create a new draft.", "انتهت صلاحية التحقق من سعر هذه المسودة. حدّث الأسعار وأنشئ مسودة جديدة."],
  not_found: ["This booking wasn't found in your company.", "لم يُعثر على هذا الحجز في شركتك."],
  validation: ["The confirmation wasn't accepted. Check the booking and try again.", "لم يُقبل التأكيد. تحقق من الحجز وحاول مرة أخرى."],
  rate_limited: ["Too many requests. Wait a minute before trying again.", "طلبات كثيرة. انتظر دقيقة قبل المحاولة مرة أخرى."],
  contact_configuration: ["Booking confirmation is unavailable due to a Royal configuration issue. Please contact support and try again later.", "تعذّر تأكيد الحجز بسبب إعداد لدى Royal. يرجى التواصل مع الدعم والمحاولة لاحقًا."],
  uncertain: ["We couldn't get the supplier's answer. Checking the booking status instead of confirming again…", "تعذر الحصول على رد المورد. نتحقق من حالة الحجز بدلًا من التأكيد مرة أخرى…"],
  unavailable: ["Confirmation isn't available right now. Please try again later.", "التأكيد غير متاح حاليًا. يرجى المحاولة لاحقًا."],
};

/**
 * Follows a confirmation that has already started (Booking Details). A new wallet payment starts only
 * from the checkout's "Pay with Wallet & Book" click (owner, 2026-12-20). A booking is shown as confirmed only when the
 * backend says confirmed. An unknown outcome is never retried automatically: the status is read, and
 * "Check with supplier" reconciles the same attempt on request.
 */
export function BookingConfirmPanel({ bookingId, initial }: {
  bookingId: string;
  initial: BookingConfirmation | null;
}) {
  const { t, locale } = useLocale();
  const id = useId();
  const lang = locale === "ar" ? "ar" : "en";
  const { state, view, busy, failure, polling, windowEnded, waitSeconds, send, readStatus } = useBookingConfirmation(bookingId, initial, lang);

  // "Held in your wallet" is said only when the backend's payment object says held; confirmation_state alone doesn't say it.
  const walletUnconfirmed = view === "wallet_held" && state?.payment?.status !== "held";
  const copy = viewText[walletUnconfirmed ? "preparing" : view];
  const note = view === "confirmed" ? paymentNote(state?.payment, (iso) => formatDeadline(iso, lang)) : null;
  return (
    <section className={styles.panel} aria-labelledby={`${id}-title`} data-confirm-view={view} aria-busy={!!busy}>
      <h3 id={`${id}-title`} className={styles.titleRow}><span className={styles.viewIcon} data-view={view} aria-hidden="true"><Icon name={viewIcon[walletUnconfirmed ? "preparing" : view]} /></span>{t(...copy.title)}</h3>
      <p role="status" aria-live="polite">{t(...copy.text)}{view === "confirmed" && state?.confirmed_at && <> <bdi dir="ltr">{state.confirmed_at.slice(0, 16).replace("T", " ")} UTC</bdi></>}</p>
      {/* Payment wording comes from the backend's payment object, and only once the booking is confirmed. */}
      {note && <p className={styles.note} data-payment-note={note.kind}>{t(...note.text)}</p>}

      {failure && (
        <p className={styles.warning} role="alert" data-confirm-failure={failure.kind}>
          {t(...failureText[failure.kind])}
          {waitSeconds > 0 && <> {t(`Try again in ${waitSeconds} seconds.`, `حاول مرة أخرى بعد ${waitSeconds} ثانية.`)}</>}
          {failure.kind === "insufficient_funds" && <> <Link to="/wallet">{t("View wallet", "عرض المحفظة")}</Link></>}
        </p>
      )}
      {polling && <p className={styles.note}>{t("Checking the status automatically…", "يتم التحقق من الحالة تلقائيًا…")}</p>}
      {windowEnded && <p className={styles.note}>{t("Still in progress. Check again later; don't create another booking for the same stay.", "ما زال قيد المعالجة. تحقق لاحقًا، ولا تنشئ حجزًا آخر للإقامة نفسها.")}</p>}

      <div className={styles.actions}>
        {canReconcile(view) && (
          // Not while the status is being followed automatically: that is the in-progress window, and a second confirmation must not race it.
          <button type="button" className="button button--primary" disabled={!!busy || polling || waitSeconds > 0} data-confirm-locked={polling || undefined} onClick={() => void send()}>
            {busy === "confirm" ? t("Checking with supplier…", "جارٍ التحقق مع المورد…") : t("Check with supplier", "التحقق مع المورد")}
          </button>
        )}
        {view !== "draft" && view !== "confirmed" && view !== "failed" && (
          <button type="button" className="button button--outline" disabled={!!busy} onClick={() => void readStatus()}>
            {busy === "status" ? t("Refreshing…", "جارٍ التحديث…") : t("Refresh status", "تحديث الحالة")}
          </button>
        )}
      </div>
    </section>
  );
}
