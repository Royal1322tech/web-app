import { useId, useState } from "react";
import confirmStyles from "@/features/bookings/live/booking-confirm.module.css";
import { useLocale } from "@/features/localization/locale-provider";
import { BankAccountChoice, chosenAccount } from "./bank-account-choice";
import styles from "./bank-transfer.module.css";
import { useBankAccounts } from "./use-bank-accounts";

/** A draft with no transfer request yet (booking page): choose the account, then ask for the details. */
export function BankTransferStart({ amount, currency, onStart }: {
  /** The amount the request would be created for. It's the agency price: never render it. */
  amount: string | null;
  currency: string | null;
  onStart: (bankAccountId: number) => void;
}) {
  const { t, locale } = useLocale();
  const id = useId();
  const payable = !!amount && currency?.toUpperCase() === "USD";
  const accounts = useBankAccounts(payable, locale === "ar" ? "ar" : "en");
  const [accountId, setAccountId] = useState<number | null>(null);
  const account = chosenAccount(accounts.state, accountId);
  return (
    <section className={confirmStyles.panel} aria-labelledby={`${id}-title`} data-transfer-start>
      <h3 id={`${id}-title`}>{t("Bank Transfer — Test", "تحويل بنكي — تجريبي")}</h3>
      <p className={styles.testNotice}>{t("Test only. Don't transfer real money.", "للتجربة فقط. لا تحوّل أموالًا حقيقية.")}</p>
      {payable ? (
        <>
          <BankAccountChoice state={accounts.state} selectedId={accountId} onSelect={setAccountId} onRetry={accounts.retry} name={`${id}-account`} />
          {accounts.state.status === "ready" && (
            <div className={confirmStyles.actions}>
              <button type="button" className="button button--primary" disabled={!account} onClick={() => account && onStart(account.id)}>{t("Get transfer details", "عرض بيانات التحويل")}</button>
            </div>
          )}
        </>
      ) : <p className={confirmStyles.note} data-transfer-blocked>{t("This draft can't be paid from this page. Choose the room again from the hotel's rates, or contact Royal Vacation.", "لا يمكن دفع هذه المسودة من هذه الصفحة. اختر الغرفة مرة أخرى من أسعار الفندق، أو تواصل مع رويال فاكيشن.")}</p>}
    </section>
  );
}
