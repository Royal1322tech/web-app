/*
 * "List your car": a vehicle owner's partner application. Everything (including the chosen files) stays in
 * memory on this page; nothing is stored, and nothing is uploaded while there is no endpoint (submission.ts).
 */
import { z } from "zod";
import { localToday } from "@/features/home/schemas/hotel-search.schema";
import { cityOf, countryOf, type Errors } from "../validation";
import type { Bilingual } from "../types";

type T = (en: string, ar: string) => string;
export type Option = { id: string } & Bilingual;

export const partnerCategories: Option[] = [
  { id: "economy", en: "Economy", ar: "اقتصادية" }, { id: "luxury", en: "Luxury sedan", ar: "سيدان فاخرة" }, { id: "suv", en: "SUV", ar: "دفع رباعي" },
  { id: "van", en: "Van / Minivan", ar: "فان / ميني فان" }, { id: "minibus", en: "Minibus", ar: "ميني باص" },
];
export const colours: Option[] = [
  { id: "white", en: "White", ar: "أبيض" }, { id: "black", en: "Black", ar: "أسود" }, { id: "silver", en: "Silver", ar: "فضي" }, { id: "grey", en: "Grey", ar: "رمادي" },
  { id: "blue", en: "Blue", ar: "أزرق" }, { id: "red", en: "Red", ar: "أحمر" }, { id: "beige", en: "Beige", ar: "بيج" }, { id: "other", en: "Other", ar: "لون آخر" },
];
export const transmissions: Option[] = [{ id: "automatic", en: "Automatic", ar: "أوتوماتيك" }, { id: "manual", en: "Manual", ar: "يدوي" }];
export const vehicleFeatures: Option[] = [
  { id: "ac", en: "A/C", ar: "تكييف" }, { id: "wifi", en: "Wi-Fi", ar: "واي فاي" }, { id: "leather", en: "Leather Seats", ar: "مقاعد جلدية" },
  { id: "tv", en: "TV Screen", ar: "شاشة" }, { id: "refreshments", en: "Refreshments", ar: "مرطبات" },
];
export const partnerServices: Option[] = [
  { id: "airport", en: "Airport Transfer", ar: "انتقال المطار" }, { id: "city", en: "City Transfer", ar: "انتقال داخل المدينة" },
  { id: "hourly", en: "Hourly Rental", ar: "تأجير بالساعة" }, { id: "full_day", en: "Full Day (8 hours)", ar: "يوم كامل (8 ساعات)" },
];
export const genders: Option[] = [{ id: "male", en: "Male", ar: "ذكر" }, { id: "female", en: "Female", ar: "أنثى" }];
export const experienceLevels: Option[] = [
  { id: "lt1", en: "Less than 1 year", ar: "أقل من سنة" }, { id: "1-2", en: "1–2 years", ar: "من سنة إلى سنتين" },
  { id: "3-4", en: "3–4 years", ar: "3–4 سنوات" }, { id: "5plus", en: "5 years or more", ar: "5 سنوات أو أكثر" },
];
export const weekdays: Option[] = [
  { id: "mon", en: "Mon", ar: "الإثنين" }, { id: "tue", en: "Tue", ar: "الثلاثاء" }, { id: "wed", en: "Wed", ar: "الأربعاء" }, { id: "thu", en: "Thu", ar: "الخميس" },
  { id: "fri", en: "Fri", ar: "الجمعة" }, { id: "sat", en: "Sat", ar: "السبت" }, { id: "sun", en: "Sun", ar: "الأحد" },
];
export const extraOptions: Option[] = [{ id: "child_seat", en: "Child Seat", ar: "مقعد أطفال" }, { id: "wifi", en: "Wi-Fi", ar: "واي فاي" }, { id: "water", en: "Bottled Water", ar: "مياه معبأة" }];
export const vehicleYears = () => { const newest = Number(localToday().slice(0, 4)) + 1; return Array.from({ length: 17 }, (_, index) => String(newest - index)); };

export const MAX_PHOTOS = 6;
export const MAX_FILE_BYTES = 5 * 1024 * 1024;
export const PHOTO_TYPES = ["image/jpeg", "image/png", "image/webp"];
export const DOCUMENT_TYPES = ["application/pdf", "image/jpeg", "image/png"];
export const fileProblem = (file: File, types: string[], t: T) =>
  !types.includes(file.type) ? (types.includes("application/pdf") ? t("Use a PDF, JPG or PNG file.", "استخدم ملف PDF أو JPG أو PNG.") : t("Use a JPG, PNG or WebP image.", "استخدم صورة JPG أو PNG أو WebP."))
    : file.size > MAX_FILE_BYTES ? t("Each file must be 5 MB or smaller.", "يجب ألا يتجاوز حجم الملف 5 ميجابايت.") : null;

export interface Application {
  partnerType: "individual" | "company";
  companyName: string; fullName: string; email: string; dial: string; phone: string; country: string; city: string;
  category: string; brand: string; model: string; year: string; colour: string; plate: string; transmission: string; passengers: string; bags: string;
  features: string[]; services: string[]; photos: File[];
  ownerDrives: boolean;
  driverName: string; driverDial: string; driverPhone: string; birthDate: string; nationality: string; gender: string;
  licenceNumber: string; licenceExpiry: string; experience: string;
  licenceFront: File | null; licenceBack: File | null; nationalId: File | null;
  registration: File | null; insurance: File | null; permit: File | null; otherDocument: File | null;
  prices: Record<string, string>; availability: "always" | "custom"; days: string[]; from: string; to: string; extras: string[];
  confirmed: boolean;
}

export const emptyApplication = (): Application => ({
  partnerType: "individual", companyName: "", fullName: "", email: "", dial: "+20", phone: "", country: "eg", city: "cairo",
  category: "", brand: "", model: "", year: "", colour: "", plate: "", transmission: "automatic", passengers: "", bags: "",
  features: [], services: [], photos: [],
  ownerDrives: false, driverName: "", driverDial: "+20", driverPhone: "", birthDate: "", nationality: "", gender: "",
  licenceNumber: "", licenceExpiry: "", experience: "", licenceFront: null, licenceBack: null, nationalId: null,
  registration: null, insurance: null, permit: null, otherDocument: null,
  prices: {}, availability: "always", days: ["mon", "tue", "wed", "thu", "fri"], from: "08:00", to: "22:00", extras: [],
  confirmed: false,
});

/** The driver's name and phone: the owner's own when they drive themselves. */
export const driverOf = (a: Application) => (a.ownerDrives ? { name: a.fullName, dial: a.dial, phone: a.phone } : { name: a.driverName, dial: a.driverDial, phone: a.driverPhone });

const emailOk = (value: string) => z.email().safeParse(value.trim()).success && value.trim().length <= 254;
const phoneOk = (value: string) => /^\d{6,14}$/.test(value.replace(/[\s()-]/g, ""));
const wholeNumber = (value: string, min: number, max: number) => /^\d+$/.test(value) && Number(value) >= min && Number(value) <= max;
const isDate = (value: string) => /^\d{4}-\d{2}-\d{2}$/.test(value);

/** Steps 1–6, in order. */
export function validateStep(step: number, a: Application, t: T, withAgreements = false): Errors {
  const e: Errors = {};
  const need = (key: string, ok: boolean, en: string, ar: string) => { if (!ok) e[key] = t(en, ar); };
  const name = (value: string) => value.trim().length >= 2 && value.trim().length <= 120;
  if (step === 1) {
    if (a.partnerType === "company") need("companyName", name(a.companyName), "Enter the company name.", "أدخل اسم الشركة.");
    need("fullName", name(a.fullName), "Enter your full name.", "أدخل اسمك الكامل.");
    need("email", emailOk(a.email), "Enter a valid email address.", "أدخل بريدًا إلكترونيًا صحيحًا.");
    need("phone", phoneOk(a.phone), "Enter a valid phone number (digits only, 6 to 14).", "أدخل رقم هاتف صحيحًا (أرقام فقط، من 6 إلى 14).");
    need("country", !!countryOf(a.country), "Select a country.", "اختر الدولة.");
    need("city", !!cityOf(a.country, a.city), "Select a city.", "اختر المدينة.");
  }
  if (step === 2) {
    need("category", !!a.category, "Choose the vehicle category.", "اختر فئة السيارة.");
    need("brand", a.brand.trim().length >= 2, "Enter the brand.", "أدخل الماركة.");
    need("model", a.model.trim().length >= 1, "Enter the model.", "أدخل الطراز.");
    need("year", !!a.year, "Select the year.", "اختر سنة الصنع.");
    need("colour", !!a.colour, "Select the colour.", "اختر اللون.");
    need("plate", a.plate.trim().length >= 2 && a.plate.trim().length <= 20, "Enter the plate number.", "أدخل رقم اللوحة.");
    need("passengers", wholeNumber(a.passengers, 1, 60), "Passengers: 1 to 60.", "الركاب: من 1 إلى 60.");
    need("bags", wholeNumber(a.bags, 0, 60), "Bags: 0 to 60.", "الحقائب: من 0 إلى 60.");
    need("services", a.services.length > 0, "Choose at least one service.", "اختر خدمة واحدة على الأقل.");
    need("photos", a.photos.length > 0, "Add at least one photo of the vehicle.", "أضف صورة واحدة على الأقل للسيارة.");
  }
  if (step === 3) {
    const driver = driverOf(a);
    if (!a.ownerDrives) {
      need("driverName", name(driver.name), "Enter the driver's full name.", "أدخل اسم السائق الكامل.");
      need("driverPhone", phoneOk(driver.phone), "Enter a valid phone number (digits only, 6 to 14).", "أدخل رقم هاتف صحيحًا (أرقام فقط، من 6 إلى 14).");
    }
    need("birthDate", isDate(a.birthDate) && a.birthDate < localToday(), "Enter the date of birth.", "أدخل تاريخ الميلاد.");
    need("nationality", a.nationality.trim().length >= 2, "Enter the nationality.", "أدخل الجنسية.");
    need("gender", !!a.gender, "Select an option.", "اختر.");
    need("licenceNumber", a.licenceNumber.trim().length >= 4, "Enter the licence number.", "أدخل رقم الرخصة.");
    need("licenceExpiry", isDate(a.licenceExpiry) && a.licenceExpiry >= localToday(), "Enter an expiry date that hasn't passed.", "أدخل تاريخ انتهاء لم يمضِ.");
    need("experience", !!a.experience, "Select the years of experience.", "اختر سنوات الخبرة.");
  }
  // Asked for with the driver, and shown again among the documents.
  if (step === 3 || step === 4) {
    need("licenceFront", !!a.licenceFront, "Add the front of the driving licence.", "أضف وجه رخصة القيادة.");
    need("licenceBack", !!a.licenceBack, "Add the back of the driving licence.", "أضف ظهر رخصة القيادة.");
    need("nationalId", !!a.nationalId, "Add the national ID or residence permit.", "أضف الهوية الوطنية أو الإقامة.");
  }
  if (step === 4) {
    need("registration", !!a.registration, "Add the vehicle registration.", "أضف رخصة تسيير السيارة.");
    need("insurance", !!a.insurance, "Add the vehicle insurance.", "أضف تأمين السيارة.");
  }
  if (step === 5) {
    for (const service of a.services) need(`price-${service}`, /^\d{1,6}(\.\d{1,2})?$/.test(a.prices[service] ?? "") && Number(a.prices[service]) > 0, "Enter a price above zero.", "أدخل سعرًا أكبر من صفر.");
    if (a.availability === "custom") {
      need("days", a.days.length > 0, "Choose at least one day.", "اختر يومًا واحدًا على الأقل.");
      need("to", !!a.from && !!a.to && a.to > a.from, "The end time must be after the start time.", "يجب أن يكون وقت الانتهاء بعد وقت البدء.");
    }
  }
  if (step === 6) need("confirmed", a.confirmed,
    withAgreements ? "Confirm that the information is accurate and accept the agreements." : "Confirm that the information is accurate.",
    withAgreements ? "أكّد أن المعلومات صحيحة ووافق على الاتفاقيات." : "أكّد أن المعلومات صحيحة.");
  return e;
}
