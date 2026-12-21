import { useCallback, useEffect, useRef, useState } from "react";
import { b2bSession } from "@/features/auth/b2b-session";
import { ApiError } from "@/lib/api/client";
import { WALLET_PAYMENT_CURRENCY, walletChargeCents, walletIsStale, walletReadiness, walletReadinessFor, walletSupportsCurrency } from "./wallet-rules";
import { fetchFinance } from "./b2b-finance";

/*
 * The company wallet balance for the payment step, read from GET /api/v1/b2b/finance (permission
 * payments.view, integer USD cents). Business rule (owner, 2026-12-20): a wallet payment deducts the full
 * Customer Selling Price shown at checkout, so the balance is compared with that price to decide whether
 * the pay button can work. The backend decides the actual debit and checks the balance again when the
 * payment is sent (422 errors.wallet), so a displayed balance never promises that a payment will succeed.
 * Nothing here converts, calculates or simulates a debit, and the agency price is never displayed.
 */
export type WalletBalance =
  | { status: "idle" }
  | { status: "loading" }
  | { status: "ready"; availableCents: number; currency: string; readAt: number }
  /** The account can't read the finance data (no payments.view). The wallet may still be used to pay. */
  | { status: "restricted" }
  | { status: "error"; failure: "network" | "unavailable" | "rate_limited" };

export { WALLET_PAYMENT_CURRENCY, walletChargeCents, walletIsStale, walletReadiness, walletReadinessFor, walletSupportsCurrency };
export type { WalletReadiness } from "./wallet-rules";

async function readBalance(signal?: AbortSignal): Promise<WalletBalance> {
  const token = b2bSession.token();
  if (!token) return { status: "error", failure: "unavailable" };
  try {
    const finance = await fetchFinance({ token, signal });
    return { status: "ready", availableCents: finance.account.wallet_available_cents, currency: finance.account.currency.toUpperCase(), readAt: Date.now() };
  } catch (error) {
    if (error instanceof ApiError) {
      if (error.kind === "forbidden") return { status: "restricted" };
      if (error.kind === "network" || error.kind === "timeout") return { status: "error", failure: "network" };
      if (error.kind === "rate_limited") return { status: "error", failure: "rate_limited" };
    }
    return { status: "error", failure: "unavailable" };
  }
}

/**
 * Reads the wallet balance while `enabled`. `refresh` reads it again and returns what it found, so the
 * pay click can check the balance against the backend's current figure before anything is sent.
 */
export function useWalletBalance(enabled: boolean): { balance: WalletBalance; refresh: () => Promise<WalletBalance> } {
  const [balance, setBalance] = useState<WalletBalance>({ status: "idle" });
  const alive = useRef(true);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);

  const refresh = useCallback(async () => {
    setBalance((current) => (current.status === "ready" ? current : { status: "loading" }));
    const next = await readBalance();
    if (alive.current) setBalance(next);
    return next;
  }, []);

  useEffect(() => {
    if (!enabled) return;
    const controller = new AbortController();
    // Deferred so a mount that is immediately undone (React Strict Mode) sends nothing.
    const timer = setTimeout(() => {
      setBalance({ status: "loading" });
      void readBalance(controller.signal).then((next) => { if (!controller.signal.aborted) setBalance(next); });
    }, 0);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [enabled]);

  return { balance, refresh };
}
