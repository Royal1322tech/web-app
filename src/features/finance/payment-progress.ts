import type { ConfirmationView } from "@/features/bookings/live/b2b-booking-confirm";
import type { TransferStatus } from "./bank-transfer";

/*
 * What the payment screen says, derived only from the two states the backend reports: the transfer
 * request's own status (instructions | pending | approved | rejected) and, once approved, the booking's
 * status read from GET /bookings/{id}/status. Nothing is inferred from elapsed time, and a stage is
 * "done" only when the backend has said so. A receipt, an approval or a draft never confirms a booking.
 */

export type StageKey = "draft" | "receipt" | "verification" | "supplier" | "confirmed";
export type StageState = "done" | "current" | "processing" | "upcoming" | "failed";
export type Tone = "pending" | "approved" | "processing" | "confirmed" | "rejected" | "failed" | "attention";

export interface Progress {
  tone: Tone;
  stages: { key: StageKey; state: StageState }[];
}

const order: StageKey[] = ["draft", "receipt", "verification", "supplier", "confirmed"];

export function paymentProgress(status: Exclude<TransferStatus, "instructions">, view: ConfirmationView | null): Progress {
  const states: Record<StageKey, StageState> = { draft: "done", receipt: "done", verification: "upcoming", supplier: "upcoming", confirmed: "upcoming" };
  let tone: Tone = "pending";
  if (status === "pending") {
    states.verification = "current";
  } else if (status === "rejected") {
    states.verification = "failed";
    tone = "rejected";
  } else {
    states.verification = "done";
    tone = "approved";
    if (view === "confirmed") {
      states.supplier = "done";
      states.confirmed = "done";
      tone = "confirmed";
    } else if (view === "failed") {
      states.supplier = "failed";
      tone = "failed";
    } else if (view === "processing" || view === "preparing" || view === "wallet_held" || view === "finalizing") {
      states.supplier = "processing";
      tone = "processing";
    } else if (view === "manual_review") {
      states.supplier = "current";
      tone = "attention";
    }
    // draft, other or unread: the supplier stage stays upcoming: nothing says it has started.
  }
  return { tone, stages: order.map((key) => ({ key, state: states[key] })) };
}

/** Polling goes on only while a backend answer can still change what the customer sees. */
export function isSettled(status: TransferStatus, view: ConfirmationView | null) {
  return status === "rejected" || (status === "approved" && (view === "confirmed" || view === "failed"));
}
