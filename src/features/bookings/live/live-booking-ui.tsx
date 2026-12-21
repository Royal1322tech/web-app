import { Link } from "react-router-dom";
import { Icon } from "@/components/ui/icon";
import { useLocale } from "@/features/localization/locale-provider";
import { formatCalendarDate } from "@/lib/format-date";
import { formatMoney } from "@/lib/money";
import type { LiveBooking } from "./b2b-bookings";
import cardStyles from "@/features/bookings/components/booking-record-card.module.css";
import styles from "./live-bookings.module.css";

/*
 * The original (client-approved) booking record look, filled only with what the bookings API returns.
 * Booking records carry no hotel name, address or photo, so those places say "not provided".
 */
const day = (value: string | null) => (value && /^\d{4}-\d{2}-\d{2}/.test(value) ? value.slice(0, 10) : null);
export const bookingDate = (value: string | null, locale: "en" | "ar") => { const d = day(value); return d ? formatCalendarDate(d, locale) : null; };
/** Nights from the booking's own check-in and check-out dates (null when either is missing). */
export function bookingNights(booking: Pick<LiveBooking, "check_in" | "check_out">) {
  const from = day(booking.check_in), to = day(booking.check_out);
  if (!from || !to) return null;
  const nights = Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);
  return Number.isFinite(nights) && nights > 0 ? nights : null;
}
/** The customer selling price: the checkout's selected-currency total when the booking has one, else the record's own total (USD). */
export const bookingTotal = (booking: Pick<LiveBooking, "customer_total" | "currency"> & { checkout?: LiveBooking["checkout"] }) =>
  booking.checkout ? formatMoney(booking.checkout.amount, booking.checkout.currency) : booking.customer_total ? formatMoney(booking.customer_total, booking.currency) : null;
export const bookingIsConfirmed = (booking: Pick<LiveBooking, "status">) => booking.status === "confirmed" || booking.status === "completed";

const badgeTone: Record<string, string> = { confirmed: "confirmed", completed: "completed", draft: "pending", pending: "pending", pending_supplier: "pending", failed: "failed", cancelled: "cancelled" };
/** The status pill of the original design, worded by the caller (status and confirmation progress). */
export function LiveStatusBadge({ status, children }: { status: string; children: React.ReactNode }) {
  return <span className={`status-badge status-badge--${badgeTone[status] ?? "pending"}`} data-booking-badge={status}>{children}</span>;
}

/** The neutral "no photo" frame: no stock image stands in for the hotel. */
export function NoPhoto() {
  const { t } = useLocale();
  return (
    <div className={styles.noPhoto} data-image-missing>
      <span aria-hidden="true"><Icon name="building" /></span>
      <small>{t("No photo provided", "لم تُقدَّم صورة")}</small>
    </div>
  );
}

/** One booking in My Bookings: reference and status first, then the stay, then the actions. */
export function LiveBookingCard({ booking, state, children }: { booking: LiveBooking; state: string; children?: React.ReactNode }) {
  const { t, locale } = useLocale();
  const lang = locale === "ar" ? "ar" : "en";
  const nights = bookingNights(booking);
  const total = bookingTotal(booking);
  const from = bookingDate(booking.check_in, lang), to = bookingDate(booking.check_out, lang);
  const id = `booking-${booking.booking_id}`;
  return (
    <article className={`${cardStyles.bookingCard} ${styles.card}`} aria-labelledby={id} data-live-booking-card>
      <div className={cardStyles.cover}><NoPhoto /></div>
      <div className={cardStyles.body}>
        <div className={cardStyles.header}>
          <div>
            <small className={cardStyles.label}>{t("Booking reference", "مرجع الحجز")}</small>
            <h2 id={id} className={cardStyles.reference}><bdi dir="ltr">{booking.booking_no}</bdi></h2>
          </div>
          <div className={cardStyles.status}><LiveStatusBadge status={booking.status}><span data-booking-state={booking.status}>{state}</span></LiveStatusBadge></div>
        </div>
        <div className={cardStyles.hotel}>
          {booking.source === "offline" ? (
            <>
              <p className={cardStyles.hotelName}><bdi>{booking.hotel_name ?? t("Hotel booking", "حجز فندقي")}</bdi></p>
              <p className={cardStyles.muted} data-offline-booking-card>{t("Royal offline deal", "عرض رويال المباشر")}</p>
            </>
          ) : (
            <>
              <p className={cardStyles.hotelName}>{t("Hotel booking", "حجز فندقي")}</p>
              <p className={cardStyles.muted}>{t("Hotel name and address not provided in the booking record", "لم يتضمن سجل الحجز اسم الفندق وعنوانه")}</p>
            </>
          )}
        </div>
        <dl className={cardStyles.facts}>
          <div>
            <dt>{t("Stay", "الإقامة")}</dt>
            <dd>{from || to ? <><bdi>{from ?? "—"}</bdi><span aria-hidden="true"> – </span><bdi>{to ?? "—"}</bdi>{nights && <span className={cardStyles.muted}> · {t(`${nights} ${nights === 1 ? "night" : "nights"}`, `${nights} ليالٍ`)}</span>}</> : t("Not provided", "غير متوفر")}</dd>
          </div>
          <div>
            <dt>{t("Traveller", "المسافر")}</dt>
            <dd>{booking.customer ? <bdi>{booking.customer.first_name} {booking.customer.last_name}</bdi> : t("Not provided", "غير متوفر")}</dd>
          </div>
          <div>
            <dt>{t("Order number", "رقم الطلب")}</dt>
            <dd>{booking.order_no ? <bdi dir="ltr">{booking.order_no}</bdi> : t("Not provided", "غير متوفر")}</dd>
          </div>
          {/* An offline booking's total is the company's wallet hold (agency price): not shown. */}
          {booking.source !== "offline" && (
            <div>
              <dt>{t("Booking total", "إجمالي الحجز")}</dt>
              <dd className={cardStyles.total}>{total ? <bdi dir="ltr">{total}</bdi> : t("Not provided", "غير متوفر")}</dd>
            </div>
          )}
        </dl>
        {children}
        {/* The voucher is opened from Booking Details; the card has one action. */}
        <div className={`${cardStyles.actions} ${styles.cardActions}`}>
          <Link to={`/bookings/${encodeURIComponent(booking.booking_id)}`} className="button button--primary">{t("Manage booking", "إدارة الحجز")}</Link>
        </div>
      </div>
    </article>
  );
}
