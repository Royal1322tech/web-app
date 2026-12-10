import { Link, useLocation } from "react-router-dom";
import { Icon, type IconName } from "@/components/ui/icon";
import { useAppSessionActive } from "@/features/auth/app-session";
import { useLocale } from "@/features/localization/locale-provider";
import styles from "./mobile-bottom-nav.module.css";

/*
 * Phones only (CSS hides it from 768px): Home, Hotels, Cars, Bookings, Profile. Signed-in pages only,
 * and never on focused flows (booking steps, payment, vouchers, invoices, printing).
 */
const focused = [
  /^\/booking\//, /^\/hotels\/rooms\//, /^\/car-rental\/(with-driver\/)?(booking|review|payment|confirmation)\/?$/,
  /\/voucher\/?$/, /\/invoice\/?$/, /\/tickets\/new\/?$/, /^\/register\//,
];
const profileAreas = ["/profile", "/account", "/wallet", "/points", "/transactions", "/invoices", "/customers", "/price-requests", "/tickets", "/group-requests", "/favourites", "/notifications", "/agency"];
const under = (pathname: string, base: string) => pathname === base || pathname.startsWith(`${base}/`);

export function mobileNavHidden(pathname: string) { return focused.some((pattern) => pattern.test(pathname)); }

export function MobileBottomNav() {
  const { t } = useLocale();
  const { pathname } = useLocation();
  const signedIn = useAppSessionActive();
  if (!signedIn || mobileNavHidden(pathname)) return null;
  const items: [string, string, IconName, boolean][] = [
    ["/", t("Home", "الرئيسية"), "home", pathname === "/"],
    ["/search", t("Hotels", "الفنادق"), "bed", under(pathname, "/search") || under(pathname, "/hotels")],
    ["/car-rental", t("Cars", "السيارات"), "car", under(pathname, "/car-rental") && !under(pathname, "/car-rental/bookings") && !under(pathname, "/car-rental/with-driver/bookings")],
    ["/bookings", t("Bookings", "الحجوزات"), "calendar", under(pathname, "/bookings") || under(pathname, "/car-rental/bookings") || under(pathname, "/car-rental/with-driver/bookings")],
    ["/profile", t("Profile", "حسابي"), "userOutline", profileAreas.some((base) => under(pathname, base))],
  ];
  return (
    <>
      <div className={styles.spacer} aria-hidden="true" />
      <nav className={styles.nav} aria-label={t("Main sections", "الأقسام الرئيسية")} data-mobile-bottom-nav>
        {items.map(([to, label, icon, active]) => (
          <Link key={to} to={to} className={styles.item} aria-current={active ? "page" : undefined} data-active={active || undefined}>
            <Icon name={icon} aria-hidden="true" />
            <span>{label}</span>
          </Link>
        ))}
      </nav>
    </>
  );
}
