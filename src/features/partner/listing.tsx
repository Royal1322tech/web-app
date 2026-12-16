import { Link, Navigate } from "react-router-dom";
import { useLocale } from "@/features/localization/locale-provider";
import { AvailabilityCalendar } from "./calendar";
import { citySuggestions, currencyOptions, options } from "./data";
import { isCompany, ownerDrives, ownerSteps } from "./owner";
import styles from "./partner.module.css";
import { partner, usePartner } from "./store";
import { ApplicationTimeline } from "./timeline";
import { bi, type FieldDef, type FlowData, type Item, type StepDef, type Translate, type Values } from "./types";
import { stepErrors } from "./validate";
import { newApplicationId, PartnerShell, ReviewSections, Submitted, Wizard } from "./wizard";

const MIN_YEAR = 2020;
const categories = options(["economy", "Economy", "اقتصادية"], ["sedan", "Sedan", "سيدان"], ["suv", "SUV", "دفع رباعي"], ["luxury", "Luxury", "فاخرة"], ["family", "Family", "عائلية"], ["van", "Van", "فان"], ["minibus", "Minibus", "ميني باص"]);
const photoKeys = ["photoFront", "photoBack", "photoRight", "photoLeft", "photoExtra"];
const money = (id: string, label: [string, string], extra: Partial<FieldDef> = {}): FieldDef => ({ id, type: "number", label: bi(...label), min: 1, ...extra });
const today = () => new Date().toISOString().slice(0, 10);

/** Date ranges must run forwards, not start in the past and not overlap each other. */
function rangeErrors(list: string, items: Item[], t: Translate) {
  const found: Record<string, string> = {};
  items.forEach((item, index) => {
    if (!item.from || !item.to) return;
    if (item.to < item.from) found[`${list}.${item.id}.to`] = t("The end date is before the start date.", "تاريخ النهاية قبل تاريخ البداية.");
    else if (items.slice(0, index).some((other) => other.from && other.to && item.from <= other.to && other.from <= item.to)) found[`${list}.${item.id}.from`] = t("This period overlaps another one.", "هذه الفترة تتداخل مع فترة أخرى.");
  });
  return found;
}
const rangeFields: FieldDef[] = [
  { id: "from", type: "date", label: bi("From", "من"), check: (value, _v, t) => (value >= today() ? undefined : t("Choose today or a future date.", "اختر اليوم أو تاريخًا لاحقًا.")) },
  { id: "to", type: "date", label: bi("To", "إلى") },
];
const locationList = (key: "pickup" | "returns", title: [string, string], name: [string, string], add: [string, string]) => ({
  key, title: bi(...title), itemName: bi(...name), addLabel: bi(...add), min: 1, max: 5,
  fields: (): FieldDef[] => [{ id: "place", private: true, type: "text", label: bi("Address or place", "العنوان أو المكان"), wide: true, maxLength: 200 }],
});

/** Who can be assigned: the owner when driving, and every driver entered during registration. */
function driverOptions(owner: FlowData) {
  const own = ownerDrives(owner.values) ? [{ value: "owner", label: bi(`${owner.values.fullName ?? ""} (owner)`, `${owner.values.fullName ?? ""} (المالك)`) }] : [];
  return [...own, ...(owner.lists.drivers ?? []).map((driver) => ({ value: driver.id, label: bi(driver.name ?? "", driver.name ?? "") }))];
}

function listingSteps(owner: FlowData): StepDef[] {
  const drivers = driverOptions(owner);
  return [
    {
      title: bi("Vehicle Details", "بيانات السيارة"),
      fields: () => [
        { id: "brand", type: "text", label: bi("Brand", "الماركة") },
        { id: "model", type: "text", label: bi("Model", "الموديل") },
        { id: "year", type: "number", label: bi("Year", "سنة الصنع"), check: (value, _v, t) => (/^\d{4}$/.test(value) && Number(value) >= MIN_YEAR && Number(value) <= new Date().getFullYear() + 1 ? undefined : t(`The model year must be ${MIN_YEAR} or newer.`, `يجب أن تكون سنة الصنع ${MIN_YEAR} أو أحدث.`)) },
        { id: "category", type: "select", label: bi("Vehicle Category", "فئة السيارة"), options: categories },
        { id: "color", type: "text", label: bi("Color", "اللون") },
        { id: "transmission", type: "select", label: bi("Transmission", "ناقل الحركة"), options: options(["automatic", "Automatic", "أوتوماتيك"], ["manual", "Manual", "عادي"]) },
        { id: "fuel", type: "select", label: bi("Fuel Type", "نوع الوقود"), options: options(["petrol", "Petrol", "بنزين"], ["diesel", "Diesel", "ديزل"], ["hybrid", "Hybrid", "هجين"], ["electric", "Electric", "كهرباء"]) },
        { id: "seats", type: "number", label: bi("Seats", "المقاعد"), min: 1, max: 60 },
        { id: "doors", type: "number", label: bi("Doors", "الأبواب"), min: 1, max: 8 },
        { id: "luggage", type: "number", label: bi("Luggage Capacity (bags)", "سعة الحقائب"), max: 60 },
        { id: "plate", private: true, type: "text", label: bi("Plate Number", "رقم اللوحة"), maxLength: 20 },
        { id: "vin", private: true, type: "text", label: bi("Chassis / VIN Number", "رقم الشاسيه (VIN)"), ltr: true, maxLength: 17, check: (value, _v, t) => (/^[A-Za-z0-9]{6,17}$/.test(value) ? undefined : t("Enter 6 to 17 letters or digits.", "أدخل من 6 إلى 17 حرفًا أو رقمًا.")) },
        { id: "odometer", type: "number", label: bi("Current Mileage (km)", "العداد الحالي (كم)"), max: 2000000 },
        { id: "description", type: "textarea", label: bi("Description", "الوصف"), optional: true, wide: true, maxLength: 500 },
      ],
      extra: ({ data, t }) => {
        const photos = photoKeys.flatMap((key) => data.files[key] ?? []);
        return (
          <div className={styles.tips} data-listing-tips>
            <strong>{t("Tips for a better listing", "نصائح لعرض أفضل")}</strong>
            <ul><li>{t("Describe the car's real condition and features.", "صف حالة السيارة ومزاياها الحقيقية.")}</li><li>{t("Photograph it in daylight, from all four sides.", "صوّرها في ضوء النهار من الجوانب الأربعة.")}</li><li>{t("Keep the plate and chassis numbers exactly as on the licence.", "اكتب رقم اللوحة والشاسيه كما في الرخصة تمامًا.")}</li></ul>
            {photos.length > 0 && <ul className={styles.preview} aria-label={t("Photo preview", "معاينة الصور")}>{photos.map((file) => <li key={file.id}><img src={file.url} alt={file.name} /></li>)}</ul>}
          </div>
        );
      },
    },
    { title: bi("Photos & Documents", "الصور والمستندات"), fields: () => [
      { id: "photosTitle", type: "heading", label: bi("Vehicle photos (up to 10)", "صور السيارة (حتى 10)") },
      { id: "photoFront", type: "file", label: bi("Front", "الأمام"), accept: "images" },
      { id: "photoBack", type: "file", label: bi("Back", "الخلف"), accept: "images" },
      { id: "photoRight", type: "file", label: bi("Right side", "الجانب الأيمن"), accept: "images" },
      { id: "photoLeft", type: "file", label: bi("Left side", "الجانب الأيسر"), accept: "images" },
      { id: "photoExtra", type: "file", label: bi("Extra interior and exterior photos", "صور إضافية داخلية وخارجية"), accept: "images", optional: true, maxFiles: 6, wide: true },
      { id: "docsTitle", type: "heading", label: bi("Documents", "المستندات") },
      { id: "vehicleLicence", type: "file", label: bi("Vehicle License (Registration)", "رخصة السيارة"), sensitive: true },
      { id: "ownershipProof", type: "file", label: bi("Proof of Ownership (or Authorization)", "إثبات الملكية (أو التفويض)"), sensitive: true },
      { id: "insurance", type: "file", label: bi("Insurance Certificate", "وثيقة التأمين"), sensitive: true },
      { id: "permit", type: "file", label: bi("Rental Permit (if required)", "تصريح التأجير (إن لزم)"), sensitive: true, optional: true },
      { id: "otherDocs", type: "file", label: bi("Additional Documents", "مستندات إضافية"), sensitive: true, optional: true, maxFiles: 5, wide: true },
    ] },
    {
      title: bi("Pickup & Return Locations", "أماكن الاستلام والتسليم"),
      fields: (v) => [
        { id: "country", type: "country", label: bi("Country", "الدولة") },
        { id: "city", type: "text", label: bi("City", "المدينة"), maxLength: 80, suggestions: citySuggestions(v.country ?? "") },
        { id: "delivery", type: "checkbox", label: bi("Vehicle Delivery to Customer", "توصيل السيارة للعميل"), optional: true },
        ...(v.delivery === "1" ? [money("deliveryFee", ["Delivery Fee", "رسوم التوصيل"], { min: 0 })] : []),
        { id: "differentReturn", type: "checkbox", label: bi("Allow a different return location", "السماح بمكان تسليم مختلف"), optional: true },
      ],
      lists: (v) => [
        locationList("pickup", ["Pickup locations", "أماكن الاستلام"], ["Pickup location", "مكان الاستلام"], ["Add pickup location", "إضافة مكان استلام"]),
        ...(v.differentReturn === "1" ? [locationList("returns", ["Return locations", "أماكن التسليم"], ["Return location", "مكان التسليم"], ["Add return location", "إضافة مكان تسليم"])] : []),
      ],
    },
    {
      title: bi("Pricing & Availability", "الأسعار والإتاحة"),
      fields: () => [
        { id: "currency", type: "select", label: bi("Price currency", "عملة الأسعار"), options: currencyOptions, hint: bi("Your prices are kept in this currency. Nothing is converted.", "تُحفظ أسعارك بهذه العملة دون أي تحويل.") },
        money("daily", ["Daily Price", "السعر اليومي"]),
        money("weekly", ["Weekly Price", "السعر الأسبوعي"]),
        money("monthly", ["Monthly Price", "السعر الشهري"]),
        money("minDays", ["Minimum Rental Period (days)", "أقل مدة إيجار (أيام)"], { max: 365 }),
        money("maxDays", ["Maximum Rental Period (days)", "أقصى مدة إيجار (أيام)"], { max: 365, check: (value, v, t) => (v.minDays && Number(value) < Number(v.minDays) ? t("The maximum can't be shorter than the minimum.", "لا يمكن أن يكون الأقصى أقل من الأدنى.") : undefined) }),
        money("securityDeposit", ["Security Deposit (refundable)", "مبلغ التأمين (مسترد)"], { min: 0 }),
        money("extraKmFee", ["Extra Kilometer Fee", "رسوم الكيلومتر الإضافي"], { min: 0 }),
        money("lateFee", ["Late Return Fee", "رسوم التأخير في التسليم"], { min: 0 }),
        { id: "availability", type: "radio", label: bi("Availability", "الإتاحة"), options: options(["always", "Available unless blocked", "متاحة ما لم تُحجب"], ["periods", "Only in the periods I add", "في الفترات التي أضيفها فقط"]) },
      ],
      lists: (v) => [
        { key: "seasons", title: bi("Seasonal / Special Pricing", "أسعار المواسم والمناسبات"), itemName: bi("Price period", "فترة سعرية"), addLabel: bi("Add Price Period", "إضافة فترة سعرية"), max: 12, fields: () => [...rangeFields, money("price", ["Daily price in this period", "السعر اليومي في هذه الفترة"])] },
        ...(v.availability === "periods" ? [{ key: "periods", title: bi("Available Periods", "فترات الإتاحة"), itemName: bi("Available period", "فترة متاحة"), addLabel: bi("Add Available Period", "إضافة فترة متاحة"), min: 1, max: 24, fields: () => rangeFields }] : []),
        { key: "blocks", title: bi("Blocked Dates", "التواريخ المحجوبة"), itemName: bi("Blocked period", "فترة محجوبة"), addLabel: bi("Block Dates", "حجب تواريخ"), max: 24, fields: () => rangeFields },
      ],
      validate: ({ data, t }) => ({ ...rangeErrors("seasons", data.lists.seasons ?? [], t), ...rangeErrors("periods", data.values.availability === "periods" ? data.lists.periods ?? [] : [], t), ...rangeErrors("blocks", data.lists.blocks ?? [], t) }),
      extra: ({ data }) => <AvailabilityCalendar values={data.values} periods={data.lists.periods ?? []} blocks={data.lists.blocks ?? []} />,
    },
    { title: bi("Rental Terms & Policies", "شروط وسياسات الإيجار"), fields: (v: Values) => [
      { id: "minAge", type: "number", label: bi("Minimum driver age", "الحد الأدنى لعمر السائق"), min: 18, max: 80 },
      { id: "licenceRule", type: "select", label: bi("Licence requirement", "شرط الرخصة"), options: options(["local", "Local driving licence", "رخصة محلية"], ["international", "International driving licence", "رخصة دولية"], ["either", "Local or international licence", "رخصة محلية أو دولية"]) },
      { id: "fuelPolicy", type: "radio", label: bi("Fuel Policy", "سياسة الوقود"), options: options(["same", "Same to Same", "تسليم بنفس المستوى"], ["full", "Full to Full", "ممتلئ إلى ممتلئ"], ["prepaid", "Prepaid", "مدفوع مقدمًا"]) },
      { id: "mileagePolicy", type: "radio", label: bi("Mileage Policy", "سياسة المسافة"), options: options(["limited", "Limited", "محدودة"], ["unlimited", "Unlimited", "غير محدودة"]) },
      ...(v.mileagePolicy === "limited" ? [money("kmPerDay", ["Kilometres per day", "الكيلومترات في اليوم"])] : []),
      { id: "cancellationPolicy", type: "textarea", label: bi("Cancellation & Refund Policy", "سياسة الإلغاء والاسترداد"), wide: true },
      { id: "insurancePolicy", type: "textarea", label: bi("Insurance Policy", "سياسة التأمين"), wide: true },
      { id: "coverageNotes", type: "textarea", label: bi("Coverage notes", "ملاحظات التغطية"), optional: true, wide: true },
      { id: "latePolicy", type: "textarea", label: bi("Late Return Policy", "سياسة التأخير"), wide: true },
      { id: "damagePolicy", type: "textarea", label: bi("Damage Handling", "التعامل مع الأضرار"), wide: true },
      { id: "extraTerms", type: "textarea", label: bi("Additional Rental Terms", "شروط إيجار إضافية"), optional: true, wide: true },
    ] },
    { title: bi("Review & Submit", "المراجعة والإرسال"), fields: () => [
      { id: "assigned", type: "checks", label: bi("Drivers assigned to this vehicle", "السائقون المعينون لهذه السيارة"), options: drivers },
      { id: "acceptAccuracy", type: "checkbox", label: bi("I confirm the vehicle information, photos and documents are accurate.", "أؤكد صحة بيانات السيارة وصورها ومستنداتها.") },
      { id: "acceptTerms", type: "checkbox", label: bi("I accept the Terms & Conditions and the Privacy Policy.", "أوافق على الشروط والأحكام وسياسة الخصوصية.") },
      { id: "acceptLegal", type: "checkbox", label: bi("I declare that I, as the vehicle owner, bear full legal responsibility for any violations related to the listed vehicle.", "أقر بأنني، بصفتي مالك السيارة، أتحمل المسؤولية القانونية الكاملة عن أي مخالفات متعلقة بالسيارة المعروضة.") },
    ], validate: ({ data, t }) => (data.values.assigned && !data.values.assigned.split(",").some((value) => drivers.some((driver) => driver.value === value)) ? { assigned: t("Make a selection.", "اختر قيمة.") } : {}) as Record<string, string> },
  ];
}

export function VehicleListing() {
  const { t, locale } = useLocale();
  const { owner, listing, applications } = usePartner();
  if (owner.submittedId !== "ready") return <Navigate to="/transportation/add-your-car/car-owner" replace />;
  const steps = listingSteps(owner);
  const addAnother = () => partner.reset("listing");
  const ownerReview = (
    <div className={styles.list} data-owner-review>
      <h3 className={styles.subheading}>{t("Car Owner", "مالك السيارة")}{isCompany(owner.values) ? ` · ${owner.values.companyName}` : ""}</h3>
      <ReviewSections steps={ownerSteps.slice(0, -1)} data={owner} onEdit={() => partner.complete("owner", undefined)} />
    </div>
  );
  return (
    <PartnerShell title={t("Car Owner", "مالك سيارة")} heroTitle={t("Car Owner · Add Your Car", "مالك السيارة · أضف سيارتك")} heroText={t("List your vehicle for rent.", "اعرض سيارتك للإيجار.")}>
      {listing.submittedId ? (
        <Submitted application={applications.find((item) => item.id === listing.submittedId)} title={t("Your car has been submitted", "تم إرسال سيارتك")}>
          <ApplicationTimeline />
          <div className={styles.actions}>
            <button type="button" className="button button--outline" onClick={addAnother}>{t("Add Another Car", "إضافة سيارة أخرى")}</button>
            <Link to={`/transportation/applications/${listing.submittedId}`} className="button button--primary">{t("Track My Application", "تتبع طلبي")}</Link>
          </div>
        </Submitted>
      ) : (
        <Wizard flow="listing" steps={steps} submitLabel={t("Submit for Review", "إرسال للمراجعة")} finalStep={bi("Confirmation", "التأكيد")} reviewBefore={ownerReview} onSubmit={(data) => {
          // The owner and driver requirements are checked again here: nothing incomplete is submitted.
          const translate: Translate = (en, ar) => (locale === "ar" ? ar : en);
          if (ownerSteps.slice(0, -1).some((step) => Object.keys(stepErrors(step, owner, translate)).length)) { partner.complete("owner", undefined); return null; }
          const v = data.values;
          const language = locale === "ar" ? "ar" : "en";
          return {
            id: newApplicationId(), partner: "owner", title: `${v.brand} ${v.model} ${v.year}`, submittedAt: new Date().toISOString(),
            facts: [
              { label: bi("Vehicle category", "فئة السيارة"), value: categories.find((item) => item.value === v.category)?.label[language] ?? "" },
              { label: bi("City", "المدينة"), value: v.city ?? "" },
              { label: bi("Assigned drivers", "السائقون المعينون"), value: String((v.assigned ?? "").split(",").filter(Boolean).length) },
            ],
          };
        }} />
      )}
    </PartnerShell>
  );
}
