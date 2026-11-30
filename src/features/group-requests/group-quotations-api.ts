import { z } from "zod";
import { apiRequest, ApiError } from "@/lib/api/client";
import { isCalendarDay, toLocalDay } from "@/lib/stay-dates";
import type { GroupFormValues } from "./group-request-types";

const endpoint = "api/v1/b2b/group-quotations";
const day = z.string().refine(isCalendarDay);
const summarySchema = z.object({
  id: z.uuid(), request_no: z.string().min(1), status: z.string().min(1),
  destination: z.string(), travel_start_date: day, travel_end_date: day,
  passengers: z.number().int(), rooms_needed: z.number().int(), requested_services: z.string(),
  created_at: z.string().min(1),
});
const detailSchema = summarySchema.extend({
  name: z.string(), email: z.string(), agency_company: z.string(), subject: z.string(),
  message: z.string(), updated_at: z.string().min(1),
});
const pageSchema = z.object({ success: z.literal(true), data: z.object({
  current_page: z.number().int().positive(), data: z.array(summarySchema),
  last_page: z.number().int().positive(), per_page: z.number().int().positive(), total: z.number().int().nonnegative(),
}) });
const createdSchema = z.object({ success: z.literal(true), data: z.object({ id: z.uuid(), request_no: z.string().min(1), status: z.string().min(1) }) });
export type GroupQuotationSummary = z.infer<typeof summarySchema>;
export type GroupQuotationDetail = z.infer<typeof detailSchema>;
export type CreatedGroupQuotation = z.infer<typeof createdSchema>["data"];

export const serviceText = { hotels: "Hotels", transport: "Transportation", both: "Hotels and transportation" } as const;
export function groupQuotationPayload(values: GroupFormValues) {
  return {
    destination: values.destination.trim(), travel_start_date: values.start, travel_end_date: values.end,
    passengers: Number(values.passengers), rooms_needed: Number(values.rooms), requested_services: serviceText[values.service],
    name: values.name.trim(), email: values.email.trim(), agency_company: values.agency.trim(), subject: values.subject.trim(), message: values.message.trim(),
  };
}

/** Matches the documented contract; calendar days never pass through UTC conversion. */
export function groupQuotationFormSchema(t: (en: string, ar: string) => string) {
  const text = (max: number) => z.string().trim().min(1, t("This field is required.", "هذا الحقل مطلوب.")).max(max, t(`Use ${max} characters or fewer.`, `استخدم ${max} حرفًا أو أقل.`));
  const count = (min: number) => z.string().refine(value => /^\d+$/.test(value) && Number(value) >= min && Number(value) <= 10000,
    t(`Enter a whole number from ${min} to 10000.`, `أدخل عددًا صحيحًا من ${min} إلى 10000.`));
  return z.object({
    name: text(255), email: text(255).pipe(z.email(t("Enter a valid email.", "أدخل بريدًا إلكترونيًا صحيحًا."))),
    agency: text(255), subject: text(255), message: text(10000), destination: text(255),
    start: z.string().refine(value => isCalendarDay(value) && value >= toLocalDay(new Date()), t("Choose today or a future date.", "اختر اليوم أو تاريخًا لاحقًا.")),
    end: z.string().refine(isCalendarDay, t("Choose a valid end date.", "اختر تاريخ نهاية صحيحًا.")),
    passengers: count(1), rooms: count(0), service: z.enum(["hotels", "transport", "both"]),
    phone: z.string(), phoneCountry: z.string(),
  }).superRefine((values, context) => {
    if (isCalendarDay(values.end) && values.end < values.start) context.addIssue({ code: "custom", path: ["end"], message: t("Choose an end date on or after departure.", "اختر نهاية لا تسبق تاريخ المغادرة.") });
  });
}

export const groupFieldNames = {
  destination: "destination", travel_start_date: "start", travel_end_date: "end", passengers: "passengers", rooms_needed: "rooms", requested_services: "service",
  name: "name", email: "email", agency_company: "agency", subject: "subject", message: "message",
} as const satisfies Record<string, keyof GroupFormValues>;

export async function createGroupQuotation(values: GroupFormValues, token: string) {
  return (await apiRequest(endpoint, { method: "POST", token, body: groupQuotationPayload(values), parse: value => createdSchema.parse(value) })).data;
}
export async function listGroupQuotations(page: number, token: string, signal?: AbortSignal) {
  return (await apiRequest(`${endpoint}?page=${page}`, { token, signal, parse: value => pageSchema.parse(value) })).data;
}
export async function getGroupQuotation(id: string, token: string, signal?: AbortSignal) {
  if (!z.uuid().safeParse(id).success) throw new ApiError("server", 404);
  return (await apiRequest(`${endpoint}/${encodeURIComponent(id)}`, { token, signal, parse: value => z.object({ success: z.literal(true), data: detailSchema }).parse(value) })).data;
}
export type GroupFailure = "signed_out" | "forbidden" | "not_found" | "validation" | "rate_limited" | "network" | "unavailable";
export function classifyGroupError(error: unknown): GroupFailure {
  if (!(error instanceof ApiError)) return "unavailable";
  if (error.status === 404) return "not_found";
  if (error.kind === "unauthorized") return "signed_out";
  if (error.kind === "forbidden" || error.kind === "validation" || error.kind === "rate_limited") return error.kind;
  if (error.kind === "network" || error.kind === "timeout") return "network";
  return "unavailable";
}
export const groupFailureText: Record<GroupFailure, [string, string]> = {
  signed_out: ["Your session has ended. Sign in again.", "انتهت جلستك. سجّل الدخول مرة أخرى."],
  forbidden: ["Your account doesn't have permission to access group quotations.", "لا يملك حسابك صلاحية الوصول إلى عروض المجموعات."],
  not_found: ["This group request wasn't found.", "لم يتم العثور على طلب المجموعة."],
  validation: ["Check the highlighted fields before submitting again.", "تحقق من الحقول المحددة قبل الإرسال مجددًا."],
  rate_limited: ["Too many requests. Please wait before trying again.", "طلبات كثيرة. يرجى الانتظار قبل المحاولة مرة أخرى."],
  network: ["We couldn't reach the server.", "تعذر الوصول إلى الخادم."],
  unavailable: ["Group requests are unavailable right now.", "طلبات المجموعات غير متاحة حاليًا."],
};
