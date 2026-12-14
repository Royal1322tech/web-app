import { Icon } from "@/components/ui/icon";
import { useLocale } from "@/features/localization/locale-provider";
import styles from "./bank-transfer.module.css";

/*
 * The backend's bank transfer is still a simulation (no real money moves; approval credits a test
 * wallet). Remove this notice only when the backend confirms it's live.
 */
export function NotLiveNotice() {
  const { t } = useLocale();
  return (
    <p className={styles.notLive} data-payment-not-live>
      <Icon name="info" aria-hidden="true" />
      <span>{t("Payments aren't live yet. Don't send real money.", "الدفع لم يُفعَّل بعد. لا تحوّل أموالًا حقيقية.")}</span>
    </p>
  );
}
