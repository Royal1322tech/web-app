import type { RefObject } from "react";
import { Link } from "react-router-dom";
import { Icon } from "@/components/ui/icon";
import { ResponsiveImage } from "@/components/ui/responsive-image";
import { useText } from "../ui";
import type { Receipt } from "./submission";
import styles from "./list-car.module.css";

/** The two ways on from either final screen. */
export function ResultActions({ onAnother }: { onAnother: () => void }) {
  const { t } = useText();
  return (
    <div className={styles.resultActions}>
      <Link className={`button ${styles.back}`} to="/"><Icon name="home" aria-hidden="true" />{t("Back to Home", "العودة للرئيسية")}</Link>
      <button type="button" className={`button ${styles.next}`} onClick={onAnother}><Icon name="car" aria-hidden="true" />{t("List Another Vehicle", "إضافة سيارة أخرى")}</button>
    </div>
  );
}

/** Shown only with a receipt from the server (see submission.ts). */
export function Submitted({ receipt, headingRef, onAnother }: { receipt: Receipt; headingRef: RefObject<HTMLHeadingElement | null>; onAnother: () => void }) {
  const { t, locale } = useText();
  const received = new Date(receipt.submittedAt ?? "");
  const when = Number.isNaN(received.getTime()) ? null : new Intl.DateTimeFormat(locale === "ar" ? "ar-EG" : "en-US", { dateStyle: "medium", timeStyle: "short" }).format(received);
  const stages: [string, string, string, string][] = [
    ["Application Submitted", "تم إرسال الطلب", "Your request has been successfully received.", "تم استلام طلبك بنجاح."],
    ["Under Review", "قيد المراجعة", "Our team is verifying your information and documents.", "يتحقق فريقنا من بياناتك ومستنداتك."],
    ["Approval & Activation", "الموافقة والتفعيل", "You'll receive a notification once your vehicle is approved and live.", "سيصلك إشعار فور الموافقة على سيارتك وتفعيلها."],
  ];
  return (
    <section className={styles.result} aria-labelledby="list-car-submitted" data-list-car-submitted>
      <div className={styles.resultImage}><ResponsiveImage src="/images/rental/partner/vclass-square.webp" alt="" width={800} height={800} sizes="320px" /></div>
      <div className={styles.resultBody}>
        <span className={styles.successMark} aria-hidden="true"><Icon name="check" /></span>
        <h2 id="list-car-submitted" ref={headingRef} tabIndex={-1}>{t("Application Submitted!", "تم إرسال طلبك!")}</h2>
        <p className={styles.lead}>{t("Thank you for listing your vehicle with Royal Vacation.", "شكرًا لإضافة سيارتك إلى رويال فاكيشن.")}</p>
        <p>{t("Your application has been received and is now under review by our team. We'll let you know the result as soon as possible.", "استلمنا طلبك وهو الآن قيد المراجعة لدى فريقنا. سنبلغك بالنتيجة في أقرب وقت.")}</p>
        <ol className={styles.timeline}>
          {stages.map(([en, ar, textEn, textAr], index) => (
            <li key={en} data-state={index === 0 ? "done" : "upcoming"}>
              <span aria-hidden="true">{index === 0 && <Icon name="check" />}</span>
              <div><strong>{t(en, ar)}</strong><small>{t(textEn, textAr)}</small></div>
              {index === 0 && when && <time dateTime={receipt.submittedAt}>{when}</time>}
            </li>
          ))}
        </ol>
        <ResultActions onAnother={onAnother} />
      </div>
    </section>
  );
}
