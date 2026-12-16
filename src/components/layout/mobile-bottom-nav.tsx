import { Link, useLocation } from "react-router-dom";
import { Icon, type IconName } from "@/components/ui/icon";
import { useAppSessionActive } from "@/features/auth/app-session";
import { useLocale } from "@/features/localization/locale-provider";
import { isTransportEnquiry } from "@/features/car-rental/chauffeur-subjects";
import styles from "./mobile-bottom-nav.module.css";

/*
 * Phones only (CSS hides it from 768px): Home, Hotels, Transportation, Bookings, Profile. Signed-in pages only,
 * and never on focused flows (booking steps, payment, vouchers, invoices, printing).
 */
const focused = [
  /^\/booking\//, /^\/hotels\/rooms\//, /^\/transportation\/with-driver\/(booking|review|payment|confirmation)\/?$/,
  /\/voucher\/?$/, /\/invoice\/?$/, /\/tickets\/new\/?$/, /^\/register\//,
];
const profileAreas = ["/profile", "/account", "/wallet", "/points", "/transactions", "/invoices", "/customers", "/price-requests", "/tickets", "/group-requests", "/favourites", "/notifications", "/agency"];
const under = (pathname: string, base: string) => pathname === base || pathname.startsWith(`${base}/`);

export function mobileNavHidden(pathname: string) { return focused.some((pattern) => pattern.test(pathname)); }

export function MobileBottomNav() {
  const { t } = useLocale();
  const { pathname, search } = useLocation();
  const signedIn = useAppSessionActive();
  if (!signedIn || mobileNavHidden(pathname)) return null;
  const items: [string, string, IconName, boolean][] = [
    ["/", t("Home", "الرئيسية"), "home", pathname === "/"],
    ["/search", t("Hotels", "الفنادق"), "bed", under(pathname, "/search") || under(pathname, "/hotels")],
    ["/transportation", t("Transportation", "خدمات النقل"), "car", (under(pathname, "/transportation") && !under(pathname, "/transportation/with-driver/bookings")) || isTransportEnquiry(pathname, search)],
    ["/bookings", t("Bookings", "الحجوزات"), "calendar", under(pathname, "/bookings") || under(pathname, "/transportation/with-driver/bookings")],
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
