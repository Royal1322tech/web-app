import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { Icon, type IconName } from "@/components/ui/icon";
import { ResponsiveImage } from "@/components/ui/responsive-image";
import { localToday } from "@/features/home/schemas/hotel-search.schema";
import { countries, dialCodes } from "../mock-data";
import { Shell, styles as base, useText } from "../ui";
import { cityOf, countryOf, type Errors } from "../validation";
import { CheckChips, ChoiceCards, PhoneField, PhotoPicker, SelectField, TextField, UploadCard } from "./fields";
import { colours, driverOf, emptyApplication, experienceLevels, extraOptions, genders, partnerCategories, partnerServices, transmissions, validateStep, vehicleFeatures, vehicleYears, weekdays, type Application, type Option } from "./model";
import { agreements, submitApplication, type Agreement, type Receipt } from "./submission";
import { Submitted } from "./submitted";
import styles from "./list-car.module.css";

const WHATSAPP = "https://wa.me/201070724143";
const agreementsRequired = !!submitApplication && agreements.every((agreement) => agreement.url);
const stepNames: [string, string][] = [["Personal details", "البيانات الشخصية"], ["Vehicle details", "بيانات السيارة"], ["Driver information", "بيانات السائق"], ["Documents", "المستندات"], ["Pricing & availability", "الأسعار والتوفر"], ["Review", "المراجعة"]];
const asides: { image: string; en: string; ar: string; points: [IconName, string, string][] }[] = [
  { image: "van", en: "Why partner with Royal Vacation", ar: "لماذا تتعاون مع رويال فاكيشن", points: [["users", "Reach travel professionals and their clients", "الوصول إلى وكلاء السفر وعملائهم"], ["tag", "Set your own prices", "حدد أسعارك بنفسك"], ["calendar", "Choose when you're available", "اختر أوقات توفرك"], ["headset", "Support from our team", "دعم من فريقنا"]] },
  { image: "suv", en: "About your vehicle", ar: "عن سيارتك", points: [["car", "Accurate vehicle information", "بيانات دقيقة للسيارة"], ["eye", "Clear photos inside and out", "صور واضحة من الداخل والخارج"], ["check", "Features and services you offer", "المزايا والخدمات التي تقدمها"]] },
  { image: "luxury", en: "About the driver", ar: "عن السائق", points: [["user", "Who will drive the vehicle", "من سيقود السيارة"], ["id", "A valid driving licence", "رخصة قيادة سارية"], ["shield", "National ID or residence permit", "هوية وطنية أو إقامة"]] },
  { image: "economy", en: "Required documents", ar: "المستندات المطلوبة", points: [["document", "Vehicle registration", "رخصة تسيير السيارة"], ["shield", "Vehicle insurance", "تأمين السيارة"], ["id", "Permits, where your city requires them", "التصاريح إن كانت مطلوبة في مدينتك"]] },
  { image: "minibus", en: "Pricing and availability", ar: "الأسعار والتوفر", points: [["tag", "A price for each service", "سعر لكل خدمة"], ["calendar", "The days you can take trips", "الأيام التي تستقبل فيها الرحلات"], ["plus", "Optional extras", "إضافات اختيارية"]] },
  { image: "van", en: "Before you finish", ar: "قبل الإنهاء", points: [["check", "Check your details", "تحقق من بياناتك"], ["tag", "Check your prices and times", "تحقق من الأسعار والأوقات"], ["document", "Make sure documents are valid", "تأكد من سريان المستندات"]] },
];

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
  const driver = driverOf(data);
  const choose = t("Select", "اختر");

  const personal = (
    <>
      <ChoiceCards name="partnerType" label={t("Partner type", "نوع الشريك")} value={data.partnerType} onChange={(value) => set("partnerType", value as Application["partnerType"])}
        choices={[
          { value: "individual", icon: "user", title: t("Individual owner", "مالك فرد"), text: t("I own the vehicle and provide the service.", "أملك السيارة وأقدم الخدمة.") },
          { value: "company", icon: "building", title: t("Company or fleet", "شركة أو أسطول"), text: t("A registered company with one or more vehicles.", "شركة مسجلة لديها سيارة أو أكثر.") },
        ]} />
      <div className={base.fields}>
        {data.partnerType === "company" && <TextField id="car-company" label={t("Company name", "اسم الشركة")} wide value={data.companyName} onValue={(v) => set("companyName", v)} error={errors.companyName} autoComplete="organization" maxLength={120} />}
        <TextField id="car-name" label={t("Full name", "الاسم الكامل")} value={data.fullName} onValue={(v) => set("fullName", v)} error={errors.fullName} autoComplete="name" maxLength={120} />
        <TextField id="car-email" label={t("Email address", "البريد الإلكتروني")} type="email" dir="ltr" value={data.email} onValue={(v) => set("email", v)} error={errors.email} autoComplete="email" maxLength={254} />
        <PhoneField id="car-phone" label={t("Phone number", "رقم الهاتف")} dial={data.dial} phone={data.phone} dialCodes={dialCodes} onDial={(v) => set("dial", v)} onPhone={(v) => set("phone", v)} error={errors.phone} />
        <SelectField id="car-country" label={t("Country", "الدولة")} value={data.country} error={errors.country} options={countries.map((c) => ({ value: c.id, label: bi(c.name) }))}
          onValue={(v) => setData((current) => ({ ...current, country: v, city: countryOf(v)?.cities[0]?.id ?? "", dial: countryOf(v)?.dial ?? current.dial }))} />
        <SelectField id="car-city" label={t("City", "المدينة")} value={data.city} onValue={(v) => set("city", v)} error={errors.city} options={(countryOf(data.country)?.cities ?? []).map((c) => ({ value: c.id, label: bi(c.name) }))} />
      </div>
    </>
  );

  const vehicle = (
    <>
      <div className={base.fields}>
        <SelectField third id="car-category" label={t("Vehicle category", "فئة السيارة")} placeholder={choose} value={data.category} onValue={(v) => set("category", v)} error={errors.category} options={select(partnerCategories)} />
        <TextField third id="car-brand" label={t("Brand", "الماركة")} value={data.brand} onValue={(v) => set("brand", v)} error={errors.brand} maxLength={40} />
        <TextField third id="car-model" label={t("Model", "الطراز")} value={data.model} onValue={(v) => set("model", v)} error={errors.model} maxLength={40} />
        <SelectField third id="car-year" label={t("Manufacturing year", "سنة الصنع")} placeholder={choose} value={data.year} onValue={(v) => set("year", v)} error={errors.year} options={vehicleYears().map((y) => ({ value: y, label: y }))} />
        <SelectField third id="car-colour" label={t("Colour", "اللون")} placeholder={choose} value={data.colour} onValue={(v) => set("colour", v)} error={errors.colour} options={select(colours)} />
        <TextField third id="car-plate" label={t("Plate number", "رقم اللوحة")} value={data.plate} onValue={(v) => set("plate", v)} error={errors.plate} maxLength={20} />
        <SelectField third id="car-transmission" label={t("Transmission", "ناقل الحركة")} value={data.transmission} onValue={(v) => set("transmission", v)} options={select(transmissions)} />
        <TextField third id="car-seats" label={t("Passenger capacity", "سعة الركاب")} type="number" inputMode="numeric" min={1} max={60} value={data.passengers} onValue={(v) => set("passengers", v)} error={errors.passengers} />
        <TextField third id="car-bags" label={t("Luggage capacity", "سعة الحقائب")} type="number" inputMode="numeric" min={0} max={60} value={data.bags} onValue={(v) => set("bags", v)} error={errors.bags} />
      </div>
      <CheckChips id="car-features" label={t("Vehicle features", "مزايا السيارة")} options={vehicleFeatures} selected={data.features} onChange={(v) => set("features", v)} />
      <CheckChips id="car-services" label={t("Services you offer", "الخدمات التي تقدمها")} required options={partnerServices} selected={data.services} onChange={(v) => set("services", v)} error={errors.services} />
      <PhotoPicker photos={data.photos} onChange={(v) => set("photos", v)} error={errors.photos} />
    </>
  );

  const driverStep = (
    <>
      <label className={styles.inlineCheck}><input type="checkbox" checked={data.ownerDrives} onChange={(event) => set("ownerDrives", event.target.checked)} /><span>{t("I am the driver (use my personal details)", "أنا السائق (استخدم بياناتي الشخصية)")}</span></label>
      <div className={base.fields}>
        <TextField id="driver-name" label={t("Driver's full name", "اسم السائق الكامل")} value={driver.name} onValue={(v) => set("driverName", v)} disabled={data.ownerDrives} error={errors.driverName} maxLength={120} />
        <PhoneField id="driver-phone" label={t("Driver's phone number", "هاتف السائق")} dial={driver.dial} phone={driver.phone} dialCodes={dialCodes} onDial={(v) => set("driverDial", v)} onPhone={(v) => set("driverPhone", v)} disabled={data.ownerDrives} error={errors.driverPhone} />
        <TextField third id="driver-birth" label={t("Date of birth", "تاريخ الميلاد")} type="date" max={localToday()} value={data.birthDate} onValue={(v) => set("birthDate", v)} error={errors.birthDate} />
        <TextField third id="driver-nationality" label={t("Nationality", "الجنسية")} value={data.nationality} onValue={(v) => set("nationality", v)} error={errors.nationality} maxLength={60} />
        <SelectField third id="driver-gender" label={t("Gender", "النوع")} placeholder={choose} value={data.gender} onValue={(v) => set("gender", v)} error={errors.gender} options={select(genders)} />
        <TextField third id="driver-licence" label={t("Driving licence number", "رقم رخصة القيادة")} dir="ltr" value={data.licenceNumber} onValue={(v) => set("licenceNumber", v)} error={errors.licenceNumber} maxLength={30} />
        <TextField third id="driver-expiry" label={t("Licence expiry date", "تاريخ انتهاء الرخصة")} type="date" min={localToday()} value={data.licenceExpiry} onValue={(v) => set("licenceExpiry", v)} error={errors.licenceExpiry} />
        <SelectField third id="driver-experience" label={t("Years of experience", "سنوات الخبرة")} placeholder={choose} value={data.experience} onValue={(v) => set("experience", v)} error={errors.experience} options={select(experienceLevels)} />
      </div>
      <h3 className={styles.subheading}>{t("Driver documents", "مستندات السائق")}</h3>
      <div className={styles.uploads}>
        <UploadCard id="licence-front" label={t("Driving licence (front)", "رخصة القيادة (الوجه)")} hint={t("PDF, JPG or PNG, up to 5 MB", "PDF أو JPG أو PNG حتى 5 ميجابايت")} icon="id" required file={data.licenceFront} onFile={(f) => set("licenceFront", f)} error={errors.licenceFront} />
        <UploadCard id="licence-back" label={t("Driving licence (back)", "رخصة القيادة (الظهر)")} hint={t("PDF, JPG or PNG, up to 5 MB", "PDF أو JPG أو PNG حتى 5 ميجابايت")} icon="id" required file={data.licenceBack} onFile={(f) => set("licenceBack", f)} error={errors.licenceBack} />
        <UploadCard id="national-id" label={t("National ID or residence", "الهوية أو الإقامة")} hint={t("PDF, JPG or PNG, up to 5 MB", "PDF أو JPG أو PNG حتى 5 ميجابايت")} icon="id" required file={data.nationalId} onFile={(f) => set("nationalId", f)} error={errors.nationalId} />
      </div>
    </>
  );

  const documents = (
    <>
      <div className={styles.uploads}>
        <UploadCard id="registration" label={t("Vehicle registration", "رخصة تسيير السيارة")} hint={t("A valid registration certificate", "شهادة تسجيل سارية")} icon="car" required file={data.registration} onFile={(f) => set("registration", f)} error={errors.registration} />
        <UploadCard id="insurance" label={t("Vehicle insurance", "تأمين السيارة")} hint={t("A valid insurance certificate", "وثيقة تأمين سارية")} icon="shield" required file={data.insurance} onFile={(f) => set("insurance", f)} error={errors.insurance} />
        <UploadCard id="permit" label={t("Operating permit (optional)", "تصريح التشغيل (اختياري)")} hint={t("Required in some cities", "مطلوب في بعض المدن")} file={data.permit} onFile={(f) => set("permit", f)} />
        <UploadCard id="other-document" label={t("Other document (optional)", "مستند آخر (اختياري)")} hint={t("For example, a company licence", "مثل رخصة الشركة")} file={data.otherDocument} onFile={(f) => set("otherDocument", f)} />
      </div>
      <p className={styles.added}><Icon name="check" aria-hidden="true" /><span>{t("Driving licence and national ID were added with the driver information.", "أُضيفت رخصة القيادة والهوية ضمن بيانات السائق.")}</span><button type="button" className={styles.textButton} onClick={() => go(3)}>{t("Change", "تغيير")}</button></p>
    </>
  );

  const pricing = (
    <>
      <fieldset className={styles.group}>
        <legend>{t("Your price for each service (USD)", "سعرك لكل خدمة (بالدولار)")}</legend>
        <div className={styles.prices}>
          {data.services.map((id) => {
            const key = `price-${id}`;
            const service = label(partnerServices, id);
            return (
              <div key={id} className={styles.price}>
                <label htmlFor={key}><span>{service}{id === "hourly" && <small> {t("per hour", "للساعة")}</small>}</span></label>
                <span className={styles.money} dir="ltr"><span aria-hidden="true">USD</span><input id={key} className="input" inputMode="decimal" required value={data.prices[id] ?? ""} aria-invalid={!!errors[key]} aria-describedby={errors[key] ? `${key}-error` : undefined}
                  onChange={(event) => { set("prices", { ...data.prices, [id]: event.target.value.trim() }); setErrors((current) => { const next = { ...current }; delete next[key]; return next; }); }} /></span>
                {errors[key] && <span id={`${key}-error`} className={base.fieldError} role="alert">{errors[key]}</span>}
              </div>
            );
          })}
        </div>
      </fieldset>
      <ChoiceCards name="availability" label={t("Availability", "التوفر")} value={data.availability} onChange={(v) => set("availability", v as Application["availability"])}
        choices={[
          { value: "always", icon: "check", title: t("Always available", "متاح دائمًا"), text: t("Every day, at any time.", "كل يوم وفي أي وقت.") },
          { value: "custom", icon: "calendar", title: t("Set a schedule", "تحديد جدول"), text: t("Choose the days and hours.", "اختر الأيام والساعات.") },
        ]} />
      {data.availability === "custom" && (
        <>
          <CheckChips id="car-days" label={t("Days available", "أيام التوفر")} required options={weekdays} selected={data.days} onChange={(v) => set("days", v)} error={errors.days} />
          <div className={base.fields}>
            <TextField id="car-from" label={t("From", "من")} type="time" value={data.from} onValue={(v) => set("from", v)} />
            <TextField id="car-to" label={t("To", "إلى")} type="time" value={data.to} onValue={(v) => set("to", v)} error={errors.to} />
          </div>
        </>
      )}
      <CheckChips id="car-extras" label={t("Optional extras", "إضافات اختيارية")} options={extraOptions} selected={data.extras} onChange={(v) => set("extras", v)} />
    </>
  );

  const availability = data.availability === "always" ? t("Always available", "متاح دائمًا") : `${labels(weekdays, data.days)} · ${data.from}–${data.to}`;
  const attached = (file: File | null) => (file ? t("Attached", "مرفق") : t("Not added", "غير مضاف"));
  const sections: { step: number; rows: [string, ReactNode][] }[] = [
    { step: 1, rows: [
      [t("Partner type", "نوع الشريك"), data.partnerType === "company" ? t("Company or fleet", "شركة أو أسطول") : t("Individual owner", "مالك فرد")],
      ...(data.partnerType === "company" ? [[t("Company", "الشركة"), data.companyName] as [string, ReactNode]] : []),
      [t("Full name", "الاسم الكامل"), data.fullName], [t("Email", "البريد الإلكتروني"), <bdi key="e" dir="ltr">{data.email}</bdi>],
      [t("Phone", "الهاتف"), <bdi key="p" dir="ltr">{data.dial} {data.phone}</bdi>], [t("City", "المدينة"), `${cityOf(data.country, data.city)?.name[lang] ?? ""} · ${countryOf(data.country)?.name[lang] ?? ""}`],
    ] },
    { step: 2, rows: [
      [t("Category", "الفئة"), label(partnerCategories, data.category)], [t("Vehicle", "السيارة"), <bdi key="v">{data.brand} {data.model} {data.year}</bdi>],
      [t("Colour", "اللون"), label(colours, data.colour)], [t("Plate number", "رقم اللوحة"), <bdi key="pl">{data.plate}</bdi>],
      [t("Passengers / bags", "الركاب / الحقائب"), `${data.passengers} / ${data.bags}`], [t("Features", "المزايا"), labels(vehicleFeatures, data.features)],
      [t("Photos", "الصور"), String(data.photos.length)],
    ] },
    { step: 3, rows: [
      [t("Driver", "السائق"), driver.name], [t("Phone", "الهاتف"), <bdi key="dp" dir="ltr">{driver.dial} {driver.phone}</bdi>],
      [t("Date of birth", "تاريخ الميلاد"), data.birthDate], [t("Nationality", "الجنسية"), data.nationality],
      [t("Licence number", "رقم الرخصة"), <bdi key="l" dir="ltr">{data.licenceNumber}</bdi>], [t("Licence expiry", "انتهاء الرخصة"), data.licenceExpiry],
      [t("Experience", "الخبرة"), label(experienceLevels, data.experience)],
    ] },
    { step: 4, rows: [
      [t("Vehicle registration", "رخصة التسيير"), attached(data.registration)], [t("Insurance", "التأمين"), attached(data.insurance)],
      [t("Operating permit", "تصريح التشغيل"), attached(data.permit)], [t("Driving licence", "رخصة القيادة"), attached(data.licenceFront && data.licenceBack)],
      [t("National ID", "الهوية"), attached(data.nationalId)],
    ] },
    { step: 5, rows: [
      ...data.services.map((id) => [label(partnerServices, id), <bdi key={id} dir="ltr">USD {data.prices[id]}</bdi>] as [string, ReactNode]),
      [t("Availability", "التوفر"), availability], [t("Extras", "الإضافات"), labels(extraOptions, data.extras)],
    ] },
  ];

  const review = (
    <>
      <div className={styles.review}>
        {sections.map((section) => (
          <section key={section.step} className={styles.reviewCard} aria-labelledby={`review-${section.step}`} data-review={section.step}>
            <div className={styles.reviewHead}>
              <h3 id={`review-${section.step}`}>{t(...stepNames[section.step - 1])}</h3>
              <button type="button" className={styles.textButton} onClick={() => go(section.step)} aria-label={t(`Edit ${stepNames[section.step - 1][0].toLowerCase()}`, `تعديل ${stepNames[section.step - 1][1]}`)}><Icon name="pencil" aria-hidden="true" />{t("Edit", "تعديل")}</button>
            </div>
            <dl className={base.dl}>{section.rows.map(([term, value]) => <div key={term}><dt>{term}</dt><dd>{value}</dd></div>)}</dl>
          </section>
        ))}
      </div>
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
      {sendFailed && (
        <div className={styles.sendFailed} role="alert">
          <p>{t("We couldn't submit your application. Your details are still here, so please try again.", "تعذر إرسال طلبك. بياناتك ما زالت محفوظة هنا، يرجى المحاولة مرة أخرى.")}</p>
          <button type="button" className={styles.textButton} onClick={() => finish("ready")}>{t("Send it to our team instead", "أرسله إلى فريقنا بدلًا من ذلك")}</button>
        </div>
      )}
    </>
  );

  const bodies = [personal, vehicle, driverStep, documents, pricing, review];
  const descriptions: [string, string][] = [
    ["Tell us about yourself or your company.", "أخبرنا عنك أو عن شركتك."], ["Describe the vehicle you want to list.", "صف السيارة التي تريد إضافتها."],
    ["Who will drive this vehicle?", "من سيقود هذه السيارة؟"], ["Add clear, valid copies of the vehicle documents.", "أضف نسخًا واضحة وسارية من مستندات السيارة."],
    ["Set your prices and say when the vehicle is available.", "حدد أسعارك ومتى تكون السيارة متاحة."], ["Check everything before you finish.", "راجع كل شيء قبل الإنهاء."],
  ];
  const aside = asides[step - 1];
  const restart = () => { setData(emptyApplication()); setOutcome(null); go(1); };
  const finalLabel = !submitApplication ? t("Finish application", "إنهاء الطلب") : sending ? t("Submitting…", "جارٍ الإرسال…") : t("Submit for approval", "إرسال للموافقة");

  return (
    <Shell title={t("List your car", "أضف سيارتك")} trail={[{ to: "/car-rental", label: t("Car with driver", "سيارة مع سائق") }]}>
      <section className={`${base.hero} ${styles.hero}`} aria-labelledby="list-car-title">
        <ResponsiveImage src="/images/rental/hero-open-road.jpg" alt="" width={1600} height={900} sizes="100vw" eager />
        <div className={base.heroCopy}>
          <h1 id="list-car-title">{t("List your car", "أضف سيارتك")}</h1>
          <p>{t("Become a transport partner and offer your vehicle, with a driver, to travellers.", "كن شريك نقل وقدّم سيارتك مع سائق للمسافرين.")}</p>
        </div>
      </section>
      <ol className={`${base.steps} ${styles.steps}`} aria-label={t("Application progress", "خطوات الطلب")}>
        {stepNames.map(([en, ar], index) => {
          const state = outcome || index + 1 < step ? "done" : index + 1 === step ? "current" : "upcoming";
          return <li key={en} data-state={state} aria-current={state === "current" ? "step" : undefined}><span className={base.stepMark} aria-hidden="true">{state === "done" ? <Icon name="check" /> : index + 1}</span><span>{t(en, ar)}</span></li>;
        })}
      </ol>
      {outcome === "ready" ? (
        <Ready headingRef={heading} summary={[t("Vehicle listing application", "طلب إضافة سيارة"), ...sections.flatMap((section) => ["", t(...stepNames[section.step - 1]), ...section.rows.map(([term, value]) => `${term}: ${plain(value)}`)])].join("\n")}
          onAnother={restart} />
      ) : outcome ? (
        <Submitted receipt={outcome} headingRef={heading} onAnother={restart} />
      ) : (
        <div className={styles.wizard}>
          <aside className={styles.aside}>
            <ResponsiveImage src={`/images/rental/categories/${aside.image}.webp`} alt="" width={1200} height={800} sizes="280px" />
            <h2>{t(aside.en, aside.ar)}</h2>
            <ul>{aside.points.map(([icon, en, ar]) => <li key={en}><Icon name={icon} aria-hidden="true" /><span>{t(en, ar)}</span></li>)}</ul>
          </aside>
          <form ref={form} className={`${base.card} ${styles.form}`} noValidate onSubmit={submit} aria-labelledby="list-car-step" data-list-car-step={step}>
            <div className={styles.stepHead}>
              <h2 id="list-car-step" ref={heading} tabIndex={-1}>{t(...stepNames[step - 1])}</h2>
              <p>{t(...descriptions[step - 1])}</p>
            </div>
            {bodies[step - 1]}
            <div className={styles.actions}>
              {step > 1
                ? <button type="button" className="button button--outline" disabled={sending} onClick={() => go(step - 1)}>{t("Back", "رجوع")}</button>
                : <Link className="button button--outline" to="/car-rental">{t("Cancel", "إلغاء")}</Link>}
              <button type="submit" className="button button--primary" disabled={sending}>{step === 6 ? finalLabel : t(`Next: ${stepNames[step][0]}`, `التالي: ${stepNames[step][1]}`)}</button>
            </div>
          </form>
        </div>
      )}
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
    ["Review", "المراجعة", "Our team checks your information and documents.", "يتحقق فريقنا من بياناتك ومستنداتك."],
    ["Approval", "الموافقة", "We contact you about approval and next steps.", "نتواصل معك بشأن الموافقة والخطوات التالية."],
  ];
  return (
    <section className={`${base.card} ${styles.ready}`} aria-labelledby="list-car-ready" data-list-car-ready>
      <span className={styles.readyMark} aria-hidden="true"><Icon name="document" /></span>
      <h2 id="list-car-ready" ref={headingRef} tabIndex={-1}>{t("Your application is ready to send", "طلبك جاهز للإرسال")}</h2>
      <p>{t("It hasn't been sent yet. Online submission isn't available, so please send it to our team.", "لم يُرسل بعد. الإرسال عبر الإنترنت غير متاح، لذا يرجى إرساله إلى فريقنا.")}</p>
      <ol className={styles.timeline}>
        {stages.map(([en, ar, textEn, textAr], index) => (
          <li key={en} data-state={index === 0 ? "done" : index === 1 ? "current" : "upcoming"}>
            <span aria-hidden="true">{index === 0 ? <Icon name="check" /> : index + 1}</span>
            <div><strong>{t(en, ar)}</strong><small>{t(textEn, textAr)}</small></div>
          </li>
        ))}
      </ol>
      <div className={styles.readyActions}>
        <button type="button" className="button button--outline" onClick={copy}><Icon name="copy" aria-hidden="true" />{t("Copy summary", "نسخ الملخص")}</button>
        <a className="button button--primary" href={WHATSAPP} target="_blank" rel="noopener noreferrer"><Icon name="whatsapp" aria-hidden="true" />{t("Send on WhatsApp", "إرسال عبر واتساب")}</a>
      </div>
      <p role="status" className={styles.help}>{copied === "yes" ? t("Summary copied.", "تم نسخ الملخص.") : copied === "no" ? t("Couldn't copy. Please copy your details manually.", "تعذر النسخ. يرجى نسخ بياناتك يدويًا.") : ""}</p>
      <div className={styles.readyActions}>
        <Link className={styles.textButton} to="/car-rental">{t("Back to Car with driver", "العودة إلى سيارة مع سائق")}</Link>
        <button type="button" className={styles.textButton} onClick={onAnother}>{t("List another vehicle", "إضافة سيارة أخرى")}</button>
      </div>
    </section>
  );
}
