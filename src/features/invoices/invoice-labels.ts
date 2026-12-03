import type { InvoiceFailure } from "./b2b-invoice";

type Text = [string, string];

export const loadFailureText: Record<InvoiceFailure, { title: Text; text: Text }> = {
  signed_out: { title: ["Your session has ended", "انتهت جلستك"], text: ["Sign in again to see this invoice.", "سجّل الدخول مرة أخرى لعرض هذه الفاتورة."] },
  forbidden: { title: ["You can't view this invoice", "لا يمكنك عرض هذه الفاتورة"], text: ["Only the person who created the booking can view its invoice.", "لا يمكن عرض الفاتورة إلا لمن أنشأ الحجز."] },
  not_found: { title: ["Invoice not available", "الفاتورة غير متاحة"], text: ["No invoice has been issued for this booking, or it isn't available to your account.", "لم تصدر فاتورة لهذا الحجز، أو أنها غير متاحة لحسابك."] },
  conflict: { title: ["Invoice not ready", "الفاتورة غير جاهزة"], text: ["The invoice can't be provided in the booking's current state. Try again shortly.", "لا يمكن تقديم الفاتورة في حالة الحجز الحالية. حاول مرة أخرى بعد قليل."] },
  rate_limited: { title: ["Too many requests", "طلبات كثيرة"], text: ["Please wait a moment and try again.", "يرجى الانتظار قليلًا ثم المحاولة مرة أخرى."] },
  network: { title: ["Can't reach the server", "تعذر الوصول إلى الخادم"], text: ["Check your connection and try again.", "تحقق من اتصالك وحاول مرة أخرى."] },
  unavailable: { title: ["Invoice couldn't be loaded", "تعذر تحميل الفاتورة"], text: ["Please try again later.", "يرجى المحاولة لاحقًا."] },
  invalid: { title: ["Invoice can't be displayed", "تعذر عرض الفاتورة"], text: ["The invoice reply couldn't be read. Please try again later.", "تعذرت قراءة رد الفاتورة. يرجى المحاولة لاحقًا."] },
};

export const downloadFailureText: Record<InvoiceFailure, Text> = {
  signed_out: ["Your session has ended. Sign in again to download.", "انتهت جلستك. سجّل الدخول مرة أخرى للتنزيل."],
  forbidden: ["Only the person who created the booking can download its invoice.", "لا يمكن تنزيل الفاتورة إلا لمن أنشأ الحجز."],
  not_found: ["The PDF for this invoice isn't available.", "ملف PDF لهذه الفاتورة غير متاح."],
  conflict: ["The PDF can't be provided in the booking's current state. Try again shortly.", "لا يمكن تقديم ملف PDF في حالة الحجز الحالية. حاول مرة أخرى بعد قليل."],
  rate_limited: ["Too many requests. Please wait a moment and try again.", "طلبات كثيرة. يرجى الانتظار قليلًا ثم المحاولة مرة أخرى."],
  network: ["The download didn't complete. Check your connection and try again.", "لم يكتمل التنزيل. تحقق من اتصالك وحاول مرة أخرى."],
  unavailable: ["PDF generation is unavailable right now. You can still print this invoice, or try again later.", "إنشاء ملف PDF غير متاح حاليًا. يمكنك طباعة الفاتورة أو المحاولة لاحقًا."],
  invalid: ["The file received wasn't a valid PDF, so nothing was saved. Please try again later.", "الملف المستلم ليس ملف PDF صالحًا، لذلك لم يُحفظ شيء. يرجى المحاولة لاحقًا."],
};

export function invoiceStatusLabel(value: string, t: (en: string, ar: string) => string): string {
  const known: Record<string, Text> = {
    issued: ["Issued", "صادرة"], paid: ["Paid", "مدفوعة"], cancelled: ["Cancelled", "ملغاة"], void: ["Void", "لاغية"],
  };
  return known[value] ? t(...known[value]) : value.replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase());
}
