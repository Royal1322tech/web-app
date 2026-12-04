import { useLocale } from "@/features/localization/locale-provider";
import { useB2BResource } from "@/lib/api/use-b2b-resource";
import { classifyCancellationError, getCancellationPolicy } from "./b2b-cancellation";
import { policyDeadline, policyKind, policyTitle } from "./cancellation-policy-model";
import { isMissingPolicyFailure } from "./cancellation-state";
import styles from "./live-bookings.module.css";

/*
 * The voucher's cancellation terms, from GET /b2b/bookings/{booking}/cancellation-policy. Only the
 * terms are printed: no refund or paid amounts, no preview token, no cancellation actions.
 */
export const useVoucherPolicy = (bookingId: string) =>
  useB2BResource(`voucher-policy:${bookingId}`, (token, signal) => getCancellationPolicy(bookingId, { token, signal }), classifyCancellationError);

/** The voucher prints the free-cancellation deadline (the backend's own, in the policy's timezone) and nothing more. */
export function VoucherCancellationPolicy({ resource }: { resource: ReturnType<typeof useVoucherPolicy> }) {
  const { t, locale } = useLocale();
  const { state, retry } = resource;
  const policy = state.status === "done" ? state.data : null;
  const kind = policyKind(policy);
  const deadline = policy && (kind === "free" || kind === "free_expired") ? policyDeadline(policy, locale) : null;
  const failed = state.status === "error" && !isMissingPolicyFailure(state.failure);
  // Without a deadline: the policy's own state, or "not supplied". A date is never made up.
  const fallback = kind === "unavailable" || !policy ? t("Not supplied. Confirm with Royal Vacation.", "غير متوفرة. تأكد منها مع رويال فاكيشن.") : policyTitle(policy, kind, t);
  return (
    <section className={styles.section} data-voucher-policy={state.status === "loading" ? "loading" : failed ? "error" : kind}>
      <h3>{t("Cancellation policy", "سياسة الإلغاء")}</h3>
      <div>
        {state.status === "loading" ? (
          <p role="status">{t("Loading…", "جارٍ التحميل…")}</p>
        ) : failed ? (
          <div role="alert" className={styles.voucherPolicyError}>
            <p>{t("Couldn't be loaded.", "تعذر التحميل.")}</p>
            <button type="button" className={`button button--outline ${styles.screenOnly}`} onClick={retry}>{t("Try again", "حاول مرة أخرى")}</button>
          </div>
        ) : deadline ? (
          <dl className={styles.voucherDeadline}>
            <dt>{kind === "free" ? t("Free cancellation until", "الإلغاء مجاني حتى") : t("Free cancellation ended on", "انتهى الإلغاء المجاني في")}</dt>
            <dd data-voucher-deadline>{deadline.text} <bdi dir="ltr">({deadline.zone})</bdi></dd>
          </dl>
        ) : (
          <p data-voucher-deadline="none">{fallback}</p>
        )}
      </div>
    </section>
  );
}
