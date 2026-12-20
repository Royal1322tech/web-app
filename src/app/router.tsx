import { agencyProfileVisible, favouritesVisible } from "./hidden-features";
import { carRentalDemoEnabled } from "@/features/car-rental/with-driver/config";
import { apiAuthEnabled } from "@/features/auth/auth-config";
import { apiHotelSearchEnabled } from "@/features/hotels/hotel-search-config";
import { bookingAmendmentsEnabled } from "@/features/amendments/amendments-config";
import { DemoSessionGate } from "@/features/demo/session-gate";
import {
  PageLoadingState,
  InlineLoadingState,
} from "@/components/ui/system-state";
import { lazy, Suspense, useEffect, useRef } from "react";
import {
  createBrowserRouter,
  Navigate,
  Outlet,
  type RouteObject,
  ScrollRestoration,
  useLocation,
  useNavigation,
} from "react-router-dom";
import { LocaleProvider } from "@/features/localization/locale-provider";
import { PageTitle } from "@/components/layout/page-title";
import { MobileBottomNav } from "@/components/layout/mobile-bottom-nav";
import { FavouritesAnnouncer } from "@/features/favourites/heart-button";
import { NotificationsSync } from "@/features/notifications/notifications-store";

// Loaded when Home actually renders: signed-out visitors at "/" see Welcome instead (session gate), so
// they no longer download the home page's code before the welcome page can start.
const HomePage = lazy(() => import("@/pages/home"));
function HomeRoute() {
  return <><PageTitle en="Home" ar="الرئيسية" /><Suspense fallback={<PageLoadingState />}><HomePage /></Suspense></>;
}

function Root() {
  const { pathname } = useLocation();
  const navigation = useNavigation();
  const content = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    // A page whose top edge is a full-bleed band opts out: sliding it would uncover a strip above it.
    if (content.current?.querySelector(':scope > [data-route-entrance="none"]')) return;
    const animation = content.current?.animate(
      [{ transform: "translateY(6px)" }, { transform: "translateY(0)" }],
      { duration: 260, easing: "ease-out" },
    );
    return () => animation?.cancel();
  }, [pathname]);
  useEffect(() => {
    const privatePage = [
      "/forgot-password",
      "/verify-otp",
      "/reset-password",
      "/login/verify-otp",
      "/activate-account",
    ].includes(pathname) || pathname.startsWith("/hotels/rooms/") || pathname.startsWith("/offline-properties/") || pathname.startsWith("/amendments");
    if (!privatePage) return;
    const meta = document.createElement("meta");
    meta.name = "robots";
    meta.content = "noindex, nofollow";
    document.head.append(meta);
    return () => meta.remove();
  }, [pathname]);
  return (
    <LocaleProvider>
      {navigation.state !== "idle" && (
        <div className="route-loading">
          <InlineLoadingState />
        </div>
      )}
      <div ref={content} className="route-entrance">
        <DemoSessionGate />
      </div>
      <MobileBottomNav />
      <FavouritesAnnouncer />
      <NotificationsSync />
      <ScrollRestoration />
    </LocaleProvider>
  );
}

function RouteError() {
  return (
    <main className="registration-page">
      <h1>Unable to load this page</h1>
      <p>Please refresh and try again.</p>
      <a href="/">Return home</a>
    </main>
  );
}

function page(
  load: () => Promise<{ default: React.ComponentType }>,
  title: string,
  arabicTitle?: string,
) {
  return async () => {
    const { default: Page } = await load();
    return {
      Component: () => (
        <>
          <PageTitle en={title} ar={arabicTitle} />
          <Page />
        </>
      ),
    };
  };
}

/*
 * Transportation: airport transfers (an enquiry) and, with VITE_ENABLE_CAR_RENTAL_DEMO=true, car with driver
 * and "List your car" (src/features/car-rental/with-driver). Self-drive rental was discontinued (2026-12-13).
 */
const driver = (load: () => Promise<Record<string, unknown>>, name: string) => async () => ({ Component: (await load())[name] as React.ComponentType });
const driverSearch = () => import("@/features/car-rental/with-driver/pages-search");
const driverBooking = () => import("@/features/car-rental/with-driver/pages-booking");
/*
 * Old /car-rental addresses lead to the matching Transportation page. Self-drive addresses have none:
 * its records go to the driver requests, everything else to the Transportation page.
 */
function LegacyCarRental() {
  const { pathname, search, hash } = useLocation();
  const rest = pathname.replace(/^\/car-rental\/?/i, "").replace(/\/$/, "");
  let to = "/transportation";
  if (!rest) to += search + hash;
  else if (carRentalDemoEnabled) {
    if (/^(with-driver(\/.*)?|list-your-car)$/.test(rest)) to += `/${rest}${search}${hash}`;
    else if (/^(booking|confirmation|bookings\/[^/]+\/voucher)$/.test(rest)) to += `/with-driver/${rest}${search}${hash}`;
    else if (/^bookings(\/|$)/.test(rest)) to += "/with-driver/bookings";
  }
  return <Navigate to={to} replace />;
}
const withDriverRoutes: RouteObject[] = carRentalDemoEnabled ? [
  { path: "transportation/with-driver", lazy: driver(() => import("@/features/car-rental/with-driver/book-your-car"), "BookYourCar") },
  { path: "transportation/with-driver/search", lazy: driver(driverSearch, "CarWithDriverResults") },
  { path: "transportation/with-driver/vehicles/:id", lazy: driver(driverSearch, "CarWithDriverDetails") },
  { path: "transportation/with-driver/booking", lazy: driver(driverBooking, "CarWithDriverBooking") },
  { path: "transportation/with-driver/passengers", lazy: driver(driverBooking, "CarWithDriverPassengers") },
  { path: "transportation/with-driver/review", lazy: driver(driverBooking, "CarWithDriverReview") },
  { path: "transportation/with-driver/payment", lazy: driver(driverBooking, "CarWithDriverPayment") },
  { path: "transportation/with-driver/confirmation", lazy: driver(driverBooking, "CarWithDriverConfirmation") },
  { path: "transportation/with-driver/bookings", lazy: driver(driverBooking, "CarWithDriverBookings") },
  { path: "transportation/with-driver/bookings/:id", lazy: driver(driverBooking, "CarWithDriverBookingDetails") },
  { path: "transportation/with-driver/bookings/:id/voucher", lazy: driver(driverBooking, "CarWithDriverVoucher") },
  { path: "transportation/add-your-car", lazy: driver(() => import("@/features/partner/partner-type"), "PartnerType") },
  { path: "transportation/add-your-car/travel-agency", lazy: driver(() => import("@/features/partner/agency"), "AgencyRegistration") },
  { path: "transportation/add-your-car/car-owner", lazy: driver(() => import("@/features/partner/owner"), "OwnerRegistration") },
  { path: "transportation/add-your-car/car-owner/vehicle", lazy: driver(() => import("@/features/partner/listing"), "VehicleListing") },
  { path: "transportation/applications", lazy: driver(() => import("@/features/partner/applications"), "Applications") },
  { path: "transportation/applications/:id", lazy: driver(() => import("@/features/partner/applications"), "ApplicationDetails") },
  { path: "transportation/list-your-car", element: <Navigate to="/transportation/add-your-car" replace /> },
] : [];
const transportationRoutes: RouteObject[] = [
  {
    path: "transportation",
    lazy: page(() => import("@/pages/transportation"), "Transportation", "خدمات النقل"),
  },
  { path: "transportation/chauffeur", lazy: page(() => import("@/pages/transportation-chauffeur"), "Chauffeur Services", "خدمات النقل بسائق") },
  ...withDriverRoutes,
  { path: "car-rental/*", Component: LegacyCarRental },
];

export const router = createBrowserRouter([
  {
    Component: Root,
    ErrorBoundary: RouteError,
    HydrateFallback: PageLoadingState,
    children: [
      { index: true, Component: HomeRoute },
      { path: "contact", lazy: async () => ({ Component: (await import("@/features/enquiries/enquiry-page")).EnquiryPage }) },
      { path: "group-quotation", lazy: async () => { const { EnquiryPage } = await import("@/features/enquiries/enquiry-page"); return { Component: () => <EnquiryPage group /> }; } },
      {
        path: "welcome",
        lazy: page(() => import("@/pages/welcome"), "Welcome", "مرحبًا"),
      },
      { path: "login", lazy: page(() => import("@/pages/login"), "Partner Sign In", "تسجيل دخول الشركاء") },
      // Real sign-in, step 2. Separate from the password-recovery screen at /verify-otp.
      { path: "login/verify-otp", lazy: page(() => import("@/pages/login-verify-otp"), "Email Verification", "تأكيد البريد الإلكتروني") },
      // One-time account activation after admin approval. Public, and separate from sign-in and recovery.
      { path: "activate-account", lazy: page(() => import("@/pages/activate-account"), "Activate Account", "تفعيل الحساب") },
      {
        path: "forgot-password",
        lazy: page(() => import("@/pages/forgot-password"), "Forgot Password", "نسيت كلمة المرور"),
      },
      {
        path: "verify-otp",
        lazy: page(() => import("@/pages/verify-otp"), "Verify Code", "رمز التحقق"),
      },
      {
        path: "reset-password",
        lazy: page(() => import("@/pages/reset-password"), "Reset Password", "إعادة تعيين كلمة المرور"),
      },
      {
        path: "search",
        lazy: page(() => import("@/pages/search"), "Hotel Search", "البحث عن فنادق"),
      },
      {
        path: "favourites",
        ...(favouritesVisible ? { lazy: page(() => import("@/pages/favourites"), "Favourites", "المفضلة") } : { element: <Navigate to="/" replace /> }),
      },
      {
        path: "bookings",
        lazy: page(() => import("@/pages/bookings"), "My Bookings", "حجوزاتي"),
      },
      {
        // Booking modification requests (MOD-01): only when the build turns them on.
        path: "amendments",
        ...(bookingAmendmentsEnabled
          ? { lazy: page(() => import("@/features/amendments/components/amendments-list-page").then((m) => ({ default: m.AmendmentsListPage })), "Modification requests", "طلبات التعديل") }
          : { element: <Navigate to="/bookings" replace /> }),
      },
      {
        path: "amendments/:id",
        ...(bookingAmendmentsEnabled
          ? { lazy: page(() => import("@/features/amendments/components/amendment-detail-page").then((m) => ({ default: m.AmendmentDetailPage })), "Modification request", "طلب التعديل") }
          : { element: <Navigate to="/bookings" replace /> }),
      },
      {
        // B2B rooms → price check → review for one hotel (signed-in, API builds only).
        path: "hotels/rooms/:hid",
        lazy: page(() => import("@/pages/hotel-rooms"), "Hotel Rooms", "غرف الفندق"),
      },
      {
        // Reduce Price request for one hotel and stay (signed-in, API builds only; sending isn't available yet).
        path: "hotels/rooms/:hid/reduce-price",
        lazy: page(() => import("@/pages/reduce-price"), "Request a Lower Price", "طلب سعر أقل"),
      },
      {
        // A Royal offline property: offers → price and terms → guests → request (signed-in, API builds only).
        path: "offline-properties/:propertyId/offers",
        ...(apiAuthEnabled && apiHotelSearchEnabled
          ? { lazy: page(() => import("@/features/offline/components/offline-offers-page").then((m) => ({ default: m.OfflineOffersPage })), "Royal Offline Deal", "عرض رويال المباشر") }
          : { element: <Navigate to="/search" replace /> }),
      },
      {
        path: "hotels/:hotelId",
        lazy: async () => ({
          Component: (await import("@/pages/hotel")).default,
        }),
      },
      {
        path: "register/agency",
        lazy: async () => ({
          Component: (await import("@/pages/registration-layout")).default,
        }),
        children: [
          { index: true, element: <Navigate to="company" replace /> },
          {
            path: "company",
            lazy: page(() => import("@/pages/company"), "Company Information", "Company Information"),
          },
          {
            path: "contact",
            lazy: page(() => import("@/pages/contact"), "Contact Information", "Contact Information"),
          },
          {
            path: "documents",
            lazy: page(() => import("@/pages/documents"), "Upload Documents", "Upload Documents"),
          },
          {
            path: "review",
            lazy: page(() => import("@/pages/review"), "Review & Submit", "Review & Submit"),
          },
        ],
      },
      {
        path: "booking/summary",
        lazy: async () => ({
          Component: (await import("@/features/demo/checkout"))
            .BookingSummaryPage,
        }),
      },
      {
        path: "booking/guests",
        lazy: async () => ({
          Component: (await import("@/features/demo/checkout"))
            .GuestInformationPage,
        }),
      },
      {
        path: "booking/policy",
        lazy: async () => ({ Component: (await import("@/features/demo/checkout")).CancellationPolicyPage }),
      },
      {
        path: "booking/payment",
        lazy: async () => ({
          Component: (await import("@/features/demo/checkout")).PaymentPage,
        }),
      },
      {
        path: "booking/result",
        lazy: async () => ({
          Component: (await import("@/features/demo/checkout"))
            .BookingPreparedPage,
        }),
      },
      {
        path: "booking/result/:id",
        lazy: async () => ({
          Component: (await import("@/features/demo/checkout"))
            .BookingResultPage,
        }),
      },
      {
        path: "bookings/:id",
        // Real booking details with real sign-in; the example detail otherwise.
        lazy: async () => ({
          Component: apiAuthEnabled
            ? (await import("@/features/bookings/live/booking-detail-page")).LiveBookingDetailPage
            : (await import("@/features/demo/booking-detail")).BookingDetailPage,
        }),
      },
      {
        path: "bookings/:id/voucher",
        // Real sign-in: the booking record in the voucher layout (the API has no supplier voucher); the example otherwise.
        lazy: async () => ({
          Component: apiAuthEnabled
            ? (await import("@/features/bookings/live/live-booking-documents")).LiveVoucherPage
            : (await import("@/features/demo/checkout")).VoucherPage,
        }),
      },
      // Booking-linked support tickets: the real support API with real sign-in; the frontend demo otherwise.
      { path: "bookings/:id/tickets/new", lazy: async () => {
        if (apiAuthEnabled) return { Component: (await import("@/features/support/live-support-pages")).LiveNewTicketPage };
        const { CreateTicketPage } = await import("@/features/tickets/create-ticket-page");
        return { Component: () => <CreateTicketPage /> };
      } },
      { path: "group-requests", lazy: async () => ({ Component: (await import("@/features/group-requests/group-requests-page")).MyGroupRequestsPage }) },
      { path: "group-requests/:reference", lazy: async () => ({ Component: (await import("@/features/group-requests/group-requests-page")).GroupRequestDetailPage }) },
      { path: "tickets", lazy: async () => ({ Component: apiAuthEnabled ? (await import("@/features/support/live-support-pages")).LiveTicketsPage : (await import("@/features/tickets/tickets-page")).MyTicketsPage }) },
      { path: "tickets/:reference", lazy: async () => ({ Component: apiAuthEnabled ? (await import("@/features/support/live-support-pages")).LiveTicketDetailPage : (await import("@/features/tickets/ticket-detail-page")).TicketDetailPage }) },
      {
        path: "bookings/:id/invoice",
        handle: { workspace: true },
        // Real sign-in: the issued invoice from the API; the example otherwise.
        lazy: async () => ({ Component: apiAuthEnabled ? (await import("@/features/invoices/live-invoice-page")).LiveInvoicePage : (await import("@/features/demo/invoices")).InvoiceDetailPage }),
      },
      {
        Component: Outlet,
        handle: { workspace: true },
        children: [
          { path: "points", lazy: async () => ({ Component: (await import("@/features/demo/points")).PointsPage }) },
          // The company's customer directory (GET/POST /b2b/customers, GET /b2b/customers/{id}).
          { path: "customers", lazy: async () => ({ Component: (await import("@/features/customers/customers-pages")).CustomersPage }) },
          { path: "customers/:id", lazy: async () => ({ Component: (await import("@/features/customers/customers-pages")).CustomerDetailPage }) },
          // The company's price reduction requests (GET /b2b/price-reduction-requests).
          { path: "price-requests", lazy: async () => ({ Component: (await import("@/features/hotels/components/price-requests-page")).PriceRequestsPage }) },
          { path: "invoices", lazy: async () => ({ Component: (await import("@/features/demo/invoices")).InvoiceHistoryPage }) },
          // My Profile: the real profile (GET/PATCH /b2b/me) with real sign-in; the example otherwise.
          { path: "profile", lazy: async () => {
            // Phones get the account hub; tablets and desktops the existing profile page.
            const [{ ProfileRoute }, Details] = await Promise.all([import("@/features/account/mobile-profile"), apiAuthEnabled ? import("@/features/account/live-profile-page").then((m) => m.LiveProfilePage) : import("@/features/demo/profile-settings").then((m) => m.ProfilePage)]);
            return { Component: () => <ProfileRoute Details={Details} /> };
          } },
          { path: "account/settings", lazy: async () => ({ Component: (await import("@/features/account/account-settings-page")).AccountSettingsPage }) },
          // Agency Profile is hidden for now (see hidden-features.ts): its routes open My Profile.
          agencyProfileVisible ? {
            path: "agency",
            lazy: async () => ({
              Component: (await import("@/features/demo/account")).AgencyPage,
            }),
          } : { path: "agency", element: <Navigate to="/profile" replace /> },
          agencyProfileVisible ? {
            path: "agency/edit",
            lazy: async () => ({
              Component: (await import("@/features/demo/account"))
                .EditAgencyPage,
            }),
          } : { path: "agency/edit", element: <Navigate to="/profile" replace /> },
          {
            path: "notifications",
            // Real sign-in: the notifications API; the examples otherwise.
            lazy: async () => ({
              Component: apiAuthEnabled
                ? (await import("@/features/notifications/notifications-page")).LiveNotificationsPage
                : (await import("@/features/demo/account")).NotificationsPage,
            }),
          },
          {
            path: "verify-email",
            lazy: async () => ({
              Component: (await import("@/features/demo/account"))
                .EmailVerificationPage,
            }),
          },
          {
            path: "wallet",
            lazy: async () => ({
              Component: apiAuthEnabled
                ? (await import("@/features/finance/live-finance-pages")).LiveWalletPage
                : (await import("@/features/demo/finance")).WalletPage,
            }),
          },
          {
            path: "transactions",
            lazy: async () => ({
              Component: apiAuthEnabled
                ? (await import("@/features/finance/live-finance-pages")).LiveTransactionsPage
                : (await import("@/features/demo/finance")).TransactionsPage,
            }),
          },
        ],
      },
      ...transportationRoutes,
      { path: "*", lazy: async () => ({ Component: (await import("./not-found-page")).NotFound }) },
    ],
  },
]);
