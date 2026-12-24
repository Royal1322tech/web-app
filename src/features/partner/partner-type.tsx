import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Breadcrumb } from "@/components/ui/breadcrumb";
import { Icon, type IconName } from "@/components/ui/icon";
import { ResponsiveImage } from "@/components/ui/responsive-image";
import { CatalogShell } from "@/features/hotels/components/catalog-shell";
import { useLocale } from "@/features/localization/locale-provider";
import { PartnerHowItWorks } from "./how-it-works";
import styles from "./partner-type.module.css";

interface PartnerKind { id: string; icon: IconName; image: string; to: string; en: string; ar: string; about: [string, string]; points: [string, string][] }

const types: PartnerKind[] = [
  {
    id: "agency", icon: "briefcase", image: "/images/transportation/partner-agency.webp", to: "/transportation/add-your-car/travel-agency", en: "Travel Agency", ar: "وكالة سفر",
    about: ["Register as a travel agency or car rental company to list and manage a fleet of vehicles.", "سجّل كوكالة سفر أو شركة تأجير سيارات لعرض أسطول سياراتك وإدارته."],
    points: [["Add multiple vehicles", "أضف عدة سيارات"], ["Manage bookings & pricing", "إدارة الحجوزات والأسعار"], ["Dedicated partner support", "دعم مخصص للشركاء"]],
  },
  {
    id: "owner", icon: "userOutline", image: "/images/transportation/partner-owner.webp", to: "/transportation/add-your-car/car-owner", en: "Car Owner", ar: "مالك سيارة",
    about: ["List your personal car for rent and earn additional income.", "اعرض سيارتك الخاصة للإيجار واكسب دخلًا إضافيًا."],
    points: [["Add and manage your own vehicle", "أضف سيارتك وأدرها"], ["Flexible pricing & availability", "أسعار ومواعيد مرنة"], ["Quick and simple setup", "إعداد سريع وبسيط"]],
  },
];

export function PartnerType() {
  const { t } = useLocale();
  const navigate = useNavigate();
  const [chosen, setChosen] = useState("");
  const [error, setError] = useState(false);
  const title = t("Add Your Car", "أضف سيارتك");
  return (
    <CatalogShell title={title} bleed hideBreadcrumb>
      <div className={styles.page}>
        <div className={styles.hero} data-partner-hero>
          <div className={styles.picture}>
            <ResponsiveImage src="/images/transportation/partner-hero.webp" alt="" width={1672} height={941} sizes="100vw" eager fullFrame />
          </div>
          <div className={styles.copy}>
            <Breadcrumb label={t("Breadcrumb", "مسار التنقل")} homeLabel={t("Home", "الرئيسية")} items={[{ to: "/transportation", label: t("Transportation", "خدمات النقل") }]} current={title} />
            <p className={styles.eyebrow}>{title}</p>
            <h1>{t("Become a Rental Partner", "كن شريك تأجير")}</h1>
            <p className={styles.text}>{t("List your vehicles on Royal Vacation and start earning from car rentals.", "اعرض سياراتك على رويال فاكيشن وابدأ في الربح من تأجيرها.")}</p>
          </div>
          <svg className={styles.wave} viewBox="0 0 1440 90" preserveAspectRatio="none" aria-hidden="true" focusable="false">
            <path d="M0 62C190 6 420 0 720 20s560 34 720-6v76H0Z" />
          </svg>
        </div>

        <form className={styles.panel} noValidate onSubmit={(event) => { event.preventDefault(); const type = types.find((item) => item.id === chosen); if (type) navigate(type.to); else { setError(true); document.getElementById("partner-agency")?.focus(); } }}>
          <span className={styles.badge} aria-hidden="true"><Icon name="car" /></span>
          <h2 id="partner-heading">{t("Choose Your Partner Type", "اختر نوع الشريك")}</h2>
          <p className={styles.lead}>{t("Select the option that best describes you to get started.", "اختر الخيار الأنسب لك للبدء.")}</p>
          <div className={styles.cards} role="radiogroup" aria-labelledby="partner-heading" aria-describedby={error ? "partner-error" : undefined}>
            {types.map((type) => (
              <label key={type.id} className={styles.card} data-partner-type={type.id}>
                <span className={styles.photo}><ResponsiveImage src={type.image} alt="" width={800} height={800} sizes="(max-width: 599px) 100vw, 170px" /></span>
                <span className={styles.body}>
                  <span className={styles.head}>
                    <span className={styles.tile} aria-hidden="true"><Icon name={type.icon} /></span>
                    <span>
                      <strong>{t(type.en, type.ar)}</strong>
                      <span className={styles.about} id={`partner-${type.id}-about`}>{t(...type.about)}</span>
                    </span>
                  </span>
                  <span className={styles.points}>{type.points.map(([en, ar]) => <span key={en}><Icon name="check" aria-hidden="true" />{t(en, ar)}</span>)}</span>
                </span>
                <input id={`partner-${type.id}`} type="radio" name="partner" value={type.id} checked={chosen === type.id} onChange={() => { setChosen(type.id); setError(false); }} aria-label={t(type.en, type.ar)} aria-describedby={`partner-${type.id}-about`} />
              </label>
            ))}
          </div>
          {error && <p id="partner-error" className={styles.error} role="alert">{t("Choose a partner type to continue.", "اختر نوع الشريك للمتابعة.")}</p>}
          <button type="submit" className={styles.continue}>{t("Continue", "متابعة")}<Icon name="arrowRight" aria-hidden="true" /></button>
          <Link to="/transportation/applications" className={styles.track}>{t("Track Application Status", "تتبع حالة الطلب")}</Link>
        </form>
        <PartnerHowItWorks />
      </div>
    </CatalogShell>
  );
}
