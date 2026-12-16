import type { PreferenceCurrency } from "@/features/preferences/travel-preferences";
import type { Tariff } from "./types";

/*
 * MOCK PRICES for the demonstration only. Not supplier prices, not commercial pricing and not derived from
 * any exchange rate: every currency has its own hand-written table, and nothing is ever converted. A
 * pricing backend replaces this whole module.
 *
 * Columns: hourly rate, half-day package (4 h), full-day package (8 h), transfer, intercity.
 * The half-day and full-day figures were written when those packages were 5 h and 10 h; the commercial
 * prices for 4 h and 8 h are still to be decided (PROJECT_STATUS.md).
 */
type Row = readonly [hour: number, halfDay: number, fullDay: number, transfer: number, intercity: number];
type VehicleId = "economy-sedan" | "luxury-sedan" | "premium-suv" | "family-car" | "passenger-van" | "minibus";
interface CurrencyTable { airportFee: number; vehicles: Record<VehicleId, Row> }

const tables: Record<PreferenceCurrency, CurrencyTable> = {
  USD: { airportFee: 20, vehicles: { "economy-sedan": [18, 79, 135, 40, 162], "luxury-sedan": [30, 132, 225, 66, 270], "premium-suv": [34, 150, 255, 75, 306], "family-car": [38, 167, 285, 84, 342], "passenger-van": [45, 198, 338, 99, 405], minibus: [70, 308, 525, 154, 630] } },
  EGP: { airportFee: 900, vehicles: { "economy-sedan": [850, 3600, 6200, 1900, 7500], "luxury-sedan": [1450, 6100, 10500, 3200, 12800], "premium-suv": [1650, 6900, 11800, 3600, 14500], "family-car": [1850, 7700, 13200, 4100, 16200], "passenger-van": [2200, 9200, 15700, 4800, 19200], minibus: [3400, 14200, 24500, 7500, 29900] } },
  SAR: { airportFee: 75, vehicles: { "economy-sedan": [70, 295, 500, 155, 610], "luxury-sedan": [115, 495, 840, 250, 1010], "premium-suv": [130, 560, 950, 280, 1150], "family-car": [145, 625, 1070, 315, 1280], "passenger-van": [170, 740, 1260, 370, 1520], minibus: [265, 1150, 1950, 580, 2350] } },
  AED: { airportFee: 70, vehicles: { "economy-sedan": [65, 290, 495, 150, 595], "luxury-sedan": [110, 485, 825, 245, 990], "premium-suv": [125, 550, 935, 275, 1125], "family-car": [140, 615, 1045, 310, 1255], "passenger-van": [165, 725, 1240, 365, 1485], minibus: [260, 1130, 1925, 565, 2310] } },
  EUR: { airportFee: 18, vehicles: { "economy-sedan": [17, 72, 125, 37, 148], "luxury-sedan": [28, 122, 205, 60, 250], "premium-suv": [32, 138, 235, 69, 280], "family-car": [35, 154, 260, 77, 315], "passenger-van": [42, 182, 310, 90, 372], minibus: [64, 282, 480, 140, 578] } },
  KWD: { airportFee: 6, vehicles: { "economy-sedan": [6, 25, 42, 12, 50], "luxury-sedan": [9, 40, 68, 20, 83], "premium-suv": [11, 46, 78, 23, 94], "family-car": [12, 51, 88, 26, 105], "passenger-van": [14, 61, 104, 30, 125], minibus: [22, 95, 162, 48, 195] } },
};

export const mockAirportFee = (currency: PreferenceCurrency) => tables[currency].airportFee;
export function mockTariff(vehicleId: string, currency: PreferenceCurrency): Tariff | undefined {
  const row = tables[currency].vehicles[vehicleId as VehicleId];
  if (!row) return undefined;
  const [hour, halfDay, fullDay, transfer, intercity] = row;
  return { hour, halfDay, fullDay, transfer, intercity };
}
