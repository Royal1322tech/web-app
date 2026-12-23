import { useId, useRef, useState, type FormEvent } from "react";
import { b2bSession } from "@/features/auth/b2b-session";
import { policyDeadline, policyKind, policyTitle } from "@/features/bookings/live/cancellation-policy-model";
import { useLocale } from "@/features/localization/locale-provider";
import {
  cancelOfflineBooking,
  classifyOfflineError,
  offlineFailureText,
  previewOfflineCancellation,
  type OfflineBooking,
  type OfflineCancellationTerms,
  type OfflineFailure,
} from "../api/b2b-offline";
import styles from "./offline.module.css";

/**
 * Cancelling an offline booking. Before Royal confirms, a reason is enough and the hold is released at
 * once. After confirmation, fresh terms are read, accepted, and Royal reviews the request.
 */
export function OfflineCancelSection({ booking, onChanged, onStale }: { booking: OfflineBooking; onChanged: (next: OfflineBooking) => void; onStale: () => void }) {
  const { t, locale } = useLocale();
  const lang = locale === "ar" ? "ar" : "en";
  const id = useId();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [terms, setTerms] = useState<OfflineCancellationTerms | null>(null);
  const [accepted, setAccepted] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<OfflineFailure | null>(null);
  const [errors, setErrors] = useState<{ reason?: boolean; accept?: boolean }>({});
  const pending = useRef(false);

  if (booking.cancellation_status === "pending_admin_approval") {
    return <section className={styles.card} data-offline-cancellation="review"><h3>{t("Cancellation under review", "الإلغاء قيد المراجعة")}</h3><p>{t("Royal is reviewing your request. The booking stays confirmed until Royal approves it.", "تراجع رويال طلبك. يظل الحجز مؤكدًا حتى توافق عليه.")}</p></section>;
  }
  const before = booking.status === "pending";
  const after = booking.status === "confirmed" && (!booking.cancellation_status || booking.cancellation_status === "rejected");
  if (!before && !after) return null;

  async function loadTerms() {
    const token = b2bSession.token();
    if (!token) return;
    setTerms(null);
    setAccepted(false);
    try {
      setTerms(await previewOfflineCancellation(booking.booking_id, { token, locale: lang }));
    } catch (error) {
      setFailure(classifyOfflineError(error));
    }
  }
  function start() {
    setOpen(true);
    setFailure(null);
    if (after) void loadTerms();
  }

  const permitted = before || !!(terms?.can_request_cancellation && terms.preview_token);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const token = b2bSession.token();
    if (pending.current || !token || !permitted) return;
    const found = { reason: !reason.trim(), accept: after && !accepted };
    setErrors(found);
    if (found.reason || found.accept) return;
    pending.current = true;
    setBusy(true);
    setFailure(null);
    try {
      const body = before ? { reason: reason.trim() } : { reason: reason.trim(), accept_cancellation_terms: true as const, preview_token: terms!.preview_token! };
      onChanged(await cancelOfflineBooking(booking.booking_id, body, { token, locale: lang }));
      setOpen(false);
    } catch (error) {
      const kind = classifyOfflineError(error);
      setFailure(kind);
      if (kind === "terms_changed") void loadTerms();
      // The booking may have moved on (or the request arrived): read it again.
      else onStale();
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }

  const deadline = terms ? policyDeadline(terms, locale) : null;
  return (
    <section className={styles.card} data-offline-cancellation={before ? "pending" : "confirmed"}>
      <h3>{before ? t("Cancel this request", "إلغاء هذا الطلب") : t("Cancel this booking", "إلغاء هذا الحجز")}</h3>
      <p>{before
        ? booking.payment_status === "awaiting_transfer"
          ? t("Nothing is held yet. Cancelling closes this request; don't send a transfer for it afterwards.", "لم يُحجز شيء بعد. الإلغاء يغلق هذا الطلب؛ لا ترسل تحويلًا له بعد ذلك.")
          : t("Royal hasn't confirmed yet. Cancelling releases the held amount immediately.", "لم تؤكد رويال بعد. الإلغاء يرفع الحجز عن المبلغ فورًا.")
        : t("This booking is confirmed. Royal reviews every cancellation and decides any refund.", "هذا الحجز مؤكد. تراجع رويال كل طلب إلغاء وتحدد أي استرداد.")}</p>
      {booking.cancellation_status === "rejected" && <p role="status">{t("Royal rejected the last cancellation request.", "رفضت رويال طلب الإلغاء السابق.")}</p>}
      {failure && <p className="field-error" role="alert" data-cancel-failure={failure}>{t(...offlineFailureText[failure])}</p>}
      {!open ? (
        <div className={styles.actions}><button type="button" className="button button--outline" onClick={start}>{before ? t("Cancel request", "إلغاء الطلب") : t("Request cancellation", "طلب الإلغاء")}</button></div>
      ) : (
        <form className={styles.detail} onSubmit={(event) => void submit(event)} noValidate aria-busy={busy}>
          {after && !terms && !failure && <p role="status">{t("Loading the cancellation terms…", "جارٍ تحميل شروط الإلغاء…")}</p>}
          {after && terms && (
            <div data-offline-terms>
              <dl className={styles.facts}>
                <div><dt>{t("Policy", "السياسة")}</dt><dd>{policyTitle(terms, policyKind(terms), t)}</dd></div>
                {deadline && <div><dt>{t("Free cancellation until", "إلغاء مجاني حتى")}</dt><dd><bdi>{deadline.text}</bdi> <bdi dir="ltr">({deadline.zone})</bdi></dd></div>}
              </dl>
              {terms.message && <p><bdi>{terms.message}</bdi></p>}
              {terms.terms && <p className={styles.terms} dir="auto">{terms.terms}</p>}
              <p>{t("The charge and refund amounts aren't set yet. Royal decides them after reviewing the request.", "لم تُحدد مبالغ الرسوم والاسترداد بعد. تحددها رويال بعد مراجعة الطلب.")}</p>
              {!permitted && <p role="alert">{t("Cancellation can't be requested online for this booking. Contact Royal Vacation.", "لا يمكن طلب إلغاء هذا الحجز عبر الإنترنت. تواصل مع رويال فاكيشن.")}</p>}
            </div>
          )}
          {permitted && (
            <>
              <label className={styles.field}>
                <span>{t("Reason for cancellation", "سبب الإلغاء")}</span>
                <textarea className="input" rows={3} maxLength={1000} required value={reason} disabled={busy} aria-invalid={errors.reason || undefined} aria-describedby={errors.reason ? `${id}-reason-error` : undefined} onChange={(event) => { setReason(event.target.value); setErrors((value) => ({ ...value, reason: false })); }} />
              </label>
              {errors.reason && <p id={`${id}-reason-error`} className="field-error" role="alert">{t("Enter a reason.", "أدخل السبب.")}</p>}
              {after && (
                <>
                  <label className={styles.accept}>
                    <input type="checkbox" checked={accepted} aria-invalid={errors.accept || undefined} aria-describedby={errors.accept ? `${id}-accept-error` : undefined} onChange={(event) => { setAccepted(event.target.checked); setErrors((value) => ({ ...value, accept: false })); }} />
                    <span>{t("I accept these cancellation terms.", "أوافق على شروط الإلغاء هذه.")}</span>
                  </label>
                  {errors.accept && <p id={`${id}-accept-error`} className="field-error" role="alert">{t("Accept the terms to continue.", "وافق على الشروط للمتابعة.")}</p>}
                </>
              )}
            </>
          )}
          <div className={styles.actions}>
            {permitted && <button type="submit" className="button button--primary" disabled={busy}>{busy ? t("Sending…", "جارٍ الإرسال…") : before ? booking.payment_status === "awaiting_transfer" ? t("Cancel this request", "إلغاء هذا الطلب") : t("Cancel and release the hold", "إلغاء ورفع الحجز عن المبلغ") : t("Send for Royal review", "إرسال لمراجعة رويال")}</button>}
            {after && failure && !terms && <button type="button" className="button button--outline" onClick={() => { setFailure(null); void loadTerms(); }}>{t("Try again", "حاول مرة أخرى")}</button>}
            <button type="button" className="button button--outline" disabled={busy} onClick={() => setOpen(false)}>{t("Keep the booking", "الإبقاء على الحجز")}</button>
          </div>
        </form>
      )}
    </section>
  );
}
