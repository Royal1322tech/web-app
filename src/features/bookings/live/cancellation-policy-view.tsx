import { useLocale } from "@/features/localization/locale-provider";
import { formatMoney } from "@/lib/money";
import { centsToAmount, type CancellationPolicy } from "./b2b-cancellation";
import { isFreeDeadlineExpired } from "./cancellation-state";
import styles from "./cancellation-policy-view.module.css";

/** The deadline in the policy's own timezone (never the browser's), so the label next to it is true. Bad zones fall back to UTC. */
export function formatDeadline(iso: string | null, timezone: string | null, locale: string): string | null {
  if (!iso || Number.isNaN(Date.parse(iso))) return null;
  const format = (timeZone: string) => new Date(iso).toLocaleString(locale, { dateStyle: "medium", timeStyle: "short", timeZone });
  try { return format(timezone ?? "UTC"); } catch { return format("UTC"); }
}

/**
 * The backend's cancellation policy, shown exactly as returned: refundable, non-refundable or
 * unavailable. Nothing here is computed; a missing/unverified policy says so instead of guessing.
 */
export function CancellationPolicySummary({ policy, compact = false }: { policy: CancellationPolicy | null; compact?: boolean }) {
  const { t, locale } = useLocale();
  if (!policy || policy.type === "unavailable" || !policy.verified) {
    return (
      <p className={styles.line} data-cancellation-policy="unavailable">
        {t("Cancellation policy not available", "سياسة الإلغاء غير متوفرة")}
      </p>
    );
  }
  const refundable = policy.type === "free_cancellation" && policy.is_refundable !== false;
  const deadline = formatDeadline(policy.free_cancellation_until, policy.timezone, locale);
  return (
    <div className={styles.line} data-cancellation-policy={policy.type} data-refundable={refundable || undefined}>
      <span className={`${styles.badge}${refundable ? ` ${styles.badgeFree}` : ""}`}>
        {refundable ? t("Free cancellation", "إلغاء مجاني") : t("Non-refundable", "غير قابل للاسترداد")}
      </span>
      {!compact && deadline && refundable && (
        <span className={styles.deadline}>{t(`Free until ${deadline}`, `مجاني حتى ${deadline}`)} <bdi dir="ltr">({policy.timezone ?? "UTC"})</bdi></span>
      )}
      {!compact && policy.message && <span className={styles.message}><bdi>{policy.message}</bdi></span>}
      {!compact && policy.estimated_refund_cents !== null && policy.currency && (
        <span className={styles.refund}>{t("Estimated refund", "الاسترداد التقديري")}: <bdi dir="ltr">{formatMoney(centsToAmount(policy.estimated_refund_cents)!, policy.currency)}</bdi></span>
      )}
    </div>
  );
}

/**
 * The verified policy as labelled facts for the Booking Details card and the confirmation dialog:
 * refundability, the free-cancellation deadline in the policy's own timezone, the backend's Estimated
 * Refund (cents and currency as returned) and the backend's explanation. Nothing is computed here.
 */
export function CancellationTerms({ policy, highlightRefund = false }: { policy: CancellationPolicy; highlightRefund?: boolean }) {
  const { t, locale } = useLocale();
  const free = policy.type === "free_cancellation" && policy.is_refundable !== false;
  const refundable = free || (policy.is_refundable === true && policy.type !== "non_refundable");
  const deadline = formatDeadline(policy.free_cancellation_until, policy.timezone, locale);
  // The backend may still permit cancellation after the free deadline: say so, and show only its own refund amount.
  const expired = isFreeDeadlineExpired(policy);
  const refund = policy.estimated_refund_cents !== null && policy.currency ? formatMoney(centsToAmount(policy.estimated_refund_cents)!, policy.currency) : null;
  return (
    <div className={styles.terms} data-cancellation-policy={policy.type} data-refundable={refundable || undefined}>
      <dl className={styles.facts}>
        <div>
          <dt>{t("Policy", "السياسة")}</dt>
          <dd><span className={`${styles.badge}${refundable ? ` ${styles.badgeFree}` : ""}`}>{free && expired ? t("Free period ended", "انتهت فترة الإلغاء المجاني") : free ? t("Free cancellation", "إلغاء مجاني") : refundable ? t("Refundable", "قابل للاسترداد") : t("Non-refundable", "غير قابل للاسترداد")}</span></dd>
        </div>
        {deadline && free && (
          <div>
            <dt>{expired ? t("Free cancellation ended", "انتهى الإلغاء المجاني") : t("Free until", "مجاني حتى")}</dt>
            <dd>{deadline} <bdi dir="ltr" className={styles.zone}>({policy.timezone ?? "UTC"})</bdi></dd>
          </div>
        )}
        {refund && !highlightRefund && (
          <div>
            <dt>{t("Estimated refund", "الاسترداد التقديري")}</dt>
            <dd><bdi dir="ltr">{refund}</bdi></dd>
          </div>
        )}
      </dl>
      {refund && highlightRefund && (
        <p className={styles.refundHighlight} data-estimated-refund>
          <span>{t("Estimated refund", "الاسترداد التقديري")}</span>
          <strong><bdi dir="ltr">{refund}</bdi></strong>
        </p>
      )}
      {policy.message && <p className={styles.explanation}><bdi>{policy.message}</bdi></p>}
    </div>
  );
}
