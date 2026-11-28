import { Link, useParams } from "react-router-dom";
import { BrandLogo } from "@/components/brand-logo";
import { BackLink } from "@/components/ui/back-link";
import { Icon } from "@/components/ui/icon";
import { SystemState } from "@/components/ui/system-state";
import { useB2BSession } from "@/features/auth/b2b-session";
import { Workspace } from "@/features/demo/shared";
import { useLocale } from "@/features/localization/locale-provider";
import { useB2BResource } from "@/lib/api/use-b2b-resource";
import { formatMoney } from "@/lib/money";
import { bookingStatusLabel, classifyBookingError, getBooking, type LiveBooking, type LiveGuest } from "./b2b-bookings";
import { bookingDate, bookingIsConfirmed, bookingNights } from "./live-booking-ui";
import styles from "./live-bookings.module.css";

/*
 * Voucher and invoice pages for real bookings, in the original document layout. The API has no voucher
 * or invoice endpoints (see b2b-bookings.ts), so each page shows only the booking record's own values
 * and says plainly what it isn't: not a supplier voucher, not an issued invoice. Nothing is calculated.
 */
type Booking = LiveBooking & { guests: LiveGuest[] };

function useBooking() {
  const { id = "" } = useParams();
  return { id, ...useB2BResource(`document:${id}`, (token, signal) => getBooking(id, { token, signal }), classifyBookingError) };
}

function DocumentShell({ title, kind, children }: { title: string; kind: "voucher" | "invoice"; children: (booking: Booking) => React.ReactNode }) {
  const { t } = useLocale();
  const { id, state, retry } = useBooking();
  const back = `/bookings/${encodeURIComponent(id)}`;
  return (
    <Workspace title={title} trail={[{ to: "/bookings", label: t("My Bookings", "حجوزاتي") }, { to: back, label: t("Booking details", "تفاصيل الحجز") }]}>
      <div className={styles.main} data-live-document={kind}>
        {state.status === "loading" && <p role="status">{t("Loading booking…", "جارٍ تحميل الحجز…")}</p>}
        {state.status === "error" && (
          <div role="alert" data-booking-state={state.failure}>
            <SystemState title={t("Booking couldn't be shown", "تعذر عرض الحجز")} description={state.failure === "not_found" ? t("This booking wasn't found in your company.", "لم يُعثر على هذا الحجز في شركتك.") : t("The booking can't be loaded right now. Please try again later.", "تعذر تحميل الحجز حاليًا. يرجى المحاولة لاحقًا.")} onRetry={["signed_out", "forbidden", "not_found"].includes(state.failure) ? undefined : retry} />
          </div>
        )}
        {state.status === "done" && !bookingIsConfirmed(state.data) && (
          <div data-document-state="not-confirmed">
            <BackLink to={back}>{t("Back to booking", "العودة إلى الحجز")}</BackLink>
            <SystemState title={kind === "voucher" ? t("No voucher for this booking yet", "لا توجد قسيمة لهذا الحجز بعد") : t("No invoice for this booking yet", "لا توجد فاتورة لهذا الحجز بعد")} description={t("This page is available once the supplier has confirmed the booking.", "تتوفر هذه الصفحة بعد أن يؤكد المورد الحجز.")} />
          </div>
        )}
        {state.status === "done" && bookingIsConfirmed(state.data) && (
          <>
            <div className={styles.docToolbar}>
              <BackLink to={back}>{t("Back to booking", "العودة إلى الحجز")}</BackLink>
              <button type="button" className="button button--primary" onClick={() => window.print()}><Icon name="printer" aria-hidden="true" />{kind === "voucher" ? t("Print", "طباعة") : t("Print / Save as PDF", "طباعة / حفظ PDF")}</button>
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
  return (
    <DocumentShell title={t("Travel voucher", "قسيمة السفر")} kind="voucher">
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
            <div><p>{t("Hotel name, address and telephone aren't included in the booking record.", "لا يتضمن سجل الحجز اسم الفندق وعنوانه وهاتفه.")}</p></div>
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
          <section className={styles.section}>
            <h3>{t("Cancellation policy", "سياسة الإلغاء")}</h3>
            <div><p>{t("Cancellation policy information wasn't supplied for this booking. This doesn't mean it's non-refundable: confirm the terms with Royal Vacation before cancelling.", "لم تُقدَّم معلومات سياسة الإلغاء لهذا الحجز. هذا لا يعني أنه غير قابل للاسترداد: تأكد من الشروط مع رويال فاكيشن قبل الإلغاء.")}</p></div>
          </section>
          <p className={styles.footer}>{t("Royal Vacation partner workspace · Room allocation, check-in times and amenities are subject to the property.", "مساحة شركاء رويال فاكيشن · توزيع الغرف ومواعيد الوصول والمرافق تخضع للفندق.")}</p>
        </article>
      )}
    </DocumentShell>
  );
}

/** The invoice layout with the booking's own amounts; not an issued invoice or tax document. */
export function LiveInvoicePage() {
  const { t } = useLocale();
  const session = useB2BSession();
  const identity = session.status === "active" ? session.identity : null;
  return (
    <DocumentShell title={t("Invoice", "الفاتورة")} kind="invoice">
      {(booking) => {
        const total = booking.customer_total ? formatMoney(booking.customer_total, booking.currency) : null;
        return (
          <article className={styles.document} aria-labelledby="invoice-title">
            <header className={styles.docHeader}>
              <BrandLogo withName />
              <div className={styles.docMeta}><h2 id="invoice-title">{t("Booking price summary", "ملخص سعر الحجز")}</h2><strong>{bookingStatusLabel(booking.status, t)}</strong></div>
            </header>
            <div className={styles.banner} data-tone="invoice" role="note" data-document-banner="invoice">
              <strong>{t("NOT AN ISSUED INVOICE", "ليست فاتورة صادرة")}</strong>
              <span>{t("Invoices aren't issued online yet. This summary shows the booking's own amount and isn't a tax document or a payment receipt.", "لا تصدر الفواتير عبر الإنترنت بعد. يعرض هذا الملخص مبلغ الحجز نفسه وليس مستندًا ضريبيًا أو إيصال دفع.")}</span>
            </div>
            <dl className={styles.grid}>
              <div><dt>{t("Invoice number", "رقم الفاتورة")}</dt><dd>{t("Not issued", "لم تصدر")}</dd></div>
              <div><dt>{t("Booking reference", "مرجع الحجز")}</dt><dd><bdi dir="ltr">{booking.booking_no}</bdi></dd></div>
              {booking.order_no && <div><dt>{t("Order number", "رقم الطلب")}</dt><dd><bdi dir="ltr">{booking.order_no}</bdi></dd></div>}
              <div><dt>{t("Currency", "العملة")}</dt><dd><bdi dir="ltr">{booking.currency ?? t("Not provided", "غير متوفرة")}</bdi></dd></div>
            </dl>
            <section className={styles.section}>
              <h3>{t("Billed to", "فاتورة إلى")}</h3>
              <div>
                <dl className={styles.grid}>
                  <div><dt>{t("Agency", "الوكالة")}</dt><dd>{identity ? <bdi>{identity.company.name}</bdi> : t("Not provided", "غير متوفر")}</dd></div>
                  <div><dt>{t("Customer", "العميل")}</dt><dd>{booking.customer ? <bdi>{booking.customer.first_name} {booking.customer.last_name}</bdi> : t("Not provided", "غير متوفر")}</dd></div>
                </dl>
              </div>
            </section>
            <section className={styles.section}>
              <h3>{t("Stay", "الإقامة")}</h3>
              <div><StayFacts booking={booking} /></div>
            </section>
            <section className={styles.section}>
              <h3>{t("Charges", "الرسوم")}</h3>
              <div className={styles.tableWrap}>
                <table className={styles.table}>
                  <thead><tr><th>{t("Description", "الوصف")}</th><th>{t("Amount", "المبلغ")}</th></tr></thead>
                  <tbody><tr><td>{t("Hotel booking", "حجز فندقي")} · <bdi dir="ltr">{booking.booking_no}</bdi></td><td>{total ? <bdi dir="ltr">{total}</bdi> : t("Not provided", "غير متوفر")}</td></tr></tbody>
                </table>
              </div>
            </section>
            <dl className={styles.totals}>
              <div><dt>{t("Taxes and fees", "الضرائب والرسوم")}</dt><dd>{t("Not supplied", "غير متوفرة")}</dd></div>
              <div className={styles.grandTotal}><dt>{t("Booking total", "إجمالي الحجز")}</dt><dd>{total ? <bdi dir="ltr">{total}</bdi> : t("Not provided", "غير متوفر")}</dd></div>
            </dl>
            <p className={styles.footer}>{t("Royal Vacation · Travel agency partner platform. The total is the booking's customer total as recorded; nothing here is calculated.", "رويال فاكيشن · منصة شركاء وكالات السفر. الإجمالي هو إجمالي العميل المسجل في الحجز، ولا يُحسب هنا أي شيء.")} <Link to="/invoices">{t("Invoices", "الفواتير")}</Link></p>
          </article>
        );
      }}
    </DocumentShell>
  );
}
