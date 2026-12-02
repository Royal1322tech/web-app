import { useCallback, useEffect, useId, useRef, useState } from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import { HotelSearchForm } from "@/features/home/components/hotel-search-form";
import type { HotelSearchFormValues } from "@/features/home/schemas/hotel-search.schema";
import { BackLink } from "@/components/ui/back-link";
import { SystemState } from "@/components/ui/system-state";
import { Workspace } from "@/features/demo/shared";
import { useLocale } from "@/features/localization/locale-provider";
import { useB2BResource } from "@/lib/api/use-b2b-resource";
import { b2bSession } from "@/features/auth/b2b-session";
import { bookingStatusLabel, classifyBookingError, getBooking, listBookings, statusesFor, type BookingFailure, type BookingScope, type BookingStatus, type LiveBooking } from "./b2b-bookings";
import { confirmationView, type ConfirmationView } from "./b2b-booking-confirm";
import { BookingConfirmPanel } from "./booking-confirm-panel";
import { BookingTicketsSection } from "@/features/support/live-support-pages";
import styles from "@/features/customers/customers.module.css";
import live from "./live-bookings.module.css";
import { bookingAcceptsTickets } from "@/features/support/b2b-support";
import {
  cancellationIdempotencyKey,
  cancellationStatusLabel,
  classifyCancellationError,
  getCancellationPolicy,
  getCancellationStatus,
  isCancellationTerminalStatus,
  isRefundTerminal,
  isRetryableCancellationFailure,
  previewCancellation,
  submitCancellation,
  type CancellationFailure,
  type CancellationPolicy,
} from "./b2b-cancellation";
import { CancellationPolicySummary } from "./cancellation-policy-view";
import cx from "./cancellation-policy-view.module.css";
import { LiveBookingCard, LiveStatusBadge, NoPhoto, bookingDate, bookingIsConfirmed, bookingNights, bookingTotal } from "./live-booking-ui";

const failureText: Record<BookingFailure | "signed_out", [string, string]> = {
  signed_out: ["Your session has ended. Sign in again.", "انتهت جلستك. سجّل الدخول مرة أخرى."],
  forbidden: ["Your account can't view bookings.", "لا يمكن لحسابك عرض الحجوزات."],
  not_found: ["This booking wasn't found in your company.", "لم يُعثر على هذا الحجز في شركتك."],
  rate_limited: ["Too many requests. Please wait a moment and try again.", "طلبات كثيرة. يرجى الانتظار قليلًا ثم المحاولة مرة أخرى."],
  network: ["We couldn't reach the server. Check your connection and try again.", "تعذر الوصول إلى الخادم. تحقق من اتصالك وحاول مرة أخرى."],
  unavailable: ["Bookings can't be loaded right now. Please try again later.", "تعذر تحميل الحجوزات حاليًا. يرجى المحاولة لاحقًا."],
};

const confirmationLabel: Partial<Record<ConfirmationView, [string, string]>> = {
  wallet_held: ["Wallet held", "المبلغ محجوز"], preparing: ["Preparing confirmation", "جارٍ تجهيز التأكيد"],
  manual_review: ["Manual review", "مراجعة يدوية"], uncertain: ["Outcome uncertain", "النتيجة غير مؤكدة"],
  processing: ["Supplier processing", "المورد يعالج الحجز"], failed: ["Expired before confirmation", "انتهت قبل التأكيد"],
};
/** The booking's status, with the confirmation progress when there is one. */
export function bookingStateText(booking: Pick<LiveBooking, "status" | "confirmation_state" | "confirmed_at">, t: (en: string, ar: string) => string) {
  const view = confirmationView(booking.status, booking.confirmation_state, booking.confirmed_at);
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
        <nav className={styles.tabs} aria-label={t("Booking lists", "قوائم الحجوزات")}>
          {scopes.map((item) => (
            <Link key={item.scope} to={item.scope === "mine" ? "/bookings" : `/bookings?view=${item.scope}`} aria-current={item.scope === scope ? "page" : undefined} onClick={(event) => { event.preventDefault(); update({ view: item.scope }); }}>
              {t(...item.label)}
            </Link>
          ))}
        </nav>
        <div className={styles.toolbar}>
          <label className={styles.field}>
            <span>{t("Status", "الحالة")}</span>
            <select className="input" value={status} onChange={(event) => update({ status: event.target.value })}>
              <option value="">{t("All statuses", "كل الحالات")}</option>
              {statusesFor(scope).map((value) => <option key={value} value={value}>{bookingStatusLabel(value, t)}</option>)}
            </select>
          </label>
          <Link className="button button--primary" to="/search">{t("Search hotels", "ابحث عن فنادق")}</Link>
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
                    {booking.status === "draft" && booking.can_resume_draft === true && !booking.confirmation_state && <p className={live.cardNote} data-resumable>{t("Draft · not confirmed yet", "مسودة · لم تُؤكد بعد")}</p>}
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

const day = (value: string | null) => (value && /^\d{4}-\d{2}-\d{2}/.test(value) ? value.slice(0, 10) : null);

/**
 * The original "Modify your stay" modal (same fields, layout and dialog chrome as the local demo),
 * prepopulated from the real booking record. There is no booking-modification endpoint yet, so Search
 * only validates the fields locally (no request is sent) and the save action stays disabled with a
 * plain explanation; nothing here simulates or reports a successful change.
 */
function ModifyBookingDialog({ booking, dialogRef, triggerRef }: { booking: LiveBooking & { guests: { guest_type: string; nationality_code: string | null; age: number | null; room_index: number | null }[] }; dialogRef: React.RefObject<HTMLDialogElement | null>; triggerRef: React.RefObject<HTMLButtonElement | null> }) {
  const { t } = useLocale();
  const [requests, setRequests] = useState("");
  const checkIn = day(booking.check_in);
  const checkOut = day(booking.check_out);
  const lead = booking.guests.find((guest) => "is_lead" in guest && (guest as { is_lead?: boolean }).is_lead);
  // Real per-room occupancy from the booking's own guests, when the backend supplied room_index; otherwise
  // the form's own default (1 room) applies, rather than guessing a count from rooms_count alone.
  const byRoom = new Map<number, { adults: number; childAges: number[] }>();
  for (const guest of booking.guests) {
    if (guest.room_index === null) continue;
    const room = byRoom.get(guest.room_index) ?? { adults: 0, childAges: [] };
    if (guest.guest_type === "child") room.childAges.push(guest.age ?? 0); else room.adults += 1;
    byRoom.set(guest.room_index, room);
  }
  const rooms = [...byRoom.entries()].sort(([a], [b]) => a - b).map(([, room]) => ({ adults: Math.max(1, room.adults), childAges: room.childAges }));
  const initialValues: Partial<HotelSearchFormValues> = {
    ...(checkIn ? { checkIn } : {}),
    ...(checkOut ? { checkOut } : {}),
    ...(lead?.nationality_code ? { nationality: lead.nationality_code } : {}),
    ...(rooms.length ? { rooms } : {}),
  };
  return (
    <dialog ref={dialogRef} className="workspace-dialog" aria-labelledby="modify-booking-title" onClose={() => triggerRef.current?.focus()}>
      <div className="workspace">
        <h2 id="modify-booking-title">{t("Modify your stay", "تعديل الإقامة")}</h2>
        <HotelSearchForm compact fixedDestination initialValues={initialValues} onSearch={() => {}} />
        <label>
          {t("Special requests", "طلبات خاصة")}
          <textarea maxLength={500} value={requests} onChange={(event) => setRequests(event.target.value)} />
        </label>
        <p className={live.modifyUnavailable} role="note">
          {t("Booking changes can't be submitted online yet. Save is disabled here; contact Royal Vacation to modify this booking.", "لا يمكن إرسال تعديلات الحجز عبر الإنترنت بعد. الحفظ معطّل هنا؛ تواصل مع رويال فاكيشن لتعديل هذا الحجز.")}
          {" "}<Link to="/contact">{t("Contact Royal Vacation", "تواصل مع رويال فاكيشن")}</Link>
        </p>
        <div className="workspace-actions">
          <button type="button" className="button button--outline" onClick={() => dialogRef.current?.close()}>{t("Keep booking", "الاحتفاظ بالحجز")}</button>
          <button type="button" className="button button--primary" disabled title={t("Not available until booking changes are supported.", "غير متاحة حتى تُدعم تعديلات الحجز.")}>{t("Save changes", "حفظ التغييرات")}</button>
        </div>
      </div>
    </dialog>
  );
}

const cancelFailureText: Record<CancellationFailure | "signed_out", [string, string]> = {
  signed_out: ["Your session has ended. Sign in again.", "انتهت جلستك. سجّل الدخول مرة أخرى."],
  forbidden: ["Your account can't cancel this booking.", "لا يمكن لحسابك إلغاء هذا الحجز."],
  not_found: ["This booking wasn't found for your account.", "لم يُعثر على هذا الحجز لحسابك."],
  conflict: ["These cancellation terms changed. Review the new terms and confirm again.", "تغيّرت شروط الإلغاء. راجع الشروط الجديدة وأكّد مرة أخرى."],
  validation: ["Check the cancellation reason and try again.", "تحقق من سبب الإلغاء وحاول مرة أخرى."],
  rate_limited: ["Too many requests. Wait a moment and try again.", "طلبات كثيرة. انتظر قليلًا ثم حاول مرة أخرى."],
  network: ["We couldn't reach the server. Checking the request's status instead of resending it.", "تعذر الوصول إلى الخادم. يتم التحقق من حالة الطلب بدلًا من إعادة إرساله."],
  unavailable: ["Cancellation isn't available right now. Please try again later.", "الإلغاء غير متاح حاليًا. يرجى المحاولة لاحقًا."],
};

const CANCEL_POLL_EVERY_MS = 7000;
const CANCEL_POLL_FOR_MS = 3 * 60 * 1000;

/**
 * Cancel Booking: a fresh preview is fetched every time the dialog opens (and after a 409), so the
 * accepted terms are always the server's latest. Submission is blocked until the preview is verified
 * and permits cancellation, requires an explicit reason and acceptance (plus separate acceptance for a
 * non-refundable booking), and can't be sent twice. A 202 starts bounded status polling; nothing is
 * ever shown as cancelled or refunded unless the backend itself reports it.
 */
function CancelBookingPanel({ booking }: { booking: LiveBooking }) {
  const { t, locale } = useLocale();
  const id = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const lang = locale === "ar" ? "ar" : "en";

  const policy = useB2BResource<CancellationPolicy, CancellationFailure>(`cancel-policy:${booking.booking_id}`, (token, signal) => getCancellationPolicy(booking.booking_id, { token, signal }), classifyCancellationError);
  const status = useB2BResource(`cancel-status:${booking.booking_id}`, (token, signal) => getCancellationStatus(booking.booking_id, { token, signal }), classifyCancellationError);

  const [preview, setPreview] = useState<{ status: "idle" | "loading" | "done" | "error"; data?: CancellationPolicy; failure?: CancellationFailure }>({ status: "idle" });
  const [reason, setReason] = useState("");
  const [acceptTerms, setAcceptTerms] = useState(false);
  const [acceptNonRefundable, setAcceptNonRefundable] = useState(false);
  const [submitError, setSubmitError] = useState<CancellationFailure | null>(null);
  const [busy, setBusy] = useState(false);
  const pending = useRef(false);
  const submitted = useRef<{ payload: string; key: string } | null>(null);

  const loadPreview = useCallback(async () => {
    const token = b2bSession.token();
    if (!token) return;
    setPreview({ status: "loading" });
    try {
      const data = await previewCancellation(booking.booking_id, { token, locale: lang });
      setPreview({ status: "done", data });
    } catch (error) {
      setPreview({ status: "error", failure: classifyCancellationError(error) });
    }
  }, [booking.booking_id, lang]);

  function open() {
    setReason(""); setAcceptTerms(false); setAcceptNonRefundable(false); setSubmitError(null);
    void loadPreview();
    dialog.current?.showModal();
  }

  // Bounded polling while a cancellation or its refund is still in progress.
  const active = status.state.status === "done" && status.state.data && !(isCancellationTerminalStatus(status.state.data.status) && isRefundTerminal(status.state.data.refund_status));
  const pollUntil = useRef<number | null>(null);
  useEffect(() => {
    if (!active) { pollUntil.current = null; return; }
    if (pollUntil.current === null) pollUntil.current = Date.now() + CANCEL_POLL_FOR_MS;
    if (Date.now() >= pollUntil.current) return;
    const timer = setInterval(() => { if (!pending.current) status.retry(); }, CANCEL_POLL_EVERY_MS);
    return () => clearInterval(timer);
  }, [active, status]);

  async function submit() {
    if (pending.current || !preview.data) return;
    const found: string[] = [];
    if (!reason.trim()) found.push("reason");
    if (!acceptTerms) found.push("terms");
    const nonRefundable = preview.data.type === "non_refundable" || preview.data.is_refundable === false;
    if (nonRefundable && !acceptNonRefundable) found.push("non_refundable");
    if (found.length) return;
    const token = b2bSession.token();
    if (!token || !preview.data.preview_token) return;
    const body = { reason: reason.trim(), preview_token: preview.data.preview_token, accept_cancellation_terms: true as const, ...(nonRefundable ? { accept_non_refundable: true as const } : {}) };
    const payload = JSON.stringify(body);
    const key = submitted.current?.payload === payload ? submitted.current.key : cancellationIdempotencyKey();
    submitted.current = { payload, key };
    pending.current = true;
    setBusy(true);
    setSubmitError(null);
    try {
      await submitCancellation(booking.booking_id, body, key, { token, locale: lang });
      dialog.current?.close();
      status.retry();
    } catch (error) {
      const kind = classifyCancellationError(error);
      if (!isRetryableCancellationFailure(kind)) submitted.current = null;
      // A stale preview: the server's terms moved on; fetch the latest and make the user re-accept them.
      if (kind === "conflict") { setAcceptTerms(false); setAcceptNonRefundable(false); void loadPreview(); }
      // An uncertain outcome (network/timeout): check the real status instead of resending blindly.
      if (kind === "network") void status.retry();
      setSubmitError(kind);
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }

  if (status.state.status === "done" && status.state.data) {
    const s = status.state.data;
    return (
      <div className={live.unsupported} data-cancellation-status={s.status}>
        <p><strong>{t("Cancellation", "الإلغاء")}:</strong> {cancellationStatusLabel(s.status, t)}</p>
        <p>{t("Refund", "الاسترداد")}: {cancellationStatusLabel(s.refund_status, t)}</p>
        {!active && <button type="button" className="button button--outline" onClick={() => status.retry()}>{t("Refresh", "تحديث")}</button>}
      </div>
    );
  }

  const nonRefundable = preview.data && (preview.data.type === "non_refundable" || preview.data.is_refundable === false);
  const loaded = policy.state.status === "done" ? policy.state.data : null;
  const eligible = !!loaded && loaded.verified && loaded.can_request_cancellation;
  return (
    <section className={cx.section} data-cancel-section aria-label={t("Cancel booking", "إلغاء الحجز")}>
      <div className={cx.sectionHead}>
        <h3 className={cx.sectionTitle}>{t("Cancellation", "الإلغاء")}</h3>
      </div>
      {policy.state.status === "loading" && <p className={cx.state} role="status" aria-busy="true" data-cancel-state="loading">{t("Checking the cancellation policy…", "جارٍ التحقق من سياسة الإلغاء…")}</p>}
      {policy.state.status === "error" && (
        <>
          <p className={`${cx.state} ${cx.stateError}`} role="alert" data-cancel-state="error">{policy.state.failure === "network" ? t("We couldn't reach the server. Check your connection.", "تعذر الوصول إلى الخادم. تحقق من اتصالك.") : t(...cancelFailureText[policy.state.failure])}</p>
          <div className={cx.sectionActions}><button type="button" className="button button--outline" onClick={() => policy.retry()}>{t("Try again", "حاول مرة أخرى")}</button></div>
        </>
      )}
      {loaded && !eligible && (
        <div data-cancel-state="unavailable">
          <p className={cx.state}>{t("Cancellation isn't available for this booking right now.", "الإلغاء غير متاح لهذا الحجز حاليًا.")}</p>
          {loaded.message && <p className={cx.state}><bdi>{loaded.message}</bdi></p>}
        </div>
      )}
      {loaded && eligible && (
        <div data-cancel-state="eligible">
          {/* Terms, deadline and Estimated Refund come from the backend policy only (never from the customer total). */}
          <CancellationPolicySummary policy={loaded} />
          <div className={cx.sectionActions}>
            {/* Never gated on the displayed status badge: only a verified policy that permits it shows this. */}
            <button ref={trigger} type="button" className="button button--outline" onClick={open}>{t("Cancel booking", "إلغاء الحجز")}</button>
          </div>
        </div>
      )}
      <dialog ref={dialog} className="workspace-dialog" aria-labelledby={`${id}-title`} onClose={() => trigger.current?.focus()}>
        <div className="workspace">
          <h2 id={`${id}-title`}>{t("Cancel this booking?", "إلغاء هذا الحجز؟")}</h2>
          {preview.status === "loading" && <p role="status">{t("Checking the latest cancellation terms…", "جارٍ التحقق من أحدث شروط الإلغاء…")}</p>}
          {preview.status === "error" && <p role="alert">{t(...cancelFailureText[preview.failure!])}</p>}
          {preview.status === "done" && preview.data && (!preview.data.verified || !preview.data.can_request_cancellation) && (
            <p role="alert">{t("This booking can't be cancelled online right now.", "لا يمكن إلغاء هذا الحجز عبر الإنترنت الآن.")}</p>
          )}
          {preview.status === "done" && preview.data?.verified && preview.data.can_request_cancellation && (
            <>
              <CancellationPolicySummary policy={preview.data} />
              <label>
                {t("Reason for cancellation", "سبب الإلغاء")}
                <textarea maxLength={1000} value={reason} disabled={busy} onChange={(event) => setReason(event.target.value)} />
              </label>
              <label className="choice-label">
                <input type="checkbox" checked={acceptTerms} disabled={busy} onChange={(event) => setAcceptTerms(event.target.checked)} />
                {t("I accept these cancellation terms.", "أوافق على شروط الإلغاء هذه.")}
              </label>
              {nonRefundable && (
                <label className="choice-label">
                  <input type="checkbox" checked={acceptNonRefundable} disabled={busy} onChange={(event) => setAcceptNonRefundable(event.target.checked)} />
                  {t("I understand this booking is non-refundable.", "أدرك أن هذا الحجز غير قابل للاسترداد.")}
                </label>
              )}
            </>
          )}
          {submitError && <p className="field-error" role="alert">{t(...cancelFailureText[submitError])}</p>}
          <div className="workspace-actions">
            <button type="button" className="button button--outline" onClick={() => dialog.current?.close()}>{t("Keep booking", "الاحتفاظ بالحجز")}</button>
            <button
              type="button"
              className="button button--danger"
              disabled={busy || preview.status !== "done" || !preview.data?.verified || !preview.data.can_request_cancellation || !reason.trim() || !acceptTerms || (!!nonRefundable && !acceptNonRefundable)}
              onClick={() => void submit()}
            >
              {busy ? t("Cancelling…", "جارٍ الإلغاء…") : t("Confirm cancellation", "تأكيد الإلغاء")}
            </button>
          </div>
        </div>
      </dialog>
    </section>
  );
}

/** One company booking with its guests (API builds), in the original details layout. Only the actions the
 *  API supports are offered; modifying and cancelling aren't available online, and the page says so. */
export function LiveBookingDetailPage() {
  const { t, locale } = useLocale();
  const { id = "" } = useParams();
  const { state, retry } = useB2BResource(id, (token, signal) => getBooking(id, { token, signal }), classifyBookingError);
  const lang = locale === "ar" ? "ar" : "en";
  const modifyDialog = useRef<HTMLDialogElement>(null);
  const modifyTrigger = useRef<HTMLButtonElement>(null);

  return (
    <Workspace title={t("Booking details", "تفاصيل الحجز")} trail={[{ to: "/bookings", label: t("My Bookings", "حجوزاتي") }]}>
      <div className={styles.page} data-live-booking>
        <BackLink to="/bookings">{t("Back to my bookings", "العودة إلى حجوزاتي")}</BackLink>
        {state.status === "loading" && <p className={styles.muted} role="status">{t("Loading booking…", "جارٍ تحميل الحجز…")}</p>}
        {state.status === "error" && (
          <div role="alert" data-booking-state={state.failure}>
            <SystemState title={t("Booking couldn't be shown", "تعذر عرض الحجز")} description={t(...failureText[state.failure])} onRetry={["signed_out", "forbidden", "not_found"].includes(state.failure) ? undefined : retry} />
          </div>
        )}
        {state.status === "done" && (() => {
          const booking = state.data;
          const lead = booking.guests.find((guest) => guest.is_lead);
          const adults = booking.guests.filter((guest) => guest.guest_type !== "child").length;
          const children = booking.guests.length - adults;
          const nights = bookingNights(booking);
          const total = bookingTotal(booking);
          const confirmed = bookingIsConfirmed(booking);
          const path = `/bookings/${encodeURIComponent(booking.booking_id)}`;
          return (
            <div className={live.layout}>
              <div className={live.main}>
                <section className={live.panel} aria-labelledby="booking-summary">
                  <LiveStatusBadge status={booking.status}><span data-booking-status={booking.status}>{bookingStateText(booking, t)}</span></LiveStatusBadge>
                  <h2 id="booking-summary"><bdi dir="ltr">{booking.booking_no}</bdi></h2>
                  <dl className={live.lines}>
                    <div><dt>{t("Lead guest", "الضيف الرئيسي")}</dt><dd>{lead ? <bdi>{lead.first_name} {lead.last_name}</bdi> : t("Not provided", "غير متوفر")}</dd></div>
                    {booking.customer && <div><dt>{t("Customer", "العميل")}</dt><dd><Link to={`/customers/${encodeURIComponent(booking.customer.id)}`}><bdi>{booking.customer.first_name} {booking.customer.last_name}</bdi></Link></dd></div>}
                    {booking.order_no && <div><dt>{t("Order number", "رقم الطلب")}</dt><dd><bdi dir="ltr">{booking.order_no}</bdi></dd></div>}
                    <div><dt>{t("Special requests", "الطلبات الخاصة")}</dt><dd>{t("Not provided", "غير متوفرة")}</dd></div>
                  </dl>
                  {booking.status === "draft" && !booking.confirmation_state && <p className={styles.muted}>{t("This is a booking draft: it isn't a confirmed reservation, and no payment has been taken.", "هذه مسودة حجز: ليست حجزًا مؤكدًا، ولم يتم أي دفع.")}</p>}
                  {/* Document availability is unchanged; support access uses its own shared eligibility check. */}
                  {confirmed && (
                    <div className={live.actions}>
                      {confirmed && <Link className="button button--primary" to={`${path}/voucher`}>{t("View voucher", "عرض القسيمة")}</Link>}
                      {confirmed && <Link className="button button--outline" to={`${path}/invoice`}>{t("View invoice", "عرض الفاتورة")}</Link>}
                    </div>
                  )}
                  <div className={live.unsupported} data-unsupported="modify-cancel">
                    <div className={live.actions}>
                      <button ref={modifyTrigger} type="button" className="button button--outline" onClick={() => modifyDialog.current?.showModal()}>{t("Modify booking", "تعديل الحجز")}</button>
                      <CancelBookingPanel booking={booking} />
                      {bookingAcceptsTickets(booking) && <Link className="button button--outline" to={`${path}/tickets/new`}>{t("Report an issue", "الإبلاغ عن مشكلة")}</Link>}
                    </div>
                    <ModifyBookingDialog booking={booking} dialogRef={modifyDialog} triggerRef={modifyTrigger} />
                    <p>{t("Modifications can't be made online yet; this opens a message to Royal Vacation instead.", "لا يمكن إجراء التعديلات عبر الإنترنت بعد؛ يفتح هذا الزر رسالة إلى رويال فاكيشن بدلًا من ذلك.")}</p>
                  </div>
                </section>
                {booking.status === "draft" && (booking.can_resume_draft !== false || booking.confirmation_state) && (
                  <BookingConfirmPanel
                    bookingId={booking.booking_id}
                    agencyPurchasePrice={booking.agency_purchase_price}
                    customerTotal={booking.customer_total}
                    currency={booking.currency}
                    initial={{ booking_id: booking.booking_id, status: booking.status, confirmation_state: booking.confirmation_state, confirmed_at: booking.confirmed_at }}
                  />
                )}
                <section className={live.panel} aria-labelledby="booking-guests">
                  <h3 id="booking-guests">{t("Guests", "الضيوف")}</h3>
                  {booking.guests.length === 0 ? <p className={styles.muted}>{t("No guests recorded.", "لا يوجد ضيوف مسجلون.")}</p> : (
                    <ul className={styles.list}>
                      {booking.guests.map((guest, index) => (
                        <li key={`${guest.first_name}-${guest.last_name}-${index}`} className={styles.row}>
                          <span>
                            <b><bdi>{guest.first_name} {guest.last_name}</bdi></b>
                            <small>{[guest.guest_type === "child" ? t("Child", "طفل") : t("Adult", "بالغ"), guest.is_lead ? t("Lead guest", "الضيف الرئيسي") : null, guest.nationality_code].filter(Boolean).join(" · ")}</small>
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}
                </section>
                <BookingTicketsSection booking={booking} />
                <section className={live.panel} aria-labelledby="booking-timeline" data-booking-timeline>
                  <h3 id="booking-timeline">{t("Booking timeline", "الجدول الزمني للحجز")}</h3>
                  {/* Only the times the backend records. */}
                  <ol className={live.timeline}>
                    {booking.created_at && <li><strong>{t("Booking created", "تم إنشاء الحجز")}</strong><small><bdi dir="ltr">{booking.created_at.slice(0, 16).replace("T", " ")} UTC</bdi></small></li>}
                    {booking.confirmed_at && <li><strong>{t("Confirmed by the supplier", "أكده المورد")}</strong><small><bdi dir="ltr">{booking.confirmed_at.slice(0, 16).replace("T", " ")} UTC</bdi></small></li>}
                    <li><strong>{t("Current status", "الحالة الحالية")}</strong><small>{bookingStateText(booking, t)}</small></li>
                  </ol>
                </section>
              </div>
              <aside className={live.aside} aria-label={t("Your stay", "إقامتك")}>
                <div className={live.cover}><NoPhoto /></div>
                <p className={live.eyebrow}>{t("YOUR STAY", "إقامتك")}</p>
                <p className={live.asideTitle}>{t("Hotel booking", "حجز فندقي")}</p>
                <p className={styles.muted}>{t("Hotel name, address and room aren't included in the booking record.", "لا يتضمن سجل الحجز اسم الفندق وعنوانه والغرفة.")}</p>
                <dl className={live.asideFacts}>
                  <div><dt>{t("Check-in", "الوصول")}</dt><dd>{bookingDate(booking.check_in, lang) ?? t("Not provided", "غير متوفر")}</dd></div>
                  <div><dt>{t("Check-out", "المغادرة")}</dt><dd>{bookingDate(booking.check_out, lang) ?? t("Not provided", "غير متوفر")}</dd></div>
                  <div><dt>{t("Rooms / nights", "الغرف / الليالي")}</dt><dd><bdi dir="ltr">{booking.rooms_count ?? "—"} / {nights ?? "—"}</bdi></dd></div>
                  <div><dt>{t("Adults / children", "البالغون / الأطفال")}</dt><dd><bdi dir="ltr">{booking.guests.length ? `${adults} / ${children}` : "—"}</bdi></dd></div>
                  <div className={live.asideTotal}><dt>{t("Customer total", "إجمالي العميل")}</dt><dd>{total ? <bdi dir="ltr">{total}</bdi> : t("Not provided", "غير متوفر")}</dd></div>
                </dl>
                <div className={live.terms}><strong>{t("Cancellation terms", "شروط الإلغاء")}</strong><span>{t("Not supplied", "غير متوفرة")}</span></div>
              </aside>
            </div>
          );
        })()}
      </div>
    </Workspace>
  );
}
