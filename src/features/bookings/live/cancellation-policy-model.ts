import type { CancellationPolicy } from "./b2b-cancellation";
import { isFreeDeadlineExpired } from "./cancellation-state";

/*
 * One reading of a backend cancellation policy, used by the room rates, the booking steps, Booking
 * Details and the voucher, so they never contradict each other. Nothing is computed: the deadline is
 * the backend's own instant (no days are subtracted), and a policy type the contract doesn't define is
 * "conditional", never assumed to be free or non-refundable. The contract carries no charge schedule.
 */
export type PolicyKind = "free" | "free_expired" | "non_refundable" | "partial_refund" | "conditional" | "unavailable";
type T = (en: string, ar: string) => string;

export function policyKind(policy: CancellationPolicy | null, now: number = Date.now()): PolicyKind {
  if (!policy || !policy.verified || policy.type === "unavailable") return "unavailable";
  if (policy.type === "non_refundable" || policy.is_refundable === false) return "non_refundable";
  if (policy.type === "partial_refund") return "partial_refund";
  if (policy.type !== "free_cancellation") return "conditional";
  return isFreeDeadlineExpired(policy, now) ? "free_expired" : "free";
}

/** The deadline in the policy's own timezone (never the browser's), with the zone actually used. Bad zones fall back to UTC. */
export function policyDeadline(policy: Pick<CancellationPolicy, "free_cancellation_until" | "timezone">, locale: string): { text: string; zone: string } | null {
  const iso = policy.free_cancellation_until;
  if (!iso || Number.isNaN(Date.parse(iso))) return null;
  const format = (zone: string) => ({ text: new Date(iso).toLocaleString(locale, { dateStyle: "medium", timeStyle: "short", timeZone: zone }), zone });
  try { return format(policy.timezone || "UTC"); } catch { return format("UTC"); }
}

/** The same instant as `policyDeadline`, in the same zone, split for display: the date, the time and the zone. */
export function policyDeadlineParts(policy: Pick<CancellationPolicy, "free_cancellation_until" | "timezone">, locale: string): { date: string; time: string; zone: string } | null {
  const iso = policy.free_cancellation_until;
  if (!iso || Number.isNaN(Date.parse(iso))) return null;
  const format = (zone: string) => ({
    date: new Date(iso).toLocaleDateString(locale, { dateStyle: "medium", timeZone: zone }),
    time: new Date(iso).toLocaleTimeString(locale, { timeStyle: "short", timeZone: zone }),
    zone,
  });
  try { return format(policy.timezone || "UTC"); } catch { return format("UTC"); }
}

/**
 * The Royal cancellation deadline as Booking Details shows it: the backend's instant, written in UTC.
 * A value that doesn't say its own offset is not used, since it would be read in the browser's zone.
 */
export function royalDeadlineText(iso: string | null, locale: string): string | null {
  if (!iso || !/^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:?\d{2})$/.test(iso) || Number.isNaN(Date.parse(iso))) return null;
  return new Date(iso).toLocaleString(locale, { dateStyle: "medium", timeStyle: "short", timeZone: "UTC" });
}

/** The deadline's calendar date only (for example "07 Dec 2026"), in the policy's own timezone; bad zones fall back to UTC. */
export function policyDeadlineDate(policy: Pick<CancellationPolicy, "free_cancellation_until" | "timezone">, locale: string): string | null {
  const iso = policy.free_cancellation_until;
  if (!iso || Number.isNaN(Date.parse(iso))) return null;
  const format = (zone: string) => new Date(iso).toLocaleDateString(locale === "ar" ? "ar" : "en-GB", { day: "2-digit", month: "short", year: "numeric", timeZone: zone });
  try { return format(policy.timezone || "UTC"); } catch { return format("UTC"); }
}

export function policyTitle(policy: CancellationPolicy | null, kind: PolicyKind, t: T): string {
  switch (kind) {
    case "free": return t("Free cancellation", "إلغاء مجاني");
    case "free_expired": return t("Free cancellation ended", "انتهى الإلغاء المجاني");
    case "non_refundable": return t("Non-refundable", "غير قابل للاسترداد");
    case "partial_refund": return t("Partial refund", "استرداد جزئي");
    case "conditional": return policy?.is_refundable ? t("Refundable, conditions apply", "قابل للاسترداد بشروط") : t("Cancellation conditions apply", "تنطبق شروط الإلغاء");
    default: return t("Not supplied", "غير متوفرة");
  }
}

/** One short line for summaries: the title, plus the deadline where there is one. */
export function policyLine(policy: CancellationPolicy | null, kind: PolicyKind, locale: string, t: T): { title: string; detail: string | null } {
  const deadline = policy && (kind === "free" || kind === "free_expired") ? policyDeadline(policy, locale) : null;
  const detail = !deadline ? null : kind === "free" ? t(`Until ${deadline.text} (${deadline.zone})`, `حتى ${deadline.text} (${deadline.zone})`) : `${deadline.text} (${deadline.zone})`;
  return { title: policyTitle(policy, kind, t), detail };
}

/** The step 3 acknowledgement, worded for what was actually shown. */
export function policyAcknowledgement(policy: CancellationPolicy | null, kind: PolicyKind, locale: string, t: T): string {
  const deadline = policy ? policyDeadline(policy, locale) : null;
  const base = t("I have reviewed the cancellation and stay information", "راجعت معلومات الإلغاء والإقامة");
  const rest = {
    free: deadline ? t(`free cancellation until ${deadline.text} (${deadline.zone}).`, `الإلغاء مجاني حتى ${deadline.text} (${deadline.zone}).`) : t("free cancellation, with no deadline supplied.", "إلغاء مجاني، دون موعد نهائي مقدَّم."),
    free_expired: t("the free cancellation period has ended and charges may apply.", "انتهت فترة الإلغاء المجاني وقد تُطبَّق رسوم."),
    non_refundable: t("this rate is non-refundable.", "هذا السعر غير قابل للاسترداد."),
    partial_refund: t("only a partial refund may apply, subject to Royal review.", "قد ينطبق استرداد جزئي فقط، وفق مراجعة رويال."),
    conditional: t("cancellation conditions apply to this rate.", "تنطبق شروط إلغاء على هذا السعر."),
    unavailable: t("no cancellation terms were supplied for this rate.", "لم تُقدَّم شروط إلغاء لهذا السعر."),
  }[kind];
  return `${base}: ${rest}`;
}
