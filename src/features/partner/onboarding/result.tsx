import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { Icon, type IconName } from "@/components/ui/icon";
import { useLocale } from "@/features/localization/locale-provider";
import { statusInfo } from "../server/status";
import { partner } from "../store";
import type { Application, FlowKey } from "../types";
import styles from "./onboarding.module.css";

/** The review stages shown to partners: where the application stands comes from the server status (see `server/status.ts`). */
export function useStages(owner: boolean) {
  const { t } = useLocale();
  const stages: [IconName, string, string, string, string][] = [
    ["clipboard", "Review", "المراجعة", "We will verify your details and documents.", "سنتحقق من بياناتك ومستنداتك."],
    ...(owner ? [["car", "Vehicle Inspection", "فحص السيارة", "Your vehicle may be inspected, where applicable.", "قد يتم فحص سيارتك عند الحاجة."] as [IconName, string, string, string, string]] : []),
    ["shield", "Approval", "الموافقة", "Once approved, your application moves forward.", "بعد الموافقة يتقدم طلبك."],
    ["check", "Activation", "التفعيل", "Activation is a separate step after approval.", "التفعيل خطوة منفصلة بعد الاعتماد."],
  ];
  return stages.map(([icon, en, ar, textEn, textAr]) => ({ icon, title: t(en, ar), text: t(textEn, textAr) }));
}

export function CopyReference({ value }: { value: string }) {
  const { t } = useLocale();
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try { await navigator.clipboard.writeText(value); setCopied(true); window.setTimeout(() => setCopied(false), 2000); } catch { setCopied(false); }
  };
  return (
    <button type="button" className={styles.copyButton} onClick={copy} data-copy-reference aria-label={t("Copy application reference", "نسخ رقم الطلب")}>
      <Icon name="copy" aria-hidden="true" />
      <span role="status">{copied ? t("Copied", "تم النسخ") : t("Copy", "نسخ")}</span>
    </button>
  );
}

export function SubmittedView({ application, flow }: { application: Application | undefined; flow: FlowKey }) {
  const { t, locale } = useLocale();
  const heading = useRef<HTMLHeadingElement>(null);
  const stages = useStages(flow === "owner");
  useEffect(() => { heading.current?.focus(); }, []);
  const agency = flow === "agency";
  const date = application?.submittedAt ? new Intl.DateTimeFormat(locale === "ar" ? "ar-EG" : "en-GB", { dateStyle: "medium", timeStyle: "short" }).format(new Date(application.submittedAt)) : "";
  const status = application ? statusInfo(application.status) : null;
  return (
    <section className={styles.result} data-submitted>
      <span className={styles.successMark}><svg viewBox="0 0 52 52" aria-hidden="true"><circle cx="26" cy="26" r="24" /><path d="M14 27l8 8 16-18" /></svg></span>
      <h2 ref={heading} tabIndex={-1}>{agency ? t("Application Submitted Successfully!", "تم إرسال الطلب بنجاح!") : t("Your Registration Has Been Submitted!", "تم إرسال تسجيلك!")}</h2>
      <p className={styles.resultText}>{agency ? t("Your agency / company application was received and is waiting for review. Keep your application number for reference.", "تم استلام طلب وكالتك / شركتك وهو بانتظار المراجعة. احتفظ برقم الطلب للرجوع إليه.") : t("Your registration was received and is waiting for review. Keep your application number for reference.", "تم استلام تسجيلك وهو بانتظار المراجعة. احتفظ برقم الطلب للرجوع إليه.")}</p>
      {application && (
        <dl className={styles.facts}>
          <div><dt>{agency ? t("Company", "الشركة") : t("Application Type", "نوع الطلب")}</dt><dd><bdi>{agency ? application.title : t("Individual Owner", "مالك فرد")}</bdi></dd></div>
          <div><dt>{t("Partner Type", "نوع الشريك")}</dt><dd>{agency ? t("Agency / Company", "وكالة / شركة") : t("Individual Owner", "مالك فرد")}</dd></div>
          <div><dt>{t("Application Number", "رقم الطلب")}</dt><dd className={styles.reference}><bdi dir="ltr" data-application-id>{application.number}</bdi><CopyReference value={application.number} /></dd></div>
          <div><dt>{t("Current Status", "الحالة الحالية")}</dt><dd>{status && <span className={styles.statusPill} data-status={application.status}>{t(status.label.en, status.label.ar)}</span>}</dd></div>
          {date && <div><dt>{t("Submission date", "تاريخ الإرسال")}</dt><dd>{date}</dd></div>}
          <div><dt>{t("Vehicles", "السيارات")}</dt><dd data-count="vehicles">{application.vehicles ?? 0}</dd></div>
          <div><dt>{t("Drivers", "السائقون")}</dt><dd data-count="drivers">{application.drivers ?? 0}</dd></div>
          <div><dt>{t("Documents", "المستندات")}</dt><dd data-count="documents">{application.documents ?? 0}</dd></div>
        </dl>
      )}
      <h3 className={styles.nextHeading}>{t("What Happens Next?", "ماذا بعد؟")}</h3>
      <ol className={styles.nextSteps}>{stages.map((stage) => <li key={stage.title}><span className={styles.howIcon}><Icon name={stage.icon} aria-hidden="true" /></span><strong>{stage.title}</strong><span>{stage.text}</span></li>)}</ol>
      <div className={styles.resultActions}>
        {application && <Link className={styles.backButton} to={`/transportation/applications/${application.id}`} data-track>{t("Track My Application", "تتبّع طلبي")}</Link>}
        {agency ? <Link className={styles.nextButton} to="/transportation" onClick={() => partner.reset("agency")}>{t("Back to Transportation", "العودة إلى خدمات النقل")}</Link>
          : <button type="button" className={styles.nextButton} onClick={() => partner.reset("owner")} data-add-another><Icon name="car" aria-hidden="true" />{t("Add Another Car", "أضف سيارة أخرى")}</button>}
      </div>
    </section>
  );
}
