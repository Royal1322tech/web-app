/// <reference types="vite/client" />
interface ImportMetaEnv {
  readonly VITE_API_BASE_URL: string;
  readonly VITE_PRICE_REDUCTION_REQUESTS_ENDPOINT?: string;
  readonly VITE_COMPLAINTS_ENDPOINT?: string;
  readonly VITE_ENABLE_STATE_PREVIEW?: string;
  /** "api" uses the Laravel B2B login; anything else keeps the demo login. */
  readonly VITE_AUTH_MODE?: string;
  /** "true" shows a Company ID field at sign-in (API mode only). */
  readonly VITE_AUTH_COMPANY_ID_ENTRY?: string;
  /** "api" sends hotel searches to the B2C search API; anything else keeps the sample catalogue. */
  readonly VITE_HOTEL_SEARCH_MODE?: string;
  /** "true" shows booking amendment requests (needs real sign-in). Set it only once the backend's B2B_BOOKING_AMENDMENTS_ENABLED is on. */
  readonly VITE_BOOKING_AMENDMENTS?: string;
  /** "page" filters only the loaded page; otherwise the sidebar filters and sorting are sent with the search. */
  readonly VITE_HOTEL_SEARCH_FILTERS?: string;
  /** "true" shows "Search for a place" on the map (backend Photon/OpenStreetMap places on the Leaflet map; on in the production build). */
  readonly VITE_ENABLE_PLACES_SEARCH?: string;
  /** Alternative dates chart on the rooms page. Off by default; "mock" is for test builds only (days come from the test page). No backend source exists yet. */
  readonly VITE_ENABLE_ALTERNATIVE_DATES?: string;
  /** Driving route in the hotel location dialog. Off by default; "mock" is for test builds only. Needs a backend routing endpoint. */
  readonly VITE_ENABLE_DRIVING_ROUTES?: string;
  /** "true" builds the simulated car-with-driver flow (demonstration only; never set in a real build). */
  readonly VITE_ENABLE_CAR_RENTAL_DEMO?: string;
  /** "true" listens for notification changes over Laravel Reverb (off by default; needs the four values below). */
  readonly VITE_REVERB_ENABLED?: string;
  /** Reverb application key (public by design, never a secret). */
  readonly VITE_REVERB_APP_KEY?: string;
  readonly VITE_REVERB_HOST?: string;
  readonly VITE_REVERB_PORT?: string;
  /** "https" (default) or "http". */
  readonly VITE_REVERB_SCHEME?: string;
  /** Seconds between unread-count checks while the tab is visible (15–600, default 60). */
  readonly VITE_NOTIFICATIONS_POLL_SECONDS?: string;
}
interface ImportMeta {
  readonly env: ImportMetaEnv;
}
