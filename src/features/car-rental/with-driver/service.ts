import type { PreferenceCurrency } from "@/features/preferences/travel-preferences";
import { carRentalDemoEnabled } from "./config";
import { quoteFor } from "./pricing";
import { cancellationPolicy, vehicles as inventory } from "./mock-data";
import type { BookingDraft, CancellationPolicyInfo, DemoBooking, Quote, SearchCriteria, TimelineEvent, Vehicle, VehicleResult } from "./types";

/*
 * The car-with-driver service boundary. Screens only talk to this interface. The demonstration
 * adapter below simulates everything in the browser; a real backend adapter would implement the same
 * interface (no endpoint exists yet, and none is assumed). See docs/CAR_RENTAL_DEMO.md.
 */
export interface CarRentalService {
  searchVehicles(criteria: SearchCriteria, currency: PreferenceCurrency, signal?: AbortSignal): Promise<VehicleResult[]>;
  getVehicle(id: string): Promise<Vehicle | null>;
  similarVehicles(id: string, criteria: SearchCriteria, currency: PreferenceCurrency): Promise<VehicleResult[]>;
  quote(vehicleId: string, criteria: SearchCriteria, currency: PreferenceCurrency): Promise<Quote | null>;
  cancellationPolicy(vehicleId: string): Promise<CancellationPolicyInfo>;
  /** Makes a booking request that is kept in memory only. It takes no payment and sends nothing anywhere. */
  saveRequest(input: { criteria: SearchCriteria; draft: BookingDraft; quote: Quote }): Promise<DemoBooking>;
}

const wait = (ms: number, signal?: AbortSignal) => new Promise<void>((resolve, reject) => {
  const timer = setTimeout(resolve, ms);
  signal?.addEventListener("abort", () => { clearTimeout(timer); reject(new DOMException("Aborted", "AbortError")); }, { once: true });
});
/** Simulated latency, so loading states are real. Zero in tests that ask for it. */
const delay = (): number => (typeof window !== "undefined" ? (window as { __carDemoDelayMs?: number }).__carDemoDelayMs : undefined) ?? 350;
/** A test hook for the error state: the next search fails once. */
const failNext = () => { const w = window as { __carDemoFailSearch?: boolean }; const fail = !!w.__carDemoFailSearch; w.__carDemoFailSearch = false; return fail; };

const fits = (vehicle: Vehicle, criteria: SearchCriteria) => vehicle.seats >= criteria.passengers && vehicle.bags >= criteria.luggage;

function timeline(at: string): TimelineEvent[] {
  return [
    { key: "created", at, state: "done" },
    { key: "payment", at: null, state: "upcoming" },
    { key: "confirmed", at: null, state: "upcoming" },
    { key: "completed", at: null, state: "upcoming" },
  ];
}

const demoService: CarRentalService = {
  async searchVehicles(criteria, currency, signal) {
    await wait(delay(), signal);
    if (failNext()) throw new Error("Demo search failure");
    return inventory.filter((vehicle) => fits(vehicle, criteria)).map((vehicle) => ({ vehicle, quote: quoteFor(vehicle, criteria, currency) }));
  },
  async getVehicle(id) { return inventory.find((vehicle) => vehicle.id === id) ?? null; },
  async similarVehicles(id, criteria, currency) {
    return inventory.filter((vehicle) => vehicle.id !== id && fits(vehicle, criteria)).slice(0, 4).map((vehicle) => ({ vehicle, quote: quoteFor(vehicle, criteria, currency) }));
  },
  async quote(vehicleId, criteria, currency) {
    const vehicle = inventory.find((item) => item.id === vehicleId);
    return vehicle ? quoteFor(vehicle, criteria, currency) : null;
  },
  async cancellationPolicy() { return cancellationPolicy; },
  async saveRequest({ criteria, draft, quote }) {
    await wait(Math.min(delay(), 400));
    const at = new Date().toISOString();
    const id = `req-${crypto.randomUUID().slice(0, 8)}`;
    return { id, reference: `CR-REQ-${id.slice(4).toUpperCase()}`, createdAt: at, criteria, draft, quote, status: "request_saved", timeline: timeline(at) };
  },
};

/** The service for this build. Without the demo flag there is none: nothing simulated can run. */
export function getCarRentalService(): CarRentalService {
  if (!carRentalDemoEnabled) throw new Error("The car rental demonstration is not enabled in this build.");
  return demoService;
}
