import { useLocale } from "@/features/localization/locale-provider";
import { formatMoney } from "@/lib/money";
import { cancellationStatusLabel, cancellationTone, centsToAmount, type CancellationStatus, type CancellationTone } from "./b2b-cancellation";
import styles from "./cancellation-policy-view.module.css";

const toneClass: Record<CancellationTone, string> = { success: "confirmed", pending: "pending", failed: "failed" };

/** A cancellation or refund state as a status pill; the wording is the backend's value, never inferred. */
export function CancellationPill({ value, kind }: { value: string | null; kind: "cancellation" | "refund" }) {
  const { t } = useLocale();
  return (
    <span className={`status-badge status-badge--${toneClass[cancellationTone(value)]}`} data-cancellation-badge={kind} data-tone={cancellationTone(value)}>
      {cancellationStatusLabel(value, t)}
    </span>
  );
}

/**
 * What the backend reports about an existing cancellation request: its status and its refund status.
 * While either is still moving the page says so and updates itself; once both are final nothing here
 * asks the user to refresh. Failures and manual review point to support rather than guessing an outcome.
 */
export function CancellationResult({ request, currency, polling, timedOut, onCheckAgain, support }: {
  request: CancellationStatus;
  /** The policy's currency, used only to label the backend's refund_cents. */
  currency: string | null;
  polling: boolean;
  timedOut: boolean;
  onCheckAgain: () => void;
  support: React.ReactNode;
}) {
  const { t } = useLocale();
  // Cancellation and refund are judged separately: a failed refund doesn't undo a cancelled booking, and vice versa.
  const cancellationFailed = cancellationTone(request.status) === "failed";
  const refundFailed = cancellationTone(request.refund_status) === "failed";
  const review = request.status === "manual_review";
  const refund = request.refund_cents !== null && currency ? formatMoney(centsToAmount(request.refund_cents)!, currency) : null;
  return (
    <div className={styles.terms} data-cancellation-status={request.status}>
      <dl className={styles.facts}>
        <div><dt>{t("Cancellation", "الإلغاء")}</dt><dd><CancellationPill value={request.status} kind="cancellation" /></dd></div>
        <div><dt>{t("Refund", "الاسترداد")}</dt><dd><CancellationPill value={request.refund_status} kind="refund" /></dd></div>
        {refund && <div><dt>{t("Refund amount", "مبلغ الاسترداد")}</dt><dd><bdi dir="ltr">{refund}</bdi></dd></div>}
      </dl>
      {polling && !timedOut && <p className={styles.explanation} role="status">{t("Waiting for the supplier to confirm. This page updates automatically.", "بانتظار تأكيد المورد. تتحدث هذه الصفحة تلقائيًا.")}</p>}
      {polling && timedOut && (
        <div className={styles.inlineAction}>
          <p className={styles.explanation}>{t("This is taking longer than usual.", "يستغرق هذا وقتًا أطول من المعتاد.")}</p>
          <button type="button" className="button button--outline" onClick={onCheckAgain}>{t("Check again", "تحقق مرة أخرى")}</button>
        </div>
      )}
      {(cancellationFailed || refundFailed || review) && (
        <div className={styles.inlineAction}>
          <p className={styles.explanation} role="status">
            {cancellationFailed ? t("This cancellation didn't complete. The booking is unchanged.", "لم يكتمل هذا الإلغاء. الحجز كما هو دون تغيير.")
              : refundFailed ? t("The booking is cancelled, but its refund didn't complete. Contact Royal Vacation so it can be resolved.", "تم إلغاء الحجز، لكن لم يكتمل الاسترداد. تواصل مع رويال فاكيشن لحله.")
              : t("Royal Vacation is reviewing this cancellation.", "تقوم رويال فاكيشن بمراجعة هذا الإلغاء.")}
          </p>
          {support}
        </div>
      )}
    </div>
  );
}
