import { Link, useParams } from "react-router-dom";
import { useLocale } from "@/features/localization/locale-provider";
import styles from "./partner.module.css";
import { usePartner } from "./store";
import { ApplicationTimeline } from "./timeline";
import type { Application } from "./types";
import { PartnerShell } from "./wizard";

function useLabels() {
  const { t, locale } = useLocale();
  return {
    t,
    partnerName: (application: Application) => (application.partner === "agency" ? t("Travel Agency", "وكالة سفر") : t("Car Owner", "مالك سيارة")),
    date: (value: string) => new Intl.DateTimeFormat(locale === "ar" ? "ar-EG" : "en-GB", { dateStyle: "medium", timeStyle: "short" }).format(new Date(value)),
  };
}
const LocalNote = () => {
  const { t } = useLocale();
  return <p className={styles.note} role="note" data-simulated><span>{t("These are simulated records kept in this browser tab. They have not been sent to Royal Vacation, so their status doesn't change.", "هذه سجلات تجريبية محفوظة في تبويب المتصفح فقط. لم تُرسل إلى رويال فاكيشن، لذلك لا تتغير حالتها.")}</span></p>;
};

export function Applications() {
  const { t, partnerName, date } = useLabels();
  const { applications } = usePartner();
  const title = t("My Applications", "طلباتي");
  return (
    <PartnerShell title={title} heroTitle={title} heroText={t("Track your partner registrations and vehicles.", "تابع تسجيلاتك كشريك وسياراتك.")}>
      <div className={styles.form}>
        <LocalNote />
        {applications.length === 0 ? (
          <div className={styles.done} data-state="empty"><h2>{t("No applications yet", "لا توجد طلبات بعد")}</h2><Link className="button button--primary" to="/transportation/add-your-car">{t("Add Your Car", "أضف سيارتك")}</Link></div>
        ) : (
          <ul className={styles.list} style={{ margin: 0, padding: 0, listStyle: "none" }}>
            {applications.map((application) => (
              <li key={application.id} className={styles.item} data-application-row>
                <div className={styles.itemHead}><strong><bdi>{application.title}</bdi></strong><span className={styles.hint}>{t("Submitted", "تم الإرسال")}</span></div>
                <p className={styles.hint}>{partnerName(application)} · <bdi dir="ltr">{application.id}</bdi> · {date(application.submittedAt)}</p>
                <div><Link className="button button--outline" to={`/transportation/applications/${application.id}`}>{t("View status", "عرض الحالة")}</Link></div>
              </li>
            ))}
          </ul>
        )}
      </div>
    </PartnerShell>
  );
}

export function ApplicationDetails() {
  const { t, partnerName, date } = useLabels();
  const { id = "" } = useParams();
  const application = usePartner().applications.find((item) => item.id === id);
  const title = t("Application Status", "حالة الطلب");
  return (
    <PartnerShell title={title} heroTitle={title} heroText={application?.title ?? ""}>
      <div className={styles.form}>
        {!application ? (
          <div className={styles.done} role="alert" data-state="error"><h2>{t("Application not found", "لم يتم العثور على الطلب")}</h2><p className={styles.hint}>{t("It may belong to another browser tab.", "قد يكون محفوظًا في تبويب آخر.")}</p></div>
        ) : (
          <>
            <LocalNote />
            <dl className={styles.dl}>
              <div><dt>{t("Registration ID", "رقم التسجيل")}</dt><dd><bdi dir="ltr">{application.id}</bdi></dd></div>
              <div><dt>{t("Partner type", "نوع الشريك")}</dt><dd>{partnerName(application)}</dd></div>
              <div><dt>{application.partner === "owner" ? t("Vehicle", "السيارة") : t("Company", "الشركة")}</dt><dd><bdi>{application.title}</bdi></dd></div>
              <div><dt>{t("Submission date", "تاريخ الإرسال")}</dt><dd>{date(application.submittedAt)}</dd></div>
              {application.facts.map((fact) => <div key={fact.label.en}><dt>{t(fact.label.en, fact.label.ar)}</dt><dd><bdi>{fact.value}</bdi></dd></div>)}
            </dl>
            <ApplicationTimeline />
          </>
        )}
        <div className={styles.actions}><Link className="button button--outline" to="/transportation/applications">{t("All applications", "كل الطلبات")}</Link></div>
      </div>
    </PartnerShell>
  );
}
