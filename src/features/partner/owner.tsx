import { useState } from "react";
import { Icon, type IconName } from "@/components/ui/icon";
import { useLocale } from "@/features/localization/locale-provider";
import { bankFields } from "./agency";
import { citySuggestions, countryName, options } from "./data";
import { domId, FieldView, flowBinding, itemBinding, type Binding } from "./fields";
import { driverOptions, vehicleDocumentFields, vehicleStep, categories } from "./listing";
import { OwnerWizard } from "./owner-design";
import { SubmittedView } from "./onboarding/result";
import { mask, ReviewCard, Rows, type Row } from "./onboarding/review";
import styles from "./onboarding/onboarding.module.css";
import { idNumberCheck, inThePast, isCompany, isEgypt, notExpired, ownerDrives } from "./rules";
import { partner, usePartner } from "./store";
import { bi, type Application, type FieldDef, type FlowData, type Item, type ListDef, type StepDef, type Values } from "./types";
import { ReviewSections, newApplicationId } from "./wizard";

export { isCompany, isEgypt, notExpired, ownerDrives };
const recordField = (id: string): FieldDef => ({ id, type: "file", tile: true, icon: "shield", label: bi("Criminal Record Certificate (Fish w Tashbih)", "صحيفة الحالة الجنائية (فيش وتشبيه)"), sensitive: true, hint: bi("A recent certificate.", "شهادة حديثة.") });
const gender = (): FieldDef => ({ id: "gender", private: true, type: "radio", label: bi("Gender", "النوع"), options: options(["male", "Male", "ذكر"], ["female", "Female", "أنثى"]) });
const licenceChoices = options(["private", "Private", "خاصة"], ["commercial", "Commercial", "مهنية"]);
const experienceChoices = options(["lt1", "Less than 1 year", "أقل من سنة"], ["1-2", "1 to 2 years", "من 1 إلى 2 سنة"], ["3-5", "3 to 5 years", "من 3 إلى 5 سنوات"], ["6-10", "6 to 10 years", "من 6 إلى 10 سنوات"], ["10+", "More than 10 years", "أكثر من 10 سنوات"]);
/** The driving licence answers of the registration design: number, type, issue date and experience (the expiry date is the existing field). */
const licenceExtras = (prefix: string): FieldDef[] => [
  { id: `${prefix}Number`, type: "text", icon: "id", label: bi("Driver's License Number", "رقم رخصة القيادة"), sensitive: true, ltr: true, maxLength: 30 },
  { id: `${prefix}Type`, type: "select", icon: "id", label: bi("License Type", "نوع الرخصة"), options: licenceChoices },
  { id: `${prefix}Issue`, type: "date", icon: "calendar", label: bi("License Issue Date", "تاريخ إصدار الرخصة"), sensitive: true, check: inThePast },
  { id: `${prefix}Experience`, type: "select", icon: "wheel", label: bi("Driving Experience", "سنوات الخبرة في القيادة"), options: experienceChoices },
];
const driverPerson = (egypt: boolean): FieldDef[] => [
  { id: "name", private: true, icon: "userOutline", type: "text", label: bi("Full Name", "الاسم الكامل") },
  { id: "phone", private: true, icon: "phone", type: "phone", label: bi("Mobile Number", "رقم الموبايل") },
  { id: "email", private: true, icon: "mail", type: "email", label: bi("Email Address", "البريد الإلكتروني"), optional: true },
  { id: "nationality", icon: "globe", type: "country", label: bi("Nationality", "الجنسية") },
  { id: "idNumber", icon: "id", type: "text", label: bi("National ID / Iqama Number", "الرقم القومي / رقم الإقامة"), sensitive: true, ltr: true, maxLength: 20, check: idNumberCheck },
  { id: "dob", icon: "calendar", type: "date", label: bi("Date of Birth", "تاريخ الميلاد"), sensitive: true, check: inThePast },
  { ...gender() },
  { id: "country", type: "country", label: bi("Country", "الدولة") },
  { id: "city", icon: "building", type: "text", label: bi("City", "المدينة"), maxLength: 80 },
  { id: "address", private: true, type: "text", icon: "pin", label: bi("Full Address", "العنوان بالكامل"), wide: true, maxLength: 300 },
  { id: "licenceExpiry", icon: "calendar", type: "date", label: bi("License Expiry Date", "تاريخ انتهاء الرخصة"), sensitive: true, check: notExpired },
  ...licenceExtras("lic"),
  ...(egypt ? [] : []),
];
const driverPhoto = (): FieldDef => ({ id: "photo", type: "file", round: true, accept: "images", sensitive: true, label: bi("Driver Photo", "صورة السائق") });
const driverFileDefs = (egypt: boolean): FieldDef[] => [
  { id: "idFile", type: "file", tile: true, icon: "id", label: bi("ID Card", "بطاقة الهوية"), sensitive: true },
  { id: "licenceFile", type: "file", tile: true, icon: "id", label: bi("Driving License", "رخصة القيادة"), sensitive: true },
  { id: "authorizationFile", type: "file", tile: true, icon: "document", label: bi("Authorization Letter from the Owner", "خطاب تفويض من المالك"), sensitive: true },
  { id: "medicalFile", type: "file", tile: true, icon: "shield", label: bi("Driver Medical Certificate", "الشهادة الطبية للسائق"), sensitive: true, optional: true },
  { id: "experienceFile", type: "file", tile: true, icon: "shield", label: bi("Driver Experience Proof", "إثبات خبرة السائق"), optional: true },
  ...(egypt ? [recordField("recordFile")] : []),
];
const driversList = (v: Values, withFiles: boolean, filesOnly = false): ListDef => ({
  key: "drivers", title: bi("Drivers", "السائقون"), itemName: bi("Driver", "السائق"), addLabel: bi("Add Driver", "إضافة سائق"), min: ownerDrives(v) ? 0 : 1, max: 10,
  emptyText: ownerDrives(v) ? bi("You're the driver. Add others only if they will drive too.", "أنت السائق. أضف آخرين فقط إن كانوا سيقودون أيضًا.") : bi("At least one driver is needed.", "مطلوب سائق واحد على الأقل."),
  fields: () => (filesOnly ? driverFileDefs(isEgypt(v)) : [driverPhoto(), ...driverPerson(isEgypt(v)), ...(withFiles ? driverFileDefs(isEgypt(v)) : [])]),
});

/** The five steps of the individual owner. Every answer of the former owner registration and vehicle listing lives in one of them. */
export function individualSteps(owner: FlowData): StepDef[] {
  const drivers = driverOptions(owner);
  const vehicle = vehicleStep();
  const docs = (v: Values): FieldDef[] => [
    ...(isCompany(v) ? [{ id: "crFile", type: "file", tile: true, icon: "document", label: bi("Commercial Registration", "السجل التجاري"), sensitive: true } as FieldDef] : []),
    { id: "idFile", type: "file", tile: true, icon: "id", label: bi("ID / Iqama (Front)", "الهوية / الإقامة (الوجه)"), sensitive: true },
    ...(v.idType === "passport" ? [] : [{ id: "idBackFile", type: "file", tile: true, icon: "id", label: bi("ID / Iqama (Back)", "الهوية / الإقامة (الظهر)"), sensitive: true } as FieldDef]),
    { id: "medicalFile", type: "file", tile: true, icon: "shield", label: bi("Medical Fitness Certificate", "شهادة اللياقة الطبية"), sensitive: true, optional: true },
    ...(ownerDrives(v) || !isEgypt(v) ? [{ id: "licenceFile", type: "file", tile: true, icon: "id", label: bi("Driving License", "رخصة القيادة"), sensitive: true } as FieldDef] : []),
    ...(isEgypt(v) ? [recordField("recordFile")] : []),
    ...vehicleDocumentFields(),
  ];
  return [
    { title: bi("Owner Details", "بيانات المالك"), icon: "userOutline", blurb: bi("Your personal information", "بياناتك الشخصية"), description: bi("Please provide your personal information as the vehicle owner.", "أدخل بياناتك الشخصية كمالك للسيارة."),
      groups: [
        { key: "person", items: ["ownerType", "companyName", "photo", "fullName", "mobile", "email", "nationality", "idType", "idNumber", "dob", "gender", "country", "governorate", "city", "address"] },
        { key: "bank", title: bi("Bank Account", "الحساب البنكي"), icon: "wallet", items: ["bankNote", "accountHolder", "bankName", "accountNumber", "iban", "accountCurrency"] },
      ],
      fields: (v) => [
        { id: "ownerType", type: "radio", label: bi("Owner Type", "نوع المالك"), options: [
          { value: "individual", label: bi("Individual", "فرد"), hint: bi("You register in your own name", "تسجّل باسمك الشخصي") },
          { value: "company", label: bi("Company / Showroom", "شركة / معرض"), hint: bi("You register a business", "تسجّل نشاطًا تجاريًا") },
        ] },
        ...(isCompany(v) ? [{ id: "companyName", icon: "building", type: "text", label: bi("Company / Showroom Name", "اسم الشركة / المعرض"), autoComplete: "organization" } as FieldDef] : []),
        { id: "photo", type: "file", round: true, accept: "images", sensitive: true, label: bi("Profile Photo", "الصورة الشخصية") },
        { id: "fullName", private: true, icon: "userOutline", type: "text", label: isCompany(v) ? bi("Owner Full Name", "اسم المالك بالكامل") : bi("Full Name", "الاسم الكامل"), autoComplete: "name" },
        { id: "mobile", private: true, icon: "phone", type: "phone", label: bi("Mobile Number", "رقم الموبايل") },
        { id: "email", private: true, icon: "mail", type: "email", label: bi("Email Address", "البريد الإلكتروني"), autoComplete: "email" },
        { id: "nationality", icon: "globe", type: "country", label: bi("Nationality", "الجنسية") },
        { id: "idType", type: "radio", label: bi("ID Type", "نوع الهوية"), options: options(["national_id", "National ID", "بطاقة الرقم القومي"], ["passport", "Passport", "جواز السفر"]) },
        { id: "idNumber", icon: "id", type: "text", label: bi("National ID / Iqama Number", "الرقم القومي / رقم الإقامة"), sensitive: true, ltr: true, maxLength: 20, check: idNumberCheck },
        { id: "dob", icon: "calendar", type: "date", label: bi("Date of Birth", "تاريخ الميلاد"), sensitive: true, check: inThePast },
        gender(),
        { id: "country", type: "country", label: bi("Country", "الدولة") },
        { id: "governorate", icon: "pin", type: "text", label: bi("Governorate / State", "المحافظة / المنطقة"), maxLength: 80 },
        { id: "city", icon: "building", type: "text", label: bi("City", "المدينة"), maxLength: 80, suggestions: citySuggestions(v.country ?? "") },
        { id: "address", private: true, type: "textarea", label: bi("Full Address", "العنوان بالكامل"), wide: true, maxLength: 300 },
        ...bankFields("The bank account must be in the owner's or company's name.", "يجب أن يكون الحساب البنكي باسم المالك أو الشركة."),
      ] },
    vehicle,
    { title: bi("Driver Details", "بيانات السائق"), icon: "wheel", blurb: bi("Who will drive the vehicle", "من سيقود السيارة"), description: bi("Provide the driver information for this vehicle.", "أدخل بيانات السائق لهذه السيارة."),
      fields: (v) => [
        ...(isCompany(v) ? [] : [{ id: "drives", type: "radio", label: bi("Driver Type", "نوع السائق"), options: options(["yes", "I will drive the vehicle myself", "سأقود السيارة بنفسي"], ["no", "Assign another driver", "تعيين سائق آخر"]) } as FieldDef]),
        ...(ownerDrives(v) || !isEgypt(v) ? [{ id: "licenceExpiry", icon: "calendar", type: "date", label: bi("Driving Licence Expiry Date", "تاريخ انتهاء رخصة القيادة"), sensitive: true, check: notExpired } as FieldDef] : []),
        ...(ownerDrives(v) ? licenceExtras("ownLic") : []),
      ],
      lists: (v) => [driversList(v, false)],
      body: ({ data, errors, go, binding }) => <DriverStep data={data} errors={errors} go={go} binding={binding} />,
    },
    { title: bi("Documents", "المستندات"), icon: "document", blurb: bi("Upload the required documents", "ارفع المستندات المطلوبة"), description: bi("Upload the required documents to verify your identity, vehicle and driving eligibility.", "ارفع المستندات المطلوبة للتحقق من هويتك وسيارتك وأهلية القيادة."),
      fields: (v) => docs(v),
      lists: (v) => [driversList(v, false, true)],
      body: ({ data, errors }) => <DocumentsStep data={data} errors={errors} docs={docs(data.values)} />,
    },
    { title: bi("Review & Submit", "المراجعة والإرسال"), icon: "clipboard", blurb: bi("Review and submit", "راجع وأرسل"), description: bi("Review your information below before submitting your registration.", "راجع بياناتك أدناه قبل إرسال تسجيلك."),
      fields: () => [
        { id: "assigned", type: "checks", label: bi("Drivers assigned to this vehicle", "السائقون المعينون لهذه السيارة"), options: drivers },
        { id: "acceptAccuracy", type: "checkbox", label: bi("I confirm that the owner, driver and vehicle information, photos and documents are accurate and complete.", "أؤكد صحة وكمال بيانات المالك والسائق والسيارة وصورها ومستنداتها.") },
        { id: "acceptTerms", type: "checkbox", label: bi("I accept the Terms & Conditions and the Privacy Policy of Royal Vacation.", "أوافق على الشروط والأحكام وسياسة الخصوصية لرويال فاكيشن.") },
        { id: "acceptLegal", type: "checkbox", label: bi("I declare that I, as the vehicle owner, bear full legal responsibility for any violations related to the listed vehicle.", "أقر بأنني، بصفتي مالك السيارة، أتحمل المسؤولية القانونية الكاملة عن أي مخالفات متعلقة بالسيارة المعروضة.") },
      ],
      validate: ({ data, t }) => (data.values.assigned && !data.values.assigned.split(",").some((value) => drivers.some((driver) => driver.value === value)) ? { assigned: t("Make a selection.", "اختر قيمة.") } : {}) as Record<string, string>,
      body: ({ data, errors, go, binding }) => <ReviewStep data={data} errors={errors} go={go} binding={binding} steps={individualSteps(data)} />,
    },
  ];
}

/* ---------- Step 3: driver ---------- */
function DriverStep({ data, errors, go, binding }: { data: FlowData; errors: Record<string, string>; go: (step: number) => void; binding: Binding }) {
  const { t, locale } = useLocale();
  const language = locale === "ar" ? "ar" : "en";
  const v = data.values;
  const [removing, setRemoving] = useState<string | null>(null);
  const list = driversList(v, false);
  const items: Item[] = data.lists.drivers ?? [];
  const company = isCompany(v);
  const self = ownerDrives(v);
  const choose = (value: "yes" | "no") => partner.setValue("owner", "drives", value);
  const modes: { value: "yes" | "no"; icon: IconName; title: string; text: string }[] = [
    { value: "yes", icon: "userOutline", title: t("I will drive the vehicle myself", "سأقود السيارة بنفسي"), text: t("(The owner is the driver)", "(المالك هو السائق)") },
    { value: "no", icon: "users", title: t("Assign another driver", "تعيين سائق آخر"), text: t("(Add a different driver for this vehicle)", "(أضف سائقًا آخر لهذه السيارة)") },
  ];
  const ownerRows: Row[] = [
    [t("Full Name", "الاسم الكامل"), v.fullName], [t("Mobile Number", "رقم الموبايل"), `${v.mobileDial || "+20"} ${v.mobile ?? ""}`, "ltr"], [t("Email Address", "البريد الإلكتروني"), v.email, "ltr"],
    [t("Nationality", "الجنسية"), countryName(v.nationality ?? "", language)], [t("National ID / Iqama Number", "الرقم القومي / رقم الإقامة"), mask(v.idNumber)], [t("Date of Birth", "تاريخ الميلاد"), v.dob],
  ];
  const ownFields = [...(self || !isEgypt(v) ? [{ id: "licenceExpiry", icon: "calendar", type: "date", label: bi("Driving Licence Expiry Date", "تاريخ انتهاء رخصة القيادة"), sensitive: true, check: notExpired } as FieldDef] : []), ...(self ? licenceExtras("ownLic") : [])];
  return (
    <div className={styles.stack}>
      {!company && (
        <fieldset className={styles.modes} aria-describedby={errors.drives ? "ob-drives-error" : undefined}>
          <legend>{t("Driver Type", "نوع السائق")}<span className={styles.star} aria-hidden="true"> *</span></legend>
          {modes.map((item, index) => (
            <label key={item.value} className={styles.modeCard} data-checked={v.drives === item.value || undefined}>
              <input type="radio" name="driver-mode" id={index === 0 ? domId("drives") : undefined} checked={v.drives === item.value} onChange={() => choose(item.value)} />
              <span className={styles.radioMark} aria-hidden="true" /><Icon name={item.icon} aria-hidden="true" /><span><strong>{item.title}</strong><small>{item.text}</small></span>
            </label>
          ))}
        </fieldset>
      )}
      {errors.drives && <p id="ob-drives-error" className={styles.error} role="alert">{errors.drives}</p>}
      {self && (
        <div data-driver-mode="self" className={styles.stack}>
          <p className={styles.infoBar}><Icon name="info" aria-hidden="true" /><span>{t("Your personal information from Owner Details is used as the driver's information.", "تُستخدم بياناتك الشخصية من بيانات المالك كبيانات للسائق.")}</span>
            <button type="button" className={styles.linkButton} onClick={() => go(1)}><Icon name="pencil" aria-hidden="true" />{t("Edit Owner Details", "تعديل بيانات المالك")}</button></p>
          <section className={styles.section}>
            <h3>{t("Driver Information", "بيانات السائق")} <span className={styles.chip}>{t("From Owner Details", "من بيانات المالك")}</span></h3>
            <div className={styles.inherited}>{data.files.photo?.[0] && <img src={data.files.photo[0].url} alt="" width={112} height={112} />}<Rows rows={ownerRows} /></div>
          </section>
        </div>
      )}
      {(self || !isEgypt(v)) && (
        <section className={styles.section} data-group="licence">
          <h3>{company || !self ? t("Owner's Driving License", "رخصة قيادة المالك") : t("Driving License & Experience", "رخصة القيادة والخبرة")}</h3>
          <div className={styles.fields}>{ownFields.map((field) => <FieldView key={field.id} field={field} binding={binding} error={errors[field.id]} />)}</div>
        </section>
      )}
      <section className={styles.section} data-list="drivers">
        <h3>{self ? t("Additional Drivers (optional)", "سائقون إضافيون (اختياري)") : t("Driver Information", "بيانات السائق")}</h3>
        {items.length === 0 && list.emptyText && <p className={styles.sectionNote}>{t(list.emptyText.en, list.emptyText.ar)}</p>}
        {items.map((item, index) => {
          const itemB = itemBinding("owner", "drivers", item, data.files);
          const [photoDef, ...rest] = list.fields(item);
          return (
            <div key={item.id} className={styles.itemCard} role="group" aria-label={`${t("Driver", "السائق")} ${index + 1}`} data-list-item>
              <div className={styles.itemHead}><strong>{t("Driver", "السائق")} {index + 1}</strong>
                {removing === item.id
                  ? <span className={styles.rowButtons}><button type="button" className={styles.linkButton} onClick={() => setRemoving(null)}>{t("Keep", "إبقاء")}</button><button type="button" className={styles.linkButton} data-danger="" data-confirm-delete onClick={() => { partner.removeItem("owner", "drivers", item.id); setRemoving(null); }}>{t("Remove driver and files", "حذف السائق وملفاته")}</button></span>
                  : <button type="button" className={styles.iconButton} aria-label={t(`Remove driver ${index + 1}`, `حذف السائق ${index + 1}`)} onClick={() => setRemoving(item.id)}><Icon name="trash" aria-hidden="true" /></button>}
              </div>
              <FieldView field={photoDef} binding={itemB} error={errors[itemB.key(photoDef.id)]} />
              <div className={styles.fields}>{rest.map((field) => <FieldView key={field.id} field={field} binding={itemB} error={errors[itemB.key(field.id)]} />)}</div>
            </div>
          );
        })}
        {errors.drivers && <p className={styles.error} role="alert">{errors.drivers}</p>}
        <div><button type="button" id={domId("drivers")} className={styles.addButton} disabled={items.length >= (list.max ?? 10)} onClick={() => partner.addItem("owner", "drivers", { id: crypto.randomUUID().slice(0, 8) })} data-add-driver><Icon name="plus" aria-hidden="true" />{items.length ? t("Add Another Driver", "إضافة سائق آخر") : t("Add Driver", "إضافة سائق")}</button></div>
      </section>
    </div>
  );
}

/* ---------- Step 4: documents ---------- */
const vehicleDocIds = ["vehicleLicence", "ownershipProof", "insurance", "permit", "otherDocs"];
function DocumentsStep({ data, errors, docs }: { data: FlowData; errors: Record<string, string>; docs: FieldDef[] }) {
  const { t } = useLocale();
  const binding = flowBinding("owner", data.values, data.files);
  const items: Item[] = data.lists.drivers ?? [];
  const ownerDocs = docs.filter((field) => !vehicleDocIds.includes(field.id));
  const vehicleDocs = docs.filter((field) => vehicleDocIds.includes(field.id));
  const tiles = (list: FieldDef[], b: Binding) => <div className={styles.tileGrid}>{list.map((field) => <FieldView key={field.id} field={field} binding={b} error={errors[b.key(field.id)]} />)}</div>;
  return (
    <div className={styles.docsLayout}>
      <div className={styles.stack}>
        <section className={styles.section} data-group="owner-docs"><h3><Icon name="userOutline" aria-hidden="true" />{t("Owner Documents", "مستندات المالك")}</h3>{tiles(ownerDocs, binding)}</section>
        <section className={styles.section} data-group="vehicle-docs"><h3><Icon name="car" aria-hidden="true" />{t("Vehicle Documents", "مستندات السيارة")}</h3>{tiles(vehicleDocs, binding)}</section>
        {items.map((item, index) => {
          const b = itemBinding("owner", "drivers", item, data.files);
          return (
            <section key={item.id} className={styles.section} data-group="driver-docs" data-driver-docs={item.id}>
              <h3><Icon name="wheel" aria-hidden="true" />{t("Driver Documents", "مستندات السائق")} <span className={styles.chip}><bdi>{item.name || `${t("Driver", "السائق")} ${index + 1}`}</bdi></span></h3>
              {tiles(driversList(data.values, false, true).fields(item), b)}
            </section>
          );
        })}
        {items.length === 0 && <section className={styles.section} data-group="driver-docs"><h3><Icon name="wheel" aria-hidden="true" />{t("Driver Documents", "مستندات السائق")}</h3><p className={styles.sectionNote}>{ownerDrives(data.values) ? t("You are the driver: your driving license is in Owner Documents.", "أنت السائق: رخصة قيادتك ضمن مستندات المالك.") : t("Add a driver in the previous step to upload their documents.", "أضف سائقًا في الخطوة السابقة لرفع مستنداته.")}</p></section>}
      </div>
      <aside className={styles.requirements} aria-label={t("Upload requirements", "متطلبات الرفع")}>
        <h3><Icon name="info" aria-hidden="true" />{t("Upload Requirements", "متطلبات الرفع")}</h3>
        <ul className={styles.checks}>
          <li><Icon name="check" aria-hidden="true" />{t("Files must be clear and readable.", "يجب أن تكون الملفات واضحة ومقروءة.")}</li>
          <li><Icon name="check" aria-hidden="true" />{t("Allowed formats: JPG, PNG, PDF.", "الصيغ المسموحة: JPG وPNG وPDF.")}</li>
          <li><Icon name="check" aria-hidden="true" />{t("Maximum file size: 10 MB per file.", "الحد الأقصى لحجم الملف: 10 ميجابايت.")}</li>
          <li><Icon name="check" aria-hidden="true" />{t("All mandatory documents (*) are required for submission.", "جميع المستندات الإلزامية (*) مطلوبة للإرسال.")}</li>
        </ul>
      </aside>
    </div>
  );
}

/* ---------- Step 5: review ---------- */
function ReviewStep({ data, errors, go, binding, steps }: { data: FlowData; errors: Record<string, string>; go: (step: number) => void; binding: Binding; steps: StepDef[] }) {
  const { t, locale } = useLocale();
  const language = locale === "ar" ? "ar" : "en";
  const v = data.values;
  const items: Item[] = data.lists.drivers ?? [];
  const pick = (set: { value: string; label: { en: string; ar: string } }[], value?: string) => { const found = set.find((option) => option.value === value); return found ? t(found.label.en, found.label.ar) : value ?? ""; };
  const owner: Row[] = [[t("Full Name", "الاسم الكامل"), v.fullName], [t("Mobile", "الموبايل"), `${v.mobileDial || "+20"} ${v.mobile ?? ""}`, "ltr"], [t("Email", "البريد"), v.email, "ltr"], [t("ID / Iqama", "الهوية / الإقامة"), mask(v.idNumber)], [t("Nationality", "الجنسية"), countryName(v.nationality ?? "", language)], [t("Location", "الموقع"), [v.city, countryName(v.country ?? "", language)].filter(Boolean).join(t(", ", "، "))]];
  const driver: Row[] = ownerDrives(v)
    ? [[t("Driver Type", "نوع السائق"), t("Owner (I will drive the vehicle myself)", "المالك (سأقود السيارة بنفسي)")], [t("License No.", "رقم الرخصة"), mask(v.ownLicNumber)], [t("License Type", "نوع الرخصة"), pick(licenceChoices, v.ownLicType)], [t("Issue Date", "تاريخ الإصدار"), v.ownLicIssue], [t("Expiry Date", "تاريخ الانتهاء"), v.licenceExpiry], [t("Driving Experience", "الخبرة"), pick(experienceChoices, v.ownLicExperience)]]
    : [[t("Driver Type", "نوع السائق"), t("Another driver", "سائق آخر")], [t("Drivers", "السائقون"), items.map((item) => item.name).filter(Boolean).join(t(", ", "، "))]];
  const vehicle: Row[] = [[t("Make", "الماركة"), v.brand], [t("Model", "الموديل"), v.model], [t("Year", "السنة"), v.year], [t("Color", "اللون"), v.color], [t("Category", "الفئة"), pick(categories, v.category)], [t("Passengers", "الركاب"), v.seats], [t("Luggage", "الحقائب"), v.luggage], [t("Daily price", "السعر اليومي"), v.daily ? `${v.currency ?? ""} ${v.daily}` : ""]];
  const fileCount = Object.values(data.files).reduce((sum, list) => sum + list.length, 0);
  const front = data.files.photoFront?.[0];
  const docLabel = (key: string) => { const field = steps[3].fields?.(v).find((each) => each.id === key); return field ? t(field.label.en, field.label.ar) : key; };
  const docKeys = ["idFile", "idBackFile", "licenceFile", "recordFile", "crFile", "vehicleLicence", "ownershipProof", "insurance"].filter((key) => data.files[key]?.length);
  return (
    <>
      <div className={styles.reviewGrid}>
        <ReviewCard icon="userOutline" title={t("Owner Details", "بيانات المالك")} onEdit={() => go(1)} step="1"><div className={styles.reviewMedia}>{data.files.photo?.[0] && <img src={data.files.photo[0].url} alt="" width={96} height={96} />}<Rows rows={owner} /></div></ReviewCard>
        <ReviewCard icon="wheel" title={t("Driver Details", "بيانات السائق")} onEdit={() => go(3)} step="3"><Rows rows={driver} /></ReviewCard>
        <ReviewCard icon="car" title={t("Vehicle Details", "بيانات السيارة")} onEdit={() => go(2)} step="2"><div className={styles.reviewMedia}>{front && <img className={styles.reviewCar} src={front.url} alt="" width={160} height={110} />}<Rows rows={vehicle} /></div></ReviewCard>
        <ReviewCard icon="document" title={t("Documents", "المستندات")} onEdit={() => go(4)} step="4">
          <ul className={styles.docList}>{docKeys.map((key) => <li key={key} data-done=""><Icon name="check" aria-hidden="true" /><span>{docLabel(key)}</span><small>{t(`${data.files[key].length} file`, `${data.files[key].length} ملف`)}</small></li>)}</ul>
          <p className={styles.sectionNote} data-count="documents">{t(`${fileCount} file(s) uploaded`, `تم رفع ${fileCount} ملف`)}</p>
        </ReviewCard>
      </div>
      <details className={styles.allDetails}><summary>{t("All entered details", "كل البيانات المدخلة")}</summary><ReviewSections steps={steps.slice(0, -1)} data={data} onEdit={go} /></details>
      <div className={styles.declarations}>{steps[4].fields?.(v).map((field) => <FieldView key={field.id} field={field} binding={binding} error={errors[field.id]} />)}</div>
    </>
  );
}

export function OwnerRegistration() {
  const { t, locale } = useLocale();
  const { owner, applications } = usePartner();
  const steps = individualSteps(owner);
  const application = applications.find((item) => item.id === owner.submittedId);
  return (
    <OwnerWizard flow="owner" kind="owner" steps={steps} submitLabel={t("Submit Registration", "إرسال التسجيل")} submitted={<SubmittedView application={application} flow="owner" />}
      onSubmit={(data): Application | null => {
        const v = data.values;
        const language = locale === "ar" ? "ar" : "en";
        const files = Object.values(data.files).reduce((sum, list) => sum + list.length, 0);
        const drivers = (data.lists.drivers ?? []).length + (ownerDrives(v) ? 1 : 0);
        return {
          id: newApplicationId(), partner: "owner", title: `${v.brand} ${v.model} ${v.year}`, submittedAt: new Date().toISOString(), vehicles: 1, drivers, documents: files,
          facts: [
            { label: bi("Vehicle category", "فئة السيارة"), value: categories.find((item) => item.value === v.category)?.label[language] ?? "" },
            { label: bi("City", "المدينة"), value: v.pickupCity ?? "" },
            { label: bi("Assigned drivers", "السائقون المعينون"), value: String((v.assigned ?? "").split(",").filter(Boolean).length) },
          ],
        };
      }} />
  );
}
