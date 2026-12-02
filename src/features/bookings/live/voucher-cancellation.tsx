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

export function VoucherCancellationPolicy({ resource }: { resource: ReturnType<typeof useVoucherPolicy> }) {
  const { t, locale } = useLocale();
  const { state, retry } = resource;
  const policy = state.status === "done" ? state.data : null;
  const kind = policyKind(policy);
  const deadline = policy && (kind === "free" || kind === "free_expired") ? policyDeadline(policy, locale) : null;
  const failed = state.status === "error" && !isMissingPolicyFailure(state.failure);
  return (
    <section className={styles.section} data-voucher-policy={state.status === "loading" ? "loading" : failed ? "error" : kind}>
      <h3>{t("Cancellation policy", "سياسة الإلغاء")}</h3>
      <div>
        {state.status === "loading" ? (
          <p role="status">{t("Loading cancellation terms…", "جارٍ تحميل شروط الإلغاء…")}</p>
        ) : failed ? (
          <div role="alert">
            <p>{t("Cancellation terms couldn't be loaded. Confirm them with Royal Vacation before cancelling.", "تعذر تحميل شروط الإلغاء. تأكد منها مع رويال فاكيشن قبل الإلغاء.")}</p>
            <button type="button" className={`button button--outline ${styles.screenOnly}`} onClick={retry}>{t("Try again", "حاول مرة أخرى")}</button>
          </div>
        ) : !policy || kind === "unavailable" ? (
          <p>{t("Cancellation policy information wasn't supplied for this booking. This doesn't mean it's non-refundable: confirm the terms with Royal Vacation before cancelling.", "لم تُقدَّم معلومات سياسة الإلغاء لهذا الحجز. هذا لا يعني أنه غير قابل للاسترداد: تأكد من الشروط مع رويال فاكيشن قبل الإلغاء.")}</p>
        ) : (
          <>
            <dl className={styles.grid}>
              <div><dt>{t("Policy", "السياسة")}</dt><dd>{policyTitle(policy, kind, t)}</dd></div>
              {deadline && <div><dt>{kind === "free" ? t("Free cancellation until", "الإلغاء مجاني حتى") : t("Free cancellation ended on", "انتهى الإلغاء المجاني في")}</dt><dd>{deadline.text} <bdi dir="ltr">({deadline.zone})</bdi></dd></div>}
            </dl>
            {policy.message && <p><bdi>{policy.message}</bdi></p>}
            {(kind === "free" || kind === "free_expired") && <p>{t("Charges after the free-cancellation deadline weren't supplied.", "لم تُقدَّم الرسوم بعد الموعد النهائي للإلغاء المجاني.")}</p>}
          </>
        )}
      </div>
    </section>
  );
}
