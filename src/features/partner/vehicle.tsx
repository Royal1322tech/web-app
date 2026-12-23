import { notExpired } from "./rules";
import { options } from "./data";
import { bi, type FieldDef, type Option, type Values } from "./types";

/*
 * The vehicle questions shared by the Car Owner and Agency registrations. Registration is for transportation
 * with a driver: nothing here prices, rents or schedules the vehicle.
 */
export const MIN_YEAR = 2020;
export const categories = options(["economy", "Economy", "اقتصادية"], ["sedan", "Sedan", "سيدان"], ["suv", "SUV", "دفع رباعي"], ["luxury", "Luxury", "فاخرة"], ["family", "Family", "عائلية"], ["van", "Van", "فان"], ["minibus", "Minibus", "ميني باص"]);
export const photoIds = ["photoFront", "photoBack", "photoLeft", "photoRight", "photoExtra"];

/** Suggestions only: a make or model that is not listed can be typed. */
const catalog: Record<string, string[]> = {
  Toyota: ["Camry", "Corolla", "Land Cruiser", "Hiace", "Fortuner", "Yaris", "RAV4", "Coaster", "Avalon", "Prado"],
  Hyundai: ["Sonata", "Elantra", "Accent", "Tucson", "Santa Fe", "Staria", "H1", "County"],
  Kia: ["Cerato", "Sportage", "Sorento", "Carnival", "Optima", "Rio"],
  Nissan: ["Sunny", "Altima", "Patrol", "X-Trail", "Urvan", "Sentra"],
  Mercedes: ["S-Class", "E-Class", "C-Class", "V-Class", "Sprinter", "GLE"],
  BMW: ["5 Series", "7 Series", "3 Series", "X5", "X7"],
  Lexus: ["ES", "LS", "LX", "RX"],
  GMC: ["Yukon", "Suburban", "Sierra"],
  Chevrolet: ["Suburban", "Tahoe", "Malibu", "Captiva"],
  Ford: ["Explorer", "Taurus", "Transit", "Expedition"],
  Honda: ["Accord", "Civic", "CR-V"],
  Mitsubishi: ["Pajero", "Attrage", "L200", "Rosa"],
  Volkswagen: ["Passat", "Tiguan", "Caravelle"],
  Audi: ["A6", "A8", "Q7"],
  Mazda: ["Mazda 6", "CX-9", "CX-5"],
  Skoda: ["Octavia", "Superb", "Kodiaq"],
  Peugeot: ["508", "5008", "Traveller"],
  Renault: ["Megane", "Duster", "Symbol"],
  MG: ["MG 5", "MG ZS", "MG RX8"],
  Cadillac: ["Escalade", "CT6"],
  Lincoln: ["Navigator", "Continental"],
  "Land Rover": ["Range Rover", "Defender", "Discovery"],
  Isuzu: ["D-Max", "NPR"],
  Iveco: ["Daily"],
  Rolls: ["Ghost", "Phantom"],
};
const makeChoices = (): Option[] => Object.keys(catalog).sort().map((name) => ({ value: name, label: bi(name, name) }));
const modelChoices = (make?: string): Option[] => (catalog[make ?? ""] ?? []).map((name) => ({ value: name, label: bi(name, name) }));
const years = (): Option[] => {
  const list: Option[] = [];
  for (let year = new Date().getFullYear() + 1; year >= MIN_YEAR; year -= 1) list.push({ value: String(year), label: bi(String(year), String(year)) });
  return list;
};
const colours = options(["white", "White", "أبيض"], ["black", "Black", "أسود"], ["silver", "Silver", "فضي"], ["grey", "Grey", "رمادي"], ["blue", "Blue", "أزرق"], ["red", "Red", "أحمر"], ["brown", "Brown", "بني"], ["beige", "Beige", "بيج"], ["gold", "Gold", "ذهبي"], ["green", "Green", "أخضر"], ["other", "Other", "أخرى"]);
const registrationTypes = options(["private", "Private", "خاصة"], ["commercial", "Commercial", "تجارية"]);
const conditions = options(["new", "New", "جديدة"], ["excellent", "Excellent", "ممتازة"], ["good", "Good", "جيدة"], ["fair", "Fair", "مقبولة"]);

const photo = (id: string, label: [string, string], extra: Partial<FieldDef> = {}): FieldDef => ({ id, type: "file", label: bi(...label), tile: true, icon: "plus", accept: "images", ...extra });

/** Every vehicle answer, by id. */
export function vehicleFieldMap(values: Values = {}): Record<string, FieldDef> {
  const list: FieldDef[] = [
    { id: "brand", icon: "car", type: "combo", label: bi("Vehicle Make", "ماركة السيارة"), options: makeChoices() },
    { id: "model", icon: "car", type: "combo", label: bi("Vehicle Model", "موديل السيارة"), options: modelChoices(values.brand) },
    { id: "year", icon: "calendar", type: "select", label: bi("Manufacturing Year", "سنة الصنع"), options: years(), check: (value, _v, t) => (/^\d{4}$/.test(value) && Number(value) >= MIN_YEAR && Number(value) <= new Date().getFullYear() + 1 ? undefined : t(`The model year must be ${MIN_YEAR} or newer.`, `يجب أن تكون سنة الصنع ${MIN_YEAR} أو أحدث.`)) },
    { id: "category", icon: "car", type: "select", label: bi("Vehicle Category", "فئة السيارة"), options: categories },
    { id: "color", icon: "wheel", type: "select", label: bi("Colour", "اللون"), options: colours },
    { id: "seats", icon: "armchair", type: "number", label: bi("Seating Capacity", "عدد المقاعد"), min: 1, max: 60 },
    { id: "transmission", icon: "gear", type: "select", label: bi("Transmission", "ناقل الحركة"), options: options(["automatic", "Automatic", "أوتوماتيك"], ["manual", "Manual", "عادي"]) },
    { id: "fuel", icon: "fuel", type: "select", label: bi("Fuel Type", "نوع الوقود"), options: options(["petrol", "Petrol", "بنزين"], ["diesel", "Diesel", "ديزل"], ["hybrid", "Hybrid", "هجين"], ["electric", "Electric", "كهرباء"]) },
    { id: "plate", icon: "plate", private: true, type: "text", label: bi("License Plate Number", "رقم لوحة السيارة"), maxLength: 20 },
    { id: "registrationType", type: "select", icon: "document", label: bi("Registration Type", "نوع الترخيص"), options: registrationTypes },
    { id: "registrationNumber", type: "text", icon: "document", label: bi("Registration Number", "رقم الترخيص"), ltr: true, maxLength: 30 },
    { id: "registrationExpiry", icon: "calendar", type: "date", label: bi("Registration Expiry Date", "تاريخ انتهاء الترخيص"), check: notExpired },
    { id: "insuranceCompany", icon: "shield", type: "text", label: bi("Insurance Company", "شركة التأمين"), maxLength: 80 },
    { id: "policyNumber", type: "text", icon: "document", label: bi("Policy Number", "رقم الوثيقة"), ltr: true, maxLength: 30 },
    { id: "insuranceExpiry", icon: "calendar", type: "date", label: bi("Insurance Expiry Date", "تاريخ انتهاء التأمين"), check: notExpired },
    { id: "vin", icon: "id", private: true, type: "text", label: bi("Chassis / VIN Number", "رقم الشاسيه (VIN)"), ltr: true, maxLength: 17, check: (value, _v, t) => (/^[A-Za-z0-9]{6,17}$/.test(value) ? undefined : t("Enter 6 to 17 letters or digits.", "أدخل من 6 إلى 17 حرفًا أو رقمًا.")) },
    { id: "doors", icon: "car", type: "number", label: bi("Number of Doors", "عدد الأبواب"), min: 1, max: 8 },
    { id: "luggage", icon: "luggage", type: "number", label: bi("Luggage Capacity (bags)", "سعة الحقائب"), max: 60 },
    { id: "odometer", icon: "gauge", type: "number", label: bi("Current Mileage (km)", "العداد الحالي (كم)"), max: 2000000 },
    { id: "condition", type: "select", icon: "shield", label: bi("Vehicle Condition", "حالة السيارة"), options: conditions },
    { id: "description", type: "textarea", label: bi("Description", "الوصف"), optional: true, wide: true, maxLength: 500 },
    photo("photoFront", ["Front View", "منظر أمامي"]),
    photo("photoBack", ["Back View", "منظر خلفي"]),
    photo("photoLeft", ["Left Side", "الجانب الأيسر"]),
    photo("photoRight", ["Right Side", "الجانب الأيمن"]),
    photo("photoExtra", ["Interior", "المقصورة الداخلية"], { optional: true }),
  ];
  return Object.fromEntries(list.map((field) => [field.id, field]));
}

const pick = (map: Record<string, FieldDef>, ids: string[]) => ids.map((id) => map[id]);
export interface VehicleGroups { basic: FieldDef[]; registration: FieldDef[]; details: FieldDef[]; insurance: FieldDef[]; photos: FieldDef[]; all: FieldDef[] }

/** The Car Owner step: basic information, registration and insurance together, specifications, photos. */
export function ownerVehicleDefs(values: Values = {}): VehicleGroups {
  const map = vehicleFieldMap(values);
  const basic = pick(map, ["brand", "model", "year", "category", "color", "seats", "transmission", "fuel"]);
  const registration = pick(map, ["plate", "registrationType", "registrationNumber", "registrationExpiry", "insuranceCompany", "policyNumber", "insuranceExpiry"]);
  const details = pick(map, ["vin", "doors", "luggage", "odometer", "condition", "description"]);
  const photos = pick(map, photoIds);
  return { basic, registration, details, insurance: [], photos, all: [...basic, ...registration, ...details, ...photos] };
}
/** The Agency drawer: the same questions, in the sections of its design. */
export function agencyVehicleDefs(values: Values = {}): VehicleGroups {
  const map = vehicleFieldMap(values);
  const basic = pick(map, ["brand", "model", "year", "category", "color", "fuel"]);
  const registration = pick(map, ["plate", "registrationType", "registrationNumber", "registrationExpiry"]);
  const details = pick(map, ["vin", "transmission", "seats", "doors", "luggage", "odometer", "condition", "description"]);
  const insurance = pick(map, ["insuranceCompany", "policyNumber", "insuranceExpiry"]);
  const photos = pick(map, photoIds);
  return { basic, registration, details, insurance, photos, all: [...basic, ...registration, ...details, ...insurance, ...photos] };
}
