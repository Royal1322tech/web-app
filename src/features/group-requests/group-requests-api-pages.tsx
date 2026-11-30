import { useState } from "react";
import { Link, useParams } from "react-router-dom";
import { SystemState } from "@/components/ui/system-state";
import { Icon } from "@/components/ui/icon";
import { Workspace } from "@/features/demo/shared";
import { useB2BSession } from "@/features/auth/b2b-session";
import { useLocale } from "@/features/localization/locale-provider";
import { formatCalendarDate } from "@/lib/format-date";
import { useB2BResource, type ResourceState } from "@/lib/api/use-b2b-resource";
import { GroupStatusBadge } from "./group-request-ui";
import { classifyGroupError, getGroupQuotation, listGroupQuotations, groupFailureText, type GroupFailure } from "./group-quotations-api";
import "./group-requests.css";

function useSessionKey() {
  const session = useB2BSession();
  return session.status === "active" ? `${session.identity.company.id}:${session.identity.user.id}` : session.status;
}
function RequestState({ state, retry }: { state: ResourceState<unknown, GroupFailure>; retry: () => void }) {
  const { t } = useLocale();
  if (state.status === "done") return null;
  return <SystemState title={state.status === "loading" ? t("Loading group requests…", "جارٍ تحميل طلبات المجموعات…") : t("Request unavailable", "الطلب غير متاح")}
    description={state.status === "error" ? t(...groupFailureText[state.failure]) : t("Please wait.", "يرجى الانتظار.")}>
    {state.status === "error" && state.failure !== "signed_out" && <button type="button" className="button button--outline" onClick={retry}>{t("Try Again", "إعادة المحاولة")}</button>}
  </SystemState>;
}
export function MyApiGroupRequestsPage() {
  const sessionKey = useSessionKey();
  return <GroupRequestsList key={sessionKey} sessionKey={sessionKey} />;
}
function GroupRequestsList({ sessionKey }: { sessionKey: string }) {
  const { t, locale } = useLocale();
  const [page, setPage] = useState(1);
  const { state, retry } = useB2BResource(`${sessionKey}:group-quotations:${page}`, (token, signal) => listGroupQuotations(page, token, signal), classifyGroupError);
  const result = state.status === "done" ? state.data : undefined;
  const labels = {
    reference: t("Request Reference", "مرجع الطلب"), destination: t("Destination", "الوجهة"), dates: t("Travel Dates", "تواريخ السفر"),
    passengers: t("Guests", "الضيوف"), status: t("Status", "الحالة"), action: t("Action", "الإجراء"),
  };
  return <Workspace title={t("My Group Requests", "طلبات مجموعاتي")}>
    <div className="group-list__intro">
      <p>{t("Track the status of your group requests.", "تابع حالة طلبات مجموعاتك.")}</p>
      <Link className="button button--primary" to="/group-quotation"><Icon name="plus" />{t("New Group Request", "طلب مجموعة جديد")}</Link>
    </div>
    <RequestState state={state} retry={retry} />
    {result && (!result.data.length ? <SystemState title={t("No group requests yet", "لا توجد طلبات مجموعات بعد")} description={t("Submit a group quotation to see it here.", "أرسل طلب عرض سعر لمجموعة ليظهر هنا.")} /> :
      <div className="group-table group-table--api"><table>
        <thead><tr>{Object.values(labels).map(label => <th key={label} scope="col">{label}</th>)}</tr></thead>
        <tbody>{result.data.map(request => <tr key={request.id}>
          <td data-label={labels.reference}><div><strong><bdi>{request.request_no}</bdi></strong><small className="group-list__fact">{t("Submitted", "تاريخ الإرسال")}: <RequestTimestamp value={request.created_at} /></small></div></td>
          <td data-label={labels.destination}><span>{request.destination}<small className="group-list__fact">{t("Requested services", "الخدمات المطلوبة")}: {request.requested_services}</small></span></td>
          <td data-label={labels.dates}><span><time dateTime={request.travel_start_date}>{formatCalendarDate(request.travel_start_date, locale)}</time> – <time dateTime={request.travel_end_date}>{formatCalendarDate(request.travel_end_date, locale)}</time></span></td>
          <td data-label={labels.passengers}><span>{request.passengers}<small className="group-list__fact">{t("Rooms needed", "الغرف المطلوبة")}: {request.rooms_needed}</small></span></td>
          <td data-label={labels.status}><GroupStatusBadge status={request.status} /></td>
          <td data-label={labels.action}><Link className="button button--outline" to={`/group-requests/${encodeURIComponent(request.id)}`} aria-label={t(`View ${request.request_no}`, `عرض ${request.request_no}`)}>{t("View", "عرض")}</Link></td>
        </tr>)}</tbody>
      </table></div>)}
    {result && result.last_page > 1 && <nav className="group-pagination" aria-label={t("Group request pages", "صفحات طلبات المجموعات")}>
      <button type="button" className="button button--outline" disabled={result.current_page <= 1} onClick={() => setPage(result.current_page - 1)}>{t("Previous", "السابق")}</button>
      <span aria-live="polite">{t(`Page ${result.current_page} / ${result.last_page}`, `صفحة ${result.current_page} / ${result.last_page}`)}</span>
      <button type="button" className="button button--outline" disabled={result.current_page >= result.last_page} onClick={() => setPage(result.current_page + 1)}>{t("Next", "التالي")}</button>
    </nav>}
  </Workspace>;
}
function RequestTimestamp({ value }: { value: string }) {
  const { locale } = useLocale();
  const date = new Date(value);
  return <time dateTime={value}>{Number.isFinite(+date) ? new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeStyle: "short" }).format(date) : "—"}</time>;
}
export function ApiGroupRequestDetailPage() {
  // Existing route param name is preserved; its value is now the server UUID.
  const { reference = "" } = useParams();
  const { t, locale } = useLocale();
  const sessionKey = useSessionKey();
  const { state, retry } = useB2BResource(`${sessionKey}:group-quotation:${reference}`, (token, signal) => getGroupQuotation(reference, token, signal), classifyGroupError);
  const request = state.status === "done" ? state.data : undefined;
  const back = <Link className="button button--outline" to="/group-requests"><Icon name="back" />{t("Back to My Group Requests", "العودة إلى طلبات مجموعاتي")}</Link>;
  const rows = request ? [
    [t("Destination", "الوجهة"), request.destination],
    [t("Departure date", "تاريخ المغادرة"), formatCalendarDate(request.travel_start_date, locale)],
    [t("End date", "تاريخ النهاية"), formatCalendarDate(request.travel_end_date, locale)],
    [t("Passengers", "المسافرون"), request.passengers],
    [t("Rooms needed", "الغرف المطلوبة"), request.rooms_needed],
    [t("Requested services", "الخدمات المطلوبة"), request.requested_services],
    [t("Name", "الاسم"), request.name], [t("Email", "البريد الإلكتروني"), request.email],
    [t("Agency / company", "الوكالة / الشركة"), request.agency_company], [t("Subject", "الموضوع"), request.subject],
    [t("Submitted", "تاريخ الإرسال"), <RequestTimestamp key="created" value={request.created_at} />],
    [t("Last updated", "آخر تحديث"), <RequestTimestamp key="updated" value={request.updated_at} />],
  ] as const : [];
  return <Workspace title={t("Group request details", "تفاصيل طلب المجموعة")} trail={[{ to: "/group-requests", label: t("My Group Requests", "طلبات مجموعاتي") }]}>
    <RequestState state={state} retry={retry} />
    {request ? <section className="workspace-card group-detail">
      <div className="group-detail__head"><div><span>{t("Request Reference", "مرجع الطلب")}</span><strong><bdi>{request.request_no}</bdi></strong></div><div className="group-detail__badges"><GroupStatusBadge status={request.status} /></div></div>
      <p className="group-detail__note">{t("This is a quotation request, not a hotel booking.", "هذا طلب عرض سعر وليس حجز فندق.")}</p>
      <dl>{rows.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
      <h2>{t("Message / requirements", "الرسالة / المتطلبات")}</h2><p className="group-detail__message" dir="auto">{request.message}</p>
      <div className="workspace-actions">{back}</div>
    </section> : back}
  </Workspace>;
}
