import { randomUUID, randomBytes } from "node:crypto";
import type { Page, Route } from "@playwright/test";

/*
 * A stateful stand-in for the Transportation website onboarding API (transportation-api-contract.md).
 * It answers every call a registration makes, checks the request shapes the contract names, and records
 * each call. Nothing here ever reaches a real server: the route matches the API path on any host.
 */
const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "Accept, Authorization, Content-Type, X-Locale", "Access-Control-Allow-Methods": "GET, POST, PUT, DELETE, OPTIONS", "Access-Control-Expose-Headers": "Retry-After" };
type Subject = "partner" | "vehicle" | "driver";
export interface RequiredDoc { subject_type: Subject; document_type: string; requires_expiry_date: boolean }
const doc = (subject_type: Subject, document_type: string, requires_expiry_date = false): RequiredDoc => ({ subject_type, document_type, requires_expiry_date });
const vehicleDocs = [doc("vehicle", "registration_front"), doc("vehicle", "insurance", true), doc("vehicle", "front_photo"), doc("vehicle", "rear_photo"), doc("vehicle", "left_photo"), doc("vehicle", "right_photo")];
export const individualDocs: RequiredDoc[] = [doc("partner", "identity_front"), doc("partner", "identity_back"), doc("partner", "criminal_record"), ...vehicleDocs, doc("driver", "driving_license_front", true), doc("driver", "driving_license_back"), doc("driver", "identity_front"), doc("driver", "identity_back"), doc("driver", "criminal_record")];
export const companyDocs: RequiredDoc[] = [doc("partner", "commercial_registration"), doc("partner", "representative_identity_front"), doc("partner", "representative_identity_back"), doc("partner", "tax_certificate"), ...vehicleDocs, doc("driver", "driving_license_front", true), doc("driver", "identity_front"), doc("driver", "profile_photo")];
const extras: Record<Subject, string[]> = { partner: ["profile_photo", "company_logo"], vehicle: ["interior_photo", "luggage_space_photo"], driver: ["medical_fitness", "profile_photo"] };

export interface Config {
  policyConfigured: boolean;
  /** Status of GET /options (503 = the feature is switched off). */
  optionsStatus: number;
  /** Per country and partner type; falls back to the sample policy. */
  documents: (country: string, type: string) => RequiredDoc[];
  limits: { vehicles: number; drivers: number; document_versions: number; document_bytes_total: number };
  years: { min: number; max: number };
  maxKilobytes: number;
  /** Requirements the server still lists as missing, whatever the applicant did. */
  extraMissing: string[];
}
export interface Recorded { method: string; path: string; body: Record<string, unknown>; headers: Record<string, string>; fileName?: string }
interface Held { id: string; body: Record<string, unknown> }
interface Application {
  id: string; no: string; token: string; type: string; status: string; editable: boolean; submittedAt: string | null; country: string;
  partner: Record<string, unknown>; vehicles: Held[]; drivers: Held[]; documents: { subject_type: Subject; subject_id: string | null; document_type: string; status: string; expires_at: string | null }[]; assignments: { id: string; vehicle_id: string; driver_id: string; ended_at: string | null }[];
}
export interface Injection { match: RegExp; file?: RegExp; method?: string; status: number; body?: unknown; headers?: Record<string, string>; times?: number }

const required: Record<string, string[]> = {
  partner_individual: ["company_name", "email", "phone", "country_code", "region", "city", "address", "owner_is_driver", "nationality_code", "date_of_birth", "identity_type", "identity_number"],
  partner_company: ["company_name", "email", "phone", "country_code", "region", "city", "address", "owner_is_driver", "legal_name", "commercial_registration_number", "representative_name", "representative_identity_number"],
  vehicle: ["vehicle_class", "brand", "model", "manufacturing_year", "color", "vin", "plate_country_code", "plate_region", "plate_number", "seats", "luggage_capacity", "fuel_type", "transmission_type", "air_conditioning", "ownership_type", "registration_expires_at", "insurance_expires_at"],
  driverOwner: ["driving_license_number", "driving_license_type", "license_country_code", "license_issued_at", "license_expires_at", "experience_years", "spoken_languages", "emergency_contact_name", "emergency_contact_phone"],
  driverOther: ["full_name", "phone", "nationality_code", "date_of_birth", "identity_type", "identity_number", "address"],
};
const forbidden = ["status", "provider_id", "source", "approval_status", "operation_status", "inspection_state", "admin_id", "bank_account", "bank_name", "iban"];

export class TransportationMock {
  calls: Recorded[] = [];
  apps = new Map<string, Application>();
  injections: Injection[] = [];
  config: Config = {
    policyConfigured: true, optionsStatus: 200,
    documents: (_country, type) => (type === "company" ? companyDocs : individualDocs),
    limits: { vehicles: 10, drivers: 20, document_versions: 400, document_bytes_total: 262144000 }, years: { min: 2020, max: 2027 }, maxKilobytes: 10240, extraMissing: [],
  };
  private counter = 0;

  count(method: string, pattern: RegExp) { return this.calls.filter((call) => call.method === method && pattern.test(call.path)).length; }
  last(method: string, pattern: RegExp) { return [...this.calls].reverse().find((call) => call.method === method && pattern.test(call.path)); }
  inject(injection: Injection) { this.injections.push({ times: 1, ...injection }); }
  get app() { return [...this.apps.values()].at(-1); }
  /** What an administrator does: change the status and whether the applicant may edit. */
  setStatus(status: string, editable: boolean) { const found = this.app; if (found) { found.status = status; found.editable = editable; } }

  private docsFor(app: Application) { return this.config.documents(app.country, app.type); }
  private allowed(app: Application, subject: Subject) { return [...new Set([...this.docsFor(app).filter((item) => item.subject_type === subject).map((item) => item.document_type), ...extras[subject]])]; }
  private missing(app: Application): string[] {
    const list: string[] = [];
    const docs = this.docsFor(app);
    const have = (subject: Subject, id: string | null, type: string) => app.documents.some((item) => item.subject_type === subject && item.subject_id === id && item.document_type === type);
    if (!this.config.policyConfigured) list.push("The country policy is not configured.");
    list.push(...this.config.extraMissing);
    if (!app.vehicles.length) list.push("Add at least one vehicle.");
    if (!app.drivers.length) list.push("Add at least one driver.");
    for (const item of docs.filter((entry) => entry.subject_type === "partner")) if (!have("partner", null, item.document_type)) list.push(`Upload the ${item.document_type.replaceAll("_", " ")} for the partner.`);
    for (const vehicle of app.vehicles) {
      for (const item of docs.filter((entry) => entry.subject_type === "vehicle")) if (!have("vehicle", vehicle.id, item.document_type)) list.push(`Upload the ${item.document_type.replaceAll("_", " ")} for ${String(vehicle.body.brand)}.`);
      if (!app.assignments.some((link) => link.vehicle_id === vehicle.id && !link.ended_at)) list.push(`Link a driver to ${String(vehicle.body.brand)}.`);
    }
    const partnerTypes = new Set(docs.filter((entry) => entry.subject_type === "partner").map((entry) => entry.document_type));
    for (const driver of app.drivers) for (const item of docs.filter((entry) => entry.subject_type === "driver")) {
      // An owner who drives can reuse the owner's identity evidence.
      if (driver.body.is_partner_owner === true && partnerTypes.has(item.document_type)) continue;
      if (!have("driver", driver.id, item.document_type)) list.push(`Upload the ${item.document_type.replaceAll("_", " ")} for ${String(driver.body.full_name ?? "the owner")}.`);
    }
    return list;
  }
  private snapshot(app: Application) {
    const missing = this.missing(app);
    return {
      application_id: app.id, application_no: app.no, source: "website", status: app.status, editable: app.editable, can_submit: app.editable && missing.length === 0, submitted_at: app.submittedAt, updated_at: new Date().toISOString(),
      partner: { id: `provider-${app.id}`, partner_type: app.type, company_name: app.partner.company_name, country_code: app.country, owner_is_driver: Boolean(app.partner.owner_is_driver), status: "pending" },
      vehicles: app.vehicles.map((item) => ({ id: item.id, brand: item.body.brand, model: item.body.model, vehicle_class: item.body.vehicle_class, manufacturing_year: item.body.manufacturing_year, approval_status: "pending", operation_status: "inactive" })),
      drivers: app.drivers.map((item) => ({ id: item.id, full_name: item.body.full_name ?? "Owner", is_partner_owner: item.body.is_partner_owner === true, approval_status: "pending", operation_status: "offline" })),
      documents: app.documents, assignments: app.assignments, missing_requirements: missing,
    };
  }
  private invalid(errors: Record<string, string[]>) { return { status: 422, body: { message: "The given data was invalid.", errors } }; }
  private check(body: Record<string, unknown>, keys: string[]) {
    const errors: Record<string, string[]> = {};
    for (const key of keys) { const value = body[key]; if (value === undefined || value === null || value === "" || (Array.isArray(value) && value.length === 0)) errors[key] = [`The ${key.replaceAll("_", " ")} field is required.`]; }
    for (const key of forbidden) if (key in body) errors[key] = [`The ${key} field is not allowed.`];
    return errors;
  }

  async install(page: Page) {
    await page.route(/\/api\/v1\/transportation\//, (route) => this.handle(route));
  }

  private async handle(route: Route) {
    const request = route.request();
    const url = new URL(request.url());
    const path = url.pathname.replace(/^.*\/api\/v1\/transportation/, "");
    const method = request.method();
    if (method === "OPTIONS") return route.fulfill({ status: 204, headers: cors });
    const headers = request.headers();
    const raw = request.postDataBuffer();
    let body: Record<string, unknown> = {};
    let fileName: string | undefined;
    if ((headers["content-type"] ?? "").startsWith("multipart/form-data") && raw) {
      for (const part of raw.toString("latin1").split(/--[^\r\n]+\r\n/).slice(1)) {
        const name = /name="([^"]+)"/.exec(part)?.[1];
        if (!name) continue;
        const file = /filename="([^"]*)"/.exec(part)?.[1];
        if (file !== undefined) fileName = file; else body[name] = part.split("\r\n\r\n")[1]?.replace(/\r\n(--.*)?$/s, "") ?? "";
      }
    } else if (raw) { try { body = JSON.parse(raw.toString("utf8")) as Record<string, unknown>; } catch { body = {}; } }
    this.calls.push({ method, path: path + url.search, body, headers, fileName });
    const hit = this.injections.find((item) => item.match.test(path) && (!item.file || item.file.test(fileName ?? "")) && (!item.method || item.method === method) && (item.times ?? 1) > 0);
    if (hit) { hit.times = (hit.times ?? 1) - 1; return route.fulfill({ status: hit.status, headers: { ...cors, ...hit.headers, "Content-Type": "application/json" }, body: JSON.stringify(hit.body ?? { message: "Injected." }) }); }
    const answer = this.answer(method, path, url, headers, body);
    return route.fulfill({ status: answer.status, headers: { ...cors, "Content-Type": "application/json" }, body: JSON.stringify(answer.body) });
  }

  private answer(method: string, path: string, url: URL, headers: Record<string, string>, body: Record<string, unknown>): { status: number; body: unknown } {
    if (method === "GET" && path === "/options") {
      if (this.config.optionsStatus !== 200) return { status: this.config.optionsStatus, body: { message: "Transportation is unavailable." } };
      const country = (url.searchParams.get("country_code") ?? "").toUpperCase();
      const type = url.searchParams.get("partner_type") ?? "";
      const docs = this.config.documents(country, type);
      const expiry = (subject: Subject) => docs.filter((item) => item.subject_type === subject).map((item) => item.document_type);
      return { status: 200, body: { data: {
        country_code: country, partner_type: type, policy_configured: this.config.policyConfigured,
        vehicle_categories: [{ code: "sedan", name_en: "Sedan", name_ar: "سيدان" }, { code: "suv", name_en: "SUV", name_ar: "دفع رباعي" }, { code: "van", name_en: "Van", name_ar: "فان" }],
        required_documents: docs,
        allowed_document_types: { partner: [...new Set([...expiry("partner"), ...extras.partner])], vehicle: [...new Set([...expiry("vehicle"), ...extras.vehicle])], driver: [...new Set([...expiry("driver"), ...extras.driver])] },
        minimum_vehicle_year: this.config.years.min, maximum_vehicle_year: this.config.years.max, max_document_kilobytes: this.config.maxKilobytes, document_mime_types: ["image/jpeg", "image/png", "image/webp", "application/pdf"], limits: this.config.limits,
      } } };
    }
    if (method === "POST" && path === "/applications") {
      const errors = this.check(body, required[body.partner_type === "company" ? "partner_company" : "partner_individual"]);
      if (!["individual", "company"].includes(String(body.partner_type))) errors.partner_type = ["The partner type is invalid."];
      if (Object.keys(errors).length) return this.invalid(errors);
      this.counter += 1;
      const app: Application = { id: randomUUID(), no: `APP-${String(1000 + this.counter)}`, token: `rttr_${randomBytes(32).toString("hex")}`, type: String(body.partner_type), status: "draft", editable: true, submittedAt: null, country: String(body.country_code), partner: body, vehicles: [], drivers: [], documents: [], assignments: [] };
      this.apps.set(app.id, app);
      return { status: 201, body: { data: this.snapshot(app), access_token: app.token, token_type: "Bearer", token_expires_at: new Date(Date.now() + 90 * 86400000).toISOString() } };
    }
    const match = /^\/applications\/([^/]+)(?:\/(partner|vehicles|drivers|documents|assignments|submit)(?:\/([^/]+))?)?$/.exec(path);
    if (!match) return { status: 404, body: { message: "Not found." } };
    const [, id, part, child] = match;
    const authorization = headers.authorization ?? "";
    if (!/^Bearer rttr_[0-9a-f]{64}$/.test(authorization)) return { status: 401, body: { message: "Unauthenticated." } };
    const app = this.apps.get(id);
    if (!app || authorization !== `Bearer ${app.token}`) return { status: 404, body: { message: "Not found." } };
    if (method === "GET" && !part) return { status: 200, body: { data: this.snapshot(app) } };
    if (part === "submit") {
      if (app.status !== "draft" && app.status !== "update_required") return { status: 200, body: { data: this.snapshot(app) } };
      if (this.missing(app).length) return this.invalid({ transportation: this.missing(app) });
      app.status = "pending"; app.editable = false; app.submittedAt = new Date().toISOString();
      return { status: 200, body: { data: this.snapshot(app) } };
    }
    if (!app.editable) return { status: 409, body: { message: "The application is locked." } };
    if (part === "partner" && method === "PUT") {
      const errors = this.check(body, required[app.type === "company" ? "partner_company" : "partner_individual"]);
      if (Object.keys(errors).length) return this.invalid(errors);
      app.partner = body; app.documents = app.documents.filter((item) => item.subject_type !== "partner");
      return { status: 200, body: { data: this.snapshot(app) } };
    }
    if (part === "vehicles") {
      const errors = this.check(body, required.vehicle);
      if (Number(body.manufacturing_year) < this.config.years.min) errors.manufacturing_year = [`The manufacturing year must be at least ${this.config.years.min}.`];
      if (method === "POST" && app.type === "individual" && app.vehicles.length >= 1) errors.transportation = ["An individual application supports one vehicle."];
      if (Object.keys(errors).length) return this.invalid(errors);
      if (method === "POST") { const held = { id: randomUUID(), body }; app.vehicles.push(held); return { status: 201, body: { data: this.snapshot(app), vehicle_id: held.id } }; }
      const held = app.vehicles.find((item) => item.id === child);
      if (!held) return { status: 404, body: { message: "Not found." } };
      held.body = body; app.documents = app.documents.filter((item) => !(item.subject_type === "vehicle" && item.subject_id === held.id));
      return { status: 200, body: { data: this.snapshot(app), vehicle_id: held.id } };
    }
    if (part === "drivers") {
      const errors = this.check(body, [...required.driverOwner, ...(body.is_partner_owner === true ? [] : required.driverOther)]);
      if (body.is_partner_owner === true && method === "POST" && (!app.partner.owner_is_driver || app.drivers.some((item) => item.body.is_partner_owner === true))) errors.is_partner_owner = ["Only a designated individual owner-driver can use this option, once."];
      if (Object.keys(errors).length) return this.invalid(errors);
      if (method === "POST") { const held = { id: randomUUID(), body }; app.drivers.push(held); return { status: 201, body: { data: this.snapshot(app), driver_id: held.id } }; }
      const held = app.drivers.find((item) => item.id === child);
      if (!held) return { status: 404, body: { message: "Not found." } };
      held.body = body; app.documents = app.documents.filter((item) => !(item.subject_type === "driver" && item.subject_id === held.id));
      return { status: 200, body: { data: this.snapshot(app), driver_id: held.id } };
    }
    if (part === "documents" && method === "POST") {
      const subject = String(body.subject_type) as Subject;
      const type = String(body.document_type);
      const subjectId = subject === "partner" ? null : String(body.subject_id ?? "");
      const errors: Record<string, string[]> = {};
      if (!["partner", "vehicle", "driver"].includes(subject)) errors.subject_type = ["The subject type is invalid."];
      else if (!this.allowed(app, subject).includes(type)) errors.document_type = ["This document type is not accepted."];
      if (subject === "vehicle" && !app.vehicles.some((item) => item.id === subjectId)) errors.subject_id = ["The vehicle does not belong to this application."];
      if (subject === "driver" && !app.drivers.some((item) => item.id === subjectId)) errors.subject_id = ["The driver does not belong to this application."];
      const needs = this.docsFor(app).find((item) => item.subject_type === subject && item.document_type === type)?.requires_expiry_date;
      if (needs && !body.expires_at) errors.expires_at = ["The expiry date is required for this document."];
      if (Object.keys(errors).length) return this.invalid(errors);
      app.documents = app.documents.filter((item) => !(item.subject_type === subject && item.subject_id === subjectId && item.document_type === type));
      app.documents.push({ subject_type: subject, subject_id: subjectId, document_type: type, status: "pending", expires_at: (body.expires_at as string | undefined) ?? null });
      return { status: 201, body: { data: this.snapshot(app) } };
    }
    if (part === "assignments") {
      if (method === "POST") {
        const vehicle = String(body.vehicle_id);
        const driver = String(body.driver_id);
        if (!app.vehicles.some((item) => item.id === vehicle) || !app.drivers.some((item) => item.id === driver)) return this.invalid({ vehicle_id: ["Both must belong to this application."] });
        if (app.assignments.some((link) => link.vehicle_id === vehicle && link.driver_id === driver && !link.ended_at)) return this.invalid({ transportation: ["This link already exists."] });
        const link = { id: randomUUID(), vehicle_id: vehicle, driver_id: driver, ended_at: null };
        app.assignments.push(link);
        return { status: 201, body: { data: this.snapshot(app), assignment_id: link.id } };
      }
      if (method === "DELETE") {
        const link = app.assignments.find((item) => item.id === child);
        if (!link) return { status: 404, body: { message: "Not found." } };
        link.ended_at = new Date().toISOString();
        return { status: 200, body: { data: this.snapshot(app) } };
      }
    }
    return { status: 404, body: { message: "Not found." } };
  }
}

export async function mockTransportation(page: Page, change: Partial<Config> = {}): Promise<TransportationMock> {
  const mock = new TransportationMock();
  Object.assign(mock.config, change);
  await mock.install(page);
  return mock;
}
