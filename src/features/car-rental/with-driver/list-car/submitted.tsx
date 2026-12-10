import type { RefObject } from "react";
import { Link } from "react-router-dom";
import { Icon } from "@/components/ui/icon";
import { ResponsiveImage } from "@/components/ui/responsive-image";
import { styles as base, useText } from "../ui";
import type { Receipt } from "./submission";
import styles from "./list-car.module.css";

/** Shown only with a receipt from the server (see submission.ts). */
export function Submitted({ receipt, headingRef, onAnother }: { receipt: Receipt; headingRef: RefObject<HTMLHeadingElement | null>; onAnother: () => void }) {
  const { t, locale } = useText();
  const received = new Date(receipt.submittedAt ?? "");
  const when = Number.isNaN(received.getTime()) ? null : new Intl.DateTimeFormat(locale === "ar" ? "ar-EG" : "en-GB", { dateStyle: "medium", timeStyle: "short" }).format(received);
  const stages: [string, string, string, string][] = [
    ["Application submitted", "تم إرسال الطلب", "We've received your request.", "استلمنا طلبك."],
    ["Under review", "قيد المراجعة", "Our team is verifying your information and documents.", "يتحقق فريقنا من بياناتك ومستنداتك."],
    ["Approval & activation", "الموافقة والتفعيل", "We'll notify you once your vehicle is approved and live.", "سنبلغك فور الموافقة على سيارتك وتفعيلها."],
  ];
  return (
    <section className={`${base.card} ${styles.submitted}`} aria-labelledby="list-car-submitted" data-list-car-submitted>
      <div className={styles.submittedImage}><ResponsiveImage src="/images/rental/categories/van.webp" alt="" width={1200} height={800} sizes="320px" /></div>
      <div className={styles.submittedBody}>
        <span className={styles.successMark} aria-hidden="true"><Icon name="check" /></span>
        <h2 id="list-car-submitted" ref={headingRef} tabIndex={-1}>{t("Application submitted!", "تم إرسال طلبك!")}</h2>
        <p className={styles.lead}>{t("Thank you for listing your vehicle with Royal Vacation.", "شكرًا لإضافة سيارتك إلى رويال فاكيشن.")}</p>
        <p>{t("Your application has been received and is now under review by our team. We'll let you know the result as soon as possible.", "استلمنا طلبك وهو الآن قيد المراجعة لدى فريقنا. سنبلغك بالنتيجة في أقرب وقت.")}</p>
        <ol className={styles.timeline}>
          {stages.map(([en, ar, textEn, textAr], index) => (
            <li key={en} data-state={index === 0 ? "done" : "upcoming"}>
              <span aria-hidden="true">{index === 0 ? <Icon name="check" /> : index + 1}</span>
              <div>
                <strong>{t(en, ar)}</strong>
                <small>{t(textEn, textAr)}</small>
                {index === 0 && when && <small><time dateTime={receipt.submittedAt}>{when}</time></small>}
              </div>
            </li>
          ))}
        </ol>
        <div className={styles.readyActions}>
          <Link className="button button--outline" to="/"><Icon name="home" aria-hidden="true" />{t("Back to home", "العودة للرئيسية")}</Link>
          <button type="button" className="button button--primary" onClick={onAnother}><Icon name="car" aria-hidden="true" />{t("List another vehicle", "إضافة سيارة أخرى")}</button>
        </div>
      </div>
    </section>
  );
}
