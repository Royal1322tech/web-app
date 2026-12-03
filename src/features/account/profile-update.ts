import { ApiError } from "@/lib/api/client";
import type { B2BIdentity, ProfileChanges } from "@/features/auth/b2b-auth-api";

/*
 * Rules for PATCH /api/v1/b2b/me (backend release 73b96ae). Only fields that changed are sent. These
 * checks and the role gate are for guidance only: the backend validates and authorizes every request.
 */
export const PROFILE_LIMITS = { name: 255, phone: 30, display_name: 255, employee_count: 2147483647, city: 150, address: 2000 } as const;
const PHONE = /^\+?[0-9][0-9 ()-]*$/;

export const PERSONAL_FIELDS = ["name", "phone"] as const;
export const COMPANY_FIELDS = ["display_name", "employee_count", "city", "address", "preferred_locale"] as const;
export type ProfileField = (typeof PERSONAL_FIELDS)[number] | (typeof COMPANY_FIELDS)[number];
export type ProfileDraft = Record<ProfileField, string>;
export type FieldErrors = Partial<Record<ProfileField, [string, string]>>;

export const canEditCompany = (identity: B2BIdentity) => identity.membership.role === "company_admin";

export function profileDraft({ user, company }: B2BIdentity): ProfileDraft {
  return {
    name: user.name,
    phone: user.phone ?? "",
    display_name: company.displayName ?? "",
    employee_count: company.employeeCount === undefined ? "" : String(company.employeeCount),
    city: company.city ?? "",
    address: company.address ?? "",
    preferred_locale: company.preferredLocale === "ar" || company.preferredLocale === "en" ? company.preferredLocale : "",
  };
}

const tooLong = (max: number): [string, string] => [`Use ${max} characters or fewer.`, `استخدم ${max} حرفًا أو أقل.`];

function validate(field: ProfileField, value: string, before: string): [string, string] | undefined {
  // These can't be sent empty, so removing a stored value is reported rather than silently ignored.
  const cleared = !value && !!before;
  switch (field) {
    case "name":
      if (!value) return ["Enter your name.", "أدخل اسمك."];
      return value.length > PROFILE_LIMITS.name ? tooLong(PROFILE_LIMITS.name) : undefined;
    case "phone":
      if (cleared) return ["The phone number can't be removed here. Enter a number.", "لا يمكن حذف رقم الهاتف هنا. أدخل رقمًا."];
      return value && value !== before && (value.length > PROFILE_LIMITS.phone || value.replace(/\D/g, "").length < 6 || !PHONE.test(value))
        ? ["Enter a valid phone number of up to 30 characters, for example +20 100 123 4567.", "أدخل رقم هاتف صحيحًا حتى 30 حرفًا، مثل ‎+20 100 123 4567."] : undefined;
    case "employee_count":
      return value && (!/^\d+$/.test(value) || Number(value) > PROFILE_LIMITS.employee_count) ? ["Enter a whole number from 0 to 2147483647.", "أدخل عددًا صحيحًا من 0 إلى 2147483647."] : undefined;
    case "city":
    case "address":
      if (cleared) return ["This can't be removed here. Enter a value.", "لا يمكن حذف هذه القيمة هنا. أدخل قيمة."];
      return value.length > PROFILE_LIMITS[field] ? tooLong(PROFILE_LIMITS[field]) : undefined;
    case "display_name":
      return value.length > PROFILE_LIMITS.display_name ? tooLong(PROFILE_LIMITS.display_name) : undefined;
    case "preferred_locale":
      return value && value !== "ar" && value !== "en" ? ["Choose Arabic or English.", "اختر العربية أو الإنجليزية."] : undefined;
  }
}

/** The validated, changed values of `fields` only. `changes` is meaningful when `errors` is empty. */
export function profileChanges(fields: readonly ProfileField[], draft: ProfileDraft, before: ProfileDraft): { changes: ProfileChanges; errors: FieldErrors } {
  const changes: ProfileChanges = {};
  const errors: FieldErrors = {};
  for (const field of fields) {
    const value = draft[field].trim();
    const previous = before[field].trim();
    const error = validate(field, value, previous);
    if (error) { errors[field] = error; continue; }
    if (value === previous) continue;
    if (field === "display_name") changes.display_name = value || null;
    else if (field === "employee_count") { const count = value ? Number(value) : null; if (count !== (previous ? Number(previous) : null)) changes.employee_count = count; }
    else if (field === "preferred_locale") { if (value === "ar" || value === "en") changes.preferred_locale = value; }
    else if (value) changes[field] = value;
  }
  return { changes, errors };
}

const rejected: Record<ProfileField, [string, string]> = {
  name: ["Check your name (up to 255 characters).", "تحقق من اسمك (حتى 255 حرفًا)."],
  phone: ["Check the phone number (up to 30 characters).", "تحقق من رقم الهاتف (حتى 30 حرفًا)."],
  display_name: ["Check the display name (up to 255 characters).", "تحقق من الاسم المعروض (حتى 255 حرفًا)."],
  employee_count: ["Check the number of employees.", "تحقق من عدد الموظفين."],
  city: ["Check the city (up to 150 characters).", "تحقق من المدينة (حتى 150 حرفًا)."],
  address: ["Check the address (up to 2000 characters).", "تحقق من العنوان (حتى 2000 حرف)."],
  preferred_locale: ["Check the preferred language.", "تحقق من اللغة المفضلة."],
};

/** What to show after a failed save: messages for rejected fields, or one general message. */
export function saveFailure(failure: unknown, fields: readonly ProfileField[]): { errors: FieldErrors; message: [string, string] | null } {
  const kind = failure instanceof ApiError ? failure.kind : undefined;
  if (failure instanceof ApiError && kind === "validation") {
    const errors: FieldErrors = {};
    for (const field of fields) if (failure.fieldErrors[field]) errors[field] = rejected[field];
    return { errors, message: Object.keys(errors).length ? null : ["These details weren't accepted. Check them and try again.", "لم يتم قبول هذه البيانات. تحقق منها وحاول مرة أخرى."] };
  }
  const message: [string, string] = kind === "rate_limited" ? ["Too many requests. Please wait a few minutes before trying again.", "طلبات كثيرة. يرجى الانتظار بضع دقائق قبل المحاولة مرة أخرى."]
    : kind === "forbidden" ? ["Your account can't change these details.", "لا يمكن لحسابك تغيير هذه البيانات."]
    : kind === "network" || kind === "timeout" ? ["We couldn't reach the server, so the save wasn't confirmed. Check your connection and try again.", "تعذر الوصول إلى الخادم، لذلك لم يتأكد الحفظ. تحقق من اتصالك وحاول مرة أخرى."]
    // 401 ends the session through the shared API client.
    : ["Your details couldn't be saved. Please try again later.", "تعذر حفظ بياناتك. يرجى المحاولة لاحقًا."];
  return { errors: {}, message };
}
