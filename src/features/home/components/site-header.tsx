import { carRentalDemoEnabled } from "@/features/car-rental/with-driver/config";
import { isTransportEnquiry } from "@/features/car-rental/chauffeur-subjects";
import { favouritesVisible } from "@/app/hidden-features";
import { useEffect, useRef, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { useLocale } from "@/features/localization/locale-provider";
import { BrandLogo, HomepageBrandLogo } from "@/components/brand-logo";
import { useDemo } from "@/features/demo/demo-provider";
import { TravelPreferences } from "@/features/preferences/travel-preferences";
import { Popover } from "@/components/ui/popover";
import { NotificationBell, useNotificationsLabel } from "@/features/notifications/notification-bell";
import { LanguageSelector } from "@/features/localization/language-selector";
import { Icon, type IconName } from "@/components/ui/icon";
import { useB2BSession } from "@/features/auth/b2b-session";
import { apiAuthEnabled } from "@/features/auth/auth-config";
import { mobileNavHidden } from "@/components/layout/mobile-bottom-nav";
import { usePhone } from "@/lib/use-phone";
import styles from "./site-header.module.css";

export function SiteHeader({ standalone = false }: { standalone?: boolean }) {
  const { t } = useLocale();
  const notificationsLabel = useNotificationsLabel();
  const { pathname, search, key: navigationKey } = useLocation();
  const navigate = useNavigate();
  const { demoSessionActive, signOut } = useDemo();
  const b2b = useB2BSession();
  const identity = b2b.status === "active" ? b2b.identity : null;
  const endSession = () => {
    const pending = signOut();
    close();
    void pending.then((result) => navigate(result === "confirmed" ? "/welcome" : "/login", { replace: true, state: result === "confirmed" ? undefined : { notice: "logout-unconfirmed" } }));
  };
  const [menuOpen, setMenuOpen] = useState(false);
  const toggle = useRef<HTMLButtonElement>(null);
  const header = useRef<HTMLElement>(null);
  const close = () => setMenuOpen(false);
  // Phones with the bottom navigation (signed in, not a focused flow): the logo only. The bottom bar
  // and the Profile page reach every destination, language, notifications, settings and sign-out.
  const phone = usePhone();
  const bottomNav = demoSessionActive && !mobileNavHidden(pathname);

  // The phone and tablet menu: the page behind it doesn't scroll; Escape, a tap outside the header
  // or growing to the desktop layout closes it. Escape inside an open menu panel closes that first.
  useEffect(() => {
    if (!menuOpen) return;
    const compact = window.matchMedia("(max-width: 1199px)");
    const root = document.documentElement;
    const previous = root.style.overflow;
    // The floating panel may use the screen below the bar, and scrolls within it on short screens.
    const phone = window.matchMedia("(max-width: 767px)");
    const lock = () => {
      // Narrowed to a phone with the bottom bar: that layout has no menu, so it closes.
      if (bottomNav && phone.matches) { root.style.overflow = previous; setMenuOpen(false); return; }
      root.style.overflow = compact.matches ? "hidden" : previous;
      const bottom = header.current?.getBoundingClientRect().bottom ?? 80;
      header.current?.style.setProperty("--menu-top", `${Math.max(0, Math.round(bottom)) + 16}px`);
    };
    lock();
    window.addEventListener("resize", lock);
    const onKey = (event: KeyboardEvent) => { if (event.key === "Escape") { setMenuOpen(false); toggle.current?.focus(); } };
    // The open menu floats over the page, so closing it moves nothing under the tap.
    const onPointer = (event: PointerEvent) => { if (!header.current?.contains(event.target as Node) && compact.matches) setMenuOpen(false); };
    const onWide = lock;
    document.addEventListener("keydown", onKey);
    document.addEventListener("pointerdown", onPointer);
    compact.addEventListener("change", onWide);
    return () => {
      root.style.overflow = previous;
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("pointerdown", onPointer);
      compact.removeEventListener("change", onWide);
      window.removeEventListener("resize", lock);
    };
  }, [menuOpen, bottomNav]);
  // A Transportation enquiry lives on /contact but is highlighted as Transportation.
  const section = isTransportEnquiry(pathname, search) ? "/transportation" : pathname;
  const active = (href: string) => section === href || (href !== "/" && section.startsWith(href + "/"));
  return (
    <header ref={header} className={`${styles.header} ${standalone ? styles.standalone : ""} ${menuOpen ? styles.expanded : ""} ${bottomNav ? styles.withBottomNav : ""}`} data-bottom-nav-header={bottomNav || undefined}>
      <Link to="/" aria-label={t("Royal Vacation home", "رويال فاكيشن الرئيسية")} className={styles.brand}>
        {pathname === "/" ? <HomepageBrandLogo /> : <BrandLogo withName />}
      </Link>
      {/* Signed-in phones (bottom bar): a compact language switch and Favourites beside the logo; no menu. */}
      {bottomNav && phone && <div className={styles.phoneTools} data-phone-header-tools>
        <LanguageSelector compact />
        {favouritesVisible && <Link className={styles.phoneIcon} to="/favourites" aria-label={t("My Favourites", "مفضلتي")} title={t("My Favourites", "مفضلتي")} aria-current={active("/favourites") ? "page" : undefined}><Icon name="heart" /></Link>}
        <Link className={styles.phoneIcon} to="/notifications" aria-label={notificationsLabel} title={notificationsLabel} aria-current={active("/notifications") ? "page" : undefined} data-notifications-link><NotificationBell /></Link>
        <Link className={styles.phoneIcon} to="/profile" aria-label={t("My Profile", "ملفي الشخصي")} title={t("My Profile", "ملفي الشخصي")} aria-current={pathname === "/profile" ? "page" : undefined}><Icon name="userOutline" /></Link>
      </div>}
      <button ref={toggle} type="button" className={styles.toggle} aria-label={menuOpen ? t("Close navigation", "إغلاق القائمة") : t("Open navigation", "فتح القائمة")} aria-expanded={menuOpen} aria-controls="home-navigation header-tools" onClick={() => setMenuOpen(!menuOpen)}><Icon name={menuOpen ? "close" : "menu"} /></button>
      {/* One panel on phones and tablets (floating under the bar); layout-neutral on desktop. */}
      <div className={styles.menuPanel}>
      <nav id="home-navigation" aria-label={t("Main navigation", "التنقل الرئيسي")} className={styles.navigation}>
        {/* The icons show only in the phone/tablet menu; the desktop bar stays text-only. */}
        {([
          ["/", t("Home", "الرئيسية"), "home"], ["/search", t("Search", "بحث"), "search"],
          ["/transportation", t("Transportation", "خدمات النقل"), "car"], ["/bookings", t("My Bookings", "حجوزاتي"), "calendar"],
          ["/group-quotation", t("Group Quotation", "عرض سعر للمجموعات"), "users"],
          ["/wallet", t("Wallet", "المحفظة"), "tag"], ["/contact", t("Contact Us", "تواصل معنا"), "headset"],
        ] as [string, string, IconName][]).map(([href, label, icon]) => <Link key={href} to={href} aria-current={active(href) ? "page" : undefined} onClick={close}><Icon name={icon} className={styles.navIcon} aria-hidden="true" />{label}</Link>)}
      </nav>
      <div id="header-tools" className={styles.tools}>
        <div className={styles.preferences} role="group" aria-label={t("Language and preferences", "اللغة والتفضيلات")}>
          <LanguageSelector />
          <TravelPreferences />
        </div>
        <div className={styles.icons}>
          {favouritesVisible && demoSessionActive && <Link className={styles.favouritesLink} to="/favourites" onClick={close} aria-label={t("My Favourites", "مفضلتي")} title={t("My Favourites", "مفضلتي")} aria-current={active("/favourites") ? "page" : undefined}><Icon name="heart" /><span className={styles.iconLabel} aria-hidden="true">{t("Favourites", "المفضلة")}</span></Link>}
          <Link to="/notifications" onClick={close} aria-label={notificationsLabel} title={notificationsLabel} data-notifications-link><NotificationBell /><span className={styles.iconLabel} aria-hidden="true">{t("Notifications", "الإشعارات")}</span></Link>
          {/* The example checkout isn't the real booking flow (rooms → draft → confirm), so real sign-in has no cart. */}
          {!apiAuthEnabled && <Link to="/booking/summary" onClick={close} aria-label={t("Booking summary", "ملخص الحجز")} title={t("Booking summary", "ملخص الحجز")}><Icon name="cart" /></Link>}
          {demoSessionActive ? <Popover key={navigationKey} triggerClassName={styles.profileTrigger} panelClassName={styles.accountPanel} maxHeight={620} label={t("Account menu", "قائمة الحساب")} trigger={<Icon name="personFilled" />}>
          {identity && <p className={styles.accountIdentity}><strong>{identity.user.name}</strong><span>{identity.company.name}</span></p>}
          {/* Grouped the same way as the workspace sidebar: bookings, finance, then the account. */}
          {([
            [t("Bookings", "الحجوزات"), [["/bookings", t("My Bookings", "حجوزاتي")], ...(carRentalDemoEnabled ? [["/transportation/with-driver/bookings", t("Transportation Requests", "طلبات النقل")]] : []), ["/tickets", t("My Tickets", "تذاكري")], ...(apiAuthEnabled ? [["/customers", t("Customers", "العملاء")], ["/price-requests", t("Price Requests", "طلبات الأسعار")]] : [])]],
            [t("Finance", "المالية"), [["/wallet", t("Wallet", "المحفظة")], ["/points", t("Points", "النقاط")], ["/transactions", t("Transactions", "المعاملات")], ["/invoices", t("Invoices", "الفواتير")]]],
            [t("Account", "الحساب"), [["/profile", t("My Profile", "ملفي الشخصي")], ...(favouritesVisible ? [["/favourites", t("My Favourites", "مفضلتي")]] : []), ["/account/settings", t("Account Settings", "إعدادات الحساب")]]],
          ] as [string, string[][]][]).map(([group, links]) => (
            <div key={group} className={styles.accountGroup} role="group" aria-label={group}>
              <p className={styles.accountGroupLabel} aria-hidden="true">{group}</p>
              {links.map(([href, label]) => <Link key={href} to={href} onClick={close}>{label}</Link>)}
            </div>
          ))}
          <button type="button" onClick={endSession}>{t("Sign Out", "تسجيل الخروج")}</button>
        </Popover> : <Link to="/welcome" onClick={close} aria-label={t("Agency account", "حساب الوكالة")}><Icon name="personFilled" /></Link>}
        </div>
        {!demoSessionActive && <div className={styles.guest}>
          <Link to="/register/agency/company" onClick={close}>{t("Register", "تسجيل وكالة")}</Link>
          <Link to="/login" onClick={close}>{t("Sign In", "تسجيل الدخول")}</Link>
        </div>}
      </div>
      </div>
    </header>
  );
}
