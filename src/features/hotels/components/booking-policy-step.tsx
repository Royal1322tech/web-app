import { Link } from "react-router-dom";
import { Icon } from "@/components/ui/icon";
import { useLocale } from "@/features/localization/locale-provider";
import type { CancellationPolicy } from "@/features/bookings/live/b2b-cancellation";
import { policyAcknowledgement, policyDeadline, policyTitle, type PolicyKind } from "@/features/bookings/live/cancellation-policy-model";
import styles from "./booking-policy-step.module.css";

/*
 * Booking step 3. The terms come with the price check (or, when it doesn't repeat them, with the
 * selected rate); no booking exists yet, so no booking endpoint is called. Hotel norms and rate terms
 * aren't part of either reply, so they are listed compactly as not supplied. No refund amount is shown
 * before confirmation (Estimated Refund belongs to Booking Details and the cancellation dialog).
 */
export interface SelectedPolicy {
  policy: CancellationPolicy | null;
  kind: PolicyKind;
  /** Which reply carried the terms. */
  source: "prebook" | "rate";
}

export function BookingPolicyCard({ selected, roomName, mealName }: { selected: SelectedPolicy; roomName: string; mealName: string | null }) {
  const { t, locale } = useLocale();
  const { policy, kind, source } = selected;
  const supplied = !!policy && kind !== "unavailable";
  const deadline = supplied && (kind === "free" || kind === "free_expired") ? policyDeadline(policy, locale) : null;
  return (
    <section className={styles.card} data-policy={supplied ? "api" : "not-provided"} data-policy-kind={kind} aria-labelledby="step-policy-status">
      <header className={styles.head}>
        <span className={styles.icon} aria-hidden="true"><Icon name={kind === "free" ? "check" : "shield"} /></span>
        <div>
          <h4 id="step-policy-status">{supplied ? policyTitle(policy, kind, t) : t("Cancellation terms not supplied", "لم تُقدَّم شروط الإلغاء")}</h4>
          <p><bdi>{roomName}</bdi>{mealName && <> · <bdi>{mealName}</bdi></>}</p>
        </div>
      </header>
      {deadline && (
        <div className={styles.deadline} data-policy-deadline>
          <span>{kind === "free" ? t("Free cancellation until", "الإلغاء مجاني حتى") : t("Free cancellation ended on", "انتهى الإلغاء المجاني في")}</span>
          <strong>{deadline.text}</strong>
          <small><bdi dir="ltr">{deadline.zone}</bdi></small>
        </div>
      )}
      <p className={styles.text}>
        {kind === "free" && t("Charges that apply after this deadline weren't supplied.", "لم تُقدَّم الرسوم المطبقة بعد هذا الموعد.")}
        {kind === "free_expired" && t("Cancelling now may incur charges; the amount wasn't supplied.", "قد يترتب على الإلغاء الآن رسوم، ولم يُقدَّم مبلغها.")}
        {kind === "non_refundable" && t("This rate is non-refundable.", "هذا السعر غير قابل للاسترداد.")}
        {kind === "conditional" && t("A charge schedule wasn't supplied. Check the conditions with Royal Vacation.", "لم يُقدَّم جدول الرسوم. تحقق من الشروط مع رويال فاكيشن.")}
        {kind === "unavailable" && t("This doesn't mean the rate is non-refundable. Ask Royal Vacation for the terms before you confirm.", "هذا لا يعني أن السعر غير قابل للاسترداد. اطلب الشروط من رويال فاكيشن قبل التأكيد.")}
      </p>
      {supplied && policy.message && <p className={styles.message}><bdi>{policy.message}</bdi></p>}
      {supplied && source === "rate" && <p className={styles.source}>{t("Supplied with the selected room rate.", "مقدَّمة مع سعر الغرفة المحدد.")}</p>}
    </section>
  );
}

export function UnsuppliedStayTerms() {
  const { t } = useLocale();
  const rows = [
    { icon: "people" as const, title: t("Hotel Norms", "سياسات الفندق"), text: t("Not supplied for this rate.", "لم تُقدَّم لهذا السعر.") },
    { icon: "document" as const, title: t("Terms & Conditions", "الشروط والأحكام"), text: t("No hotel or rate terms were supplied.", "لم تُقدَّم شروط للفندق أو السعر.") },
  ];
  return (
    <ul className={styles.terms} data-stay-terms="not-supplied">
      {rows.map((row) => (
        <li key={row.icon}>
          <span className={styles.icon} aria-hidden="true"><Icon name={row.icon} /></span>
          <div><h4>{row.title}</h4><p>{row.text}</p></div>
        </li>
      ))}
    </ul>
  );
}

export function PolicyAcknowledgement({ selected, checked, onChange, children }: { selected: SelectedPolicy; checked: boolean; onChange: (checked: boolean) => void; children: React.ReactNode }) {
  const { t, locale } = useLocale();
  const supplied = selected.kind !== "unavailable";
  return (
    <section className={styles.ack} data-policy-acknowledgement>
      <label>
        <input type="checkbox" checked={checked} onChange={(event) => onChange(event.target.checked)} />
        <span>{policyAcknowledgement(selected.policy, selected.kind, locale, t)}</span>
      </label>
      <p>
        {supplied
          ? t("Share these terms with your customer before you continue.", "شارك هذه الشروط مع عميلك قبل المتابعة.")
          : t("This isn't an acceptance of cancellation terms: none were supplied.", "هذا ليس قبولًا لشروط إلغاء، فلم تُقدَّم أي شروط.")}{" "}
        <Link to="/contact">{t("Contact Royal Vacation", "تواصل مع رويال فاكيشن")}</Link>
      </p>
      {children}
    </section>
  );
}
