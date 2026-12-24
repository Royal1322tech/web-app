import { useEffect } from "react";
import { Icon, type IconName } from "@/components/ui/icon";
import { useLocale } from "@/features/localization/locale-provider";
import { bankFields } from "./agency";
import { cityChoices, countryName, options } from "./data";
import { deferredIds, withoutDeferred } from "./deferred";
import { emergencyFields, gender, languageChoices, licenceChoices, licenceFields } from "./driver-fields";
import { domId, FieldView, itemBinding, flowBinding, type Binding } from "./fields";
import { OwnerWizard } from "./owner-design";
import { SubmittedView } from "./onboarding/result";
import { mask, ReviewCard, Rows, type Row } from "./onboarding/review";
import { UploadSummary, type SummaryGroup } from "./onboarding/upload";
import { documentFields, isRequired, ownerDriverReused, photoVisible } from "./server/documents";
import { submit, useServer } from "./server/flow";
import { applicationRecord, closedFor, failedFiles, syncOwner, waitForUploads } from "./server/sync";
import { uploadRules } from "./validate";
import styles from "./onboarding/onboarding.module.css";
import { assignsDriver, idNumberCheck, inThePast, isEgypt, notExpired, ownerDrives } from "./rules";
import { localIssue } from "@/features/transportation-api/issues";
import { partner, usePartner } from "./store";
import { bi, type FieldDef, type FlowData, type Item, type ListDef, type StepDef, type Values } from "./types";
import { categories, ownerVehicleDefs, photoIds } from "./vehicle";
import { ReviewSections } from "./wizard";

export { isEgypt, notExpired, ownerDrives };
const ownLicence = () => licenceFields("ownLic", "licenceExpiry");
const ownEmergency = () => emergencyFields("ownLic");

/** The assigned driver's own answers (one item of the "drivers" list). */
export const driverGroups = (item: Values) => ({
  photo: { id: "photo", type: "file", round: true, accept: "images", sensitive: true, optional: !isRequired("driver", "profile_photo"), label: bi("Driver Photo", "صورة السائق") } as FieldDef,
  person: [
    { id: "name", private: true, icon: "userOutline", type: "text", label: bi("Full Name", "الاسم الكامل"), autoComplete: "off" },
    { id: "phone", private: true, icon: "phone", type: "phone", label: bi("Mobile Number", "رقم الموبايل") },
    { id: "email", private: true, icon: "mail", type: "email", label: bi("Email Address", "البريد الإلكتروني"), optional: true },
    { id: "nationality", icon: "globe", type: "country", label: bi("Nationality", "الجنسية") },
    { id: "idType", type: "radio", label: bi("ID Type", "نوع الهوية"), options: options(["national_id", "National ID", "بطاقة الرقم القومي"], ["passport", "Passport", "جواز السفر"]) },
    { id: "idNumber", icon: "id", type: "text", label: bi("ID / Passport Number", "رقم الهوية / جواز السفر"), sensitive: true, ltr: true, maxLength: 20, check: idNumberCheck },
    { id: "dob", icon: "calendar", type: "date", label: bi("Date of Birth", "تاريخ الميلاد"), sensitive: true, check: inThePast },
    gender(),
  ] as FieldDef[],
  address: withoutDeferred([
    { id: "country", type: "country", label: bi("Country", "الدولة") },
    { id: "city", icon: "building", type: "combo", label: bi("City", "المدينة"), options: cityChoices(item.country ?? "") },
    { id: "address", private: true, type: "text", icon: "pin", label: bi("Full Address", "العنوان بالكامل"), wide: true, maxLength: 300 },
  ], deferredIds.ownerDriver),
  licence: licenceFields("lic", "licenceExpiry"),
  emergency: emergencyFields("lic"),
});
const driverFileDefs = (): FieldDef[] => documentFields("driver");
/** The other driver exists only while "Assign another driver" is chosen; switching back leaves the answers aside without checking them. */
const driversList = (v: Values, filesOnly = false): ListDef[] => (assignsDriver(v) ? [{
  key: "drivers", title: bi("Driver", "السائق"), itemName: bi("Driver", "السائق"), addLabel: bi("Add Driver", "إضافة سائق"), min: 1, max: 1,
  fields: (item) => {
    const groups = driverGroups(item);
    return filesOnly ? driverFileDefs() : [...(photoVisible("driver", "profile_photo") ? [groups.photo] : []), ...groups.person, ...groups.address, ...groups.licence, ...groups.emergency];
  },
}] : []);
const assignedDriver = (data: FlowData): Item | undefined => (assignsDriver(data.values) ? (data.lists.drivers ?? [])[0] : undefined);

/** Owner documents, by group: exactly the ones the server asks for this country. */
const ownerDocs = (): FieldDef[] => documentFields("partner");
/** The owner who drives gives the driver documents the owner documents do not already cover. */
const ownerDriverDocs = (v: Values): FieldDef[] => (ownerDrives(v) ? documentFields("driver", ownerDriverReused(), true) : []);
const vehicleDocs = (): FieldDef[] => documentFields("vehicle");

/** The five steps of the individual owner: owner, vehicle, driver, documents, review. */
export function individualSteps(): StepDef[] {
  return [
    { title: bi("Owner Details", "بيانات المالك"), icon: "userOutline", blurb: bi("Your personal information", "بياناتك الشخصية"), description: bi("Please provide your personal information as the vehicle owner.", "أدخل بياناتك الشخصية كمالك للسيارة."),
      groups: [
        { key: "person", items: ["photo", "fullName", "mobile", "email", "nationality", "idType", "idNumber", "dob", "gender", "country", "region", "city", "address"] },
        { key: "bank", title: bi("Bank Account", "الحساب البنكي"), icon: "wallet", items: ["bankNote", "accountHolder", "bankName", "accountNumber", "iban", "accountCurrency"] },
      ],
      fields: (v) => withoutDeferred([
        ...(photoVisible("partner", "profile_photo") ? [{ id: "photo", type: "file", round: true, accept: "images", sensitive: true, optional: !isRequired("partner", "profile_photo"), label: bi("Profile Photo", "الصورة الشخصية") } as FieldDef] : []),
        { id: "fullName", private: true, icon: "userOutline", type: "text", label: bi("Full Name", "الاسم الكامل"), autoComplete: "name" },
        { id: "mobile", private: true, icon: "phone", type: "phone", label: bi("Mobile Number", "رقم الموبايل") },
        { id: "email", private: true, icon: "mail", type: "email", label: bi("Email Address", "البريد الإلكتروني"), autoComplete: "email" },
        { id: "nationality", icon: "globe", type: "country", label: bi("Nationality", "الجنسية") },
        { id: "idType", type: "radio", label: bi("ID Type", "نوع الهوية"), options: options(["national_id", "National ID", "بطاقة الرقم القومي"], ["passport", "Passport", "جواز السفر"]) },
        { id: "idNumber", icon: "id", type: "text", label: bi("National ID / Iqama Number", "الرقم القومي / رقم الإقامة"), sensitive: true, ltr: true, maxLength: 20, check: idNumberCheck },
        { id: "dob", icon: "calendar", type: "date", label: bi("Date of Birth", "تاريخ الميلاد"), sensitive: true, check: inThePast },
        gender(),
        { id: "country", type: "country", label: bi("Country", "الدولة") },
        { id: "region", icon: "pin", type: "text", label: bi("Region / Governorate", "المحافظة / المنطقة"), maxLength: 80, autoComplete: "address-level1" },
        { id: "city", icon: "building", type: "combo", label: bi("City", "المدينة"), options: cityChoices(v.country ?? "") },
        { id: "address", private: true, type: "textarea", label: bi("Full Address", "العنوان بالكامل"), wide: true, maxLength: 300 },
        ...bankFields("The bank account must be in the owner's name.", "يجب أن يكون الحساب البنكي باسم المالك."),
      ], deferredIds.owner) },
    { title: bi("Vehicle Details", "بيانات السيارة"), icon: "car", blurb: bi("Add your vehicle", "أضف سيارتك"), description: bi("Provide your vehicle information, specifications and photos.", "أدخل بيانات السيارة ومواصفاتها وصورها."),
      groups: [
        { key: "basic", title: bi("Basic Information", "المعلومات الأساسية"), icon: "car", items: ["brand", "model", "year", "category", "color", "seats", "transmission", "fuel"] },
        { key: "registration", title: bi("Registration & Insurance", "الترخيص والتأمين"), icon: "shield", items: ["plate", "plateRegion", "ownership", "registrationType", "registrationNumber", "registrationExpiry", "insuranceCompany", "policyNumber", "insuranceExpiry"] },
        { key: "details", title: bi("Specifications", "المواصفات"), icon: "gear", items: ["vin", "doors", "luggage", "ac", "odometer", "condition", "description", "accessibility"] },
        { key: "images", title: bi("Vehicle Photos", "صور السيارة"), icon: "camera", note: bi("Clear photos of the vehicle. The photos marked * are required.", "صور واضحة للسيارة. الصور المعلّمة بعلامة * مطلوبة."), items: photoIds },
      ],
      fields: (v) => ownerVehicleDefs(v).all },
    { title: bi("Driver Details", "بيانات السائق"), icon: "wheel", blurb: bi("Who will drive the vehicle", "من سيقود السيارة"), description: bi("Provide the driver information for this vehicle.", "أدخل بيانات السائق لهذه السيارة."),
      fields: (v) => [
        { id: "drives", type: "radio", label: bi("Driver Type", "نوع السائق"), options: options(["yes", "I will drive the vehicle myself", "سأقود السيارة بنفسي"], ["no", "Assign another driver", "تعيين سائق آخر"]) },
        ...(ownerDrives(v) ? [...ownLicence(), ...ownEmergency()] : []),
      ],
      lists: (v) => driversList(v),
      body: ({ data, errors, go, binding }) => <DriverStep data={data} errors={errors} go={go} binding={binding} />,
    },
    { title: bi("Documents", "المستندات"), icon: "document", blurb: bi("Upload the required documents", "ارفع المستندات المطلوبة"), description: bi("Upload the required documents to verify your identity, vehicle and driving eligibility.", "ارفع المستندات المطلوبة للتحقق من هويتك وسيارتك وأهلية القيادة."),
      fields: (v) => [...ownerDocs(), ...ownerDriverDocs(v), ...vehicleDocs()],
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
  // Once a driver is saved with the application, the driver choice cannot be switched from here.
  const server = useServer("owner");
  const locked = Object.keys(server.ids).some((key) => key.startsWith("driver:"));
  const choose = (value: "yes" | "no") => { if (!locked) partner.setValue("owner", "drives", value); };
  const modes: { value: "yes" | "no"; icon: IconName; title: string; text: string }[] = [
    { value: "yes", icon: "userOutline", title: t("I will drive the vehicle myself", "سأقود السيارة بنفسي"), text: t("(The owner is the driver)", "(المالك هو السائق)") },
    { value: "no", icon: "users", title: t("Assign another driver", "تعيين سائق آخر"), text: t("(Add a different driver for this vehicle)", "(أضف سائقًا آخر لهذه السيارة)") },
  ];
  const mobile = `${v.mobileDial || "+20"} ${v.mobile ?? ""}`;
  const ownerRows: Row[] = [
    [t("Full Name", "الاسم الكامل"), v.fullName], [t("Mobile Number", "رقم الموبايل"), mobile, "ltr"], [t("Email Address", "البريد الإلكتروني"), v.email, "ltr"],
    [t("Nationality", "الجنسية"), countryName(v.nationality ?? "", language)], [t("National ID / Iqama Number", "الرقم القومي / رقم الإقامة"), mask(v.idNumber), "ltr"], [t("Date of Birth", "تاريخ الميلاد"), v.dob, "ltr"],
    [t("Address", "العنوان"), [v.address, v.city, v.region, countryName(v.country ?? "", language)].filter(Boolean).join(t(", ", "، "))],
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
            <input type="radio" name="driver-mode" id={index === 0 ? domId("drives") : undefined} checked={v.drives === item.value} disabled={locked && v.drives !== item.value} onChange={() => choose(item.value)} />
            <span className={styles.radioMark} aria-hidden="true" /><Icon name={item.icon} aria-hidden="true" /><span><strong>{item.title}</strong><small>{item.text}</small></span>
          </label>
        ))}
      </fieldset>
      {locked && <p className={styles.hint} role="note" data-driver-locked>{t("Your driver choice is saved with your application. You can still edit the driver's details.", "تم حفظ اختيار السائق مع طلبك. يمكنك تعديل بيانات السائق.")}</p>}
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
          <section className={styles.section} data-group="emergency">
            <h3>{t("Emergency Contact", "جهة اتصال للطوارئ")}</h3>
            {grid(ownEmergency(), binding)}
          </section>
        </div>
      )}
      {other && groups && itemB && driver && (
        <div data-driver-mode="other" className={styles.stack} data-list="drivers">
          <section className={styles.section} data-group="driver-info" role="group" aria-label={t("Driver", "السائق")} data-list-item>
            <h3>{t("Driver Information", "بيانات السائق")}</h3>
            {photoVisible("driver", "profile_photo") && <FieldView field={groups.photo} binding={itemB} error={errors[itemB.key("photo")]} />}
            {grid(groups.person, itemB)}
          </section>
          <section className={styles.section} data-group="driver-address"><h3>{t("Address", "العنوان")}</h3>{grid(groups.address, itemB)}</section>
          <section className={styles.section} data-group="licence"><h3>{t("Driving License & Experience", "رخصة القيادة والخبرة")}</h3>{grid(groups.licence, itemB)}</section>
          <section className={styles.section} data-group="emergency"><h3>{t("Emergency Contact", "جهة اتصال للطوارئ")}</h3>{grid(groups.emergency, itemB)}</section>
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
  const owner = ownerDocs();
  const vehicle = vehicleDocs();
  const ownDriver = ownerDriverDocs(v);
  const rules = uploadRules("documents");
  const tiles = (list: FieldDef[], b: Binding) => <div className={styles.tileGrid}>{list.map((field) => <FieldView key={field.id} field={field} binding={b} error={errors[b.key(field.id)]} />)}</div>;
  const count = (list: FieldDef[], b: Binding) => ({ have: list.filter((field) => !field.optional && b.files(field.id).length > 0).length, need: list.filter((field) => !field.optional).length });
  const driverB = driver ? itemBinding("owner", "drivers", driver, data.files) : null;
  const driverDocs = driver ? driverFileDefs() : [];
  const summary: SummaryGroup[] = [
    { label: t("Owner Documents", "مستندات المالك"), ...count(owner, binding) },
    { label: t("Vehicle Documents", "مستندات السيارة"), ...count(vehicle, binding) },
    ...(driverB ? [{ label: t("Driver Documents", "مستندات السائق"), ...count(driverDocs, driverB) }] : []),
    ...(ownDriver.length ? [{ label: t("Driver Documents", "مستندات السائق"), ...count(ownDriver, binding) }] : []),
  ];
  return (
    <div className={styles.docsLayout}>
      <div className={styles.stack}>
        <section className={styles.section} data-group="owner-docs"><h3><Icon name="userOutline" aria-hidden="true" />{t("Owner Documents", "مستندات المالك")}</h3>{tiles(owner, binding)}</section>
        <section className={styles.section} data-group="vehicle-docs"><h3><Icon name="car" aria-hidden="true" />{t("Vehicle Documents", "مستندات السيارة")}</h3>{tiles(vehicle, binding)}</section>
        <section className={styles.section} data-group="driver-docs" data-driver-docs={driver?.id}>
          <h3><Icon name="wheel" aria-hidden="true" />{t("Driver Documents", "مستندات السائق")} <span className={styles.chip}>{driver ? t("Required for the assigned driver", "مطلوبة للسائق المعيّن") : t("Required only if you assign another driver", "مطلوبة فقط عند تعيين سائق آخر")}</span></h3>
          {driverB ? tiles(driverDocs, driverB) : ownerDrives(v) ? (ownDriver.length ? tiles(ownDriver, binding) : <p className={styles.sectionNote}>{t("You are the driver: the documents you uploaded for the owner are used. Nothing more to upload here.", "أنت السائق: تُستخدم المستندات التي رفعتها للمالك. لا يلزم رفع شيء هنا.")}</p>) : <p className={styles.sectionNote}>{t("Choose “Assign another driver” in the previous step to upload their documents.", "اختر «تعيين سائق آخر» في الخطوة السابقة لرفع مستنداته.")}</p>}
        </section>
      </div>
      <aside className={styles.requirements} aria-label={t("Upload requirements", "متطلبات الرفع")}>
        <h3><Icon name="info" aria-hidden="true" />{t("Upload Requirements", "متطلبات الرفع")}</h3>
        <ul className={styles.checks}>
          <li><Icon name="check" aria-hidden="true" />{t("Files must be clear and readable.", "يجب أن تكون الملفات واضحة ومقروءة.")}</li>
          <li><Icon name="check" aria-hidden="true" />{t(`Allowed formats: ${rules.formats}.`, `الصيغ المسموحة: ${rules.formats}.`)}</li>
          <li><Icon name="check" aria-hidden="true" />{t(`Maximum file size: ${rules.size} MB per file.`, `الحد الأقصى لحجم الملف: ${rules.size} ميجابايت.`)}</li>
          <li><Icon name="check" aria-hidden="true" />{t("Documents with an expiry date need that date before they are uploaded.", "المستندات التي لها تاريخ انتهاء تحتاج إلى هذا التاريخ قبل رفعها.")}</li>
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
  const years = (value?: string) => (value ? t(`${value} years`, `${value} سنة`) : "");
  const spoken = (value?: string) => (value ?? "").split(",").filter(Boolean).map((code) => pick(languageChoices, code)).join(t(", ", "، "));
  const driverRows: Row[] = driver
    ? [[t("Driver Type", "نوع السائق"), t("Another driver", "سائق آخر")], [t("Full Name", "الاسم الكامل"), driver.name], [t("Mobile", "الموبايل"), `${driver.phoneDial || "+20"} ${driver.phone ?? ""}`, "ltr"], [t("License No.", "رقم الرخصة"), mask(driver.licNumber), "ltr"], [t("License Type", "نوع الرخصة"), pick(licenceChoices, driver.licType)], [t("Issue Date", "تاريخ الإصدار"), driver.licIssue, "ltr"], [t("Expiry Date", "تاريخ الانتهاء"), driver.licenceExpiry, "ltr"], [t("Driving Experience", "الخبرة"), years(driver.licExperience)], [t("Spoken Languages", "اللغات"), spoken(driver.licLanguages)], [t("Emergency Contact", "جهة اتصال للطوارئ"), driver.licEmergencyName]]
    : [[t("Driver Type", "نوع السائق"), t("Owner (I will drive the vehicle myself)", "المالك (سأقود السيارة بنفسي)")], [t("License No.", "رقم الرخصة"), mask(v.ownLicNumber), "ltr"], [t("License Type", "نوع الرخصة"), pick(licenceChoices, v.ownLicType)], [t("Issue Date", "تاريخ الإصدار"), v.ownLicIssue, "ltr"], [t("Expiry Date", "تاريخ الانتهاء"), v.licenceExpiry, "ltr"], [t("Driving Experience", "الخبرة"), years(v.ownLicExperience)], [t("Spoken Languages", "اللغات"), spoken(v.ownLicLanguages)], [t("Emergency Contact", "جهة اتصال للطوارئ"), v.ownLicEmergencyName]];
  const vehicle: Row[] = [[t("Make", "الماركة"), v.brand], [t("Model", "الموديل"), v.model], [t("Year", "السنة"), v.year], [t("Color", "اللون"), label("color", v.color)], [t("Category", "الفئة"), pick(categories(), v.category)], [t("Passengers", "الركاب"), v.seats], [t("Luggage", "الحقائب"), v.luggage], [t("Transmission", "ناقل الحركة"), label("transmission", v.transmission)], [t("Fuel Type", "نوع الوقود"), label("fuel", v.fuel)], [t("Air Conditioning", "تكييف الهواء"), v.ac === "yes" ? t("Yes", "نعم") : v.ac === "no" ? t("No", "لا") : ""], [t("Ownership", "الملكية"), label("ownership", v.ownership)]];
  const server = useServer("owner");
  const missing = server.snapshot && !server.snapshot.can_submit ? server.snapshot.missing_requirements : [];
  const front = data.files.photoFront?.[0];
  const driverB = driver ? itemBinding("owner", "drivers", driver, data.files) : null;
  const docRows: [string, number][] = [
    ...ownerDocs().map((field): [string, number] => [t(field.label.en, field.label.ar), data.files[field.id]?.length ?? 0]),
    ...vehicleDocs().map((field): [string, number] => [t(field.label.en, field.label.ar), data.files[field.id]?.length ?? 0]),
    ...ownerDriverDocs(v).map((field): [string, number] => [`${t("Driver", "السائق")}: ${t(field.label.en, field.label.ar)}`, data.files[field.id]?.length ?? 0]),
    ...(driverB ? driverFileDefs().map((field): [string, number] => [`${t("Driver", "السائق")}: ${t(field.label.en, field.label.ar)}`, driverB.files(field.id).length]) : []),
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
      {server.snapshot && missing.length > 0 && <div className={styles.notice} data-tone="warn" role="status" data-missing-requirements><Icon name="info" aria-hidden="true" /><div><strong>{t("Still needed before you can submit", "ما زال مطلوبًا قبل الإرسال")}</strong><ul>{missing.map((line) => <li key={line}>{line}</li>)}</ul></div></div>}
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
  const language = locale === "ar" ? "ar" : "en";
  const guard = (data: FlowData) => closedFor("individual", data.values.country ?? "", t);
  return (
    <OwnerWizard flow="owner" kind="owner" steps={steps} submitLabel={t("Submit Registration", "إرسال التسجيل")} submitted={<SubmittedView application={application} flow="owner" />}
      // The owner, the vehicle and the driver are saved together when the driver step is done; documents upload as they are chosen.
      advance={async (from, data) => {
        if (from < 3) return null;
        const closed = guard(data);
        if (closed) return closed;
        const saved = await syncOwner(data, steps, t);
        if (saved.issue) return saved;
        if (from === 4) {
          await waitForUploads("owner", t);
          if (failedFiles("owner") > 0) return { issue: localIssue("incomplete", t("Some files could not be uploaded. Try them again to continue.", "تعذر رفع بعض الملفات. حاول رفعها مرة أخرى للمتابعة.")), fields: {} };
        }
        return null;
      }}
      saveToServer={async (data) => guard(data) ?? syncOwner(data, steps, t, true)}
      finish={async (data) => {
        const closed = guard(data);
        if (closed) return closed;
        const saved = await syncOwner(data, steps, t);
        if (saved.issue) return saved;
        await waitForUploads("owner", t);
        if (failedFiles("owner") > 0) return { issue: localIssue("incomplete", t("Some files could not be uploaded. Try them again to continue.", "تعذر رفع بعض الملفات. حاول رفعها مرة أخرى للمتابعة.")), fields: {} };
        const done = await submit("owner", t);
        if (done.issue || !done.snapshot) return done.issue ? done : { issue: localIssue("failed", t("Something went wrong. Please try again.", "حدث خطأ ما. حاول مرة أخرى.")), fields: {} };
        const v = data.values;
        return applicationRecord("owner", done.snapshot, `${v.brand} ${v.model} ${v.year}`, [
          { label: bi("Vehicle category", "فئة السيارة"), value: categories().find((item) => item.value === v.category)?.label[language] ?? "" },
          { label: bi("City", "المدينة"), value: v.city ?? "" },
          { label: bi("Driver", "السائق"), value: ownerDrives(v) ? (language === "ar" ? "المالك" : "Owner") : (language === "ar" ? "سائق آخر" : "Another driver") },
        ]);
      }} />
  );
}
