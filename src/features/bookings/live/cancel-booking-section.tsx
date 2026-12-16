import { useRef, useState } from "react";
import { Link } from "react-router-dom";
import { useLocale } from "@/features/localization/locale-provider";
import { isRetryableCancellationFailure } from "./b2b-cancellation";
import { cancelFailureText } from "./cancel-failure-text";
import { CancelBookingDialog } from "./cancel-booking-dialog";
import { cancellationAvailability, isMissingPolicyFailure, isRequestBlocking, needsRenewedAcceptance, type UnavailableReason } from "./cancellation-state";
import { royalDeadlineText } from "./cancellation-policy-model";
import { CancellationTerms } from "./cancellation-policy-view";
import { CancellationResult } from "./cancellation-result";
import type { BookingCancellation } from "./use-booking-cancellation";
import styles from "./cancel-booking-section.module.css";

const reasonText: Record<UnavailableReason, [string, string]> = {
  booking_closed: ["This booking can't be cancelled in its current state.", "لا يمكن إلغاء هذا الحجز في حالته الحالية."],
  no_policy: ["A verified cancellation policy isn't available for this booking.", "لا تتوفر سياسة إلغاء موثّقة لهذا الحجز."],
  deadline_passed: ["The free-cancellation deadline has passed.", "انتهت مهلة الإلغاء المجاني."],
  not_permitted: ["Royal Vacation can't accept an online cancellation for this booking.", "لا تستطيع رويال فاكيشن قبول إلغاء هذا الحجز عبر الإنترنت."],
};

/**
 * The Booking Details cancellation card. Eligibility is the backend's: a verified policy that permits
 * it shows the terms and "Cancel booking"; anything else says why (from the backend's own fields) and
 * offers support. An existing request replaces the action with its status and refund status.
 */
export function CancelBookingSection({ bookingId, bookingStatus, cancellation, support, onSubmitted }: {
  bookingId: string;
  bookingStatus: string;
  cancellation: BookingCancellation;
  /** Where to get help when it can't be done online (a support link or the report-an-issue action). */
  support: React.ReactNode;
  onSubmitted: () => void;
}) {
  const { t, locale } = useLocale();
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const { policy, request } = cancellation;
  // Confirmed bookings only, from a verified policy. It states a date, not what cancelling would cost.
  const royalDeadline = bookingStatus === "confirmed" && request?.status !== "cancelled" && policy.status === "done" && policy.data?.verified
    ? royalDeadlineText(policy.data.free_cancellation_until, locale)
    : null;

  let content: React.ReactNode;
  if (policy.status === "loading" || cancellation.requestLoading) {
    content = (
      <div className={styles.stack} role="status" aria-busy="true" data-cancel-state="loading">
        <div className={styles.skeleton} aria-hidden="true" />
        <p className={styles.reason}>{t("Checking the cancellation policy…", "جارٍ التحقق من سياسة الإلغاء…")}</p>
      </div>
    );
  } else if (request) {
    // A failed request leaves the booking as it was: if the backend still permits cancellation, it can be requested again.
    const again = !isRequestBlocking(request) && policy.status === "done" ? cancellationAvailability(policy.data, bookingStatus) : null;
    const result = (
      <CancellationResult
        request={request}
        bookingStatus={bookingStatus}
        currency={policy.status === "done" ? policy.data?.currency ?? null : null}
        onReviewTerms={() => setOpen(true)}
        polling={cancellation.polling}
        timedOut={cancellation.timedOut}
        onCheckAgain={cancellation.recheck}
        support={support}
      />
    );
    content = again?.kind === "eligible" ? (
      <div className={styles.stack} data-cancel-state="eligible">
        {result}
        <div className={styles.actions}>
          <button ref={trigger} type="button" className="button button--outline button--danger" onClick={() => setOpen(true)}>{t("Cancel booking", "إلغاء الحجز")}</button>
        </div>
      </div>
    ) : result;
  } else if (policy.status === "error" && !isMissingPolicyFailure(policy.failure)) {
    content = (
      <div className={styles.stack} data-cancel-state="error">
        <p className={styles.error} role="alert">{policy.failure === "network" ? t("We couldn't reach the server. Check your connection.", "تعذر الوصول إلى الخادم. تحقق من اتصالك.") : t(...cancelFailureText[policy.failure])}</p>
        <div className={styles.actions}>
          {policy.failure !== "signed_out" && policy.failure !== "forbidden" && (policy.failure === "network" || isRetryableCancellationFailure(policy.failure)) && <button type="button" className="button button--outline" onClick={cancellation.retryPolicy}>{t("Try again", "حاول مرة أخرى")}</button>}
          {support}
        </div>
      </div>
    );
  } else {
    const availability = cancellationAvailability(policy.status === "done" ? policy.data : null, bookingStatus);
    content = availability.kind === "eligible" ? (
      <div className={styles.stack} data-cancel-state="eligible">
        {/* Terms, deadline and Estimated Refund come from the backend policy only (never from the customer total). */}
        <CancellationTerms policy={availability.policy} hideDeadline={!!royalDeadline} />
        <div className={styles.actions}>
          {/* Never gated on a status badge or the viewport: only a verified policy that permits it shows this. */}
          <button ref={trigger} type="button" className="button button--outline button--danger" onClick={() => setOpen(true)}>{t("Cancel booking", "إلغاء الحجز")}</button>
        </div>
      </div>
    ) : (
      <div className={styles.stack} data-cancel-state="unavailable" data-unavailable-reason={availability.reason}>
        <p className={styles.lead}>{t("Cancellation isn't available for this booking right now.", "الإلغاء غير متاح لهذا الحجز حاليًا.")}</p>
        <p className={styles.reason}>{t(...reasonText[availability.reason])}</p>
        {availability.policy?.message && <p className={styles.reason}><bdi>{availability.policy.message}</bdi></p>}
        {availability.policy && availability.reason === "deadline_passed" && <CancellationTerms policy={availability.policy} hideDeadline={!!royalDeadline} />}
        <div className={styles.actions}>{support}</div>
      </div>
    );
  }

  return (
    <section className={styles.card} data-cancel-section aria-labelledby={`cancel-${bookingId}-title`}>
      <h3 id={`cancel-${bookingId}-title`} className={styles.title}>{t("Cancellation", "الإلغاء")}</h3>
      {royalDeadline && (
        <dl className={styles.deadline} data-royal-deadline>
          <dt>{t("Royal cancellation deadline", "آخر موعد للإلغاء لدى رويال")}</dt>
          <dd><bdi>{royalDeadline}</bdi> <bdi dir="ltr">(UTC)</bdi></dd>
        </dl>
      )}
      {content}
      {open && (
        <CancelBookingDialog
          bookingId={bookingId}
          renewal={needsRenewedAcceptance(request)}
          onClose={() => { setOpen(false); trigger.current?.focus(); }}
          onSubmitted={onSubmitted}
        />
      )}
    </section>
  );
}

/** The support action shown when something can't be done online. */
export function CancellationSupportLink({ to, label }: { to: string; label: string }) {
  return <Link className="button button--outline" to={to}>{label}</Link>;
}
