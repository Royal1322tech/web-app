import { useState } from "react";
import { Link } from "react-router-dom";
import { b2bSession } from "@/features/auth/b2b-session";
import type { LiveBooking, LiveGuest } from "@/features/bookings/live/b2b-bookings";
import { mealLabel } from "@/features/hotels/lib/live-hotels";
import { fetchInvoicePdf, saveBlob } from "@/features/invoices/b2b-invoice";
import { useLocale } from "@/features/localization/locale-provider";
import { bookingAcceptsTickets } from "@/features/support/b2b-support";
import { BookingTicketsSection } from "@/features/support/live-support-pages";
import { formatCalendarDate } from "@/lib/format-date";
import { classifyOfflineError, fetchVoucherPdf, formatMinor, offlineFailureText, type OfflineBooking, type OfflineFailure } from "../api/b2b-offline";
import { offlineHeadline, offlineStates } from "../offline-labels";
import { useOfflineBooking } from "../use-offline-booking";
import { OfflineBankTransfer } from "./offline-bank-transfer";
import { OfflineCancelSection } from "./offline-cancel-section";
import styles from "./offline.module.css";

/** A Royal offline booking: its separate states, the stay, cancellation, documents and guests. */
export function OfflineBookingDetail({ booking }: { booking: LiveBooking & { guests: LiveGuest[] } }) {
  const { t, locale } = useLocale();
  const { booking: state, failure, refresh, replace } = useOfflineBooking(booking.booking_id);
  const path = `/bookings/${encodeURIComponent(booking.booking_id)}`;

  if (!state) {
    return failure
      ? <div className={styles.card} role="alert" data-offline-state={failure}><p>{t(...offlineFailureText[failure])}</p><div className={styles.actions}><button type="button" className="button button--primary" onClick={refresh}>{t("Try again", "حاول مرة أخرى")}</button></div></div>
      : <p role="status">{t("Loading booking…", "جارٍ تحميل الحجز…")}</p>;
  }

  const money = (amount: number | null) => (amount !== null && state.currency ? <bdi dir="ltr">{formatMinor(amount, state.currency)}</bdi> : t("Not provided", "غير متوفر"));
  const date = (value: string | null) => (value ? <bdi>{formatCalendarDate(value.slice(0, 10), locale)}</bdi> : t("Not provided", "غير متوفر"));
  const confirmed = state.status === "confirmed" || state.status === "completed";
  // The backend says which documents exist when it sends payment.documents; otherwise they follow the booking's state.
  // An invoice is issued at confirmation and stays readable after cancellation; a voucher needs a confirmed booking.
  const hasInvoice = state.payment ? state.payment.invoice : confirmed || state.payment_status === "captured";
  const hasVoucher = state.payment ? state.payment.voucher && confirmed : confirmed;
  const awaitingTransfer = state.status === "pending" && state.payment_status === "awaiting_transfer";
  // The offline read carries the guests; the general booking read is the fallback.
  const guests = state.guests.length ? state.guests : booking.guests.map((guest) => ({ ...guest, guest_type: guest.guest_type === "child" ? "child" as const : "adult" as const }));

  return (
    <div className={styles.detail} data-offline-booking={state.status}>
      <header className={styles.card}>
        <p className={styles.muted}>{t("Royal offline deal", "عرض رويال المباشر")}</p>
        <h2><bdi dir="ltr">{state.booking_no}</bdi></h2>
        <p className={styles.headline} role="status" data-offline-headline>{offlineHeadline(state, t)}</p>
        {awaitingTransfer && <p className={styles.hold} data-awaiting-transfer>{t("Nothing is held or confirmed yet. Complete the bank transfer below; Royal confirms the booking only after your transfer is verified.", "لم يُحجز أو يتأكد شيء بعد. أكمل التحويل البنكي أدناه؛ تؤكد رويال الحجز بعد التحقق من تحويلك فقط.")}</p>}
        {state.status === "pending" && state.payment_status === "held" && <p className={styles.hold}>{t("The booking amount is held in your company wallet. It isn't charged until Royal confirms.", "مبلغ الحجز محجوز في محفظة شركتك ولا يُخصم حتى تؤكد رويال.")}</p>}
        <dl className={styles.facts} data-offline-states>
          {offlineStates(state, t).map((item) => <div key={item.id} data-state={item.id}><dt>{item.title}</dt><dd>{item.value}</dd></div>)}
          {state.approved_refund_minor !== null && <div><dt>{t("Approved refund to the company wallet", "الاسترداد المعتمد لمحفظة الشركة")}</dt><dd>{money(state.approved_refund_minor)}</dd></div>}
          {state.settled_refund_minor !== null && <div><dt>{t("Returned to the company wallet", "المبلغ المُعاد للمحفظة")}</dt><dd>{money(state.settled_refund_minor)}</dd></div>}
        </dl>
        {failure && <p className="field-error" role="alert">{t("The latest status couldn't be read.", "تعذرت قراءة أحدث حالة.")}</p>}
        <div className={styles.actions}>
          <button type="button" className="button button--outline" onClick={refresh}>{t("Check status", "تحديث الحالة")}</button>
          {hasInvoice && <Link className="button button--outline" to={`${path}/invoice`}>{t("View invoice", "عرض الفاتورة")}</Link>}
          {hasInvoice && <InvoiceDownload booking={state} />}
          {hasVoucher && <VoucherDownload booking={state} />}
          {bookingAcceptsTickets(booking) && <Link className="button button--outline" to={`${path}/tickets/new`}>{t("Report an issue", "الإبلاغ عن مشكلة")}</Link>}
        </div>
      </header>

      {awaitingTransfer && state.total_minor !== null && (
        <section className={styles.card} aria-labelledby="offline-transfer" data-offline-transfer-section>
          <h3 id="offline-transfer">{t("Pay by bank transfer", "الدفع بالتحويل البنكي")}</h3>
          <OfflineBankTransfer bookingId={state.booking_id} totalMinor={state.total_minor} hotelName={state.hotel_name} bookingNo={state.booking_no} />
        </section>
      )}

      <OfflineCancelSection booking={state} onChanged={replace} onStale={refresh} />

      <section className={styles.card} aria-labelledby="offline-stay">
        <h3 id="offline-stay">{t("Your stay", "إقامتك")}</h3>
        <dl className={styles.facts}>
          {state.total_minor !== null && <div data-offline-total><dt>{t("Total price", "السعر الإجمالي")}</dt><dd>{money(state.total_minor)}</dd></div>}
          <div><dt>{t("Hotel", "الفندق")}</dt><dd><bdi>{state.hotel_name ?? t("Not provided", "غير متوفر")}</bdi></dd></div>
          <div><dt>{t("Room", "الغرفة")}</dt><dd><bdi>{state.room_name ?? t("Not provided", "غير متوفر")}</bdi></dd></div>
          <div><dt>{t("Board", "الوجبات")}</dt><dd>{state.board ? mealLabel(state.board, locale === "ar" ? "ar" : "en") : t("Not provided", "غير متوفر")}</dd></div>
          <div><dt>{t("Check-in", "الوصول")}</dt><dd>{date(state.check_in)}</dd></div>
          <div><dt>{t("Check-out", "المغادرة")}</dt><dd>{date(state.check_out)}</dd></div>
          <div><dt>{t("Rooms", "الغرف")}</dt><dd>{state.rooms_count ?? "—"}</dd></div>
          <div><dt>{t("Hotel confirmation reference", "مرجع تأكيد الفندق")}</dt><dd>{state.hotel_confirmation_reference ? <bdi dir="ltr">{state.hotel_confirmation_reference}</bdi> : t("Not provided yet", "لم يُقدَّم بعد")}</dd></div>
          {state.free_cancellation_until && !Number.isNaN(Date.parse(state.free_cancellation_until)) && (
            <div><dt>{t("Free cancellation until", "إلغاء مجاني حتى")}</dt><dd><bdi>{new Date(state.free_cancellation_until).toLocaleString(locale, { dateStyle: "medium", timeStyle: "short", timeZone: "UTC" })}</bdi> <bdi dir="ltr">(UTC)</bdi></dd></div>
          )}
        </dl>
        {state.special_requests && (
          <div data-offline-requests>
            <h3>{t("Special requests", "الطلبات الخاصة")}</h3>
            <p dir="auto">{state.special_requests.text}</p>
            <p className={styles.muted} data-special-requests-disclaimer>{state.special_requests.disclaimer ?? t("Sent to Royal Operations. The hotel hasn't confirmed it, and it depends on availability.", "أُرسل إلى فريق عمليات رويال. لم يؤكده الفندق ويعتمد على التوافر.")}</p>
          </div>
        )}
      </section>

      <section className={styles.card} aria-labelledby="offline-guests">
        <h3 id="offline-guests">{t("Guests", "الضيوف")}</h3>
        {guests.length === 0 ? <p className={styles.muted}>{t("No guests recorded.", "لا يوجد ضيوف مسجلون.")}</p> : (
          <ul data-offline-guests>{guests.map((guest, index) => (
            <li key={index} data-guest-room={guest.room_index !== null ? guest.room_index + 1 : undefined}>
              <bdi>{guest.first_name} {guest.last_name}</bdi> · {guest.guest_type === "child" ? t("Child", "طفل") : t("Adult", "بالغ")}
              {guest.age !== null && <> · {t(`Age ${guest.age}`, `العمر ${guest.age}`)}</>}
              {guest.room_index !== null && <> · {t(`Room ${guest.room_index + 1}`, `الغرفة ${guest.room_index + 1}`)}</>}
              {guest.nationality_code && <> · <bdi dir="ltr">{guest.nationality_code}</bdi></>}
              {guest.is_lead && <> · {t("Lead guest", "الضيف الرئيسي")}</>}
            </li>
          ))}</ul>
        )}
      </section>

      <BookingTicketsSection booking={booking} />
    </div>
  );
}

function InvoiceDownload({ booking }: { booking: OfflineBooking }) {
  const { t, locale } = useLocale();
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<OfflineFailure | null>(null);
  async function download() {
    const token = b2bSession.token();
    if (!token || busy) return;
    setBusy(true);
    setFailure(null);
    try {
      const blob = await fetchInvoicePdf(booking.booking_id, { token, locale: locale === "ar" ? "ar" : "en" });
      saveBlob(blob, `Invoice-${booking.booking_no.replace(/[^A-Za-z0-9_-]+/g, "-")}.pdf`);
    } catch (error) {
      setFailure(classifyOfflineError(error));
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <button type="button" className="button button--outline" disabled={busy} aria-busy={busy} data-invoice-download onClick={() => void download()}>{busy ? t("Preparing PDF…", "جارٍ تجهيز PDF…") : t("Download invoice (PDF)", "تنزيل الفاتورة (PDF)")}</button>
      {failure && <p className="field-error" role="alert">{t(...offlineFailureText[failure])}</p>}
    </>
  );
}

function VoucherDownload({ booking }: { booking: OfflineBooking }) {
  const { t, locale } = useLocale();
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<OfflineFailure | null>(null);
  async function download() {
    const token = b2bSession.token();
    if (!token || busy) return;
    setBusy(true);
    setFailure(null);
    try {
      const blob = await fetchVoucherPdf(booking.booking_id, { token, locale: locale === "ar" ? "ar" : "en" });
      saveBlob(blob, `Voucher-${booking.booking_no.replace(/[^A-Za-z0-9_-]+/g, "-")}.pdf`);
    } catch (error) {
      setFailure(classifyOfflineError(error));
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <button type="button" className="button button--primary" disabled={busy} aria-busy={busy} onClick={() => void download()}>{busy ? t("Preparing PDF…", "جارٍ تجهيز PDF…") : t("Download voucher (PDF)", "تنزيل القسيمة (PDF)")}</button>
      {failure && <p className="field-error" role="alert">{t(...offlineFailureText[failure])}</p>}
    </>
  );
}
