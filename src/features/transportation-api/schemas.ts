import { z } from "zod";

/*
 * Transportation website onboarding API (v1). Shapes follow transportation-api-contract.md. Where the
 * contract names a list but not the keys of its items, items are read leniently and anything that does
 * not parse is dropped instead of guessed.
 */
export const applicationStatuses = ["draft", "pending", "under_review", "update_required", "inspection_scheduled", "inspection_failed", "pending_final_approval", "approved", "rejected", "withdrawn"] as const;
export type ApplicationStatus = (typeof applicationStatuses)[number];
export const terminalStatuses: readonly string[] = ["approved", "rejected", "withdrawn"];
export type SubjectType = "partner" | "vehicle" | "driver";
export const subjectTypes: readonly SubjectType[] = ["partner", "vehicle", "driver"];

const text = z.string().nullish().transform((value) => value ?? undefined);
const lenient = <T extends z.ZodType>(schema: T) => z.array(z.unknown()).nullish().transform((items) => (items ?? []).flatMap((item) => { const found = schema.safeParse(item); return found.success ? [found.data as z.output<T>] : []; }));

const vehicleSnapshot = z.looseObject({ id: text, vehicle_id: text, brand: text, model: text, vehicle_class: text, category: text, manufacturing_year: z.union([z.number(), z.string()]).nullish(), approval_status: text, operation_status: text });
const driverSnapshot = z.looseObject({ id: text, driver_id: text, full_name: text, name: text, is_partner_owner: z.boolean().nullish(), approval_status: text, operation_status: text });
const documentSnapshot = z.looseObject({ subject_type: text, subject_id: text, document_type: text, status: text, expires_at: text });
const assignmentSnapshot = z.looseObject({ id: text, assignment_id: text, vehicle_id: text, driver_id: text, status: text, ended_at: text });
const partnerSnapshot = z.looseObject({ id: text, partner_type: text, company_name: text, country_code: text, owner_is_driver: z.boolean().nullish(), status: text });

export const applicationSchema = z.object({
  application_id: z.string().min(1),
  application_no: z.string().min(1),
  status: z.string().min(1),
  editable: z.boolean(),
  can_submit: z.boolean(),
  submitted_at: text,
  updated_at: text,
  partner: partnerSnapshot.nullish().transform((value) => value ?? undefined),
  vehicles: lenient(vehicleSnapshot),
  drivers: lenient(driverSnapshot),
  documents: lenient(documentSnapshot),
  assignments: lenient(assignmentSnapshot),
  missing_requirements: z.array(z.string()).nullish().transform((items) => items ?? []),
});
export type ApplicationSnapshot = z.output<typeof applicationSchema>;
export type AssignmentSnapshot = ApplicationSnapshot["assignments"][number];

/** Every successful application call answers with the snapshot in `data`; creation also returns the token once. */
export const applicationReply = z.object({
  data: applicationSchema,
  vehicle_id: text,
  driver_id: text,
  assignment_id: text,
  access_token: text,
  token_expires_at: text,
});
export type ApplicationReply = z.output<typeof applicationReply>;

const documentCode = z.union([z.string(), z.looseObject({ document_type: text, code: text })]).transform((item) => (typeof item === "string" ? item : item.document_type ?? item.code ?? ""));
const documentList = z.array(documentCode).nullish().transform((items) => (items ?? []).filter(Boolean));
const count = z.number().nullish().transform((value) => value ?? undefined);

export const optionsSchema = z.object({
  data: z.object({
    country_code: z.string(),
    partner_type: z.string(),
    policy_configured: z.boolean(),
    vehicle_categories: lenient(z.object({ code: z.string().min(1), name_en: z.string(), name_ar: z.string() })),
    required_documents: lenient(z.object({ subject_type: z.enum(subjectTypes), document_type: z.string().min(1), requires_expiry_date: z.boolean().nullish().transform((value) => Boolean(value)) })),
    allowed_document_types: z.object({ partner: documentList, vehicle: documentList, driver: documentList }),
    minimum_vehicle_year: count,
    maximum_vehicle_year: count,
    max_document_kilobytes: count,
    document_mime_types: z.array(z.string()).nullish().transform((items) => items ?? []),
    limits: z.object({ vehicles: count, drivers: count, document_versions: count, document_bytes_total: count }).nullish().transform((value): { vehicles?: number; drivers?: number; document_versions?: number; document_bytes_total?: number } => value ?? {}),
  }),
}).transform((reply) => reply.data);
export type TransportationOptions = z.output<typeof optionsSchema>;
