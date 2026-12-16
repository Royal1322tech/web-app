import type { Bilingual, SearchCriteria } from "./types";

/*
 * The rental packages offered for a chauffeur booking. Hourly, half day, full day and extended day map
 * onto the services the demonstration tariff can price. Multi-day and custom trips have no tariff, so
 * they go to an enquiry instead of a price.
 */
export type PackageId = "hourly" | "half" | "full" | "extended" | "multi" | "custom" | "transfer";
export interface PackageInfo { id: PackageId; name: Bilingual; duration: Bilingual; bookable: boolean }

export const packageList: PackageInfo[] = [
  { id: "hourly", name: { en: "Hourly Rental", ar: "تأجير بالساعة" }, duration: { en: "2 to 11 hours", ar: "من 2 إلى 11 ساعة" }, bookable: true },
  { id: "half", name: { en: "Half Day (4h)", ar: "نصف يوم (4 ساعات)" }, duration: { en: "4 hours", ar: "4 ساعات" }, bookable: true },
  { id: "full", name: { en: "Full Day (8h)", ar: "يوم كامل (8 ساعات)" }, duration: { en: "8 hours", ar: "8 ساعات" }, bookable: true },
  { id: "extended", name: { en: "Extended Day (12h)", ar: "يوم ممتد (12 ساعة)" }, duration: { en: "12 hours", ar: "12 ساعة" }, bookable: true },
  { id: "multi", name: { en: "Multi-Day", ar: "عدة أيام" }, duration: { en: "More than one day", ar: "أكثر من يوم" }, bookable: false },
  { id: "custom", name: { en: "Custom Package", ar: "باقة مخصصة" }, duration: { en: "Request a quote", ar: "اطلب عرض سعر" }, bookable: false },
];
export const transferPackage: PackageInfo = { id: "transfer", name: { en: "Fixed-fare transfer", ar: "انتقال بسعر ثابت" }, duration: { en: "One journey", ar: "رحلة واحدة" }, bookable: true };

/** The package a trip currently corresponds to. */
export function packageOf(criteria: SearchCriteria): PackageId {
  if (criteria.service === "hourly") return (criteria.hours ?? 0) >= 12 ? "extended" : "hourly";
  if (criteria.service === "half_full_day") return criteria.dayType === "full" ? "full" : "half";
  return "transfer";
}
export const isPackageService = (criteria: SearchCriteria) => criteria.service === "hourly" || criteria.service === "half_full_day";

/** The search criteria for a chosen package; pick-up, date and passengers are kept. */
export function applyPackage(criteria: SearchCriteria, id: PackageId): SearchCriteria {
  const { service: _service, hours: _hours, dayType: _dayType, ...rest } = criteria;
  void _service; void _hours; void _dayType;
  switch (id) {
    case "hourly": return { ...rest, service: "hourly", hours: criteria.service === "hourly" && (criteria.hours ?? 0) >= 2 && (criteria.hours ?? 0) < 12 ? criteria.hours : 4 };
    case "extended": return { ...rest, service: "hourly", hours: 12 };
    case "half": return { ...rest, service: "half_full_day", dayType: "half" };
    case "full": return { ...rest, service: "half_full_day", dayType: "full" };
    default: return criteria;
  }
}
