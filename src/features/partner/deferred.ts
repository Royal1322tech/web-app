import type { FieldDef } from "./types";

/*
 * Answers of the approved registration design that the current Transportation API has nowhere to save.
 * They stay defined (labels, validation, layout) so they can come back when the API supports them, but
 * they are not shown, validated, reviewed or sent, so the form never collects what it cannot store.
 * Bank details and the bank proof are admin-only in the current contract.
 */
export const SHOW_DEFERRED_FIELDS = false;
const bank = ["bankNote", "accountHolder", "bankName", "accountNumber", "iban", "accountCurrency"];
export const deferredIds = {
  owner: ["gender", ...bank],
  vehicle: ["registrationType", "registrationNumber", "insuranceCompany", "policyNumber", "doors", "condition", "description"],
  ownerDriver: ["country", "city"],
  agencyCompany: ["businessType", "description", "website", "vehicleCount", "driverCount", "coverage", "services", ...bank],
  representative: ["repPhoto", "jobTitle", "nationality", "idType", "birthDate", "gender", "repMobile", "repAltPhone", "repEmail", "repCountry", "repCity", "repAddress", "authorization"],
  agencyDriver: ["altPhone"],
} as const;
export const withoutDeferred = (fields: FieldDef[], ids: readonly string[]): FieldDef[] => (SHOW_DEFERRED_FIELDS ? fields : fields.filter((field) => !ids.includes(field.id)));
