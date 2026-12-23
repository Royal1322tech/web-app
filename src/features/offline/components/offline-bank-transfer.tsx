import { useId, useState } from "react";
import { useB2BSession } from "@/features/auth/b2b-session";
import confirmStyles from "@/features/bookings/live/booking-confirm.module.css";
import { BankAccountChoice, chosenAccount } from "@/features/finance/bank-account-choice";
import { BankTransferPanel } from "@/features/finance/bank-transfer-panel";
import { readTransferRecord, writeTransferRecord } from "@/features/finance/bank-transfer";
import { minorToDecimal } from "@/features/finance/currency-checkout";
import { useBankAccounts } from "@/features/finance/use-bank-accounts";
import { useLocale } from "@/features/localization/locale-provider";
import styles from "./offline.module.css";

/**
 * The bank transfer for one offline booking, reusing the existing bank-transfer screens: choose the account,
 * get the instructions (a stable key, so a retry repeats the same request), send the receipt, then follow
 * Royal's review and the booking's own state. A transfer for an offline booking is in USD, the booking's
 * own currency: the amount is the booking's total as the backend priced it, never converted here.
 * It is a sandbox feature, so the screen says that no real money is to be sent.
 */
export function OfflineBankTransfer({ bookingId, totalMinor, hotelName, bookingNo }: { bookingId: string; totalMinor: number; hotelName?: string | null; bookingNo?: string | null }) {
  const { t, locale } = useLocale();
  const id = useId();
  const session = useB2BSession();
  const scope = session.status === "active" ? `${session.identity.company.id}:${session.identity.user.id}` : "";
  // A transfer already requested for this booking (kept in this browser) is resumed without asking again.
  const [started, setStarted] = useState<number | null>(() => (scope ? readTransferRecord(scope, bookingId)?.bankAccountId ?? null : null));
  const [accountId, setAccountId] = useState<number | null>(null);
  const [attempt, setAttempt] = useState(0);
  const accounts = useBankAccounts(started === null, locale === "ar" ? "ar" : "en", "USD");
  const account = chosenAccount(accounts.state, accountId);
  const amount = minorToDecimal(totalMinor);

  function replace() {
    // A new request gets a new key and account choice; the rejected or expired one stays on the server.
    if (scope) writeTransferRecord(scope, bookingId, null);
    setStarted(null);
    setAccountId(null);
    setAttempt((value) => value + 1);
  }

  return (
    <div className={styles.transfer} data-offline-bank-transfer>
      <p className={styles.notice} role="note" data-transfer-sandbox>{t("Bank transfers are being tested. Don't send real money.", "التحويلات البنكية قيد التجربة. لا ترسل أموالًا حقيقية.")}</p>
      {started === null ? (
        <section className={confirmStyles.panel} aria-labelledby={`${id}-title`} data-transfer-start>
          <h3 id={`${id}-title`}>{t("Bank Transfer", "تحويل بنكي")}</h3>
          <p className={confirmStyles.note}>{t("Choose the account you will pay into. The transfer is in US dollars.", "اختر الحساب الذي ستحوّل إليه. التحويل بالدولار الأمريكي.")}</p>
          <BankAccountChoice state={accounts.state} selectedId={accountId} onSelect={setAccountId} onRetry={accounts.retry} name={`${id}-account`} />
          {accounts.state.status === "ready" && (
            <div className={confirmStyles.actions}>
              <button type="button" className="button button--primary" disabled={!account} onClick={() => account && setStarted(account.id)}>{t("Get transfer details", "عرض بيانات التحويل")}</button>
            </div>
          )}
        </section>
      ) : (
        <BankTransferPanel
          key={`${bookingId}:${attempt}`}
          bookingId={bookingId}
          amount={amount}
          customerTotal={amount}
          currency="USD"
          bankAccountId={started}
          offline={{ onReplace: replace }}
          context={{ bookingHref: `/bookings/${encodeURIComponent(bookingId)}`, inCheckout: false, hotelName: hotelName ?? null, bookingNo: bookingNo ?? null }}
        />
      )}
    </div>
  );
}
