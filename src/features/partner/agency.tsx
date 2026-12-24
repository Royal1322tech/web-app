import { useState } from "react";
import { Icon } from "@/components/ui/icon";
import { useLocale } from "@/features/localization/locale-provider";
import { citiesForCountry, cityLabel } from "@/features/agency-registration/data/locations";
import { cityChoices, countryName, currencyOptions, options } from "./data";
import { deferredIds, SHOW_DEFERRED_FIELDS, withoutDeferred } from "./deferred";
import { documentFields, isRequired, photoVisible } from "./server/documents";
import { submit, useServer, syncLinks } from "./server/flow";
import { agencyLinks, applicationRecord, closedFor, failedFiles, syncAgencyPartner, waitForUploads } from "./server/sync";
import { localIssue } from "@/features/transportation-api/issues";
import { uploadRules } from "./validate";
import { domId } from "./fields";
import styles from "./partner.module.css";
import { partner, usePartner } from "./store";
import { bi, type FieldDef, type FlowData, type ListDef, type StepDef, type Values } from "./types";
import { OwnerWizard } from "./owner-design";
import { idNumberCheck, inThePast } from "./rules";
import { SubmittedView } from "./onboarding/result";
import { DriversStep, VehiclesStep, assignedVehicles, drivers as driversOf, driverFileKey, vehicleFileKey, vehicleComplete, driverComplete, vehicles as vehiclesOf, vehicleName } from "./onboarding/agency-lists";
import { mask, ReviewCard, Rows, type Row } from "./onboarding/review";
import { UploadSummary, type SummaryGroup } from "./onboarding/upload";
import onboarding from "./onboarding/onboarding.module.css";
import { flowBinding, itemBinding, FieldView, type Binding } from "./fields";
export const websiteCheck: FieldDef["check"] = (value, _values, t) => (/^(https?:\/\/)?[^\s./]+(\.[^\s./]+)+(\/\S*)?$/i.test(value) ? undefined : t("Enter a valid website address.", "أدخل عنوان موقع صحيحًا."));
export const bankFields = (holderHint: string, holderHintAr: string): FieldDef[] => [
  { id: "bankNote", type: "note", label: bi(holderHint, holderHintAr) },
  { id: "accountHolder", type: "text", icon: "userOutline", label: bi("Account Holder Name", "اسم صاحب الحساب"), sensitive: true },
  { id: "bankName", type: "text", icon: "wallet", label: bi("Bank Name", "اسم البنك"), sensitive: true },
  { id: "accountNumber", type: "text", icon: "id", label: bi("Account Number", "رقم الحساب"), sensitive: true, ltr: true, maxLength: 34, check: (value, _values, t) => (/^[0-9 -]{6,34}$/.test(value) ? undefined : t("Enter 6 to 34 digits.", "أدخل من 6 إلى 34 رقمًا.")) },
  { id: "iban", type: "text", icon: "wallet", label: bi("IBAN", "رقم الآيبان (IBAN)"), sensitive: true, ltr: true, maxLength: 42, check: (value, _values, t) => (/^[A-Z]{2}\d{2}[A-Z0-9]{11,30}$/.test(value.replace(/\s/g, "").toUpperCase()) ? undefined : t("Enter a valid IBAN, starting with the country code.", "أدخل رقم آيبان صحيحًا يبدأ برمز الدولة.")) },
  { id: "accountCurrency", type: "select", icon: "coins", label: bi("Account Currency", "عملة الحساب"), options: currencyOptions },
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


const idChoices = options(["national_id", "National ID", "بطاقة الرقم القومي"], ["passport", "Passport", "جواز السفر"]);
const authorizationChoices = options(["owner", "I am the owner", "أنا المالك"], ["director", "Authorized director", "مدير مفوض"], ["delegate", "Delegated representative", "ممثل مفوض"]);
/** Exactly the documents the server asks for this country, for the company, each vehicle and each driver. */
const companyDocs = (): FieldDef[] => documentFields("partner");
const vehicleDocs = (): FieldDef[] => documentFields("vehicle");
const driverDocs = (): FieldDef[] => documentFields("driver");
const vehicleDocsList = (): ListDef => ({ key: "vehicles", title: bi("Vehicles", "السيارات"), itemName: bi("Vehicle", "السيارة"), addLabel: bi("Add Vehicle", "إضافة سيارة"), fields: () => vehicleDocs() });
const driverDocsList = (): ListDef => ({ key: "drivers", title: bi("Drivers", "السائقون"), itemName: bi("Driver", "السائق"), addLabel: bi("Add Driver", "إضافة سائق"), fields: () => driverDocs() });
const rowsOf = (defs: FieldDef[], values: Values, t: (en: string, ar: string) => string, language: "en" | "ar"): Row[] => defs.filter((field) => field.type !== "note" && field.type !== "file").map((field) => {
  const raw = values[field.id] ?? "";
  const found = field.options?.find((option) => option.value === raw);
  const value = field.type === "country" ? countryName(raw, language) : field.sensitive ? mask(raw) : found ? t(found.label.en, found.label.ar) : raw;
  return [t(field.label.en, field.label.ar), value, field.ltr || field.type === "email" ? "ltr" : undefined];
});

/** Documents: company, then each vehicle, then each driver. Each vehicle and driver folds into its own card, so many entries stay manageable. */
function DocumentsStep({ data, errors }: { data: FlowData; errors: Record<string, string> }) {
  const { t } = useLocale();
  const binding = flowBinding("agency", data.values, data.files);
  const fleet = vehiclesOf(data);
  const crew = driversOf(data);
  const rules = uploadRules("documents");
  const tiles = (defs: FieldDef[], b: Binding) => <div className={onboarding.tileGrid}>{defs.map((field) => <FieldView key={field.id} field={field} binding={b} error={errors[b.key(field.id)]} />)}</div>;
  const have = (defs: FieldDef[], b: Binding) => defs.filter((field) => !field.optional && b.files(field.id).length > 0).length;
  const need = (defs: FieldDef[]) => defs.filter((field) => !field.optional).length;
  const company = companyDocs();
  const done = (defs: FieldDef[], b: Binding) => `${have(defs, b)}/${need(defs)}`;
  const vehicleB = fleet.map((item) => itemBinding("agency", "vehicles", item, data.files));
  const driverB = crew.map((item) => itemBinding("agency", "drivers", item, data.files));
  const sum = (defs: FieldDef[], list: Binding[]) => ({ have: list.reduce((total, b) => total + have(defs, b), 0), need: list.length * need(defs) });
  const summary: SummaryGroup[] = [
    { label: t("Company Documents", "مستندات الشركة"), have: have(company, binding), need: need(company) },
    { label: t("Vehicle Documents", "مستندات السيارات"), ...sum(vehicleDocs(), vehicleB) },
    { label: t("Driver Documents", "مستندات السائقين"), ...sum(driverDocs(), driverB) },
  ];
  const many = fleet.length + crew.length > 3;
  return (
    <div className={onboarding.docsLayout}>
      <div className={onboarding.stack}>
        <section className={onboarding.section} data-group="company-docs">
          <h3><Icon name="building" aria-hidden="true" />{t("Company Documents", "مستندات الشركة")} <span className={onboarding.chip} data-count="company">{done(company, binding)}</span></h3>
          {tiles(company, binding)}
        </section>
        <section className={onboarding.section} data-group="vehicle-docs-all">
          <h3><Icon name="car" aria-hidden="true" />{t("Vehicle Documents", "مستندات السيارات")} <span className={onboarding.chip}>{t("For all added vehicles", "لكل السيارات المضافة")}</span></h3>
          {fleet.length === 0 && <p className={onboarding.sectionNote}>{t("Add a vehicle in the Vehicles step to upload its documents.", "أضف سيارة في خطوة السيارات لرفع مستنداتها.")}</p>}
          {fleet.map((item, index) => {
            const b = vehicleB[index];
            return (
              <details key={item.id} className={onboarding.docFold} open={!many || have(vehicleDocs(), b) < need(vehicleDocs())} data-group="vehicle-docs" data-vehicle-docs={item.id}>
                <summary><Icon name="car" aria-hidden="true" /><span><bdi>{vehicleName(item) || `${t("Vehicle", "السيارة")} ${index + 1}`}</bdi> <bdi dir="ltr">{item.plate}</bdi></span><span className={onboarding.chip}>{done(vehicleDocs(), b)}</span></summary>
                {tiles(vehicleDocs(), b)}
              </details>
            );
          })}
        </section>
        <section className={onboarding.section} data-group="driver-docs-all">
          <h3><Icon name="wheel" aria-hidden="true" />{t("Driver Documents", "مستندات السائقين")} <span className={onboarding.chip}>{t("For all added drivers", "لكل السائقين المضافين")}</span></h3>
          {crew.length === 0 && <p className={onboarding.sectionNote}>{t("Add a driver in the Drivers step to upload their documents.", "أضف سائقًا في خطوة السائقين لرفع مستنداته.")}</p>}
          {crew.map((item, index) => {
            const b = driverB[index];
            return (
              <details key={item.id} className={onboarding.docFold} open={!many || have(driverDocs(), b) < need(driverDocs())} data-group="driver-docs" data-driver-docs={item.id}>
                <summary><Icon name="userOutline" aria-hidden="true" /><span><bdi>{item.name || `${t("Driver", "السائق")} ${index + 1}`}</bdi></span><span className={onboarding.chip}>{done(driverDocs(), b)}</span></summary>
                {tiles(driverDocs(), b)}
              </details>
            );
          })}
        </section>
      </div>
      <aside className={onboarding.requirements} aria-label={t("Upload guidelines", "إرشادات الرفع")}>
        <h3><Icon name="info" aria-hidden="true" />{t("Upload Guidelines", "إرشادات الرفع")}</h3>
        <ul className={onboarding.checks}>
          <li><Icon name="check" aria-hidden="true" />{t("Files must be clear and readable.", "يجب أن تكون الملفات واضحة ومقروءة.")}</li>
          <li><Icon name="check" aria-hidden="true" />{t(`Allowed formats: ${rules.formats}.`, `الصيغ المسموحة: ${rules.formats}.`)}</li>
          <li><Icon name="check" aria-hidden="true" />{t(`Maximum file size: ${rules.size} MB per file.`, `الحد الأقصى لحجم الملف: ${rules.size} ميجابايت.`)}</li>
          <li><Icon name="check" aria-hidden="true" />{t("Documents with an expiry date need that date before they are uploaded.", "المستندات التي لها تاريخ انتهاء تحتاج إلى هذا التاريخ قبل رفعها.")}</li>
          <li><Icon name="check" aria-hidden="true" />{t("Every vehicle and every driver needs their own documents.", "كل سيارة وكل سائق يحتاج إلى مستنداته الخاصة.")}</li>
          <li><Icon name="check" aria-hidden="true" />{t("All mandatory documents (*) are required for submission.", "جميع المستندات الإلزامية (*) مطلوبة للإرسال.")}</li>
        </ul>
        <UploadSummary groups={summary} />
      </aside>
    </div>
  );
}

/** The clipboard-and-checklist picture of the "Ready to Submit?" panel, drawn here. */
const Checklist = () => (
  <svg viewBox="0 0 96 96" width="96" height="96" aria-hidden="true" focusable="false" className={onboarding.checklist}>
    <rect x="22" y="14" width="52" height="68" rx="8" fill="#eef3ff" stroke="#1f3a8a" strokeWidth="3" />
    <rect x="36" y="8" width="24" height="12" rx="5" fill="#c9a24a" />
    {[0, 1, 2].map((row) => <g key={row} transform={`translate(0 ${row * 17})`}><path d="m31 36 4 4 8-9" fill="none" stroke="#c9a24a" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round" /><rect x="48" y="34" width="20" height="4" rx="2" fill="#9fb0d9" /></g>)}
  </svg>
);

function ReviewStep({ data, errors, go, binding }: { data: FlowData; errors: Record<string, string>; go: (step: number) => void; binding: Binding }) {
  const { t, locale } = useLocale();
  const language = locale === "ar" ? "ar" : "en";
  const v = data.values;
  const fleet = vehiclesOf(data);
  const crew = driversOf(data);
  const companyRows: Row[] = [...rowsOf(shownCompanyFields(v).filter((field) => !["description"].includes(field.id)), v, t, language), ...(SHOW_DEFERRED_FIELDS ? [[t("Cities you cover", "المدن التي تغطيها"), v.coverage === "specific" ? coverageOf(v).map((value) => cityLabel(v.country ?? "", value, language)).join(t(", ", "، ")) : t("All Cities", "كل المدن")] as Row] : [])];
  const repRows = rowsOf(shownRepresentativeFields(v), v, t, language);
  const server = useServer("agency");
  const missing = server.snapshot && !server.snapshot.can_submit ? server.snapshot.missing_requirements : [];
  const requiredUploaded = (defs: FieldDef[], b: Binding) => ({ have: defs.filter((field) => !field.optional && b.files(field.id).length > 0).length, need: defs.filter((field) => !field.optional).length });
  const parts = [
    requiredUploaded(companyDocs(), flowBinding("agency", v, data.files)),
    ...fleet.map((item) => requiredUploaded(vehicleDocs(), itemBinding("agency", "vehicles", item, data.files))),
    ...crew.map((item) => requiredUploaded(driverDocs(), itemBinding("agency", "drivers", item, data.files))),
  ];
  const total = parts.reduce((sum, part) => ({ have: sum.have + part.have, need: sum.need + part.need }), { have: 0, need: 0 });
  const files = Object.values(data.files).reduce((sum, list) => sum + list.length, 0);
  return (
    <>
      <div className={onboarding.reviewGrid}>
        <ReviewCard icon="building" title={t("Company Details", "بيانات الشركة")} onEdit={() => go(1)} step="1"><div className={onboarding.reviewMedia}>{data.files.logo?.[0] && <img src={data.files.logo[0].url} alt="" width={96} height={96} />}<Rows rows={companyRows} /></div></ReviewCard>
        <ReviewCard icon="userOutline" title={t("Representative Details", "بيانات الممثل")} onEdit={() => go(2)} step="2"><div className={onboarding.reviewMedia}>{data.files.repPhoto?.[0] && <img src={data.files.repPhoto[0].url} alt="" width={96} height={96} />}<Rows rows={repRows} /></div></ReviewCard>
        <ReviewCard icon="car" title={t(`Vehicles (${fleet.length})`, `السيارات (${fleet.length})`)} onEdit={() => go(3)} step="3">
          <ul className={onboarding.docList}>{fleet.map((item) => { const front = data.files[vehicleFileKey(item.id, "photoFront")]?.[0]; return <li key={item.id} data-done={vehicleComplete(item, data, t) ? "" : undefined}>{front ? <img className={onboarding.reviewThumb} src={front.url} alt="" width={56} height={40} /> : <Icon name={vehicleComplete(item, data, t) ? "check" : "info"} aria-hidden="true" />}<span><bdi>{vehicleName(item)}</bdi> <bdi dir="ltr">{item.plate}</bdi></span></li>; })}</ul>
        </ReviewCard>
        <ReviewCard icon="wheel" title={t(`Drivers (${crew.length})`, `السائقون (${crew.length})`)} onEdit={() => go(4)} step="4">
          <ul className={onboarding.docList}>{crew.map((item) => { const face = data.files[driverFileKey(item.id, "photo")]?.[0]; return <li key={item.id} data-done={driverComplete(item, data, t) ? "" : undefined}>{face ? <img className={`${onboarding.reviewThumb} ${onboarding.round}`} src={face.url} alt="" width={40} height={40} /> : <Icon name={driverComplete(item, data, t) ? "check" : "info"} aria-hidden="true" />}<span><bdi>{item.name}</bdi></span><small><bdi>{fleet.filter((each) => assignedVehicles(item).includes(each.id)).map(vehicleName).join(t(", ", "، "))}</bdi></small></li>; })}</ul>
        </ReviewCard>
        <ReviewCard icon="document" title={t("Documents", "المستندات")} onEdit={() => go(5)} step="5" wide>
          <p className={onboarding.sectionNote} data-count="documents">{t(`${total.have} of ${total.need} required documents uploaded (${files} files in total).`, `تم رفع ${total.have} من ${total.need} مستندًا إلزاميًا (${files} ملف إجمالًا).`)}</p>
        </ReviewCard>
      </div>
      <section className={onboarding.readyPanel} aria-labelledby="ob-ready">
        <Checklist />
        <div><h3 id="ob-ready">{t("Ready to Submit?", "جاهز للإرسال؟")}</h3>
          <p>{t("Please make sure all the information and documents are correct. After you submit, your application goes to review and you can follow its status.", "تأكد من صحة جميع البيانات والمستندات. بعد الإرسال يدخل طلبك المراجعة ويمكنك متابعة حالته.")}</p></div>
      </section>
      {server.snapshot && missing.length > 0 && <div className={onboarding.notice} data-tone="warn" role="status" data-missing-requirements><Icon name="info" aria-hidden="true" /><div><strong>{t("Still needed before you can submit", "ما زال مطلوبًا قبل الإرسال")}</strong><ul>{missing.map((line) => <li key={line}>{line}</li>)}</ul></div></div>}
      <div className={onboarding.declarations}>{reviewFields().map((field) => <FieldView key={field.id} field={field} binding={binding} error={errors[field.id]} />)}</div>
    </>
  );
}
const reviewFields = (): FieldDef[] => [
  { id: "acceptTerms", type: "checkbox", label: bi("I confirm the information is accurate and I accept the Terms & Conditions and Partner Agreement.", "أؤكد صحة البيانات وأوافق على الشروط والأحكام واتفاقية الشريك.") },
];

const companyFields = (v: Values): FieldDef[] => [
  { id: "logo", type: "file", round: true, accept: "images", optional: !isRequired("partner", "company_logo"), label: bi("Company Logo", "شعار الشركة"), uploadLabel: bi("Upload Logo", "رفع الشعار") },
  { id: "companyName", type: "text", icon: "building", label: bi("Company Name", "اسم الشركة"), autoComplete: "organization" },
  { id: "legalName", type: "text", icon: "document", label: bi("Registered Legal Name", "الاسم القانوني المسجل"), maxLength: 160, hint: bi("As it appears on the commercial registration.", "كما يظهر في السجل التجاري.") },
  { id: "businessType", type: "select", icon: "briefcase", label: bi("Business Type", "نوع النشاط"), options: options(["travel_agency", "Travel Agency", "وكالة سفر"], ["car_rental", "Car Rental Company", "شركة تأجير سيارات"], ["transport", "Transport Company", "شركة نقل"], ["tour_operator", "Tour Operator", "منظم رحلات"]) },
  { id: "commercialNumber", type: "text", icon: "document", label: bi("Commercial Registration Number", "رقم السجل التجاري"), ltr: true, maxLength: 40, sensitive: true },
  { id: "taxNumber", type: "text", icon: "percent", label: bi("Tax Registration Number", "رقم التسجيل الضريبي"), ltr: true, maxLength: 40, sensitive: true, optional: true },
  { id: "transportationLicense", type: "text", icon: "shield", label: bi("Transportation License Number", "رقم ترخيص النقل"), ltr: true, maxLength: 60, sensitive: true, optional: true },
  { id: "description", type: "textarea", label: bi("Company Description", "نبذة عن الشركة"), wide: true, optional: true, maxLength: 500 },
  { id: "businessPhone", private: true, type: "phone", icon: "phone", label: bi("Business Phone Number", "هاتف العمل") },
  { id: "businessEmail", private: true, type: "email", icon: "mail", label: bi("Business Email", "البريد الإلكتروني للعمل"), autoComplete: "email" },
  { id: "website", type: "text", icon: "globe", label: bi("Company Website", "موقع الشركة"), optional: true, ltr: true, check: websiteCheck },
  { id: "vehicleCount", type: "number", icon: "car", label: bi("Number of Vehicles (Estimated)", "عدد السيارات (تقديري)"), optional: true, max: 10000 },
  { id: "driverCount", type: "number", icon: "users", label: bi("Number of Drivers (Estimated)", "عدد السائقين (تقديري)"), optional: true, max: 10000 },
  { id: "country", type: "country", label: bi("Country", "الدولة") },
  { id: "region", icon: "pin", type: "text", label: bi("Region / Governorate", "المحافظة / المنطقة"), maxLength: 80, autoComplete: "address-level1" },
  { id: "city", type: "combo", icon: "building", label: bi("City", "المدينة"), options: cityChoices(v.country ?? "") },
  { id: "address", private: true, type: "textarea", label: bi("Full Address", "العنوان بالكامل"), wide: true, maxLength: 300 },
  { id: "coverage", type: "radio", wide: true, label: bi("Service Coverage", "نطاق الخدمة"), options: options(["all", "All Cities", "كل المدن"], ["specific", "Select Specific Cities", "مدن محددة"]) },
  { id: "services", type: "checks", label: bi("Service Types", "أنواع الخدمات"), options: serviceTypeOptions },
  ...bankFields("The bank account must be in the company name shown on the commercial registration.", "يجب أن يكون الحساب البنكي باسم الشركة الموضح في السجل التجاري."),
];
const representativeFields = (v: Values = {}): FieldDef[] => [
  { id: "repPhoto", type: "file", round: true, accept: "images", sensitive: true, label: bi("Representative Photo", "صورة الممثل") },
  { id: "repName", private: true, type: "text", icon: "userOutline", label: bi("Full Name", "الاسم الكامل"), autoComplete: "name" },
  { id: "jobTitle", type: "select", icon: "briefcase", label: bi("Job Title / Position", "المسمى الوظيفي"), options: options(["owner", "Owner", "المالك"], ["general_manager", "General Manager", "المدير العام"], ["operations", "Operations Manager", "مدير العمليات"], ["sales", "Sales Manager", "مدير المبيعات"], ["other", "Other", "أخرى"]) },
  { id: "nationality", icon: "globe", type: "country", label: bi("Nationality", "الجنسية") },
  { id: "idType", type: "radio", label: bi("ID Type", "نوع الهوية"), options: idChoices },
  { id: "idNumber", type: "text", icon: "id", label: bi("Representative ID Number", "رقم هوية الممثل"), sensitive: true, ltr: true, maxLength: 20, check: idNumberCheck },
  { id: "birthDate", type: "date", icon: "calendar", label: bi("Date of Birth", "تاريخ الميلاد"), sensitive: true, check: inThePast },
  { id: "gender", private: true, type: "radio", label: bi("Gender", "النوع"), options: options(["male", "Male", "ذكر"], ["female", "Female", "أنثى"]) },
  { id: "repMobile", private: true, type: "phone", icon: "phone", label: bi("Mobile Number", "رقم الموبايل") },
  { id: "repAltPhone", private: true, type: "phone", icon: "phone", label: bi("Alternate Phone", "هاتف بديل"), optional: true },
  { id: "repEmail", private: true, type: "email", icon: "mail", label: bi("Email Address", "البريد الإلكتروني") },
  { id: "repCountry", type: "country", label: bi("Country", "الدولة") },
  { id: "repCity", type: "combo", icon: "building", label: bi("City", "المدينة"), options: cityChoices(v.repCountry ?? "") },
  { id: "repAddress", private: true, type: "text", icon: "pin", label: bi("Full Address", "العنوان بالكامل"), wide: true, maxLength: 300 },
  { id: "authorization", type: "select", icon: "shield", label: bi("Authorization Type", "نوع التفويض"), options: authorizationChoices },
];
/** What the form shows: the answers the API can save (the rest stay defined for a later version). */
const shownCompanyFields = (v: Values): FieldDef[] => withoutDeferred(companyFields(v), deferredIds.agencyCompany).filter((field) => field.id !== "logo" || photoVisible("partner", "company_logo"));
const shownRepresentativeFields = (v: Values = {}): FieldDef[] => withoutDeferred(representativeFields(v), deferredIds.representative);
const pick = (defs: FieldDef[], ids: string[]) => ids.map((id) => defs.find((field) => field.id === id)).filter((field): field is FieldDef => Boolean(field));

const steps: StepDef[] = [
  { title: bi("Company Details", "بيانات الشركة"), icon: "building", blurb: bi("Your company information", "بيانات شركتك"), description: bi("Provide your company details to create a partner account.", "أدخل بيانات شركتك لإنشاء حساب شريك."),
    groups: [
      { key: "company", items: ["logo", "companyName", "legalName", "businessType", "commercialNumber", "taxNumber", "transportationLicense", "description", "businessPhone", "businessEmail", "website", "vehicleCount", "driverCount"] },
      { key: "location", title: bi("Address", "العنوان"), icon: "pin", items: ["country", "region", "city", "address"] },
      { key: "coverage", title: bi("Service Coverage", "نطاق الخدمة"), icon: "globe", items: ["coverage", "services", "extra"] },
      { key: "bank", title: bi("Bank Account", "الحساب البنكي"), icon: "wallet", items: ["bankNote", "accountHolder", "bankName", "accountNumber", "iban", "accountCurrency"] },
    ],
    fields: (v) => shownCompanyFields(v),
    validate: ({ data, t }) => (data.values.coverage === "specific" && coverageOf(data.values).length === 0 ? { coverageCities: t("Select at least one city.", "اختر مدينة واحدة على الأقل.") } : {}) as Record<string, string>,
    summary: (data, locale) => (data.values.coverage === "specific" ? [{ label: bi("Cities you cover", "المدن التي تغطيها"), value: coverageOf(data.values).map((value) => cityLabel(data.values.country ?? "", value, locale)).join(locale === "ar" ? "، " : ", ") }] : []),
    extra: SHOW_DEFERRED_FIELDS ? ({ data, errors }) => (data.values.coverage === "specific" ? <CityPicker data={data} error={errors.coverageCities} /> : null) : undefined,
  },
  { title: bi("Representative Details", "بيانات الممثل"), icon: "userOutline", blurb: bi("Owner or authorized representative", "المالك أو الممثل المفوض"), description: bi("Provide the details of the company owner or authorized representative.", "أدخل بيانات مالك الشركة أو ممثلها المفوض."),
    groups: [
      { key: "rep", items: ["repPhoto", "repName", "jobTitle", "nationality", "idType", "idNumber", "birthDate", "gender", "repMobile", "repAltPhone", "repEmail"] },
      { key: "repAddress", title: bi("Address Information", "بيانات العنوان"), icon: "pin", items: ["repCountry", "repCity", "repAddress"] },
      { key: "auth", title: bi("Authorization Details", "بيانات التفويض"), icon: "shield", items: ["authorization"] },
    ],
    fields: (v) => shownRepresentativeFields(v),
  },
  { title: bi("Vehicles", "السيارات"), icon: "car", blurb: bi("Add your company vehicles", "أضف سيارات شركتك"), description: bi("Add the vehicles your company will offer.", "أضف السيارات التي ستقدمها شركتك."),
    validate: ({ data, t }) => {
      const found: Record<string, string> = {};
      const fleet = vehiclesOf(data);
      if (fleet.length === 0) found.vehicles = t("Add at least one vehicle.", "أضف سيارة واحدة على الأقل.");
      for (const item of fleet) if (!vehicleComplete(item, data, t)) found[`vehicles.${item.id}`] = t("Complete this vehicle's details and photos.", "أكمل بيانات هذه السيارة وصورها.");
      return found;
    },
    body: ({ data, errors }) => <VehiclesStep data={data} errors={errors} />,
  },
  { title: bi("Drivers", "السائقون"), icon: "wheel", blurb: bi("Add and assign your drivers", "أضف سائقيك وعيّنهم"), description: bi("Add your drivers and assign each one to a vehicle.", "أضف سائقيك وعيّن كل سائق لسيارة."),
    validate: ({ data, t }) => {
      const found: Record<string, string> = {};
      const crew = driversOf(data);
      if (crew.length === 0) found.drivers = t("Add at least one driver.", "أضف سائقًا واحدًا على الأقل.");
      for (const item of crew) if (!driverComplete(item, data, t)) found[`drivers.${item.id}`] = t("Complete this driver's details.", "أكمل بيانات هذا السائق.");
      const bare = vehiclesOf(data).filter((vehicle) => !crew.some((driver) => assignedVehicles(driver).includes(vehicle.id)));
      if (bare.length && !found.drivers) found.drivers = t(`Assign at least one driver to each vehicle: ${bare.map(vehicleName).join(", ")}.`, `عيّن سائقًا واحدًا على الأقل لكل سيارة: ${bare.map(vehicleName).join("، ")}.`);
      return found;
    },
    body: ({ data, errors }) => <DriversStep data={data} errors={errors} />,
  },
  { title: bi("Documents", "المستندات"), icon: "document", blurb: bi("Upload the required documents", "ارفع المستندات المطلوبة"), description: bi("Upload the documents of your company, each vehicle and each driver.", "ارفع مستندات شركتك وكل سيارة وكل سائق."),
    fields: () => companyDocs(),
    lists: () => [vehicleDocsList(), driverDocsList()],
    body: ({ data, errors }) => <DocumentsStep data={data} errors={errors} />,
  },
  { title: bi("Review & Submit", "المراجعة والإرسال"), icon: "clipboard", blurb: bi("Review and submit", "راجع وأرسل"), description: bi("Check your details, then submit your registration.", "راجع بياناتك ثم أرسل تسجيلك."),
    fields: () => reviewFields(),
    body: ({ data, errors, go, binding }) => <ReviewStep data={data} errors={errors} go={go} binding={binding} />,
  },
];
void pick;

export function AgencyRegistration() {
  const { t, locale } = useLocale();
  const { agency, applications } = usePartner();
  const application = applications.find((item) => item.id === agency.submittedId);
  const guard = (data: FlowData) => closedFor("company", data.values.country ?? "", t);
  const uploadsFailed = () => ({ issue: localIssue("incomplete", t("Some files could not be uploaded. Try them again to continue.", "تعذر رفع بعض الملفات. حاول رفعها مرة أخرى للمتابعة.")), fields: {} });
  return (
    <OwnerWizard flow="agency" kind="agency" steps={steps} submitLabel={t("Submit Registration", "إرسال التسجيل")} submitted={<SubmittedView application={application} flow="agency" />}
      // Company and representative details create the application; each vehicle and driver is saved from its own drawer.
      advance={async (from, data) => {
        if (from === 2) {
          const closed = guard(data);
          if (closed) return closed;
          const saved = await syncAgencyPartner(data, steps, t);
          return saved.issue ? saved : null;
        }
        if (from === 5) {
          await waitForUploads("agency", t);
          if (failedFiles("agency") > 0) return uploadsFailed();
        }
        return null;
      }}
      saveToServer={async (data) => guard(data) ?? syncAgencyPartner(data, steps, t)}
      finish={async (data) => {
        const closed = guard(data);
        if (closed) return closed;
        const saved = await syncAgencyPartner(data, steps, t);
        if (saved.issue) return saved;
        const linked = await syncLinks("agency", agencyLinks(driversOf(data)), t);
        if (linked.issue) return linked;
        await waitForUploads("agency", t);
        if (failedFiles("agency") > 0) return uploadsFailed();
        const done = await submit("agency", t);
        if (done.issue || !done.snapshot) return done.issue ? done : { issue: localIssue("failed", t("Something went wrong. Please try again.", "حدث خطأ ما. حاول مرة أخرى.")), fields: {} };
        return applicationRecord("agency", done.snapshot, data.values.companyName, [{ label: bi("Country", "الدولة"), value: countryName(data.values.country, locale === "ar" ? "ar" : "en") }]);
      }} />
  );
}
