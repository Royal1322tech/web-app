import type { FieldDef, Values } from "./types";

export const isEgypt = (values: Values) => values.country === "EG";
export const isCompany = (values: Values) => values.ownerType === "company";
/** The owner counts as a driver only as a person who says they will drive. */
export const ownerDrives = (values: Values) => !isCompany(values) && values.drives === "yes";
export const notExpired: FieldDef["check"] = (value, _values, t) => (value >= new Date().toISOString().slice(0, 10) ? undefined : t("This licence has expired. Enter a valid one.", "هذه الرخصة منتهية. أدخل رخصة سارية."));
export const inThePast: FieldDef["check"] = (value, _values, t) => (value < new Date().toISOString().slice(0, 10) ? undefined : t("Enter a date in the past.", "أدخل تاريخًا سابقًا."));
export const idNumberCheck: FieldDef["check"] = (value, _values, t) => (/^[A-Za-z0-9 -]{5,20}$/.test(value) ? undefined : t("Enter 5 to 20 letters or digits.", "أدخل من 5 إلى 20 حرفًا أو رقمًا."));
