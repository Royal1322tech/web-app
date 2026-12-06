import { useSyncExternalStore } from "react";
import { emptyContact } from "./validation";
import type { BookingContact, DemoBooking, SearchCriteria } from "./types";

/*
 * Session-only state of the demonstration flow: the search, the chosen vehicle, what was typed, and the
 * simulated bookings. It lives in this tab's sessionStorage and holds no payment or card data.
 */
interface State {
  criteria: SearchCriteria | null;
  vehicleId: string | null;
  contact: BookingContact;
  passengers: number;
  luggage: number;
  termsAccepted: boolean;
  bookings: DemoBooking[];
  currentBookingId: string | null;
}
const KEY = "royal-vacation.car-rental-demo.v1";
const initial = (): State => ({ criteria: null, vehicleId: null, contact: emptyContact(), passengers: 1, luggage: 0, termsAccepted: false, bookings: [], currentBookingId: null });

function read(): State {
  try {
    const parsed = JSON.parse(sessionStorage.getItem(KEY) ?? "null") as Partial<State> | null;
    return parsed && typeof parsed === "object" ? { ...initial(), ...parsed } : initial();
  } catch { return initial(); }
}
let state: State = typeof sessionStorage === "undefined" ? initial() : read();
const listeners = new Set<() => void>();
function set(patch: Partial<State>) {
  state = { ...state, ...patch };
  try { sessionStorage.setItem(KEY, JSON.stringify(state)); } catch { /* storage blocked: the flow still works in memory */ }
  listeners.forEach((listener) => listener());
}

export const carDemo = {
  get: () => state,
  setCriteria: (criteria: SearchCriteria) => set({ criteria }),
  /** Choosing a vehicle starts a fresh booking form but keeps nothing from an older vehicle's capacity. */
  selectVehicle: (vehicleId: string) => set(state.vehicleId === vehicleId ? {} : { vehicleId, termsAccepted: false, passengers: state.criteria?.passengers ?? 1, luggage: state.criteria?.luggage ?? 0 }),
  setBooking: (patch: Partial<Pick<State, "contact" | "passengers" | "luggage">>) => set({ ...patch, termsAccepted: false }),
  setTerms: (termsAccepted: boolean) => set({ termsAccepted }),
  addBooking: (booking: DemoBooking) => set({ bookings: [booking, ...state.bookings], currentBookingId: booking.id }),
  updateBooking: (id: string, change: (booking: DemoBooking) => DemoBooking) => set({ bookings: state.bookings.map((booking) => (booking.id === id ? change(booking) : booking)) }),
  /** After a finished booking the working draft starts over; the booking itself stays. */
  resetDraft: () => set({ vehicleId: null, contact: emptyContact(), termsAccepted: false }),
};
export function useCarDemo(): State {
  return useSyncExternalStore((listener) => { listeners.add(listener); return () => listeners.delete(listener); }, () => state, () => state);
}
