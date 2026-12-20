import { useSearchParams } from "react-router-dom";
import { BackLink } from "@/components/ui/back-link";
import { SystemState } from "@/components/ui/system-state";
import { Workspace } from "@/features/demo/shared";
import { useLocale } from "@/features/localization/locale-provider";
import { useB2BResource } from "@/lib/api/use-b2b-resource";
import { failureText } from "../amendment-labels";
import { classifyAmendmentError, listAmendments } from "../api/b2b-amendments";
import { AmendmentRow, Pager } from "./amendment-ui";
import styles from "./amendments.module.css";

/** The company's booking modification requests, newest first, 20 a page. */
export function AmendmentsListPage() {
  const { t, locale } = useLocale();
  const lang = locale === "ar" ? "ar" : "en";
  const [params, setParams] = useSearchParams();
  const page = Math.max(1, Number.parseInt(params.get("page") ?? "1", 10) || 1);
  const { state, retry } = useB2BResource(`amendments:${page}`, (token, signal) => listAmendments(page, { token, signal, locale: lang }), classifyAmendmentError);
  const title = t("Modification requests", "طلبات التعديل");

  return (
    <Workspace title={title} trail={[{ to: "/bookings", label: t("My Bookings", "حجوزاتي") }]}>
      <div className={styles.page} data-amendments-page>
        <BackLink to="/bookings" className="workspace-page-back">{t("Back to my bookings", "العودة إلى حجوزاتي")}</BackLink>
        {state.status === "loading" && <p className={styles.loading} role="status">{t("Loading requests…", "جارٍ تحميل الطلبات…")}</p>}
        {state.status === "error" && (
          <div role="alert" data-amendments-state={state.failure}>
            <SystemState title={t("Requests couldn't be shown", "تعذر عرض الطلبات")} description={t(...failureText[state.failure])} onRetry={["signed_out", "forbidden", "not_found"].includes(state.failure) ? undefined : retry} />
          </div>
        )}
        {state.status === "done" && (
          <>
            {state.data.items.length === 0
              ? <p className={styles.note} data-amendments-state="empty">{t("No modification requests yet. Request one from a confirmed booking's details.", "لا توجد طلبات تعديل بعد. اطلب تعديلًا من تفاصيل حجز مؤكد.")}</p>
              : <ul className={styles.list}>{state.data.items.map((item) => <AmendmentRow key={item.id} amendment={item} />)}</ul>}
            <Pager page={state.data.page} lastPage={state.data.lastPage} onPage={(next) => setParams(next > 1 ? { page: String(next) } : {})} label={t("Modification request pages", "صفحات طلبات التعديل")} />
          </>
        )}
      </div>
    </Workspace>
  );
}
