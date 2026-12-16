import { useState } from "react";
import { Link } from "react-router-dom";
import { Icon } from "@/components/ui/icon";
import { useLocale } from "@/features/localization/locale-provider";
import { citiesForCountry, cityLabel } from "@/features/agency-registration/data/locations";
import { citySuggestions, countryName, currencyOptions, options } from "./data";
import { domId } from "./fields";
import styles from "./partner.module.css";
import { partner, usePartner } from "./store";
import { bi, type FieldDef, type FlowData, type StepDef, type Values } from "./types";
import { newApplicationId, PartnerShell, Submitted, Wizard } from "./wizard";

export const websiteCheck: FieldDef["check"] = (value, _values, t) => (/^(https?:\/\/)?[^\s./]+(\.[^\s./]+)+(\/\S*)?$/i.test(value) ? undefined : t("Enter a valid website address.", "أدخل عنوان موقع صحيحًا."));
export const idNumberCheck: FieldDef["check"] = (value, _values, t) => (/^[A-Za-z0-9 -]{5,20}$/.test(value) ? undefined : t("Enter 5 to 20 letters or digits.", "أدخل من 5 إلى 20 حرفًا أو رقمًا."));
export const bankFields = (holderHint: string, holderHintAr: string): FieldDef[] => [
  { id: "bankNote", type: "note", label: bi(holderHint, holderHintAr) },
  { id: "accountHolder", type: "text", label: bi("Account Holder Name", "اسم صاحب الحساب"), sensitive: true },
  { id: "bankName", type: "text", label: bi("Bank Name", "اسم البنك"), sensitive: true },
  { id: "accountNumber", type: "text", label: bi("Account Number", "رقم الحساب"), sensitive: true, ltr: true, maxLength: 34, check: (value, _values, t) => (/^[0-9 -]{6,34}$/.test(value) ? undefined : t("Enter 6 to 34 digits.", "أدخل من 6 إلى 34 رقمًا.")) },
  { id: "iban", type: "text", label: bi("IBAN", "رقم الآيبان (IBAN)"), sensitive: true, ltr: true, maxLength: 42, check: (value, _values, t) => (/^[A-Z]{2}\d{2}[A-Z0-9]{11,30}$/.test(value.replace(/\s/g, "").toUpperCase()) ? undefined : t("Enter a valid IBAN, starting with the country code.", "أدخل رقم آيبان صحيحًا يبدأ برمز الدولة.")) },
  { id: "accountCurrency", type: "select", label: bi("Account Currency", "عملة الحساب"), options: currencyOptions },
];

const serviceTypeOptions = options(["airport", "Airport Transfers", "انتقالات المطار"], ["hotel", "Hotel Transfers", "انتقالات الفنادق"], ["intercity", "Intercity Transfers", "انتقالات بين المدن"], ["chauffeur", "Private Chauffeur", "سائق خاص"], ["corporate", "Corporate Transfers", "انتقالات الشركات"], ["events", "Event & Group Transfer", "انتقالات الفعاليات والمجموعات"]);

/** The chosen cities of the current country: dataset ids or typed names. A country change starts over. */
const coverageOf = (values: Values) => (values.coverageCountry === values.country ? (values.coverageCities ?? "").split("|").filter(Boolean) : []);

/** Search, tick, type and remove the covered cities. */
function CityPicker({ data, error }: { data: FlowData; error?: string }) {
  const { t, locale } = useLocale();
  const language = locale === "ar" ? "ar" : "en";
  const [query, setQuery] = useState("");
  const country = data.values.country ?? "";
  const known = citiesForCountry(country);
  const chosen = coverageOf(data.values);
  const set = (next: string[]) => { partner.setValue("agency", "coverageCities", next.join("|")); partner.setValue("agency", "coverageCountry", country); };
  const typed = query.trim();
  const shown = known.filter((city) => `${city.name.en} ${city.name.ar}`.toLowerCase().includes(typed.toLowerCase()));
  const add = () => {
    const match = known.find((city) => [city.name.en, city.name.ar].some((name) => name.toLowerCase() === typed.toLowerCase()));
    const value = match?.id ?? typed.replaceAll("|", " ");
    if (value && !chosen.includes(value)) set([...chosen, value]);
    setQuery("");
  };
  return (
    <fieldset className={`${styles.field} ${styles.group}`} data-city-picker>
      <legend className={styles.label}>{t("Cities you cover", "المدن التي تغطيها")} *</legend>
      {!country ? <p className={styles.hint}>{t("Choose the country first.", "اختر الدولة أولًا.")}</p> : <>
        <div className={styles.addRow}>
          <input type="search" className="input" id={domId("coverageCities")} aria-label={t("Search or add a city", "ابحث عن مدينة أو أضفها")} placeholder={t("Search or add a city", "ابحث عن مدينة أو أضفها")} value={query} maxLength={80}
            onChange={(event) => setQuery(event.target.value)} onKeyDown={(event) => { if (event.key === "Enter") { event.preventDefault(); add(); } }} aria-invalid={error ? true : undefined} />
          <button type="button" className="button button--outline" disabled={!typed} onClick={add}>{t("Add city", "إضافة مدينة")}</button>
        </div>
        {chosen.length > 0 && <ul className={styles.chips} aria-label={t("Selected cities", "المدن المختارة")}>{chosen.map((value) => { const name = cityLabel(country, value, language); return <li key={value}><span><bdi>{name}</bdi></span><button type="button" aria-label={t(`Remove ${name}`, `حذف ${name}`)} onClick={() => set(chosen.filter((item) => item !== value))}><Icon name="close" aria-hidden="true" /></button></li>; })}</ul>}
        <div className={styles.choices}>{shown.map((city) => <label key={city.id} className={styles.choice}><input type="checkbox" checked={chosen.includes(city.id)} onChange={(event) => set(event.target.checked ? [...chosen, city.id] : chosen.filter((item) => item !== city.id))} /><span>{city.name[language]}</span></label>)}</div>
        {shown.length === 0 && <p className={styles.hint} role="status">{t("No listed city matches. Type the name and add it.", "لا توجد مدينة مطابقة في القائمة. اكتب اسمها وأضفها.")}</p>}
      </>}
      {error && <span className={styles.error} role="alert">{error}</span>}
    </fieldset>
  );
}

const steps: StepDef[] = [
  { title: bi("Company Information", "بيانات الشركة"), fields: () => [
    { id: "companyName", type: "text", label: bi("Company Name", "اسم الشركة"), autoComplete: "organization" },
    { id: "businessType", type: "select", label: bi("Business Type", "نوع النشاط"), options: options(["travel_agency", "Travel Agency", "وكالة سفر"], ["car_rental", "Car Rental Company", "شركة تأجير سيارات"], ["transport", "Transport Company", "شركة نقل"], ["tour_operator", "Tour Operator", "منظم رحلات"]) },
    { id: "commercialNumber", type: "text", label: bi("Commercial Registration Number", "رقم السجل التجاري"), ltr: true, maxLength: 40, sensitive: true },
    { id: "taxNumber", type: "text", label: bi("Tax Registration Number", "رقم التسجيل الضريبي"), ltr: true, maxLength: 40, sensitive: true },
    { id: "country", type: "country", label: bi("Country", "الدولة") },
    { id: "businessEmail", private: true, type: "email", label: bi("Business Email", "البريد الإلكتروني للعمل"), autoComplete: "email" },
    { id: "businessPhone", private: true, type: "phone", label: bi("Business Phone Number", "هاتف العمل") },
    { id: "website", type: "text", label: bi("Company Website", "موقع الشركة"), optional: true, ltr: true, check: websiteCheck },
    { id: "vehicleCount", type: "number", label: bi("Number of Vehicles (Estimated)", "عدد السيارات (تقديري)"), optional: true, max: 10000 },
    { id: "driverCount", type: "number", label: bi("Number of Drivers (Estimated)", "عدد السائقين (تقديري)"), optional: true, max: 10000 },
  ] },
  { title: bi("Representative Information", "بيانات الممثل"), fields: () => [
    { id: "repName", private: true, type: "text", label: bi("Full Name", "الاسم الكامل"), autoComplete: "name" },
    { id: "jobTitle", type: "select", label: bi("Job Title / Position", "المسمى الوظيفي"), options: options(["owner", "Owner", "المالك"], ["general_manager", "General Manager", "المدير العام"], ["operations", "Operations Manager", "مدير العمليات"], ["sales", "Sales Manager", "مدير المبيعات"], ["other", "Other", "أخرى"]) },
    { id: "repMobile", private: true, type: "phone", label: bi("Mobile Number", "رقم الموبايل") },
    { id: "repEmail", private: true, type: "email", label: bi("Email Address", "البريد الإلكتروني") },
    { id: "idType", type: "radio", label: bi("ID Type", "نوع الهوية"), options: options(["national_id", "National ID", "بطاقة الرقم القومي"], ["passport", "Passport", "جواز السفر"]) },
    { id: "idNumber", type: "text", label: bi("ID Number", "رقم الهوية"), sensitive: true, ltr: true, maxLength: 20, check: idNumberCheck },
    { id: "birthDate", type: "date", label: bi("Date of Birth", "تاريخ الميلاد"), sensitive: true, check: (value, _values, t) => (value < new Date().toISOString().slice(0, 10) ? undefined : t("Enter a date in the past.", "أدخل تاريخًا سابقًا.")) },
    { id: "gender", private: true, type: "radio", label: bi("Gender", "النوع"), options: options(["male", "Male", "ذكر"], ["female", "Female", "أنثى"]) },
  ] },
  { title: bi("Documents & Verification", "المستندات والتحقق"), fields: () => [
    { id: "crFile", type: "file", label: bi("Commercial Registration (CR)", "السجل التجاري"), sensitive: true },
    { id: "tourismFile", type: "file", label: bi("Tourism License", "الترخيص السياحي"), sensitive: true },
    { id: "taxFile", type: "file", label: bi("Tax Registration Certificate", "شهادة التسجيل الضريبي"), sensitive: true },
    { id: "profileFile", type: "file", label: bi("Company Profile", "الملف التعريفي للشركة"), optional: true },
    { id: "verifyTitle", type: "heading", label: bi("Contact Verification", "التحقق من وسائل التواصل") },
    { id: "verifyNote", type: "note", label: bi("Email: not verified. Phone: not verified. Verification isn't available yet, so no code is sent.", "البريد: غير موثق. الهاتف: غير موثق. التحقق غير متاح بعد، لذلك لا يُرسل أي رمز.") },
  ] },
  {
    title: bi("Address & Service Coverage", "العنوان ونطاق الخدمة"),
    fields: (v) => [
      { id: "country", type: "country", label: bi("Country", "الدولة") },
      { id: "governorate", type: "text", label: bi("Governorate / State", "المحافظة / المنطقة"), maxLength: 80 },
      { id: "city", type: "text", label: bi("City / Area", "المدينة / الحي"), maxLength: 80, suggestions: citySuggestions(v.country ?? "") },
      { id: "address", private: true, type: "textarea", label: bi("Full Address", "العنوان بالكامل"), wide: true, maxLength: 300 },
      { id: "coverage", type: "radio", label: bi("Service Coverage", "نطاق الخدمة"), options: options(["all", "All Cities", "كل المدن"], ["specific", "Select Specific Cities", "مدن محددة"]) },
      { id: "services", type: "checks", label: bi("Service Types", "أنواع الخدمات"), options: serviceTypeOptions },
    ],
    validate: ({ data, t }) => (data.values.coverage === "specific" && coverageOf(data.values).length === 0 ? { coverageCities: t("Select at least one city.", "اختر مدينة واحدة على الأقل.") } : {}) as Record<string, string>,
    summary: (data, locale) => (data.values.coverage === "specific" ? [{ label: bi("Cities you cover", "المدن التي تغطيها"), value: coverageOf(data.values).map((value) => cityLabel(data.values.country ?? "", value, locale)).join(locale === "ar" ? "، " : ", ") }] : []),
    extra: ({ data, errors }) => (data.values.coverage === "specific" ? <CityPicker data={data} error={errors.coverageCities} /> : null),
  },
  { title: bi("Bank Account", "الحساب البنكي"), fields: () => [
    ...bankFields("The bank account must be in the company name shown on the commercial registration.", "يجب أن يكون الحساب البنكي باسم الشركة الموضح في السجل التجاري."),
    { id: "bankProof", type: "file", label: bi("Bank Account Proof", "إثبات الحساب البنكي"), optional: true, sensitive: true },
  ] },
  { title: bi("Review & Submit", "المراجعة والإرسال"), fields: () => [
    { id: "acceptTerms", type: "checkbox", label: bi("I confirm the information is accurate and I accept the Terms & Conditions and Partner Agreement.", "أؤكد صحة البيانات وأوافق على الشروط والأحكام واتفاقية الشريك.") },
  ] },
];

export function AgencyRegistration() {
  const { t, locale } = useLocale();
  const { agency, applications } = usePartner();
  const title = t("Travel Agency", "وكالة سفر");
  return (
    <PartnerShell title={title} heroTitle={t("Travel Agency Registration", "تسجيل وكالة السفر")} heroText={t("Register your agency or car rental company as a partner.", "سجّل وكالتك أو شركة تأجير السيارات كشريك.")}>
      {agency.submittedId ? (
        <Submitted application={applications.find((item) => item.id === agency.submittedId)} title={t("Registration Submitted Successfully!", "تم إرسال التسجيل بنجاح!")}>
          <p className={styles.hint}>{t("No review time is promised: this demonstration has no review process.", "لا نعد بمدة مراجعة: هذا العرض لا يتضمن عملية مراجعة.")}</p>
          <h3 className={styles.subheading}>{t("What happens next", "ما الذي يحدث بعد ذلك")}</h3>
          <ol className={styles.next}>
            <li>{t("When partner registration goes live, the team reviews your company details and documents.", "عند إطلاق تسجيل الشركاء يراجع الفريق بيانات شركتك ومستنداتك.")}</li>
            <li>{t("You are told if anything needs correcting.", "يتم إبلاغك إذا كان هناك ما يحتاج إلى تصحيح.")}</li>
            <li>{t("After approval you can add your vehicles.", "بعد الموافقة يمكنك إضافة سياراتك.")}</li>
          </ol>
          <div className={styles.actions}>
            <Link to="/" className="button button--outline">{t("Back to Home", "العودة إلى الرئيسية")}</Link>
            <Link to={`/transportation/applications/${agency.submittedId}`} className="button button--primary">{t("Track Application Status", "تتبع حالة الطلب")}</Link>
            <button type="button" className="button button--outline" onClick={() => partner.reset("agency")}>{t("Register another company", "تسجيل شركة أخرى")}</button>
          </div>
        </Submitted>
      ) : (
        <Wizard flow="agency" steps={steps} submitLabel={t("Submit Registration", "إرسال التسجيل")} onSubmit={(data) => ({
          id: newApplicationId(), partner: "agency", title: data.values.companyName, submittedAt: new Date().toISOString(),
          facts: [
            { label: bi("Country", "الدولة"), value: countryName(data.values.country, locale === "ar" ? "ar" : "en") },
            { label: bi("Estimated vehicles", "عدد السيارات التقديري"), value: data.values.vehicleCount || "—" },
          ],
        })} />
      )}
    </PartnerShell>
  );
}
