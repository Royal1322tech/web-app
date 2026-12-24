import { Icon, type IconName } from "@/components/ui/icon";
import { useLocale } from "@/features/localization/locale-provider";
import { TransportReveal, tmItem } from "@/features/car-rental/transport-reveal";
import "@/features/car-rental/transport-motion.css";
import styles from "./how-it-works.module.css";

const steps: { icon: IconName; title: [string, string]; text: [string, string] }[] = [
  { icon: "pencil", title: ["Register", "سجّل"], text: ["Choose your registration type and provide your basic information.", "اختر نوع التسجيل وأدخل بياناتك الأساسية."] },
  { icon: "car", title: ["Add Details", "أضف التفاصيل"], text: ["Complete your vehicle and driver information.", "أكمل بيانات السيارة والسائق."] },
  { icon: "document", title: ["Upload Documents", "ارفع المستندات"], text: ["Upload the required documents for your application.", "ارفع المستندات المطلوبة لطلبك."] },
  { icon: "shield", title: ["Get Approved", "احصل على الموافقة"], text: ["Your application will be reviewed before approval.", "سيتم مراجعة طلبك قبل الموافقة عليه."] },
];

/** The partner journey, below the two registration cards. Approval is a review result, never an activation. */
export function PartnerHowItWorks() {
  const { t } = useLocale();
  return (
    <TransportReveal className={styles.wrap} testId="partner-how-reveal">
      <section className={styles.how} aria-labelledby="partner-how-title" data-partner-how {...tmItem(0)}>
        <h2 id="partner-how-title" className={styles.title}>{t("How It Works", "كيف يعمل")}</h2>
        <ol className={styles.steps}>
          {steps.map((step, index) => (
            <li key={step.title[0]} className={styles.step} {...tmItem(index + 1)}>
              <span className={styles.circle} aria-hidden="true"><Icon name={step.icon} /></span>
              <h3><span className={styles.number} aria-hidden="true">{index + 1}.</span> {t(...step.title)}</h3>
              <p>{t(...step.text)}</p>
              {index < steps.length - 1 && <span className={styles.arrow} aria-hidden="true"><Icon name="arrowRight" /></span>}
            </li>
          ))}
        </ol>
      </section>
    </TransportReveal>
  );
}
