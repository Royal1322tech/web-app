import { useLocale } from "@/features/localization/locale-provider";
import { formatMoney } from "@/lib/money";
import { centsToAmount, type CancellationPolicy } from "./b2b-cancellation";
import styles from "./cancellation-policy-view.module.css";

/** The deadline in the policy's own timezone (never the browser's), so the label next to it is true. Bad zones fall back to UTC. */
function formatDeadline(iso: string | null, timezone: string | null, locale: string): string | null {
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
