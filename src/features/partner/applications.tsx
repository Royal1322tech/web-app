import { useEffect } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { Icon, type IconName } from "@/components/ui/icon";
import { useLocale } from "@/features/localization/locale-provider";
import { Hero, Shell } from "./onboarding/layout";
import { CopyReference, useStages } from "./onboarding/result";
import { StopNotice } from "./onboarding/notices";
import styles from "./onboarding/tracking.module.css";
import { hasSession, refresh, useServer } from "./server/flow";
import { isTerminal, stageStates, statusInfo } from "./server/status";
import { partner, usePartner } from "./store";
import type { Application } from "./types";
import { useState } from "react";
import type { Issue } from "@/features/transportation-api/issues";

const POLL_MS = 45000;
const REVIEW_STEPS = { owner: 5, agency: 6 } as const;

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
                <span>{partnerName(application)} · <bdi dir="ltr">{application.number}</bdi>{application.submittedAt ? ` · ${date(application.submittedAt)}` : ""}</span>
              </div>
              <span className={styles.pill} data-status={application.status}>{t(statusInfo(application.status).label.en, statusInfo(application.status).label.ar)}</span>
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
  const navigate = useNavigate();
  const record = usePartner().applications.find((item) => item.id === id);
  const flow = record?.partner ?? "owner";
  const server = useServer(flow);
  const live = Boolean(record) && hasSession(flow) && server.applicationId === id;
  const snapshot = live ? server.snapshot : undefined;
  const status = snapshot?.status ?? record?.status ?? "pending";
  const [issue, setIssue] = useState<Issue | null>(null);
  const [loading, setLoading] = useState(false);
  const owner = record?.partner !== "agency";
  const stages = useStages(owner);
  const info = statusInfo(status);
  const none = "—";
  // Read the live status on entry and, while the application is still being worked on, every 45 seconds.
  useEffect(() => {
    if (!live || !record || status === "draft") return undefined;
    let stopped = false;
    const load = async () => {
      setLoading(true);
      const result = await refresh(flow, t);
      if (!stopped) { setIssue(result.issue); setLoading(false); }
    };
    void load();
    if (isTerminal(status)) return () => { stopped = true; };
    const timer = window.setInterval(() => { if (!document.hidden) void load(); }, POLL_MS);
    return () => { stopped = true; window.clearInterval(timer); };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- re-run only when the application, or whether it is finished, changes
  }, [live, id, isTerminal(status)]);
  // Keep the applicant's own record in step with what the server reports.
  useEffect(() => {
    if (!snapshot || !record) return;
    const next = { ...record, status: snapshot.status, submittedAt: snapshot.submitted_at ?? record.submittedAt, vehicles: snapshot.vehicles.length, drivers: snapshot.drivers.length, documents: snapshot.documents.length };
    if (next.status !== record.status || next.vehicles !== record.vehicles || next.drivers !== record.drivers || next.documents !== record.documents || next.submittedAt !== record.submittedAt) partner.record(next);
  }, [snapshot, record]);
  const states = stageStates(status, owner || status.startsWith("inspection"));
  const stageKeys = (owner || status.startsWith("inspection") ? ["review", "inspection", "approval", "activation"] : ["review", "approval", "activation"]) as ("review" | "inspection" | "approval" | "activation")[];
  const documents = snapshot?.documents ?? [];
  const approvedDocs = documents.filter((item) => item.status === "approved").length;
  const rejectedDocs = documents.filter((item) => item.status === "rejected").length;
  const canEdit = Boolean(snapshot?.editable) && status === "update_required" && Object.keys(partner.get()[flow].values).length > 0;
  const edit = () => { partner.reopen(flow, REVIEW_STEPS[flow]); navigate(`/transportation/add-your-car/${flow === "owner" ? "car-owner" : "travel-agency"}?step=${REVIEW_STEPS[flow]}`); };
  return (
    <Frame title={t("Application Status", "حالة الطلب")} text={record?.title ?? ""}>
      {!record ? (
        <div className={styles.empty} role="alert" data-state="error"><Icon name="info" aria-hidden="true" /><h2>{t("Application not found", "لم يتم العثور على الطلب")}</h2><p>{t("We couldn't find this application. Check the application number or open My Applications.", "لم نعثر على هذا الطلب. تحقق من رقم الطلب أو افتح طلباتي.")}</p></div>
      ) : (
        <>
          <section className={styles.header} aria-labelledby="trk-title">
            <span className={styles.badge}><Icon name={owner ? "car" : "building"} aria-hidden="true" /></span>
            <div className={styles.itemText}><h2 id="trk-title"><bdi>{record.title}</bdi></h2><span>{partnerName(record)}{record.submittedAt ? ` · ${date(record.submittedAt)}` : ""}</span></div>
            <div className={styles.reference}><small>{t("Application Number", "رقم الطلب")}</small><span><bdi dir="ltr" data-application-id>{record.number}</bdi><CopyReference value={record.number} /></span></div>
            <span className={styles.pill} data-status={status} data-current-status={status}>{t(info.label.en, info.label.ar)}</span>
          </section>
          <p className={styles.statusBox} data-tone={info.tone} role="status" data-status-text><Icon name={info.icon} aria-hidden="true" /><span>{t(info.text.en, info.text.ar)}</span></p>
          {!live && <p className={styles.note} role="status" data-session-ended><Icon name="info" aria-hidden="true" /><span>{t("We can't refresh this application's live status in this session. For the latest status, contact support.", "لا يمكننا تحديث الحالة المباشرة لهذا الطلب في هذه الجلسة. للاطلاع على آخر حالة تواصل مع الدعم.")}</span></p>}
          {issue && <StopNotice issue={issue} />}
          {snapshot && snapshot.missing_requirements.length > 0 && snapshot.editable && (
            <div className={styles.statusBox} data-tone="warn" role="status" data-missing-requirements><Icon name="info" aria-hidden="true" /><div><strong>{t("What is still needed", "المطلوب استكماله")}</strong><ul>{snapshot.missing_requirements.map((line) => <li key={line}>{line}</li>)}</ul></div></div>
          )}
          {snapshot?.editable && status === "update_required" && (
            <div className={styles.actions}>{canEdit ? <button type="button" className={styles.primary} onClick={edit} data-edit-application><Icon name="pencil" aria-hidden="true" />{t("Update My Application", "تحديث طلبي")}</button> : <p className={styles.hint} data-edit-unavailable>{t("Your answers are no longer in this browser tab, so the application can't be edited here. Contact support to update it.", "لم تعد إجاباتك في هذه النافذة، لذلك لا يمكن تعديل الطلب هنا. تواصل مع الدعم لتحديثه.")}</p>}</div>
          )}
          <section className={styles.card} aria-labelledby="trk-progress" aria-busy={loading || undefined}>
            <h3 id="trk-progress">{t("Application Progress", "تقدم الطلب")}</h3>
            <ol className={styles.timeline} style={{ "--count": stageKeys.length + 1 } as React.CSSProperties}>
              <li data-state="done"><span className={styles.mark}><Icon name="check" aria-hidden="true" /></span><strong>{t("Submitted", "تم الإرسال")}</strong><small>{record.submittedAt ? date(record.submittedAt) : none}</small></li>
              {stageKeys.map((key, index) => {
                const stage = stages[index];
                const state = states[key];
                const caption = state === "done" ? t("Completed", "مكتمل") : state === "current" ? t("In progress", "قيد التنفيذ") : state === "attention" ? t("Needs attention", "يحتاج إلى متابعة") : key === "activation" ? t("Separate step", "خطوة منفصلة") : t("Pending", "قيد الانتظار");
                return <li key={stage.title} data-state={state} data-stage={key}><span className={styles.mark}><Icon name={state === "done" ? "check" : stage.icon} aria-hidden="true" /></span><strong>{stage.title}</strong><small>{caption}</small></li>;
              })}
            </ol>
          </section>
          <div className={styles.cards}>
            <section className={styles.card}><h3>{owner ? t("Vehicle Summary", "ملخص السيارة") : t("Fleet Summary", "ملخص الأسطول")}</h3>
              <dl className={styles.rows}>
                <div><dt>{owner ? t("Vehicle", "السيارة") : t("Company", "الشركة")}</dt><dd><bdi>{record.title}</bdi></dd></div>
                {record.facts.map((fact) => <div key={fact.label.en}><dt>{t(fact.label.en, fact.label.ar)}</dt><dd><bdi>{fact.value || none}</bdi></dd></div>)}
                <div><dt>{t("Vehicles", "السيارات")}</dt><dd data-count="vehicles">{record.vehicles ?? 0}</dd></div>
                <div><dt>{t("Drivers", "السائقون")}</dt><dd data-count="drivers">{record.drivers ?? 0}</dd></div>
              </dl></section>
            <section className={styles.card}><h3>{t("Documents Status", "حالة المستندات")}</h3>
              <dl className={styles.rows}>
                <div><dt>{t("Uploaded", "تم رفعها")}</dt><dd data-count="documents">{snapshot ? documents.length : record.documents ?? 0}</dd></div>
                <div><dt>{t("Approved", "معتمدة")}</dt><dd>{snapshot ? approvedDocs : none}</dd></div>
                <div><dt>{t("Awaiting review", "بانتظار المراجعة")}</dt><dd>{snapshot ? documents.length - approvedDocs - rejectedDocs : none}</dd></div>
                <div><dt>{t("Rejected", "مرفوضة")}</dt><dd>{snapshot ? rejectedDocs : none}</dd></div>
              </dl></section>
            {owner && <section className={styles.card}><h3>{t("Inspection Details", "تفاصيل الفحص")}</h3><p className={styles.hint}>{status === "inspection_scheduled" ? t("An inspection has been scheduled. The appointment details are not available here yet.", "تم تحديد موعد معاينة. تفاصيل الموعد غير متاحة هنا بعد.") : status === "inspection_failed" ? t("The inspection did not pass review.", "لم تجتز المعاينة المراجعة.") : t("No inspection has been scheduled.", "لم يتم تحديد موعد معاينة.")}</p></section>}
            <section className={styles.card}><h3>{t("Latest Updates", "آخر التحديثات")}</h3>
              <ul className={styles.updates}>
                <li><Icon name={info.icon} aria-hidden="true" /><span><strong>{t(info.label.en, info.label.ar)}</strong><small>{snapshot?.updated_at ? date(snapshot.updated_at) : record.submittedAt ? date(record.submittedAt) : none}</small></span></li>
                {record.submittedAt && <li><Icon name="check" aria-hidden="true" /><span><strong>{t("Application Submitted", "تم إرسال الطلب")}</strong><small>{date(record.submittedAt)}</small></span></li>}
              </ul></section>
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
