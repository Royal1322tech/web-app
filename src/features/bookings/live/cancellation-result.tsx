import { useLocale } from "@/features/localization/locale-provider";
import { formatMoney } from "@/lib/money";
import { bookingStatusLabel } from "./b2b-bookings";
import { LiveStatusBadge } from "./live-booking-ui";
import { cancellationStatusLabel, cancellationTone, centsToAmount, isRefundSettled, refundStatusLabel, refundTone, type CancellationStatus, type CancellationTone } from "./b2b-cancellation";
import styles from "./cancellation-policy-view.module.css";

const toneClass: Record<CancellationTone, string> = { success: "confirmed", pending: "pending", failed: "failed" };

/** A cancellation or refund state as a status pill; the wording is the backend's value, never inferred. */
export function CancellationPill({ value, kind }: { value: string | null; kind: "cancellation" | "refund" }) {
  const { t } = useLocale();
  const tone = kind === "refund" ? refundTone(value) : cancellationTone(value);
  return (
    <span className={`status-badge status-badge--${toneClass[tone]}`} data-cancellation-badge={kind} data-tone={tone}>
      {kind === "refund" ? refundStatusLabel(value, t) : cancellationStatusLabel(value, t)}
    </span>
  );
}

/** What the page is waiting for, from the request's own states (never guessed): shown while polling. */
function waitingFor(request: CancellationStatus): "royal" | "supplier" | "refund" | null {
  if (request.status === "pending_admin") return "royal";
  if (request.status === "pending_supplier" || request.status === "pending" || request.status === "processing") return "supplier";
  if (request.status === "cancelled" && !["completed", "refunded", "not_required", "none", "failed", "rejected"].includes(request.refund_status ?? "")) return "refund";
  return null;
}

const refundNote: Record<string, [string, string]> = {
  pending: ["The booking is cancelled. Royal Vacation will confirm the refund.", "تم إلغاء الحجز. ستؤكد رويال فاكيشن الاسترداد."],
  pending_review: ["Royal Vacation is reviewing the refund.", "تقوم رويال فاكيشن بمراجعة الاسترداد."],
  full_approved: ["Royal Vacation approved a full refund. It isn't credited until it shows as completed.", "وافقت رويال فاكيشن على استرداد كامل. لا يُضاف إلى المحفظة حتى تظهر حالته مكتملة."],
  partial_approved: ["Royal Vacation approved a partial refund. It isn't credited until it shows as completed.", "وافقت رويال فاكيشن على استرداد جزئي. لا يُضاف إلى المحفظة حتى تظهر حالته مكتملة."],
  processing: ["The refund is being credited to your company wallet.", "يجري إضافة الاسترداد إلى محفظة شركتك."],
  completed: ["The refund was credited to your company wallet.", "تمت إضافة الاسترداد إلى محفظة شركتك."],
  rejected: ["Royal Vacation didn't approve a refund for this cancellation.", "لم توافق رويال فاكيشن على استرداد لهذا الإلغاء."],
};

/**
 * What the backend reports about an existing cancellation request, with the booking, cancellation and
 * refund statuses kept apart and the refund amounts told apart: estimated (before approval), approved
 * (by Royal) and settled (credited to the wallet). Every amount is the backend's own; a missing one is
 * left out, and nothing here is calculated. While something is still moving the page updates itself;
 * failures, rejections and manual review point to support rather than guessing an outcome.
 */
export function CancellationResult({ request, bookingStatus, currency, polling, timedOut, onCheckAgain, onReviewTerms, support }: {
  request: CancellationStatus;
  bookingStatus: string | null;
  /** The policy's currency, used only when the request carries none. */
  currency: string | null;
  polling: boolean;
  timedOut: boolean;
  onCheckAgain: () => void;
  /** Opens the confirmation again with the current terms (renewed acceptance). */
  onReviewTerms?: () => void;
  support: React.ReactNode;
}) {
  const { t } = useLocale();
  const code = request.currency ?? currency;
  const money = (value: number | null) => (value !== null && code ? formatMoney(centsToAmount(value)!, code) : null);
  // Cancellation and refund are judged separately: a failed refund doesn't undo a cancelled booking, and vice versa.
  const cancellationFailed = cancellationTone(request.status) === "failed";
  const refundFailed = refundTone(request.refund_status) === "failed";
  const review = request.status === "manual_review";
  const renewal = request.status === "awaiting_acceptance";
  const settledRefund = isRefundSettled(request.refund_status);
  const estimatedCharge = money(request.estimated_charge_cents);
  const estimatedRefund = money(request.estimated_refund_cents);
  const approved = money(request.approved_refund_cents);
  // Only a refund the backend marks completed has a settled amount.
  const settled = settledRefund ? money(request.settled_refund_cents) : null;
  // An earlier-workflow request has just one amount, with no estimate or approval behind it.
  const earlier = request.approved_refund_cents === null && request.settled_refund_cents === null && request.estimated_refund_cents === null ? money(request.refund_cents) : null;
  const waiting = polling ? waitingFor(request) : null;
  const note = request.status === "cancelled" ? refundNote[request.refund_status ?? ""] : null;
  const unresolved = !note && !renewal && !cancellationFailed && !settledRefund && !approved && !earlier && request.refund_status !== "not_required" && request.refund_status !== "rejected";
  return (
    <div className={styles.terms} data-cancellation-status={request.status} data-refund-status={request.refund_status ?? undefined}>
      <dl className={styles.facts}>
        {bookingStatus && <div><dt>{t("Booking", "الحجز")}</dt><dd><LiveStatusBadge status={bookingStatus}>{bookingStatusLabel(bookingStatus, t)}</LiveStatusBadge></dd></div>}
        <div><dt>{t("Cancellation", "الإلغاء")}</dt><dd><CancellationPill value={request.status} kind="cancellation" /></dd></div>
        {!renewal && request.status !== "rejected" && <div><dt>{t("Refund", "الاسترداد")}</dt><dd><CancellationPill value={request.refund_status} kind="refund" /></dd></div>}
        {!renewal && estimatedCharge && <div data-amount="estimated-charge"><dt>{t("Estimated cancellation charge", "رسوم الإلغاء التقديرية")}</dt><dd><bdi dir="ltr">{estimatedCharge}</bdi></dd></div>}
        {!renewal && estimatedRefund && <div data-amount="estimated-refund"><dt>{t("Estimated refund", "الاسترداد التقديري")}</dt><dd><bdi dir="ltr">{estimatedRefund}</bdi></dd></div>}
        {!renewal && approved && <div data-amount="approved-refund"><dt>{t("Approved refund", "الاسترداد المعتمد")}</dt><dd><bdi dir="ltr">{approved}</bdi></dd></div>}
        {settled && <div data-amount="settled-refund"><dt>{t("Refunded to wallet", "المسترد إلى المحفظة")}</dt><dd><bdi dir="ltr">{settled}</bdi></dd></div>}
        {!renewal && earlier && <div data-amount="refund"><dt>{t("Refund amount", "مبلغ الاسترداد")}</dt><dd><bdi dir="ltr">{earlier}</bdi></dd></div>}
        {!renewal && (approved || settled || earlier || estimatedRefund) && request.refund_destination === "agency_wallet" && <div><dt>{t("Refund goes to", "يُضاف الاسترداد إلى")}</dt><dd>{t("Company wallet", "محفظة الشركة")}</dd></div>}
      </dl>
      {renewal && (
        <div className={styles.inlineAction} data-renewed-acceptance>
          <p className={styles.explanation} role="status">{t("The cancellation terms changed after you asked to cancel. Nothing is sent to the supplier until you accept the current terms.", "تغيّرت شروط الإلغاء بعد طلبك. لن يُرسل شيء إلى المورد حتى توافق على الشروط الحالية.")}</p>
          {onReviewTerms && <button type="button" className="button button--primary" onClick={onReviewTerms}>{t("Review and accept the new terms", "راجع الشروط الجديدة ووافق عليها")}</button>}
        </div>
      )}
      {note && <p className={styles.explanation} role="status" data-refund-note>{t(...note)}</p>}
      {unresolved && request.status !== "rejected" && <p className={styles.explanation}>{t("The refund amount isn't final. Royal Vacation confirms it after the supplier confirms and the refund is reviewed.", "مبلغ الاسترداد غير نهائي. تؤكده رويال فاكيشن بعد تأكيد المورد ومراجعة الاسترداد.")}</p>}
      {waiting && !timedOut && (
        <p className={styles.explanation} role="status">
          {waiting === "royal" ? t("Waiting for Royal Vacation to review the request. This page updates automatically.", "بانتظار مراجعة رويال فاكيشن للطلب. تتحدث هذه الصفحة تلقائيًا.")
            : waiting === "supplier" ? t("Waiting for the supplier to confirm. This page updates automatically.", "بانتظار تأكيد المورد. تتحدث هذه الصفحة تلقائيًا.")
            : t("Waiting for the refund to complete. This page updates automatically.", "بانتظار اكتمال الاسترداد. تتحدث هذه الصفحة تلقائيًا.")}
        </p>
      )}
      {waiting && timedOut && (
        <div className={styles.inlineAction}>
          <p className={styles.explanation}>{waiting === "royal" || request.refund_status === "pending_review" ? t("Royal Vacation hasn't finished reviewing yet. Check again later.", "لم تنتهِ رويال فاكيشن من المراجعة بعد. تحقق مرة أخرى لاحقًا.") : t("This is taking longer than usual.", "يستغرق هذا وقتًا أطول من المعتاد.")}</p>
          <button type="button" className="button button--outline" onClick={onCheckAgain}>{t("Check again", "تحقق مرة أخرى")}</button>
        </div>
      )}
      {(cancellationFailed || refundFailed || review) && (
        <div className={styles.inlineAction}>
          <p className={styles.explanation} role="status">
            {request.status === "rejected" ? t("Royal Vacation didn't approve this cancellation. The booking is unchanged.", "لم توافق رويال فاكيشن على هذا الإلغاء. الحجز كما هو دون تغيير.")
              : cancellationFailed ? t("This cancellation didn't complete. The booking is unchanged.", "لم يكتمل هذا الإلغاء. الحجز كما هو دون تغيير.")
              : refundFailed && request.refund_status === "rejected" ? t("The booking is cancelled, but Royal Vacation didn't approve a refund. Contact Royal Vacation for details.", "تم إلغاء الحجز، لكن رويال فاكيشن لم توافق على استرداد. تواصل معها للتفاصيل.")
              : refundFailed ? t("The booking is cancelled, but its refund didn't complete. Contact Royal Vacation so it can be resolved.", "تم إلغاء الحجز، لكن لم يكتمل الاسترداد. تواصل مع رويال فاكيشن لحله.")
              : t("Royal Vacation is reviewing this cancellation.", "تقوم رويال فاكيشن بمراجعة هذا الإلغاء.")}
          </p>
          {support}
        </div>
      )}
    </div>
  );
}
