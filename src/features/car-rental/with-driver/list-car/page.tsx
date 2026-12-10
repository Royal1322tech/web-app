import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { Breadcrumb } from "@/components/ui/breadcrumb";
import { Icon, type IconName } from "@/components/ui/icon";
import { ResponsiveImage } from "@/components/ui/responsive-image";
import { localToday } from "@/features/home/schemas/hotel-search.schema";
import { countries, dialCodes } from "../mock-data";
import { Shell, styles as base, useText } from "../ui";
import { cityOf, countryOf, type Errors } from "../validation";
import { CheckChips, ChoiceCards, PhoneField, PhotoPicker, SelectField, TextField, UploadCard, UploadTile } from "./fields";
import { colours, driverOf, emptyApplication, experienceLevels, extraOptions, genders, partnerCategories, partnerServices, transmissions, validateStep, vehicleFeatures, vehicleYears, weekdays, type Application, type Option } from "./model";
import { agreements, submitApplication, type Agreement, type Receipt } from "./submission";
import { Submitted } from "./submitted";
import styles from "./list-car.module.css";

const WHATSAPP = "https://wa.me/201070724143";
const agreementsRequired = !!submitApplication && agreements.every((agreement) => agreement.url);
const stepNames: [string, string][] = [["Personal Details", "البيانات الشخصية"], ["Vehicle Details", "بيانات السيارة"], ["Driver Information", "بيانات السائق"], ["Documents", "المستندات"], ["Pricing & Availability", "الأسعار والتوفر"], ["Review & Submit", "المراجعة والإرسال"]];

const headings: { icon: IconName; title: [string, string]; text?: [string, string] }[] = [
  { icon: "userOutline", title: ["Personal Details", "البيانات الشخصية"], text: ["Tell us about yourself or your company.", "أخبرنا عنك أو عن شركتك."] },
  { icon: "car", title: ["Vehicle Details", "بيانات السيارة"] },
  { icon: "wheel", title: ["Driver Information", "بيانات السائق"], text: ["Add the driver's details for this vehicle.", "أضف بيانات سائق هذه السيارة."] },
  { icon: "document", title: ["Documents", "المستندات"], text: ["Upload clear and valid copies of the required documents (PDF, JPG or PNG, up to 5 MB each).", "ارفع نسخًا واضحة وسارية من المستندات المطلوبة (PDF أو JPG أو PNG، حتى 5 ميجابايت لكل ملف)."] },
  { icon: "tag", title: ["Pricing & Availability", "الأسعار والتوفر"], text: ["Set competitive prices and define when your vehicle is available for bookings.", "حدد أسعارًا تنافسية ومتى تكون سيارتك متاحة للحجز."] },
  { icon: "clipboard", title: ["Review Your Information", "راجع بياناتك"], text: ["Make sure all details are correct. You can go back and edit any section if needed.", "تأكد من صحة البيانات. يمكنك الرجوع وتعديل أي قسم."] },
];

type Point = [IconName, string, string];
const asides: { image: string; title: [string, string]; text?: [string, string]; checks?: boolean; points: Point[] }[] = [
  { image: "vclass", title: ["Why Partner with Royal Vacation?", "لماذا تتعاون مع رويال فاكيشن؟"], checks: true, points: [["check", "Get booking requests from global travelers", "استقبل طلبات الحجز من مسافرين حول العالم"], ["check", "Increase your earnings", "زِد أرباحك"], ["check", "A trusted and secure platform", "منصة موثوقة وآمنة"], ["check", "Dedicated partner support", "دعم مخصص للشركاء"]] },
  { image: "vclass", title: ["Your Vehicle Details", "بيانات سيارتك"], text: ["Provide accurate information about your vehicle to attract more bookings.", "قدّم بيانات دقيقة عن سيارتك لتحصل على حجوزات أكثر."], points: [["car", "Vehicle Information", "معلومات السيارة"], ["image", "Vehicle Photos", "صور السيارة"], ["gear", "Features & Service Type", "المزايا ونوع الخدمة"]] },
  { image: "chauffeur", title: ["Driver Information", "بيانات السائق"], text: ["Provide the details of the driver who will operate the vehicle for the bookings.", "قدّم بيانات السائق الذي سيقود السيارة في الرحلات."], points: [["userOutline", "Driver Details", "بيانات السائق"], ["id", "Driving License", "رخصة القيادة"], ["id", "ID / Residency", "الهوية / الإقامة"], ["shield", "Experience & Safety", "الخبرة والسلامة"]] },
  { image: "documents", title: ["Required Documents", "المستندات المطلوبة"], text: ["Upload the necessary documents to verify your vehicle and start receiving bookings.", "ارفع المستندات اللازمة للتحقق من سيارتك وبدء استقبال الحجوزات."], points: [["car", "Vehicle Registration", "رخصة تسيير السيارة"], ["shield", "Vehicle Insurance", "تأمين السيارة"], ["id", "Licenses & Permits", "الرخص والتصاريح"], ["check", "Valid & Up-to-Date", "سارية ومحدّثة"]] },
  { image: "interior", title: ["Pricing & Availability", "الأسعار والتوفر"], text: ["Set your service prices and choose when your vehicle is available for bookings.", "حدد أسعار خدماتك واختر متى تكون سيارتك متاحة للحجز."], points: [["coins", "Set Your Prices", "حدد أسعارك"], ["calendar", "Manage Availability", "أدر أوقات التوفر"], ["car", "Choose Service Types", "اختر أنواع الخدمة"]] },
  { image: "vclass", title: ["Review & Submit", "المراجعة والإرسال"], text: ["Please review all your information before sending your request.", "يرجى مراجعة كل بياناتك قبل إرسال طلبك."], checks: true, points: [["check", "Verify your details", "تحقق من بياناتك"], ["document", "Confirm pricing & availability", "أكّد الأسعار والتوفر"], ["shield", "Ensure documents are valid", "تأكد من سريان المستندات"], ["send", submitApplication ? "Submit for approval" : "Send it to our team", submitApplication ? "أرسل للموافقة" : "أرسله إلى فريقنا"]] },
];

const featureIcons: Record<string, IconName> = { ac: "snowflake", wifi: "wifi", leather: "childSeat", tv: "tv", refreshments: "bottle" };
const serviceIcons: Record<string, IconName> = { airport: "plane", city: "pin", hourly: "clock", full_day: "calendar" };
const extraMeta: Record<string, { icon: IconName; en: string; ar: string }> = {
  child_seat: { icon: "childSeat", en: "Available upon request", ar: "متاح عند الطلب" },
  wifi: { icon: "wifi", en: "Provide in-car internet", ar: "إنترنت داخل السيارة" },
  water: { icon: "bottle", en: "Complimentary for passengers", ar: "مجانية للركاب" },
};
const swatches: Record<string, string> = { white: "#fff", black: "#111", silver: "#c9ced4", grey: "#7c838b", blue: "#1c4f9c", red: "#b3202c", beige: "#d8c7a3" };
const brands = ["Mercedes-Benz", "Toyota", "Hyundai", "Kia", "BMW", "Audi", "Nissan", "Chevrolet", "Ford", "Mitsubishi", "Lexus"];
const nationalities: [string, string][] = [["Egyptian", "مصري"], ["Emirati", "إماراتي"], ["Saudi", "سعودي"], ["Jordanian", "أردني"], ["Lebanese", "لبناني"], ["Moroccan", "مغربي"], ["Sudanese", "سوداني"], ["British", "بريطاني"], ["American", "أمريكي"]];
const range = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, index) => String(from + index));

export function ListYourCar() {
  const { t, bi, locale } = useText();
  const [data, setData] = useState<Application>(emptyApplication);
  const [step, setStep] = useState(1);
  // "ready": complete but not sent. A receipt: the server confirmed it has the application.
  const [outcome, setOutcome] = useState<"ready" | Receipt | null>(null);
  const [sending, setSending] = useState(false);
  const [sendFailed, setSendFailed] = useState(false);
  const [errors, setErrors] = useState<Errors>({});
  const [failed, setFailed] = useState(0);
  const form = useRef<HTMLFormElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const moved = useRef(false);

  const set = <K extends keyof Application>(key: K, value: Application[K]) => {
    setData((current) => ({ ...current, [key]: value }));
    setErrors((current) => {
      if (!(key in current)) return current;
      const next = { ...current };
      delete next[key];
      return next;
    });
  };
  const go = (next: number) => { if (sending) return; moved.current = true; setErrors({}); setSendFailed(false); setStep(next); };
  const finish = (result: "ready" | Receipt) => { moved.current = true; setOutcome(result); };
  const send = async (request: NonNullable<typeof submitApplication>) => {
    setSending(true);
    setSendFailed(false);
    try { finish(await request(data)); }
    catch { setSendFailed(true); }
    finally { setSending(false); }
  };
  // A new step starts at its heading; the first load leaves focus alone.
  useEffect(() => {
    if (!moved.current) return;
    heading.current?.focus({ preventScroll: true });
    heading.current?.scrollIntoView({ block: "center" });
  }, [step, outcome]);
  useEffect(() => {
    if (failed) form.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
  }, [failed]);

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (sending) return;
    const found = validateStep(step, data, t, agreementsRequired);
    setErrors(found);
    if (Object.keys(found).length) return setFailed((count) => count + 1);
    if (step < 6) return go(step + 1);
    // Every earlier step must still hold (a file may have been removed from the review).
    for (let earlier = 1; earlier < 6; earlier++) if (Object.keys(validateStep(earlier, data, t)).length) return go(earlier);
    if (submitApplication) void send(submitApplication);
    else finish("ready");
  };

  const lang = locale === "ar" ? "ar" : "en";
  const label = (options: Option[], id: string) => { const found = options.find((option) => option.id === id); return found ? bi(found) : "—"; };
  const labels = (options: Option[], ids: string[]) => (ids.length ? ids.map((id) => label(options, id)).join(lang === "ar" ? "، " : ", ") : "—");
  const select = (options: Option[]) => options.map((option) => ({ value: option.id, label: bi(option) }));
  const upTo = (values: string[]) => values.map((value) => ({ value, label: t(`Up to ${value}`, `حتى ${value}`) }));
  const date = (value: string) => { const parsed = new Date(`${value}T00:00`); return Number.isNaN(parsed.getTime()) ? value : new Intl.DateTimeFormat(lang === "ar" ? "ar-EG" : "en-US", { dateStyle: "medium" }).format(parsed); };
  const driver = driverOf(data);
  const choose = t("Select", "اختر");
  const always = data.availability === "always";

  const personal = (
    <>
      <ChoiceCards name="partnerType" label={t("Partner Type", "نوع الشريك")} value={data.partnerType} onChange={(value) => set("partnerType", value as Application["partnerType"])}
        choices={[
          { value: "individual", icon: "userOutline", title: t("Individual Owner", "مالك فرد"), text: t("I own the vehicle and will provide the service.", "أملك السيارة وسأقدم الخدمة.") },
          { value: "company", icon: "building", title: t("Company / Fleet", "شركة / أسطول"), text: t("A registered company with one or more vehicles.", "شركة مسجلة لديها سيارة أو أكثر.") },
        ]} />
      {data.partnerType === "company" && <TextField id="car-company" icon="building" label={t("Company Name", "اسم الشركة")} placeholder={t("Enter the company name", "أدخل اسم الشركة")} value={data.companyName} onValue={(v) => set("companyName", v)} error={errors.companyName} autoComplete="organization" maxLength={120} />}
      <div className={styles.two}>
        <TextField id="car-name" icon="userOutline" label={t("Full Name", "الاسم الكامل")} placeholder={t("Enter your full name", "أدخل اسمك الكامل")} value={data.fullName} onValue={(v) => set("fullName", v)} error={errors.fullName} autoComplete="name" maxLength={120} />
        <TextField id="car-email" icon="mail" label={t("Email Address", "البريد الإلكتروني")} placeholder={t("Enter your email", "أدخل بريدك الإلكتروني")} type="email" dir="ltr" value={data.email} onValue={(v) => set("email", v)} error={errors.email} autoComplete="email" maxLength={254} />
      </div>
      <div className={styles.contactRow}>
        <PhoneField id="car-phone" label={t("Phone Number", "رقم الهاتف")} dial={data.dial} phone={data.phone} dialCodes={dialCodes} onDial={(v) => set("dial", v)} onPhone={(v) => set("phone", v)} error={errors.phone} />
        <SelectField id="car-country" icon="pin" label={t("Country", "الدولة")} value={data.country} error={errors.country} options={countries.map((c) => ({ value: c.id, label: bi(c.name) }))}
          onValue={(v) => setData((current) => ({ ...current, country: v, city: countryOf(v)?.cities[0]?.id ?? "", dial: countryOf(v)?.dial ?? current.dial }))} />
        <SelectField id="car-city" icon="building" label={t("City", "المدينة")} value={data.city} onValue={(v) => set("city", v)} error={errors.city} options={(countryOf(data.country)?.cities ?? []).map((c) => ({ value: c.id, label: bi(c.name) }))} />
      </div>
    </>
  );

  const vehicle = (
    <div className={styles.vehicle}>
      <div className={styles.vehicleFields}>
        <div className={styles.three}>
          <SelectField id="car-category" icon="car" label={t("Vehicle Category", "فئة السيارة")} placeholder={choose} value={data.category} onValue={(v) => set("category", v)} error={errors.category} options={select(partnerCategories)} />
          <TextField id="car-brand" icon="tag" label={t("Brand", "الماركة")} placeholder={t("e.g. Mercedes-Benz", "مثال: Mercedes-Benz")} suggestions={brands} value={data.brand} onValue={(v) => set("brand", v)} error={errors.brand} maxLength={40} />
          <TextField id="car-model" icon="car" label={t("Model", "الطراز")} placeholder={t("e.g. V-Class", "مثال: V-Class")} value={data.model} onValue={(v) => set("model", v)} error={errors.model} maxLength={40} />
          <SelectField id="car-year" icon="calendar" label={t("Manufacturing Year", "سنة الصنع")} placeholder={choose} value={data.year} onValue={(v) => set("year", v)} error={errors.year} options={vehicleYears().map((y) => ({ value: y, label: y }))} />
          <SelectField id="car-colour" lead={<span className={styles.swatch} style={{ background: swatches[data.colour] }} aria-hidden="true" />} label={t("Color", "اللون")} placeholder={choose} value={data.colour} onValue={(v) => set("colour", v)} error={errors.colour} options={select(colours)} />
          <TextField id="car-plate" icon="plate" label={t("License Plate Number", "رقم اللوحة")} placeholder={t("Plate number", "رقم اللوحة")} value={data.plate} onValue={(v) => set("plate", v)} error={errors.plate} maxLength={20} />
          <SelectField id="car-transmission" icon="gear" label={t("Transmission", "ناقل الحركة")} value={data.transmission} onValue={(v) => set("transmission", v)} options={select(transmissions)} />
          <SelectField id="car-seats" icon="userOutline" label={t("Passenger Capacity", "سعة الركاب")} placeholder={choose} value={data.passengers} onValue={(v) => set("passengers", v)} error={errors.passengers} options={upTo(range(1, 60))} />
          <SelectField id="car-bags" icon="luggage" label={t("Luggage Capacity", "سعة الحقائب")} placeholder={choose} value={data.bags} onValue={(v) => set("bags", v)} error={errors.bags} options={upTo(range(0, 60))} />
        </div>
        <CheckChips id="car-features" label={t("Vehicle Features", "مزايا السيارة")} icons={featureIcons} options={vehicleFeatures} selected={data.features} onChange={(v) => set("features", v)} />
        <CheckChips id="car-services" label={t("Service Types", "أنواع الخدمة")} required icons={serviceIcons} options={partnerServices} selected={data.services} onChange={(v) => set("services", v)} error={errors.services} />
      </div>
      <PhotoPicker photos={data.photos} onChange={(v) => set("photos", v)} error={errors.photos} />
    </div>
  );

  const fileHint = t("PDF, JPG or PNG, up to 5 MB", "PDF أو JPG أو PNG حتى 5 ميجابايت");
  const driverStep = (
    <>
      <div className={styles.nameRow}>
        <TextField id="driver-name" icon="userOutline" label={t("Full Name", "الاسم الكامل")} placeholder={t("Driver's full name", "اسم السائق الكامل")} value={driver.name} onValue={(v) => set("driverName", v)} disabled={data.ownerDrives} error={errors.driverName} maxLength={120} />
        <PhoneField id="driver-phone" label={t("Phone Number", "رقم الهاتف")} dial={driver.dial} phone={driver.phone} dialCodes={dialCodes} onDial={(v) => set("driverDial", v)} onPhone={(v) => set("driverPhone", v)} disabled={data.ownerDrives} error={errors.driverPhone} />
      </div>
      <div className={styles.three}>
        <TextField id="driver-birth" icon="calendar" label={t("Date of Birth", "تاريخ الميلاد")} type="date" max={localToday()} value={data.birthDate} onValue={(v) => set("birthDate", v)} error={errors.birthDate} />
        <TextField id="driver-nationality" icon="globe" label={t("Nationality", "الجنسية")} placeholder={t("e.g. Egyptian", "مثال: مصري")} suggestions={nationalities.map(([en, ar]) => t(en, ar))} value={data.nationality} onValue={(v) => set("nationality", v)} error={errors.nationality} maxLength={60} />
        <SelectField id="driver-gender" icon="people" label={t("Gender", "النوع")} placeholder={choose} value={data.gender} onValue={(v) => set("gender", v)} error={errors.gender} options={select(genders)} />
        <TextField id="driver-licence" icon="id" label={t("Driver License Number", "رقم رخصة القيادة")} placeholder={t("License number", "رقم الرخصة")} dir="ltr" value={data.licenceNumber} onValue={(v) => set("licenceNumber", v)} error={errors.licenceNumber} maxLength={30} />
        <TextField id="driver-expiry" icon="calendar" label={t("License Expiry Date", "تاريخ انتهاء الرخصة")} type="date" min={localToday()} value={data.licenceExpiry} onValue={(v) => set("licenceExpiry", v)} error={errors.licenceExpiry} />
        <SelectField id="driver-experience" icon="briefcase" label={t("Years of Experience", "سنوات الخبرة")} placeholder={choose} value={data.experience} onValue={(v) => set("experience", v)} error={errors.experience} options={select(experienceLevels)} />
      </div>
      <div className={styles.subhead}>
        <Icon name="document" aria-hidden="true" />
        <div><h3>{t("Upload Driver Documents", "ارفع مستندات السائق")}</h3><p>{t("Upload clear and valid copies (JPG, PNG or PDF, up to 5 MB each).", "ارفع نسخًا واضحة وسارية (JPG أو PNG أو PDF، حتى 5 ميجابايت لكل ملف).")}</p></div>
      </div>
      <div className={styles.tiles}>
        <UploadTile id="licence-front" icon="id" required hint={fileHint} label={t("Driving License (Front)", "رخصة القيادة (الوجه)")} file={data.licenceFront} onFile={(f) => set("licenceFront", f)} error={errors.licenceFront} />
        <UploadTile id="licence-back" icon="id" required hint={fileHint} label={t("Driving License (Back)", "رخصة القيادة (الظهر)")} file={data.licenceBack} onFile={(f) => set("licenceBack", f)} error={errors.licenceBack} />
        <UploadTile id="national-id" icon="id" required hint={fileHint} label={t("National ID / Residency", "الهوية / الإقامة")} file={data.nationalId} onFile={(f) => set("nationalId", f)} error={errors.nationalId} />
      </div>
    </>
  );

  const registration = t("Vehicle Registration (Ownership)", "رخصة تسيير السيارة (الملكية)");
  const insurance = t("Vehicle Insurance", "تأمين السيارة");
  const permit = t("Road Permit / Operating License", "تصريح المرور / رخصة التشغيل");
  const other = t("Additional Documents (Optional)", "مستندات إضافية (اختياري)");
  const nationalId = t("National ID / Residence", "الهوية / الإقامة");
  const documents = (
    <div className={styles.uploads}>
      <UploadCard icon="car" required title={registration} hint={t("A valid vehicle registration certificate.", "شهادة تسجيل سارية للسيارة.")} slots={[{ id: "registration", label: registration, file: data.registration, onFile: (f) => set("registration", f), error: errors.registration }]} />
      <UploadCard icon="shield" required title={insurance} hint={t("A valid and active insurance certificate.", "وثيقة تأمين سارية ومفعّلة.")} slots={[{ id: "insurance", label: insurance, file: data.insurance, onFile: (f) => set("insurance", f), error: errors.insurance }]} />
      <UploadCard icon="document" title={permit} hint={t("Required in some countries or cities.", "مطلوب في بعض الدول أو المدن.")} slots={[{ id: "permit", label: permit, file: data.permit, onFile: (f) => set("permit", f) }]} />
      <UploadCard icon="id" required title={t("Driver License", "رخصة القيادة")} hint={t("The driver's valid driving license (front and back).", "رخصة قيادة سارية للسائق (الوجه والظهر).")} slots={[
        { id: "docs-licence-front", label: t("Driving License (Front)", "رخصة القيادة (الوجه)"), action: t("Front", "الوجه"), file: data.licenceFront, onFile: (f) => set("licenceFront", f), error: errors.licenceFront },
        { id: "docs-licence-back", label: t("Driving License (Back)", "رخصة القيادة (الظهر)"), action: t("Back", "الظهر"), file: data.licenceBack, onFile: (f) => set("licenceBack", f), error: errors.licenceBack },
      ]} />
      <UploadCard icon="id" required title={nationalId} hint={t("A valid national ID or residence permit for the driver.", "هوية وطنية أو إقامة سارية للسائق.")} slots={[{ id: "docs-national-id", label: nationalId, file: data.nationalId, onFile: (f) => set("nationalId", f), error: errors.nationalId }]} />
      <UploadCard icon="document" title={other} hint={t("Any other relevant document, such as a company license or fleet permit.", "أي مستند آخر ذي صلة، مثل رخصة الشركة أو تصريح الأسطول.")} slots={[{ id: "other-document", label: other, file: data.otherDocument, onFile: (f) => set("otherDocument", f) }]} />
    </div>
  );

  const pricing = (
    <>
      <div className={styles.pricing}>
        <fieldset className={styles.priceBox}>
          <legend className="sr-only">{t("Your price for each service (USD)", "سعرك لكل خدمة (بالدولار)")}</legend>
          <div className={styles.boxHead} aria-hidden="true"><Icon name="coins" /><strong>{t("Service Pricing", "أسعار الخدمات")} <small>{t("(per trip)", "(للرحلة)")}</small></strong></div>
          {data.services.map((id) => {
            const key = `price-${id}`;
            return (
              <div key={id} className={styles.price}>
                <div className={styles.priceRow}>
                  <Icon name={serviceIcons[id]} aria-hidden="true" />
                  <label htmlFor={key}><span>{label(partnerServices, id)}{id === "hourly" && <small> {t("per hour", "للساعة")}</small>}</span></label>
                  <span className={styles.money} dir="ltr"><span aria-hidden="true">USD</span><input id={key} inputMode="decimal" required placeholder="0" value={data.prices[id] ?? ""} aria-invalid={!!errors[key]} aria-describedby={errors[key] ? `${key}-error` : undefined}
                    onChange={(event) => { set("prices", { ...data.prices, [id]: event.target.value.trim() }); setErrors((current) => { const next = { ...current }; delete next[key]; return next; }); }} /></span>
                </div>
                {errors[key] && <span id={`${key}-error`} className={base.fieldError} role="alert">{errors[key]}</span>}
              </div>
            );
          })}
        </fieldset>
        <div className={styles.box}>
          <div className={styles.boxHead}><Icon name="calendar" aria-hidden="true" /><h3>{t("Availability", "التوفر")}</h3></div>
          <ChoiceCards name="availability" label={t("Availability Type", "نوع التوفر")} value={data.availability} onChange={(v) => set("availability", v as Application["availability"])}
            choices={[{ value: "always", title: t("Available Always", "متاح دائمًا") }, { value: "custom", title: t("Custom Schedule", "جدول مخصص") }]} />
          <CheckChips id="car-days" label={t("Days Available", "أيام التوفر")} options={weekdays} selected={always ? weekdays.map((day) => day.id) : data.days} disabled={always} onChange={(v) => set("days", v)} error={errors.days} />
          <fieldset className={styles.group} disabled={always}>
            <legend>{t("Daily Availability Time", "وقت التوفر اليومي")}</legend>
            <div className={styles.times}>
              <TextField id="car-from" icon="clock" required={false} label={t("From", "من")} type="time" value={always ? "00:00" : data.from} onValue={(v) => set("from", v)} />
              <TextField id="car-to" icon="clock" required={false} label={t("To", "إلى")} type="time" value={always ? "23:59" : data.to} onValue={(v) => set("to", v)} error={errors.to} />
            </div>
          </fieldset>
        </div>
      </div>
      <fieldset className={styles.group}>
        <legend className={styles.extrasTitle}><Icon name="plus" aria-hidden="true" />{t("Additional Options", "خيارات إضافية")} <small>{t("(Optional)", "(اختياري)")}</small></legend>
        <div className={styles.extras}>
          {extraOptions.map((option) => (
            <label key={option.id} className={styles.extra}>
              <input type="checkbox" checked={data.extras.includes(option.id)} onChange={(event) => set("extras", event.target.checked ? [...data.extras, option.id] : data.extras.filter((item) => item !== option.id))} />
              <Icon name={extraMeta[option.id].icon} aria-hidden="true" />
              <span><strong>{bi(option)}</strong><small>{t(extraMeta[option.id].en, extraMeta[option.id].ar)}</small></span>
            </label>
          ))}
        </div>
      </fieldset>
    </>
  );

  const availability = always ? t("Always available", "متاح دائمًا") : `${labels(weekdays, data.days)} · ${data.from}–${data.to}`;
  const attached = (file: File | null) => (file ? t("Attached", "مرفق") : t("Not added", "غير مضاف"));
  const sections: { step: number; icon: IconName; rows: [string, ReactNode][] }[] = [
    { step: 1, icon: "userOutline", rows: [
      [t("Partner Type", "نوع الشريك"), data.partnerType === "company" ? t("Company / Fleet", "شركة / أسطول") : t("Individual Owner", "مالك فرد")],
      ...(data.partnerType === "company" ? [[t("Company", "الشركة"), data.companyName] as [string, ReactNode]] : []),
      [t("Full Name", "الاسم الكامل"), data.fullName], [t("Email", "البريد الإلكتروني"), <bdi key="e" dir="ltr">{data.email}</bdi>],
      [t("Phone", "الهاتف"), <bdi key="p" dir="ltr">{data.dial} {data.phone}</bdi>], [t("City", "المدينة"), `${cityOf(data.country, data.city)?.name[lang] ?? ""}${lang === "ar" ? "، " : ", "}${countryOf(data.country)?.name[lang] ?? ""}`],
    ] },
    { step: 2, icon: "car", rows: [
      [t("Category", "الفئة"), label(partnerCategories, data.category)], [t("Brand & Model", "الماركة والطراز"), <bdi key="v">{data.brand} {data.model}</bdi>],
      [t("Year", "السنة"), data.year], [t("Color", "اللون"), label(colours, data.colour)], [t("License Plate", "رقم اللوحة"), <bdi key="pl">{data.plate}</bdi>],
      [t("Capacity", "السعة"), t(`${data.passengers} passengers, ${data.bags} bags`, `${data.passengers} ركاب، ${data.bags} حقائب`)], [t("Features", "المزايا"), labels(vehicleFeatures, data.features)],
      [t("Photos", "الصور"), String(data.photos.length)],
    ] },
    { step: 3, icon: "wheel", rows: [
      [t("Driver Name", "اسم السائق"), driver.name], [t("Phone", "الهاتف"), <bdi key="dp" dir="ltr">{driver.dial} {driver.phone}</bdi>],
      [t("Date of Birth", "تاريخ الميلاد"), date(data.birthDate)], [t("Nationality", "الجنسية"), data.nationality],
      [t("Driving License No.", "رقم رخصة القيادة"), <bdi key="l" dir="ltr">{data.licenceNumber}</bdi>], [t("License Expiry", "انتهاء الرخصة"), date(data.licenceExpiry)],
      [t("Experience", "الخبرة"), label(experienceLevels, data.experience)],
    ] },
    { step: 4, icon: "document", rows: [
      [t("Vehicle Registration", "رخصة التسيير"), attached(data.registration)], [t("Vehicle Insurance", "التأمين"), attached(data.insurance)],
      [t("Operating License", "رخصة التشغيل"), attached(data.permit)], [t("Driving License", "رخصة القيادة"), attached(data.licenceFront && data.licenceBack)],
      [t("National ID", "الهوية"), attached(data.nationalId)],
    ] },
    { step: 5, icon: "tag", rows: [
      ...data.services.map((id) => [label(partnerServices, id), <bdi key={id} dir="ltr">USD {data.prices[id]}</bdi>] as [string, ReactNode]),
      [t("Availability", "التوفر"), availability], [t("Extras", "الإضافات"), labels(extraOptions, data.extras)],
    ] },
  ];
  const documentFiles = [data.registration, data.insurance, data.permit, data.licenceFront && data.licenceBack, data.nationalId];

  const review = (
    <>
      <div className={styles.review}>
        {sections.map((section) => (
          <section key={section.step} className={styles.reviewCard} aria-labelledby={`review-${section.step}`} data-review={section.step}>
            <div className={styles.reviewHead}>
              <Icon name={section.icon} aria-hidden="true" />
              <h3 id={`review-${section.step}`}>{t(...stepNames[section.step - 1])}</h3>
              <button type="button" className={styles.textButton} onClick={() => go(section.step)} aria-label={t(`Edit ${stepNames[section.step - 1][0].toLowerCase()}`, `تعديل ${stepNames[section.step - 1][1]}`)}><Icon name="pencil" aria-hidden="true" />{t("Edit", "تعديل")}</button>
            </div>
            <dl className={section.step === 4 ? styles.checklist : styles.details}>
              {section.rows.map(([term, value], index) => (
                <div key={term}>
                  <dt>
                    {section.step === 4 && <span className={styles.tick} data-done={!!documentFiles[index]} aria-hidden="true">{documentFiles[index] && <Icon name="check" />}</span>}
                    {section.step === 5 && index < data.services.length && <Icon name={serviceIcons[data.services[index]]} aria-hidden="true" />}
                    {term}
                  </dt>
                  <dd data-badge={section.step === 4 && !!documentFiles[index]}>{value}</dd>
                </div>
              ))}
            </dl>
          </section>
        ))}
      </div>
      <div className={styles.consent}>
        <label className={styles.inlineCheck}>
          <input type="checkbox" checked={data.confirmed} aria-invalid={!!errors.confirmed} aria-describedby={errors.confirmed ? "car-confirm-error" : undefined} onChange={(event) => set("confirmed", event.target.checked)} />
          <span>
            {t("I confirm that the information provided is accurate", "أؤكد أن المعلومات المقدمة صحيحة")}
            {agreementsRequired && <> {t("and I agree to the", "وأوافق على")} <AgreementLink agreement={agreements[0]} /> {t("and ", "و")}<AgreementLink agreement={agreements[1]} /></>}
            .
          </span>
        </label>
        {errors.confirmed && <span id="car-confirm-error" className={base.fieldError} role="alert">{errors.confirmed}</span>}
        {!agreementsRequired && (
          <p className={styles.agreements}>
            <AgreementLink agreement={agreements[0]} /> {t("and ", "و")}<AgreementLink agreement={agreements[1]} />
            {agreements.some((agreement) => !agreement.url) && <> {t("will be available soon.", "ستتوفران قريبًا.")}</>}
          </p>
        )}
      </div>
      {sendFailed && (
        <div className={styles.sendFailed} role="alert">
          <p>{t("We couldn't submit your application. Your details are still here, so please try again.", "تعذر إرسال طلبك. بياناتك ما زالت محفوظة هنا، يرجى المحاولة مرة أخرى.")}</p>
          <button type="button" className={styles.textButton} onClick={() => finish("ready")}>{t("Send it to our team instead", "أرسله إلى فريقنا بدلًا من ذلك")}</button>
        </div>
      )}
    </>
  );

  const bodies = [personal, vehicle, driverStep, documents, pricing, review];
  const aside = asides[step - 1];
  const current = headings[step - 1];
  const restart = () => { setData(emptyApplication()); setOutcome(null); go(1); };
  const finalLabel = !submitApplication ? t("Finish Application", "إنهاء الطلب") : sending ? t("Submitting…", "جارٍ الإرسال…") : t("Submit for Approval", "إرسال للموافقة");

  return (
    <Shell title={t("Add Your Car", "أضف سيارتك")} hideBreadcrumb>
      <div className={styles.page}>
        <section className={styles.banner} aria-labelledby="list-car-title">
          <ResponsiveImage src="/images/rental/partner/hero.webp" alt="" width={2000} height={667} sizes="(max-width: 1320px) 100vw, 1280px" eager />
          <div className={styles.bannerCopy}>
            <Breadcrumb label={t("Breadcrumb", "مسار التنقل")} homeLabel={t("Home", "الرئيسية")} items={[{ to: "/car-rental", label: t("Car Rental", "تأجير السيارات") }]} current={t("Add Your Car", "أضف سيارتك")} />
            <h1 id="list-car-title">{t("List Your Car", "أضف سيارتك")}</h1>
            <p>{t("Become a transport partner and start receiving bookings from travelers around the world.", "كن شريك نقل وابدأ في استقبال الحجوزات من المسافرين حول العالم.")}</p>
          </div>
        </section>
        <ol className={styles.stepper} aria-label={t("Application progress", "خطوات الطلب")}>
          {stepNames.map(([en, ar], index) => {
            const state = outcome || index + 1 < step ? "done" : index + 1 === step ? "current" : "upcoming";
            return <li key={en} data-state={state} aria-current={state === "current" ? "step" : undefined}><span className={styles.mark} aria-hidden="true">{state === "done" ? <Icon name="check" /> : index + 1}</span><span className={styles.stepName}>{t(en, ar)}</span></li>;
          })}
        </ol>
        {outcome === "ready" ? (
          <Ready headingRef={heading} summary={[t("Vehicle listing application", "طلب إضافة سيارة"), ...sections.flatMap((section) => ["", t(...stepNames[section.step - 1]), ...section.rows.map(([term, value]) => `${term}: ${plain(value)}`)])].join("\n")}
            onAnother={restart} />
        ) : outcome ? (
          <Submitted receipt={outcome} headingRef={heading} onAnother={restart} />
        ) : (
          <form ref={form} className={styles.form} noValidate onSubmit={submit} aria-labelledby="list-car-step" data-list-car-step={step}>
            <aside className={styles.aside}>
              <ResponsiveImage src={`/images/rental/partner/${aside.image}.webp`} alt="" width={960} height={720} sizes="(max-width: 1099px) 160px, 280px" />
              <div className={styles.asideCopy}>
                <h2>{t(...aside.title)}</h2>
                {aside.text && <p>{t(...aside.text)}</p>}
              </div>
              <ul data-checks={!!aside.checks}>{aside.points.map(([icon, en, ar]) => <li key={en}><Icon name={icon} aria-hidden="true" /><span>{t(en, ar)}</span></li>)}</ul>
            </aside>
            <div className={styles.content}>
              <div className={styles.stepHead}>
                <Icon name={current.icon} aria-hidden="true" />
                <div>
                  <h2 id="list-car-step" ref={heading} tabIndex={-1}>{t(...current.title)}</h2>
                  {current.text && <p>{t(...current.text)}</p>}
                </div>
                {step === 3 && <label className={styles.ownerDrives}><input type="checkbox" checked={data.ownerDrives} onChange={(event) => set("ownerDrives", event.target.checked)} /><span>{t("I am the driver (same as personal details)", "أنا السائق (نفس البيانات الشخصية)")}</span></label>}
              </div>
              {bodies[step - 1]}
            </div>
            <div className={styles.actions}>
              {step > 1
                ? <button type="button" className={`button ${styles.back}`} disabled={sending} onClick={() => go(step - 1)}><Icon name="arrowRight" className={styles.backIcon} aria-hidden="true" />{t(`Back: ${stepNames[step - 2][0]}`, `رجوع: ${stepNames[step - 2][1]}`)}</button>
                : <Link className={`button ${styles.back}`} to="/car-rental">{t("Cancel", "إلغاء")}</Link>}
              <button type="submit" className={`button ${styles.next}`} disabled={sending}>{step === 6 ? finalLabel : t(`Next: ${stepNames[step][0]}`, `التالي: ${stepNames[step][1]}`)}<Icon name={step === 6 ? "send" : "arrowRight"} className={step === 6 ? undefined : styles.nextIcon} aria-hidden="true" /></button>
            </div>
          </form>
        )}
      </div>
    </Shell>
  );
}

/** A link once the document is published; until then, its name shown as an unavailable link. */
function AgreementLink({ agreement }: { agreement: Agreement }) {
  const { t } = useText();
  const name = t(agreement.en, agreement.ar);
  return agreement.url
    ? <a className={styles.agreementLink} href={agreement.url} target="_blank" rel="noopener noreferrer">{name}</a>
    : <span className={styles.agreementPending} role="link" aria-disabled="true">{name}</span>;
}

/** The text of a summary value (they are strings or a single <bdi> wrapper). */
function plain(value: ReactNode): string {
  if (typeof value === "string" || typeof value === "number") return String(value);
  if (Array.isArray(value)) return value.map(plain).join("");
  return value && typeof value === "object" && "props" in value ? plain((value.props as { children?: ReactNode }).children) : "";
}

/*
 * The application hasn't reached a server, so this never says "submitted": the applicant sends the
 * summary and documents to the team themselves. The summary is copied, never put in a URL.
 */
function Ready({ headingRef, summary, onAnother }: { headingRef: React.RefObject<HTMLHeadingElement | null>; summary: string; onAnother: () => void }) {
  const { t } = useText();
  const [copied, setCopied] = useState<"yes" | "no" | null>(null);
  const copy = () => { (navigator.clipboard?.writeText(summary) ?? Promise.reject()).then(() => setCopied("yes"), () => setCopied("no")); };
  const stages: [string, string, string, string][] = [
    ["Application prepared", "تم تجهيز الطلب", "Your details are complete.", "بياناتك مكتملة."],
    ["Send it to our team", "أرسله إلى فريقنا", "Copy the summary, send it on WhatsApp and attach your photos and documents.", "انسخ الملخص وأرسله عبر واتساب وأرفق الصور والمستندات."],
    ["Under review", "قيد المراجعة", "Our team checks your information and documents.", "يتحقق فريقنا من بياناتك ومستنداتك."],
    ["Approval & activation", "الموافقة والتفعيل", "We contact you about approval and next steps.", "نتواصل معك بشأن الموافقة والخطوات التالية."],
  ];
  return (
    <section className={styles.result} aria-labelledby="list-car-ready" data-list-car-ready>
      <div className={styles.resultImage}><ResponsiveImage src="/images/rental/partner/vclass-square.webp" alt="" width={800} height={800} sizes="360px" /></div>
      <div className={styles.resultBody}>
        <span className={styles.readyMark} aria-hidden="true"><Icon name="send" /></span>
        <h2 id="list-car-ready" ref={headingRef} tabIndex={-1}>{t("Your application is ready to send", "طلبك جاهز للإرسال")}</h2>
        <p>{t("It hasn't been sent yet. Online submission isn't available, so please send it to our team.", "لم يُرسل بعد. الإرسال عبر الإنترنت غير متاح، لذا يرجى إرساله إلى فريقنا.")}</p>
        <ol className={styles.timeline}>
          {stages.map(([en, ar, textEn, textAr], index) => (
            <li key={en} data-state={index === 0 ? "done" : index === 1 ? "current" : "upcoming"}>
              <span aria-hidden="true">{index === 0 && <Icon name="check" />}</span>
              <div><strong>{t(en, ar)}</strong><small>{t(textEn, textAr)}</small></div>
            </li>
          ))}
        </ol>
        <div className={styles.resultActions}>
          <button type="button" className={`button ${styles.back}`} onClick={copy}><Icon name="copy" aria-hidden="true" />{t("Copy summary", "نسخ الملخص")}</button>
          <a className={`button ${styles.next}`} href={WHATSAPP} target="_blank" rel="noopener noreferrer"><Icon name="whatsapp" aria-hidden="true" />{t("Send on WhatsApp", "إرسال عبر واتساب")}</a>
        </div>
        <p role="status" className={styles.help}>{copied === "yes" ? t("Summary copied.", "تم نسخ الملخص.") : copied === "no" ? t("Couldn't copy. Please copy your details manually.", "تعذر النسخ. يرجى نسخ بياناتك يدويًا.") : ""}</p>
        <div className={styles.resultActions}>
          <Link className={styles.textButton} to="/car-rental">{t("Back to Car Rental", "العودة إلى تأجير السيارات")}</Link>
          <button type="button" className={styles.textButton} onClick={onAnother}>{t("List another vehicle", "إضافة سيارة أخرى")}</button>
        </div>
      </div>
    </section>
  );
}
