import { z } from "zod";
import { ApiError, apiRequest } from "@/lib/api/client";

/*
 * Bank transfer (not live yet) for a booking draft, under /api/v1/b2b/wallet-topups (permission bookings.create).
 * No real money moves. A receipt doesn't add funds or confirm anything: Royal Admin reviews it, and on
 * approval the backend credits the test wallet and continues the booking itself. The client never
 * confirms after approval. There is no receipt download and no replacement.
 *
 * The feature is switched off on staging (2026-12-13): a 403 or 404 before a request exists means
 * "unavailable", and no further call is made in this session. Not yet accepted against a live backend.
 */
const PATH = "api/v1/b2b/wallet-topups";

/** An IBAN worth showing; placeholders the bank record may hold ("non", "-") aren't. */
export function usableIban(value: string | null): string | null {
  return value && /^[A-Z]{2}\d{2}[A-Z0-9]{11,30}$/i.test(value.replace(/\s/g, "")) ? value : null;
}

export const RECEIPT_TYPES = ["image/jpeg", "image/png", "image/webp"];
export const RECEIPT_MAX_BYTES = 5120 * 1024;

const text = z.string().nullable().optional().catch(null).transform((value) => (value?.trim() ? value.trim() : null));

const accountSchema = z.object({
  id: z.number().int().positive(),
  bank_name: z.string().trim().min(1),
  account_name: z.string().trim().min(1),
  account_number: z.string().trim().min(1),
  iban: text,
  // Accounts are per currency (multi-currency checkout). An older reply has neither field: a USD account, active.
  currency: z.string().trim().toUpperCase().optional().catch("USD").transform((value) => value || "USD"),
  is_active: z.boolean().optional().catch(true).transform((value) => value ?? true),
});
export type BankAccount = z.infer<typeof accountSchema>;

/** A plain JSON array; items without the expected shape, inactive accounts and accounts of another currency are dropped. */
export function parseBankAccounts(value: unknown, currency = "USD"): BankAccount[] {
  return z.array(z.unknown()).parse(value).flatMap((item) => {
    const parsed = accountSchema.safeParse(item);
    return parsed.success && parsed.data.is_active && parsed.data.currency === currency.toUpperCase() ? [parsed.data] : [];
  });
}

const snapshotSchema = z.object({ bank_name: text, account_name: text, account_number: text, iban: text });
export type BankSnapshot = z.infer<typeof snapshotSchema>;

/** `bank_snapshot` is a JSON string; anything unreadable is null, never guessed. */
export function parseBankSnapshot(value: string | null): BankSnapshot | null {
  if (!value) return null;
  try {
    const parsed = snapshotSchema.safeParse(JSON.parse(value));
    return parsed.success && parsed.data.account_number ? parsed.data : null;
  } catch {
    return null;
  }
}

export const transferStatuses = ["instructions", "pending", "approved", "rejected"] as const;
export type TransferStatus = (typeof transferStatuses)[number];

const transferSchema = z.object({
  id: z.union([z.string().min(1), z.number().int().positive()]).transform(String),
  reference: z.string().trim().min(1),
  amount_cents: z.number().int().positive(),
  currency: z.string().trim().min(1),
  // The USD the wallet is credited on approval (frozen for a linked draft) and the rate used; shown as the server sent them.
  wallet_credit_cents: z.number().int().positive().nullable().optional().catch(null).transform((value) => value ?? null),
  exchange_rate: z.union([z.string(), z.number()]).nullable().optional().catch(null).transform((value) => (value === null || value === undefined ? null : String(value))),
  bank_snapshot: text,
  status: z.enum(transferStatuses),
  expires_at: text,
  has_receipt: z.boolean().optional().catch(false),
  rejection_reason: text,
  confirmation_state: text,
});
export type Transfer = z.infer<typeof transferSchema>;

/** The request object itself, without a data wrapper. */
export const parseTransfer = (value: unknown): Transfer => transferSchema.parse(value);

type Options = { token: string; signal?: AbortSignal; locale?: "en" | "ar" };

/** The active accounts for one currency (default USD). */
export const listBankAccounts = (options: Options & { currency?: string }) => {
  const { currency = "USD", ...request } = options;
  return apiRequest(`${PATH}/bank-accounts?currency=${encodeURIComponent(currency)}`, { ...request, parse: (value) => parseBankAccounts(value, currency) });
};

/** `amount_cents` is in the transfer's own currency (for a linked draft: exactly the checkout's `amount_minor`). `currency` is left out for USD. */
export function createTransfer(body: { bank_account_id: number; booking_id: string; amount_cents: number; request_key: string; currency?: string }, options: Options) {
  return apiRequest(`${PATH}/instructions`, { method: "POST", body, timeoutMs: 60000, ...options, parse: parseTransfer });
}

/** Multipart; the browser writes the boundary. Sent only from the user's own click. */
export function submitReceipt(id: string, receipt: File, options: Options) {
  const body = new FormData();
  body.set("accept_price", "1");
  body.set("receipt", receipt);
  return apiRequest(`${PATH}/${encodeURIComponent(id)}/submit`, { method: "POST", body, timeoutMs: 90000, ...options, parse: parseTransfer });
}

export const getTransfer = (id: string, options: Options) => apiRequest(`${PATH}/${encodeURIComponent(id)}`, { ...options, parse: parseTransfer });

/** "414.18" → 41418, with integer arithmetic only. Null for anything else, or zero. */
export function amountToCents(amount: string | null): number | null {
  const match = /^(\d{1,12})(?:\.(\d{1,2}))?$/.exec(amount ?? "");
  if (!match) return null;
  const cents = Number(match[1]) * 100 + Number((match[2] ?? "").padEnd(2, "0"));
  return cents > 0 ? cents : null;
}

export function newRequestKey(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return `bt_${Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("")}`;
}

/*
 * What a retry must repeat exactly, kept in this browser per company, user and booking: the key and
 * payload of the request (and its id once known). No bank details, amounts owed to anyone else or tokens.
 */
export interface TransferRecord {
  bankAccountId: number;
  amountCents: number;
  /** The transfer's currency; a record saved before multi-currency is USD. */
  currency: string;
  requestKey: string;
  transferId: string | null;
}
const recordKey = (scope: string, bookingId: string) => `royal-vacation.bank-transfer.v1:${scope}:${bookingId}`;
const recordSchema = z.object({
  bankAccountId: z.number().int().positive(),
  amountCents: z.number().int().positive(),
  currency: z.string().min(3).max(3).optional().catch("USD").transform((value) => value ?? "USD"),
  requestKey: z.string().min(1).max(100),
  transferId: z.string().min(1).nullable(),
});
export function readTransferRecord(scope: string, bookingId: string): TransferRecord | null {
  try {
    const parsed = recordSchema.safeParse(JSON.parse(localStorage.getItem(recordKey(scope, bookingId)) ?? "null"));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}
export function writeTransferRecord(scope: string, bookingId: string, record: TransferRecord | null) {
  try {
    if (record) localStorage.setItem(recordKey(scope, bookingId), JSON.stringify(record));
    else localStorage.removeItem(recordKey(scope, bookingId));
  } catch { /* private mode: retries still reuse the key while the page stays open */ }
}

export type TransferFailure =
  | "signed_out" | "disabled" | "not_found" | "conflict" | "expired" | "validation" | "rate_limited" | "network" | "unavailable" | "unexpected";

export function classifyTransferError(error: unknown): TransferFailure {
  if (!(error instanceof ApiError)) return "unexpected";
  if (error.kind === "network" || error.kind === "timeout") return "network";
  switch (error.status) {
    case 401: return "signed_out";
    case 403: return "disabled";
    case 404: return "not_found";
    case 409: return "conflict";
    case 410: return "expired";
    case 422: return "validation";
    case 429: return "rate_limited";
    default: return (error.status ?? 0) >= 500 ? "unavailable" : "unexpected";
  }
}
/** The outcome isn't known, or the server asked to wait: the same request may be sent again. */
export const isRetryableTransferFailure = (failure: TransferFailure) => ["network", "unavailable", "rate_limited", "unexpected"].includes(failure);
