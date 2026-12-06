/* Car-with-driver domain model. Kept apart from hotel bookings: nothing here is a hotel type. */
export const serviceTypes = ["hourly", "half_full_day", "point_to_point", "airport", "intercity"] as const;
export type ServiceType = (typeof serviceTypes)[number];

export type Bilingual = { en: string; ar: string };
export interface Place { label: string; lat?: number; lng?: number }
export interface City { id: string; name: Bilingual; lat: number; lng: number; airport?: { code: string; name: Bilingual; lat: number; lng: number } }
export interface Country { id: string; name: Bilingual; dial: string; cities: City[] }

export interface SearchCriteria {
  service: ServiceType;
  country: string;
  city: string;
  /** Intercity: the destination city. */
  toCity?: string;
  pickup: Place;
  dropoff?: Place;
  /** Airport transfers: arriving at the airport, or leaving for it. */
  direction?: "arrival" | "departure";
  flightNumber?: string;
  date: string;
  time: string;
  /** Hourly rental. */
  hours?: number;
  /** Half / full day. */
  dayType?: "half" | "full";
  passengers: number;
  luggage: number;
}

export type VehicleCategory = "economy" | "luxury" | "suv" | "family" | "van" | "minibus";
export type VehicleFeature = "ac" | "wifi" | "child_seat" | "large_luggage" | "leather" | "water" | "usb";
export interface Vehicle {
  id: string;
  name: Bilingual;
  category: VehicleCategory;
  seats: number;
  bags: number;
  transmission: "automatic" | "manual";
  features: VehicleFeature[];
  /** Photos that exist; none means a neutral "photo not available" frame. */
  images: string[];
  /** Only shown when the data source provides them. */
  rating?: { score: number; count: number };
  reviews?: { author: string; text: Bilingual; score: number }[];
  inclusions?: Bilingual[];
  overview: Bilingual;
  specs: { model: Bilingual; year?: number; fuel?: Bilingual; doors?: number };
  /** Customer tariff in US cents. A demonstration tariff, not supplier prices. */
  tariff: { hour: number; halfDay: number; fullDay: number; transfer: number; intercity: number };
}

export interface PriceLine { label: Bilingual; cents: number }
export interface Quote { lines: PriceLine[]; totalCents: number; currency: "USD" }
export interface VehicleResult { vehicle: Vehicle; quote: Quote }

export interface CancellationPolicyInfo { type: "free"; hoursBefore: number; title: Bilingual; text: Bilingual }
export interface BookingContact { fullName: string; email: string; dial: string; phone: string; company: string; requests: string }
export interface BookingDraft { vehicleId: string; contact: BookingContact; passengers: number; luggage: number }

/* Until a booking API exists a booking is only a request saved in this browser: never paid, never confirmed. */
export type DemoBookingStatus = "request_saved";
export interface TimelineEvent { key: "created" | "payment" | "confirmed" | "completed"; at: string | null; state: "done" | "upcoming" }
export interface DemoBooking {
  id: string;
  reference: string;
  createdAt: string;
  criteria: SearchCriteria;
  draft: BookingDraft;
  quote: Quote;
  status: DemoBookingStatus;
  timeline: TimelineEvent[];
}
