import { useEffect, useId, useState } from "react";
import { Link } from "react-router-dom";
import { Icon } from "@/components/ui/icon";
import { useLocale } from "@/features/localization/locale-provider";
import { formatCalendarDate, formatDateTime } from "@/lib/format-date";
import { minorToDecimal } from "@/features/finance/currency-checkout";
import { formatMoney } from "@/lib/money";
import { PayLaterAction } from "./pay-later-action";
import type { ResourceState } from "@/lib/api/use-b2b-resource";
import type { StaySnapshot } from "../lib/stay-snapshot";
import type { CancellationFailure, CancellationPolicy, CancellationStatus } from "./b2b-cancellation";
import { cancellationStatusLabel } from "./b2b-cancellation";
import { paymentNote, type BookingConfirmation } from "./b2b-booking-confirm";
import type { BookingSpecialRequests, LiveBooking, LiveGuest } from "./b2b-bookings";
import { paymentStatusText } from "./booking-result-model";
import { policyDeadline, policyKind, policyTitle, type PolicyKind } from "./cancellation-policy-model";
import { bookingDate, bookingNights, bookingTotal } from "./live-booking-ui";
import styles from "./booking-detail.module.css";

type Detail = LiveBooking & { guests: LiveGuest[]; specialRequests?: BookingSpecialRequests | null };

/** The booking reference with a copy action. */
export function CopyReference({ value }: { value: string }) {
  const { t } = useLocale();
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(false), 2000);
    return () => clearTimeout(timer);
  }, [copied]);
  return (
    <button type="button" className={styles.copy} data-copied={copied || undefined} data-copy-reference onClick={() => { void navigator.clipboard?.writeText(value).then(() => setCopied(true), () => setCopied(false)); }} aria-label={copied ? t("Booking reference copied", "تم نسخ رقم الحجز") : t("Copy booking reference", "نسخ رقم الحجز")}>
      <Icon name={copied ? "check" : "copy"} aria-hidden="true" />{copied ? t("Copied", "تم النسخ") : t("Copy", "نسخ")}
    </button>
  );
}

/** The hotel and stay. The booking record has no hotel for a supplier booking, so this uses what the API returns, then what this tab's checkout showed; otherwise it says so. */
export function HotelInfoCard({ booking, snapshot, invoiceHotelName = null }: { booking: Detail; snapshot: StaySnapshot | null; invoiceHotelName?: string | null }) {
  const { t, locale } = useLocale();
  const lang = locale === "ar" ? "ar" : "en";
  const id = useId();
  const [imageFailed, setImageFailed] = useState(false);
  const name = booking.hotel_name ?? snapshot?.hotelName ?? invoiceHotelName ?? null;
  const address = snapshot?.address ?? null;
  const image = !imageFailed ? snapshot?.image ?? null : null;
  const lead = booking.guests.find((guest) => guest.is_lead);
  const adults = booking.guests.filter((guest) => guest.guest_type !== "child").length;
  const children = booking.guests.length - adults;
  const nights = bookingNights(booking);
  const none = <span className={styles.muted}>{t("Not provided", "غير متوفر")}</span>;
  return (
    <section className={styles.card} aria-labelledby={`${id}-hotel`} data-hotel-info>
      <div className={styles.cover}>
        {image
          ? <img className={styles.coverImage} src={image} alt="" referrerPolicy="no-referrer" onError={() => setImageFailed(true)} />
          : <div className={styles.noPhotoFrame} data-image-missing><Icon name="building" aria-hidden="true" /></div>}
      </div>
      <h3 id={`${id}-hotel`}>{name ? <bdi>{name}</bdi> : t("Hotel booking", "حجز فندقي")}</h3>
      {address && <p className={styles.address}><Icon name="pin" aria-hidden="true" /><bdi>{address}</bdi></p>}
      {!name && !address && <p className={styles.muted}>{t("Hotel name, address and room aren't included in the booking record.", "لا يتضمن سجل الحجز اسم الفندق وعنوانه والغرفة.")}</p>}
      <dl className={styles.facts}>
        {snapshot?.roomName && <div><dt>{t("Room", "الغرفة")}</dt><dd><bdi>{snapshot.roomName}</bdi></dd></div>}
        {snapshot?.mealName && <div><dt>{t("Meal plan", "الوجبات")}</dt><dd><bdi>{snapshot.mealName}</bdi></dd></div>}
        <div><dt>{t("Check-in", "الوصول")}</dt><dd>{bookingDate(booking.check_in, lang) ?? none}</dd></div>
        <div><dt>{t("Check-out", "المغادرة")}</dt><dd>{bookingDate(booking.check_out, lang) ?? none}</dd></div>
        <div><dt>{t("Nights", "الليالي")}</dt><dd><bdi dir="ltr">{nights ?? "—"}</bdi></dd></div>
        <div><dt>{t("Rooms", "الغرف")}</dt><dd><bdi dir="ltr">{booking.rooms_count ?? "—"}</bdi></dd></div>
        <div><dt>{t("Adults / children", "البالغون / الأطفال")}</dt><dd><bdi dir="ltr">{booking.guests.length ? `${adults} / ${children}` : "—"}</bdi></dd></div>
        <div><dt>{t("Lead guest", "الضيف الرئيسي")}</dt><dd>{lead ? <bdi>{lead.first_name} {lead.last_name}</bdi> : none}</dd></div>
        {booking.customer && <div><dt>{t("Customer", "العميل")}</dt><dd><Link to={`/customers/${encodeURIComponent(booking.customer.id)}`}><bdi>{booking.customer.first_name} {booking.customer.last_name}</bdi></Link></dd></div>}
        {booking.order_no && <div><dt>{t("Order number", "رقم الطلب")}</dt><dd><bdi dir="ltr">{booking.order_no}</bdi></dd></div>}
        <div><dt>{t("Special requests", "الطلبات الخاصة")}</dt><dd>{booking.specialRequests ? t("See below", "انظر أدناه") : t("Not provided", "غير متوفرة")}</dd></div>
      </dl>
    </section>
  );
}

const methodLabel = (method: StaySnapshot["method"] | undefined, t: (en: string, ar: string) => string) =>
  method === "wallet" ? t("Royal Wallet", "محفظة رويال") : method === "bank_transfer" ? t("Bank Transfer", "تحويل بنكي") : method === "pay_later" ? t("Pay Later", "ادفع لاحقًا") : null;

/**
 * Payment information. The method is the one the checkout used in this tab (the booking record doesn't say);
 * the status and dates are the backend's payment object. The Customer Selling Price is the only amount.
 */
export function PaymentInfoCard({ booking, snapshot, payment, retry }: {
  booking: Detail;
  snapshot: StaySnapshot | null;
  payment: ResourceState<BookingConfirmation | null, string>;
  retry: () => void;
}) {
  const { t, locale } = useLocale();
  const lang = locale === "ar" ? "ar" : "en";
  const id = useId();
  const read = payment.status === "done" ? payment.data?.payment ?? null : null;
  // While the status is read again (after a Pay Later attempt) the last answer stays on screen, so the attempt's message isn't lost.
  const [lastRead, setLastRead] = useState<typeof read>(null);
  if (read && read !== lastRead) setLastRead(read);
  const shownRead = read ?? (payment.status === "loading" ? lastRead : null);
  // The settlement may come with the booking record or with its payment status; either is the server's.
  const checkout = booking.checkout ?? (payment.status === "done" ? payment.data?.checkout ?? null : null);
  const total = bookingTotal({ ...booking, checkout });
  const walletCharge = checkout && checkout.currency !== "USD" ? formatMoney(minorToDecimal(checkout.wallet_amount_minor), "USD") : null;
  const method = methodLabel(snapshot?.method, t);
  const statusLine = paymentStatusText(read, t);
  const note = paymentNote(read, (iso) => formatDateTime(iso, lang));
  return (
    <section className={styles.card} aria-labelledby={`${id}-payment`} data-payment-info>
      <h3 id={`${id}-payment`}>{t("Payment information", "معلومات الدفع")}</h3>
      {payment.status === "loading" && <p className={styles.muted} role="status">{t("Loading payment details…", "جارٍ تحميل تفاصيل الدفع…")}</p>}
      {payment.status === "error" && (
        <div role="alert" className={styles.inlineError}>
          <p>{t("Payment details couldn't be loaded just now.", "تعذر تحميل تفاصيل الدفع الآن.")}</p>
          <button type="button" className="button button--outline" onClick={retry}>{t("Try again", "حاول مرة أخرى")}</button>
        </div>
      )}
      <dl className={styles.facts}>
        <div><dt>{t("Payment method", "طريقة الدفع")}</dt><dd>{method ?? <span className={styles.muted}>{t("Not provided", "غير متوفر")}</span>}</dd></div>
        <div><dt>{t("Payment status", "حالة الدفع")}</dt><dd data-payment-status-line>{statusLine ?? <span className={styles.muted}>{payment.status === "loading" ? "…" : t("Not reported", "غير مُبلَّغ")}</span>}</dd></div>
        <div><dt>{t("Customer selling price", "سعر البيع للعميل")}</dt><dd>{total ? <bdi dir="ltr">{total}</bdi> : <span className={styles.muted}>{t("Not provided", "غير متوفر")}</span>}</dd></div>
        {walletCharge && <div data-payment-wallet-charge><dt>{t("Charged to your wallet (USD)", "يُخصم من محفظتك (دولار)")}</dt><dd><bdi dir="ltr">{walletCharge}</bdi></dd></div>}
        {(checkout?.currency ?? booking.currency) && <div><dt>{t("Currency", "العملة")}</dt><dd><bdi dir="ltr">{checkout?.currency ?? booking.currency}</bdi></dd></div>}
        {read?.paid_at && <div><dt>{t("Payment date", "تاريخ الدفع")}</dt><dd><bdi dir="ltr">{formatDateTime(read.paid_at, lang)}</bdi></dd></div>}
      </dl>
      {note && <p className={styles.note} data-payment-note={note.kind}>{t(...note.text)}</p>}
      {shownRead && <PayLaterAction bookingId={booking.booking_id} payment={shownRead} checkout={checkout} reloading={payment.status === "loading"} onChanged={retry} />}
    </section>
  );
}

const policyTone: Record<PolicyKind, "good" | "warn" | "bad" | "neutral"> = { free: "good", free_expired: "warn", partial_refund: "warn", conditional: "warn", non_refundable: "bad", unavailable: "neutral" };

/**
 * The cancellation policy exactly as the backend returned it (nothing is computed here), or a truthful
 * "not available". It never turns missing data into "non-refundable": that reading comes only from a
 * policy the backend marked non-refundable.
 */
export function PolicyCard({ policy, request, retry }: {
  policy: ResourceState<CancellationPolicy | null, CancellationFailure>;
  request: CancellationStatus | null | undefined;
  retry: () => void;
}) {
  const { t, locale } = useLocale();
  const id = useId();
  const data = policy.status === "done" ? policy.data : null;
  const kind = policyKind(data);
  const deadline = data && (kind === "free" || kind === "free_expired") ? policyDeadline(data, locale) : null;
  return (
    <section className={styles.card} aria-labelledby={`${id}-policy`} data-booking-policy-card>
      <h3 id={`${id}-policy`}>{t("Cancellation policy", "سياسة الإلغاء")}</h3>
      {policy.status === "loading" && <p className={styles.muted} role="status">{t("Checking the cancellation policy…", "جارٍ التحقق من سياسة الإلغاء…")}</p>}
      {request && <p className={styles.policyBadge} data-tone="warn" data-policy-state="request">{t("Cancellation request:", "طلب الإلغاء:")} {cancellationStatusLabel(request.status, t)}</p>}
      {policy.status === "error" && policy.failure !== "not_found" && policy.failure !== "conflict" && policy.failure !== "validation" && (
        <div role="alert" className={styles.inlineError}>
          <p>{t("The cancellation policy couldn't be loaded just now.", "تعذر تحميل سياسة الإلغاء الآن.")}</p>
          {policy.failure !== "signed_out" && policy.failure !== "forbidden" && <button type="button" className="button button--outline" onClick={retry}>{t("Try again", "حاول مرة أخرى")}</button>}
        </div>
      )}
      {(policy.status === "done" || (policy.status === "error" && ["not_found", "conflict", "validation"].includes(policy.failure))) && (
        kind === "unavailable"
          ? <p className={styles.muted} data-policy-state="unavailable">{t("A verified cancellation policy isn't available for this booking. Contact Royal Vacation for its cancellation terms.", "لا تتوفر سياسة إلغاء موثّقة لهذا الحجز. تواصل مع رويال فاكيشن لمعرفة شروط الإلغاء.")}</p>
          : (
            <div className={styles.policyBody} data-policy-state={kind}>
              <p className={styles.policyBadge} data-tone={policyTone[kind]}>{policyTitle(data, kind, t)}</p>
              {deadline && <p className={styles.policyDeadline}>{kind === "free" ? t("Free until", "مجاني حتى") : t("Free cancellation ended", "انتهى الإلغاء المجاني")} <bdi>{deadline.text}</bdi> <bdi dir="ltr">({deadline.zone})</bdi></p>}
              {data?.message && <p className={styles.muted}><bdi>{data.message}</bdi></p>}
            </div>
          )
      )}
    </section>
  );
}

/** Created, paid and confirmed times, only as the backend recorded them. */
export function stamp(value: string | null) {
  return value ? `${value.slice(0, 16).replace("T", " ")} UTC` : null;
}

export { formatCalendarDate };
