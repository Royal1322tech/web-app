import { useEffect } from "react";
import { Icon, type IconName } from "@/components/ui/icon";
import { useLocale } from "@/features/localization/locale-provider";
import { bankFields } from "./agency";
import { cityChoices, countryName, options } from "./data";
import { domId, FieldView, itemBinding, flowBinding, type Binding } from "./fields";
import { OwnerWizard } from "./owner-design";
import { SubmittedView } from "./onboarding/result";
import { mask, ReviewCard, Rows, type Row } from "./onboarding/review";
import { UploadSummary, type SummaryGroup } from "./onboarding/upload";
import styles from "./onboarding/onboarding.module.css";
import { assignsDriver, idNumberCheck, inThePast, isEgypt, notExpired, ownerDrives } from "./rules";
import { partner, usePartner } from "./store";
import { bi, type Application, type FieldDef, type FlowData, type Item, type ListDef, type StepDef, type Values } from "./types";
import { categories, ownerVehicleDefs, photoIds } from "./vehicle";
import { ReviewSections, newApplicationId } from "./wizard";

export { isEgypt, notExpired, ownerDrives };
const recordField = (id: string): FieldDef => ({ id, type: "file", tile: true, icon: "shield", label: bi("Criminal Record Certificate (Fish w Tashbih)", "صحيفة الحالة الجنائية (فيش وتشبيه)"), sensitive: true, hint: bi("A recent certificate.", "شهادة حديثة.") });
const gender = (): FieldDef => ({ id: "gender", private: true, type: "radio", label: bi("Gender", "النوع"), options: options(["male", "Male", "ذكر"], ["female", "Female", "أنثى"]) });
const licenceChoices = options(["private", "Private", "خاصة"], ["commercial", "Commercial", "مهنية"]);
const experienceChoices = options(["lt1", "Less than 1 year", "أقل من سنة"], ["1-2", "1 to 2 years", "من 1 إلى 2 سنة"], ["3-5", "3 to 5 years", "من 3 إلى 5 سنوات"], ["6-10", "6 to 10 years", "من 6 إلى 10 سنوات"], ["10+", "More than 10 years", "أكثر من 10 سنوات"]);
/** The driving licence answers: number, type, issue date, expiry date and experience. */
const licenceFields = (prefix: string, expiryId: string): FieldDef[] => [
  { id: `${prefix}Number`, type: "text", icon: "id", label: bi("Driver's License Number", "رقم رخصة القيادة"), sensitive: true, ltr: true, maxLength: 30 },
  { id: `${prefix}Type`, type: "select", icon: "id", label: bi("License Type", "نوع الرخصة"), options: licenceChoices },
  { id: `${prefix}Issue`, type: "date", icon: "calendar", label: bi("License Issue Date", "تاريخ إصدار الرخصة"), sensitive: true, check: inThePast },
  { id: expiryId, icon: "calendar", type: "date", label: bi("License Expiry Date", "تاريخ انتهاء الرخصة"), sensitive: true, check: notExpired },
  { id: `${prefix}Experience`, type: "select", icon: "wheel", label: bi("Driving Experience", "سنوات الخبرة في القيادة"), options: experienceChoices },
];
const ownLicence = () => licenceFields("ownLic", "licenceExpiry");

/** The assigned driver's own answers (one item of the "drivers" list). */
export const driverGroups = (item: Values) => ({
  photo: { id: "photo", type: "file", round: true, accept: "images", sensitive: true, label: bi("Driver Photo", "صورة السائق") } as FieldDef,
  person: [
    { id: "name", private: true, icon: "userOutline", type: "text", label: bi("Full Name", "الاسم الكامل"), autoComplete: "off" },
    { id: "phone", private: true, icon: "phone", type: "phone", label: bi("Mobile Number", "رقم الموبايل") },
    { id: "email", private: true, icon: "mail", type: "email", label: bi("Email Address", "البريد الإلكتروني"), optional: true },
    { id: "nationality", icon: "globe", type: "country", label: bi("Nationality", "الجنسية") },
    { id: "idNumber", icon: "id", type: "text", label: bi("National ID / Iqama Number", "الرقم القومي / رقم الإقامة"), sensitive: true, ltr: true, maxLength: 20, check: idNumberCheck },
    { id: "dob", icon: "calendar", type: "date", label: bi("Date of Birth", "تاريخ الميلاد"), sensitive: true, check: inThePast },
    gender(),
  ] as FieldDef[],
  address: [
    { id: "country", type: "country", label: bi("Country", "الدولة") },
    { id: "city", icon: "building", type: "combo", label: bi("City", "المدينة"), options: cityChoices(item.country ?? "") },
    { id: "address", private: true, type: "text", icon: "pin", label: bi("Full Address", "العنوان بالكامل"), wide: true, maxLength: 300 },
  ] as FieldDef[],
  licence: licenceFields("lic", "licenceExpiry"),
});
const driverFileDefs = (egypt: boolean): FieldDef[] => [
  { id: "idFile", type: "file", tile: true, icon: "id", label: bi("ID Card", "بطاقة الهوية"), sensitive: true },
  { id: "licenceFile", type: "file", tile: true, icon: "id", label: bi("Driving License", "رخصة القيادة"), sensitive: true },
  { id: "authorizationFile", type: "file", tile: true, icon: "document", label: bi("Authorization Letter from the Owner", "خطاب تفويض من المالك"), sensitive: true },
  { id: "medicalFile", type: "file", tile: true, icon: "shield", label: bi("Driver Medical Certificate", "الشهادة الطبية للسائق"), sensitive: true, optional: true },
  { id: "experienceFile", type: "file", tile: true, icon: "shield", label: bi("Driver Experience Proof", "إثبات خبرة السائق"), optional: true },
  ...(egypt ? [recordField("recordFile")] : []),
];
/** The other driver exists only while "Assign another driver" is chosen; switching back leaves the answers aside without checking them. */
const driversList = (v: Values, filesOnly = false): ListDef[] => (assignsDriver(v) ? [{
  key: "drivers", title: bi("Driver", "السائق"), itemName: bi("Driver", "السائق"), addLabel: bi("Add Driver", "إضافة سائق"), min: 1, max: 1,
  fields: (item) => {
    const groups = driverGroups(item);
    return filesOnly ? driverFileDefs(isEgypt(v)) : [groups.photo, ...groups.person, ...groups.address, ...groups.licence];
  },
}] : []);
const assignedDriver = (data: FlowData): Item | undefined => (assignsDriver(data.values) ? (data.lists.drivers ?? [])[0] : undefined);

/** Owner documents, by group. */
const ownerDocs = (v: Values): FieldDef[] => [
  { id: "idFile", type: "file", tile: true, icon: "id", label: bi("ID / Iqama (Front)", "الهوية / الإقامة (الوجه)"), sensitive: true },
  ...(v.idType === "passport" ? [] : [{ id: "idBackFile", type: "file", tile: true, icon: "id", label: bi("ID / Iqama (Back)", "الهوية / الإقامة (الظهر)"), sensitive: true } as FieldDef]),
  { id: "medicalFile", type: "file", tile: true, icon: "shield", label: bi("Medical Fitness Certificate", "شهادة اللياقة الطبية"), sensitive: true, optional: true },
  ...(ownerDrives(v) ? [{ id: "licenceFile", type: "file", tile: true, icon: "id", label: bi("Driving License", "رخصة القيادة"), sensitive: true } as FieldDef] : []),
  ...(isEgypt(v) ? [recordField("recordFile")] : []),
];
const vehicleDocs = (): FieldDef[] => [
  { id: "vehicleLicence", type: "file", tile: true, icon: "document", label: bi("Vehicle Registration (Istimara)", "رخصة السيارة (استمارة)"), sensitive: true },
  { id: "insurance", type: "file", tile: true, icon: "shield", label: bi("Vehicle Insurance", "تأمين السيارة"), sensitive: true },
  { id: "insuranceProof", type: "file", tile: true, icon: "document", label: bi("Insurance Validity Proof", "إثبات سريان التأمين"), sensitive: true, optional: true },
];

/** The five steps of the individual owner: owner, vehicle, driver, documents, review. */
export function individualSteps(): StepDef[] {
  return [
    { title: bi("Owner Details", "بيانات المالك"), icon: "userOutline", blurb: bi("Your personal information", "بياناتك الشخصية"), description: bi("Please provide your personal information as the vehicle owner.", "أدخل بياناتك الشخصية كمالك للسيارة."),
      groups: [
        { key: "person", items: ["photo", "fullName", "mobile", "email", "nationality", "idType", "idNumber", "dob", "gender", "country", "city", "address"] },
        { key: "bank", title: bi("Bank Account", "الحساب البنكي"), icon: "wallet", items: ["bankNote", "accountHolder", "bankName", "accountNumber", "iban", "accountCurrency"] },
      ],
      fields: (v) => [
        { id: "photo", type: "file", round: true, accept: "images", sensitive: true, label: bi("Profile Photo", "الصورة الشخصية") },
        { id: "fullName", private: true, icon: "userOutline", type: "text", label: bi("Full Name", "الاسم الكامل"), autoComplete: "name" },
        { id: "mobile", private: true, icon: "phone", type: "phone", label: bi("Mobile Number", "رقم الموبايل") },
        { id: "email", private: true, icon: "mail", type: "email", label: bi("Email Address", "البريد الإلكتروني"), autoComplete: "email" },
        { id: "nationality", icon: "globe", type: "country", label: bi("Nationality", "الجنسية") },
        { id: "idType", type: "radio", label: bi("ID Type", "نوع الهوية"), options: options(["national_id", "National ID", "بطاقة الرقم القومي"], ["passport", "Passport", "جواز السفر"]) },
        { id: "idNumber", icon: "id", type: "text", label: bi("National ID / Iqama Number", "الرقم القومي / رقم الإقامة"), sensitive: true, ltr: true, maxLength: 20, check: idNumberCheck },
        { id: "dob", icon: "calendar", type: "date", label: bi("Date of Birth", "تاريخ الميلاد"), sensitive: true, check: inThePast },
        gender(),
        { id: "country", type: "country", label: bi("Country", "الدولة") },
        { id: "city", icon: "building", type: "combo", label: bi("City", "المدينة"), options: cityChoices(v.country ?? "") },
        { id: "address", private: true, type: "textarea", label: bi("Full Address", "العنوان بالكامل"), wide: true, maxLength: 300 },
        ...bankFields("The bank account must be in the owner's name.", "يجب أن يكون الحساب البنكي باسم المالك."),
      ] },
    { title: bi("Vehicle Details", "بيانات السيارة"), icon: "car", blurb: bi("Add your vehicle", "أضف سيارتك"), description: bi("Provide your vehicle information, specifications and photos.", "أدخل بيانات السيارة ومواصفاتها وصورها."),
      groups: [
        { key: "basic", title: bi("Basic Information", "المعلومات الأساسية"), icon: "car", items: ["brand", "model", "year", "category", "color", "seats", "transmission", "fuel"] },
        { key: "registration", title: bi("Registration & Insurance", "الترخيص والتأمين"), icon: "shield", items: ["plate", "registrationType", "registrationNumber", "registrationExpiry", "insuranceCompany", "policyNumber", "insuranceExpiry"] },
        { key: "details", title: bi("Specifications", "المواصفات"), icon: "gear", items: ["vin", "doors", "luggage", "odometer", "condition", "description"] },
        { key: "images", title: bi("Vehicle Photos", "صور السيارة"), icon: "camera", note: bi("JPG or PNG, up to 10 MB each. Front, back, left and right are required; the interior is optional.", "JPG أو PNG حتى 10 ميجابايت لكل صورة. الأمام والخلف واليمين واليسار مطلوبة، والداخل اختياري."), items: photoIds },
      ],
      fields: (v) => ownerVehicleDefs(v).all },
    { title: bi("Driver Details", "بيانات السائق"), icon: "wheel", blurb: bi("Who will drive the vehicle", "من سيقود السيارة"), description: bi("Provide the driver information for this vehicle.", "أدخل بيانات السائق لهذه السيارة."),
      fields: (v) => [
        { id: "drives", type: "radio", label: bi("Driver Type", "نوع السائق"), options: options(["yes", "I will drive the vehicle myself", "سأقود السيارة بنفسي"], ["no", "Assign another driver", "تعيين سائق آخر"]) },
        ...(ownerDrives(v) ? ownLicence() : []),
      ],
      lists: (v) => driversList(v),
      body: ({ data, errors, go, binding }) => <DriverStep data={data} errors={errors} go={go} binding={binding} />,
    },
    { title: bi("Documents", "المستندات"), icon: "document", blurb: bi("Upload the required documents", "ارفع المستندات المطلوبة"), description: bi("Upload the required documents to verify your identity, vehicle and driving eligibility.", "ارفع المستندات المطلوبة للتحقق من هويتك وسيارتك وأهلية القيادة."),
      fields: (v) => [...ownerDocs(v), ...vehicleDocs()],
      lists: (v) => driversList(v, true),
      body: ({ data, errors }) => <DocumentsStep data={data} errors={errors} />,
    },
    { title: bi("Review & Submit", "المراجعة والإرسال"), icon: "clipboard", blurb: bi("Review and submit", "راجع وأرسل"), description: bi("Review your information below before submitting your registration.", "راجع بياناتك أدناه قبل إرسال تسجيلك."),
      fields: () => [
        { id: "acceptAccuracy", type: "checkbox", label: bi("I confirm that the owner, driver and vehicle information, photos and documents are accurate and complete.", "أؤكد صحة وكمال بيانات المالك والسائق والسيارة وصورها ومستنداتها.") },
        { id: "acceptTerms", type: "checkbox", label: bi("I accept the Terms & Conditions and the Privacy Policy of Royal Vacation.", "أوافق على الشروط والأحكام وسياسة الخصوصية لرويال فاكيشن.") },
        { id: "acceptLegal", type: "checkbox", label: bi("I declare that I, as the vehicle owner, bear full legal responsibility for any violations related to the listed vehicle.", "أقر بأنني، بصفتي مالك السيارة، أتحمل المسؤولية القانونية الكاملة عن أي مخالفات متعلقة بالسيارة المعروضة.") },
      ],
      body: ({ data, errors, go, binding }) => <ReviewStep data={data} errors={errors} go={go} binding={binding} steps={individualSteps()} />,
    },
  ];
}

/* ---------- Step 3: driver ---------- */
function DriverStep({ data, errors, go, binding }: { data: FlowData; errors: Record<string, string>; go: (step: number) => void; binding: Binding }) {
  const { t, locale } = useLocale();
  const language = locale === "ar" ? "ar" : "en";
  const v = data.values;
  const self = ownerDrives(v);
  const other = assignsDriver(v);
  const driver = assignedDriver(data);
  // The assigned driver is a single record: it exists as soon as that choice is made, also after a reload.
  useEffect(() => { if (other && !(data.lists.drivers ?? []).length) partner.addItem("owner", "drivers", { id: crypto.randomUUID().slice(0, 8) }); }, [other, data.lists.drivers]);
  const choose = (value: "yes" | "no") => partner.setValue("owner", "drives", value);
  const modes: { value: "yes" | "no"; icon: IconName; title: string; text: string }[] = [
    { value: "yes", icon: "userOutline", title: t("I will drive the vehicle myself", "سأقود السيارة بنفسي"), text: t("(The owner is the driver)", "(المالك هو السائق)") },
    { value: "no", icon: "users", title: t("Assign another driver", "تعيين سائق آخر"), text: t("(Add a different driver for this vehicle)", "(أضف سائقًا آخر لهذه السيارة)") },
  ];
  const mobile = `${v.mobileDial || "+20"} ${v.mobile ?? ""}`;
  const ownerRows: Row[] = [
    [t("Full Name", "الاسم الكامل"), v.fullName], [t("Mobile Number", "رقم الموبايل"), mobile, "ltr"], [t("Email Address", "البريد الإلكتروني"), v.email, "ltr"],
    [t("Nationality", "الجنسية"), countryName(v.nationality ?? "", language)], [t("National ID / Iqama Number", "الرقم القومي / رقم الإقامة"), mask(v.idNumber), "ltr"], [t("Date of Birth", "تاريخ الميلاد"), v.dob, "ltr"],
    [t("Gender", "النوع"), v.gender === "female" ? t("Female", "أنثى") : v.gender === "male" ? t("Male", "ذكر") : ""], [t("Address", "العنوان"), [v.address, v.city, countryName(v.country ?? "", language)].filter(Boolean).join(t(", ", "، "))],
  ];
  const itemB = driver ? itemBinding("owner", "drivers", driver, data.files) : null;
  const groups = driver ? driverGroups(driver) : null;
  const grid = (defs: FieldDef[], b: Binding) => <div className={styles.fields}>{defs.map((field) => <FieldView key={field.id} field={field} binding={b} error={errors[b.key(field.id)]} />)}</div>;
  return (
    <div className={styles.stack}>
      <fieldset className={styles.modes} aria-describedby={errors.drives ? "ob-drives-error" : undefined}>
        <legend>{t("Driver Type", "نوع السائق")}<span className={styles.star} aria-hidden="true"> *</span></legend>
        {modes.map((item, index) => (
          <label key={item.value} className={styles.modeCard} data-checked={v.drives === item.value || undefined}>
            <input type="radio" name="driver-mode" id={index === 0 ? domId("drives") : undefined} checked={v.drives === item.value} onChange={() => choose(item.value)} />
            <span className={styles.radioMark} aria-hidden="true" /><Icon name={item.icon} aria-hidden="true" /><span><strong>{item.title}</strong><small>{item.text}</small></span>
          </label>
        ))}
      </fieldset>
      {errors.drives && <p id="ob-drives-error" className={styles.error} role="alert">{errors.drives}</p>}
      {self && (
        <div data-driver-mode="self" className={styles.stack}>
          <p className={styles.infoBar}><Icon name="info" aria-hidden="true" /><span>{t("Your personal information from Owner Details is used as the driver's information.", "تُستخدم بياناتك الشخصية من بيانات المالك كبيانات للسائق.")}</span>
            <button type="button" className={styles.linkButton} onClick={() => go(1)}><Icon name="pencil" aria-hidden="true" />{t("Edit Owner Details", "تعديل بيانات المالك")}</button></p>
          <section className={styles.section} data-group="owner-as-driver">
            <h3>{t("Driver Information", "بيانات السائق")} <span className={styles.chip}>{t("From Owner Details", "من بيانات المالك")}</span></h3>
            <div className={styles.inherited}>{data.files.photo?.[0] && <img src={data.files.photo[0].url} alt="" width={112} height={112} />}<Rows rows={ownerRows} /></div>
          </section>
          <section className={styles.section} data-group="licence">
            <h3>{t("Driving License & Experience", "رخصة القيادة والخبرة")}</h3>
            {grid(ownLicence(), binding)}
          </section>
        </div>
      )}
      {other && groups && itemB && driver && (
        <div data-driver-mode="other" className={styles.stack} data-list="drivers">
          <section className={styles.section} data-group="driver-info" role="group" aria-label={t("Driver", "السائق")} data-list-item>
            <h3>{t("Driver Information", "بيانات السائق")}</h3>
            <FieldView field={groups.photo} binding={itemB} error={errors[itemB.key("photo")]} />
            {grid(groups.person, itemB)}
          </section>
          <section className={styles.section} data-group="driver-address"><h3>{t("Address", "العنوان")}</h3>{grid(groups.address, itemB)}</section>
          <section className={styles.section} data-group="licence"><h3>{t("Driving License & Experience", "رخصة القيادة والخبرة")}</h3>{grid(groups.licence, itemB)}</section>
        </div>
      )}
      {errors.drivers && <p className={styles.error} role="alert">{errors.drivers}</p>}
    </div>
  );
}

/* ---------- Step 4: documents ---------- */
function DocumentsStep({ data, errors }: { data: FlowData; errors: Record<string, string> }) {
  const { t } = useLocale();
  const v = data.values;
  const binding = flowBinding("owner", v, data.files);
  const driver = assignedDriver(data);
  const owner = ownerDocs(v);
  const vehicle = vehicleDocs();
  const tiles = (list: FieldDef[], b: Binding) => <div className={styles.tileGrid}>{list.map((field) => <FieldView key={field.id} field={field} binding={b} error={errors[b.key(field.id)]} />)}</div>;
  const count = (list: FieldDef[], b: Binding) => ({ have: list.filter((field) => !field.optional && b.files(field.id).length > 0).length, need: list.filter((field) => !field.optional).length });
  const driverB = driver ? itemBinding("owner", "drivers", driver, data.files) : null;
  const driverDocs = driver ? driverFileDefs(isEgypt(v)) : [];
  const summary: SummaryGroup[] = [
    { label: t("Owner Documents", "مستندات المالك"), ...count(owner, binding) },
    { label: t("Vehicle Documents", "مستندات السيارة"), ...count(vehicle, binding) },
    ...(driverB ? [{ label: t("Driver Documents", "مستندات السائق"), ...count(driverDocs, driverB) }] : []),
  ];
  return (
    <div className={styles.docsLayout}>
      <div className={styles.stack}>
        <section className={styles.section} data-group="owner-docs"><h3><Icon name="userOutline" aria-hidden="true" />{t("Owner Documents", "مستندات المالك")}</h3>{tiles(owner, binding)}</section>
        <section className={styles.section} data-group="vehicle-docs"><h3><Icon name="car" aria-hidden="true" />{t("Vehicle Documents", "مستندات السيارة")}</h3>{tiles(vehicle, binding)}</section>
        <section className={styles.section} data-group="driver-docs" data-driver-docs={driver?.id}>
          <h3><Icon name="wheel" aria-hidden="true" />{t("Driver Documents", "مستندات السائق")} <span className={styles.chip}>{driver ? t("Required for the assigned driver", "مطلوبة للسائق المعيّن") : t("Required only if you assign another driver", "مطلوبة فقط عند تعيين سائق آخر")}</span></h3>
          {driverB ? tiles(driverDocs, driverB) : <p className={styles.sectionNote}>{ownerDrives(v) ? t("You are the driver: your ID and driving license above are used. Nothing more to upload here.", "أنت السائق: تُستخدم هويتك ورخصة قيادتك أعلاه. لا يلزم رفع شيء هنا.") : t("Choose “Assign another driver” in the previous step to upload their documents.", "اختر «تعيين سائق آخر» في الخطوة السابقة لرفع مستنداته.")}</p>}
        </section>
      </div>
      <aside className={styles.requirements} aria-label={t("Upload requirements", "متطلبات الرفع")}>
        <h3><Icon name="info" aria-hidden="true" />{t("Upload Requirements", "متطلبات الرفع")}</h3>
        <ul className={styles.checks}>
          <li><Icon name="check" aria-hidden="true" />{t("Files must be clear and readable.", "يجب أن تكون الملفات واضحة ومقروءة.")}</li>
          <li><Icon name="check" aria-hidden="true" />{t("Allowed formats: JPG, PNG, PDF.", "الصيغ المسموحة: JPG وPNG وPDF.")}</li>
          <li><Icon name="check" aria-hidden="true" />{t("Maximum file size: 10 MB per file.", "الحد الأقصى لحجم الملف: 10 ميجابايت.")}</li>
          <li><Icon name="check" aria-hidden="true" />{t("All mandatory documents (*) are required for submission.", "جميع المستندات الإلزامية (*) مطلوبة للإرسال.")}</li>
        </ul>
        <UploadSummary groups={summary} />
      </aside>
    </div>
  );
}

/* ---------- Step 5: review ---------- */
function ReviewStep({ data, errors, go, binding, steps }: { data: FlowData; errors: Record<string, string>; go: (step: number) => void; binding: Binding; steps: StepDef[] }) {
  const { t, locale } = useLocale();
  const language = locale === "ar" ? "ar" : "en";
  const v = data.values;
  const driver = assignedDriver(data);
  const pick = (set: { value: string; label: { en: string; ar: string } }[], value?: string) => { const found = set.find((option) => option.value === value); return found ? t(found.label.en, found.label.ar) : value ?? ""; };
  const vehicleDefs = ownerVehicleDefs(v);
  const label = (id: string, value?: string) => { const found = vehicleDefs.all.find((field) => field.id === id)?.options?.find((option) => option.value === value); return found ? t(found.label.en, found.label.ar) : value; };
  const owner: Row[] = [[t("Full Name", "الاسم الكامل"), v.fullName], [t("Mobile", "الموبايل"), `${v.mobileDial || "+20"} ${v.mobile ?? ""}`, "ltr"], [t("Email", "البريد"), v.email, "ltr"], [t("ID / Iqama", "الهوية / الإقامة"), mask(v.idNumber), "ltr"], [t("Nationality", "الجنسية"), countryName(v.nationality ?? "", language)]];
  const driverRows: Row[] = driver
    ? [[t("Driver Type", "نوع السائق"), t("Another driver", "سائق آخر")], [t("Full Name", "الاسم الكامل"), driver.name], [t("Mobile", "الموبايل"), `${driver.phoneDial || "+20"} ${driver.phone ?? ""}`, "ltr"], [t("License No.", "رقم الرخصة"), mask(driver.licNumber), "ltr"], [t("License Type", "نوع الرخصة"), pick(licenceChoices, driver.licType)], [t("Issue Date", "تاريخ الإصدار"), driver.licIssue, "ltr"], [t("Expiry Date", "تاريخ الانتهاء"), driver.licenceExpiry, "ltr"], [t("Driving Experience", "الخبرة"), pick(experienceChoices, driver.licExperience)]]
    : [[t("Driver Type", "نوع السائق"), t("Owner (I will drive the vehicle myself)", "المالك (سأقود السيارة بنفسي)")], [t("License No.", "رقم الرخصة"), mask(v.ownLicNumber), "ltr"], [t("License Type", "نوع الرخصة"), pick(licenceChoices, v.ownLicType)], [t("Issue Date", "تاريخ الإصدار"), v.ownLicIssue, "ltr"], [t("Expiry Date", "تاريخ الانتهاء"), v.licenceExpiry, "ltr"], [t("Driving Experience", "الخبرة"), pick(experienceChoices, v.ownLicExperience)]];
  const vehicle: Row[] = [[t("Make", "الماركة"), v.brand], [t("Model", "الموديل"), v.model], [t("Year", "السنة"), v.year], [t("Color", "اللون"), label("color", v.color)], [t("Category", "الفئة"), pick(categories, v.category)], [t("Passengers", "الركاب"), v.seats], [t("Luggage", "الحقائب"), v.luggage], [t("Transmission", "ناقل الحركة"), label("transmission", v.transmission)], [t("Fuel Type", "نوع الوقود"), label("fuel", v.fuel)]];
  const front = data.files.photoFront?.[0];
  const driverB = driver ? itemBinding("owner", "drivers", driver, data.files) : null;
  const docRows: [string, number][] = [
    ...ownerDocs(v).map((field): [string, number] => [t(field.label.en, field.label.ar), data.files[field.id]?.length ?? 0]),
    ...vehicleDocs().map((field): [string, number] => [t(field.label.en, field.label.ar), data.files[field.id]?.length ?? 0]),
    ...(driverB ? driverFileDefs(isEgypt(v)).map((field): [string, number] => [`${t("Driver", "السائق")}: ${t(field.label.en, field.label.ar)}`, driverB.files(field.id).length]) : []),
  ].filter(([, count]) => count > 0);
  const fileCount = Object.values(data.files).reduce((sum, list) => sum + list.length, 0);
  return (
    <>
      <div className={styles.reviewGrid}>
        <ReviewCard icon="userOutline" title={t("Owner Details", "بيانات المالك")} onEdit={() => go(1)} step="1"><div className={styles.reviewMedia}>{data.files.photo?.[0] && <img src={data.files.photo[0].url} alt="" width={96} height={96} />}<Rows rows={owner} /></div></ReviewCard>
        <ReviewCard icon="wheel" title={t("Driver Details", "بيانات السائق")} onEdit={() => go(3)} step="3"><div className={styles.reviewMedia}>{driverB?.files("photo")[0] ? <img src={driverB.files("photo")[0].url} alt="" width={96} height={96} /> : !driver && data.files.photo?.[0] && <img src={data.files.photo[0].url} alt="" width={96} height={96} />}<Rows rows={driverRows} /></div></ReviewCard>
        <ReviewCard icon="car" title={t("Vehicle Details", "بيانات السيارة")} onEdit={() => go(2)} step="2"><div className={styles.reviewMedia}>{front && <img className={styles.reviewCar} src={front.url} alt="" width={160} height={110} />}<Rows rows={vehicle} /></div></ReviewCard>
        <ReviewCard icon="document" title={t("Documents", "المستندات")} onEdit={() => go(4)} step="4">
          <ul className={styles.docList}>{docRows.map(([name, count]) => <li key={name} data-done=""><Icon name="check" aria-hidden="true" /><span>{name}</span><small>{t(`${count} file`, `${count} ملف`)}</small></li>)}</ul>
          <p className={styles.sectionNote} data-count="documents">{t(`${fileCount} file(s) uploaded`, `تم رفع ${fileCount} ملف`)}</p>
        </ReviewCard>
      </div>
      <details className={styles.allDetails}><summary>{t("All entered details", "كل البيانات المدخلة")}</summary><ReviewSections steps={steps.slice(0, -1).filter((step) => step.fields)} data={data} onEdit={go} /></details>
      <div className={styles.declarations}>{steps[4].fields?.(v).map((field) => <FieldView key={field.id} field={field} binding={binding} error={errors[field.id]} />)}</div>
    </>
  );
}

export function OwnerRegistration() {
  const { t, locale } = useLocale();
  const { owner, applications } = usePartner();
  const steps = individualSteps();
  const application = applications.find((item) => item.id === owner.submittedId);
  return (
    <OwnerWizard flow="owner" kind="owner" steps={steps} submitLabel={t("Submit Registration", "إرسال التسجيل")} submitted={<SubmittedView application={application} flow="owner" />}
      onSubmit={(data): Application | null => {
        const v = data.values;
        const language = locale === "ar" ? "ar" : "en";
        const files = Object.values(data.files).reduce((sum, list) => sum + list.length, 0);
        return {
          id: newApplicationId(), partner: "owner", title: `${v.brand} ${v.model} ${v.year}`, submittedAt: new Date().toISOString(), vehicles: 1, drivers: 1, documents: files,
          facts: [
            { label: bi("Vehicle category", "فئة السيارة"), value: categories.find((item) => item.value === v.category)?.label[language] ?? "" },
            { label: bi("City", "المدينة"), value: v.city ?? "" },
            { label: bi("Driver", "السائق"), value: ownerDrives(v) ? (language === "ar" ? "المالك" : "Owner") : (language === "ar" ? "سائق آخر" : "Another driver") },
          ],
        };
      }} />
  );
}
