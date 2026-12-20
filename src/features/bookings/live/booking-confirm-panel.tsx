import { useCallback, useEffect, useId, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { b2bSession } from "@/features/auth/b2b-session";
import { Icon, type IconName } from "@/components/ui/icon";
import { useLocale } from "@/features/localization/locale-provider";
import { ApiError } from "@/lib/api/client";
import {
  announceFinanceChange,
  canReconcile,
  classifyConfirmError,
  confirmBooking,
  confirmationView,
  getBookingConfirmation,
  isPollingView,
  paymentNote,
  type BookingConfirmation,
  type ConfirmFailure,
  type ConfirmationView,
} from "./b2b-booking-confirm";
import styles from "./booking-confirm.module.css";

const POLL_EVERY_MS = 7000;
const POLL_FOR_MS = 3 * 60 * 1000;
type Text = [string, string];

/** A UTC instant from the backend, in the reader's local time. */
function formatDeadline(iso: string, lang: "en" | "ar") {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return new Intl.DateTimeFormat(lang === "ar" ? "ar-EG" : "en-GB", { dateStyle: "medium", timeStyle: "short" }).format(date);
}

const viewText: Record<ConfirmationView, { title: Text; text: Text }> = {
  draft: { title: ["Draft: not confirmed yet", "مسودة: لم يتم التأكيد بعد"], text: ["Nothing has been charged and no reservation has been made.", "لم يتم أي خصم ولم يُنشأ أي حجز."] },
  wallet_held: { title: ["Wallet amount held", "تم حجز المبلغ في المحفظة"], text: ["The amount is held in your wallet while the confirmation is prepared.", "المبلغ محجوز في محفظتك أثناء تجهيز التأكيد."] },
  preparing: { title: ["Preparing confirmation", "جارٍ تجهيز التأكيد"], text: ["The supplier is preparing the booking. This page updates automatically.", "يجهّز المورد الحجز. تتحدث هذه الصفحة تلقائيًا."] },
  processing: { title: ["Supplier processing", "المورد يعالج الحجز"], text: ["The supplier is processing the booking. This page updates automatically.", "يعالج المورد الحجز. تتحدث هذه الصفحة تلقائيًا."] },
  manual_review: { title: ["Manual review", "مراجعة يدوية"], text: ["Royal Vacation is reviewing this booking with the supplier. Don't create another booking for the same stay.", "تراجع رويال فاكيشن هذا الحجز مع المورد. لا تنشئ حجزًا آخر للإقامة نفسها."] },
  finalizing: { title: ["Finalizing booking outcome", "جارٍ إنهاء نتيجة الحجز"], text: ["The booking wasn't completed. We're finalizing the outcome; this page updates automatically. Don't create another booking for the same stay yet.", "لم يكتمل الحجز. نُنهي النتيجة الآن وتتحدث هذه الصفحة تلقائيًا. لا تنشئ حجزًا آخر للإقامة نفسها بعد."] },
  confirmed: { title: ["Booking confirmed", "تم تأكيد الحجز"], text: ["The supplier confirmed this booking.", "أكد المورد هذا الحجز."] },
  failed: { title: ["Booking not confirmed", "لم يتم تأكيد الحجز"], text: ["The confirmation expired or failed before the supplier finished it.", "انتهت صلاحية التأكيد أو فشل قبل أن يُكمله المورد."] },
  other: { title: ["Status updated", "تم تحديث الحالة"], text: ["See the booking details for its current status.", "اطّلع على تفاصيل الحجز لمعرفة حالته الحالية."] },
};

/** A status-appropriate icon only; it carries no logic of its own. */
const viewIcon: Record<ConfirmationView, IconName> = {
  draft: "clock", wallet_held: "lock", preparing: "hourglass", processing: "hourglass",
  manual_review: "shield", finalizing: "hourglass", confirmed: "check", failed: "close", other: "info",
};

const failureText: Record<ConfirmFailure, Text> = {
  signed_out: ["Your session has ended. Sign in again.", "انتهت جلستك. سجّل الدخول مرة أخرى."],
  disabled: ["Booking confirmation isn't available for your account or on this environment yet.", "تأكيد الحجز غير متاح لحسابك أو في هذه البيئة حاليًا."],
  insufficient_funds: ["Your wallet doesn't have enough available balance for this debit. Nothing was charged.", "لا يوجد رصيد متاح كافٍ في محفظتك لهذا الخصم. لم يتم أي خصم."],
  conflict: ["This booking is already being confirmed, or this draft can no longer be confirmed. Its current status is shown below.", "هذا الحجز قيد التأكيد بالفعل، أو لم يعد من الممكن تأكيد هذه المسودة. حالته الحالية معروضة أدناه."],
  expired: ["The price check for this draft has expired. Refresh the rates and create a new draft.", "انتهت صلاحية التحقق من سعر هذه المسودة. حدّث الأسعار وأنشئ مسودة جديدة."],
  not_found: ["This booking wasn't found in your company.", "لم يُعثر على هذا الحجز في شركتك."],
  validation: ["The confirmation wasn't accepted. Check the booking and try again.", "لم يُقبل التأكيد. تحقق من الحجز وحاول مرة أخرى."],
  rate_limited: ["Too many requests. Wait a minute before trying again.", "طلبات كثيرة. انتظر دقيقة قبل المحاولة مرة أخرى."],
  contact_configuration: ["Booking confirmation is unavailable due to a Royal configuration issue. Please contact support and try again later.", "تعذّر تأكيد الحجز بسبب إعداد لدى Royal. يرجى التواصل مع الدعم والمحاولة لاحقًا."],
  uncertain: ["We couldn't get the supplier's answer. Checking the booking status instead of confirming again…", "تعذر الحصول على رد المورد. نتحقق من حالة الحجز بدلًا من التأكيد مرة أخرى…"],
  unavailable: ["Confirmation isn't available right now. Please try again later.", "التأكيد غير متاح حاليًا. يرجى المحاولة لاحقًا."],
};

/**
 * Follows a confirmation that has already started (API builds). There is no new wallet confirmation:
 * bookings are paid by bank transfer (owner, 2026-12-13). A booking is shown as confirmed only when the
 * backend says confirmed. An unknown outcome is never retried automatically: the status is read, and
 * "Check with supplier" reconciles the same attempt on request.
 */
export function BookingConfirmPanel({ bookingId, initial }: {
  bookingId: string;
  initial: BookingConfirmation | null;
}) {
  const { t, locale } = useLocale();
  const id = useId();
  const lang = locale === "ar" ? "ar" : "en";
  const [state, setState] = useState<BookingConfirmation | null>(initial);
  const [busy, setBusy] = useState<"confirm" | "status" | null>(null);
  const [failure, setFailure] = useState<{ kind: ConfirmFailure; retryAt?: number } | null>(null);
  const [now, setNow] = useState(() => Date.now());
  // A booking opened while the supplier is still working on it is followed automatically too.
  const [pollUntil, setPollUntil] = useState<number | null>(() => (initial && isPollingView(confirmationView(initial.status, initial.confirmation_state, initial.confirmed_at)) ? Date.now() + POLL_FOR_MS : null));
  const pending = useRef(false);
  const alive = useRef(true);
  useEffect(() => () => { alive.current = false; }, []);

  const view = state ? confirmationView(state.status, state.confirmation_state, state.confirmed_at) : "draft";
  const viewRef = useRef(view);
  useEffect(() => { viewRef.current = view; }, [view]);
  const waitSeconds = failure?.retryAt ? Math.max(0, Math.ceil((failure.retryAt - now) / 1000)) : 0;

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);

  const readStatus = useCallback(async (): Promise<BookingConfirmation | null> => {
    const token = b2bSession.token();
    if (!token || pending.current) return null;
    pending.current = true;
    setBusy("status");
    try {
      const next = await getBookingConfirmation(bookingId, { token, locale: lang });
      if (!alive.current) return null;
      setState(next);
      if (next.confirmation_state) announceFinanceChange();
      return next;
    } catch (error) {
      if (alive.current) setFailure({ kind: error instanceof ApiError && error.status === 404 ? "not_found" : error instanceof ApiError && error.status === 429 ? "rate_limited" : "unavailable" });
      return null;
    } finally {
      pending.current = false;
      if (alive.current) setBusy(null);
    }
  }, [bookingId, lang]);

  // Bounded polling while the supplier works on it; stops on a final state, on timeout or on leaving.
  const polling = isPollingView(view) && pollUntil !== null && now < pollUntil;
  useEffect(() => {
    if (!polling) return;
    const timer = setInterval(() => { void readStatus(); }, POLL_EVERY_MS);
    return () => clearInterval(timer);
  }, [polling, readStatus]);

  // Back online after a drop: an unfinished booking is read again at once and followed for a new window.
  // A finished one (or no booking state yet) is left alone. Nothing is confirmed again.
  useEffect(() => {
    function reconnected() {
      if (!isPollingView(viewRef.current) && viewRef.current !== "manual_review") return;
      setPollUntil(Date.now() + POLL_FOR_MS);
      void readStatus();
    }
    window.addEventListener("online", reconnected);
    return () => window.removeEventListener("online", reconnected);
  }, [readStatus]);

  async function send() {
    const token = b2bSession.token();
    if (!token || pending.current) return;
    pending.current = true;
    setBusy("confirm");
    setFailure(null);
    try {
      const next = await confirmBooking(bookingId, { token, locale: lang });
      if (!alive.current) return;
      setState(next);
      announceFinanceChange();
      setPollUntil(Date.now() + POLL_FOR_MS);
    } catch (error) {
      if (!alive.current) return;
      const kind = classifyConfirmError(error);
      const wait = kind === "rate_limited" ? (error instanceof ApiError && error.retryAfterSeconds ? error.retryAfterSeconds : 60) : 0;
      setFailure({ kind, retryAt: wait ? Date.now() + wait * 1000 : undefined });
      pending.current = false;
      // A known configuration problem: nothing to follow up with the supplier.
      if (kind === "contact_configuration") setPollUntil(null);
      // Outcome unknown, or already confirming: read the status (never resend the confirmation).
      if (kind === "uncertain" || kind === "conflict") {
        const next = await readStatus();
        setPollUntil(Date.now() + POLL_FOR_MS);
        // A 409 isn't an outcome: the status read decides what is shown. Once that says the booking is
        // final, "already being confirmed" would contradict it, so only an unfinished booking keeps it.
        const final = next ? confirmationView(next.status, next.confirmation_state, next.confirmed_at) : null;
        if (kind === "conflict" && (final === "confirmed" || final === "failed")) setFailure(null);
      }
      if (kind === "insufficient_funds") announceFinanceChange();
    } finally {
      pending.current = false;
      if (alive.current) setBusy(null);
    }
  }

  // "Held in your wallet" is said only when the backend's payment object says held; confirmation_state alone doesn't say it.
  const walletUnconfirmed = view === "wallet_held" && state?.payment?.status !== "held";
  const copy = viewText[walletUnconfirmed ? "preparing" : view];
  const note = view === "confirmed" ? paymentNote(state?.payment, (iso) => formatDeadline(iso, lang)) : null;
  return (
    <section className={styles.panel} aria-labelledby={`${id}-title`} data-confirm-view={view} aria-busy={!!busy}>
      <h3 id={`${id}-title`} className={styles.titleRow}><span className={styles.viewIcon} data-view={view} aria-hidden="true"><Icon name={viewIcon[walletUnconfirmed ? "preparing" : view]} /></span>{t(...copy.title)}</h3>
      <p role="status" aria-live="polite">{t(...copy.text)}{view === "confirmed" && state?.confirmed_at && <> <bdi dir="ltr">{state.confirmed_at.slice(0, 16).replace("T", " ")} UTC</bdi></>}</p>
      {/* Payment wording comes from the backend's payment object, and only once the booking is confirmed. */}
      {note && <p className={styles.note} data-payment-note={note.kind}>{t(...note.text)}</p>}

      {failure && (
        <p className={styles.warning} role="alert" data-confirm-failure={failure.kind}>
          {t(...failureText[failure.kind])}
          {waitSeconds > 0 && <> {t(`Try again in ${waitSeconds} seconds.`, `حاول مرة أخرى بعد ${waitSeconds} ثانية.`)}</>}
          {failure.kind === "insufficient_funds" && <> <Link to="/wallet">{t("View wallet", "عرض المحفظة")}</Link></>}
        </p>
      )}
      {polling && <p className={styles.note}>{t("Checking the status automatically…", "يتم التحقق من الحالة تلقائيًا…")}</p>}
      {isPollingView(view) && pollUntil !== null && !polling && <p className={styles.note}>{t("Still in progress. Check again later; don't create another booking for the same stay.", "ما زال قيد المعالجة. تحقق لاحقًا، ولا تنشئ حجزًا آخر للإقامة نفسها.")}</p>}

      <div className={styles.actions}>
        {canReconcile(view) && (
          // Not while the status is being followed automatically: that is the in-progress window, and a second confirmation must not race it.
          <button type="button" className="button button--primary" disabled={!!busy || polling || waitSeconds > 0} data-confirm-locked={polling || undefined} onClick={() => void send()}>
            {busy === "confirm" ? t("Checking with supplier…", "جارٍ التحقق مع المورد…") : t("Check with supplier", "التحقق مع المورد")}
          </button>
        )}
        {view !== "draft" && view !== "confirmed" && view !== "failed" && (
          <button type="button" className="button button--outline" disabled={!!busy} onClick={() => void readStatus()}>
            {busy === "status" ? t("Refreshing…", "جارٍ التحديث…") : t("Refresh status", "تحديث الحالة")}
          </button>
        )}
      </div>
    </section>
  );
}
