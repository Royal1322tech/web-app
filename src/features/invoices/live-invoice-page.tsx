import { Link, useParams } from "react-router-dom";
import { BrandLogo } from "@/components/brand-logo";
import { BackLink } from "@/components/ui/back-link";
import { Icon } from "@/components/ui/icon";
import { SystemState } from "@/components/ui/system-state";
import { classifyBookingError, getBooking, bookingStatusLabel } from "@/features/bookings/live/b2b-bookings";
import { cancellationStatusLabel } from "@/features/bookings/live/b2b-cancellation";
import "@/features/demo/invoice-document.css";
import { Workspace } from "@/features/demo/shared";
import { useLocale } from "@/features/localization/locale-provider";
import { useB2BResource } from "@/lib/api/use-b2b-resource";
import { formatCalendarDate } from "@/lib/format-date";
import { formatMoney } from "@/lib/money";
import { classifyInvoiceError, getInvoice, isRetryableInvoiceFailure, type Invoice } from "./b2b-invoice";
import { invoiceStatusLabel, loadFailureText } from "./invoice-labels";
import { useInvoiceDownload } from "./use-invoice-download";
import styles from "./live-invoice-page.module.css";

/** What the booking record adds to the document (never overriding an invoice value); absent if it can't be read. */
interface BookingExtras { orderNo: string | null; leadGuest: string | null; adults: number; children: number }

/** The issued invoice (GET /b2b/bookings/{booking}/invoice) in the booking document layout, with the backend's PDF. */
export function LiveInvoicePage() {
  const { t } = useLocale();
  const { id = "" } = useParams();
  const invoice = useB2BResource(`invoice:${id}`, (token, signal) => getInvoice(id, { token, signal }), classifyInvoiceError);
  const booking = useB2BResource(`invoice-booking:${id}`, (token, signal) => getBooking(id, { token, signal }), classifyBookingError);
  const download = useInvoiceDownload(id);
  const back = `/bookings/${encodeURIComponent(id)}`;
  const { state } = invoice;
  const record = booking.state.status === "done" ? booking.state.data : null;
  const extras: BookingExtras | null = record && {
    orderNo: record.order_no,
    leadGuest: record.guests.filter((guest) => guest.is_lead).map((guest) => `${guest.first_name} ${guest.last_name}`)[0] ?? null,
    adults: record.guests.filter((guest) => guest.guest_type !== "child").length,
    children: record.guests.filter((guest) => guest.guest_type === "child").length,
  };

  return (
    <Workspace title={t("Invoice", "الفاتورة")} trail={[{ to: "/bookings", label: t("My Bookings", "حجوزاتي") }, { to: back, label: t("Booking details", "تفاصيل الحجز") }]}>
      <div className={styles.page} data-live-document="invoice">
        <div className={`invoice-toolbar no-print ${styles.toolbar}`}>
          <BackLink to={back}>{t("Back to booking", "العودة إلى الحجز")}</BackLink>
          {state.status === "done" && (
            <div className={styles.actions}>
              <button type="button" className="button button--outline" onClick={() => window.print()}><Icon name="printer" aria-hidden="true" />{t("Print", "طباعة")}</button>
              <button type="button" className="button button--primary" disabled={download.busy} aria-busy={download.busy} onClick={() => void download.start(state.data.invoice_no)}>
                <Icon name="document" aria-hidden="true" />{download.busy ? t("Preparing PDF…", "جارٍ تجهيز PDF…") : t("Download PDF", "تنزيل PDF")}
              </button>
            </div>
          )}
        </div>
        {download.message && <p className={`no-print ${styles.message}`} data-download={download.message.tone} role={download.message.tone === "error" ? "alert" : "status"}>{t(...download.message.text)}</p>}
        {state.status === "loading" && (
          <div className={`rv-invoice invoice-document ${styles.skeleton}`} data-invoice-state="loading">
            <p role="status">{t("Loading invoice…", "جارٍ تحميل الفاتورة…")}</p>
            <span aria-hidden="true" /><span aria-hidden="true" /><span aria-hidden="true" />
          </div>
        )}
        {state.status === "error" && (
          <div role="alert" data-invoice-state={state.failure}>
            <SystemState title={t(...loadFailureText[state.failure].title)} description={t(...loadFailureText[state.failure].text)} onRetry={isRetryableInvoiceFailure(state.failure) ? invoice.retry : undefined}>
              <Link className="button button--outline" to="/contact">{t("Contact Royal Vacation", "تواصل مع رويال فاكيشن")}</Link>
            </SystemState>
          </div>
        )}
        {state.status === "done" && <InvoiceDocument invoice={state.data} extras={extras} />}
      </div>
    </Workspace>
  );
}

function InvoiceDocument({ invoice, extras }: { invoice: Invoice; extras: BookingExtras | null }) {
  const { t, locale } = useLocale();
  const lang = locale === "ar" ? "ar" : "en";
  const missing = t("Not provided", "غير متوفر");
  const date = (value: string | null) => (value ? formatCalendarDate(value.slice(0, 10), lang) : missing);
  const money = (value: string | null) => (value === null ? missing : <bdi dir="ltr" className={styles.money}>{formatMoney(value, invoice.currency)}</bdi>);
  const name = (value: string | null) => (value ? <bdi>{value}</bdi> : missing);
  const { cancellation } = invoice;
  const guests = extras ? extras.adults + extras.children : 0;
  const unconfirmed = (value: string | null, text: string) => (value === null ? <dd data-pending="true">{text}</dd> : <dd>{money(value)}</dd>);

  return (
    <article className={`invoice-document rv-invoice ${styles.document}`} aria-labelledby="invoice-title" data-invoice-state="done">
      {/* Not <header>/<footer>: the workspace print stylesheet hides those page landmarks. */}
      <div className="rv-invoice__header">
        <BrandLogo withName />
        <div className="rv-invoice__title">
          <h2 id="invoice-title">{t("Invoice", "فاتورة")}</h2>
          {invoice.invoice_status && <span className={`status-badge status-badge--${statusTone(invoice.invoice_status)}`} data-invoice-status={invoice.invoice_status}>{invoiceStatusLabel(invoice.invoice_status, t)}</span>}
        </div>
      </div>

      <dl className="rv-invoice__meta">
        <div><dt>{t("Invoice number", "رقم الفاتورة")}</dt><dd><bdi dir="ltr">{invoice.invoice_no}</bdi></dd></div>
        <div><dt>{t("Issue date", "تاريخ الإصدار")}</dt><dd>{date(invoice.issued_at)}</dd></div>
        <div><dt>{t("Booking reference", "مرجع الحجز")}</dt><dd>{invoice.booking_no ? <bdi dir="ltr">{invoice.booking_no}</bdi> : missing}</dd></div>
        <div><dt>{t("Currency", "العملة")}</dt><dd><bdi dir="ltr">{invoice.currency}</bdi></dd></div>
      </dl>

      <div className="rv-invoice__parties">
        <section aria-labelledby="invoice-agency">
          <h3 id="invoice-agency">{t("Billed to", "فاتورة إلى")}</h3>
          <p className="rv-invoice__strong">{name(invoice.company_name)}</p>
          {extras?.orderNo && <p className="rv-invoice__muted">{t("Order number", "رقم الطلب")}: <bdi dir="ltr">{extras.orderNo}</bdi></p>}
        </section>
        <section aria-labelledby="invoice-customer">
          <h3 id="invoice-customer">{t("Customer", "العميل")}</h3>
          <p className="rv-invoice__strong">{name(invoice.customer_name)}</p>
          {extras?.leadGuest && <p>{t("Lead traveller", "المسافر الرئيسي")}: <bdi>{extras.leadGuest}</bdi></p>}
          {extras && guests > 0 && <p className="rv-invoice__muted">{t(`Adults: ${extras.adults} · Children: ${extras.children}`, `البالغون: ${extras.adults} · الأطفال: ${extras.children}`)}</p>}
        </section>
      </div>

      <section className="rv-invoice__section" aria-labelledby="invoice-stay">
        <h3 id="invoice-stay">{t("Stay", "الإقامة")}</h3>
        <dl className="rv-invoice__stay">
          <div className="rv-invoice__wide"><dt>{t("Hotel", "الفندق")}</dt><dd>{name(invoice.hotel_name)}</dd></div>
          <div><dt>{t("Check-in", "تسجيل الوصول")}</dt><dd>{date(invoice.check_in)}</dd></div>
          <div><dt>{t("Check-out", "تسجيل المغادرة")}</dt><dd>{date(invoice.check_out)}</dd></div>
          <div><dt>{t("Nights", "الليالي")}</dt><dd>{invoice.nights ?? missing}</dd></div>
          <div><dt>{t("Rooms", "الغرف")}</dt><dd>{invoice.rooms_count ?? missing}</dd></div>
          {invoice.booking_status && <div className="rv-invoice__wide"><dt>{t("Booking status", "حالة الحجز")}</dt><dd>{bookingStatusLabel(invoice.booking_status, t)}</dd></div>}
        </dl>
      </section>

      <section className="rv-invoice__section" aria-labelledby="invoice-charges" data-invoice-charges>
        <h3 id="invoice-charges">{t("Charges", "الرسوم")}</h3>
        <table className={`rv-invoice__table ${styles.items}`}>
          <thead><tr><th scope="col">{t("Description", "الوصف")}</th><th scope="col">{t("Amount", "المبلغ")}</th></tr></thead>
          <tbody>
            {invoice.items.length
              ? invoice.items.map((item, index) => <tr key={index}><td>{item.description ? <bdi>{item.description}</bdi> : missing}</td><td>{money(item.amount)}</td></tr>)
              : <tr><td colSpan={2}>{t("No itemised lines were supplied.", "لم تُقدَّم بنود تفصيلية.")}</td></tr>}
          </tbody>
        </table>
        <dl className="rv-invoice__totals" data-invoice-total>
          <div className="rv-invoice__grand"><dt>{cancellation ? t("Original invoice total", "إجمالي الفاتورة الأصلي") : t("Total", "الإجمالي")}</dt><dd>{money(invoice.total)}</dd></div>
        </dl>
      </section>

      {cancellation && (
        <section className="rv-invoice__section rv-invoice__cancellation" aria-labelledby="invoice-cancellation" data-invoice-cancellation>
          <h3 id="invoice-cancellation">{t("Cancellation", "الإلغاء")}</h3>
          <dl className="rv-invoice__totals rv-invoice__totals--full">
            <div><dt>{t("Cancellation status", "حالة الإلغاء")}</dt><dd>{cancellation.status ? cancellationStatusLabel(cancellation.status, t) : missing}</dd></div>
            <div data-cancellation-charge><dt>{t("Cancellation charge", "رسوم الإلغاء")}</dt>{unconfirmed(cancellation.customer_cancellation_charge, t("Not confirmed", "غير مؤكدة"))}</div>
            <div data-cancellation-refund><dt>{t("Customer refund", "استرداد العميل")}</dt>{unconfirmed(cancellation.customer_refund_amount, t("Not confirmed", "غير مؤكد"))}</div>
          </dl>
          <p className="rv-invoice__muted">{t("The original invoice total is unchanged. Cancellation amounts are shown separately, as recorded.", "إجمالي الفاتورة الأصلي لم يتغير. تظهر مبالغ الإلغاء منفصلة كما سُجلت.")}</p>
        </section>
      )}

      <div className="rv-invoice__footer">
        <p>{t("Royal Vacation · Travel agency partner platform", "رويال فاكيشن · منصة شركاء وكالات السفر")}</p>
        <p>{t("Amounts are shown exactly as issued.", "تظهر المبالغ كما صدرت تمامًا.")}</p>
      </div>
    </article>
  );
}

const statusTone = (status: string) => (status === "issued" || status === "paid" ? "confirmed" : status === "cancelled" || status === "void" ? "failed" : "neutral");
