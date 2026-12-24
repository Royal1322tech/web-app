import type { Values } from "../types";

/*
 * Form answers to the documented request bodies. Each builder also returns `fields`: the form field that
 * each API field comes from, so a 422 lands on the right input. Optional answers that are empty are left out.
 */
export interface Built { body: Record<string, unknown>; fields: Record<string, string> }
const text = (value: string | undefined) => (value ?? "").trim();
const given = (body: Record<string, unknown>, key: string, value: unknown) => { if (value !== undefined && value !== "" && !(Array.isArray(value) && value.length === 0)) body[key] = value; };
/** "+20" and "01000000001" or "1000000001" make "+201000000001". */
export function e164(dial: string | undefined, number: string | undefined) {
  const raw = text(number).replace(/[\s()-]/g, "");
  const digits = raw.replace(/^\+/, "");
  if (!digits) return "";
  if (raw.startsWith("+")) return `+${digits}`;
  return `+${(dial || "+20").replace(/\D/g, "")}${digits.replace(/^0+/, "")}`;
}
export const phoneOf = (values: Values, id: string) => e164(values[`${id}Dial`], values[id]);
const list = (value: string | undefined) => text(value).split(",").filter(Boolean);
const upper = (value: string | undefined) => text(value).toUpperCase();
const number = (value: string | undefined) => (text(value) === "" ? undefined : Number(text(value)));

const map = (pairs: [string, string][]) => Object.fromEntries(pairs);

export function individualPartner(v: Values): Built {
  return {
    body: {
      partner_type: "individual", company_name: text(v.fullName), email: text(v.email), phone: phoneOf(v, "mobile"), country_code: upper(v.country), region: text(v.region), city: text(v.city), address: text(v.address),
      owner_is_driver: v.drives === "yes", nationality_code: upper(v.nationality), date_of_birth: text(v.dob), identity_type: text(v.idType), identity_number: text(v.idNumber),
    },
    fields: map([["company_name", "fullName"], ["email", "email"], ["phone", "mobile"], ["country_code", "country"], ["region", "region"], ["city", "city"], ["address", "address"], ["owner_is_driver", "drives"], ["nationality_code", "nationality"], ["date_of_birth", "dob"], ["identity_type", "idType"], ["identity_number", "idNumber"]]),
  };
}
export function companyPartner(v: Values): Built {
  const body: Record<string, unknown> = {
    partner_type: "company", company_name: text(v.companyName), email: text(v.businessEmail), phone: phoneOf(v, "businessPhone"), country_code: upper(v.country), region: text(v.region), city: text(v.city), address: text(v.address),
    owner_is_driver: false, legal_name: text(v.legalName), commercial_registration_number: text(v.commercialNumber), representative_name: text(v.repName), representative_identity_number: text(v.idNumber),
  };
  given(body, "tax_registration_number", text(v.taxNumber));
  given(body, "transportation_license_number", text(v.transportationLicense));
  return { body, fields: map([["company_name", "companyName"], ["email", "businessEmail"], ["phone", "businessPhone"], ["country_code", "country"], ["region", "region"], ["city", "city"], ["address", "address"], ["legal_name", "legalName"], ["commercial_registration_number", "commercialNumber"], ["representative_name", "repName"], ["representative_identity_number", "idNumber"], ["tax_registration_number", "taxNumber"], ["transportation_license_number", "transportationLicense"]]) };
}

export function vehicleBody(v: Values, partnerCountry: string): Built {
  const body: Record<string, unknown> = {
    vehicle_class: text(v.category), brand: text(v.brand), model: text(v.model), manufacturing_year: number(v.year), color: text(v.color), vin: upper(v.vin),
    plate_country_code: upper(v.plateCountry) || upper(partnerCountry), plate_region: text(v.plateRegion), plate_number: text(v.plate), seats: number(v.seats), luggage_capacity: number(v.luggage),
    fuel_type: text(v.fuel), transmission_type: text(v.transmission), air_conditioning: v.ac === "yes", ownership_type: text(v.ownership),
    registration_expires_at: text(v.registrationExpiry), insurance_expires_at: text(v.insuranceExpiry),
  };
  given(body, "mileage_km", number(v.odometer));
  given(body, "accessibility_features", list(v.accessibility));
  return { body, fields: map([["vehicle_class", "category"], ["brand", "brand"], ["model", "model"], ["manufacturing_year", "year"], ["color", "color"], ["vin", "vin"], ["plate_country_code", "plateRegion"], ["plate_region", "plateRegion"], ["plate_number", "plate"], ["seats", "seats"], ["luggage_capacity", "luggage"], ["fuel_type", "fuel"], ["transmission_type", "transmission"], ["air_conditioning", "ac"], ["ownership_type", "ownership"], ["registration_expires_at", "registrationExpiry"], ["insurance_expires_at", "insuranceExpiry"], ["mileage_km", "odometer"], ["accessibility_features", "accessibility"]]) };
}

/** Licence and emergency answers: the owner's own (prefix `ownLic`) or a driver item (prefix `lic`). */
function licence(v: Values, prefix: string, fields: Record<string, string>): Record<string, unknown> {
  const f = (api: string, id: string) => { fields[api] = id; };
  f("driving_license_number", `${prefix}Number`); f("driving_license_type", `${prefix}Type`); f("license_country_code", `${prefix}Country`); f("license_issued_at", `${prefix}Issue`); f("license_expires_at", "licenceExpiry");
  f("experience_years", `${prefix}Experience`); f("spoken_languages", `${prefix}Languages`); f("emergency_contact_name", `${prefix}EmergencyName`); f("emergency_contact_phone", `${prefix}EmergencyPhone`);
  return {
    driving_license_number: text(v[`${prefix}Number`]), driving_license_type: text(v[`${prefix}Type`]), license_country_code: upper(v[`${prefix}Country`]), license_issued_at: text(v[`${prefix}Issue`]), license_expires_at: text(v.licenceExpiry),
    experience_years: number(v[`${prefix}Experience`]), spoken_languages: list(v[`${prefix}Languages`]), emergency_contact_name: text(v[`${prefix}EmergencyName`]), emergency_contact_phone: phoneOf(v, `${prefix}EmergencyPhone`),
  };
}
export function ownerDriverBody(v: Values): Built {
  const fields: Record<string, string> = {};
  return { body: { is_partner_owner: true, ...licence(v, "ownLic", fields) }, fields };
}
export function otherDriverBody(v: Values): Built {
  const fields: Record<string, string> = { full_name: "name", phone: "phone", nationality_code: "nationality", date_of_birth: "dob", identity_type: "idType", identity_number: "idNumber", address: "address", email: "email", gender: "gender" };
  const body: Record<string, unknown> = {
    is_partner_owner: false, ...licence(v, "lic", fields), full_name: text(v.name), phone: phoneOf(v, "phone"), nationality_code: upper(v.nationality), date_of_birth: text(v.dob), identity_type: text(v.idType), identity_number: text(v.idNumber), address: text(v.address),
  };
  given(body, "email", text(v.email));
  given(body, "gender", text(v.gender));
  return { body, fields };
}
