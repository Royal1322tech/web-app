import { useEffect, useState } from "react";
import { b2bSession } from "@/features/auth/b2b-session";
import { classifyTransferError, listBankAccounts, type BankAccount } from "./bank-transfer";
import { isBankTransferDisabled, markBankTransferDisabled } from "./bank-transfer-availability";

export type BankAccountsState =
  | { status: "idle" }
  | { status: "loading" }
  | { status: "ready"; accounts: BankAccount[] }
  /** Switched off, not allowed, or no account to pay into: nothing more is asked. */
  | { status: "unavailable" }
  | { status: "error" };

/** GET /bank-accounts, only once the test bank transfer is chosen. */
export function useBankAccounts(wanted: boolean, locale: "en" | "ar"): { state: BankAccountsState; retry: () => void } {
  const [result, setResult] = useState<BankAccountsState | null>(null);
  const [attempt, setAttempt] = useState(0);
  const needed = wanted && !result && !isBankTransferDisabled();

  useEffect(() => {
    if (!needed) return;
    const controller = new AbortController();
    // Deferred so a mount that is immediately undone (React Strict Mode in development) sends nothing.
    const timer = setTimeout(() => {
      const token = b2bSession.token();
      if (!token) return;
      listBankAccounts({ token, locale, signal: controller.signal })
        .then((accounts) => { if (!controller.signal.aborted) setResult(accounts.length ? { status: "ready", accounts } : { status: "unavailable" }); })
        .catch((error: unknown) => {
          if (controller.signal.aborted) return;
          const kind = classifyTransferError(error);
          if (kind === "disabled" || kind === "not_found") { markBankTransferDisabled(); setResult({ status: "unavailable" }); }
          else setResult({ status: "error" });
        });
    }, 0);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [needed, locale, attempt]);

  const state: BankAccountsState = isBankTransferDisabled() ? { status: "unavailable" } : result ?? (wanted ? { status: "loading" } : { status: "idle" });
  return { state, retry: () => { setResult(null); setAttempt((value) => value + 1); } };
}
