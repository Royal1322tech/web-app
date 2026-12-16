import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Icon, type IconName } from "@/components/ui/icon";
import { useLocale } from "@/features/localization/locale-provider";
import styles from "./partner.module.css";
import { PartnerShell } from "./wizard";

const types: { id: string; icon: IconName; to: string; en: string; ar: string; points: [string, string][] }[] = [
  { id: "agency", icon: "building", to: "/transportation/add-your-car/travel-agency", en: "Travel Agency", ar: "وكالة سفر", points: [["Register as a travel agency or car rental company", "سجّل كوكالة سفر أو شركة تأجير سيارات"], ["Add multiple vehicles", "أضف عدة سيارات"], ["Manage bookings & pricing", "إدارة الحجوزات والأسعار"], ["Dedicated partner support", "دعم مخصص للشركاء"]] },
  { id: "owner", icon: "car", to: "/transportation/add-your-car/car-owner", en: "Car Owner", ar: "مالك سيارة", points: [["List your personal car for rent and earn additional income", "اعرض سيارتك الخاصة للإيجار واكسب دخلًا إضافيًا"], ["Add and manage your own vehicle", "أضف سيارتك وأدرها"], ["Flexible pricing & availability", "أسعار ومواعيد مرنة"], ["Quick and simple setup", "إعداد سريع وبسيط"]] },
];

export function PartnerType() {
  const { t } = useLocale();
  const navigate = useNavigate();
  const [chosen, setChosen] = useState("");
  const [error, setError] = useState(false);
  return (
    <PartnerShell title={t("Add Your Car", "أضف سيارتك")} heroTitle={t("Add Your Car", "أضف سيارتك")} heroText={t("Become a Rental Partner", "كن شريك تأجير")}>
      <form className={styles.form} noValidate onSubmit={(event) => { event.preventDefault(); const type = types.find((item) => item.id === chosen); if (type) navigate(type.to); else { setError(true); document.getElementById("partner-agency")?.focus(); } }}>
        <fieldset className={styles.group} aria-describedby={error ? "partner-error" : undefined}>
          <legend className={styles.stepTitle}>{t("Choose Your Partner Type", "اختر نوع الشريك")}</legend>
          <div className={styles.typeCards}>
            {types.map((type) => (
              <label key={type.id} className={styles.typeCard} data-partner-type={type.id}>
                <span className={styles.typeHead}><Icon name={type.icon} aria-hidden="true" /><strong>{t(type.en, type.ar)}</strong><input id={`partner-${type.id}`} type="radio" name="partner" value={type.id} checked={chosen === type.id} onChange={() => { setChosen(type.id); setError(false); }} aria-label={t(type.en, type.ar)} /></span>
                <span className={styles.points}>{type.points.map(([en, ar]) => <span key={en}><Icon name="check" aria-hidden="true" />{t(en, ar)}</span>)}</span>
              </label>
            ))}
          </div>
        </fieldset>
        {error && <span id="partner-error" className={styles.error} role="alert">{t("Choose a partner type to continue.", "اختر نوع الشريك للمتابعة.")}</span>}
        <div className={styles.actions}>
          <Link to="/transportation/applications" className="button button--outline">{t("Track Application Status", "تتبع حالة الطلب")}</Link>
          <span className={styles.spacer} />
          <button type="submit" className="button button--primary">{t("Continue", "متابعة")}</button>
        </div>
      </form>
    </PartnerShell>
  );
}
