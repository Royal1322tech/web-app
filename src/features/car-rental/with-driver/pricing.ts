import type { PriceLine, Quote, SearchCriteria, Vehicle } from "./types";

const FEE_CENTS = 2000;

/**
 * Customer price for a vehicle and trip from the demonstration tariff. Fixed fares per service: nothing
 * here depends on a distance or journey time, because none is known.
 */
export function quoteFor(vehicle: Vehicle, criteria: SearchCriteria): Quote {
  const t = vehicle.tariff;
  const lines: PriceLine[] = [];
  switch (criteria.service) {
    case "hourly": {
      const hours = criteria.hours ?? 2;
      lines.push({ label: { en: `Hourly rental (${hours} hours)`, ar: `تأجير بالساعة (${hours} ساعات)` }, cents: t.hour * hours });
      break;
    }
    case "half_full_day":
      lines.push(criteria.dayType === "full" ? { label: { en: "Full-day rental (10 hours)", ar: "تأجير يوم كامل (10 ساعات)" }, cents: t.fullDay } : { label: { en: "Half-day rental (5 hours)", ar: "تأجير نصف يوم (5 ساعات)" }, cents: t.halfDay });
      break;
    case "point_to_point":
      lines.push({ label: { en: "Point-to-point transfer", ar: "انتقال من نقطة إلى نقطة" }, cents: t.transfer });
      break;
    case "airport":
      lines.push({ label: { en: "Airport transfer", ar: "انتقال المطار" }, cents: t.transfer }, { label: { en: "Airport service fee", ar: "رسوم خدمة المطار" }, cents: FEE_CENTS });
      break;
    case "intercity":
      lines.push({ label: { en: "Intercity transfer", ar: "انتقال بين المدن" }, cents: t.intercity });
      break;
  }
  return { lines, totalCents: lines.reduce((sum, line) => sum + line.cents, 0), currency: "USD" };
}
