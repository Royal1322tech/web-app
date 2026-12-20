import { amountToCents } from "./bank-transfer";

/* Pure wallet rules (no browser or session imports), shared by the payment step and its tests. */
/** A balance older than this is shown as possibly out of date, and is read again right before paying. */
export const WALLET_STALE_AFTER_MS = 2 * 60 * 1000;
export const walletIsStale = (readAt: number, now: number) => now - readAt > WALLET_STALE_AFTER_MS;

/** Actual wallet payments are USD only (confirm contract, API release 2026-11-25). */
export const WALLET_PAYMENT_CURRENCY = "USD";
export const walletSupportsCurrency = (currency: string | null | undefined) => (currency ?? "").toUpperCase() === WALLET_PAYMENT_CURRENCY;

export type WalletReadiness = "sufficient" | "insufficient" | "zero" | "unknown";

/**
 * Whether the wallet can cover the Customer Selling Price, using integer cents only. "unknown" when the
 * price isn't known (the backend then decides).
 */
export function walletReadiness(availableCents: number, customerPrice: string | null): WalletReadiness {
  if (availableCents <= 0) return "zero";
  const needed = amountToCents(customerPrice);
  if (needed === null) return "unknown";
  return availableCents >= needed ? "sufficient" : "insufficient";
}

