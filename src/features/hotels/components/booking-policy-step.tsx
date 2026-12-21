import { Icon, type IconName } from "@/components/ui/icon";
import { useLocale } from "@/features/localization/locale-provider";
import type { CancellationPolicy } from "@/features/bookings/live/b2b-cancellation";
import { policyAcknowledgement, policyDeadlineParts, policyTitle, type PolicyKind } from "@/features/bookings/live/cancellation-policy-model";
import styles from "./booking-policy-step.module.css";

/*
 * Booking step 3. The terms come with the price check (or, when it doesn't repeat them, with the
 * selected rate); no booking exists yet, so no booking endpoint is called. Hotel norms and rate terms
 * aren't part of either reply and are not shown. No refund amount is shown
 * before confirmation (Estimated Refund belongs to Booking Details and the cancellation dialog).
 *
 * Everything on the card is the backend's own policy: the deadline is its instant in its timezone, and
 * the timeline appears only when there is such a deadline. The contract carries no charge schedule, so no
 * fee, percentage or "partial" amount is ever drawn or implied; missing terms read as "not supplied",
 * never as non-refundable.
 */
export interface SelectedPolicy {
  policy: CancellationPolicy | null;
  kind: PolicyKind;
  /** Which reply carried the terms. */
  source: "prebook" | "rate";
}

const kindIcon: Record<PolicyKind, IconName> = { free: "check", free_expired: "clock", non_refundable: "close", partial_refund: "info", conditional: "info", unavailable: "shield" };
const DAY = 86_400_000;

type T = (en: string, ar: string) => string;

/** One plain sentence on what the kind means for the customer, with no amounts. */
function explain(kind: PolicyKind, t: T): string | null {
  switch (kind) {
    case "free": return t("Charges that apply after this deadline weren't supplied.", "لم تُقدَّم الرسوم المطبقة بعد هذا الموعد.");
    case "free_expired": return t("Cancelling now may incur charges; the amount wasn't supplied.", "قد يترتب على الإلغاء الآن رسوم، ولم يُقدَّم مبلغها.");
    case "non_refundable": return t("This rate is non-refundable.", "هذا السعر غير قابل للاسترداد.");
    case "partial_refund": return t("Only part of the payment may be refunded, subject to Royal's review. The amount wasn't supplied.", "قد يُسترد جزء فقط من المبلغ، وفق مراجعة رويال. ولم يُقدَّم المبلغ.");
    case "conditional": return t("A charge schedule wasn't supplied. Check the conditions with Royal Vacation.", "لم يُقدَّم جدول الرسوم. تحقق من الشروط مع رويال فاكيشن.");
    default: return t("This doesn't mean the rate is non-refundable. Ask Royal Vacation for the terms before you confirm.", "هذا لا يعني أن السعر غير قابل للاسترداد. اطلب الشروط من رويال فاكيشن قبل التأكيد.");
  }
}

/** Time left until the deadline, in whole days (or hours inside the last day). Null once it has passed. */
function timeLeft(deadlineIso: string | null, now: number, t: T): string | null {
  const at = deadlineIso ? Date.parse(deadlineIso) : NaN;
  if (Number.isNaN(at) || at <= now) return null;
  const days = Math.floor((at - now) / DAY);
  if (days >= 1) return days === 1 ? t("1 day left", "باقٍ يوم واحد") : t(`${days} days left`, `باقٍ ${days} أيام`);
  const hours = Math.max(1, Math.floor((at - now) / 3_600_000));
  return hours === 1 ? t("1 hour left", "باقٍ ساعة واحدة") : t(`${hours} hours left`, `باقٍ ${hours} ساعات`);
}

/**
 * Today, the free-cancellation deadline and check-in as one bar. Drawn only for a free policy that has a
 * deadline; the widths follow the real dates (never less than a quarter each). After the deadline it says
 * what is known (charges may apply, none supplied), not an amount.
 */
function PolicyTimeline({ kind, deadlineIso, checkin, now, parts }: { kind: PolicyKind; deadlineIso: string; checkin: string | null; now: number; parts: { date: string; time: string; zone: string } }) {
  const { t, locale } = useLocale();
  const deadline = Date.parse(deadlineIso);
  const start = Date.parse(checkin ? `${checkin}T00:00:00Z` : "");
  const expired = kind === "free_expired";
  const span = !Number.isNaN(start) && start > deadline ? start - deadline : null;
  const before = Math.max(0, deadline - now);
  const share = span ? Math.min(75, Math.max(25, (before / (before + span)) * 100)) : 60;
  const checkinText = !Number.isNaN(start) ? new Date(start).toLocaleDateString(locale, { dateStyle: "medium", timeZone: "UTC" }) : null;
  return (
    <div className={styles.timelineWrap} data-policy-timeline data-expired={expired || undefined}>
    <ol className={styles.timeline} aria-label={t("Cancellation timeline", "الجدول الزمني للإلغاء")}>
      <li data-node="free" style={{ flexBasis: `${expired ? 25 : share}%` }}>
        <span className={styles.bar} aria-hidden="true" />
        <strong>{expired ? t("Free period ended", "انتهت الفترة المجانية") : t("Free cancellation", "إلغاء مجاني")}</strong>
        <small>{expired ? <bdi>{parts.date}</bdi> : t("From now", "من الآن")}</small>
      </li>
      <li data-node="after" style={{ flexBasis: `${expired ? 75 : 100 - share}%` }}>
        <span className={styles.bar} aria-hidden="true" />
        <strong>{expired ? t("Now", "الآن") : t("After the deadline", "بعد الموعد")}</strong>
        <small>{t("Charges may apply. None supplied.", "قد تُطبَّق رسوم. لم تُقدَّم.")}</small>
      </li>
      {!expired && <li className={styles.marker} data-node="deadline" style={{ insetInlineStart: `${share}%` }} aria-hidden="true"><i /></li>}
    </ol>
    {checkinText && <p className={styles.checkin}><Icon name="calendar" aria-hidden="true" />{t("Check-in", "الوصول")} <bdi>{checkinText}</bdi></p>}
    </div>
  );
}

export function BookingPolicyCard({ selected, roomName, mealName, checkin = null, now }: { selected: SelectedPolicy; roomName: string; mealName: string | null; checkin?: string | null; now: number }) {
  const { t, locale } = useLocale();
  const { policy, kind, source } = selected;
  const supplied = !!policy && kind !== "unavailable";
  const parts = supplied && (kind === "free" || kind === "free_expired") ? policyDeadlineParts(policy, locale) : null;
  const left = kind === "free" && policy ? timeLeft(policy.free_cancellation_until, now, t) : null;
  const sentence = explain(kind, t);
  return (
    <section className={styles.card} data-policy={supplied ? "api" : "not-provided"} data-policy-kind={kind} aria-labelledby="step-policy-status">
      <header className={styles.head}>
        <span className={styles.icon} aria-hidden="true"><Icon name={kindIcon[kind]} /></span>
        <div>
          <h4 id="step-policy-status">{supplied ? policyTitle(policy, kind, t) : t("Cancellation terms not supplied", "لم تُقدَّم شروط الإلغاء")}</h4>
          <p><bdi>{roomName}</bdi>{mealName && <> · <bdi>{mealName}</bdi></>}</p>
        </div>
        {left && <span className={styles.left} data-policy-left>{left}</span>}
      </header>
      {parts && (
        <div className={styles.deadline} data-policy-deadline>
          <span className={styles.deadlineLabel}>{kind === "free" ? t("Free cancellation until", "الإلغاء مجاني حتى") : t("Free cancellation ended on", "انتهى الإلغاء المجاني في")}</span>
          <strong className={styles.deadlineDate}><bdi>{parts.date}</bdi></strong>
          <span className={styles.deadlineMeta}>
            <span><Icon name="clock" aria-hidden="true" /><bdi dir="ltr">{parts.time}</bdi></span>
            <span><Icon name="globe" aria-hidden="true" /><bdi dir="ltr">{parts.zone}</bdi></span>
          </span>
        </div>
      )}
      {parts && policy?.free_cancellation_until && <PolicyTimeline kind={kind} deadlineIso={policy.free_cancellation_until} checkin={checkin} now={now} parts={parts} />}
      {sentence && <p className={styles.text} data-policy-explain>{sentence}</p>}
      {supplied && policy.message && <p className={styles.message}><bdi>{policy.message}</bdi></p>}
      {supplied && source === "rate" && <p className={styles.source}>{t("Supplied with the selected room rate.", "مقدَّمة مع سعر الغرفة المحدد.")}</p>}
    </section>
  );
}

export function PolicyAcknowledgement({ selected, checked, onChange, children }: { selected: SelectedPolicy; checked: boolean; onChange: (checked: boolean) => void; children: React.ReactNode }) {
  const { t, locale } = useLocale();
  const supplied = selected.kind !== "unavailable";
  return (
    <section className={styles.ack} data-policy-acknowledgement data-checked={checked || undefined}>
      <label>
        <input type="checkbox" checked={checked} onChange={(event) => onChange(event.target.checked)} aria-describedby="step-policy-ack-hint" />
        <span>{policyAcknowledgement(selected.policy, selected.kind, locale, t)}</span>
      </label>
      {!supplied && <p className={styles.ackNote}>{t("This isn't an acceptance of cancellation terms: none were supplied.", "هذا ليس قبولًا لشروط إلغاء، فلم تُقدَّم أي شروط.")}</p>}
      <p id="step-policy-ack-hint" className={styles.hint} data-ack-hint={checked ? "ready" : "required"}>
        <Icon name={checked ? "check" : "info"} aria-hidden="true" />
        {checked ? t("Thanks. You can continue to payment details.", "شكرًا. يمكنك المتابعة إلى بيانات الدفع.") : t("Tick the box to continue to payment details.", "ضع علامة في المربع للمتابعة إلى بيانات الدفع.")}
      </p>
      {children}
    </section>
  );
}
