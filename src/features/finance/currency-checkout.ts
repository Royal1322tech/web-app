import { z } from "zod";

/*
 * Multi-currency checkout (backend docs/currency-checkout/api.md). The display currency is chosen at the
 * rooms search; the server freezes the exchange rate at prebook and returns a `checkout` block:
 *   { currency, amount, amount_minor, wallet_currency: "USD", wallet_amount_minor }
 * `amount` / `amount_minor` is the customer selling total in the selected currency; `wallet_amount_minor` is the
 * USD customer selling total the wallet is charged. Nothing here converts money: every figure comes from the
 * server, and a block that is incomplete or inconsistent is dropped (the screen then falls back to the legacy USD
 * price, or gates the payment), never repaired.
 *
 * No browser or session imports: shared by the payment step, the booking pages and their tests.
 */
export const CHECKOUT_CURRENCIES = ["USD", "EGP", "SAR"] as const;
export type CheckoutCurrency = (typeof CHECKOUT_CURRENCIES)[number];
export const isCheckoutCurrency = (value: unknown): value is CheckoutCurrency => typeof value === "string" && (CHECKOUT_CURRENCIES as readonly string[]).includes(value);

/** "2750.00" → 275000 with integer arithmetic only. Null for anything that isn't a plain two-decimal amount. */
export function decimalToMinor(amount: string): number | null {
  const match = /^(\d{1,12})(?:\.(\d{1,2}))?$/.exec(amount);
  return match ? Number(match[1]) * 100 + Number((match[2] ?? "").padEnd(2, "0")) : null;
}

/** 5500 → "55.00". */
export const minorToDecimal = (minor: number) => `${Math.trunc(minor / 100)}.${String(minor % 100).padStart(2, "0")}`;

const checkoutSchema = z.object({
  currency: z.enum(CHECKOUT_CURRENCIES),
  amount: z.string(),
  amount_minor: z.number().int().positive().max(100_000_000_000),
  wallet_currency: z.literal("USD"),
  wallet_amount_minor: z.number().int().positive().max(100_000_000_000),
}).refine((value) => decimalToMinor(value.amount) === value.amount_minor);
export type Checkout = z.infer<typeof checkoutSchema>;

/** The block as sent, or null when it is absent, malformed or inconsistent. */
export function readCheckout(value: unknown): Checkout | null {
  const parsed = checkoutSchema.safeParse(value);
  return parsed.success ? parsed.data : null;
}

/** Zod field: the optional `checkout` block of a reply, null when it isn't a valid one. */
export const checkoutField = z.unknown().optional().catch(null).transform(readCheckout);

export type PaymentMode = "pay_now" | "pay_later";
export interface PaymentOption { mode: PaymentMode; deadline_at: string | null }

/** The payment options a prebook advertises. Items without a known mode are dropped; a mode is listed once. */
export function readPaymentOptions(value: unknown): PaymentOption[] {
  if (!Array.isArray(value)) return [];
  const seen = new Set<PaymentMode>();
  const options: PaymentOption[] = [];
  for (const item of value) {
    const parsed = z.object({
      mode: z.enum(["pay_now", "pay_later"]),
      deadline_at: z.string().nullable().optional().catch(null).transform((deadline) => deadline ?? null),
    }).safeParse(item);
    if (!parsed.success || seen.has(parsed.data.mode)) continue;
    seen.add(parsed.data.mode);
    options.push(parsed.data);
  }
  return options;
}
export const paymentOptionsField = z.unknown().optional().catch(undefined).transform(readPaymentOptions);

/** Pay Later is offered only when the prebook advertises it with a deadline that hasn't passed. */
export function payLaterOption(options: PaymentOption[], now: number): PaymentOption | null {
  const option = options.find((item) => item.mode === "pay_later");
  if (!option) return null;
  if (option.deadline_at) {
    const deadline = Date.parse(option.deadline_at);
    if (Number.isFinite(deadline) && deadline <= now) return null;
  }
  return option;
}

/** True when two checkout blocks charge the same amounts (used to spot a price that moved between review and draft). */
export const sameCheckout = (a: Checkout | null, b: Checkout | null) =>
  !!a && !!b && a.currency === b.currency && a.amount_minor === b.amount_minor && a.wallet_amount_minor === b.wallet_amount_minor;
