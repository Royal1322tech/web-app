import { useSyncExternalStore } from "react";
import { emptyContact } from "./validation";
import type { AdditionalPassenger, BookingContact, DemoBooking, PaymentMethod, SearchCriteria } from "./types";

/*
 * State of the demonstration flow: the search, the chosen vehicle, what was typed, and the simulated
 * bookings. It holds names, email addresses, phone numbers and locations, so it is kept in memory only:
 * it survives moving between pages and is gone on reload. Nothing is written to browser storage.
 */
interface State {
  criteria: SearchCriteria | null;
  vehicleId: string | null;
  contact: BookingContact;
  passengers: number;
  luggage: number;
  /** Free-text additional stops (no coordinates), trip notes, other passengers and the simulated payment choice. */
  stops: string[];
  tripRequests: string;
  additional: AdditionalPassenger[];
  paymentMethod: PaymentMethod | null;
  termsAccepted: boolean;
  bookings: DemoBooking[];
  currentBookingId: string | null;
}
const initial = (): State => ({ criteria: null, vehicleId: null, contact: emptyContact(), passengers: 1, luggage: 0, stops: [], tripRequests: "", additional: [], paymentMethod: null, termsAccepted: false, bookings: [], currentBookingId: null });

let state: State = initial();
// Earlier builds kept this state in the tab's storage; remove anything they left behind.
try { sessionStorage.removeItem("royal-vacation.car-rental-demo.v1"); } catch { /* storage blocked */ }
const listeners = new Set<() => void>();
function set(patch: Partial<State>) {
  state = { ...state, ...patch };
  listeners.forEach((listener) => listener());
}

export const carDemo = {
  get: () => state,
  setCriteria: (criteria: SearchCriteria) => set({ criteria }),
  /** Choosing a vehicle starts a fresh booking form but keeps nothing from an older vehicle's capacity. */
  selectVehicle: (vehicleId: string) => set(state.vehicleId === vehicleId ? {} : { vehicleId, termsAccepted: false, passengers: state.criteria?.passengers ?? 1, luggage: state.criteria?.luggage ?? 0 }),
  setBooking: (patch: Partial<Pick<State, "contact" | "passengers" | "luggage" | "stops" | "tripRequests" | "additional">>) => set({ ...patch, termsAccepted: false }),
  setPaymentMethod: (paymentMethod: PaymentMethod) => set({ paymentMethod }),
  setTerms: (termsAccepted: boolean) => set({ termsAccepted }),
  addBooking: (booking: DemoBooking) => set({ bookings: [booking, ...state.bookings], currentBookingId: booking.id }),
  updateBooking: (id: string, change: (booking: DemoBooking) => DemoBooking) => set({ bookings: state.bookings.map((booking) => (booking.id === id ? change(booking) : booking)) }),
  /** After a finished booking the working draft starts over; the booking itself stays. */
  resetDraft: () => set({ vehicleId: null, contact: emptyContact(), stops: [], tripRequests: "", additional: [], paymentMethod: null, termsAccepted: false }),
};
export function useCarDemo(): State {
  return useSyncExternalStore((listener) => { listeners.add(listener); return () => listeners.delete(listener); }, () => state, () => state);
}
