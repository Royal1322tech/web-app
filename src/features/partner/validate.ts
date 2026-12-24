import { z } from "zod";
import { transportationOptions } from "@/features/transportation-api/options-store";
import type { Errors, FieldDef, FlowData, Item, StepDef, Translate, UploadedFile, Values } from "./types";

/** Used only until the server's limits arrive; the options endpoint decides file types and size. */
export const MAX_FILE_BYTES = 10 * 1024 * 1024;
const fallbackTypes = ["application/pdf", "image/jpeg", "image/png", "image/webp"];
export const acceptedTypes = { documents: fallbackTypes, images: fallbackTypes.filter((type) => type.startsWith("image/")) } as const;
const formatNames: Record<string, string> = { "application/pdf": "PDF", "image/jpeg": "JPG", "image/png": "PNG", "image/webp": "WEBP" };
/** File types, size limit and their wording, from the server's options. */
export function uploadRules(kind: keyof typeof acceptedTypes) {
  const server = transportationOptions.current();
  const all = server?.document_mime_types.length ? server.document_mime_types : fallbackTypes;
  const types = kind === "images" ? all.filter((type) => type.startsWith("image/")) : all;
  const maxBytes = (server?.max_document_kilobytes ?? MAX_FILE_BYTES / 1024) * 1024;
  const names = [...new Set(types.map((type) => formatNames[type] ?? type.split("/")[1]?.toUpperCase() ?? type))];
  const size = Math.max(1, Math.round(maxBytes / 1048576));
  return { types, maxBytes, formats: names.join(", "), size };
}
const isDate = (value: string) => /^\d{4}-\d{2}-\d{2}$/.test(value) && Number.isFinite(Date.parse(value));
/** "Full Name" reads "full name" in a sentence; acronyms such as ID or IBAN keep their capitals. */
const lower = (label: string) => label.replace(/\b[A-Z][a-z]+\b/g, (word) => word.toLowerCase());
const inputs = (fields: FieldDef[]) => fields.filter((field) => field.type !== "heading" && field.type !== "note");

export function fieldError(field: FieldDef, value: string, fileCount: number, values: Values, t: Translate, files: UploadedFile[] = []): string | undefined {
  if (field.type === "file") {
    if (!field.optional && fileCount === 0) return t(`Upload ${lower(field.label.en)}.`, `ارفع ${field.label.ar}.`);
    const failed = files.find((file) => file.status === "failed");
    if (failed) return failed.error ?? t("This file could not be uploaded. Try again or choose another file.", "تعذر رفع هذا الملف. حاول مرة أخرى أو اختر ملفًا آخر.");
    if (files.some((file) => file.status === "uploading")) return t("Wait for the upload to finish.", "انتظر حتى ينتهي الرفع.");
    if (field.expiry && fileCount > 0 && !values[`${field.id}Expiry`]) return t("Enter the expiry date of this document.", "أدخل تاريخ انتهاء هذا المستند.");
    return undefined;
  }
  const text = value.trim();
  if (!text) {
    if (field.optional) return undefined;
    if (field.type === "checkbox") return t("Confirm this to continue.", "أكّد هذا للمتابعة.");
    const name = lower(field.label.en);
    if (["country", "select", "combo", "radio", "checks"].includes(field.type)) return t(`Select ${name}.`, `اختر ${field.label.ar}.`);
    if (field.type === "date") return t(`Choose ${name}.`, `اختر ${field.label.ar}.`);
    return t(`Enter ${name}.`, `أدخل ${field.label.ar}.`);
  }
  if (field.type === "email" && !z.email().safeParse(text).success) return t("Enter a valid email address.", "أدخل بريدًا إلكترونيًا صحيحًا.");
  if (field.type === "phone" && !/^\d{6,14}$/.test(text.replace(/[\s()-]/g, ""))) return t("Enter a valid phone number (6 to 14 digits).", "أدخل رقم هاتف صحيحًا (من 6 إلى 14 رقمًا).");
  if (field.type === "date" && !isDate(text)) return t("Enter a valid date.", "أدخل تاريخًا صحيحًا.");
  if (field.type === "number") {
    const number = Number(text);
    const min = field.min ?? 0;
    if (!Number.isFinite(number) || number < min) return t(`Enter a number of ${min} or more.`, `أدخل رقمًا لا يقل عن ${min}.`);
    if (field.max !== undefined && number > field.max) return t(`Enter a number no more than ${field.max}.`, `أدخل رقمًا لا يزيد على ${field.max}.`);
  }
  return field.check?.(text, values, t);
}

/** Every error of one step, keyed `field` or `list.itemId.field`. */
export function stepErrors(step: StepDef, data: FlowData, t: Translate): Errors {
  const errors: Errors = {};
  for (const field of inputs(step.fields?.(data.values) ?? [])) {
    const found = fieldError(field, data.values[field.id] ?? "", data.files[field.id]?.length ?? 0, data.values, t, data.files[field.id]);
    if (found) errors[field.id] = found;
  }
  for (const list of step.lists?.(data.values) ?? []) {
    const items: Item[] = data.lists[list.key] ?? [];
    if (items.length < (list.min ?? 0)) errors[list.key] = t(`Add at least ${list.min}: ${list.itemName.en}.`, `أضف على الأقل ${list.min}: ${list.itemName.ar}.`);
    for (const item of items) for (const field of inputs(list.fields(item))) {
      const key = `${list.key}.${item.id}.${field.id}`;
      const found = fieldError(field, item[field.id] ?? "", data.files[key]?.length ?? 0, item, t, data.files[key]);
      if (found) errors[key] = found;
    }
  }
  return { ...errors, ...step.validate?.({ data, t }) };
}
