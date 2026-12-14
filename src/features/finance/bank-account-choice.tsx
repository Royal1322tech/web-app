import { Icon } from "@/components/ui/icon";
import { useLocale } from "@/features/localization/locale-provider";
import type { BankAccount } from "./bank-transfer";
import styles from "./bank-transfer.module.css";
import type { BankAccountsState } from "./use-bank-accounts";

/** The chosen account; a single one needs no choosing. */
export function chosenAccount(state: BankAccountsState, selectedId: number | null): BankAccount | undefined {
  const accounts = state.status === "ready" ? state.accounts : [];
  return accounts.find((account) => account.id === selectedId) ?? (accounts.length === 1 ? accounts[0] : undefined);
}

/** Royal's bank accounts to pay into, as GET /bank-accounts gives them, or why there are none to show. */
export function BankAccountChoice({ state, selectedId, onSelect, onRetry, name, disabled }: {
  state: BankAccountsState;
  selectedId: number | null;
  onSelect: (id: number) => void;
  onRetry: () => void;
  /** The radio group's name. */
  name: string;
  disabled?: boolean;
}) {
  const { t } = useLocale();
  if (state.status === "idle") return null;
  if (state.status === "loading") return <p className={styles.state} role="status">{t("Loading bank accounts…", "جارٍ تحميل الحسابات البنكية…")}</p>;
  if (state.status === "unavailable") return <p className={styles.state} role="status" data-bank-unavailable>{t("Bank transfer is currently unavailable", "التحويل البنكي غير متاح حاليًا")}</p>;
  if (state.status === "error") return (
    <div className={styles.state} role="alert" data-bank-error>
      <span>{t("The bank accounts couldn't be loaded.", "تعذر تحميل الحسابات البنكية.")}</span>
      <button type="button" className="button button--outline" onClick={onRetry}>{t("Try again", "حاول مرة أخرى")}</button>
    </div>
  );
  const selected = chosenAccount(state, selectedId);
  return (
    <fieldset className={styles.accounts} disabled={disabled} data-bank-accounts>
      <legend>{t("Pay into", "التحويل إلى")}</legend>
      {state.accounts.map((account) => (
        <label key={account.id} className={styles.account} data-selected={selected?.id === account.id || undefined}>
          <input type="radio" name={name} value={account.id} checked={selected?.id === account.id} onChange={() => onSelect(account.id)} />
          <span className={styles.bankMark} aria-hidden="true"><Icon name="building" /></span>
          <span className={styles.accountText}><strong><bdi>{account.bank_name}</bdi></strong><small><bdi>{account.account_name}</bdi></small></span>
          {selected?.id === account.id && <Icon name="check" aria-hidden="true" className={styles.accountCheck} />}
        </label>
      ))}
    </fieldset>
  );
}
