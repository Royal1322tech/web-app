import { z } from "zod";
import { ApiError, apiDownload, apiRequest } from "@/lib/api/client";

/*
 * Issued booking invoices (backend release 73b96ae). The backend allows only the booking's creator,
 * within their company.
 * - GET /api/v1/b2b/bookings/{booking}/invoice           { data: invoice }
 * - GET /api/v1/b2b/bookings/{booking}/invoice/download  the backend-generated PDF (503: renderer unavailable)
 * Amounts are decimal strings, shown as sent: nothing is added up, recalculated or defaulted to zero.
 * Only the fields below are read, so supplier costs, commission and agency prices never reach the page.
 */
const text = z.string().trim().min(1).nullable().optional().catch(null).transform((value) => value ?? null);
const amount = z.string().regex(/^-?\d+(\.\d+)?$/);
const optionalAmount = amount.nullable().optional().catch(null).transform((value) => value ?? null);
const count = z.number().int().nonnegative().nullable().optional().catch(null).transform((value) => value ?? null);

const itemSchema = z.object({ description: text, amount: optionalAmount });
/*
 * Customer-facing: only the customer's own cancellation charge and refund, when the backend gives them.
 * The invoice reply also carries agency_wallet_refund_* (the agency's wallet credit); those are never read
 * here, so they can't reach the page, print or any copy of it. They belong in Booking Details.
 */
const cancellationSchema = z.object({ status: text, customer_refund_amount: optionalAmount, customer_cancellation_charge: optionalAmount });

const invoiceSchema = z.object({
  invoice_id: z.union([z.string().min(1), z.number()]).transform(String),
  invoice_no: z.string().trim().min(1),
  issued_at: text,
  invoice_status: text,
  booking_id: z.string().min(1),
  booking_no: text,
  booking_status: text,
  company_name: text,
  customer_name: text,
  hotel_name: text,
  check_in: text,
  check_out: text,
  rooms_count: count,
  nights: count,
  currency: z.string().regex(/^[A-Z]{3}$/),
  total: amount,
  // A line with an unreadable amount stays, marked as not provided, so the invoice never looks complete without it.
  items: z.array(z.unknown()).catch([]).transform((items) => items.flatMap((item) => {
    const parsed = itemSchema.safeParse(item);
    return parsed.success && (parsed.data.description || parsed.data.amount) ? [parsed.data] : [];
  })),
  // Present but unreadable must fail the invoice: hiding a cancellation would misstate it.
  cancellation: cancellationSchema.nullable().optional().transform((value) => value ?? null),
});
export type Invoice = z.infer<typeof invoiceSchema>;

export function parseInvoice(value: unknown, bookingId: string): Invoice {
  const { data } = z.object({ data: invoiceSchema }).parse(value);
  if (data.booking_id !== bookingId) throw new Error("Invoice for another booking.");
  return data;
}

type Options = { token: string; signal?: AbortSignal; locale?: "en" | "ar" };
const path = (bookingId: string) => `api/v1/b2b/bookings/${encodeURIComponent(bookingId)}/invoice`;

export const getInvoice = (bookingId: string, options: Options) => apiRequest(path(bookingId), { ...options, parse: (value) => parseInvoice(value, bookingId) });

/** The backend's PDF, accepted only when both its declared type and its first bytes say it is one. */
export async function fetchInvoicePdf(bookingId: string, options: Options): Promise<Blob> {
  const { blob, contentType } = await apiDownload(`${path(bookingId)}/download`, { ...options, accept: "application/pdf" });
  if (!/^application\/pdf\b/i.test(contentType.trim()) || (await blob.slice(0, 5).text()) !== "%PDF-") throw new ApiError("invalid_response", 200);
  return blob;
}

export function invoiceFileName(invoiceNo: string): string {
  const safe = invoiceNo.replace(/[^A-Za-z0-9_-]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 80);
  return `invoice-${safe || "booking"}.pdf`;
}

export function saveBlob(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  document.body.append(link);
  link.click();
  link.remove();
  // Released after the browser has had time to start the save.
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export type InvoiceFailure = "signed_out" | "forbidden" | "not_found" | "conflict" | "rate_limited" | "network" | "unavailable" | "invalid";
export function classifyInvoiceError(error: unknown): InvoiceFailure {
  if (!(error instanceof ApiError)) return "unavailable";
  if (error.kind === "network" || error.kind === "timeout") return "network";
  if (error.kind === "invalid_response") return "invalid";
  if (error.status === 401) return "signed_out";
  if (error.status === 403) return "forbidden";
  if (error.status === 404) return "not_found";
  if (error.status === 409) return "conflict";
  if (error.status === 429) return "rate_limited";
  return "unavailable";
}
export const isRetryableInvoiceFailure = (failure: InvoiceFailure) => !["signed_out", "forbidden", "not_found"].includes(failure);
