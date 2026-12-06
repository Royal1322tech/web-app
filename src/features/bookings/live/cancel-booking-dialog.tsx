import { useEffect, useId, useRef, useState } from "react";
import { Icon } from "@/components/ui/icon";
import { b2bSession } from "@/features/auth/b2b-session";
import { useLocale } from "@/features/localization/locale-provider";
import {
  cancellationIdempotencyKey,
  classifyCancellationError,
  isRetryableCancellationFailure,
  previewCancellation,
  submitCancellation,
  type CancellationFailure,
  type CancellationPolicy,
} from "./b2b-cancellation";
import { cancelFailureText } from "./cancel-failure-text";
import { requiresNonRefundableAcknowledgement } from "./cancellation-state";
import { CancellationTerms } from "./cancellation-policy-view";
import styles from "./cancel-booking-dialog.module.css";

type Preview = { status: "loading" } | { status: "error"; failure: CancellationFailure | "signed_out" } | { status: "done"; policy: CancellationPolicy };

/**
 * The cancellation confirmation. A fresh preview is read each time it opens (and after a 409), so the
 * accepted terms are always the server's latest. Submission is blocked until that preview is verified
 * and permits cancellation, a reason is given and the terms (and, for a non-refundable booking, the
 * non-refundable notice) are accepted. One submission at a time; a resend after an uncertain failure
 * reuses its Idempotency-Key. Mounted only while open, so every open starts from a clean state.
 */
export function CancelBookingDialog({ bookingId, renewal = false, onClose, onSubmitted }: { bookingId: string; /** The backend changed the terms and is waiting for the customer to accept them again. */ renewal?: boolean; onClose: () => void; onSubmitted: () => void }) {
  const { t, locale } = useLocale();
  const lang = locale === "ar" ? "ar" : "en";
  const id = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const [preview, setPreview] = useState<Preview>({ status: "loading" });
  const [reason, setReason] = useState("");
  const [acceptTerms, setAcceptTerms] = useState(false);
  const [acceptNonRefundable, setAcceptNonRefundable] = useState(false);
  const [submitError, setSubmitError] = useState<CancellationFailure | null>(null);
  const [busy, setBusy] = useState(false);
  const pending = useRef(false);
  const submitted = useRef<{ payload: string; key: string } | null>(null);

  const [attempt, setAttempt] = useState(0);
  const reloadPreview = () => { setPreview({ status: "loading" }); setAttempt((value) => value + 1); };

  useEffect(() => { dialog.current?.showModal(); }, []);
  // A fresh preview on open and on every reload; a stale response (older attempt) is ignored.
  useEffect(() => {
    const controller = new AbortController();
    const token = b2bSession.token();
    if (!token) { queueMicrotask(() => { if (!controller.signal.aborted) setPreview({ status: "error", failure: "signed_out" }); }); return () => controller.abort(); }
    previewCancellation(bookingId, { token, signal: controller.signal, locale: lang })
      .then((policy) => { if (!controller.signal.aborted) setPreview({ status: "done", policy }); })
      .catch((error: unknown) => { if (!controller.signal.aborted) setPreview({ status: "error", failure: classifyCancellationError(error) }); });
    return () => controller.abort();
  }, [bookingId, lang, attempt]);

  const policy = preview.status === "done" ? preview.policy : null;
  const permitted = !!policy && policy.verified && policy.can_request_cancellation;
  const nonRefundable = !!policy && requiresNonRefundableAcknowledgement(policy);
  const missing = [
    !reason.trim() && t("a reason", "سببًا"),
    !acceptTerms && t("acceptance of the terms", "الموافقة على الشروط"),
    nonRefundable && !acceptNonRefundable && t("the non-refundable notice", "إشعار عدم الاسترداد"),
  ].filter(Boolean);
  const canSubmit = permitted && !busy && missing.length === 0;

  async function submit() {
    if (pending.current || !policy || !canSubmit) return;
    const token = b2bSession.token();
    if (!token || !policy.preview_token) return;
    const body = { reason: reason.trim(), preview_token: policy.preview_token, accept_cancellation_terms: true as const, ...(nonRefundable ? { accept_non_refundable: true as const } : {}) };
    const payload = JSON.stringify(body);
    const key = submitted.current?.payload === payload ? submitted.current.key : cancellationIdempotencyKey();
    submitted.current = { payload, key };
    pending.current = true;
    setBusy(true);
    setSubmitError(null);
    try {
      await submitCancellation(bookingId, body, key, { token, locale: lang });
      onSubmitted();
      dialog.current?.close();
    } catch (error) {
      const kind = classifyCancellationError(error);
      if (!isRetryableCancellationFailure(kind)) submitted.current = null;
      // A stale preview: the server's terms moved on, so fetch the latest and make the user accept them again.
      if (kind === "conflict") { setAcceptTerms(false); setAcceptNonRefundable(false); reloadPreview(); }
      // An uncertain outcome (network): the card re-reads the real status instead of this form resending blindly.
      if (kind === "network") onSubmitted();
      setSubmitError(kind);
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }

  return (
    <dialog
      ref={dialog}
      className={styles.dialog}
      aria-labelledby={`${id}-title`}
      aria-describedby={`${id}-desc`}
      aria-busy={busy}
      data-cancel-dialog
      onCancel={(event) => { if (busy) event.preventDefault(); }}
      onClose={onClose}
    >
      <form className={styles.form} onSubmit={(event) => { event.preventDefault(); void submit(); }} noValidate>
        <header className={styles.header}>
          <div>
            <h2 id={`${id}-title`}>{renewal ? t("Accept the updated terms", "وافق على الشروط المحدّثة") : t("Cancel this booking?", "إلغاء هذا الحجز؟")}</h2>
            <p id={`${id}-desc`}>{renewal ? t("The terms changed after you asked to cancel. Review the current terms and accept them to continue.", "تغيّرت الشروط بعد طلبك. راجع الشروط الحالية ووافق عليها للمتابعة.") : t("Review the latest terms from Royal Vacation before you confirm.", "راجع أحدث الشروط من رويال فاكيشن قبل التأكيد.")}</p>
          </div>
          <button type="button" className={styles.close} onClick={() => dialog.current?.close()} disabled={busy} aria-label={t("Close", "إغلاق")}><Icon name="close" /></button>
        </header>

        <div className={styles.body}>
          {preview.status === "loading" && <p className={styles.state} role="status" aria-busy="true">{t("Checking the latest cancellation terms…", "جارٍ التحقق من أحدث شروط الإلغاء…")}</p>}
          {preview.status === "error" && (
            <div className={styles.state} role="alert">
              <p>{preview.failure === "unavailable" ? t("The latest cancellation terms couldn't be verified. Try again in a moment.", "تعذر التحقق من أحدث شروط الإلغاء. حاول مرة أخرى بعد قليل.") : t(...cancelFailureText[preview.failure])}</p>
              {preview.failure !== "signed_out" && (isRetryableCancellationFailure(preview.failure) || preview.failure === "conflict") && <button type="button" className="button button--outline" onClick={reloadPreview}>{t("Try again", "حاول مرة أخرى")}</button>}
            </div>
          )}
          {policy && !permitted && <p className={styles.state} role="alert">{t("This booking can't be cancelled online right now.", "لا يمكن إلغاء هذا الحجز عبر الإنترنت الآن.")}</p>}
          {permitted && policy && (
            <>
              <CancellationTerms policy={policy} highlightRefund />
              <div className={styles.field}>
                <label htmlFor={`${id}-reason`}>{t("Reason for cancellation", "سبب الإلغاء")} <span aria-hidden="true">*</span></label>
                <textarea id={`${id}-reason`} rows={3} maxLength={1000} required aria-required="true" value={reason} disabled={busy} onChange={(event) => setReason(event.target.value)} />
              </div>
              <div className={styles.checks}>
                <label className={styles.check}>
                  <input type="checkbox" checked={acceptTerms} disabled={busy} onChange={(event) => setAcceptTerms(event.target.checked)} />
                  <span>{t("I accept these cancellation terms.", "أوافق على شروط الإلغاء هذه.")}</span>
                </label>
                {nonRefundable && (
                  <label className={styles.check}>
                    <input type="checkbox" checked={acceptNonRefundable} disabled={busy} onChange={(event) => setAcceptNonRefundable(event.target.checked)} />
                    <span>{t("I understand this booking is non-refundable.", "أدرك أن هذا الحجز غير قابل للاسترداد.")}</span>
                  </label>
                )}
              </div>
            </>
          )}
          {submitError && <p className={styles.error} role="alert">{t(...cancelFailureText[submitError])}</p>}
        </div>

        <footer className={styles.footer}>
          {permitted && missing.length > 0 && <p className={styles.hint} id={`${id}-hint`} aria-live="polite">{t(`To continue, add ${missing.join(", ")}.`, `للمتابعة، أضف ${missing.join("، ")}.`)}</p>}
          <div className={styles.actions}>
            <button type="button" className="button button--outline" onClick={() => dialog.current?.close()} disabled={busy}>{t("Keep booking", "الاحتفاظ بالحجز")}</button>
            <button type="submit" className="button button--danger" disabled={!canSubmit} aria-describedby={permitted && missing.length > 0 ? `${id}-hint` : undefined}>
              {busy ? t("Cancelling…", "جارٍ الإلغاء…") : t("Confirm cancellation", "تأكيد الإلغاء")}
            </button>
          </div>
        </footer>
      </form>
    </dialog>
  );
}
