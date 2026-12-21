import { useRef, useState } from "react";
import { Link } from "react-router-dom";
import { b2bSession } from "@/features/auth/b2b-session";
import { minorToDecimal, type Checkout } from "@/features/finance/currency-checkout";
import { useLocale } from "@/features/localization/locale-provider";
import { formatMoney } from "@/lib/money";
import { announceFinanceChange, classifyPayError, payBooking, type BookingPayment, type PayLaterFailure } from "./b2b-booking-confirm";
import styles from "./booking-detail.module.css";

type Text = [string, string];
const failureText: Record<PayLaterFailure, Text> = {
  signed_out: ["Your session has ended. Sign in again, then check this booking before paying.", "انتهت جلستك. سجّل الدخول مرة أخرى ثم تحقق من هذا الحجز قبل الدفع."],
  insufficient_wallet: ["Your wallet doesn't have enough available balance. Nothing was charged. Top up your wallet, then pay again.", "رصيد محفظتك المتاح لا يكفي. لم يُخصم أي مبلغ. اشحن محفظتك ثم ادفع مرة أخرى."],
  unavailable_now: ["Pay Later isn't available for this booking any more. Nothing was charged. Contact Royal Vacation.", "الدفع لاحقًا لم يعد متاحًا لهذا الحجز. لم يُخصم أي مبلغ. تواصل مع رويال فاكيشن."],
  terms_changed: ["The Pay Later terms changed, so nothing was charged. Contact Royal Vacation.", "تغيّرت شروط الدفع لاحقًا، لذلك لم يُخصم أي مبلغ. تواصل مع رويال فاكيشن."],
  window_expired: ["The payment deadline has passed, so this booking can't be paid. Nothing was charged.", "انتهت مهلة الدفع، لذلك لا يمكن دفع هذا الحجز. لم يُخصم أي مبلغ."],
  not_payable: ["This booking can't be paid now. Its status may have just changed; it is being read again.", "لا يمكن دفع هذا الحجز الآن. ربما تغيّرت حالته للتو، ويُعاد قراءتها."],
  not_found: ["This booking wasn't found in your company.", "لم يُعثر على هذا الحجز في شركتك."],
  rate_limited: ["Too many requests. Wait a moment, then try again. Nothing was charged.", "طلبات كثيرة. انتظر لحظة ثم حاول مرة أخرى. لم يُخصم أي مبلغ."],
  uncertain: ["We couldn't confirm whether the payment went through. Its status is being read again; don't pay twice.", "تعذر التأكد من إتمام الدفع. تتم إعادة قراءة حالته؛ لا تدفع مرتين."],
  unavailable: ["Payment isn't available right now. Try again in a moment.", "الدفع غير متاح حاليًا. حاول مرة أخرى بعد قليل."],
};

/**
 * Pay Later: the explicit payment of a confirmed booking from the Royal Wallet. Shown only while the backend says
 * `can_pay`; the one request is sent by the click, never again on its own (an unclear outcome reads the status
 * instead). The USD charge shown is the server's `wallet_amount_minor`; the backend alone debits.
 */
export function PayLaterAction({ bookingId, payment, checkout, reloading = false, onChanged }: {
  bookingId: string;
  payment: BookingPayment;
  checkout: Checkout | null;
  /** The payment status is being read again: paying waits for it. */
  reloading?: boolean;
  /** Reads the booking's payment status again. */
  onChanged: () => void;
}) {
  const { t, locale } = useLocale();
  const pending = useRef(false);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<PayLaterFailure | null>(null);
  if (!payment.can_pay) return null;
  const deadline = payment.deadline_at ? new Date(payment.deadline_at) : null;
  const deadlineText = deadline && Number.isFinite(deadline.getTime()) ? deadline.toLocaleString(locale, { dateStyle: "medium", timeStyle: "short" }) : null;
  const charge = checkout ? formatMoney(minorToDecimal(checkout.wallet_amount_minor), "USD") : null;

  async function pay() {
    const token = b2bSession.token();
    if (!token || pending.current) return;
    pending.current = true;
    setBusy(true);
    setFailure(null);
    try {
      await payBooking(bookingId, { token, locale: locale === "ar" ? "ar" : "en" });
      announceFinanceChange();
      onChanged();
    } catch (error) {
      const kind = classifyPayError(error);
      setFailure(kind);
      // The outcome may have changed (paid, expired, no longer payable): the status is the truth.
      if (kind === "uncertain" || kind === "not_payable" || kind === "window_expired") onChanged();
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }

  return (
    <div className={styles.payLater} data-pay-later-action aria-busy={busy}>
      <p className={styles.note}>
        {t("This booking is confirmed and waiting for payment.", "هذا الحجز مؤكد وبانتظار الدفع.")}
        {deadlineText && <> {t("Pay before", "ادفع قبل")} <bdi>{deadlineText}</bdi>.</>}
        {charge && <> {t("Your wallet will be charged", "سيُخصم من محفظتك")} <bdi dir="ltr" data-pay-later-charge>{charge}</bdi>.</>}
      </p>
      <button type="button" className="button button--primary" disabled={busy || reloading} onClick={() => void pay()} data-pay-later-button>
        {busy ? t("Paying…", "جارٍ الدفع…") : t("Pay from Royal Wallet", "ادفع من محفظة رويال")}
      </button>
      <div role="alert">
        {failure && (
          <p className={styles.inlineError} data-pay-later-failure={failure}>
            {t(...failureText[failure])}
            {failure === "insufficient_wallet" && <> <Link to="/wallet">{t("Top Up Wallet", "شحن المحفظة")}</Link></>}
          </p>
        )}
      </div>
    </div>
  );
}
