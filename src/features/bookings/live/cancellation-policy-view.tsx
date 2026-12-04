import { Icon, type IconName } from "@/components/ui/icon";
import { useLocale } from "@/features/localization/locale-provider";
import { formatMoney } from "@/lib/money";
import { centsToAmount, type CancellationPolicy } from "./b2b-cancellation";
import { policyDeadline, policyDeadlineDate, policyKind, policyTitle, type PolicyKind } from "./cancellation-policy-model";
import styles from "./cancellation-policy-view.module.css";

/** The deadline as text in the policy's own timezone, or null. */
export function formatDeadline(iso: string | null, timezone: string | null, locale: string): string | null {
  return policyDeadline({ free_cancellation_until: iso, timezone }, locale)?.text ?? null;
}

/**
 * The backend's cancellation policy, shown exactly as returned: refundable, non-refundable or
 * unavailable. Nothing here is computed; a missing/unverified policy says so instead of guessing.
 * Used before confirmation, so it never shows a refund amount.
 */
export function CancellationPolicySummary({ policy, compact = false }: { policy: CancellationPolicy | null; compact?: boolean }) {
  const { t, locale } = useLocale();
  const kind = policyKind(policy);
  if (compact) return <RatePolicyLabel policy={policy} kind={kind} />;
  if (!policy || kind === "unavailable") {
    return (
      <p className={styles.line} data-cancellation-policy="unavailable">
        {t("Cancellation policy not available", "سياسة الإلغاء غير متوفرة")}
      </p>
    );
  }
  const refundable = kind === "free";
  const deadline = policyDeadline(policy, locale);
  return (
    <div className={styles.line} data-cancellation-policy={policy.type} data-policy-kind={kind} data-refundable={refundable || undefined}>
      <span className={`${styles.badge}${refundable ? ` ${styles.badgeFree}` : ""}`}>{policyTitle(policy, kind, t)}</span>
      {deadline && refundable && (
        <span className={styles.deadline}>{t(`Free until ${deadline.text}`, `مجاني حتى ${deadline.text}`)} <bdi dir="ltr">({deadline.zone})</bdi></span>
      )}
      {policy.message && <span className={styles.message}><bdi>{policy.message}</bdi></span>}
    </div>
  );
}

const rateTone: Record<PolicyKind, "positive" | "warning" | "negative" | "neutral"> = { free: "positive", free_expired: "warning", conditional: "warning", non_refundable: "negative", unavailable: "neutral" };
const rateIcon: Record<PolicyKind, IconName> = { free: "check", free_expired: "info", conditional: "info", non_refundable: "close", unavailable: "info" };

/**
 * One compact label for a room rate, from that rate's own verified policy: "Free cancellation until
 * 07 Dec 2026" (the backend's deadline as given, in its timezone), or the rate's actual state. A free
 * policy without a deadline says only "Free cancellation"; an expired one never reads as free.
 */
function RatePolicyLabel({ policy, kind }: { policy: CancellationPolicy | null; kind: PolicyKind }) {
  const { t, locale } = useLocale();
  const date = policy && kind === "free" ? policyDeadlineDate(policy, locale) : null;
  const text = kind === "unavailable" ? t("Cancellation policy not available", "سياسة الإلغاء غير متوفرة")
    : date ? t(`Free cancellation until ${date}`, `إلغاء مجاني حتى ${date}`)
    : policyTitle(policy, kind, t);
  return (
    <p className={styles.rateLabel} data-cancellation-policy={policy?.type ?? "unavailable"} data-policy-kind={kind} data-tone={rateTone[kind]} data-refundable={kind === "free" || undefined}>
      <Icon name={rateIcon[kind]} aria-hidden="true" />
      <span>{date ? <>{t("Free cancellation until", "إلغاء مجاني حتى")} <bdi>{date}</bdi></> : text}</span>
    </p>
  );
}

/**
 * The verified policy as labelled facts for the Booking Details card and the confirmation dialog:
 * refundability, the free-cancellation deadline in the policy's own timezone, the backend's Estimated
 * Refund (cents and currency as returned) and the backend's explanation. Nothing is computed here.
 */
export function CancellationTerms({ policy, highlightRefund = false }: { policy: CancellationPolicy; highlightRefund?: boolean }) {
  const { t, locale } = useLocale();
  const kind = policyKind(policy);
  const free = kind === "free" || kind === "free_expired";
  const refundable = free || (policy.is_refundable === true && kind !== "non_refundable");
  const deadline = policyDeadline(policy, locale);
  // The backend may still permit cancellation after the free deadline: say so, and show only its own refund amount.
  const expired = kind === "free_expired";
  const refund = policy.estimated_refund_cents !== null && policy.currency ? formatMoney(centsToAmount(policy.estimated_refund_cents)!, policy.currency) : null;
  return (
    <div className={styles.terms} data-cancellation-policy={policy.type} data-refundable={refundable || undefined}>
      <dl className={styles.facts}>
        <div>
          <dt>{t("Policy", "السياسة")}</dt>
          <dd><span className={`${styles.badge}${refundable ? ` ${styles.badgeFree}` : ""}`}>{expired ? t("Free period ended", "انتهت فترة الإلغاء المجاني") : free ? t("Free cancellation", "إلغاء مجاني") : refundable ? t("Refundable", "قابل للاسترداد") : policyTitle(policy, kind, t)}</span></dd>
        </div>
        {deadline && free && (
          <div>
            <dt>{expired ? t("Free cancellation ended", "انتهى الإلغاء المجاني") : t("Free until", "مجاني حتى")}</dt>
            <dd>{deadline.text} <bdi dir="ltr" className={styles.zone}>({deadline.zone})</bdi></dd>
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
