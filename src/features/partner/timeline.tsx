import { Icon, type IconName } from "@/components/ui/icon";
import { useLocale } from "@/features/localization/locale-provider";
import styles from "./partner.module.css";

const stages: [string, string][] = [["Submitted", "تم الإرسال"], ["Under Review", "قيد المراجعة"], ["Approved", "تمت الموافقة"], ["Live on Platform", "متاحة على المنصة"]];
/** Only "Submitted" is ever reached: nothing reviews or publishes a local submission. */
export function ApplicationTimeline({ icons }: { icons?: IconName[] } = {}) {
  const { t } = useLocale();
  return (
    <ol className={styles.timeline} aria-label={t("Application status", "حالة الطلب")} data-timeline>
      {stages.map(([en, ar], index) => (
        <li key={en} data-state={index === 0 ? "current" : "upcoming"} aria-current={index === 0 ? "step" : undefined}>
          <span className={styles.mark} aria-hidden="true">{icons ? <Icon name={icons[index]} /> : index === 0 ? <Icon name="check" /> : index + 1}</span>
          <span>{t(en, ar)}<small>{index === 0 ? t("Done", "تم") : t("Not started", "لم يبدأ")}</small></span>
        </li>
      ))}
    </ol>
  );
}
