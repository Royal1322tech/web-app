import { useId, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { Icon } from "@/components/ui/icon";
import { centsToAmount } from "@/features/bookings/live/b2b-cancellation";
import { useLocale } from "@/features/localization/locale-provider";
import { formatMoney } from "@/lib/money";
import { WALLET_PAYMENT_CURRENCY, type WalletBalance, type WalletReadiness } from "./wallet-balance";
import styles from "./payment-methods.module.css";

export type PaymentMethod = "wallet" | "bank_transfer" | "pay_later";

export interface WalletCardState {
  /** The booking's currency. Actual wallet payments are USD only. */
  currency: string;
  supported: boolean;
  balance: WalletBalance;
  /** null until the balance is known. */
  readiness: WalletReadiness | null;
  stale: boolean;
  onRefresh: () => void;
  /** The server's USD wallet charge when the booking isn't in USD (`checkout.wallet_amount_minor`), as a decimal; null otherwise. */
  chargeUsd?: string | null;
}

/** Pay Later, offered only when the price check advertises it. */
export interface PayLaterCardState {
  /** The payment deadline (server time), or null when none was given. */
  deadline: string | null;
  /** The USD wallet charge due at payment, as a decimal; null when unknown. */
  chargeUsd: string | null;
}

/**
 * The two ways to pay, as radio cards. Choosing one only expands its details: nothing is sent, no draft
 * is created. Wallet: the available balance and whether it can cover the booking, never the amount
 * charged (that is the agency price) and never a remaining balance. Bank transfer: the account choice.
 */
export function PaymentMethods({ value, onChange, disabled, wallet, bank, payLater }: {
  value: PaymentMethod | null;
  onChange: (method: PaymentMethod) => void;
  disabled?: boolean;
  wallet: WalletCardState;
  bank: { available: boolean; unavailable: { text: string; currency: boolean } | null; children: ReactNode };
  payLater?: PayLaterCardState | null;
}) {
  const { t } = useLocale();
  const id = useId();
  const name = `${id}-method`;
  return (
    <fieldset className={styles.group} data-payment-methods disabled={disabled}>
      <legend>{t("PAYMENT METHOD", "طريقة الدفع")}</legend>
      <Option
        method="wallet"
        name={name}
        selected={value === "wallet"}
        blocked={!wallet.supported}
        onChange={onChange}
        icon="wallet"
        title={t("Royal Wallet", "محفظة رويال")}
        description={t("Pay directly using your company wallet.", "ادفع مباشرة من محفظة شركتك.")}
      >
        {wallet.supported
          ? <WalletDetails wallet={wallet} onChoose={() => onChange("bank_transfer")} />
          : null}
      </Option>
      {!wallet.supported && (
        <p className={styles.note} data-wallet-unsupported>
          {t(`Royal Wallet payments are in ${WALLET_PAYMENT_CURRENCY} only. This booking is in ${wallet.currency || "another currency"}.`, `الدفع بمحفظة رويال بالدولار الأمريكي (${WALLET_PAYMENT_CURRENCY}) فقط. هذا الحجز بعملة ${wallet.currency || "أخرى"}.`)}
        </p>
      )}
      <Option
        method="bank_transfer"
        name={name}
        selected={value === "bank_transfer"}
        blocked={!bank.available}
        onChange={onChange}
        icon="building"
        title={t("Bank Transfer", "تحويل بنكي")}
        description={t("Transfer to Royal's account and upload the receipt for review.", "حوّل إلى حساب رويال وارفع الإيصال للمراجعة.")}
      >
        {bank.children}
      </Option>
      {payLater && (
        <Option
          method="pay_later"
          name={name}
          selected={value === "pay_later"}
          blocked={false}
          onChange={onChange}
          icon="clock"
          title={t("Pay Later", "ادفع لاحقًا")}
          description={t("Book now and pay from your Royal Wallet afterwards, before the payment deadline.", "احجز الآن وادفع من محفظة رويال لاحقًا قبل انتهاء مهلة الدفع.")}
        >
          <PayLaterDetails payLater={payLater} />
        </Option>
      )}
      {bank.unavailable && <p className={styles.note} data-bank-method-unavailable data-confirm-blocked={bank.unavailable.currency ? "currency" : undefined}>{bank.unavailable.text}</p>}
    </fieldset>
  );
}

function PayLaterDetails({ payLater }: { payLater: PayLaterCardState }) {
  const { t, locale } = useLocale();
  const deadline = payLater.deadline ? new Date(payLater.deadline) : null;
  const deadlineText = deadline && Number.isFinite(deadline.getTime()) ? deadline.toLocaleString(locale, { dateStyle: "medium", timeStyle: "short" }) : null;
  return (
    <div data-pay-later-details>
      <dl className={styles.facts}>
        {deadlineText && <div><dt>{t("Payment deadline", "مهلة الدفع")}</dt><dd><bdi>{deadlineText}</bdi></dd></div>}
        {payLater.chargeUsd && <div><dt>{t("Wallet charge when you pay (USD)", "الخصم من المحفظة عند الدفع (دولار)")}</dt><dd data-pay-later-charge><bdi dir="ltr">{formatMoney(payLater.chargeUsd, WALLET_PAYMENT_CURRENCY)}</bdi></dd></div>}
      </dl>
      <p className={styles.note}>{t("Nothing is taken from your wallet now. The booking is confirmed with the supplier first, then you pay it from the booking page. Pay Later never switches to a bank transfer by itself: if your wallet is short, top it up before the deadline.", "لا يُخصم أي مبلغ من محفظتك الآن. يتأكد الحجز مع المورد أولًا، ثم تدفعه من صفحة الحجز. لا يتحول الدفع لاحقًا إلى تحويل بنكي تلقائيًا: إذا لم يكفِ رصيد محفظتك فاشحنها قبل المهلة.")}</p>
    </div>
  );
}

function Option({ method, name, selected, blocked, onChange, icon, title, description, children }: {
  method: PaymentMethod;
  name: string;
  selected: boolean;
  blocked: boolean;
  onChange: (method: PaymentMethod) => void;
  icon: "wallet" | "building" | "clock";
  title: string;
  description: string;
  children: ReactNode;
}) {
  const id = useId();
  return (
    <div className={styles.option} data-payment-method={method === "wallet" ? "wallet" : method === "pay_later" ? "pay-later" : "bank-transfer"} data-selected={selected || undefined} data-disabled={blocked || undefined}>
      <label className={styles.head} htmlFor={id}>
        <input id={id} type="radio" name={name} value={method} checked={selected} disabled={blocked} onChange={() => onChange(method)} aria-describedby={`${id}-desc`} />
        <span className={styles.icon} aria-hidden="true"><Icon name={icon} /></span>
        <span className={styles.text}>
          <strong>{title}</strong>
          <span id={`${id}-desc`}>{description}</span>
        </span>
        <span className={styles.radio} aria-hidden="true"><Icon name="check" /></span>
      </label>
      {/* Collapsed content stays out of the tab order and the reading order. */}
      <div className={styles.expand} aria-hidden={!selected || undefined} inert={!selected || undefined}>
        <div><div className={styles.body}>{children}</div></div>
      </div>
    </div>
  );
}

const money = (cents: number, currency: string) => <bdi dir="ltr">{formatMoney(centsToAmount(cents) ?? "0.00", currency)}</bdi>;

function WalletDetails({ wallet, onChoose }: { wallet: WalletCardState; onChoose: () => void }) {
  const { t } = useLocale();
  const { balance, readiness } = wallet;
  if (balance.status === "idle" || balance.status === "loading") {
    return <div role="status" aria-live="polite" data-wallet-state="loading"><span className={styles.skeleton} aria-hidden="true" /><p className={styles.note}>{t("Checking your wallet balance…", "جارٍ التحقق من رصيد محفظتك…")}</p></div>;
  }
  if (balance.status === "restricted") {
    return (
      <div data-wallet-state="restricted">
        <p className={styles.note}>{t("Your account can't view the wallet balance. Royal checks it when you pay, and nothing is charged if it isn't enough.", "حسابك لا يستطيع عرض رصيد المحفظة. تتحقق رويال منه عند الدفع، ولا يُخصم أي مبلغ إذا لم يكفِ.")}</p>
        <dl className={styles.facts}>
          <div><dt>{t("Payment currency", "عملة الدفع")}</dt><dd><bdi dir="ltr">{WALLET_PAYMENT_CURRENCY}</bdi></dd></div>
        </dl>
      </div>
    );
  }
  if (balance.status === "error") {
    return (
      <div className={styles.alert} role="alert" data-wallet-state="unavailable">
        <p>{balance.failure === "network"
          ? t("We couldn't reach the server to read your wallet balance.", "تعذر الوصول إلى الخادم لقراءة رصيد محفظتك.")
          : balance.failure === "rate_limited"
            ? t("Too many requests. Wait a moment, then check the wallet again.", "طلبات كثيرة. انتظر لحظة ثم تحقق من المحفظة مرة أخرى.")
            : t("The wallet is temporarily unavailable.", "المحفظة غير متاحة مؤقتًا.")}</p>
        <div className={styles.row}>
          <button type="button" className="button button--outline" onClick={wallet.onRefresh}>{t("Check again", "تحقق مرة أخرى")}</button>
          <button type="button" className="button button--outline" onClick={onChoose}>{t("Use Bank Transfer instead", "استخدم التحويل البنكي بدلًا من ذلك")}</button>
        </div>
      </div>
    );
  }
  const short = readiness === "insufficient" || readiness === "zero";
  const chip = readiness === "zero"
    ? { tone: "bad", icon: "close" as const, text: t("Zero balance", "الرصيد صفر") }
    : readiness === "insufficient"
      ? { tone: "bad", icon: "close" as const, text: t("Insufficient balance", "الرصيد غير كافٍ") }
      : readiness === "sufficient"
        ? { tone: "good", icon: "check" as const, text: t("Sufficient balance", "الرصيد كافٍ") }
        : { tone: "warn", icon: "info" as const, text: t("Checked when you pay", "يُتحقق منه عند الدفع") };
  return (
    <div data-wallet-state={readiness === "zero" ? "zero" : readiness ?? "ready"} data-wallet-stale={wallet.stale || undefined}>
      <dl className={styles.facts}>
        <div><dt>{t("Available balance", "الرصيد المتاح")}</dt><dd className={styles.balance} data-wallet-balance>{money(balance.availableCents, balance.currency)}</dd></div>
        <div><dt>{t("Payment currency", "عملة الدفع")}</dt><dd><bdi dir="ltr">{WALLET_PAYMENT_CURRENCY}</bdi></dd></div>
        {wallet.chargeUsd && <div><dt>{t("Charged to your wallet (USD)", "يُخصم من محفظتك (دولار)")}</dt><dd data-wallet-charge><bdi dir="ltr">{formatMoney(wallet.chargeUsd, WALLET_PAYMENT_CURRENCY)}</bdi></dd></div>}
        <div><dt>{t("Balance status", "حالة الرصيد")}</dt><dd><span className={styles.chip} data-tone={chip.tone} data-wallet-chip={readiness ?? "unknown"}><Icon name={chip.icon} aria-hidden="true" />{chip.text}</span></dd></div>
      </dl>
      {balance.currency !== WALLET_PAYMENT_CURRENCY && <p className={styles.note} data-wallet-currency-mismatch>{t("Your wallet isn't held in USD, so it can't pay this booking.", "محفظتك ليست بالدولار الأمريكي، لذلك لا يمكنها دفع هذا الحجز.")}</p>}
      {wallet.stale && (
        <p className={styles.note} role="status" data-wallet-stale-note>
          {t("This balance may be out of date.", "قد يكون هذا الرصيد قديمًا.")}{" "}
          <button type="button" className="button button--outline" onClick={wallet.onRefresh}>{t("Refresh balance", "تحديث الرصيد")}</button>
        </p>
      )}
      {short && (
        <div className={styles.alert} role="alert" data-wallet-insufficient>
          <p>{readiness === "zero"
            ? t("Your wallet has no available balance, so it can't pay for this booking.", "لا يوجد رصيد متاح في محفظتك، لذلك لا تستطيع دفع هذا الحجز.")
            : t("Your available balance isn't enough for this booking. Top up your wallet, or pay by bank transfer.", "رصيدك المتاح لا يكفي لهذا الحجز. اشحن محفظتك، أو ادفع بالتحويل البنكي.")}</p>
          <div className={styles.row}>
            <Link className="button button--outline" to="/wallet">{t("Top Up Wallet", "شحن المحفظة")}</Link>
            <button type="button" className="button button--outline" onClick={onChoose}>{t("Use Bank Transfer instead", "استخدم التحويل البنكي بدلًا من ذلك")}</button>
          </div>
        </div>
      )}
      <p className={styles.note}>{t("The full Customer Selling Price is paid from your wallet, and Royal confirms the balance again when you pay.", "يُدفع سعر البيع الكامل للعميل من محفظتك، وتتحقق رويال من الرصيد مرة أخرى عند الدفع.")}</p>
    </div>
  );
}
