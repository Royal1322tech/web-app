import type { CancellationFailure } from "./b2b-cancellation";

/** Localized wording for every way a cancellation request can fail (shared by the card and the dialog). */
export const cancelFailureText: Record<CancellationFailure | "signed_out", [string, string]> = {
  signed_out: ["Your session has ended. Sign in again.", "انتهت جلستك. سجّل الدخول مرة أخرى."],
  forbidden: ["Your account can't cancel this booking.", "لا يمكن لحسابك إلغاء هذا الحجز."],
  not_found: ["This booking wasn't found for your account.", "لم يُعثر على هذا الحجز لحسابك."],
  conflict: ["These cancellation terms changed. Review the new terms and confirm again.", "تغيّرت شروط الإلغاء. راجع الشروط الجديدة وأكّد مرة أخرى."],
  validation: ["Check the cancellation reason and try again.", "تحقق من سبب الإلغاء وحاول مرة أخرى."],
  rate_limited: ["Too many requests. Wait a moment and try again.", "طلبات كثيرة. انتظر قليلًا ثم حاول مرة أخرى."],
  network: ["We couldn't reach the server. Checking the request's status instead of resending it.", "تعذر الوصول إلى الخادم. نتحقق من حالة الطلب بدلًا من إعادة إرساله."],
  unavailable: ["Cancellation isn't available right now. Please try again later.", "الإلغاء غير متاح حاليًا. يرجى المحاولة لاحقًا."],
};
