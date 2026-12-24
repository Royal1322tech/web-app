import { ApiError } from "@/lib/api/client";

export type Translate = (en: string, ar: string) => string;
export type IssueKind = "session" | "locked" | "validation" | "rate" | "unavailable" | "connection" | "uncertain" | "failed" | "incomplete" | "policy";
/** What the applicant sees when a step cannot continue. Never raw server objects. */
export interface Issue {
  kind: IssueKind;
  message: string;
  /** Server field errors by API field name. */
  fields: Record<string, string>;
  /** Workflow messages that belong to no single field (completeness, `errors.transportation`). */
  details: string[];
  retryAfter?: number;
}

/** Server wording can name attributes with snake_case; show them as words. */
const plain = (message: string) => message.replace(/\b([a-z]+)((?:_[a-z]+)+)\b/g, (match) => match.replaceAll("_", " "));

/** A lost session or application is never replaced silently: the applicant can start a new application on purpose. */
export const sessionText = (t: Translate, missing = false) => missing
  ? t("This application is no longer available, so it can't be continued. Your answers are still on this page and you can start a new application with them.", "هذا الطلب لم يعد متاحًا، لذلك لا يمكن متابعته. إجاباتك ما زالت في هذه الصفحة ويمكنك بدء طلب جديد بها.")
  : t("Your registration session has ended, so this application can't be continued. Your answers are still on this page and you can start a new application with them.", "انتهت جلسة التسجيل، لذلك لا يمكن متابعة هذا الطلب. إجاباتك ما زالت في هذه الصفحة ويمكنك بدء طلب جديد بها.");

export function issueOf(error: unknown, t: Translate, options: { creating?: boolean } = {}): Issue {
  const empty = { fields: {}, details: [] };
  if (!(error instanceof ApiError)) return { kind: "failed", message: t("Something went wrong. Please try again.", "حدث خطأ ما. حاول مرة أخرى."), ...empty };
  switch (error.kind) {
    case "unauthorized": return { kind: "session", message: sessionText(t), ...empty };
    case "rate_limited": return { kind: "rate", retryAfter: error.retryAfterSeconds, message: error.retryAfterSeconds ? t(`Too many requests. Please wait ${error.retryAfterSeconds} seconds and try again.`, `طلبات كثيرة. انتظر ${error.retryAfterSeconds} ثانية وحاول مرة أخرى.`) : t("Too many requests. Please wait a moment and try again.", "طلبات كثيرة. انتظر قليلًا وحاول مرة أخرى."), ...empty };
    case "unavailable": return { kind: "unavailable", message: t("Registration is currently unavailable. Please try again later.", "التسجيل غير متاح حاليًا. حاول مرة أخرى لاحقًا."), ...empty };
    case "validation": {
      const fields: Record<string, string> = {};
      const details: string[] = [];
      for (const [key, messages] of Object.entries(error.fieldErrors)) {
        const first = messages[0];
        if (!first) continue;
        if (key === "transportation" || key.startsWith("transportation.")) details.push(...messages.map(plain)); else fields[key] = plain(first);
      }
      return { kind: "validation", message: t("Please correct the highlighted fields.", "يرجى تصحيح الحقول المميزة."), fields, details };
    }
    case "network":
    case "timeout":
      return options.creating
        ? { kind: "uncertain", message: t("We couldn't confirm that your application was saved. Check your connection, then try again.", "لم نتمكن من التأكد من حفظ طلبك. تحقق من الاتصال ثم حاول مرة أخرى."), ...empty }
        : { kind: "connection", message: t("We couldn't reach the server. Check your connection and try again.", "تعذر الوصول إلى الخادم. تحقق من الاتصال وحاول مرة أخرى."), ...empty };
    case "server":
      if (error.status === 404) return { kind: "session", message: sessionText(t, true), ...empty };
      if (error.status === 409) return { kind: "locked", message: t("This application can't be changed right now. Refresh to see its latest status.", "لا يمكن تغيير هذا الطلب حاليًا. حدّث الصفحة لمعرفة آخر حالة."), ...empty };
      return { kind: "failed", message: t("Something went wrong. Please try again.", "حدث خطأ ما. حاول مرة أخرى."), ...empty };
    default:
      return { kind: "failed", message: t("Something went wrong. Please try again.", "حدث خطأ ما. حاول مرة أخرى."), ...empty };
  }
}

export const localIssue = (kind: IssueKind, message: string, details: string[] = []): Issue => ({ kind, message, fields: {}, details });
