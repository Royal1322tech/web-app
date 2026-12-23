import type { OfflineBooking } from "./api/b2b-offline";

type T = (en: string, ar: string) => string;
type Labels = Record<string, [string, string]>;
const label = (labels: Labels, value: string, t: T) => (labels[value] ? t(...labels[value]) : value);

export const AWAITING: [string, string] = ["Awaiting Royal confirmation", "بانتظار تأكيد رويال"];

/** The one line that says where the request stands. Rejection is status "failed" + fulfilment "rejected". */
export function offlineHeadline(booking: { status: string; fulfillment_status: string | null; cancellation_status?: string | null; payment_status?: string | null }, t: T): string {
  if (booking.status === "cancelled") return t("Cancelled", "ملغى");
  if (booking.status === "failed") return booking.fulfillment_status === "rejected" ? t("Rejected by Royal", "رفضته رويال") : t("Failed", "فشل");
  if (booking.cancellation_status === "pending_admin_approval") return t("Cancellation awaiting Royal review", "الإلغاء بانتظار مراجعة رويال");
  if (booking.status === "pending" && booking.payment_status === "awaiting_transfer") return t("Awaiting bank transfer", "بانتظار التحويل البنكي");
  if (booking.status === "confirmed" || booking.status === "completed") return t("Confirmed by Royal", "أكدته رويال");
  if (booking.fulfillment_status === "under_confirmation") return t("Royal is confirming with the hotel", "رويال تؤكد مع الفندق");
  return booking.status === "pending" ? t(...AWAITING) : booking.status;
}

const statusLabels: Labels = { pending: ["Pending", "قيد الانتظار"], confirmed: ["Confirmed", "مؤكد"], completed: ["Completed", "مكتمل"], failed: ["Failed", "فشل"], cancelled: ["Cancelled", "ملغى"] };
const fulfillmentLabels: Labels = { pending: ["Waiting for Royal", "بانتظار رويال"], under_confirmation: ["Under confirmation", "قيد التأكيد"], confirmed: ["Confirmed", "مؤكد"], rejected: ["Rejected", "مرفوض"], cancelled: ["Cancelled", "ملغى"] };
const paymentLabels: Labels = { awaiting_transfer: ["Awaiting bank transfer", "بانتظار التحويل البنكي"], held: ["Held, not charged", "محجوز ولم يُخصم"], captured: ["Charged", "تم الخصم"], released: ["Hold released", "أُلغي الحجز على المبلغ"] };
const cancellationLabels: Labels = { pending_admin_approval: ["Awaiting Royal review", "بانتظار مراجعة رويال"], approved: ["Approved", "تمت الموافقة"], rejected: ["Rejected", "مرفوض"], completed: ["Completed", "اكتمل"] };
const refundLabels: Labels = { pending_review: ["Under review", "قيد المراجعة"], approved: ["Approved, not yet in the wallet", "تمت الموافقة ولم يصل المحفظة بعد"], completed: ["Returned to the company wallet", "أُعيد إلى محفظة الشركة"], failed: ["Refund failed", "فشل الاسترداد"], not_applicable: ["Not applicable", "لا ينطبق"] };

/** Booking, fulfilment, payment, cancellation and refund are separate states and stay separate. */
export function offlineStates(booking: OfflineBooking, t: T): { id: string; title: string; value: string }[] {
  const none = t("None", "لا يوجد");
  return [
    { id: "booking", title: t("Booking", "الحجز"), value: label(statusLabels, booking.status, t) },
    { id: "fulfillment", title: t("Royal confirmation", "تأكيد رويال"), value: booking.fulfillment_status ? label(fulfillmentLabels, booking.fulfillment_status, t) : t("Not provided", "غير متوفر") },
    { id: "payment", title: t("Payment", "الدفع"), value: booking.payment_status ? label(paymentLabels, booking.payment_status, t) : t("Not provided", "غير متوفر") },
    { id: "cancellation", title: t("Cancellation", "الإلغاء"), value: booking.cancellation_status ? label(cancellationLabels, booking.cancellation_status, t) : none },
    { id: "refund", title: t("Refund", "الاسترداد"), value: booking.refund_status ? label(refundLabels, booking.refund_status, t) : none },
  ];
}
