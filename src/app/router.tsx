import { agencyProfileVisible, favouritesVisible } from "./hidden-features";
import { carRentalDemoEnabled } from "@/features/car-rental/with-driver/config";
import { apiAuthEnabled } from "@/features/auth/auth-config";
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
    ].includes(pathname) || pathname.startsWith("/hotels/rooms/");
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
 * Car rental routes. The self-drive module is always there. VITE_ENABLE_CAR_RENTAL_DEMO=true adds
 * car with driver under /car-rental/with-driver and "List your car" (src/features/car-rental/with-driver);
 * it never replaces a self-drive route.
 */
const driver = (load: () => Promise<Record<string, unknown>>, name: string) => async () => ({ Component: (await load())[name] as React.ComponentType });
const driverSearch = () => import("@/features/car-rental/with-driver/pages-search");
const driverBooking = () => import("@/features/car-rental/with-driver/pages-booking");
/** Addresses car with driver had before it moved under /car-rental/with-driver. */
function MovedToWithDriver() {
  const { pathname, search, hash } = useLocation();
  return <Navigate to={pathname.replace("/car-rental/", "/car-rental/with-driver/") + search + hash} replace />;
}
const withDriverRoutes: RouteObject[] = carRentalDemoEnabled ? [
  { path: "car-rental/with-driver", element: <Navigate to="/car-rental?type=with-driver" replace /> },
  { path: "car-rental/with-driver/search", lazy: driver(driverSearch, "CarWithDriverResults") },
  { path: "car-rental/with-driver/vehicles/:id", lazy: driver(driverSearch, "CarWithDriverDetails") },
  { path: "car-rental/with-driver/booking", lazy: driver(driverBooking, "CarWithDriverBooking") },
  { path: "car-rental/with-driver/review", lazy: driver(driverBooking, "CarWithDriverReview") },
  { path: "car-rental/with-driver/payment", lazy: driver(driverBooking, "CarWithDriverPayment") },
  { path: "car-rental/with-driver/confirmation", lazy: driver(driverBooking, "CarWithDriverConfirmation") },
  { path: "car-rental/with-driver/bookings", lazy: driver(driverBooking, "CarWithDriverBookings") },
  { path: "car-rental/with-driver/bookings/:id", lazy: driver(driverBooking, "CarWithDriverBookingDetails") },
  { path: "car-rental/with-driver/bookings/:id/voucher", lazy: driver(driverBooking, "CarWithDriverVoucher") },
  { path: "car-rental/list-your-car", lazy: driver(() => import("@/features/car-rental/with-driver/list-car/page"), "ListYourCar") },
  { path: "car-rental/booking", Component: MovedToWithDriver },
  { path: "car-rental/confirmation", Component: MovedToWithDriver },
  { path: "car-rental/bookings/:id/voucher", Component: MovedToWithDriver },
] : [];
const carRentalRoutes: RouteObject[] = [
  {
    path: "car-rental",
    lazy: page(() => import("@/pages/car-rental"), "Car Rental", "تأجير السيارات"),
  },
  {
    path: "car-rental/search",
    lazy: async () => ({
      Component: (await import("@/features/car-rental/rental-results"))
        .RentalSearchPage,
    }),
  },
  {
    path: "car-rental/vehicles/:id",
    lazy: async () => ({
      Component: (await import("@/features/car-rental/rental-details"))
        .VehicleDetailsPage,
    }),
  },
  {
    path: "car-rental/summary",
    lazy: async () => ({
      Component: (await import("@/features/car-rental/rental-flow"))
        .RentalSummaryPage,
    }),
  },
  {
    path: "car-rental/driver",
    lazy: async () => ({
      Component: (await import("@/features/car-rental/rental-passenger"))
        .RentalDriverPage,
    }),
  },
  {
    path: "car-rental/review",
    lazy: async () => ({ Component: (await import("@/features/car-rental/rental-review")).RentalReviewPage }),
  },
  {
    path: "car-rental/payment",
    lazy: async () => ({
      Component: (await import("@/features/car-rental/rental-flow"))
        .RentalPaymentPage,
    }),
  },
  {
    path: "car-rental/bookings",
    lazy: async () => ({
      Component: (await import("@/features/car-rental/rental-flow"))
        .RentalBookingsPage,
    }),
  },
  {
    path: "car-rental/bookings/:id",
    lazy: async () => ({
      Component: (await import("@/features/car-rental/rental-flow"))
        .RentalBookingDetailsPage,
    }),
  },
  ...withDriverRoutes,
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
        return { Component: () => <CreateTicketPage bookingType="hotel" /> };
      } },
      { path: "car-rental/bookings/:id/tickets/new", lazy: async () => { const { CreateTicketPage } = await import("@/features/tickets/create-ticket-page"); return { Component: () => <CreateTicketPage bookingType="rental" /> }; } },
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
      ...carRentalRoutes,
      { path: "*", lazy: async () => ({ Component: (await import("./not-found-page")).NotFound }) },
    ],
  },
]);
