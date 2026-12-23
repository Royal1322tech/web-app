import { useCallback, useEffect, useId, useRef, useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { Icon } from "@/components/ui/icon";
import { b2bSession, useB2BSession } from "@/features/auth/b2b-session";
import { announceFinanceChange, confirmationView, getBookingConfirmation, type BookingConfirmation, type ConfirmationView } from "@/features/bookings/live/b2b-booking-confirm";
import confirmStyles from "@/features/bookings/live/booking-confirm.module.css";
import { useLocale } from "@/features/localization/locale-provider";
import { getOfflineBookingStatus, type OfflineBooking } from "@/features/offline/api/b2b-offline";
import { OfflinePaymentStatus } from "@/features/offline/components/offline-payment-status";
import { isOfflineSettled, offlineTransferView, type SubmittedTransfer } from "@/features/offline/offline-transfer-progress";
import { ApiError } from "@/lib/api/client";
import { formatMoney } from "@/lib/money";
import {
  RECEIPT_MAX_BYTES,
  RECEIPT_TYPES,
  amountToCents,
  classifyTransferError,
  createTransfer,
  getTransfer,
  isRetryableTransferFailure,
  newRequestKey,
  parseBankSnapshot,
  readTransferRecord,
  submitReceipt,
  usableIban,
  writeTransferRecord,
  type Transfer,
  type TransferFailure,
  type TransferRecord,
  type TransferStatus,
} from "./bank-transfer";
import { isCheckoutCurrency, minorToDecimal, type Checkout } from "./currency-checkout";
import { isBankTransferDisabled, markBankTransferDisabled } from "./bank-transfer-availability";
import { PaymentStatusScreen, type PaymentContext } from "./payment-status-screen";
import { ReceiptUpload } from "./receipt-upload";
import styles from "./bank-transfer.module.css";

/** Waiting for Royal's finance team is slow human work; once approved, only the supplier is left, so it is followed faster. */
const POLL_EVERY_MS = 15_000;
const POLL_APPROVED_EVERY_MS = 5_000;
const POLL_FOR_MS = 10 * 60_000;
type Text = [en: string, ar: string];
/** Always read left to right, whatever the page's direction; names follow their own text. */
const latinRows = new Set(["reference", "account-number", "iban"]);

/** What gets typed into a banking app can be copied. */
const copyRows = new Set(["reference", "account-number", "iban"]);

const failureText: Record<TransferFailure | "blocked", Text> = {
  signed_out: ["Your session has ended. Sign in again.", "انتهت جلستك. سجّل الدخول مرة أخرى."],
  disabled: ["Bank transfer is currently unavailable", "التحويل البنكي غير متاح حاليًا"],
  not_found: ["This transfer request isn't available.", "طلب التحويل هذا غير متاح."],
  conflict: ["This conflicts with an existing transfer request. Don't create another one; contact support.", "يتعارض هذا مع طلب تحويل موجود. لا تنشئ طلبًا آخر، وتواصل مع الدعم."],
  expired: ["This transfer offer has expired. Search again for a new price.", "انتهت صلاحية عرض التحويل. ابحث مرة أخرى للحصول على سعر جديد."],
  validation: ["The transfer request wasn't accepted.", "لم يُقبل طلب التحويل."],
  rate_limited: ["Too many requests. Wait before trying again.", "طلبات كثيرة. انتظر قبل المحاولة مرة أخرى."],
  network: ["We couldn't reach the server. Nothing you entered is lost; try again.", "تعذر الوصول إلى الخادم. لم تفقد ما أدخلته؛ حاول مرة أخرى."],
  unavailable: ["The bank transfer service isn't responding right now. Try again shortly.", "خدمة التحويل البنكي لا تستجيب حاليًا. حاول مرة أخرى بعد قليل."],
  unexpected: ["Something went wrong with the bank transfer. Try again.", "حدث خطأ في التحويل البنكي. حاول مرة أخرى."],
  blocked: ["This booking can't take a bank transfer from this page.", "لا يمكن استخدام التحويل البنكي لهذا الحجز من هذه الصفحة."],
};

/** Server wording is never shown: each rejected field gets our own line. */
const fieldText: Record<string, Text> = {
  receipt: ["Choose a JPEG, PNG or WebP image of up to 5 MB.", "اختر صورة JPEG أو PNG أو WebP بحجم لا يتجاوز 5 ميجابايت."],
  receipt_type: ["This file type isn't supported. Choose a JPEG, PNG or WebP image.", "نوع الملف غير مدعوم. اختر صورة JPEG أو PNG أو WebP."],
  receipt_size: ["This image is larger than 5 MB. Choose a smaller one.", "حجم الصورة أكبر من 5 ميجابايت. اختر صورة أصغر."],
  amount_cents: ["The amount doesn't match the booking total.", "المبلغ لا يطابق إجمالي الحجز."],
  bank_account_id: ["This bank account can't be used.", "لا يمكن استخدام هذا الحساب البنكي."],
  booking_id: ["This booking can't be paid by bank transfer.", "لا يمكن دفع هذا الحجز بالتحويل البنكي."],
  accept_price: ["The transfer terms weren't accepted. Contact support.", "لم تُقبل شروط التحويل. تواصل مع الدعم."],
};

interface Failure { kind: TransferFailure | "blocked"; fields?: string[]; retryAt?: number }

const failureOf = (error: unknown): Failure => ({
  kind: classifyTransferError(error),
  fields: error instanceof ApiError ? Object.keys(error.fieldErrors).filter((field) => fieldText[field]) : [],
  retryAt: error instanceof ApiError && error.status === 429 ? Date.now() + (error.retryAfterSeconds ?? 60) * 1000 : undefined,
});

/**
 * The bank transfer for one booking draft: request, bank details, receipt, then the Admin review
 * and the booking's own status. It never confirms a booking.
 */
export function BankTransferPanel({ bookingId, amount, customerTotal, currency: draftCurrency, checkout, bankAccountId, context, offline, onRefreshRates, onViewChange, onStatusChange }: {
  bookingId: string;
  /** The amount the request is created for, as the draft gave it. It's the agency price: never render it. */
  amount: string | null;
  /** The only price shown. */
  customerTotal: string | null;
  currency: string | null;
  /**
   * The draft's server settlement (multi-currency). When present, the transfer is for exactly its `amount_minor` in its
   * own currency and the price shown is its `amount`; without it (a legacy USD draft) `amount` and `currency` apply.
   */
  checkout?: Checkout | null;
  /** The chosen account, for a new request. */
  bankAccountId: number | null;
  /** Names the booking on the result screen; what's missing is left out. */
  context?: Partial<PaymentContext>;
  /**
   * A Royal offline booking (not a supplier draft): after an approval the booking is read from the status endpoint
   * (never confirmed by the client), and a rejected transfer can be replaced by a new one for the same booking.
   */
  offline?: { onReplace: () => void };
  onRefreshRates?: () => void;
  /** Told the booking's state once it's read after an approval, e.g. to show a Result step. */
  onViewChange?: (view: ConfirmationView) => void;
  /** Told the request's status each time it changes, e.g. to open the Result step once a receipt is in. */
  onStatusChange?: (status: TransferStatus) => void;
}) {
  const { t, locale } = useLocale();
  const lang = locale === "ar" ? "ar" : "en";
  // What the customer pays by transfer: the server's checkout currency, or the legacy draft's.
  const currency = checkout?.currency ?? draftCurrency;
  const id = useId();
  const session = useB2BSession();
  const scope = session.status === "active" ? `${session.identity.company.id}:${session.identity.user.id}` : "";
  const record = useRef<TransferRecord | null>(scope ? readTransferRecord(scope, bookingId) : null);
  const [transfer, setTransfer] = useState<Transfer | null>(null);
  const [booking, setBooking] = useState<BookingConfirmation | null>(null);
  const [offlineBooking, setOfflineBooking] = useState<OfflineBooking | null>(null);
  const [failure, setFailure] = useState<Failure | null>(() => (isBankTransferDisabled() ? { kind: "disabled" } : null));
  const [busy, setBusy] = useState<"request" | "submit" | "status" | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const [fileError, setFileError] = useState<"type" | "size" | null>(null);
  const [pollUntil, setPollUntil] = useState(0);
  const [now, setNow] = useState(() => Date.now());
  const pending = useRef(false);
  const signal = useRef<AbortSignal | undefined>(undefined);
  const shownStatus = useRef<TransferStatus | null>(null);
  const [copied, setCopied] = useState<string | null>(null);

  const remember = useCallback((next: TransferRecord | null) => {
    record.current = next;
    writeTransferRecord(scope, bookingId, next);
  }, [scope, bookingId]);

  const show = useCallback((next: Transfer) => {
    setTransfer(next);
    setFailure(null);
    // A new status opens a new polling window; an approval changes the wallet.
    if (shownStatus.current !== next.status) {
      shownStatus.current = next.status;
      setPollUntil(Date.now() + POLL_FOR_MS);
      if (next.status === "approved") announceFinanceChange();
    }
  }, []);

  /** Reads the request and, once approved, the booking's own status. */
  const refresh = useCallback(async () => {
    const token = b2bSession.token();
    const transferId = record.current?.transferId;
    if (!token || !transferId || pending.current || isBankTransferDisabled()) return;
    pending.current = true;
    setBusy("status");
    try {
      const next = await getTransfer(transferId, { token, locale: lang, signal: signal.current });
      if (signal.current?.aborted) return;
      show(next);
      if (next.status === "approved") {
        if (offline) {
          const state = await getOfflineBookingStatus(bookingId, { token, locale: lang, signal: signal.current });
          if (!signal.current?.aborted) setOfflineBooking(state);
        } else {
          const state = await getBookingConfirmation(bookingId, { token, locale: lang, signal: signal.current });
          if (!signal.current?.aborted) setBooking(state);
        }
      }
    } catch (error) {
      if (signal.current?.aborted) return;
      const next = failureOf(error);
      if (next.kind === "disabled") markBankTransferDisabled();
      // Not found is final: stop asking.
      if (next.kind === "not_found" || next.kind === "disabled") setPollUntil(0);
      setFailure(next);
    } finally {
      pending.current = false;
      if (!signal.current?.aborted) setBusy(null);
    }
  }, [bookingId, lang, offline, show]);

  /** Creates the request, or repeats an unanswered one with the same key and payload. */
  const request = useCallback(async () => {
    const token = b2bSession.token();
    if (!token || pending.current || isBankTransferDisabled()) return;
    let current = record.current;
    if (!current) {
      const amountCents = checkout ? checkout.amount_minor : amountToCents(amount);
      const transferCurrency = (checkout?.currency ?? currency ?? "").toUpperCase();
      if (!amountCents || !bankAccountId || (checkout ? !isCheckoutCurrency(transferCurrency) : transferCurrency !== "USD")) { setFailure({ kind: "blocked" }); return; }
      current = { bankAccountId, amountCents, currency: transferCurrency, requestKey: newRequestKey(), transferId: null };
      remember(current);
    }
    pending.current = true;
    setBusy("request");
    setFailure(null);
    try {
      const next = await createTransfer(
        { bank_account_id: current.bankAccountId, booking_id: bookingId, amount_cents: current.amountCents, request_key: current.requestKey, ...(offline || current.currency !== "USD" ? { currency: current.currency } : {}) },
        { token, locale: lang, signal: signal.current },
      );
      if (signal.current?.aborted) return;
      // Instructions for another amount must never be shown.
      if (next.amount_cents !== current.amountCents || next.currency.toUpperCase() !== current.currency) throw new ApiError("invalid_response");
      remember({ ...current, transferId: next.id });
      show(next);
    } catch (error) {
      if (signal.current?.aborted) return;
      let next = failureOf(error);
      if (next.kind === "disabled" || next.kind === "not_found") { markBankTransferDisabled(); next = { kind: "disabled" }; }
      // A refusal can't succeed again as sent; a conflict or an unknown outcome keeps the key.
      if (!isRetryableTransferFailure(next.kind as TransferFailure) && next.kind !== "conflict") remember(null);
      setFailure(next);
    } finally {
      pending.current = false;
      if (!signal.current?.aborted) setBusy(null);
    }
  }, [amount, bankAccountId, bookingId, checkout, currency, lang, offline, remember, show]);

  useEffect(() => {
    const controller = new AbortController();
    signal.current = controller.signal;
    pending.current = false;
    // Deferred so a mount that is immediately undone (React Strict Mode in development) sends nothing.
    const timer = setTimeout(() => { void (record.current?.transferId ? refresh() : request()); }, 0);
    return () => { clearTimeout(timer); controller.abort(); };
    // Once per booking: later reads come from polling, the screen resuming, or the user.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bookingId]);

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);

  const status = transfer?.status ?? null;
  const view = booking ? confirmationView(booking.status, booking.confirmation_state) : null;
  const offlineView = offline && transfer && transfer.status !== "instructions" ? offlineTransferView(transfer as SubmittedTransfer, offlineBooking) : null;
  useEffect(() => { if (view) onViewChange?.(view); }, [view, onViewChange]);
  useEffect(() => { if (status) onStatusChange?.(status); }, [status, onStatusChange]);
  const waitUntil = failure?.retryAt ?? 0;
  const watching = offline
    ? status === "pending" || (status === "approved" && !(offlineView && isOfflineSettled(offlineView)))
    : status === "pending" || (status === "approved" && view !== "confirmed" && view !== "failed");
  const polling = watching && now < pollUntil;
  useEffect(() => {
    if (!polling) return;
    const timer = setInterval(() => { if (!document.hidden && Date.now() >= waitUntil) void refresh(); }, status === "approved" ? POLL_APPROVED_EVERY_MS : POLL_EVERY_MS);
    return () => clearInterval(timer);
  }, [polling, refresh, waitUntil, status]);
  // Coming back to the screen reads once and opens a new polling window.
  useEffect(() => {
    if (!status || status === "rejected") return;
    const resume = () => {
      if (document.hidden || Date.now() < waitUntil) return;
      setPollUntil(Date.now() + POLL_FOR_MS);
      void refresh();
    };
    document.addEventListener("visibilitychange", resume);
    return () => document.removeEventListener("visibilitychange", resume);
  }, [status, refresh, waitUntil]);

  const expiresAt = transfer?.expires_at ? Date.parse(transfer.expires_at) : NaN;
  const expired = failure?.kind === "expired" || (status === "instructions" && now >= expiresAt);
  const wait = waitUntil ? Math.max(0, Math.ceil((waitUntil - now) / 1000)) : 0;
  const retry = () => void (record.current?.transferId ? refresh() : request());
  const bank = parseBankSnapshot(transfer?.bank_snapshot ?? null);
  const shownTotal = checkout?.amount ?? customerTotal;
  const customerPrice = shownTotal ? formatMoney(shownTotal, currency) : null;
  // The USD credited to the wallet on approval, as the server froze it; only worth saying when the transfer isn't in USD.
  const walletCredit = transfer?.wallet_credit_cents && transfer.currency.toUpperCase() !== "USD" ? formatMoney(minorToDecimal(transfer.wallet_credit_cents), "USD") : null;

  function choose(next: File | undefined) {
    const typeOk = !!next && RECEIPT_TYPES.includes(next.type);
    const valid = typeOk && next!.size > 0 && next!.size <= RECEIPT_MAX_BYTES;
    setFile(valid ? next! : null);
    setFileError(!next || valid ? null : typeOk ? "size" : "type");
    setFailure(null);
  }

  // The "copied" mark clears itself.
  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(null), 3000);
    return () => clearTimeout(timer);
  }, [copied]);

  function copy(key: string, value: string) {
    void navigator.clipboard?.writeText(value).then(() => setCopied(key), () => setCopied(null));
  }

  async function send(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const token = b2bSession.token();
    if (!token || pending.current || !transfer || !file || expired) return;
    pending.current = true;
    setBusy("submit");
    setFailure(null);
    try {
      const next = await submitReceipt(transfer.id, file, { token, locale: lang, signal: signal.current });
      if (!signal.current?.aborted) show(next);
    } catch (error) {
      if (signal.current?.aborted) return;
      const next = failureOf(error);
      if (next.kind === "disabled") markBankTransferDisabled();
      setFailure(next);
      // The receipt may have arrived: read the request before offering to send it again.
      if (next.kind === "network" || next.kind === "unavailable" || next.kind === "conflict" || next.kind === "unexpected") {
        try {
          const current = await getTransfer(transfer.id, { token, locale: lang, signal: signal.current });
          if (!signal.current?.aborted && current.status !== "instructions") show(current);
        } catch { /* keep the first failure and everything entered */ }
      }
    } finally {
      pending.current = false;
      if (!signal.current?.aborted) setBusy(null);
    }
  }

  const rows: [string, Text, string | null][] = transfer ? [
    ["reference", ["Reference", "المرجع"], transfer.reference],
    ["bank", ["Bank", "البنك"], bank?.bank_name ?? null],
    ["account-name", ["Account name", "اسم الحساب"], bank?.account_name ?? null],
    ["account-number", ["Account number", "رقم الحساب"], bank?.account_number ?? null],
    ["iban", ["IBAN", "IBAN"], usableIban(bank?.iban ?? null)],
  ] : [];
  const expiresText = Number.isNaN(expiresAt) ? null : new Date(expiresAt).toLocaleString(locale, { dateStyle: "medium", timeStyle: "short" });
  const copiedLabel = rows.find(([key]) => key === copied)?.[1];

  const left = Number.isNaN(expiresAt) ? null : Math.max(0, Math.floor((expiresAt - now) / 1000));
  const clock = left === null ? null : `${left >= 3600 ? `${Math.floor(left / 3600)}:` : ""}${String(Math.floor((left % 3600) / 60)).padStart(2, "0")}:${String(left % 60).padStart(2, "0")}`;
  const submitted = transfer && transfer.status !== "instructions" ? (transfer as Transfer & { status: Exclude<TransferStatus, "instructions"> }) : null;
  const screenContext: PaymentContext = { bookingHref: `/bookings/${encodeURIComponent(bookingId)}`, inCheckout: false, ...context };
  const submitFailed = failure && failure.kind !== "expired" && failure.kind !== "disabled" && status === "instructions";

  return (
    <section className={confirmStyles.panel} aria-labelledby={`${id}-title`} data-bank-transfer={status ?? (failure ? "failed" : "preparing")} aria-busy={!!busy}>
      <div className={styles.panelHead}>
        <span className={styles.methodIcon} aria-hidden="true"><Icon name="building" /></span>
        <h3 id={`${id}-title`}>{t("Bank Transfer", "تحويل بنكي")}</h3>
      </div>

      {!transfer && !failure && (
        <div className={styles.preparing} role="status" data-transfer-preparing>
          <span aria-hidden="true" />
          {t("Preparing the transfer request…", "جارٍ تجهيز طلب التحويل…")}
        </div>
      )}

      {submitted && offline && (
        <OfflinePaymentStatus transfer={submitted} booking={offlineBooking} customerPrice={customerPrice} walletCredit={walletCredit} bookingHref={screenContext.bookingHref} busy={busy === "status"} onRefresh={() => void refresh()} onReplace={offline.onReplace} />
      )}

      {submitted && !offline && (
        <PaymentStatusScreen transfer={submitted} view={view} customerPrice={customerPrice} currency={currency} payment={booking?.payment ?? null} confirmedAt={booking?.confirmed_at ?? null} bookingId={bookingId} context={screenContext} busy={busy === "status"} onRefresh={() => void refresh()} />
      )}

      {transfer && !submitted && (
        <>
          <div className={styles.transferStep}>
            <p className={styles.stepLabel}><span aria-hidden="true">1</span>{t("Transfer to this account", "حوّل إلى هذا الحساب")}</p>
            <p className={styles.stepHelp}>{t("Your booking request has been created. Your hotel reservation is not confirmed yet.", "تم إنشاء طلب حجزك. حجز الفندق لم يتأكد بعد.")}</p>
            <dl className={styles.amount}>
              {customerPrice && <div data-transfer-detail="customer-price"><dt>{t("Customer selling price", "سعر البيع للعميل")}</dt><dd><bdi dir="ltr">{customerPrice}</bdi></dd></div>}
              {walletCredit && <div data-transfer-detail="wallet-credit"><dt>{t("Credited to your wallet (USD)", "يُضاف إلى محفظتك (دولار)")}</dt><dd><bdi dir="ltr">{walletCredit}</bdi></dd></div>}
              {expiresText && (
                <div data-transfer-detail="expires" className={styles.expires}>
                  <dt>{t("Transfer request expires", "ينتهي طلب التحويل في")}</dt>
                  <dd><bdi>{expiresText}</bdi>{clock && !expired && <small>{t("Time left", "المتبقي")}: <time dir="ltr" data-transfer-countdown>{clock}</time></small>}</dd>
                </div>
              )}
            </dl>
            {expiresText && <p className={styles.stepHelp} data-transfer-expiry-note>{t("This deadline belongs to the transfer request. It doesn't hold the room or its price.", "هذا الموعد خاص بطلب التحويل. لا يحجز الغرفة ولا يثبّت السعر.")}</p>}
            <dl className={styles.details}>
              {rows.map(([key, label, value]) => value && (
                <div key={key} data-transfer-detail={key}>
                  <dt>{t(...label)}</dt>
                  <dd>
                    <bdi dir={latinRows.has(key) ? "ltr" : "auto"}>{value}</bdi>
                    {copyRows.has(key) && (
                      <button type="button" className={styles.copy} data-copied={copied === key || undefined} aria-label={copied === key ? t(`${label[0]} copied`, `تم نسخ ${label[1]}`) : t(`Copy ${label[0]}`, `نسخ ${label[1]}`)} onClick={() => copy(key, value)}>
                        <Icon name={copied === key ? "check" : "copy"} aria-hidden="true" />
                        <span aria-hidden="true">{copied === key ? t("Copied", "تم النسخ") : t("Copy", "نسخ")}</span>
                      </button>
                    )}
                  </dd>
                </div>
              ))}
            </dl>
            <p className="sr-only" role="status">{copiedLabel ? t(`${copiedLabel[0]} copied`, `تم نسخ ${copiedLabel[1]}`) : ""}</p>
            {!bank && <p className={confirmStyles.warning} role="alert">{t("The bank details couldn't be read. Don't send a receipt; contact support.", "تعذرت قراءة بيانات البنك. لا ترسل إيصالًا، وتواصل مع الدعم.")}</p>}
          </div>
        </>
      )}

      {expired && (
        <p className={confirmStyles.warning} role="alert" data-transfer-expired>
          {offline ? t("These transfer details have expired. Get new ones to continue.", "انتهت صلاحية بيانات التحويل هذه. احصل على بيانات جديدة للمتابعة.") : t(...failureText.expired)}
          {offline
            ? <button type="button" className="button button--outline" data-replace-transfer onClick={offline.onReplace}>{t("Get new transfer details", "الحصول على بيانات تحويل جديدة")}</button>
            : onRefreshRates
              ? <button type="button" className="button button--outline" onClick={onRefreshRates}>{t("Refresh rates", "تحديث الأسعار")}</button>
              : <Link to="/search">{t("Search again", "ابحث مرة أخرى")}</Link>}
        </p>
      )}

      {status === "instructions" && !expired && bank && (
        <form className={styles.receiptForm} onSubmit={(event) => void send(event)} noValidate>
          <p className={styles.stepLabel}><span aria-hidden="true">2</span>{t("Upload your payment receipt", "ارفع إيصال الدفع")}</p>
          <ReceiptUpload file={file} error={fileError ? t(...fieldText[fileError === "size" ? "receipt_size" : "receipt_type"]) : null} disabled={busy === "submit"} sending={busy === "submit"} onChoose={choose} />
          <div className={`${confirmStyles.actions} ${styles.sendActions}`}>
            <button type="submit" className="button button--primary" disabled={!file || !!busy || wait > 0}>
              {busy === "submit" ? t("Submitting…", "جارٍ الإرسال…") : submitFailed ? t("Try submitting again", "حاول الإرسال مرة أخرى") : t("Submit Payment Receipt", "إرسال إيصال الدفع")}
            </button>
          </div>
        </form>
      )}

      {failure && failure.kind !== "expired" && (
        <p className={confirmStyles.warning} role="alert" data-transfer-failure={failure.kind}>
          {t(...failureText[failure.kind])}
          {failure.fields?.map((field) => <span key={field}> {t(...fieldText[field])}</span>)}
          {wait > 0 && <> {t(`Try again in ${wait} seconds.`, `حاول مرة أخرى بعد ${wait} ثانية.`)}</>}
        </p>
      )}

      <div className={confirmStyles.actions}>
        {!transfer && failure && isRetryableTransferFailure(failure.kind as TransferFailure) && (
          <button type="button" className="button button--primary" disabled={!!busy || wait > 0} onClick={retry}>{t("Try again", "حاول مرة أخرى")}</button>
        )}
      </div>
    </section>
  );
}
