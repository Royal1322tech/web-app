import type { IconName } from "@/components/ui/icon";
import { requiredDocument, transportationOptions } from "@/features/transportation-api/options-store";
import type { SubjectType } from "@/features/transportation-api/schemas";
import { bi, type Bi, type FieldDef } from "../types";

/*
 * Labels for the document codes the contract lists. Which of them a country needs, and whether they
 * need an expiry date, comes only from the server options; an unknown code still shows (with its code
 * as words) instead of being dropped.
 */
const catalog: Record<string, [Bi, IconName]> = {
  identity_front: [bi("ID / Passport (Front)", "الهوية / جواز السفر (الوجه)"), "id"],
  identity_back: [bi("ID (Back)", "الهوية (الظهر)"), "id"],
  profile_photo: [bi("Profile Photo", "الصورة الشخصية"), "camera"],
  criminal_record: [bi("Criminal Record Certificate (Fish w Tashbih)", "صحيفة الحالة الجنائية (فيش وتشبيه)"), "shield"],
  commercial_registration: [bi("Commercial Registration (CR)", "السجل التجاري"), "document"],
  representative_identity_front: [bi("Representative ID (Front)", "هوية الممثل (الوجه)"), "id"],
  representative_identity_back: [bi("Representative ID (Back)", "هوية الممثل (الظهر)"), "id"],
  authorization: [bi("Authorization Letter", "خطاب التفويض"), "document"],
  tax_certificate: [bi("Tax Registration Certificate", "شهادة التسجيل الضريبي"), "percent"],
  transportation_license: [bi("Transportation License", "ترخيص النقل"), "shield"],
  company_logo: [bi("Company Logo", "شعار الشركة"), "building"],
  registration_front: [bi("Vehicle Registration (Front)", "رخصة السيارة (الوجه)"), "document"],
  registration_back: [bi("Vehicle Registration (Back)", "رخصة السيارة (الظهر)"), "document"],
  insurance: [bi("Vehicle Insurance", "تأمين السيارة"), "shield"],
  front_photo: [bi("Front View", "منظر أمامي"), "plus"],
  rear_photo: [bi("Back View", "منظر خلفي"), "plus"],
  right_photo: [bi("Right Side", "الجانب الأيمن"), "plus"],
  left_photo: [bi("Left Side", "الجانب الأيسر"), "plus"],
  interior_photo: [bi("Interior", "المقصورة الداخلية"), "plus"],
  luggage_space_photo: [bi("Luggage Space", "مساحة الحقائب"), "luggage"],
  vin_photo: [bi("Chassis / VIN Plate", "لوحة رقم الشاسيه"), "id"],
  proof_of_ownership: [bi("Proof of Ownership", "إثبات الملكية"), "document"],
  inspection_report: [bi("Inspection Report", "تقرير الفحص"), "check"],
  driving_license_front: [bi("Driving License (Front)", "رخصة القيادة (الوجه)"), "id"],
  driving_license_back: [bi("Driving License (Back)", "رخصة القيادة (الظهر)"), "id"],
  medical_fitness: [bi("Medical Fitness Certificate", "شهادة اللياقة الطبية"), "shield"],
};
/** Vehicle photo slots of the approved design, by their document code. */
export const photoSlots: Record<string, string> = { photoFront: "front_photo", photoBack: "rear_photo", photoLeft: "left_photo", photoRight: "right_photo", photoExtra: "interior_photo" };
const photoTypes = new Set(Object.values(photoSlots));
const imageOnly = new Set([...photoTypes, "luggage_space_photo", "vin_photo", "profile_photo", "company_logo"]);

const words = (code: string): Bi => { const text = code.replaceAll("_", " ").replace(/^./, (letter) => letter.toUpperCase()); return bi(text, text); };
export const docLabel = (code: string): Bi => catalog[code]?.[0] ?? words(code);
export const docField = (subject: SubjectType, code: string): string => `${subject}__${code}`;
export const expiryKey = (fieldId: string) => `${fieldId}Expiry`;

const allowed = (subject: SubjectType): string[] => transportationOptions.current()?.allowed_document_types[subject] ?? [];
export const isAllowed = (subject: SubjectType, code: string) => allowed(subject).includes(code);
export const isRequired = (subject: SubjectType, code: string) => Boolean(requiredDocument(transportationOptions.current(), subject, code));
export const needsExpiry = (subject: SubjectType, code: string) => Boolean(requiredDocument(transportationOptions.current(), subject, code)?.requires_expiry_date);

/** Codes the approved design already collects elsewhere (round photos and vehicle photo tiles). */
const placed: Record<SubjectType, string[]> = { partner: ["profile_photo", "company_logo"], vehicle: [...photoTypes], driver: ["profile_photo"] };

/** The server's document list for one subject as file tiles of the existing design. */
export function documentFields(subject: SubjectType, skip: string[] = [], withPlaced = false): FieldDef[] {
  const hidden = new Set([...(withPlaced ? [] : placed[subject]), ...skip]);
  const codes = allowed(subject).filter((code) => !hidden.has(code));
  const required = codes.filter((code) => isRequired(subject, code));
  return [...required, ...codes.filter((code) => !required.includes(code))].map((code): FieldDef => ({
    id: docField(subject, code), type: "file", tile: true, icon: catalog[code]?.[1] ?? "document", label: docLabel(code), sensitive: !imageOnly.has(code),
    optional: !isRequired(subject, code), accept: imageOnly.has(code) ? "images" : "documents", expiry: needsExpiry(subject, code),
  }));
}
/** A photo slot or round photo is shown only when the server accepts that document. */
export const photoVisible = (subject: SubjectType, code: string) => !transportationOptions.current() || isAllowed(subject, code);

/** An owner who drives can reuse identity evidence given for the owner: driver documents also required for the owner are not asked twice. */
export const ownerDriverReused = (): string[] => allowed("driver").filter((code) => isRequired("partner", code));
