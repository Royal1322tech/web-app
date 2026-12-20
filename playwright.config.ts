import { defineConfig } from "@playwright/test";
// .env.production turns Reverb on for staging; test builds keep it off so none reaches the real socket.
const noReverb = { VITE_REVERB_ENABLED: "" };

export default defineConfig({
  testDir: "./tests",
  fullyParallel: true,
  workers: 2,
  timeout: 45000,
  use: {
    baseURL: process.env.PLAYWRIGHT_BASE_URL || "http://127.0.0.1:4173",
    trace: "retain-on-failure",
    viewport: { width: 1440, height: 1000 },
  },
  webServer: process.env.PLAYWRIGHT_BASE_URL
    ? undefined
    : [
        {
          command: "npm run build && npm run preview -- --host 127.0.0.1 --port 4173 --strictPort",
          url: "http://127.0.0.1:4173",
          reuseExistingServer: false,
          timeout: 120000,
          // Browser checks exercise the developer-only interface state previews.
          // The demo build stays in demo mode even though .env.production enables real sign-in.
          env: { ...noReverb, VITE_ENABLE_STATE_PREVIEW: "true", VITE_AUTH_MODE: "demo", VITE_AUTH_COMPANY_ID_ENTRY: "", VITE_HOTEL_SEARCH_MODE: "", VITE_ENABLE_CAR_RENTAL_DEMO: "" },
        },
        // Real-sign-in builds for tests/auth-integration.spec.ts. The API base is a reserved test
        // domain that never resolves, and every request to it is answered by the test's mocks.
        ...[
          { port: 4174, outDir: "dist-auth-api", companyIdEntry: "true" },
          { port: 4175, outDir: "dist-auth-blocked", companyIdEntry: "" },
          // tests/b2b-hotel-search.spec.ts: real sign-in plus the company (B2B) hotel search.
          // The page-only filter fallback (VITE_HOTEL_SEARCH_FILTERS=page); staging uses server filters.
          // Also builds the mock-tested "Search for a place" (off in every real build).
          { port: 4176, outDir: "dist-hotel-api", companyIdEntry: "true", hotelSearch: "api", searchFilters: "page", places: "true" },
          // tests/b2b-hotel-filters-server.spec.ts: the default, with the sidebar filters sent to the search.
          { port: 4177, outDir: "dist-hotel-filters", companyIdEntry: "true", hotelSearch: "api", searchFilters: "server" },
          // tests/alternative-dates.spec.ts: the chart with test-supplied days (VITE_ENABLE_ALTERNATIVE_DATES=mock, never in a real build).
          // Also the mocked driving route in the hotel location dialog (VITE_ENABLE_DRIVING_ROUTES=mock, never in a real build).
          { port: 4178, outDir: "dist-alt-dates", companyIdEntry: "true", hotelSearch: "api", searchFilters: "server", altDates: "mock", routes: "mock" },
          // tests/booking-amendments.spec.ts: booking modification requests on (VITE_BOOKING_AMENDMENTS=true). Every other build leaves them out.
          { port: 4181, outDir: "dist-amendments", companyIdEntry: "true", hotelSearch: "api", searchFilters: "server", amendments: "true" },
        ].map(({ port, outDir, companyIdEntry, hotelSearch = "", searchFilters = "", places = "", altDates = "", routes = "", amendments = "" }) => ({
          command: `npx vite build --outDir ${outDir} --emptyOutDir && npx vite preview --outDir ${outDir} --host 127.0.0.1 --port ${port} --strictPort`,
          url: `http://127.0.0.1:${port}`,
          reuseExistingServer: false,
          timeout: 120000,
          env: { ...noReverb, VITE_AUTH_MODE: "api", VITE_AUTH_COMPANY_ID_ENTRY: companyIdEntry, VITE_HOTEL_SEARCH_MODE: hotelSearch, VITE_HOTEL_SEARCH_FILTERS: searchFilters, VITE_ENABLE_PLACES_SEARCH: places, VITE_ENABLE_ALTERNATIVE_DATES: altDates, VITE_ENABLE_DRIVING_ROUTES: routes, VITE_BOOKING_AMENDMENTS: amendments, VITE_API_BASE_URL: "https://api.royal.test", VITE_ENABLE_CAR_RENTAL_DEMO: "" },
        })),
        // tests/car-rental-with-driver.spec.ts: the simulated car-with-driver flow (VITE_ENABLE_CAR_RENTAL_DEMO=true, never in a real build).
        {
          command: "npx vite build --outDir dist-car-demo --emptyOutDir && npx vite preview --outDir dist-car-demo --host 127.0.0.1 --port 4179 --strictPort",
          url: "http://127.0.0.1:4179",
          reuseExistingServer: false,
          timeout: 120000,
          env: { ...noReverb, VITE_AUTH_MODE: "demo", VITE_AUTH_COMPANY_ID_ENTRY: "", VITE_HOTEL_SEARCH_MODE: "", VITE_ENABLE_CAR_RENTAL_DEMO: "true" },
        },
        // tests/notifications-reverb.spec.ts: Reverb on, against a reserved test host whose WebSocket the
        // tests answer (page.routeWebSocket). Never a real key or the staging host.
        {
          command: "npx vite build --outDir dist-reverb --emptyOutDir && npx vite preview --outDir dist-reverb --host 127.0.0.1 --port 4180 --strictPort",
          url: "http://127.0.0.1:4180",
          reuseExistingServer: false,
          timeout: 120000,
          env: { VITE_AUTH_MODE: "api", VITE_AUTH_COMPANY_ID_ENTRY: "true", VITE_HOTEL_SEARCH_MODE: "api", VITE_API_BASE_URL: "https://api.royal.test", VITE_ENABLE_CAR_RENTAL_DEMO: "", VITE_REVERB_ENABLED: "true", VITE_REVERB_APP_KEY: "test-public-key", VITE_REVERB_HOST: "ws.royal.test", VITE_REVERB_PORT: "443", VITE_REVERB_SCHEME: "https", VITE_NOTIFICATIONS_POLL_SECONDS: "60" },
        },
      ],
});
