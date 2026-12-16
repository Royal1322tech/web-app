import type { PreferenceCurrency } from "@/features/preferences/travel-preferences";
import { mockAirportFee, mockTariff } from "./mock-tariffs";
import type { PriceLine, Quote, SearchCriteria, Vehicle } from "./types";

/**
 * Mock customer price for a vehicle and trip from that currency's own table (no conversion). Fixed fares per service: nothing
 * here depends on a distance or journey time, because none is known.
 */
export function quoteFor(vehicle: Vehicle, criteria: SearchCriteria, currency: PreferenceCurrency): Quote {
  const t = mockTariff(vehicle.id, currency);
  if (!t) throw new Error(`No mock tariff for ${vehicle.id}`);
  const lines: PriceLine[] = [];
  switch (criteria.service) {
    case "hourly": {
      const hours = criteria.hours ?? 2;
      lines.push({ label: { en: `Hourly rental (${hours} hours)`, ar: `تأجير بالساعة (${hours} ساعات)` }, amount: t.hour * hours });
      break;
    }
    case "half_full_day":
      lines.push(criteria.dayType === "full" ? { label: { en: "Full-day rental (8 hours)", ar: "تأجير يوم كامل (8 ساعات)" }, amount: t.fullDay } : { label: { en: "Half-day rental (4 hours)", ar: "تأجير نصف يوم (4 ساعات)" }, amount: t.halfDay });
      break;
    case "point_to_point":
      lines.push({ label: { en: "Point-to-point transfer", ar: "انتقال من نقطة إلى نقطة" }, amount: t.transfer });
      break;
    case "airport":
      lines.push({ label: { en: "Airport transfer", ar: "انتقال المطار" }, amount: t.transfer }, { label: { en: "Airport service fee", ar: "رسوم خدمة المطار" }, amount: mockAirportFee(currency) });
      break;
    case "intercity":
      lines.push({ label: { en: "Intercity transfer", ar: "انتقال بين المدن" }, amount: t.intercity });
      break;
  }
  return { lines, total: lines.reduce((sum, line) => sum + line.amount, 0), currency };
}
