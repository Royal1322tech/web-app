import { useId, useRef, useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { useLocale } from "@/features/localization/locale-provider";
import { useB2BResource } from "@/lib/api/use-b2b-resource";
import { failureText, isActive } from "../amendment-labels";
import {
  REQUESTED_CHANGES_MAX,
  classifyAmendmentError,
  createAmendment,
  isDefinitiveFailure,
  listBookingAmendments,
  type Amendment,
  type AmendmentFailure,
} from "../api/b2b-amendments";
import { clearPendingCreation, creationKeyFor, readPendingCreation } from "../api/creation-key";
import { AmendmentRow, Pager, currentToken, useAmendmentScope } from "./amendment-ui";
import styles from "./amendments.module.css";

/**
 * Modification requests for one confirmed hotel booking: the request form and this booking's requests.
 * The backend allows one active request at a time, so the form is offered only when none is active.
 * Hidden when the backend has the feature off (404) or the account can't use it (403).
 */
export function BookingAmendmentsSection({ bookingId }: { bookingId: string }) {
  const { t, locale } = useLocale();
  const lang = locale === "ar" ? "ar" : "en";
  const scope = useAmendmentScope();
  const id = useId();
  const [pageNumber, setPageNumber] = useState(1);
  const { state, retry } = useB2BResource(`booking-amendments:${bookingId}:${pageNumber}`, (token, signal) => listBookingAmendments(bookingId, pageNumber, { token, signal, locale: lang }), classifyAmendmentError);
  // A request that was sent but whose answer was lost is offered again, with the same key, so it can't be created twice.
  const [interrupted] = useState(() => readPendingCreation(scope, bookingId));
  const [text, setText] = useState(interrupted?.text ?? "");
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<{ kind: AmendmentFailure; uncertain: boolean } | null>(null);
  const [created, setCreated] = useState<Amendment | null>(null);
  const [fieldError, setFieldError] = useState<string | null>(null);
  const sending = useRef(false);

  if (state.status === "error" && (state.failure === "not_found" || state.failure === "forbidden")) return null;

  const items = state.status === "done" ? state.data.items : [];
  const active = pageNumber === 1 ? items.find((item) => isActive(item.status)) : undefined;
  const trimmed = text.trim();

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (sending.current) return;
    if (!trimmed) { setFieldError(t("Describe the change you need.", "صف التعديل الذي تحتاجه.")); return; }
    if (trimmed.length > REQUESTED_CHANGES_MAX) { setFieldError(t(`Use ${REQUESTED_CHANGES_MAX} characters or fewer.`, `استخدم ${REQUESTED_CHANGES_MAX} حرفًا أو أقل.`)); return; }
    const token = currentToken();
    if (!token || !scope) { setFailure({ kind: "signed_out", uncertain: false }); return; }
    sending.current = true;
    setBusy(true);
    setFieldError(null);
    setFailure(null);
    setCreated(null);
    const key = creationKeyFor(scope, bookingId, trimmed);
    try {
      const amendment = await createAmendment(bookingId, trimmed, key, { token, locale: lang });
      clearPendingCreation(scope, bookingId);
      setCreated(amendment);
      setText("");
      setPageNumber(1);
      retry();
    } catch (error) {
      const definitive = isDefinitiveFailure(error);
      // Only a definitive answer settles it. Otherwise the key stays, and sending again is a safe retry.
      if (definitive) clearPendingCreation(scope, bookingId);
      const kind = classifyAmendmentError(error);
      setFailure({ kind, uncertain: !definitive });
      if (kind === "conflict") retry();
    } finally {
      sending.current = false;
      setBusy(false);
    }
  }

  return (
    <section className={styles.card} aria-labelledby={`${id}-title`} data-booking-amendments>
      <h3 id={`${id}-title`}>{t("Modification requests", "طلبات التعديل")}</h3>
      {state.status === "loading" && <p className={styles.loading} role="status">{t("Loading requests…", "جارٍ تحميل الطلبات…")}</p>}
      {state.status === "error" && (
        <div role="alert" data-amendments-state={state.failure}>
          <p className={styles.error}>{t(...failureText[state.failure === "signed_out" ? "signed_out" : state.failure])}</p>
          <button type="button" className="button button--outline" onClick={retry}>{t("Try again", "حاول مرة أخرى")}</button>
        </div>
      )}
      {state.status === "done" && items.length === 0 && pageNumber === 1 && <p className={styles.muted} data-amendments-state="empty">{t("No modification requests for this booking yet.", "لا توجد طلبات تعديل لهذا الحجز بعد.")}</p>}
      {items.length > 0 && <ul className={styles.list}>{items.map((item) => <AmendmentRow key={item.id} amendment={item} />)}</ul>}
      {state.status === "done" && <Pager page={state.data.page} lastPage={state.data.lastPage} onPage={setPageNumber} label={t("Modification request pages", "صفحات طلبات التعديل")} />}

      {created && (
        <p className={styles.success} role="status" data-amendment-created>
          {t("Your modification request was sent. Royal Vacation will reply with a quotation.", "تم إرسال طلب التعديل. سترد رويال فاكيشن بعرض سعر.")}{" "}
          <Link to={`/amendments/${encodeURIComponent(created.id)}`}>{t("View request", "عرض الطلب")}</Link>
        </p>
      )}

      {active ? (
        <p className={styles.note} data-amendment-active>{t("This booking already has an active modification request. Open it to follow it or send a message.", "لهذا الحجز طلب تعديل نشط بالفعل. افتحه لمتابعته أو لإرسال رسالة.")}</p>
      ) : state.status === "done" && !created && (
        <form className={styles.form} onSubmit={(event) => void submit(event)} noValidate>
          <label htmlFor={`${id}-text`}>{t("What would you like to change?", "ما الذي تريد تعديله؟")}</label>
          <p className={styles.muted} id={`${id}-help`}>{t("Describe the change in your own words. Royal Vacation replies with a quotation. Nothing changes until you accept it and the supplier has carried it out.", "صف التعديل بكلماتك. سترد رويال فاكيشن بعرض سعر. لا يتغير شيء حتى تقبله وينفّذه المورد.")}</p>
          {interrupted && !failure && <p className={styles.warning} data-amendment-retry>{t("A request you sent earlier couldn't be confirmed. Send it again: it won't be created twice.", "تعذر تأكيد طلب أرسلته سابقًا. أرسله مرة أخرى: لن يُنشأ مرتين.")}</p>}
          <textarea
            id={`${id}-text`}
            value={text}
            maxLength={REQUESTED_CHANGES_MAX}
            aria-invalid={!!fieldError}
            aria-describedby={`${id}-help${fieldError ? ` ${id}-error` : ""}`}
            disabled={busy}
            onChange={(event) => { setText(event.target.value); setFieldError(null); }}
          />
          <span className={styles.counter} aria-hidden="true"><bdi dir="ltr">{text.length} / {REQUESTED_CHANGES_MAX}</bdi></span>
          {fieldError && <p id={`${id}-error`} className={styles.error} role="alert">{fieldError}</p>}
          {failure && (
            <p className={styles.error} role="alert" data-amendment-failure={failure.kind}>
              {failure.uncertain && failure.kind !== "rate_limited" ? t("We couldn't confirm that the request was sent. Send it again: it won't be created twice.", "تعذر تأكيد إرسال الطلب. أرسله مرة أخرى: لن يُنشأ مرتين.") : t(...failureText[failure.kind])}
            </p>
          )}
          <div className={styles.actions}>
            <button type="submit" className="button button--primary" disabled={busy}>{busy ? t("Sending…", "جارٍ الإرسال…") : t("Send modification request", "إرسال طلب التعديل")}</button>
          </div>
        </form>
      )}
    </section>
  );
}
