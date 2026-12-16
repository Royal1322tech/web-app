import { Link, useNavigate } from "react-router-dom";
import { useLocale } from "@/features/localization/locale-provider";
import { bankFields, idNumberCheck } from "./agency";
import { citySuggestions, options } from "./data";
import styles from "./partner.module.css";
import { partner, usePartner } from "./store";
import { bi, type FieldDef, type StepDef, type Values } from "./types";
import { PartnerShell, Wizard } from "./wizard";

export const isEgypt = (values: Values) => values.country === "EG";
export const isCompany = (values: Values) => values.ownerType === "company";
/** The owner counts as a driver only as a person who says they will drive. */
export const ownerDrives = (values: Values) => !isCompany(values) && values.drives === "yes";
export const notExpired: FieldDef["check"] = (value, _values, t) => (value >= new Date().toISOString().slice(0, 10) ? undefined : t("This licence has expired. Enter a valid one.", "هذه الرخصة منتهية. أدخل رخصة سارية."));

const recordField = (id: string): FieldDef => ({ id, type: "file", label: bi("Criminal Record Certificate (Fish w Tashbih)", "صحيفة الحالة الجنائية (فيش وتشبيه)"), sensitive: true, hint: bi("A recent certificate.", "شهادة حديثة.") });

export const ownerSteps: StepDef[] = [
  { title: bi("Owner Information", "بيانات المالك"), fields: (v) => [
    { id: "ownerType", type: "radio", label: bi("Owner Type", "نوع المالك"), options: options(["individual", "Individual", "فرد"], ["company", "Company / Showroom", "شركة / معرض"]) },
    ...(isCompany(v) ? [{ id: "companyName", type: "text", label: bi("Company / Showroom Name", "اسم الشركة / المعرض"), autoComplete: "organization" } as FieldDef] : []),
    { id: "fullName", private: true, type: "text", label: isCompany(v) ? bi("Owner Full Name", "اسم المالك بالكامل") : bi("Full Name", "الاسم الكامل"), autoComplete: "name" },
    { id: "email", private: true, type: "email", label: bi("Email Address", "البريد الإلكتروني"), autoComplete: "email" },
    { id: "mobile", private: true, type: "phone", label: bi("Mobile Number", "رقم الموبايل") },
    { id: "country", type: "country", label: bi("Country", "الدولة") },
    ...(isCompany(v) ? [] : [{ id: "drives", type: "radio", label: bi("Will you drive the vehicle yourself?", "هل ستقود السيارة بنفسك؟"), options: options(["yes", "Yes", "نعم"], ["no", "No, drivers will", "لا، سيقودها سائقون"]) } as FieldDef]),
  ] },
  { title: bi("Identity & Verification", "الهوية والتحقق"), fields: (v) => [
    ...(isCompany(v) ? [{ id: "crFile", type: "file", label: bi("Commercial Registration", "السجل التجاري"), sensitive: true } as FieldDef] : []),
    { id: "idType", type: "radio", label: bi("ID Type", "نوع الهوية"), options: options(["national_id", "National ID", "بطاقة الرقم القومي"], ["passport", "Passport", "جواز السفر"]) },
    { id: "idNumber", type: "text", label: bi("ID Number", "رقم الهوية"), sensitive: true, ltr: true, maxLength: 20, check: idNumberCheck },
    { id: "idFile", type: "file", label: isCompany(v) ? bi("ID Card of the Owner", "بطاقة هوية المالك") : bi("ID Card / Passport", "البطاقة / جواز السفر"), sensitive: true },
    ...(ownerDrives(v) || !isEgypt(v) ? [
      { id: "licenceExpiry", type: "date", label: bi("Driving Licence Expiry Date", "تاريخ انتهاء رخصة القيادة"), sensitive: true, check: notExpired } as FieldDef,
      { id: "licenceFile", type: "file", label: bi("Driving Licence", "رخصة القيادة"), sensitive: true } as FieldDef,
    ] : []),
    ...(isEgypt(v) ? [recordField("recordFile")] : []),
    { id: "vehicleLicenceNote", type: "note", label: bi("The vehicle licence is uploaded with each vehicle you list.", "تُرفع رخصة السيارة مع كل سيارة تعرضها.") },
  ] },
  {
    title: bi("Address & Location", "العنوان والموقع"),
    fields: (v) => [
      { id: "country", type: "country", label: bi("Country", "الدولة") },
      { id: "governorate", type: "text", label: bi("Governorate / State", "المحافظة / المنطقة"), maxLength: 80 },
      { id: "city", type: "text", label: bi("City", "المدينة"), maxLength: 80, suggestions: citySuggestions(v.country ?? "") },
      { id: "address", private: true, type: "textarea", label: bi("Full Address", "العنوان بالكامل"), wide: true, maxLength: 300 },
    ],
  },
  { title: bi("Bank Account", "الحساب البنكي"), fields: () => bankFields("The bank account must be in the owner's or company's name.", "يجب أن يكون الحساب البنكي باسم المالك أو الشركة.") },
  {
    title: bi("Drivers Information", "بيانات السائقين"),
    intro: bi("Add every driver other than yourself. Drivers are assigned to a vehicle when you list it.", "أضف كل سائق غيرك. يتم تعيين السائقين للسيارة عند عرضها."),
    lists: (v) => [{
      key: "drivers", title: bi("Drivers", "السائقون"), itemName: bi("Driver", "السائق"), addLabel: bi("Add Driver", "إضافة سائق"), min: ownerDrives(v) ? 0 : 1, max: 10,
      emptyText: ownerDrives(v) ? bi("You're the driver. Add others only if they will drive too.", "أنت السائق. أضف آخرين فقط إن كانوا سيقودون أيضًا.") : bi("At least one driver is needed.", "مطلوب سائق واحد على الأقل."),
      fields: () => [
        { id: "name", private: true, type: "text", label: bi("Full Name", "الاسم الكامل") },
        { id: "phone", private: true, type: "phone", label: bi("Phone Number", "رقم الهاتف") },
        { id: "address", private: true, type: "text", label: bi("Address", "العنوان"), wide: true, maxLength: 300 },
        { id: "licenceExpiry", type: "date", label: bi("Licence Expiry Date", "تاريخ انتهاء الرخصة"), sensitive: true, check: notExpired },
        { id: "idFile", type: "file", label: bi("ID Card", "بطاقة الهوية"), sensitive: true },
        { id: "licenceFile", type: "file", label: bi("Driving Licence", "رخصة القيادة"), sensitive: true },
        { id: "authorizationFile", type: "file", label: bi("Authorization Letter from the Owner", "خطاب تفويض من المالك"), sensitive: true },
        ...(isEgypt(v) ? [recordField("recordFile")] : []),
      ],
    }],
  },
  { title: bi("Review & Submit", "المراجعة والإرسال"), fields: () => [
    { id: "acceptAccuracy", type: "checkbox", label: bi("I confirm the owner and driver information is accurate.", "أؤكد صحة بيانات المالك والسائقين.") },
  ] },
];

export function OwnerRegistration() {
  const { t } = useLocale();
  const navigate = useNavigate();
  const { owner } = usePartner();
  return (
    <PartnerShell title={t("Car Owner", "مالك سيارة")} heroTitle={t("Car Owner Registration", "تسجيل مالك السيارة")} heroText={t("Tell us about you and your drivers, then add your car.", "عرّفنا بنفسك وبسائقيك، ثم أضف سيارتك.")}>
      {owner.submittedId ? (
        <div className={styles.done} data-owner-complete>
          <h2>{t("Owner details are ready", "بيانات المالك جاهزة")}</h2>
          <p className={styles.hint}>{t("They stay in this tab only. Next, add the vehicle you want to list.", "تبقى في هذا التبويب فقط. الخطوة التالية: أضف السيارة التي تريد عرضها.")}</p>
          <div className={styles.actions}>
            <button type="button" className="button button--outline" onClick={() => partner.complete("owner", undefined)}>{t("Edit owner details", "تعديل بيانات المالك")}</button>
            <Link to="/transportation/add-your-car/car-owner/vehicle" className="button button--primary">{t("Add your car", "أضف سيارتك")}</Link>
          </div>
        </div>
      ) : (
        <Wizard flow="owner" steps={ownerSteps} submitLabel={t("Continue to your car", "المتابعة إلى سيارتك")} onSubmit={() => {
          partner.complete("owner", "ready");
          navigate("/transportation/add-your-car/car-owner/vehicle");
          return null;
        }} />
      )}
    </PartnerShell>
  );
}
