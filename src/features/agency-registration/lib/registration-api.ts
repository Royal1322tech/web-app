import { z } from "zod";
import { apiRequest } from "@/lib/api/client";
import { countries } from "../data/countries";
import { cityLabel } from "../data/locations";
import type { RegistrationValues } from "../schemas/registration.schema";
import { contactPhone } from "./phone";

/** Backend rule: at least 12 characters with lower and upper case letters, a digit and a symbol. */
export const passwordRules = [
  { test: (value: string) => value.length >= 12, en: "At least 12 characters", ar: "12 حرفًا على الأقل" },
  { test: (value: string) => /[a-z]/.test(value), en: "A lowercase letter", ar: "حرف صغير" },
  { test: (value: string) => /[A-Z]/.test(value), en: "An uppercase letter", ar: "حرف كبير" },
  { test: (value: string) => /[0-9]/.test(value), en: "A number", ar: "رقم" },
  { test: (value: string) => /[^A-Za-z0-9]/.test(value), en: "A symbol", ar: "رمز" },
] as const;

const responseSchema = z.object({ company_id: z.uuid(), status: z.string(), documents_saved: z.number().int() });

export interface RegistrationResult {
  companyId: string;
  status: string;
}

const countryName = (code: string) => countries.find((country) => country.value === code)?.label ?? code;

export async function submitRegistration(values: RegistrationValues, password: string): Promise<RegistrationResult> {
  const { company, contact, documents } = values;
  const body = new FormData();
  body.append("registration_documents_required", "1");
  const fields = {
    legal_name: company.name.trim(),
    business_type: documents.businessType,
    registration_no: company.registrationNumber.trim(),
    country_code: company.country,
    city: cityLabel(company.country, company.city),
    address: company.address.trim(),
    employee_count: Number(company.employeeCount),
    contact_name: contact.fullName.trim(),
    contact_email: contact.email.trim(),
    contact_phone: contactPhone(contact)?.number ?? `${contact.callingCode}${contact.phone}`.replace(/\s+/g, ""),
    contact_nationality: countryName(contact.nationality),
    contact_id_number: contact.idNumber.trim(),
    password,
    password_confirmation: password,
  };
  for (const [field, value] of Object.entries(fields)) body.append(field, String(value));

  const attachments = {
    company_logo: company.logo,
    contact_id_document: contact.idDocument,
    commercial_registration: documents.commercialRegistration,
    tourism_license: documents.businessType === "travel_agency" ? documents.tourismLicence : null,
    tax_certificate: documents.taxCertificate,
  };
  for (const [field, file] of Object.entries(attachments)) {
    if (file) body.append(field, file);
  }

  const data = await apiRequest("api/v1/b2b/auth/register", {
    method: "POST",
    body,
    timeoutMs: 120_000,
    parse: (value) => {
      const result = responseSchema.parse(value);
      const required = documents.businessType === "travel_agency" ? 5 : 4;
      if (result.documents_saved !== required) throw new Error("Registration attachment count mismatch.");
      return result;
    },
  });
  return { companyId: data.company_id, status: data.status };
}
