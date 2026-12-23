import { z } from "zod";
import type { Errors, FieldDef, FlowData, Item, StepDef, Translate, Values } from "./types";

export const MAX_FILE_BYTES = 10 * 1024 * 1024;
export const acceptedTypes = { documents: ["application/pdf", "image/jpeg", "image/png"], images: ["image/jpeg", "image/png"] } as const;
const isDate = (value: string) => /^\d{4}-\d{2}-\d{2}$/.test(value) && Number.isFinite(Date.parse(value));
/** "Full Name" reads "full name" in a sentence; acronyms such as ID or IBAN keep their capitals. */
const lower = (label: string) => label.replace(/\b[A-Z][a-z]+\b/g, (word) => word.toLowerCase());
const inputs = (fields: FieldDef[]) => fields.filter((field) => field.type !== "heading" && field.type !== "note");

export function fieldError(field: FieldDef, value: string, fileCount: number, values: Values, t: Translate): string | undefined {
  if (field.type === "file") return !field.optional && fileCount === 0 ? t(`Upload ${lower(field.label.en)}.`, `ارفع ${field.label.ar}.`) : undefined;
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
    const found = fieldError(field, data.values[field.id] ?? "", data.files[field.id]?.length ?? 0, data.values, t);
    if (found) errors[field.id] = found;
  }
  for (const list of step.lists?.(data.values) ?? []) {
    const items: Item[] = data.lists[list.key] ?? [];
    if (items.length < (list.min ?? 0)) errors[list.key] = t(`Add at least ${list.min}: ${list.itemName.en}.`, `أضف على الأقل ${list.min}: ${list.itemName.ar}.`);
    for (const item of items) for (const field of inputs(list.fields(item))) {
      const key = `${list.key}.${item.id}.${field.id}`;
      const found = fieldError(field, item[field.id] ?? "", data.files[key]?.length ?? 0, item, t);
      if (found) errors[key] = found;
    }
  }
  return { ...errors, ...step.validate?.({ data, t }) };
}
