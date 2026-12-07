import { Link } from "react-router-dom";
import { useEffect } from "react";
import { FINANCE_CHANGED_EVENT } from "@/features/bookings/live/b2b-booking-confirm";
import { SystemState } from "@/components/ui/system-state";
import { Workspace } from "@/features/demo/shared";
import { useLocale } from "@/features/localization/locale-provider";
import { LoyaltySummaryCard } from "@/features/loyalty/loyalty-points-page";
import { useB2BResource } from "@/lib/api/use-b2b-resource";
import { formatCalendarDate } from "@/lib/format-date";
import { classifyFinanceError, fetchFinance, formatCents, type Finance, type FinanceEntry, type FinanceFailure } from "./b2b-finance";
import styles from "@/features/customers/customers.module.css";
import finance from "./finance.module.css";
import { Icon, type IconName } from "@/components/ui/icon";

const failureText: Record<FinanceFailure | "signed_out", [string, string]> = {
  signed_out: ["Your session has ended. Sign in again.", "انتهت جلستك. سجّل الدخول مرة أخرى."],
  forbidden: ["Only company administrators can view the wallet and credit.", "يمكن لمسؤولي الشركة فقط عرض المحفظة والائتمان."],
  rate_limited: ["Too many requests. Please wait a moment and try again.", "طلبات كثيرة. يرجى الانتظار قليلًا ثم المحاولة مرة أخرى."],
  network: ["We couldn't reach the server. Check your connection and try again.", "تعذر الوصول إلى الخادم. تحقق من اتصالك وحاول مرة أخرى."],
  unavailable: ["Finance details can't be loaded right now. Please try again later.", "تعذر تحميل البيانات المالية حاليًا. يرجى المحاولة لاحقًا."],
};

/*
 * Entry types the backend writes (rt_b2b_finance_entries): staff operations (wallet_topup, set_credit_limit,
 * credit_settlement, credit_freeze, credit_unfreeze) and booking wallet movements (wallet_booking_capture,
 * wallet_booking_refund). Amounts are positive; the type alone gives the wallet direction. Anything else is
 * shown neutrally with the amount exactly as sent.
 */
type Direction = "in" | "out" | "neutral";
const ENTRY_TYPES: Record<string, { label: [string, string]; icon: IconName; direction: Direction }> = {
  wallet_booking_capture: { label: ["Booking Payment", "دفع حجز"], icon: "calendar", direction: "out" },
  wallet_booking_refund: { label: ["Booking Refund", "استرداد حجز"], icon: "back", direction: "in" },
  wallet_topup: { label: ["Wallet Top-up", "شحن المحفظة"], icon: "plus", direction: "in" },
  credit_settlement: { label: ["Credit Settlement", "تسوية الائتمان"], icon: "check", direction: "neutral" },
  set_credit_limit: { label: ["Credit Limit Updated", "تحديث حد الائتمان"], icon: "tag", direction: "neutral" },
  credit_freeze: { label: ["Credit Paused", "إيقاف الائتمان مؤقتًا"], icon: "lock", direction: "neutral" },
  credit_unfreeze: { label: ["Credit Resumed", "استئناف الائتمان"], icon: "lock", direction: "neutral" },
};
/** A staff-entered payment reference is shown; system keys (booking:…, UUIDs) are not. */
const publicReference = (entry: FinanceEntry) => (entry.type === "wallet_topup" || entry.type === "credit_settlement") && entry.reference
  && !/^booking:/i.test(entry.reference) && !/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i.test(entry.reference) ? entry.reference : null;

function useFinance() {
  const resource = useB2BResource<Finance, FinanceFailure>("finance", (token, signal) => fetchFinance({ token, signal }), classifyFinanceError);
  // A booking confirmation elsewhere in the app can change the wallet: load it again.
  const { retry } = resource;
  useEffect(() => {
    window.addEventListener(FINANCE_CHANGED_EVENT, retry);
    return () => window.removeEventListener(FINANCE_CHANGED_EVENT, retry);
  }, [retry]);
  return resource;
}

function FinanceState({ state, retry }: ReturnType<typeof useFinance>) {
  const { t } = useLocale();
  if (state.status === "loading") return <p className={styles.muted} role="status" data-finance-state="loading">{t("Loading finance details…", "جارٍ تحميل البيانات المالية…")}</p>;
  if (state.status === "error") {
    return (
      <div role="alert" data-finance-state={state.failure}>
        <SystemState title={t("Finance details couldn't be shown", "تعذر عرض البيانات المالية")} description={t(...failureText[state.failure])} onRetry={state.failure === "signed_out" || state.failure === "forbidden" ? undefined : retry} />
      </div>
    );
  }
  return null;
}

function EntriesList({ entries, currency, walletLink = false }: { entries: FinanceEntry[]; currency: string; walletLink?: boolean }) {
  const { t } = useLocale();
  if (!entries.length) {
    return walletLink ? (
      <div data-finance-state="no-entries">
        <SystemState title={t("No transactions yet", "لا توجد معاملات بعد")} description={t("Wallet top-ups, credit changes and settlements will appear here.", "ستظهر هنا عمليات شحن المحفظة وتغييرات الائتمان والتسويات.")}>
          <Link className="button button--outline" to="/wallet">{t("View wallet", "عرض المحفظة")}</Link>
        </SystemState>
      </div>
    ) : <p className={styles.muted} data-finance-state="no-entries">{t("No wallet or credit activity yet.", "لا يوجد نشاط في المحفظة أو الائتمان بعد.")}</p>;
  }
  return (
    <ul className={finance.list} aria-label={t("Wallet and credit activity", "نشاط المحفظة والائتمان")} data-finance-entries>
      {entries.map((entry) => <EntryCard key={entry.id} entry={entry} currency={currency} />)}
    </ul>
  );
}

/** One activity: icon, customer-facing type and date; amount (signed only for a known direction) and the balance after. */
function EntryCard({ entry, currency }: { entry: FinanceEntry; currency: string }) {
  const { t, locale } = useLocale();
  const known = ENTRY_TYPES[entry.type];
  const direction: Direction = known?.direction ?? "neutral";
  const date = entry.created_at && /^\d{4}-\d{2}-\d{2}/.test(entry.created_at) ? formatCalendarDate(entry.created_at.slice(0, 10), locale === "ar" ? "ar" : "en") : null;
  const reference = publicReference(entry);
  const amount = entry.amount_cents === null ? null
    : direction === "neutral" ? formatCents(entry.amount_cents, currency, locale)
    : `${direction === "in" ? "+" : "\u2212"}${formatCents(Math.abs(entry.amount_cents), currency, locale)}`;
  const amountLabel = direction === "in" ? t("Money in", "مبلغ وارد") : direction === "out" ? t("Money out", "مبلغ صادر") : t("Amount", "المبلغ");
  return (
    <li className={finance.entry} data-direction={direction} data-entry-type={entry.type}>
      <span className={finance.icon} aria-hidden="true"><Icon name={known?.icon ?? "tag"} /></span>
      <span className={finance.what}>
        <b>{known ? t(...known.label) : t("Account activity", "نشاط الحساب")}</b>
        <small>{[date, reference ? `${t("Ref.", "المرجع")} ${reference}` : null].filter(Boolean).map((part, index) => <span key={index}>{index > 0 && " · "}<bdi dir={index > 0 ? "ltr" : undefined}>{part}</bdi></span>)}</small>
      </span>
      <span className={finance.money}>
        {amount !== null && <strong data-entry-amount aria-label={`${amountLabel}: ${amount}`}><bdi dir="ltr">{amount}</bdi></strong>}
        {entry.wallet_after_cents !== null && <small data-entry-balance>{t("Balance", "الرصيد")} <bdi dir="ltr">{formatCents(entry.wallet_after_cents, currency, locale)}</bdi></small>}
      </span>
    </li>
  );
}

/** The company's real wallet and credit (API builds). Read-only: no top-up or payment actions. */
export function LiveWalletPage() {
  const { t, locale } = useLocale();
  const finance = useFinance();
  const { state } = finance;
  return (
    <Workspace title={t("Wallet", "المحفظة")} accountNavigation={false}>
      <div className={styles.page} data-live-wallet>
        <FinanceState {...finance} />
        {state.status === "done" && (() => {
          const { account } = state.data;
          const money = (value: number) => formatCents(value, account.currency, locale);
          const metrics: [string, number, string][] = [
            [t("Wallet available", "المتاح في المحفظة"), account.wallet_available_cents, "wallet_available"],
            [t("Held for bookings", "محجوز للحجوزات"), account.wallet_reserved_cents, "wallet_reserved"],
            [t("Credit limit", "حد الائتمان"), account.credit_limit_cents, "credit_limit"],
            [t("Credit used", "الائتمان المستخدم"), account.credit_used_cents, "credit_used"],
            [t("Credit available", "الائتمان المتاح"), account.credit_available_cents, "credit_available"],
            [t("Total available", "الإجمالي المتاح"), account.total_available_cents, "total_available"],
          ];
          return (
            <>
              <div className={styles.metrics}>
                {metrics.map(([label, value, key]) => (
                  <section key={key} className={styles.metric} data-metric={key}><h2>{label}</h2><strong><bdi dir="ltr">{money(value)}</bdi></strong></section>
                ))}
              </div>
              {account.credit_frozen && <p className="field-error" role="status">{t("Credit is currently frozen. Contact Royal Vacation.", "الائتمان مجمّد حاليًا. تواصل مع رويال فاكيشن.")}</p>}
              <section className={styles.card} aria-labelledby="finance-activity">
                <h2 id="finance-activity">{t("Recent activity", "النشاط الأخير")}</h2>
                <EntriesList entries={state.data.entries} currency={account.currency} />
              </section>
              <p className={styles.muted}>{t("Top-ups, credit limits and settlements are handled by Royal Vacation.", "تتولى رويال فاكيشن الشحن وحدود الائتمان والتسويات.")}</p>
            </>
          );
        })()}
        {/* Balances and credit first; loyalty points after them (shown even if finance can't load). */}
        <LoyaltySummaryCard />
      </div>
    </Workspace>
  );
}

/** The company's real wallet and credit entries (API builds). */
export function LiveTransactionsPage() {
  const { t } = useLocale();
  const finance = useFinance();
  return (
    <Workspace title={t("Transactions", "المعاملات")} accountNavigation={false} trail={[{ to: "/wallet", label: t("Wallet", "المحفظة") }]}>
      <div className={styles.page} data-live-transactions>
        <FinanceState {...finance} />
        {finance.state.status === "done" && <EntriesList entries={finance.state.data.entries} currency={finance.state.data.account.currency} walletLink />}
      </div>
    </Workspace>
  );
}
