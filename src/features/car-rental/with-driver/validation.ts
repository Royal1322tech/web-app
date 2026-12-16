import { z } from "zod";
import { localToday } from "@/features/home/schemas/hotel-search.schema";
import { countries } from "./mock-data";
import { serviceTypes, type AdditionalPassenger, type BookingContact, type SearchCriteria, type Vehicle } from "./types";

type T = (en: string, ar: string) => string;
export type Errors = Record<string, string>;

const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
const validDate = (value: string) => /^\d{4}-\d{2}-\d{2}$/.test(value) && Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value;
export const nowHHMM = () => { const now = new Date(); return `${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`; };

export const emptyCriteria = (): SearchCriteria => ({
  service: "hourly", country: "eg", city: "cairo", pickup: { label: "" }, date: "", time: "", hours: 4, dayType: "full",
  direction: "arrival", passengers: 1, luggage: 0,
});

export const countryOf = (id: string) => countries.find((country) => country.id === id);
export const cityOf = (country: string, city: string) => countryOf(country)?.cities.find((item) => item.id === city);

/** Only the fields the chosen service uses are checked, and only those are kept. */
export function validateCriteria(c: SearchCriteria, t: T): Errors {
  const e: Errors = {};
  if (!serviceTypes.includes(c.service)) e.service = t("Choose a service.", "اختر الخدمة.");
  if (!countryOf(c.country)) e.country = t("Select a country.", "اختر الدولة.");
  if (!cityOf(c.country, c.city)) e.city = t("Select a city.", "اختر المدينة.");
  const needsDropoff = c.service === "point_to_point" || c.service === "intercity";
  if (!c.pickup.label.trim()) e.pickup = c.service === "airport" ? t("Enter the hotel or address.", "أدخل الفندق أو العنوان.") : t("Enter the pick-up location.", "أدخل موقع الاستلام.");
  if (needsDropoff && !c.dropoff?.label.trim()) e.dropoff = t("Enter the drop-off location.", "أدخل موقع التوصيل.");
  if (c.service === "intercity") {
    if (!c.toCity || !cityOf(c.country, c.toCity)) e.toCity = t("Select the destination city.", "اختر مدينة الوجهة.");
    else if (c.toCity === c.city) e.toCity = t("Choose a different city from the origin.", "اختر مدينة مختلفة عن مدينة الانطلاق.");
  }
  if (c.service === "hourly" && !(c.hours && c.hours >= 2 && c.hours <= 12)) e.hours = t("Choose a duration of 2 to 12 hours.", "اختر مدة من 2 إلى 12 ساعة.");
  if (c.service === "half_full_day" && c.dayType !== "half" && c.dayType !== "full") e.dayType = t("Choose half or full day.", "اختر نصف يوم أو يومًا كاملًا.");
  if (c.service === "airport" && c.flightNumber && !/^[A-Za-z0-9 -]{2,10}$/.test(c.flightNumber.trim())) e.flightNumber = t("Enter a valid flight number.", "أدخل رقم رحلة صحيحًا.");
  if (!validDate(c.date)) e.date = t("Select the pick-up date.", "اختر تاريخ الاستلام.");
  else if (c.date < localToday()) e.date = t("Choose today or a future date.", "اختر اليوم أو تاريخًا لاحقًا.");
  if (!TIME.test(c.time)) e.time = t("Select the pick-up time.", "اختر وقت الاستلام.");
  else if (!e.date && c.date === localToday() && c.time <= nowHHMM()) e.time = t("Choose a time later than now.", "اختر وقتًا لاحقًا من الآن.");
  if (!Number.isInteger(c.passengers) || c.passengers < 1 || c.passengers > 16) e.passengers = t("Passengers: 1 to 16.", "الركاب: من 1 إلى 16.");
  if (!Number.isInteger(c.luggage) || c.luggage < 0 || c.luggage > 10) e.luggage = t("Luggage: 0 to 10.", "الحقائب: من 0 إلى 10.");
  return e;
}

/** Drops the fields the service doesn't use, so a changed service can't carry stale values. */
export function normalizeCriteria(c: SearchCriteria): SearchCriteria {
  const base = { service: c.service, country: c.country, city: c.city, pickup: { ...c.pickup, label: c.pickup.label.trim() }, date: c.date, time: c.time, passengers: c.passengers, luggage: c.luggage };
  switch (c.service) {
    case "hourly": return { ...base, hours: c.hours };
    case "half_full_day": return { ...base, dayType: c.dayType };
    case "point_to_point": return { ...base, dropoff: c.dropoff && { ...c.dropoff, label: c.dropoff.label.trim() } };
    case "airport": return { ...base, direction: c.direction ?? "arrival", flightNumber: c.flightNumber?.trim() || undefined };
    case "intercity": return { ...base, toCity: c.toCity, dropoff: c.dropoff && { ...c.dropoff, label: c.dropoff.label.trim() } };
  }
}

export const emptyContact = (): BookingContact => ({ fullName: "", email: "", dial: "+20", phone: "", nationality: "", company: "", requests: "" });

const contactSchema = z.object({
  fullName: z.string().trim().min(2).max(120),
  email: z.string().trim().max(254).pipe(z.email()),
  phone: z.string().trim().regex(/^\d{6,14}$/),
  nationality: z.string().trim().min(2).max(3),
  company: z.string().trim().max(120),
  requests: z.string().max(500),
});

export function validateBooking(contact: BookingContact, passengers: number, luggage: number, vehicle: Vehicle, t: T, additional: AdditionalPassenger[] = []): Errors {
  const e: Errors = {};
  const parsed = contactSchema.safeParse({ ...contact, phone: contact.phone.replace(/[\s()-]/g, "") });
  if (!parsed.success) for (const issue of parsed.error.issues) {
    const key = String(issue.path[0]);
    e[key] = key === "fullName" ? t("Enter your full name.", "أدخل اسمك الكامل.") : key === "email" ? t("Enter a valid email address.", "أدخل بريدًا إلكترونيًا صحيحًا.") : key === "nationality" ? t("Select the nationality.", "اختر الجنسية.") : key === "phone" ? t("Enter a valid phone number (digits only, 6 to 14).", "أدخل رقم هاتف صحيحًا (أرقام فقط، من 6 إلى 14).") : key === "requests" ? t("Use 500 characters or fewer.", "استخدم 500 حرف أو أقل.") : t("Check this field.", "تحقق من هذا الحقل.");
  }
  additional.forEach((person, index) => {
    if (person.name.trim().length < 2) e[`extra-${index}-name`] = t("Enter the passenger's full name.", "أدخل الاسم الكامل للراكب.");
    if (!person.nationality) e[`extra-${index}-nationality`] = t("Select the nationality.", "اختر الجنسية.");
  });
  if (passengers < 1 || passengers > vehicle.seats) e.passengers = t(`This vehicle seats up to ${vehicle.seats} passengers.`, `تتسع هذه السيارة حتى ${vehicle.seats} ركاب.`);
  if (luggage < 0 || luggage > vehicle.bags) e.luggage = t(`This vehicle carries up to ${vehicle.bags} bags.`, `تتسع هذه السيارة حتى ${vehicle.bags} حقائب.`);
  return e;
}

/** Step 2: the additional stops and the trip notes. Stops are free text: no coordinates are invented for them. */
export function validateTrip(stops: string[], tripRequests: string, t: T): Errors {
  const e: Errors = {};
  stops.forEach((stop, index) => { if (stop.trim().length < 2) e[`stop-${index}`] = t("Enter the stop, or remove it.", "أدخل نقطة التوقف أو احذفها."); });
  if (tripRequests.length > 500) e.tripRequests = t("Special requests: up to 500 characters.", "الطلبات الخاصة: حتى 500 حرف.");
  return e;
}
