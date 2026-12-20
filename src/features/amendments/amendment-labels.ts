import type { AmendmentFailure } from "./api/b2b-amendments";

type Text = [string, string];

/** What each amendment status says to the customer. "Approved" is consent only, so it is never worded as done. */
export const statusText: Record<string, { label: Text; help: Text }> = {
  pending: { label: ["Pending review", "قيد الانتظار"], help: ["Royal Vacation hasn't started reviewing this request yet.", "لم تبدأ رويال فاكيشن مراجعة هذا الطلب بعد."] },
  under_review: { label: ["Under review", "قيد المراجعة"], help: ["Royal Vacation is reviewing your request and will send a quotation.", "تراجع رويال فاكيشن طلبك وسترسل عرض سعر."] },
  awaiting_customer_approval: { label: ["Awaiting your decision", "بانتظار قرارك"], help: ["Review the quotation below, then accept or reject it.", "راجع عرض السعر أدناه ثم اقبله أو ارفضه."] },
  approved: { label: ["Awaiting supplier execution", "بانتظار التنفيذ لدى المورد"], help: ["You approved the quotation. The change isn't made yet: Royal Vacation still has to carry it out with the supplier, and nothing has been paid.", "وافقت على عرض السعر. لم يتم التعديل بعد: ما زال على رويال فاكيشن تنفيذه لدى المورد، ولم يتم أي دفع."] },
  rejected: { label: ["Rejected", "مرفوض"], help: ["This request was closed without a change.", "أُغلق هذا الطلب دون أي تعديل."] },
  cancelled: { label: ["Cancelled", "ملغى"], help: ["This request was cancelled.", "تم إلغاء هذا الطلب."] },
};
const humanize = (value: string) => value.replace(/[_-]+/g, " ").replace(/^./, (letter) => letter.toUpperCase());
export const statusLabel = (status: string): Text => statusText[status]?.label ?? [humanize(status), humanize(status)];
export const statusHelp = (status: string): Text | null => statusText[status]?.help ?? null;
export const statusTone = (status: string) => (status === "approved" ? "confirmed" : status === "rejected" || status === "cancelled" ? "failed" : "pending");

/** Active requests accept messages; only these can still be cancelled by the customer. */
export const isActive = (status: string) => ["pending", "under_review", "awaiting_customer_approval", "approved"].includes(status);
export const canCancel = (status: string) => ["pending", "under_review", "awaiting_customer_approval"].includes(status);
export const canDecide = (status: string) => status === "awaiting_customer_approval";

const actionText: Record<string, Text> = {
  created: ["Request submitted", "تم إرسال الطلب"],
  create: ["Request submitted", "تم إرسال الطلب"],
  review: ["Moved to review", "انتقل إلى المراجعة"],
  quote: ["Quotation sent", "تم إرسال عرض السعر"],
  accept: ["Quotation accepted", "تم قبول عرض السعر"],
  reject: ["Quotation rejected", "تم رفض عرض السعر"],
  cancel: ["Request cancelled", "تم إلغاء الطلب"],
  message: ["Message", "رسالة"],
  expire: ["Quotation expired", "انتهت صلاحية عرض السعر"],
  expired: ["Quotation expired", "انتهت صلاحية عرض السعر"],
};
export const actionLabel = (action: string): Text => actionText[action] ?? [humanize(action), humanize(action)];
export const actorLabel = (actor: string | null): Text => actor === "customer" ? ["You", "أنت"] : actor === "admin" ? ["Royal Vacation", "رويال فاكيشن"] : actor === "system" ? ["System", "النظام"] : ["", ""];

export const failureText: Record<AmendmentFailure, Text> = {
  signed_out: ["Your session has ended. Sign in again.", "انتهت جلستك. سجّل الدخول مرة أخرى."],
  forbidden: ["Your account can't view or change booking modification requests.", "لا يمكن لحسابك عرض طلبات تعديل الحجوزات أو تغييرها."],
  not_found: ["This request wasn't found, or isn't available to you.", "لم يُعثر على هذا الطلب أو أنه غير متاح لك."],
  conflict: ["This request has changed. The latest version is shown; check it and try again if it still applies.", "تغيّر هذا الطلب. تظهر أحدث نسخة؛ راجعها وأعد المحاولة إن كان ما زال مناسبًا."],
  validation: ["That wasn't accepted. Check what you entered and try again.", "لم يُقبل ذلك. تحقق مما أدخلته وحاول مرة أخرى."],
  rate_limited: ["Too many requests. Wait a moment, then try again.", "طلبات كثيرة. انتظر قليلًا ثم حاول مرة أخرى."],
  network: ["We couldn't reach the server. Check your connection and try again.", "تعذر الوصول إلى الخادم. تحقق من اتصالك وحاول مرة أخرى."],
  unavailable: ["Modification requests aren't available right now. Please try again later.", "طلبات التعديل غير متاحة حاليًا. يرجى المحاولة لاحقًا."],
};

/** A decimal string for display: grouped thousands, at least two decimals, trailing zeros beyond that dropped. Never converted to a float. */
export function formatAmount(amount: string): string {
  const [whole, fraction = ""] = amount.split(".");
  const trimmed = fraction.replace(/0+$/, "").padEnd(2, "0");
  return `${whole.replace(/\B(?=(\d{3})+(?!\d))/g, ",")}.${trimmed}`;
}

/**
 * A backend timestamp as milliseconds. The backend sends PostgreSQL strings with a UTC offset, such as
 * "2030-12-01 10:00:00+00" or "...+00:00" or "...+0000", which the browser's own parser doesn't all accept.
 * One without any offset is UTC. Unreadable gives NaN.
 */
export function parseInstant(iso: string): number {
  let value = iso.trim().replace(" ", "T");
  if (!value.includes("T")) return Number.NaN;
  value = value.replace(/([+-]\d{2})$/, "$1:00").replace(/([+-]\d{2})(\d{2})$/, "$1:$2");
  if (!/(Z|[+-]\d{2}:\d{2})$/i.test(value)) value += "Z";
  return Date.parse(value);
}

/** A backend UTC instant in the reader's local time. */
export function formatInstant(iso: string | null, lang: "en" | "ar"): string | null {
  if (!iso) return null;
  const time = parseInstant(iso);
  if (Number.isNaN(time)) return null;
  return new Intl.DateTimeFormat(lang === "ar" ? "ar-EG" : "en-GB", { dateStyle: "medium", timeStyle: "short" }).format(new Date(time));
}
export const isPast = (iso: string | null, now: number) => { const time = iso ? parseInstant(iso) : Number.NaN; return Number.isFinite(time) && time <= now; };
