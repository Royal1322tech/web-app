import type { Transfer } from "@/features/finance/bank-transfer";
import type { OfflineBooking } from "./api/b2b-offline";

/*
 * Where an offline booking's bank transfer stands, from the two states the backend reports and nothing
 * else: the transfer request (instructions | pending | approved | rejected, plus `confirmation_state`
 * awaiting_royal_confirmation | manual_review | booking_closed once approved) and the booking itself.
 * A receipt is evidence for Royal's finance team, never a payment or a reservation. "Awaiting Royal
 * confirmation" is shown only once the booking's payment_status is "held".
 */
export type OfflineTransferView =
  | "pending" | "rejected" | "reserving" | "awaiting_confirmation" | "manual_review" | "closed" | "hotel_rejected" | "confirmed";

export type SubmittedTransfer = Transfer & { status: Exclude<Transfer["status"], "instructions"> };

export function offlineTransferView(transfer: SubmittedTransfer, booking: OfflineBooking | null): OfflineTransferView {
  if (transfer.status === "pending") return "pending";
  if (transfer.status === "rejected") return "rejected";
  if (booking && (booking.status === "confirmed" || booking.status === "completed" || booking.fulfillment_status === "confirmed")) return "confirmed";
  if (booking && (booking.status === "failed" || booking.fulfillment_status === "rejected")) return "hotel_rejected";
  if (transfer.confirmation_state === "booking_closed" || booking?.status === "cancelled" || booking?.fulfillment_status === "cancelled") return "closed";
  if (transfer.confirmation_state === "manual_review") return "manual_review";
  if (booking?.payment_status === "held") return "awaiting_confirmation";
  return "reserving";
}

/** Nothing more will change without a person acting: polling can stop. */
export const isOfflineSettled = (view: OfflineTransferView) => ["rejected", "closed", "hotel_rejected", "confirmed"].includes(view);

export type StageState = "done" | "current" | "processing" | "upcoming" | "failed";
export const offlineStages = ["request", "receipt", "verification", "hold", "royal", "confirmed"] as const;
export type OfflineStageKey = (typeof offlineStages)[number];

export function offlineStageStates(view: OfflineTransferView): Record<OfflineStageKey, StageState> {
  const states: Record<OfflineStageKey, StageState> = { request: "done", receipt: "done", verification: "upcoming", hold: "upcoming", royal: "upcoming", confirmed: "upcoming" };
  switch (view) {
    case "pending": states.verification = "current"; break;
    case "rejected": states.verification = "failed"; break;
    case "reserving": states.verification = "done"; states.hold = "processing"; break;
    case "awaiting_confirmation": states.verification = "done"; states.hold = "done"; states.royal = "current"; break;
    case "manual_review": states.verification = "done"; states.royal = "current"; break;
    case "closed": states.verification = "done"; states.hold = "failed"; break;
    case "hotel_rejected": states.verification = "done"; states.hold = "done"; states.royal = "failed"; break;
    case "confirmed": return { request: "done", receipt: "done", verification: "done", hold: "done", royal: "done", confirmed: "done" };
  }
  return states;
}
