import { useLocale } from "@/features/localization/locale-provider";
import { ArrowIcon, AwardIcon, CalendarIcon, CarIcon, CheckIcon, ClockIcon, GridIcon, HeadsetIcon } from "./landing-icons";
import { TransportReveal, tmItem } from "./transport-reveal";
import "./landing-extras.css";

/** Where the call to action scrolls back to: the existing service cards. */
const SERVICES_HEADING = "rental-services-title";

function scrollToServices() {
  const section = document.getElementById(SERVICES_HEADING)?.closest("section");
  if (!section) return;
  const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  section.scrollIntoView({ behavior: calm ? "auto" : "smooth", block: "start" });
  // Keyboard users land on the first card, not back at the button.
  window.setTimeout(() => section.querySelector<HTMLElement>("a[href]")?.focus({ preventScroll: true }), calm ? 0 : 450);
}

/**
 * Why Choose, How It Works and the closing banner of the Transportation landing (approved reference copy).
 */
export function LandingExtras() {
  const { t } = useLocale();
    const reasons = [
    { icon: <CarIcon />, label: t("Wide Vehicle Selection", "تشكيلة واسعة من السيارات") },
    { icon: <AwardIcon />, label: t("Verified Partners", "شركاء موثّقون") },
    { icon: <ClockIcon />, label: t("On-Time Service", "خدمة في الموعد") },
    { icon: <HeadsetIcon />, label: t("Dedicated Support", "دعم مخصص") },
  ];
  const steps = [
    { icon: <GridIcon />, title: t("Choose a Service", "اختر خدمة"), text: t("Select the transportation service you need.", "اختر خدمة النقل التي تحتاجها.") },
    { icon: <CalendarIcon />, title: t("Provide Details", "أدخل التفاصيل"), text: t("Add your trip or vehicle information.", "أضف بيانات رحلتك أو سيارتك.") },
    { icon: <CheckIcon />, title: t("Confirm & Go", "أكّد وانطلق"), text: t("Book or submit your application and we'll take care of the rest.", "احجز أو قدّم طلبك وسنتولى الباقي.") },
  ];
  return (
    <div className="rental-extras">
      <TransportReveal className="rental-why-wrap" testId="landing-why-reveal">
        <section className="rental-why" aria-labelledby="rental-why-title" {...tmItem(0)}>
          <h2 id="rental-why-title">{t("Why Choose Royal Vacation?", "لماذا تختار رويال فاكيشن؟")}</h2>
          <ul>
            {reasons.map((reason, index) => (
              <li key={reason.label} {...tmItem(index + 1)}><span className="rental-tile" aria-hidden="true">{reason.icon}</span><strong>{reason.label}</strong></li>
            ))}
          </ul>
        </section>
      </TransportReveal>

      <TransportReveal className="rental-how-wrap" testId="landing-how-reveal">
        <section className="rental-how" aria-labelledby="rental-how-title">
          <div className="rental-how__head" {...tmItem(0)}>
            <h2 id="rental-how-title"><span aria-hidden="true" />{t("How It Works", "كيف يعمل")}<span aria-hidden="true" /></h2>
            <p>{t("Simple steps to book your ride or join as a partner.", "خطوات بسيطة لحجز رحلتك أو الانضمام كشريك.")}</p>
          </div>
          <ol className="rental-steps">
            {steps.map((step, index) => (
              <li key={step.title} {...tmItem(index + 1)}>
                <span className="rental-step__circle" aria-hidden="true">{step.icon}</span>
                <h3><span className="rental-step__number" aria-hidden="true">{index + 1}</span>{step.title}</h3>
                <p>{step.text}</p>
              </li>
            ))}
          </ol>
        </section>
      </TransportReveal>

      <TransportReveal className="rental-banner-wrap" testId="landing-banner-reveal">
        <section className="rental-banner" aria-labelledby="rental-banner-title" {...tmItem(0)}>
          <div className="rental-banner__picture"><img src="/images/transportation/landing/banner-comfort.webp" width="1080" height="560" alt="" loading="lazy" decoding="async" /></div>
          <div className="rental-banner__copy">
            <h2 id="rental-banner-title">{t("Travel in Comfort", "سافر براحة")}<br /><span>{t("with Royal Vacation", "مع رويال فاكيشن")}</span></h2>
            <p>{t("Book your ride or list your vehicle today and be part of our trusted transportation network.", "احجز رحلتك أو أضف سيارتك اليوم وكن جزءًا من شبكة النقل الموثوقة لدينا.")}</p>
            <button type="button" className="rental-banner__cta" onClick={scrollToServices}>{t("Get Started Now", "ابدأ الآن")}<ArrowIcon data-directional /></button>
          </div>
          <svg className="rental-banner__wave" viewBox="0 0 1440 40" preserveAspectRatio="none" aria-hidden="true" focusable="false"><path d="M0 22C220 38 420 6 720 18S1220 38 1440 12V40H0Z" /></svg>
        </section>
      </TransportReveal>
    </div>
  );
}
