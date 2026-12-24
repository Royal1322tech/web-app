import type { IconName } from "@/components/ui/icon";
import { terminalStatuses } from "@/features/transportation-api/schemas";
import { bi, type Bi } from "../types";

/* What each server status means to the applicant. The wording adds nothing the server did not say (no dates, reasons or notes). */
export type Tone = "info" | "warn" | "ok" | "error";
interface Entry { label: Bi; text: Bi; tone: Tone; icon: IconName }
const entries: Record<string, Entry> = {
  draft: { label: bi("Draft", "مسودة"), text: bi("Your application is saved but has not been submitted yet.", "طلبك محفوظ لكنه لم يُرسل بعد."), tone: "info", icon: "document" },
  pending: { label: bi("Pending review", "بانتظار المراجعة"), text: bi("We received your application. It is waiting for review.", "استلمنا طلبك وهو بانتظار المراجعة."), tone: "info", icon: "clock" },
  under_review: { label: bi("Under review", "قيد المراجعة"), text: bi("Our team is reviewing your details and documents.", "يراجع فريقنا بياناتك ومستنداتك."), tone: "info", icon: "clipboard" },
  update_required: { label: bi("Update required", "مطلوب استكمال البيانات"), text: bi("Your application needs some updates. Review it, then send it again.", "يحتاج طلبك إلى بعض التحديثات. راجعه ثم أرسله مرة أخرى."), tone: "warn", icon: "pencil" },
  inspection_scheduled: { label: bi("Inspection scheduled", "تم تحديد موعد المعاينة"), text: bi("An inspection has been scheduled for your application.", "تم تحديد موعد معاينة لطلبك."), tone: "info", icon: "car" },
  inspection_failed: { label: bi("Inspection failed", "المعاينة لم تجتز المراجعة"), text: bi("The inspection did not pass review. Contact support for the next steps.", "لم تجتز المعاينة المراجعة. تواصل مع الدعم لمعرفة الخطوات التالية."), tone: "error", icon: "info" },
  pending_final_approval: { label: bi("Pending final approval", "بانتظار الاعتماد النهائي"), text: bi("Your application is waiting for final approval.", "طلبك بانتظار الاعتماد النهائي."), tone: "info", icon: "shield" },
  approved: { label: bi("Approved", "معتمد"), text: bi("Your application is approved. This does not yet mean your vehicles can receive bookings.", "تم اعتماد طلبك. هذا لا يعني بعد أن سياراتك تستقبل الحجوزات."), tone: "ok", icon: "check" },
  rejected: { label: bi("Rejected", "مرفوض"), text: bi("Your application was not approved. Contact support for more information.", "لم يتم اعتماد طلبك. تواصل مع الدعم لمزيد من المعلومات."), tone: "error", icon: "info" },
  withdrawn: { label: bi("Withdrawn", "مسحوب"), text: bi("This application has been withdrawn.", "تم سحب هذا الطلب."), tone: "warn", icon: "info" },
};
const unknown: Entry = { label: bi("In progress", "قيد المعالجة"), text: bi("Your application is being processed.", "طلبك قيد المعالجة."), tone: "info", icon: "clock" };
export const statusInfo = (status: string): Entry => entries[status] ?? unknown;
export const isTerminal = (status: string) => terminalStatuses.includes(status);

export type StageState = "done" | "next" | "current" | "attention" | "pending";
/** The review stages of the timeline, and where the server status puts the application. */
export function stageStates(status: string, inspection: boolean): { review: StageState; inspection: StageState; approval: StageState; activation: StageState } {
  const base = { review: "pending", inspection: "pending", approval: "pending", activation: "pending" } as const;
  const make = (change: Partial<Record<keyof typeof base, StageState>>) => ({ ...base, ...change }) as ReturnType<typeof stageStates>;
  const skip: Partial<Record<"inspection", StageState>> = inspection ? {} : { inspection: "pending" };
  switch (status) {
    case "pending": return make({ review: "next" });
    case "under_review": return make({ review: "current" });
    case "update_required": return make({ review: "attention" });
    case "inspection_scheduled": return make({ review: "done", inspection: "current" });
    case "inspection_failed": return make({ review: "done", inspection: "attention" });
    case "pending_final_approval": return make({ review: "done", ...(inspection ? { inspection: "done" as const } : skip), approval: "current" });
    case "approved": return make({ review: "done", ...(inspection ? { inspection: "done" as const } : skip), approval: "done" });
    case "rejected": return make({ approval: "attention" });
    case "withdrawn": return make({ review: "attention" });
    default: return base;
  }
}
