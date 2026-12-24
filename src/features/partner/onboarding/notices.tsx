import { useEffect, useRef, useState } from "react";
import { Icon } from "@/components/ui/icon";
import { useLocale } from "@/features/localization/locale-provider";
import type { Issue } from "@/features/transportation-api/issues";
import type { Availability } from "@/features/transportation-api/options-store";
import { startNewApplication, useServer } from "../server/flow";
import type { FlowKey } from "../types";
import styles from "./onboarding.module.css";

/** Whether registration is open for the chosen country and partner type: only shown when it is not. */
export function AvailabilityNotice({ state, onRetry }: { state: Availability; onRetry: () => void }) {
  const { t } = useLocale();
  if (state === "policy") return <p className={styles.notice} data-tone="warn" role="status" data-availability="policy"><Icon name="info" aria-hidden="true" /><span>{t("Registration is currently unavailable for the selected country and partner type.", "التسجيل غير متاح حاليًا للدولة ونوع الشريك المحددين.")}</span></p>;
  if (state === "unavailable") return <p className={styles.notice} data-tone="warn" role="status" data-availability="unavailable"><Icon name="info" aria-hidden="true" /><span>{t("Registration is currently unavailable. Please try again later.", "التسجيل غير متاح حاليًا. حاول مرة أخرى لاحقًا.")} <button type="button" className={styles.linkButton} onClick={onRetry}>{t("Try again", "حاول مرة أخرى")}</button></span></p>;
  if (state === "error") return <p className={styles.notice} data-tone="warn" role="status" data-availability="error"><Icon name="info" aria-hidden="true" /><span>{t("We couldn't check whether registration is available for this country.", "تعذر التحقق من إتاحة التسجيل لهذه الدولة.")} <button type="button" className={styles.linkButton} onClick={onRetry}>{t("Try again", "حاول مرة أخرى")}</button></span></p>;
  return null;
}

/** Why a step did not continue: a sentence for the applicant, and the missing items the server listed. */
export function StopNotice({ issue, flow }: { issue: Issue; flow?: FlowKey }) {
  const { t } = useLocale();
  const server = useServer(flow ?? "owner");
  const [asking, setAsking] = useState(false);
  const confirm = useRef<HTMLButtonElement>(null);
  useEffect(() => { if (asking) confirm.current?.focus(); }, [asking]);
  // Only a lost session can be replaced, and only by the applicant, after confirming.
  const replaceable = issue.kind === "session" && Boolean(flow);
  const ready = replaceable && !server.ended;
  return (
    <div className={styles.notice} data-tone={ready ? "ok" : "error"} role="alert" data-stop={issue.kind}>
      <Icon name="info" aria-hidden="true" />
      <div>
        <strong>{ready ? t("Ready for a new application. Continue and your answers will be saved as a new application.", "جاهز لطلب جديد. تابع وسيتم حفظ إجاباتك كطلب جديد.") : issue.message}</strong>
        {issue.details.length > 0 && <ul>{issue.details.map((line) => <li key={line}>{line}</li>)}</ul>}
        {replaceable && !ready && !asking && <p className={styles.noticeActions}><button type="button" className={styles.linkButton} data-new-application onClick={() => setAsking(true)}>{t("Start a new application", "بدء طلب جديد")}</button></p>}
        {replaceable && !ready && asking && (
          <div role="group" aria-label={t("Confirm a new application", "تأكيد طلب جديد")} data-confirm-new>
            <p>{t("This creates a separate application with the answers on this page. The earlier application is not changed or removed. Start a new one only if you can't continue the earlier one.", "سيُنشأ طلب منفصل بالإجابات الموجودة في هذه الصفحة. لن يتغير الطلب السابق ولن يُحذف. ابدأ طلبًا جديدًا فقط إذا تعذّرت متابعة الطلب السابق.")}</p>
            <p className={styles.noticeActions}>
              <button type="button" ref={confirm} className={styles.linkButton} data-confirm-new-yes onClick={() => { if (flow) startNewApplication(flow); setAsking(false); }}>{t("Yes, start a new application", "نعم، ابدأ طلبًا جديدًا")}</button>
              <button type="button" className={styles.linkButton} onClick={() => setAsking(false)}>{t("Cancel", "إلغاء")}</button>
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
