import { Link, useSearchParams } from "react-router-dom";
import { SystemState } from "@/components/ui/system-state";
import { Workspace } from "@/features/demo/shared";
import { useLocale } from "@/features/localization/locale-provider";
import { useB2BResource } from "@/lib/api/use-b2b-resource";
import { bookingStatusLabel, classifyBookingError, listBookings, statusesFor, type BookingFailure, type BookingScope, type BookingStatus, type LiveBooking } from "./b2b-bookings";
import { confirmationView, type ConfirmationView } from "./b2b-booking-confirm";
import { offlineHeadline } from "@/features/offline/offline-labels";
import styles from "@/features/customers/customers.module.css";
import live from "./live-bookings.module.css";
import { LiveBookingCard } from "./live-booking-ui";
import { Icon } from "@/components/ui/icon";
import { bookingAmendmentsEnabled } from "@/features/amendments/amendments-config";

export const failureText: Record<BookingFailure | "signed_out", [string, string]> = {
  signed_out: ["Your session has ended. Sign in again.", "انتهت جلستك. سجّل الدخول مرة أخرى."],
  forbidden: ["Your account can't view bookings.", "لا يمكن لحسابك عرض الحجوزات."],
  not_found: ["This booking wasn't found in your company.", "لم يُعثر على هذا الحجز في شركتك."],
  rate_limited: ["Too many requests. Please wait a moment and try again.", "طلبات كثيرة. يرجى الانتظار قليلًا ثم المحاولة مرة أخرى."],
  network: ["We couldn't reach the server. Check your connection and try again.", "تعذر الوصول إلى الخادم. تحقق من اتصالك وحاول مرة أخرى."],
  unavailable: ["Bookings can't be loaded right now. Please try again later.", "تعذر تحميل الحجوزات حاليًا. يرجى المحاولة لاحقًا."],
};

const confirmationLabel: Partial<Record<ConfirmationView, [string, string]>> = {
  wallet_held: ["Wallet held", "المبلغ محجوز"], preparing: ["Preparing confirmation", "جارٍ تجهيز التأكيد"],
  manual_review: ["Manual review", "مراجعة يدوية"], finalizing: ["Finalizing outcome", "جارٍ إنهاء النتيجة"],
  processing: ["Supplier processing", "المورد يعالج الحجز"], failed: ["Expired before confirmation", "انتهت قبل التأكيد"],
};
/** The booking's status, with the confirmation progress when there is one. */
export function bookingStateText(booking: Pick<LiveBooking, "status" | "confirmation_state" | "confirmed_at"> & Partial<Pick<LiveBooking, "source" | "fulfillment_status" | "cancellation_status" | "payment_status">>, t: (en: string, ar: string) => string) {
  if (booking.source === "offline") return offlineHeadline({ status: booking.status, fulfillment_status: booking.fulfillment_status ?? null, cancellation_status: booking.cancellation_status, payment_status: booking.payment_status }, t);
  const view = confirmationView(booking.status, booking.confirmation_state);
  const extra = confirmationLabel[view];
  return extra && booking.confirmation_state ? `${bookingStatusLabel(booking.status, t)} · ${t(...extra)}` : bookingStatusLabel(booking.status, t);
}

const scopes: { scope: BookingScope; label: [string, string]; empty: [string, string] }[] = [
  { scope: "mine", label: ["My Bookings", "حجوزاتي"], empty: ["Bookings you create appear here.", "تظهر هنا الحجوزات التي تنشئها."] },
  { scope: "incomplete", label: ["Incomplete", "غير المكتملة"], empty: ["You have no drafts or bookings waiting to be completed.", "لا توجد لديك مسودات أو حجوزات بانتظار الإكمال."] },
  { scope: "company", label: ["Company Bookings", "حجوزات الشركة"], empty: ["Your company's bookings appear here.", "تظهر هنا حجوزات شركتك."] },
];
const isScope = (value: string | null): value is BookingScope => value === "mine" || value === "incomplete" || value === "company";

/** Real bookings (API builds): the employee's own, their incomplete ones, and the company's. */
export function LiveBookingsPage() {
  const { t } = useLocale();
  const [params, setParams] = useSearchParams();
  const scope: BookingScope = isScope(params.get("view")) ? (params.get("view") as BookingScope) : "mine";
  const rawStatus = params.get("status") ?? "";
  const status = (statusesFor(scope) as readonly string[]).includes(rawStatus) ? (rawStatus as BookingStatus) : "";
  const page = Math.max(1, Math.min(1000, Number.parseInt(params.get("page") ?? "1", 10) || 1));
  const update = (next: { view?: BookingScope; status?: string; page?: number }) => {
    const query = new URLSearchParams();
    const view = next.view ?? scope;
    if (view !== "mine") query.set("view", view);
    const nextStatus = next.view && next.view !== scope ? "" : next.status ?? status;
    if (nextStatus) query.set("status", nextStatus);
    const nextPage = next.page ?? 1;
    if (nextPage > 1) query.set("page", String(nextPage));
    setParams(query);
  };
  const { state, retry } = useB2BResource(`${scope}:${status}:${page}`, (token, signal) => listBookings(scope, status, page, { token, signal }), classifyBookingError);
  const current = scopes.find((item) => item.scope === scope)!;

  return (
    <Workspace title={t(...current.label)}>
      <div className={styles.page} data-live-bookings data-scope={scope}>
        <nav className={`${styles.tabs} ${live.tabs}`} aria-label={t("Booking lists", "قوائم الحجوزات")}>
          {scopes.map((item) => (
            <Link key={item.scope} to={item.scope === "mine" ? "/bookings" : `/bookings?view=${item.scope}`} aria-current={item.scope === scope ? "page" : undefined} onClick={(event) => { event.preventDefault(); update({ view: item.scope }); }}>
              {t(...item.label)}
            </Link>
          ))}
        </nav>
        <div className={`${styles.toolbar} ${live.toolbar}`}>
          <label className={styles.field}>
            <span>{t("Status", "الحالة")}</span>
            <select className="input" value={status} onChange={(event) => update({ status: event.target.value })}>
              <option value="">{t("All statuses", "كل الحالات")}</option>
              {statusesFor(scope).map((value) => <option key={value} value={value}>{bookingStatusLabel(value, t)}</option>)}
            </select>
          </label>
          {bookingAmendmentsEnabled && <Link className="button button--outline" to="/amendments" data-amendments-link>{t("Modification requests", "طلبات التعديل")}</Link>}
          <Link className={`button button--primary ${live.searchHotels}`} to="/search"><Icon name="search" aria-hidden="true" />{t("Search hotels", "ابحث عن فنادق")}</Link>
        </div>
        {state.status === "loading" && <p className={styles.muted} role="status" data-bookings-state="loading">{t("Loading bookings…", "جارٍ تحميل الحجوزات…")}</p>}
        {state.status === "error" && (
          <div role="alert" data-bookings-state={state.failure}>
            <SystemState title={t("Bookings couldn't be loaded", "تعذر تحميل الحجوزات")} description={t(...failureText[state.failure])} onRetry={state.failure === "signed_out" || state.failure === "forbidden" ? undefined : retry} />
          </div>
        )}
        {state.status === "done" && state.data.items.length === 0 && (
          <div data-bookings-state="empty">
            <SystemState title={t("No bookings yet", "لا توجد حجوزات بعد")} description={status ? t("No bookings have this status.", "لا توجد حجوزات بهذه الحالة.") : t(...current.empty)} />
          </div>
        )}
        {state.status === "done" && state.data.items.length > 0 && (
          <>
            <p className={styles.muted}>{t(`${state.data.total} ${state.data.total === 1 ? "booking" : "bookings"}`, `${state.data.total} حجز`)}</p>
            <ul className={live.list} aria-label={t("Bookings", "الحجوزات")} data-bookings-state="list">
              {state.data.items.map((booking) => (
                <li key={booking.booking_id}>
                  <LiveBookingCard booking={booking} state={bookingStateText(booking, t)}>
                    {/* Says only what the backend reports: a draft isn't confirmed; confirming needs the draft's price check (see details). */}
                    {booking.status === "draft" && booking.can_resume_draft === true && !booking.confirmation_state && <p className={live.cardNote} data-resumable><Icon name="hourglass" aria-hidden="true" />{t("Not confirmed yet", "لم يُؤكد بعد")}</p>}
                    {booking.status === "draft" && booking.can_resume_draft === false && !booking.confirmation_state && <p className={live.cardNote} data-resumable="false">{t("This draft can't be continued. Search again to book.", "لا يمكن متابعة هذه المسودة. ابحث مرة أخرى للحجز.")}</p>}
                  </LiveBookingCard>
                </li>
              ))}
            </ul>
            {state.data.lastPage > 1 && (
              <nav className={styles.pager} aria-label={t("Booking pages", "صفحات الحجوزات")}>
                <button type="button" className="button button--outline" disabled={page <= 1} onClick={() => update({ page: page - 1 })}>{t("Previous", "السابق")}</button>
                <span>{t(`Page ${state.data.page} of ${state.data.lastPage}`, `الصفحة ${state.data.page} من ${state.data.lastPage}`)}</span>
                <button type="button" className="button button--outline" disabled={page >= state.data.lastPage} onClick={() => update({ page: page + 1 })}>{t("Next", "التالي")}</button>
              </nav>
            )}
          </>
        )}
      </div>
    </Workspace>
  );
}
