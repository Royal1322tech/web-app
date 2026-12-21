import type { BookingPayment, ConfirmationView } from "./b2b-booking-confirm";

/*
 * What the result screens say, derived only from what the backend reported: the booking's confirmation
 * view and its `payment` object. A stage is "done" only when the backend said so; nothing is inferred from
 * elapsed time, and funds are never called held, charged or released from the booking state alone.
 */
export type WalletStageKey = "created" | "wallet" | "supplier" | "confirmed";
export type ResultStageState = "done" | "current" | "processing" | "upcoming" | "failed" | "unknown";
export interface WalletStage { key: WalletStageKey; state: ResultStageState; /** The wallet stage reads "held" only when the payment says held. */ held?: boolean }

const open = (view: ConfirmationView) => view === "processing" || view === "preparing" || view === "wallet_held" || view === "finalizing";

export function walletProgress(view: ConfirmationView, payment: BookingPayment | null | undefined): WalletStage[] {
  const paid = payment?.status === "paid";
  const held = payment?.status === "held";
  let wallet: ResultStageState;
  if (paid || held) wallet = "done";
  // Pay Later takes nothing at confirmation: the wallet stage waits for the explicit payment, whatever the supplier is doing.
  else if (payment?.mode === "pay_later" && payment.status === "unpaid" && view !== "failed") wallet = "upcoming";
  else if (view === "confirmed") wallet = "unknown"; // confirmed, but the backend didn't report the payment: not guessed
  else if (view === "failed") wallet = "failed";
  else if (view === "draft") wallet = "processing"; // the request is on its way
  else wallet = open(view) || view === "manual_review" ? "processing" : "upcoming";

  let supplier: ResultStageState = "upcoming";
  if (view === "confirmed") supplier = "done";
  else if (view === "failed") supplier = "failed";
  else if (open(view)) supplier = "processing";
  else if (view === "manual_review") supplier = "current";

  const confirmed: ResultStageState = view === "confirmed" ? "done" : view === "failed" ? "failed" : "upcoming";
  return [
    { key: "created", state: "done" },
    { key: "wallet", state: wallet, held: held && !paid },
    { key: "supplier", state: supplier },
    { key: "confirmed", state: confirmed },
  ];
}

/** The payment status line, from the backend's payment object only. null when it says nothing. */
export function paymentStatusText(payment: BookingPayment | null | undefined, t: (en: string, ar: string) => string): string | null {
  if (!payment) return null;
  if (payment.under_review) return t("Paused for Royal review", "متوقف لمراجعة رويال");
  switch (payment.status) {
    case "paid": return t("Paid", "مدفوع");
    case "held": return t("Being finalized", "قيد الإنهاء");
    case "unpaid": return t("Not paid yet", "لم يُدفع بعد");
    case "expired": return t("Payment deadline passed", "انتهت مهلة الدفع");
    case "void": return t("Closed", "مغلق");
    default: return null;
  }
}

export type DocumentState = "issued" | "preparing" | "unknown";
/** Voucher and invoice availability exactly as the payment object reports it; without it, nothing is promised. */
export function documentStates(payment: BookingPayment | null | undefined): { voucher: DocumentState; invoice: DocumentState } {
  if (!payment) return { voucher: "unknown", invoice: "unknown" };
  return { voucher: payment.documents.voucher_available ? "issued" : "preparing", invoice: payment.documents.invoice_available ? "issued" : "preparing" };
}
