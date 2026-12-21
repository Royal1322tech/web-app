import { useRef, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { BackLink } from "@/components/ui/back-link";
import { SystemState } from "@/components/ui/system-state";
import { useB2BSession } from "@/features/auth/b2b-session";
import { Workspace } from "@/features/demo/shared";
import { readTransferRecord } from "@/features/finance/bank-transfer";
import { BankTransferPanel } from "@/features/finance/bank-transfer-panel";
import { BankTransferStart } from "@/features/finance/bank-transfer-start";
import { useLocale } from "@/features/localization/locale-provider";
import { BookingTicketsSection } from "@/features/support/live-support-pages";
import { bookingAcceptsTickets } from "@/features/support/b2b-support";
import { useB2BResource } from "@/lib/api/use-b2b-resource";
import { classifyBookingError, getBooking, type BookingSpecialRequests, type LiveBooking, type LiveGuest } from "./b2b-bookings";
import { SpecialRequestsCard } from "./special-requests-card";
import { bookingAmendmentsEnabled } from "@/features/amendments/amendments-config";
import { BookingAmendmentsSection } from "@/features/amendments/components/booking-amendments-section";
import { BookingConfirmPanel } from "./booking-confirm-panel";
import { getBookingConfirmation, type BookingConfirmation } from "./b2b-booking-confirm";
import { DocumentCards } from "./booking-confirmed-view";
import { getInvoice } from "@/features/invoices/b2b-invoice";
import { CopyReference, HotelInfoCard, PaymentInfoCard, PolicyCard, stamp } from "./booking-detail-sections";
import { readStaySnapshot } from "../lib/stay-snapshot";
import { Icon } from "@/components/ui/icon";
import { CancelBookingSection, CancellationSupportLink } from "./cancel-booking-section";
import { CancellationPill } from "./cancellation-result";
import { LiveStatusBadge, bookingDate, bookingIsConfirmed, bookingNights, bookingTotal } from "./live-booking-ui";
import { bookingStateText, failureText } from "./live-bookings-pages";
import { ModifyBookingDialog } from "./modify-booking-dialog";
import { OfflineBookingDetail } from "@/features/offline/components/offline-booking-detail";
import { isRequestBlocking } from "./cancellation-state";
import { useBookingCancellation } from "./use-booking-cancellation";
import styles from "./booking-detail.module.css";

type BookingDetail = LiveBooking & { guests: LiveGuest[]; specialRequests?: BookingSpecialRequests | null };

/**
 * One company booking: the booking and its status first, then the cancellation card, the guests and
 * support, with the stay summary beside them (below the card on phones). Only what the booking API
 * returns is shown; its record has no hotel name, address, room or photo, so those come from this tab's checkout snapshot when there is one, and the page says so when there is not.
 */
export function LiveBookingDetailPage() {
  const { t } = useLocale();
  const { id = "" } = useParams();
  const { state, retry } = useB2BResource(id, (token, signal) => getBooking(id, { token, signal }), classifyBookingError);

  return (
    <Workspace title={t("Booking details", "تفاصيل الحجز")} trail={[{ to: "/bookings", label: t("My Bookings", "حجوزاتي") }]}>
      <div className={styles.page} data-live-booking>
        <BackLink to="/bookings" className="workspace-page-back">{t("Back to my bookings", "العودة إلى حجوزاتي")}</BackLink>
        {state.status === "loading" && <p className={styles.loading} role="status">{t("Loading booking…", "جارٍ تحميل الحجز…")}</p>}
        {state.status === "error" && (
          <div role="alert" data-booking-state={state.failure}>
            <SystemState title={t("Booking couldn't be shown", "تعذر عرض الحجز")} description={t(...failureText[state.failure])} onRetry={["signed_out", "forbidden", "not_found"].includes(state.failure) ? undefined : retry} />
          </div>
        )}
        {/* Royal offline bookings have their own states and never use the supplier's cancellation or recovery. */}
        {state.status === "done" && (state.data.source === "offline"
          ? <OfflineBookingDetail booking={state.data} />
          : <BookingDetail booking={state.data} refetch={retry} />)}
      </div>
    </Workspace>
  );
}

function BookingDetail({ booking, refetch }: { booking: BookingDetail; refetch: () => void }) {
  const { t, locale } = useLocale();
  const lang = locale === "ar" ? "ar" : "en";
  const modifyDialog = useRef<HTMLDialogElement>(null);
  const modifyTrigger = useRef<HTMLButtonElement>(null);
  const path = `/bookings/${encodeURIComponent(booking.booking_id)}`;
  const isDraft = booking.status === "draft";
  // Reading the booking again after a cancellation reaches a final state keeps its status the backend's.
  const cancellation = useBookingCancellation(booking.booking_id, !isDraft, refetch);
  const { request } = cancellation;
  // A bank transfer started for this booking in this browser is followed here.
  const session = useB2BSession();
  const [transferRecord] = useState(() => (session.status === "active" ? readTransferRecord(`${session.identity.company.id}:${session.identity.user.id}`, booking.booking_id) : null));
  const [transferAccount, setTransferAccount] = useState<number | null>(transferRecord?.bankAccountId ?? null);

  const snapshotScope = session.status === "active" ? `${session.identity.company.id}:${session.identity.user.id}` : "";
  const [snapshot] = useState(() => readStaySnapshot(snapshotScope, booking.booking_id));
  // The backend's payment object (status, paid time, document availability) comes from the status read.
  const { state: paymentState, retry: retryPayment } = useB2BResource<BookingConfirmation | null, string>(
    `payment:${booking.booking_id}:${!isDraft}`,
    (token, signal) => (isDraft ? Promise.resolve(null) : getBookingConfirmation(booking.booking_id, { token, signal })),
    (error) => classifyBookingError(error),
  );
  const paymentData = paymentState.status === "done" ? paymentState.data?.payment ?? null : null;
  // A new tab or device has no checkout snapshot and the booking record has no hotel name. When the backend says the
  // invoice is issued, its hotel name is used (read-only, one request); any failure just leaves the name unknown.
  const needsHotelName = !booking.hotel_name && !snapshot?.hotelName && paymentData?.documents?.invoice_available === true;
  const { state: invoiceState } = useB2BResource<string | null, string>(
    `invoice-hotel:${booking.booking_id}:${needsHotelName}`,
    (token, signal) => (needsHotelName ? getInvoice(booking.booking_id, { token, signal }).then((invoice) => invoice.hotel_name) : Promise.resolve(null)),
    (error) => classifyBookingError(error),
  );
  const invoiceHotelName = invoiceState.status === "done" ? invoiceState.data : null;
  const hotelName = booking.hotel_name ?? snapshot?.hotelName ?? invoiceHotelName ?? null;
  const adults = booking.guests.filter((guest) => guest.guest_type !== "child").length;
  const children = booking.guests.length - adults;
  const nights = bookingNights(booking);
  const total = bookingTotal(booking);
  const confirmed = bookingIsConfirmed(booking);
  const hasRequest = isRequestBlocking(request); // a failed request leaves the booking, and its actions, as they were
  const cancelled = booking.status === "cancelled" || request?.status === "cancelled";
  const supportTo = bookingAcceptsTickets(booking) ? `${path}/tickets/new` : "/contact";
  const supportLabel = bookingAcceptsTickets(booking) ? t("Get help with this cancellation", "اطلب مساعدة بشأن الإلغاء") : t("Contact Royal Vacation", "تواصل مع رويال فاكيشن");
  const support = <CancellationSupportLink to={supportTo} label={supportLabel} />;

  return (
    <div className={styles.detail}>
      <header className={styles.summary} aria-labelledby="booking-summary">
        <div className={styles.summaryTop}>
          <div className={styles.reference}>
            <small>{t("Booking reference", "مرجع الحجز")}</small>
            <div className={styles.refRow}>
              <h2 id="booking-summary"><bdi dir="ltr">{booking.booking_no}</bdi></h2>
              <CopyReference value={booking.booking_no} />
            </div>
            {hotelName && <p className={styles.headHotel} data-booking-hotel><bdi>{hotelName}</bdi></p>}
          </div>
          <div className={styles.badges}>
            <LiveStatusBadge status={booking.status}><span data-booking-status={booking.status}>{bookingStateText(booking, t)}</span></LiveStatusBadge>
            {/* The cancellation request's own status, next to the booking status, until the booking record reflects it. */}
            {request && <CancellationPill value={request.status} kind="cancellation" />}
          </div>
        </div>
        <dl className={styles.stay}>
          <div><dt>{t("Check-in", "الوصول")}</dt><dd>{bookingDate(booking.check_in, lang) ?? t("Not provided", "غير متوفر")}</dd></div>
          <div><dt>{t("Check-out", "المغادرة")}</dt><dd>{bookingDate(booking.check_out, lang) ?? t("Not provided", "غير متوفر")}</dd></div>
          <div><dt>{t("Nights", "الليالي")}</dt><dd><bdi dir="ltr">{nights ?? "—"}</bdi></dd></div>
          <div><dt>{t("Rooms", "الغرف")}</dt><dd><bdi dir="ltr">{booking.rooms_count ?? "—"}</bdi></dd></div>
          <div><dt>{t("Adults / children", "البالغون / الأطفال")}</dt><dd><bdi dir="ltr">{booking.guests.length ? `${adults} / ${children}` : "—"}</bdi></dd></div>
          <div className={styles.total}><dt>{t("Customer total", "إجمالي العميل")}</dt><dd>{total ? <bdi dir="ltr">{total}</bdi> : t("Not provided", "غير متوفر")}</dd></div>
        </dl>
        {(booking.created_at || booking.confirmed_at) && (
          <p className={styles.muted} data-booking-dates>
            {booking.created_at && <>{t("Created", "أُنشئ")} <bdi dir="ltr">{stamp(booking.created_at)}</bdi></>}
            {booking.created_at && booking.confirmed_at && " · "}
            {booking.confirmed_at && <>{t("Confirmed", "أُكّد")} <bdi dir="ltr">{stamp(booking.confirmed_at)}</bdi></>}
          </p>
        )}
        {isDraft && !booking.confirmation_state && <p className={styles.note}>{t("This is a booking draft: it isn't a confirmed reservation, and no payment has been taken.", "هذه مسودة حجز: ليست حجزًا مؤكدًا، ولم يتم أي دفع.")}</p>}
        {/* Document availability is unchanged; support access uses its own shared eligibility check. */}
        <div className={styles.toolbar} role="group" aria-label={t("Booking actions", "إجراءات الحجز")} data-booking-actions>
          {confirmed && !cancelled && <Link className="button button--primary" to={`${path}/voucher`}><Icon name="document" aria-hidden="true" />{t("View voucher", "عرض القسيمة")}</Link>}
          {(confirmed || cancelled) && <Link className="button button--outline" to={`${path}/invoice`}><Icon name="clipboard" aria-hidden="true" />{t("View invoice", "عرض الفاتورة")}</Link>}
          {!hasRequest && !cancelled && (
            <button ref={modifyTrigger} type="button" className="button button--outline" onClick={() => modifyDialog.current?.showModal()}><Icon name="pencil" aria-hidden="true" />{t("Modify booking", "تعديل الحجز")}</button>
          )}
          {bookingAcceptsTickets(booking) && <Link className="button button--outline" to={`${path}/tickets/new`}><Icon name="headset" aria-hidden="true" />{t("Report an issue", "الإبلاغ عن مشكلة")}</Link>}
        </div>
        {!hasRequest && !cancelled && <ModifyBookingDialog booking={booking} dialogRef={modifyDialog} triggerRef={modifyTrigger} />}
      </header>

      <div className={styles.grid}>
        <aside className={styles.areaInfo} aria-label={t("Your stay", "إقامتك")}>
          <HotelInfoCard booking={booking} snapshot={snapshot} invoiceHotelName={invoiceHotelName} />
        </aside>

        <div className={styles.mainCol}>
          {isDraft && (transferAccount !== null || booking.confirmation_state || booking.can_resume_draft !== false) && (
            <div className={styles.areaConfirm}>
              {transferAccount !== null
                ? <BankTransferPanel bookingId={booking.booking_id} amount={booking.agency_purchase_price} customerTotal={booking.customer_total} currency={booking.currency} checkout={booking.checkout} bankAccountId={transferAccount} context={{ bookingNo: booking.booking_no, orderNo: booking.order_no, hotelName: booking.hotel_name, bookingHref: path, inCheckout: false }} />
                : !booking.confirmation_state && <BankTransferStart amount={booking.agency_purchase_price} currency={booking.currency} checkout={booking.checkout} onStart={setTransferAccount} />}
              {/* A confirmation that already started is still followed; a new wallet payment starts only from the checkout. */}
              {booking.confirmation_state && (
                <BookingConfirmPanel
                  bookingId={booking.booking_id}
                  initial={{ booking_id: booking.booking_id, status: booking.status, confirmation_state: booking.confirmation_state, confirmed_at: booking.confirmed_at }}
                />
              )}
            </div>
          )}
          {!isDraft && (
            <>
              <PaymentInfoCard booking={booking} snapshot={snapshot} payment={paymentState} retry={retryPayment} />
              {confirmed && !cancelled && <DocumentCards payment={paymentData} bookingHref={path} />}
              <PolicyCard policy={cancellation.policy} request={request} retry={cancellation.retryPolicy} />
              <div className={styles.areaCancel}>
                {/* The cancellation action, apart from the information above it. */}
                <div className={styles.dangerZone} data-destructive-zone>
                  <CancelBookingSection bookingId={booking.booking_id} bookingStatus={booking.status} cancellation={cancellation} support={support} onSubmitted={cancellation.recheck} />
                </div>
                {/* Modification requests (MOD-01): only a confirmed supplier booking that isn't being cancelled, and only when the build enables them. */}
                {bookingAmendmentsEnabled && booking.status === "confirmed" && !cancelled && !hasRequest && <BookingAmendmentsSection bookingId={booking.booking_id} />}
              </div>
            </>
          )}

          <div className={styles.guestsStack}>
            <section className={styles.card} aria-labelledby="booking-guests">
              <h3 id="booking-guests">{t("Guests", "الضيوف")}</h3>
              {booking.guests.length === 0 ? <p className={styles.muted}>{t("No guests recorded.", "لا يوجد ضيوف مسجلون.")}</p> : (
                <ul className={styles.guestList}>
                  {booking.guests.map((guest, index) => (
                    <li key={`${guest.first_name}-${guest.last_name}-${index}`}>
                      <b><bdi>{guest.first_name} {guest.last_name}</bdi></b>
                      <small>{[guest.guest_type === "child" ? t("Child", "طفل") : t("Adult", "بالغ"), guest.is_lead ? t("Lead guest", "الضيف الرئيسي") : null, guest.nationality_code].filter(Boolean).join(" · ")}</small>
                    </li>
                  ))}
                </ul>
              )}
            </section>
            {booking.specialRequests && <SpecialRequestsCard request={booking.specialRequests} />}
          </div>

          <BookingTicketsSection booking={booking} />

          <section className={styles.card} aria-labelledby="booking-timeline" data-booking-timeline>
            <h3 id="booking-timeline">{t("Booking timeline", "الجدول الزمني للحجز")}</h3>
            {/* Only the times the backend records. */}
            <ol className={styles.timeline}>
              {booking.created_at && <li><strong>{t("Booking created", "تم إنشاء الحجز")}</strong><small><bdi dir="ltr">{stamp(booking.created_at)}</bdi></small></li>}
              {paymentData?.paid_at && <li data-timeline="paid"><strong>{t("Payment received", "تم استلام الدفع")}</strong><small><bdi dir="ltr">{stamp(paymentData.paid_at)}</bdi></small></li>}
              {booking.confirmed_at && <li><strong>{t("Confirmed by the supplier", "أكده المورد")}</strong><small><bdi dir="ltr">{stamp(booking.confirmed_at)}</bdi></small></li>}
              <li><strong>{t("Current status", "الحالة الحالية")}</strong><small>{bookingStateText(booking, t)}</small></li>
            </ol>
          </section>
        </div>
      </div>
    </div>
  );
}
