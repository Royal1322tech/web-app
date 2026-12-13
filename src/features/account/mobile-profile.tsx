import { carRentalDemoEnabled } from "@/features/car-rental/with-driver/config";
import type { ComponentType } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { favouritesVisible } from "@/app/hidden-features";
import { Icon, type IconName } from "@/components/ui/icon";
import { apiAuthEnabled } from "@/features/auth/auth-config";
import { useDemo } from "@/features/demo/demo-provider";
import { demoFinance } from "@/features/demo/fixtures";
import { demoPoints, pointsSummary } from "@/features/demo/points-data";
import { useMoney } from "@/features/demo/shared";
import { classifyFinanceError, fetchFinance, formatCents, type Finance, type FinanceFailure } from "@/features/finance/b2b-finance";
import { LanguageSelector } from "@/features/localization/language-selector";
import { TravelPreferences } from "@/features/preferences/travel-preferences";
import { useLocale } from "@/features/localization/locale-provider";
import { NotificationBell, useNotificationsLabel } from "@/features/notifications/notification-bell";
import { useLoyalty } from "@/features/loyalty/use-loyalty";
import { useB2BResource } from "@/lib/api/use-b2b-resource";
import { usePhone } from "@/lib/use-phone";
import styles from "./mobile-profile.module.css";


/**
 * /profile: on phones, the account hub (unless ?view=details asks for the personal information page);
 * tablets and desktops keep the existing profile page unchanged.
 */
export function ProfileRoute({ Details }: { Details: ComponentType }) {
  const phone = usePhone();
  const [params] = useSearchParams();
  return phone && params.get("view") !== "details" ? <MobileProfileHub /> : <Details />;
}

type Row = { to: string; label: string; icon: IconName } | { preferences: true };

function MobileProfileHub() {
  const { t } = useLocale();
  const notificationsLabel = useNotificationsLabel();
  const { profile, signOut } = useDemo();
  const navigate = useNavigate();
  const name = profile.contact || t("Your account", "حسابك");
  const initials = name.split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part[0]).join("").toUpperCase();
  const groups: [string, Row[]][] = [
    [t("Account", "الحساب"), [
      { to: "/profile?view=details", label: t("Personal Information", "المعلومات الشخصية"), icon: "id" },
      ...(apiAuthEnabled ? [{ to: "/customers", label: t("Customers", "العملاء"), icon: "users" as IconName }] : []),
      ...(favouritesVisible ? [{ to: "/favourites", label: t("Favourites", "المفضلة"), icon: "heart" as IconName }] : []),
      { preferences: true },
      { to: "/account/settings", label: t("Settings", "الإعدادات"), icon: "lock" },
    ]],
    [t("Bookings & Requests", "الحجوزات والطلبات"), [
      { to: "/bookings", label: t("My Bookings", "حجوزاتي"), icon: "calendar" },
      ...(apiAuthEnabled ? [{ to: "/bookings?view=incomplete", label: t("Incomplete Bookings", "الحجوزات غير المكتملة"), icon: "hourglass" as IconName }] : []),
      ...(carRentalDemoEnabled ? [{ to: "/transportation/with-driver/bookings", label: t("Transportation Requests", "طلبات النقل"), icon: "car" as IconName }] : []),
      { to: "/tickets", label: t("My Tickets", "تذاكري"), icon: "document" },
      { to: "/group-quotation", label: t("Group Quotations", "عروض أسعار المجموعات"), icon: "users" },
      { to: "/group-requests", label: t("My Group Requests", "طلبات مجموعاتي"), icon: "people" },
      ...(apiAuthEnabled ? [{ to: "/price-requests", label: t("Reduce Price Requests", "طلبات تخفيض السعر"), icon: "priceDown" as IconName }] : []),
    ]],
    [t("Finance", "المالية"), [
      { to: "/transactions", label: t("Transactions", "المعاملات"), icon: "tag" },
      { to: "/invoices", label: t("Invoices", "الفواتير"), icon: "document" },
    ]],
    [t("Support", "الدعم"), [{ to: "/contact", label: t("Contact Us", "تواصل معنا"), icon: "headset" }]],
  ];
  const logOut = () => { void signOut().then((result) => navigate(result === "confirmed" ? "/welcome" : "/login", { replace: true, state: result === "confirmed" ? undefined : { notice: "logout-unconfirmed" } })); };
  return (
    <main className={styles.page} data-mobile-profile>
      <title>{`${t("My Profile", "ملفي الشخصي")} | Royal Vacation`}</title>
      <header className={styles.top}>
        <h1>{t("My Profile", "ملفي الشخصي")}</h1>
        <div className={styles.tools}>
          <LanguageSelector compact />
          <Link to="/notifications" className={styles.toolIcon} aria-label={notificationsLabel} title={notificationsLabel} data-notifications-link><NotificationBell /></Link>
          {/* Demo builds only, as in the site header: real sign-in has no example cart. */}
          {!apiAuthEnabled && <Link to="/booking/summary" className={styles.toolIcon} aria-label={t("Booking summary", "ملخص الحجز")} title={t("Booking summary", "ملخص الحجز")}><Icon name="cart" /></Link>}
        </div>
      </header>
      <Link to="/profile?view=details" className={styles.identity} data-profile-identity>
        <span className={styles.avatar} aria-hidden="true">{initials}</span>
        <span className={styles.who}><strong><bdi>{name}</bdi></strong>{profile.name && <small><bdi>{profile.name}</bdi></small>}<span className={styles.edit}>{t("View and edit personal information", "عرض وتعديل المعلومات الشخصية")}</span></span>
        <Icon name="chevronEnd" className={styles.chevron} aria-hidden="true" />
      </Link>
      <div className={styles.summary}>{apiAuthEnabled ? <><LiveWallet /><LivePoints /></> : <><DemoWallet /><DemoPoints /></>}</div>
      {groups.map(([title, rows]) => (
        <section key={title} className={styles.group} aria-label={title}>
          <h2>{title}</h2>
          <ul>{rows.map((row) => "preferences" in row
            // The hotel-search nationality and currency: the existing control, shown as an account row.
            ? <li key="preferences" className={styles.preferences} data-profile-preferences><TravelPreferences row={{ trigger: styles.row, icon: styles.rowIcon, value: styles.rowValue, chevron: styles.chevron }} /></li>
            : <li key={row.to}><Link to={row.to} className={styles.row}><span className={styles.rowIcon} aria-hidden="true"><Icon name={row.icon} /></span><span>{row.label}</span><Icon name="chevronEnd" className={styles.chevron} aria-hidden="true" /></Link></li>)}</ul>
        </section>
      ))}
      <button type="button" className={`button button--danger ${styles.logout}`} onClick={logOut}><Icon name="signOut" aria-hidden="true" />{t("Log Out", "تسجيل الخروج")}</button>
    </main>
  );
}

function SummaryCard({ to, icon, label, value, note }: { to: string; icon: IconName; label: string; value: React.ReactNode; note?: string }) {
  return (
    <Link to={to} className={styles.card} data-summary-card={to.slice(1)}>
      <span className={styles.cardIcon} aria-hidden="true"><Icon name={icon} /></span>
      <span className={styles.cardLabel}>{label}</span>
      <strong className={styles.cardValue}>{value}</strong>
      {note && <small className={styles.cardNote}>{note}</small>}
    </Link>
  );
}

function LiveWallet() {
  const { t, locale } = useLocale();
  const { state } = useB2BResource<Finance, FinanceFailure>("finance", (token, signal) => fetchFinance({ token, signal }), classifyFinanceError);
  const value = state.status === "done" ? <bdi dir="ltr">{formatCents(state.data.account.wallet_available_cents, state.data.account.currency, locale)}</bdi> : state.status === "loading" ? <span className={styles.loading}>{t("Loading…", "جارٍ التحميل…")}</span> : "—";
  const note = state.status === "error" ? (state.failure === "forbidden" ? t("Company administrators only", "لمسؤولي الشركة فقط") : t("Not available right now", "غير متاح حاليًا")) : undefined;
  return <SummaryCard to="/wallet" icon="wallet" label={t("My Wallet", "محفظتي")} value={value} note={note} />;
}
function LivePoints() {
  const { t, locale } = useLocale();
  const { state } = useLoyalty();
  const available = state.status === "done" ? state.loyalty.available : null;
  const value = state.status === "loading" ? <span className={styles.loading}>{t("Loading…", "جارٍ التحميل…")}</span> : available === null ? "—" : <bdi>{new Intl.NumberFormat(locale).format(available)}</bdi>;
  const note = state.status === "error" ? (state.failure === "forbidden" ? t("Not available for your role", "غير متاح لدورك") : t("Not available right now", "غير متاح حاليًا")) : state.status === "done" && available === null ? t("Not available right now", "غير متاح حاليًا") : undefined;
  return <SummaryCard to="/points" icon="star" label={t("My Points", "نقاطي")} value={value} note={note} />;
}
function DemoWallet() {
  const { t } = useLocale();
  const money = useMoney();
  return <SummaryCard to="/wallet" icon="wallet" label={t("My Wallet", "محفظتي")} value={<bdi>{money(demoFinance.available)}</bdi>} />;
}
function DemoPoints() {
  const { t, locale } = useLocale();
  return <SummaryCard to="/points" icon="star" label={t("My Points", "نقاطي")} value={<bdi>{new Intl.NumberFormat(locale).format(pointsSummary(demoPoints).balance)}</bdi>} />;
}
