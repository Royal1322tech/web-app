import { Link, useParams } from "react-router-dom";
import { Icon, type IconName } from "@/components/ui/icon";
import { useLocale } from "@/features/localization/locale-provider";
import { Hero, Shell } from "./onboarding/layout";
import { CopyReference, useStages } from "./onboarding/result";
import styles from "./onboarding/tracking.module.css";
import { usePartner } from "./store";
import type { Application } from "./types";

function useLabels() {
  const { t, locale } = useLocale();
  return {
    t,
    partnerName: (application: Application) => (application.partner === "agency" ? t("Agency / Company", "وكالة / شركة") : t("Individual Owner", "مالك فرد")),
    date: (value: string) => new Intl.DateTimeFormat(locale === "ar" ? "ar-EG" : "en-GB", { dateStyle: "medium", timeStyle: "short" }).format(new Date(value)),
  };
}

/** Only destinations that exist: applications, the transport bookings and the account settings. */
function SideNav({ active }: { active: "applications" }) {
  const { t } = useLocale();
  const items: { key: string; to: string; icon: IconName; label: string }[] = [
    { key: "applications", to: "/transportation/applications", icon: "clipboard", label: t("My Applications", "طلباتي") },
    { key: "bookings", to: "/transportation/with-driver/bookings", icon: "calendar", label: t("My Bookings", "حجوزاتي") },
    { key: "settings", to: "/account/settings", icon: "userOutline", label: t("Account Settings", "إعدادات الحساب") },
  ];
  return (
    <nav className={styles.sideNav} aria-label={t("My account", "حسابي")}>
      <ul>{items.map((item) => <li key={item.key}><Link to={item.to} aria-current={item.key === active ? "page" : undefined}><Icon name={item.icon} aria-hidden="true" />{item.label}</Link></li>)}</ul>
    </nav>
  );
}
const Frame = ({ title, text, children }: { title: string; text: string; children: React.ReactNode }) => (
  <Shell variant="owner" hero={<Hero variant="owner" eyebrow={useLocale().t("Transportation Partner", "شريك النقل")} title={title} text={text} />}>
    <div className={styles.layout}><SideNav active="applications" /><div className={styles.main}>{children}</div></div>
  </Shell>
);

export function Applications() {
  const { t, partnerName, date } = useLabels();
  const { applications } = usePartner();
  return (
    <Frame title={t("My Applications", "طلباتي")} text={t("Track your partner registrations and vehicles.", "تابع تسجيلاتك كشريك وسياراتك.")}>
      {applications.length === 0 ? (
        <div className={styles.empty} data-state="empty"><Icon name="clipboard" aria-hidden="true" /><h2>{t("No applications yet", "لا توجد طلبات بعد")}</h2><p>{t("Register a car or an agency and it will appear here.", "سجّل سيارة أو وكالة وسيظهر طلبك هنا.")}</p><Link className={styles.primary} to="/transportation/add-your-car">{t("Add Your Car", "أضف سيارتك")}</Link></div>
      ) : (
        <ul className={styles.list}>
          {applications.map((application) => (
            <li key={application.id} className={styles.item} data-application-row>
              <span className={styles.badge}><Icon name={application.partner === "agency" ? "building" : "car"} aria-hidden="true" /></span>
              <div className={styles.itemText}>
                <strong><bdi>{application.title}</bdi></strong>
                <span>{partnerName(application)} · <bdi dir="ltr">{application.id}</bdi> · {date(application.submittedAt)}</span>
              </div>
              <span className={styles.pill}>{t("Submitted", "تم الإرسال")}</span>
              <Link className={styles.secondary} to={`/transportation/applications/${application.id}`}>{t("View status", "عرض الحالة")}</Link>
            </li>
          ))}
        </ul>
      )}
    </Frame>
  );
}

export function ApplicationDetails() {
  const { t, partnerName, date } = useLabels();
  const { id = "" } = useParams();
  const application = usePartner().applications.find((item) => item.id === id);
  const owner = application?.partner !== "agency";
  const stages = useStages(owner);
  const title = t("Application Status", "حالة الطلب");
  const none = "—";
  return (
    <Frame title={title} text={application?.title ?? ""}>
      {!application ? (
        <div className={styles.empty} role="alert" data-state="error"><Icon name="info" aria-hidden="true" /><h2>{t("Application not found", "لم يتم العثور على الطلب")}</h2><p>{t("We couldn't find this application. Check the application number or open My Applications.", "لم نعثر على هذا الطلب. تحقق من رقم الطلب أو افتح طلباتي.")}</p></div>
      ) : (
        <>
          <section className={styles.header} aria-labelledby="trk-title">
            <span className={styles.badge}><Icon name={owner ? "car" : "building"} aria-hidden="true" /></span>
            <div className={styles.itemText}><h2 id="trk-title"><bdi>{application.title}</bdi></h2><span>{partnerName(application)} · {date(application.submittedAt)}</span></div>
            <div className={styles.reference}><small>{t("Application Number", "رقم الطلب")}</small><span><bdi dir="ltr" data-application-id>{application.id}</bdi><CopyReference value={application.id} /></span></div>
            <span className={styles.pill} data-status="local">{t("Submitted", "تم الإرسال")}</span>
          </section>
          <section className={styles.card} aria-labelledby="trk-progress">
            <h3 id="trk-progress">{t("Application Progress", "تقدم الطلب")}</h3>
            <ol className={styles.timeline} style={{ "--count": stages.length + 1 } as React.CSSProperties}>
              <li data-state="done"><span className={styles.mark}><Icon name="check" aria-hidden="true" /></span><strong>{t("Submitted", "تم الإرسال")}</strong><small>{date(application.submittedAt)}</small></li>
              {stages.map((stage, index) => <li key={stage.title} data-state={index === 0 ? "next" : "pending"}><span className={styles.mark}><Icon name={stage.icon} aria-hidden="true" /></span><strong>{stage.title}</strong><small>{t("Pending", "قيد الانتظار")}</small></li>)}
            </ol>
          </section>
          <div className={styles.cards}>
            <section className={styles.card}><h3>{owner ? t("Vehicle Summary", "ملخص السيارة") : t("Fleet Summary", "ملخص الأسطول")}</h3>
              <dl className={styles.rows}>
                <div><dt>{owner ? t("Vehicle", "السيارة") : t("Company", "الشركة")}</dt><dd><bdi>{application.title}</bdi></dd></div>
                {application.facts.map((fact) => <div key={fact.label.en}><dt>{t(fact.label.en, fact.label.ar)}</dt><dd><bdi>{fact.value || none}</bdi></dd></div>)}
                <div><dt>{t("Vehicles", "السيارات")}</dt><dd data-count="vehicles">{application.vehicles ?? 0}</dd></div>
                <div><dt>{t("Drivers", "السائقون")}</dt><dd data-count="drivers">{application.drivers ?? 0}</dd></div>
              </dl></section>
            <section className={styles.card}><h3>{t("Documents Status", "حالة المستندات")}</h3>
              <dl className={styles.rows}>
                <div><dt>{t("Uploaded", "تم رفعها")}</dt><dd data-count="documents">{application.documents ?? 0}</dd></div>
                <div><dt>{t("Approved", "معتمدة")}</dt><dd>{none}</dd></div>
                <div><dt>{t("Under Review", "قيد المراجعة")}</dt><dd>{none}</dd></div>
                <div><dt>{t("Rejected", "مرفوضة")}</dt><dd>{none}</dd></div>
              </dl></section>
            {owner && <section className={styles.card}><h3>{t("Inspection Details", "تفاصيل الفحص")}</h3><p className={styles.hint}>{t("Not scheduled.", "لم يتم تحديد موعد.")}</p></section>}
            <section className={styles.card}><h3>{t("Latest Updates", "آخر التحديثات")}</h3>
              <ul className={styles.updates}><li><Icon name="check" aria-hidden="true" /><span><strong>{t("Application Submitted", "تم إرسال الطلب")}</strong><small>{date(application.submittedAt)}</small></span></li></ul></section>
          </div>
        </>
      )}
      <div className={styles.actions}>
        <Link className={styles.secondary} to="/transportation/applications">{t("All applications", "كل الطلبات")}</Link>
        <Link className={styles.secondary} to="/contact"><Icon name="phone" aria-hidden="true" />{t("Contact Support", "تواصل مع الدعم")}</Link>
      </div>
    </Frame>
  );
}
