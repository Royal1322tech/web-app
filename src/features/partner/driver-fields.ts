import { options } from "./data";
import { inThePast, notExpired } from "./rules";
import { bi, type FieldDef } from "./types";

/* The driver answers the API asks for, shared by the owner who drives, the owner's other driver and the agency drivers. */
export const gender = (): FieldDef => ({ id: "gender", private: true, type: "radio", optional: true, label: bi("Gender", "النوع"), options: options(["male", "Male", "ذكر"], ["female", "Female", "أنثى"], ["other", "Other", "آخر"], ["prefer_not_to_say", "Prefer not to say", "أفضل عدم الذكر"]) });
export const licenceChoices = options(["private", "Private", "خاصة"], ["commercial", "Commercial", "مهنية"]);
export const languageChoices = options(["ar", "Arabic", "العربية"], ["en", "English", "الإنجليزية"], ["fr", "French", "الفرنسية"], ["de", "German", "الألمانية"], ["es", "Spanish", "الإسبانية"], ["ru", "Russian", "الروسية"], ["it", "Italian", "الإيطالية"], ["other", "Other", "أخرى"]);
/** The driving licence answers: number, type, issuing country, issue date, expiry date, experience and spoken languages. */
export const licenceFields = (prefix: string, expiryId: string): FieldDef[] => [
  { id: `${prefix}Number`, type: "text", icon: "id", label: bi("Driver's License Number", "رقم رخصة القيادة"), sensitive: true, ltr: true, maxLength: 30 },
  { id: `${prefix}Type`, type: "select", icon: "id", label: bi("License Type", "نوع الرخصة"), options: licenceChoices },
  { id: `${prefix}Country`, type: "country", label: bi("License Issuing Country", "دولة إصدار الرخصة") },
  { id: `${prefix}Issue`, type: "date", icon: "calendar", label: bi("License Issue Date", "تاريخ إصدار الرخصة"), sensitive: true, check: inThePast },
  { id: expiryId, icon: "calendar", type: "date", label: bi("License Expiry Date", "تاريخ انتهاء الرخصة"), sensitive: true, check: notExpired },
  { id: `${prefix}Experience`, type: "number", icon: "wheel", label: bi("Years of Driving Experience", "سنوات الخبرة في القيادة"), min: 0, max: 80 },
  { id: `${prefix}Languages`, type: "checks", label: bi("Spoken Languages", "اللغات المتحدث بها"), options: languageChoices },
];
/** Someone to call in an emergency: required for every driver, the owner included. */
export const emergencyFields = (prefix: string): FieldDef[] => [
  { id: `${prefix}EmergencyName`, private: true, icon: "userOutline", type: "text", label: bi("Emergency Contact Name", "اسم جهة الاتصال للطوارئ"), maxLength: 120 },
  { id: `${prefix}EmergencyPhone`, private: true, icon: "phone", type: "phone", label: bi("Emergency Contact Phone", "هاتف جهة الاتصال للطوارئ") },
];

