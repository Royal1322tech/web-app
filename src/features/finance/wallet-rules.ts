import { amountToCents } from "./bank-transfer";
import type { Checkout } from "./currency-checkout";

/* Pure wallet rules (no browser or session imports), shared by the payment step and its tests. */
/** A balance older than this is shown as possibly out of date, and is read again right before paying. */
export const WALLET_STALE_AFTER_MS = 2 * 60 * 1000;
export const walletIsStale = (readAt: number, now: number) => now - readAt > WALLET_STALE_AFTER_MS;

/** Actual wallet payments are USD only (confirm contract, API release 2026-11-25). */
export const WALLET_PAYMENT_CURRENCY = "USD";
export const walletSupportsCurrency = (currency: string | null | undefined) => (currency ?? "").toUpperCase() === WALLET_PAYMENT_CURRENCY;

/**
 * What the wallet is charged, in USD cents. With a server `checkout` it is exactly `wallet_amount_minor` (the
 * frozen USD customer selling total, whatever the display currency); nothing is converted here. Without one
 * (a review made before multi-currency) only a USD price qualifies and its customer price is the charge.
 * Null when it can't be known, which also means the wallet can't be offered.
 */
export function walletChargeCents(checkout: Checkout | null, customerPrice: string | null, currency: string | null | undefined): number | null {
  if (checkout) return checkout.wallet_currency === WALLET_PAYMENT_CURRENCY ? checkout.wallet_amount_minor : null;
  return walletSupportsCurrency(currency) ? amountToCents(customerPrice) : null;
}

export type WalletReadiness = "sufficient" | "insufficient" | "zero" | "unknown";

/**
 * Whether the wallet can cover the Customer Selling Price, using integer cents only. "unknown" when the
 * price isn't known (the backend then decides).
 */
export function walletReadiness(availableCents: number, customerPrice: string | null): WalletReadiness {
  return walletReadinessFor(availableCents, amountToCents(customerPrice));
}

/** The same check against an integer USD charge (see walletChargeCents). */
export function walletReadinessFor(availableCents: number, needed: number | null): WalletReadiness {
  if (availableCents <= 0) return "zero";
  if (needed === null) return "unknown";
  return availableCents >= needed ? "sufficient" : "insufficient";
}

