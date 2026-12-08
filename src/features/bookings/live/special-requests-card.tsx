import { useLocale } from "@/features/localization/locale-provider";
import type { BookingSpecialRequests, SpecialRequestDelivery, SpecialRequestFollowUp } from "./b2b-bookings";
import styles from "./special-requests-card.module.css";

type Text = [string, string];
const DELIVERY: Record<SpecialRequestDelivery, Text> = {
  saved: ["Saved with booking", "محفوظ مع الحجز"],
  submitted: ["Sent to supplier", "أُرسل إلى المورد"],
  supplier_accepted: ["Accepted by supplier", "استلمه المورد"],
  delivery_unknown: ["Delivery not confirmed", "لم يتأكد وصول الطلب"],
  unsupported: ["Royal follow-up required", "يحتاج متابعة رويال"],
};
const FOLLOW_UP: Record<SpecialRequestFollowUp, Text> = {
  open: ["Open", "مفتوح"],
  in_progress: ["In progress", "قيد المعالجة"],
  waiting_for_customer: ["Waiting for customer", "بانتظار العميل"],
  resolved: ["Resolved", "تم الحل"],
  closed: ["Closed", "مغلق"],
};
const UNAVAILABLE: Text = ["Status unavailable", "الحالة غير متاحة"];
export const DISCLAIMER: Text = ["Special requests are subject to availability and hotel confirmation.", "الطلبات الخاصة حسب التوافر وتخضع لتأكيد الفندق."];

/**
 * The booking's special request (docs/b2b-special-requests.md): the text as plain text, where its
 * delivery stands, and the public follow-up status. Supplier acceptance is never presented as hotel
 * confirmation or fulfilment (the API has no such state), and nothing internal is shown.
 */
export function SpecialRequestsCard({ request }: { request: BookingSpecialRequests }) {
  const { t } = useLocale();
  const status = request.deliveryStatus;
  return (
    <section className={styles.card} aria-labelledby="booking-special-requests" data-special-requests-card data-delivery-status={status ?? "unknown"}>
      <h3 id="booking-special-requests">{t("Special requests", "طلبات خاصة")}</h3>
      {/* Plain text (React escapes it), line breaks kept. */}
      <p className={styles.text} dir="auto" data-special-requests-text>{request.text}</p>
      <dl className={styles.facts}>
        <div>
          <dt>{t("Request status", "حالة الطلب")}</dt>
          <dd><span className={styles.pill} data-tone={status === "delivery_unknown" || status === "unsupported" ? "attention" : undefined} data-delivery-label>{t(...(status ? DELIVERY[status] : UNAVAILABLE))}</span></dd>
        </div>
        {request.followUp && (
          <div data-follow-up={request.followUp.status}>
            <dt>{t("Royal follow-up", "متابعة رويال")}</dt>
            <dd data-follow-up-label>{t(...(request.followUp.status === "unknown" ? UNAVAILABLE : FOLLOW_UP[request.followUp.status]))}</dd>
          </div>
        )}
      </dl>
      {status === "supplier_accepted" && <p className={styles.muted} data-not-hotel-confirmation>{t("The supplier received your request. This isn't a confirmation from the hotel.", "استلم المورد طلبك. هذا ليس تأكيدًا من الفندق.")}</p>}
      <p className={styles.disclaimer} data-special-requests-disclaimer>{t(...DISCLAIMER)}</p>
    </section>
  );
}
