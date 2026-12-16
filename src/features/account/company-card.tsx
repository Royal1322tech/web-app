import { useId, useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { Icon } from "@/components/ui/icon";
import type { B2BIdentity } from "@/features/auth/b2b-auth-api";
import { useLocale } from "@/features/localization/locale-provider";
import { ProfileFormActions, ProfileInput, ProfileSaveNotice } from "./profile-form-parts";
import { canEditCompany, COMPANY_FIELDS } from "./profile-update";
import { useProfileEditor } from "./use-profile-editor";
import styles from "./account.module.css";

type Translate = (en: string, ar: string) => string;
const statusLabel = (status: string, t: Translate) =>
  ({ approved: t("Approved", "معتمدة"), pending: t("Pending approval", "بانتظار الاعتماد"), suspended: t("Suspended", "موقوفة") } as Record<string, string>)[status] ?? status;
const businessLabel = (type: string, t: Translate) =>
  ({ travel_agency: t("Travel agency", "وكالة سفر"), tour_operator: t("Tour operator", "منظم رحلات"), corporate: t("Corporate", "شركة") } as Record<string, string>)[type] ?? type.replace(/_/g, " ");

/** The company's full ID from GET /me, with a copy action. Never stands in another ID. */
function CompanyId({ id }: { id: string }) {
  const { t } = useLocale();
  const [copied, setCopied] = useState<boolean | null>(null);
  const copy = () => {
    setCopied(null);
    // No clipboard (an insecure context) counts as a failure, not silence.
    Promise.resolve().then(() => navigator.clipboard.writeText(id)).then(() => setCopied(true), () => setCopied(false));
  };
  return (
    <div className={styles.companyId} data-company-id>
      <dt>{t("Company ID", "معرّف الشركة")}</dt>
      <dd>
        {id ? (
          <>
            <bdi dir="ltr" className={styles.uuid} data-company-id-value>{id}</bdi>
            <button type="button" className="button button--outline" aria-label={t("Copy Company ID", "نسخ معرّف الشركة")} onClick={copy}><Icon name="copy" aria-hidden="true" />{t("Copy", "نسخ")}</button>
          </>
        ) : <span className={styles.muted}>{t("Unavailable", "غير متاح")}</span>}
      </dd>
      <dd role="status" className={copied === false ? styles.copyError : styles.copyNote}>
        {copied === true ? t("Company ID copied.", "تم نسخ معرّف الشركة.") : copied === false ? t("Couldn't copy. Select the ID and copy it manually.", "تعذر النسخ. حدّد المعرّف وانسخه يدويًا.") : ""}
      </dd>
    </div>
  );
}

/** Company details. Company administrators edit the supported fields; everything else is managed by Royal Vacation. */
export function CompanyCard({ identity }: { identity: B2BIdentity }) {
  const { t, locale } = useLocale();
  const titleId = useId();
  const { company } = identity;
  const admin = canEditCompany(identity);
  const editor = useProfileEditor(identity, COMPANY_FIELDS);
  const editing = admin && !!editor.draft;
  const country = company.countryCode ? new Intl.DisplayNames([locale], { type: "region" }).of(company.countryCode) ?? company.countryCode : undefined;
  const language = company.preferredLocale === "ar" ? "العربية" : company.preferredLocale === "en" ? "English" : company.preferredLocale;

  const fact = (label: string, value: ReactNode, ltr = false) => (
    <div key={label}><dt>{label}</dt><dd>{value === undefined || value === "" ? <span className={styles.muted}>{t("Not provided", "غير متوفر")}</span> : <bdi dir={ltr ? "ltr" : undefined}>{value}</bdi>}</dd></div>
  );
  const editable = [
    fact(t("Display name", "الاسم المعروض"), company.displayName),
    fact(t("Employees", "عدد الموظفين"), company.employeeCount),
    fact(t("City", "المدينة"), company.city),
    fact(t("Address", "العنوان"), company.address),
    fact(t("Preferred language", "اللغة المفضلة"), language),
  ];
  const [displayName, employees, city, address, preferred] = editable;
  const managed = {
    name: fact(t("Company name", "اسم الشركة"), company.name),
    legal: fact(t("Legal name", "الاسم القانوني"), company.legalName),
    status: fact(t("Status", "الحالة"), statusLabel(company.status, t)),
    business: fact(t("Business type", "نوع النشاط"), company.businessType ? businessLabel(company.businessType, t) : undefined),
    registration: fact(t("Registration number", "رقم السجل"), company.registrationNo, true),
    tax: fact(t("Tax number", "الرقم الضريبي"), company.taxNo, true),
    country: fact(t("Country", "الدولة"), country),
    currency: fact(t("Account currency", "عملة الحساب"), company.currency, true),
    id: <CompanyId key={`id-${company.id}`} id={company.id} />,
  };

  return (
    <section className={`workspace-card ${styles.card}`} aria-labelledby={titleId} data-profile-company>
      <div className={styles.cardHead}>
        <h2 id={titleId} className={styles.cardTitle}><Icon name="building" aria-hidden="true" />{t("Company", "الشركة")}</h2>
        {!admin ? <span className={styles.readOnly}>{t("Read only", "للعرض فقط")}</span>
          : !editing && <button type="button" className="button button--outline" onClick={editor.start}>{t("Edit company", "تعديل الشركة")}</button>}
      </div>
      {editing ? (
        <>
          <form noValidate onSubmit={editor.save} aria-busy={editor.busy} className={`${styles.form} ${styles.formWide}`}>
            <ProfileInput editor={editor} field="display_name" label={t("Display name", "الاسم المعروض")} hint={t("Leave empty to remove it.", "اتركه فارغًا لحذفه.")} />
            <ProfileInput editor={editor} field="employee_count" label={t("Employees", "عدد الموظفين")} />
            <ProfileInput editor={editor} field="city" label={t("City", "المدينة")} />
            <ProfileInput editor={editor} field="preferred_locale" label={t("Preferred language", "اللغة المفضلة")} />
            <ProfileInput editor={editor} field="address" label={t("Address", "العنوان")} />
            <ProfileFormActions editor={editor} />
          </form>
          <h3 className={styles.subhead}><Icon name="lock" aria-hidden="true" />{t("Managed by Royal Vacation", "تديرها رويال فاكيشن")}</h3>
          <dl className={`${styles.facts} ${styles.factsWide}`}>{Object.values(managed)}</dl>
        </>
      ) : (
        <dl className={`${styles.facts} ${styles.factsWide}`}>
          {[managed.name, managed.legal, displayName, managed.status, managed.business, managed.registration, managed.tax, employees, managed.country, city, address, managed.currency, preferred, managed.id]}
        </dl>
      )}
      <ProfileSaveNotice editor={editor} />
      <p className={styles.muted}>
        {admin
          ? t("Legal, registration, tax, country, currency and status details are managed by Royal Vacation. Contact us to change them.", "البيانات القانونية والسجل والضريبة والدولة والعملة والحالة تديرها رويال فاكيشن. تواصل معنا لتغييرها.")
          : t("Company details can be edited by your company administrator. Legal and account details are managed by Royal Vacation.", "يمكن لمسؤول شركتك تعديل بيانات الشركة. البيانات القانونية وبيانات الحساب تديرها رويال فاكيشن.")}{" "}
        <Link to="/contact">{t("Contact Royal Vacation", "تواصل مع رويال فاكيشن")}</Link>
      </p>
    </section>
  );
}
