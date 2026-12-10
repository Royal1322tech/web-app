/*
 * What car with driver adds to the Car Rental landing page (rental-landing.tsx): its search, its five
 * services, the vehicle categories and "List your car". The self-drive sections stay as they are.
 */
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { Icon } from "@/components/ui/icon";
import { ResponsiveImage } from "@/components/ui/responsive-image";
import { SearchForm } from "./search-form";
import { carDemo, useCarDemo } from "./store";
import { categoryName, serviceMeta, styles, useText } from "./ui";
import { emptyCriteria } from "./validation";
import { serviceTypes, type VehicleCategory } from "./types";

export function DriverSearch() {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const { criteria } = useCarDemo();
  // A service card below links here with the service already chosen.
  const ride = serviceTypes.find((service) => service === params.get("ride"));
  const saved = criteria ?? emptyCriteria();
  return <SearchForm key={ride ?? "saved"} initial={ride ? { ...saved, service: ride } : saved} onSearch={(next) => { carDemo.setCriteria(next); navigate("/car-rental/with-driver/search"); }} />;
}

const categories = ["economy", "luxury", "suv", "family", "van", "minibus"] as const satisfies readonly VehicleCategory[];

export function DriverSections() {
  const { t, bi } = useText();
  return (
    <div className={`${styles.page} ${styles.landingSections}`} data-car-rental-driver>
      <section aria-labelledby="cwd-services" className={styles.stack}>
        <div className={styles.sectionHead}>
          <div>
            <h2 id="cwd-services">{t("A professional driver for every journey", "سائق محترف لكل رحلة")}</h2>
            <p className={styles.muted}>{t("Hourly rental, full days, point-to-point, airport and intercity transfers. Choose the service, the trip and the vehicle.", "تأجير بالساعة، ويوم كامل، ونقل بين نقطتين، وانتقالات المطار والمدن. اختر الخدمة والرحلة والسيارة.")}</p>
          </div>
          <ul className={`${styles.trust} ${styles.trustDark}`}>
            <li><Icon name="shield" aria-hidden="true" />{t("Free cancellation policy", "سياسة إلغاء مجانية")}</li>
            <li><Icon name="user" aria-hidden="true" />{t("Professional drivers", "سائقون محترفون")}</li>
            <li><Icon name="headset" aria-hidden="true" />{t("Support", "الدعم")}</li>
          </ul>
        </div>
        <ul className={styles.serviceCards}>
          {serviceTypes.map((service) => { const m = serviceMeta[service]; return (
            <li key={service}><Link className={styles.serviceCard} to={`/car-rental?type=with-driver&ride=${service}#car-search`}><Icon name={m.icon} aria-hidden="true" /><strong>{t(m.en, m.ar)}</strong><small>{t(m.descEn, m.descAr)}</small></Link></li>
          ); })}
        </ul>
      </section>
      <section aria-labelledby="cwd-cats" className={styles.stack}>
        <div className={styles.sectionHead}><h2 id="cwd-cats">{t("Vehicle categories", "فئات السيارات")}</h2></div>
        <ul className={styles.categories}>
          {categories.map((id) => (
            <li key={id} className={styles.category}>
              <div className={styles.media}><ResponsiveImage src={`/images/rental/categories/${id}.webp`} alt="" width={1200} height={800} sizes="(max-width: 599px) 44vw, (max-width: 1199px) 30vw, 200px" /></div>
              <strong>{bi(categoryName[id])}</strong>
            </li>
          ))}
        </ul>
        <p className={styles.muted}>{t("Images are representative. The vehicle model may differ.", "الصور للتوضيح فقط، وقد يختلف طراز السيارة.")}</p>
      </section>
      <section aria-labelledby="cwd-partner" className={styles.partner}>
        <Icon name="car" aria-hidden="true" />
        <div>
          <h2 id="cwd-partner">{t("Have a car? Become a transport partner", "لديك سيارة؟ كن شريك نقل")}</h2>
          <p>{t("List your vehicle and offer trips with a driver.", "أضف سيارتك وقدّم رحلات مع سائق.")}</p>
        </div>
        <Link className="button button--primary" to="/car-rental/list-your-car">{t("List your car", "أضف سيارتك")}</Link>
      </section>
    </div>
  );
}
