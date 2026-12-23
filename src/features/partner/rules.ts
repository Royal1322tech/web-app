import type { FieldDef, Values } from "./types";

export const isEgypt = (values: Values) => values.country === "EG";
/** The owner is the driver only when they say they will drive. */
export const ownerDrives = (values: Values) => values.drives === "yes";
/** Another driver is assigned only when the owner says so. */
export const assignsDriver = (values: Values) => values.drives === "no";
export const notExpired: FieldDef["check"] = (value, _values, t) => (value >= new Date().toISOString().slice(0, 10) ? undefined : t("This licence has expired. Enter a valid one.", "هذه الرخصة منتهية. أدخل رخصة سارية."));
export const inThePast: FieldDef["check"] = (value, _values, t) => (value < new Date().toISOString().slice(0, 10) ? undefined : t("Enter a date in the past.", "أدخل تاريخًا سابقًا."));
export const idNumberCheck: FieldDef["check"] = (value, _values, t) => (/^[A-Za-z0-9 -]{5,20}$/.test(value) ? undefined : t("Enter 5 to 20 letters or digits.", "أدخل من 5 إلى 20 حرفًا أو رقمًا."));
