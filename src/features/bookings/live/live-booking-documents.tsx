import { useParams } from "react-router-dom";
import { BrandLogo } from "@/components/brand-logo";
import { BackLink } from "@/components/ui/back-link";
import { Icon } from "@/components/ui/icon";
import { SystemState } from "@/components/ui/system-state";
import { Workspace } from "@/features/demo/shared";
import { useLocale } from "@/features/localization/locale-provider";
import { useB2BResource } from "@/lib/api/use-b2b-resource";
import { bookingStatusLabel, classifyBookingError, getBooking, type LiveBooking, type LiveGuest } from "./b2b-bookings";
import { bookingDate, bookingIsConfirmed, bookingNights } from "./live-booking-ui";
import styles from "./live-bookings.module.css";
import { useVoucherPolicy, VoucherCancellationPolicy } from "./voucher-cancellation";

/*
 * The voucher page for real bookings, in the original document layout. The API has no voucher endpoint
 * (see b2b-bookings.ts), so it shows only the booking record's own values and says plainly that it isn't
 * the supplier voucher. Issued invoices live in features/invoices.
 */
type Booking = LiveBooking & { guests: LiveGuest[] };

function useBooking() {
  const { id = "" } = useParams();
  return { id, ...useB2BResource(`document:${id}`, (token, signal) => getBooking(id, { token, signal }), classifyBookingError) };
}

function DocumentShell({ title, children }: { title: string; children: (booking: Booking) => React.ReactNode }) {
  const { t } = useLocale();
  const { id, state, retry } = useBooking();
  const back = `/bookings/${encodeURIComponent(id)}`;
  return (
    <Workspace title={title} trail={[{ to: "/bookings", label: t("My Bookings", "حجوزاتي") }, { to: back, label: t("Booking details", "تفاصيل الحجز") }]}>
      <div className={styles.main} data-live-document="voucher">
        {state.status === "loading" && <p role="status">{t("Loading booking…", "جارٍ تحميل الحجز…")}</p>}
        {state.status === "error" && (
          <div role="alert" data-booking-state={state.failure}>
            <SystemState title={t("Booking couldn't be shown", "تعذر عرض الحجز")} description={state.failure === "not_found" ? t("This booking wasn't found in your company.", "لم يُعثر على هذا الحجز في شركتك.") : t("The booking can't be loaded right now. Please try again later.", "تعذر تحميل الحجز حاليًا. يرجى المحاولة لاحقًا.")} onRetry={["signed_out", "forbidden", "not_found"].includes(state.failure) ? undefined : retry} />
          </div>
        )}
        {state.status === "done" && !bookingIsConfirmed(state.data) && (
          <div data-document-state="not-confirmed">
            <BackLink to={back}>{t("Back to booking", "العودة إلى الحجز")}</BackLink>
            <SystemState title={t("No voucher for this booking yet", "لا توجد قسيمة لهذا الحجز بعد")} description={t("This page is available once the supplier has confirmed the booking.", "تتوفر هذه الصفحة بعد أن يؤكد المورد الحجز.")} />
          </div>
        )}
        {state.status === "done" && bookingIsConfirmed(state.data) && (
          <>
            <div className={styles.docToolbar}>
              <BackLink to={back}>{t("Back to booking", "العودة إلى الحجز")}</BackLink>
              <button type="button" className="button button--primary" onClick={() => window.print()}><Icon name="printer" aria-hidden="true" />{t("Print", "طباعة")}</button>
            </div>
            <p className={styles.docHint}>{t("To save a PDF, choose “Save as PDF” in the print dialog.", "لحفظ ملف PDF، اختر «حفظ كملف PDF» في نافذة الطباعة.")}</p>
            {children(state.data)}
          </>
        )}
      </div>
    </Workspace>
  );
}

function StayFacts({ booking }: { booking: Booking }) {
  const { t, locale } = useLocale();
  const lang = locale === "ar" ? "ar" : "en";
  const nights = bookingNights(booking);
  const adults = booking.guests.filter((guest) => guest.guest_type !== "child").length;
  const lead = booking.guests.find((guest) => guest.is_lead);
  return (
    <dl className={styles.grid}>
      <div><dt>{t("Lead traveller", "المسافر الرئيسي")}</dt><dd>{lead ? <bdi>{lead.first_name} {lead.last_name}</bdi> : t("Not provided", "غير متوفر")}</dd></div>
      <div><dt>{t("Check-in", "الوصول")}</dt><dd>{bookingDate(booking.check_in, lang) ?? t("Not provided", "غير متوفر")}</dd></div>
      <div><dt>{t("Check-out", "المغادرة")}</dt><dd>{bookingDate(booking.check_out, lang) ?? t("Not provided", "غير متوفر")}</dd></div>
      <div><dt>{t("Nights", "الليالي")}</dt><dd>{nights ?? "—"}</dd></div>
      <div><dt>{t("Guests", "الضيوف")}</dt><dd>{booking.guests.length ? t(`${adults} adults, ${booking.guests.length - adults} children`, `${adults} بالغ، ${booking.guests.length - adults} طفل`) : t("Not provided", "غير متوفر")}</dd></div>
      <div><dt>{t("Rooms", "الغرف")}</dt><dd>{booking.rooms_count ?? "—"}</dd></div>
    </dl>
  );
}

const stamp = (value: string | null) => (value ? `${value.slice(0, 16).replace("T", " ")} UTC` : null);

/** The voucher layout with the booking record only; not the supplier's voucher. */
export function LiveVoucherPage() {
  const { t } = useLocale();
  const { id = "" } = useParams();
  // Read beside the booking; the voucher renders whether or not the terms arrive.
  const policy = useVoucherPolicy(id);
  return (
    <DocumentShell title={t("Travel voucher", "قسيمة السفر")}>
      {(booking) => (
        <article className={styles.document} aria-labelledby="voucher-title">
          <header className={styles.docHeader}>
            <div><BrandLogo withName /><h2 id="voucher-title">{t("Accommodation Voucher", "قسيمة الإقامة")}</h2><p>{t("Royal Vacation · Partner booking record", "رويال فاكيشن · سجل حجز الشريك")}</p></div>
            <div className={styles.docMeta}>
              <small>{t("Booking reference", "مرجع الحجز")}</small><strong><bdi dir="ltr">{booking.booking_no}</bdi></strong>
              <small>{t("Booking status", "حالة الحجز")}</small><strong>{bookingStatusLabel(booking.status, t)}</strong>
            </div>
          </header>
          <div className={styles.banner} role="note" data-document-banner="voucher">
            <strong>{t("NOT THE SUPPLIER VOUCHER", "ليست قسيمة المورد")}</strong>
            <span>{t("The supplier's voucher and hotel confirmation number aren't available online yet. This page summarises the booking record; confirm check-in details with Royal Vacation.", "قسيمة المورد ورقم تأكيد الفندق غير متاحين عبر الإنترنت بعد. تلخص هذه الصفحة سجل الحجز؛ تأكد من تفاصيل الوصول مع رويال فاكيشن.")}</span>
          </div>
          <section className={styles.section}>
            <h3>{t("Hotel", "الفندق")}</h3>
            <div><p>{t("Hotel name, address and telephone aren't available online for this booking yet. Confirm them with Royal Vacation before travel.", "اسم الفندق وعنوانه وهاتفه غير متاحة عبر الإنترنت لهذا الحجز بعد. تأكد منها مع رويال فاكيشن قبل السفر.")}</p></div>
          </section>
          <section className={styles.section}>
            <h3>{t("Booking details", "تفاصيل الحجز")}</h3>
            <div>
              <dl className={styles.grid}>
                <div><dt>{t("Booking reference", "مرجع الحجز")}</dt><dd><bdi dir="ltr">{booking.booking_no}</bdi></dd></div>
                {booking.order_no && <div><dt>{t("Order number", "رقم الطلب")}</dt><dd><bdi dir="ltr">{booking.order_no}</bdi></dd></div>}
                <div><dt>{t("Booking status", "حالة الحجز")}</dt><dd>{bookingStatusLabel(booking.status, t)}</dd></div>
                {stamp(booking.confirmed_at) && <div><dt>{t("Confirmed", "تاريخ التأكيد")}</dt><dd><bdi dir="ltr">{stamp(booking.confirmed_at)}</bdi></dd></div>}
                <div><dt>{t("Hotel confirmation reference", "مرجع تأكيد الفندق")}</dt><dd>{t("Not provided", "غير متوفر")}</dd></div>
              </dl>
            </div>
          </section>
          <section className={styles.section}>
            <h3>{t("Stay", "الإقامة")}</h3>
            <div><StayFacts booking={booking} /></div>
          </section>
          <section className={styles.section}>
            <h3>{t("Travellers", "المسافرون")}</h3>
            <div className={styles.tableWrap}>
              {booking.guests.length ? (
                <table className={styles.table}>
                  <thead><tr><th>#</th><th>{t("Name", "الاسم")}</th><th>{t("Role", "الدور")}</th></tr></thead>
                  <tbody>{booking.guests.map((guest, index) => <tr key={index}><td>{index + 1}</td><td><bdi>{guest.first_name} {guest.last_name}</bdi></td><td>{guest.is_lead ? t("Lead traveller", "المسافر الرئيسي") : guest.guest_type === "child" ? t("Child", "طفل") : t("Additional traveller", "مسافر إضافي")}</td></tr>)}</tbody>
                </table>
              ) : <p>{t("No guests recorded.", "لا يوجد ضيوف مسجلون.")}</p>}
            </div>
          </section>
          <VoucherCancellationPolicy resource={policy} />
          <p className={styles.footer}>{t("Royal Vacation partner workspace · Room allocation, check-in times and amenities are subject to the property.", "مساحة شركاء رويال فاكيشن · توزيع الغرف ومواعيد الوصول والمرافق تخضع للفندق.")}</p>
        </article>
      )}
    </DocumentShell>
  );
}
