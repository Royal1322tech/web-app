import { useEffect, useId, useRef, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { BackLink } from "@/components/ui/back-link";
import { SystemState } from "@/components/ui/system-state";
import { Workspace } from "@/features/demo/shared";
import { useLocale } from "@/features/localization/locale-provider";
import { ApiError } from "@/lib/api/client";
import { useNotificationsState } from "@/features/notifications/notifications-store";
import { useB2BResource } from "@/lib/api/use-b2b-resource";
import { canCancel, canDecide, failureText, formatInstant, isActive, isPast, statusHelp } from "../amendment-labels";
import {
  MESSAGE_MAX,
  classifyAmendmentError,
  getAmendment,
  isAmendmentId,
  isDefinitiveFailure,
  sendAmendmentAction,
  type AmendmentAction,
  type AmendmentDetail,
  type AmendmentFailure,
  type Quotation,
} from "../api/b2b-amendments";
import { AmendmentStatusBadge, HistoryList, Pager, QuotationFacts, currentToken } from "./amendment-ui";
import styles from "./amendments.module.css";

type Text = [string, string];
type Decision = { kind: "accept" | "reject"; quote: Quotation } | { kind: "cancel" };
type Feedback = { tone: "success" | "warning" | "error"; text: Text };

/** One amendment: its status, the latest quotation to accept or reject, messages, cancellation, quotations and history. */
export function AmendmentDetailPage() {
  const { id = "" } = useParams();
  return <AmendmentDetailView key={id} id={id} />;
}

function AmendmentDetailView({ id }: { id: string }) {
  const { t, locale } = useLocale();
  const lang = locale === "ar" ? "ar" : "en";
  const title = t("Modification request", "طلب التعديل");
  const [pages, setPages] = useState({ quotes: 1, history: 1 });
  const valid = isAmendmentId(id);
  const { state, retry } = useB2BResource(`amendment:${id}:${pages.quotes}:${pages.history}`, (token, signal) => (valid ? getAmendment(id, pages, { token, signal, locale: lang }) : Promise.reject(new ApiError("server", 404))), classifyAmendmentError);

  // The page keeps showing what it has while it reloads, so a refresh never empties it under the user's hands.
  const [shown, setShown] = useState<AmendmentDetail | null>(null);
  if (state.status === "done" && shown !== state.data) setShown(state.data);
  // The latest quotation is the first on page 1; it stays known while an older page of quotations is open.
  const [latest, setLatest] = useState<Quotation | null>(null);
  if (state.status === "done" && pages.quotes === 1) {
    const first = state.data.quotations.items[0] ?? null;
    if (first?.version !== latest?.version) setLatest(first);
  }

  /** Reload from the first pages: used after an action, a 409, a lost answer, a notification or a reconnect. */
  const refresh = () => { setPages((current) => (current.quotes === 1 && current.history === 1 ? current : { quotes: 1, history: 1 })); retry(); };

  // Refresh when a notification arrives (the count or the list version changes), and when the connection returns.
  const notifications = useNotificationsState();
  const seen = useRef({ version: notifications.version, unread: notifications.unread });
  useEffect(() => {
    const previous = seen.current;
    seen.current = { version: notifications.version, unread: notifications.unread };
    if (previous.version !== notifications.version || (previous.unread !== null && previous.unread !== notifications.unread)) refresh();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [notifications.version, notifications.unread]);
  useEffect(() => {
    window.addEventListener("online", refresh);
    return () => window.removeEventListener("online", refresh);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const [now, setNow] = useState(() => Date.now());
  useEffect(() => { const timer = setInterval(() => setNow(Date.now()), 30_000); return () => clearInterval(timer); }, []);

  const [decision, setDecision] = useState<Decision | null>(null);
  const [acting, setActing] = useState(false);
  const [feedback, setFeedback] = useState<Feedback | null>(null);
  const [draft, setDraft] = useState("");
  const [draftError, setDraftError] = useState<string | null>(null);
  const sending = useRef(false);
  const noteId = useId();

  const detail = shown && shown.amendment.id === id ? shown : null;
  const amendment = detail?.amendment ?? null;

  async function act(action: AmendmentAction, success: Text) {
    if (sending.current) return false;
    const token = currentToken();
    if (!token) { setFeedback({ tone: "error", text: failureText.signed_out }); return false; }
    sending.current = true;
    setActing(true);
    setFeedback(null);
    try {
      await sendAmendmentAction(id, action, { token, locale: lang });
      setFeedback({ tone: "success", text: success });
      refresh();
      return true;
    } catch (error) {
      const kind: AmendmentFailure = classifyAmendmentError(error);
      if (isDefinitiveFailure(error)) {
        // 409: the quotation or the request changed under the user. Read it again before anything else.
        setFeedback({ tone: kind === "conflict" ? "warning" : "error", text: failureText[kind] });
        if (kind === "conflict" || kind === "not_found") refresh();
      } else {
        // A lost answer or a 5xx: the action may have gone through. Show the current state, never resend on its own.
        setFeedback({ tone: "warning", text: kind === "rate_limited" ? failureText.rate_limited : ["We couldn't confirm that went through. The current state is shown; check it before trying again.", "تعذر تأكيد تنفيذ ذلك. تظهر الحالة الحالية؛ راجعها قبل المحاولة مرة أخرى."] });
        if (kind !== "rate_limited") refresh();
      }
      return false;
    } finally {
      sending.current = false;
      setActing(false);
    }
  }

  async function confirmDecision(message: string) {
    if (!decision) return;
    const ok = decision.kind === "cancel"
      ? await act({ action: "cancel", ...(message ? { message } : {}) }, ["Your request was cancelled.", "تم إلغاء طلبك."])
      : await act({ action: decision.kind, version: decision.quote.version, ...(message ? { message } : {}) }, decision.kind === "accept"
        ? [`You accepted quotation version ${decision.quote.version}. It is now awaiting supplier execution.`, `قبلت عرض السعر النسخة ${decision.quote.version}. وهو الآن بانتظار التنفيذ لدى المورد.`]
        : [`You rejected quotation version ${decision.quote.version}.`, `رفضت عرض السعر النسخة ${decision.quote.version}.`]);
    // Whatever the answer, the dialog's job is done: the page now shows the result or the refreshed state.
    void ok;
    setDecision(null);
  }

  async function sendMessage() {
    const text = draft.trim();
    if (!text) { setDraftError(t("Write a message first.", "اكتب رسالة أولًا.")); return; }
    if (text.length > MESSAGE_MAX) { setDraftError(t(`Use ${MESSAGE_MAX} characters or fewer.`, `استخدم ${MESSAGE_MAX} حرفًا أو أقل.`)); return; }
    setDraftError(null);
    if (await act({ action: "message", message: text }, ["Your message was sent.", "تم إرسال رسالتك."])) setDraft("");
  }

  const expired = latest ? isPast(latest.expires_at, now) : false;
  const decidable = !!amendment && canDecide(amendment.status) && !!latest && !expired;
  const help = amendment ? statusHelp(amendment.status) : null;

  return (
    <Workspace title={title} trail={[{ to: "/bookings", label: t("My Bookings", "حجوزاتي") }, { to: "/amendments", label: t("Modification requests", "طلبات التعديل") }]}>
      <div className={styles.page} data-amendment-detail aria-busy={state.status === "loading"}>
        <BackLink to="/amendments" className="workspace-page-back">{t("Back to modification requests", "العودة إلى طلبات التعديل")}</BackLink>
        {!detail && state.status === "loading" && <p className={styles.loading} role="status">{t("Loading request…", "جارٍ تحميل الطلب…")}</p>}
        {state.status === "error" && (
          <div role="alert" data-amendments-state={state.failure}>
            <SystemState title={t("Request couldn't be shown", "تعذر عرض الطلب")} description={t(...failureText[state.failure])} onRetry={["signed_out", "forbidden", "not_found"].includes(state.failure) ? undefined : retry} />
          </div>
        )}
        {feedback && <p className={styles[feedback.tone]} role={feedback.tone === "error" ? "alert" : "status"} data-amendment-feedback={feedback.tone}>{t(...feedback.text)}</p>}

        {detail && amendment && (
          <>
            <section className={styles.card} aria-labelledby={`${noteId}-summary`}>
              <div className={styles.summaryTop}>
                <h3 id={`${noteId}-summary`}>{t("Requested changes", "التعديلات المطلوبة")}</h3>
                <AmendmentStatusBadge status={amendment.status} />
              </div>
              <p className={styles.requested} data-requested-changes><bdi>{amendment.requested_changes}</bdi></p>
              {help && <p className={styles.note} data-amendment-help={amendment.status}>{t(...help)}</p>}
              <p className={styles.muted}>
                <Link to={`/bookings/${encodeURIComponent(amendment.booking_id)}`}>{t("View the booking", "عرض الحجز")}</Link>
                {formatInstant(amendment.created_at, lang) && <> · {t("Sent", "أُرسل")} <bdi dir="ltr">{formatInstant(amendment.created_at, lang)}</bdi></>}
              </p>
            </section>

            {latest && (
              <section className={styles.card} aria-labelledby={`${noteId}-quote`} data-latest-quotation>
                <h3 id={`${noteId}-quote`}>{t("Latest quotation", "أحدث عرض سعر")}</h3>
                <QuotationFacts quote={latest} expired={expired} />
                <p className={styles.muted}>{t("This quotation was entered by Royal Vacation. Its description says what the amount covers.", "أدخلت رويال فاكيشن عرض السعر هذا. ويوضح وصفه ما يشمله المبلغ.")}</p>
                {canDecide(amendment.status) && expired && <p className={styles.warning} data-quotation-expired>{t("This quotation has expired, so it can't be accepted. Royal Vacation can send a new one.", "انتهت صلاحية عرض السعر هذا فلا يمكن قبوله. يمكن لرويال فاكيشن إرسال عرض جديد.")}</p>}
                {decidable && (
                  <div className={styles.actions}>
                    <button type="button" className="button button--primary" disabled={acting} onClick={() => setDecision({ kind: "accept", quote: latest })}>{t("Accept this quotation", "قبول عرض السعر")}</button>
                    <button type="button" className="button button--outline" disabled={acting} onClick={() => setDecision({ kind: "reject", quote: latest })}>{t("Reject this quotation", "رفض عرض السعر")}</button>
                  </div>
                )}
              </section>
            )}

            {isActive(amendment.status) && (
              <section className={styles.card} aria-labelledby={`${noteId}-message`}>
                <h3 id={`${noteId}-message`}>{t("Message Royal Vacation", "راسل رويال فاكيشن")}</h3>
                <div className={styles.form}>
                  <label htmlFor={`${noteId}-draft`}>{t("Your message", "رسالتك")}</label>
                  <textarea id={`${noteId}-draft`} value={draft} maxLength={MESSAGE_MAX} disabled={acting} aria-invalid={!!draftError} aria-describedby={draftError ? `${noteId}-draft-error` : undefined} onChange={(event) => { setDraft(event.target.value); setDraftError(null); }} />
                  {draftError && <p id={`${noteId}-draft-error`} className={styles.error} role="alert">{draftError}</p>}
                  <div className={styles.actions}>
                    <button type="button" className="button button--outline" disabled={acting} onClick={() => void sendMessage()}>{acting ? t("Sending…", "جارٍ الإرسال…") : t("Send message", "إرسال الرسالة")}</button>
                    {canCancel(amendment.status) && <button type="button" className="button button--outline" disabled={acting} onClick={() => setDecision({ kind: "cancel" })}>{t("Cancel this request", "إلغاء هذا الطلب")}</button>}
                  </div>
                </div>
              </section>
            )}

            <section className={styles.card} aria-labelledby={`${noteId}-quotes`} data-quotations>
              <h3 id={`${noteId}-quotes`}>{t("Quotations", "عروض الأسعار")}</h3>
              {detail.quotations.items.length === 0
                ? <p className={styles.muted}>{t("No quotation yet. Royal Vacation will send one after reviewing your request.", "لا يوجد عرض سعر بعد. سترسل رويال فاكيشن عرضًا بعد مراجعة طلبك.")}</p>
                : detail.quotations.items.map((quote) => <div key={quote.version} className={styles.quote} data-latest={quote.version === latest?.version}><QuotationFacts quote={quote} expired={isPast(quote.expires_at, now)} /></div>)}
              <Pager page={detail.quotations.page} lastPage={detail.quotations.lastPage} onPage={(next) => setPages((current) => ({ ...current, quotes: next }))} label={t("Quotation pages", "صفحات عروض الأسعار")} />
            </section>

            <section className={styles.card} aria-labelledby={`${noteId}-history`}>
              <h3 id={`${noteId}-history`}>{t("History", "السجل")}</h3>
              <HistoryList events={detail.history.items} />
              <Pager page={detail.history.page} lastPage={detail.history.lastPage} onPage={(next) => setPages((current) => ({ ...current, history: next }))} label={t("History pages", "صفحات السجل")} />
            </section>
          </>
        )}
      </div>

      <DecisionDialog decision={decision} busy={acting} current={latest} onClose={() => setDecision(null)} onConfirm={(message) => void confirmDecision(message)} expired={expired} />
    </Workspace>
  );
}

/** Asks for explicit confirmation of exactly the quotation version shown, or of cancelling the request. */
function DecisionDialog({ decision, busy, current, expired, onClose, onConfirm }: {
  decision: Decision | null;
  busy: boolean;
  current: Quotation | null;
  expired: boolean;
  onClose: () => void;
  onConfirm: (message: string) => void;
}) {
  const { t } = useLocale();
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const [message, setMessage] = useState("");
  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (decision && !dialog.open) { setMessage(""); dialog.showModal(); }
    if (!decision && dialog.open) dialog.close();
  }, [decision]);

  const quote = decision && decision.kind !== "cancel" ? decision.quote : null;
  // The user confirmed one version. If a newer one has arrived meanwhile, or it expired, sending it would be wrong.
  const stale = !!quote && (current?.version !== quote.version || expired);
  const heading = !decision ? "" : decision.kind === "accept" ? t(`Accept quotation version ${decision.quote.version}`, `قبول عرض السعر النسخة ${decision.quote.version}`)
    : decision.kind === "reject" ? t(`Reject quotation version ${decision.quote.version}`, `رفض عرض السعر النسخة ${decision.quote.version}`)
    : t("Cancel this request", "إلغاء هذا الطلب");
  return (
    <dialog ref={ref} className={styles.dialog} aria-labelledby={titleId} onClose={onClose} data-decision-dialog={decision?.kind}>
      {decision && (
        <div className={styles.dialogBody}>
          <h3 id={titleId}>{heading}</h3>
          {quote && <QuotationFacts quote={quote} expired={expired} />}
          <p className={styles.note}>
            {decision.kind === "accept" ? t("Accepting records your consent to this quotation only. It doesn't authorise a payment, and it doesn't change the booking with the supplier.", "القبول يسجّل موافقتك على عرض السعر هذا فقط. ولا يعني تفويض أي دفع، ولا يغيّر الحجز لدى المورد.")
              : decision.kind === "reject" ? t("Rejecting tells Royal Vacation you don't accept this quotation.", "الرفض يُعلم رويال فاكيشن بأنك لا تقبل عرض السعر هذا.")
              : t("Cancelling withdraws your modification request. Your booking stays as it is.", "الإلغاء يسحب طلب التعديل. ويبقى حجزك كما هو.")}
          </p>
          {stale && <p className={styles.warning} role="alert" data-quotation-stale>{t("This quotation has been replaced or has expired. Close this and review the current one.", "تم استبدال عرض السعر هذا أو انتهت صلاحيته. أغلق هذه النافذة وراجع العرض الحالي.")}</p>}
          <label htmlFor={`${titleId}-message`}>{t("Message (optional)", "رسالة (اختيارية)")}</label>
          <textarea id={`${titleId}-message`} value={message} maxLength={MESSAGE_MAX} disabled={busy} onChange={(event) => setMessage(event.target.value)} style={{ minHeight: 80 }} />
          <div className={styles.actions}>
            <button type="button" className="button button--primary" disabled={busy || stale} data-decision-confirm onClick={() => onConfirm(message.trim())}>
              {busy ? t("Sending…", "جارٍ الإرسال…") : decision.kind === "accept" ? t("Confirm: accept", "تأكيد: قبول") : decision.kind === "reject" ? t("Confirm: reject", "تأكيد: رفض") : t("Confirm: cancel request", "تأكيد: إلغاء الطلب")}
            </button>
            <button type="button" className="button button--outline" disabled={busy} onClick={onClose}>{t("Go back", "رجوع")}</button>
          </div>
        </div>
      )}
    </dialog>
  );
}
