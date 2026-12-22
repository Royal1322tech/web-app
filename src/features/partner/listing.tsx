import { AvailabilityCalendar } from "./calendar";
import { citySuggestions, options, priceCurrencyOptions } from "./data";
import { notExpired, ownerDrives } from "./rules";
import { bi, type Bi, type FieldDef, type FlowData, type Item, type StepDef, type Translate, type Values } from "./types";
import type { IconName } from "@/components/ui/icon";

export const MIN_YEAR = 2020;
export const categories = options(["economy", "Economy", "اقتصادية"], ["sedan", "Sedan", "سيدان"], ["suv", "SUV", "دفع رباعي"], ["luxury", "Luxury", "فاخرة"], ["family", "Family", "عائلية"], ["van", "Van", "فان"], ["minibus", "Minibus", "ميني باص"]);
export const photoKeys = ["photoFront", "photoBack", "photoRight", "photoLeft", "photoExtra"];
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
  { id: "from", icon: "calendar", type: "date", label: bi("From", "من"), check: (value, _v, t) => (value >= today() ? undefined : t("Choose today or a future date.", "اختر اليوم أو تاريخًا لاحقًا.")) },
  { id: "to", icon: "calendar", type: "date", label: bi("To", "إلى") },
];
const locationList = (key: "pickup" | "returns", title: [string, string], name: [string, string], add: [string, string]) => ({
  key, title: bi(...title), itemName: bi(...name), addLabel: bi(...add), min: 1, max: 5,
  fields: (): FieldDef[] => [{ id: "place", private: true, icon: "pin", type: "text", label: bi("Address or place", "العنوان أو المكان"), wide: true, maxLength: 200 }],
});

/** Who can be assigned: the owner when driving, and every driver entered during registration. */
export function driverOptions(owner: FlowData) {
  const own = ownerDrives(owner.values) ? [{ value: "owner", label: bi(`${owner.values.fullName ?? ""} (owner)`, `${owner.values.fullName ?? ""} (المالك)`) }] : [];
  return [...own, ...(owner.lists.drivers ?? []).map((driver) => ({ value: driver.id, label: bi(driver.name ?? "", driver.name ?? "") }))];
}

const fuelHints: Record<string, Bi> = {
  same: bi("Return the car with the same fuel level.", "تسليم السيارة بنفس مستوى الوقود."),
  full: bi("Return the car with a full tank.", "تسليم السيارة بخزان ممتلئ."),
  prepaid: bi("The customer pays for a tank in advance.", "يدفع العميل ثمن خزان مقدمًا."),
};
const tile = (id: string, label: [string, string], icon: IconName, extra: Partial<FieldDef> = {}): FieldDef => ({ id, type: "file", label: bi(...label), tile: true, icon, ...extra });
const photo = (id: string, label: [string, string], extra: Partial<FieldDef> = {}) => tile(id, label, "plus", { accept: "images", ...extra });
const documentTile = (id: string, label: [string, string], icon: IconName, extra: Partial<FieldDef> = {}) => tile(id, label, icon, { sensitive: true, ...extra });

export function listingSteps(owner: FlowData): StepDef[] {
  const drivers = driverOptions(owner);
  return [
    {
      title: bi("Vehicle Details", "بيانات السيارة"),
      icon: "car",
      description: bi("Provide the main details about your vehicle.", "أدخل البيانات الأساسية لسيارتك."),
      heroText: bi("Rent your car and start earning with a trusted travel platform.", "أجّر سيارتك وابدأ في تحقيق دخل مع منصة سفر موثوقة."),
      groups: [{ key: "vehicle", items: ["brand", "model", "year", "category", "color", "transmission", "fuel", "seats", "doors", "luggage", "plate", "vin", "odometer", "description"] }],
      fields: () => [
        { id: "brand", icon: "car", type: "text", label: bi("Brand", "الماركة") },
        { id: "model", icon: "car", type: "text", label: bi("Model", "الموديل") },
        { id: "year", icon: "calendar", type: "number", label: bi("Year", "سنة الصنع"), check: (value, _v, t) => (/^\d{4}$/.test(value) && Number(value) >= MIN_YEAR && Number(value) <= new Date().getFullYear() + 1 ? undefined : t(`The model year must be ${MIN_YEAR} or newer.`, `يجب أن تكون سنة الصنع ${MIN_YEAR} أو أحدث.`)) },
        { id: "category", icon: "car", type: "select", label: bi("Vehicle Category", "فئة السيارة"), options: categories },
        { id: "color", icon: "wheel", type: "text", label: bi("Color", "اللون") },
        { id: "transmission", icon: "gear", type: "select", label: bi("Transmission", "ناقل الحركة"), options: options(["automatic", "Automatic", "أوتوماتيك"], ["manual", "Manual", "عادي"]) },
        { id: "fuel", icon: "fuel", type: "select", label: bi("Fuel Type", "نوع الوقود"), options: options(["petrol", "Petrol", "بنزين"], ["diesel", "Diesel", "ديزل"], ["hybrid", "Hybrid", "هجين"], ["electric", "Electric", "كهرباء"]) },
        { id: "seats", icon: "armchair", type: "number", label: bi("Seats", "المقاعد"), min: 1, max: 60 },
        { id: "doors", icon: "car", type: "number", label: bi("Doors", "الأبواب"), min: 1, max: 8 },
        { id: "luggage", icon: "luggage", type: "number", label: bi("Luggage Capacity (bags)", "سعة الحقائب"), max: 60 },
        { id: "plate", icon: "plate", private: true, type: "text", label: bi("Plate Number", "رقم اللوحة"), maxLength: 20 },
        { id: "vin", icon: "id", private: true, type: "text", label: bi("Chassis / VIN Number", "رقم الشاسيه (VIN)"), ltr: true, maxLength: 17, check: (value, _v, t) => (/^[A-Za-z0-9]{6,17}$/.test(value) ? undefined : t("Enter 6 to 17 letters or digits.", "أدخل من 6 إلى 17 حرفًا أو رقمًا.")) },
        { id: "odometer", icon: "gauge", type: "number", label: bi("Current Mileage (km)", "العداد الحالي (كم)"), max: 2000000 },
        { id: "description", type: "textarea", label: bi("Description", "الوصف"), optional: true, wide: true, maxLength: 500 },
      ],
    },
    {
      title: bi("Photos & Documents", "الصور والمستندات"),
      icon: "camera",
      description: bi("Upload clear photos of your vehicle and the required legal documents.", "ارفع صورًا واضحة لسيارتك والمستندات القانونية المطلوبة."),
      heroText: bi("Share clear photos and required documents to get your car approved.", "أرسل صورًا واضحة والمستندات المطلوبة لاعتماد سيارتك."),
      groups: [
        { key: "photos", title: bi("Vehicle Photos", "صور السيارة"), note: bi("JPG or PNG, up to 10 MB each. Up to 10 photos.", "JPG أو PNG حتى 10 ميجابايت لكل صورة، وبحد أقصى 10 صور."), items: ["photoExtra", ...photoKeys.slice(0, 4)] },
        { key: "documents", title: bi("Required Documents", "المستندات المطلوبة"), note: bi("PDF, JPG or PNG, up to 10 MB each.", "PDF أو JPG أو PNG حتى 10 ميجابايت لكل ملف."), items: ["vehicleLicence", "ownershipProof", "insurance", "permit", "otherDocs"] },
      ],
      fields: () => [
        photo("photoFront", ["Front", "الأمام"]),
        photo("photoBack", ["Back", "الخلف"]),
        photo("photoRight", ["Right side", "الجانب الأيمن"]),
        photo("photoLeft", ["Left side", "الجانب الأيسر"]),
        photo("photoExtra", ["Extra interior and exterior photos", "صور إضافية داخلية وخارجية"], { optional: true, maxFiles: 6 }),
        documentTile("vehicleLicence", ["Vehicle License (Registration)", "رخصة السيارة"], "id"),
        documentTile("ownershipProof", ["Proof of Ownership (or Authorization)", "إثبات الملكية (أو التفويض)"], "document"),
        documentTile("insurance", ["Insurance Certificate", "وثيقة التأمين"], "shield"),
        documentTile("permit", ["Rental Permit (if required)", "تصريح التأجير (إن لزم)"], "clipboard", { optional: true }),
        documentTile("otherDocs", ["Additional Documents", "مستندات إضافية"], "id", { optional: true, maxFiles: 5 }),
      ],
    },
    {
      title: bi("Pickup & Return Locations", "أماكن الاستلام والتسليم"),
      short: bi("Pickup & Return", "الاستلام والتسليم"),
      icon: "pin",
      description: bi("Choose where your car can be picked up and returned.", "حدد أماكن استلام سيارتك وتسليمها."),
      heroText: bi("Set pickup and return locations and delivery options for your car.", "حدد أماكن الاستلام والتسليم وخيارات التوصيل لسيارتك."),
      groups: [
        { key: "where", items: ["pickupCountry", "pickupCity"] },
        { key: "locations", items: ["list:pickup", "list:returns"] },
        { key: "delivery", items: ["delivery", "deliveryFee"] },
        { key: "return", items: ["differentReturn"] },
      ],
      fields: (v) => [
        { id: "pickupCountry", type: "country", label: bi("Country", "الدولة") },
        { id: "pickupCity", icon: "pin", type: "text", label: bi("City", "المدينة"), maxLength: 80, suggestions: citySuggestions(v.pickupCountry ?? "") },
        { id: "delivery", type: "checkbox", label: bi("Vehicle Delivery to Customer", "توصيل السيارة للعميل"), optional: true, toggle: true, hint: bi("Offer car delivery and pickup at the customer's location.", "قدّم توصيل السيارة واستلامها من مكان العميل.") },
        ...(v.delivery === "1" ? [money("deliveryFee", ["Delivery Fee", "رسوم التوصيل"], { min: 0, icon: "coins" })] : []),
        { id: "differentReturn", type: "checkbox", label: bi("Allow a different return location", "السماح بمكان تسليم مختلف"), optional: true, hint: bi("Let the customer return the car to a location other than the pickup location (fees may apply).", "اسمح للعميل بتسليم السيارة في مكان غير مكان الاستلام (قد تُطبق رسوم).") },
      ],
      lists: (v) => [
        locationList("pickup", ["Pickup locations", "أماكن الاستلام"], ["Pickup location", "مكان الاستلام"], ["Add pickup location", "إضافة مكان استلام"]),
        ...(v.differentReturn === "1" ? [locationList("returns", ["Return locations", "أماكن التسليم"], ["Return location", "مكان التسليم"], ["Add return location", "إضافة مكان تسليم"])] : []),
      ],
    },
    {
      title: bi("Pricing & Availability", "الأسعار والإتاحة"),
      icon: "coins",
      description: bi("Set your rental prices, deposit, and vehicle availability.", "حدد أسعار الإيجار ومبلغ التأمين وإتاحة السيارة."),
      heroText: bi("Set your rental prices, availability, and key terms for your car.", "حدد أسعار الإيجار والإتاحة والشروط الأساسية لسيارتك."),
      groups: [
        { key: "pricing", title: bi("Rental Pricing", "أسعار الإيجار"), items: ["currency", "daily", "weekly", "monthly", "list:seasons"] },
        { key: "settings", title: bi("Rental Settings", "إعدادات الإيجار"), items: ["minDays", "maxDays", "securityDeposit", "extraKmFee", "lateFee"] },
        { key: "calendar", title: bi("Availability Calendar", "تقويم الإتاحة"), items: ["availability", "extra", "list:blocks", "list:periods"] },
      ],
      fields: (v) => [
        { id: "currency", icon: "coins", type: "select", label: bi("Price currency", "عملة الأسعار"), options: priceCurrencyOptions, check: (value, _values, t) => priceCurrencyOptions.some((option) => option.value === value) ? undefined : t("Make a selection.", "اختر قيمة."), hint: bi("Your prices are kept in this currency. Nothing is converted.", "تُحفظ أسعارك بهذه العملة دون أي تحويل.") },
        money("daily", ["Daily Price", "السعر اليومي"], { unit: v.currency }),
        money("weekly", ["Weekly Price", "السعر الأسبوعي"], { unit: v.currency }),
        money("monthly", ["Monthly Price", "السعر الشهري"], { unit: v.currency }),
        money("minDays", ["Minimum Rental Period (days)", "أقل مدة إيجار (أيام)"], { max: 365 }),
        money("maxDays", ["Maximum Rental Period (days)", "أقصى مدة إيجار (أيام)"], { max: 365, check: (value, values, t) => (values.minDays && Number(value) < Number(values.minDays) ? t("The maximum can't be shorter than the minimum.", "لا يمكن أن يكون الأقصى أقل من الأدنى.") : undefined) }),
        money("securityDeposit", ["Security Deposit (refundable)", "مبلغ التأمين (مسترد)"], { min: 0, unit: v.currency, icon: "coins" }),
        money("extraKmFee", ["Extra Kilometer Fee", "رسوم الكيلومتر الإضافي"], { min: 0, unit: v.currency, icon: "gauge" }),
        money("lateFee", ["Late Return Fee", "رسوم التأخير في التسليم"], { min: 0, unit: v.currency, icon: "clock" }),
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
    { title: bi("Rental Terms & Policies", "شروط وسياسات الإيجار"), icon: "document",
      description: bi("Set the rules and policies that will apply to your car rental.", "حدد القواعد والسياسات التي تنطبق على إيجار سيارتك."),
      heroText: bi("Define the rental terms and policies for your car.", "حدد شروط وسياسات الإيجار لسيارتك."),
      groups: [
        { key: "driver", icon: "userOutline", title: bi("Driver Requirements", "متطلبات السائق"), items: ["minAge", "licenceRule"] },
        { key: "fuel", icon: "fuel", title: bi("Fuel Policy", "سياسة الوقود"), items: ["fuelPolicy"] },
        { key: "mileage", icon: "gauge", title: bi("Mileage Policy", "سياسة المسافة"), items: ["mileagePolicy", "kmPerDay"] },
        { key: "cancel", icon: "calendar", title: bi("Cancellation & Refund Policy", "سياسة الإلغاء والاسترداد"), items: ["cancellationPolicy"] },
        { key: "insurance", icon: "shield", title: bi("Insurance Policy", "سياسة التأمين"), items: ["insurancePolicy", "coverageNotes"] },
        { key: "damage", icon: "car", title: bi("Damage & Late Return Policy", "سياسة الأضرار والتأخير"), items: ["latePolicy", "damagePolicy"] },
        { key: "extra", icon: "clipboard", title: bi("Additional Rental Terms", "شروط إيجار إضافية"), items: ["extraTerms"] },
      ],
      fields: (v: Values) => [
      { id: "minAge", icon: "user", type: "number", label: bi("Minimum driver age", "الحد الأدنى لعمر السائق"), min: 18, max: 80 },
      { id: "licenceRule", icon: "id", type: "select", label: bi("Licence requirement", "شرط الرخصة"), options: options(["local", "Local driving licence", "رخصة محلية"], ["international", "International driving licence", "رخصة دولية"], ["either", "Local or international licence", "رخصة محلية أو دولية"]) },
      { id: "fuelPolicy", type: "radio", label: bi("Fuel Policy", "سياسة الوقود"), options: options(["same", "Same to Same", "تسليم بنفس المستوى"], ["full", "Full to Full", "ممتلئ إلى ممتلئ"], ["prepaid", "Prepaid", "مدفوع مقدمًا"]).map((option) => ({ ...option, hint: fuelHints[option.value] })) },
      { id: "mileagePolicy", type: "radio", label: bi("Mileage Policy", "سياسة المسافة"), options: options(["limited", "Limited", "محدودة"], ["unlimited", "Unlimited", "غير محدودة"]) },
      ...(v.mileagePolicy === "limited" ? [money("kmPerDay", ["Kilometres per day", "الكيلومترات في اليوم"])] : []),
      { id: "cancellationPolicy", type: "textarea", label: bi("Cancellation & Refund Policy", "سياسة الإلغاء والاسترداد"), wide: true },
      { id: "insurancePolicy", type: "textarea", label: bi("Insurance Policy", "سياسة التأمين"), wide: true },
      { id: "coverageNotes", type: "textarea", label: bi("Coverage notes", "ملاحظات التغطية"), optional: true, wide: true },
      { id: "latePolicy", type: "textarea", label: bi("Late Return Policy", "سياسة التأخير"), wide: true },
      { id: "damagePolicy", type: "textarea", label: bi("Damage Handling", "التعامل مع الأضرار"), wide: true },
      { id: "extraTerms", type: "textarea", label: bi("Additional Rental Terms", "شروط إيجار إضافية"), optional: true, wide: true },
    ] },
    { title: bi("Review & Submit", "المراجعة والإرسال"), icon: "clipboard",
      description: bi("Please review all the information below and submit your car for approval.", "راجع كل البيانات بالأسفل ثم أرسل سيارتك للموافقة."),
      heroText: bi("Review your details before submitting for approval.", "راجع بياناتك قبل الإرسال للموافقة."),
      fields: () => [
      { id: "assigned", type: "checks", label: bi("Drivers assigned to this vehicle", "السائقون المعينون لهذه السيارة"), options: drivers },
      { id: "acceptAccuracy", type: "checkbox", label: bi("I confirm the vehicle information, photos and documents are accurate.", "أؤكد صحة بيانات السيارة وصورها ومستنداتها.") },
      { id: "acceptTerms", type: "checkbox", label: bi("I accept the Terms & Conditions and the Privacy Policy.", "أوافق على الشروط والأحكام وسياسة الخصوصية.") },
      { id: "acceptLegal", type: "checkbox", label: bi("I declare that I, as the vehicle owner, bear full legal responsibility for any violations related to the listed vehicle.", "أقر بأنني، بصفتي مالك السيارة، أتحمل المسؤولية القانونية الكاملة عن أي مخالفات متعلقة بالسيارة المعروضة.") },
    ], validate: ({ data, t }) => (data.values.assigned && !data.values.assigned.split(",").some((value) => drivers.some((driver) => driver.value === value)) ? { assigned: t("Make a selection.", "اختر قيمة.") } : {}) as Record<string, string> },
  ];
}


const noOwner: FlowData = { values: {}, files: {}, lists: {}, reached: 1 };
const vehiclePhotoIds = ["photoFront", "photoBack", "photoLeft", "photoRight", "photoExtra"];
/** The vehicle's extra answers from the registration design. Existing fields are never replaced. */
const vehicleExtras = (): FieldDef[] => [
  { id: "registrationExpiry", icon: "calendar", type: "date", label: bi("Registration Expiry Date", "تاريخ انتهاء الترخيص"), check: notExpired },
  { id: "insuranceCompany", icon: "shield", type: "text", label: bi("Insurance Company", "شركة التأمين"), maxLength: 80 },
  { id: "insuranceExpiry", icon: "calendar", type: "date", label: bi("Insurance Expiry Date", "تاريخ انتهاء التأمين"), check: notExpired },
];
/** The vehicle documents of the listing (photos stay with the vehicle). */
export const vehicleDocumentFields = (): FieldDef[] => listingSteps(noOwner)[1].fields?.({}).filter((field) => !vehiclePhotoIds.includes(field.id)) ?? [];

/** Step 2 of the individual owner: the whole former vehicle listing (details, photos, locations, pricing, policies) in one place. */
export function vehicleStep(): StepDef {
  const [vehicle, photos, where, pricing, terms] = listingSteps(noOwner);
  const photoDefs = (v: Values) => photos.fields?.(v).filter((field) => vehiclePhotoIds.includes(field.id)) ?? [];
  const titled = (groups: NonNullable<StepDef["groups"]>, title: Bi, icon: IconName) => groups.map((group, index) => (index === 0 ? { ...group, title, icon } : group));
  return {
    title: bi("Vehicle Details", "بيانات السيارة"), icon: "car", blurb: bi("Add your vehicle and its listing", "أضف سيارتك وعرضها"),
    description: bi("Provide your vehicle information, specifications, photos, locations, prices and rental terms.", "أدخل بيانات السيارة ومواصفاتها وصورها وأماكنها وأسعارها وشروط إيجارها."),
    groups: [
      { key: "basic", title: bi("Basic Information", "المعلومات الأساسية"), icon: "car", items: ["brand", "model", "year", "category", "color", "seats", "transmission", "fuel"] },
      { key: "registration", title: bi("Registration & Insurance", "الترخيص والتأمين"), icon: "shield", items: ["plate", "registrationExpiry", "insuranceCompany", "insuranceExpiry"] },
      { key: "details", title: bi("Vehicle Details", "تفاصيل السيارة"), icon: "gear", items: ["vin", "doors", "luggage", "odometer", "description"] },
      { key: "images", title: bi("Vehicle Images", "صور السيارة"), icon: "camera", note: bi("JPG or PNG, up to 10 MB each. The four sides are required.", "JPG أو PNG حتى 10 ميجابايت لكل صورة. الجوانب الأربعة مطلوبة."), items: ["photoFront", "photoBack", "photoLeft", "photoRight", "photoExtra"] },
      ...titled(where.groups ?? [], bi("Pickup & Return Locations", "أماكن الاستلام والتسليم"), "pin"),
      ...(pricing.groups ?? []),
      ...(terms.groups ?? []),
    ],
    fields: (v) => [...(vehicle.fields?.(v) ?? []), ...vehicleExtras(), ...photoDefs(v), ...(where.fields?.(v) ?? []), ...(pricing.fields?.(v) ?? []), ...(terms.fields?.(v) ?? [])],
    lists: (v) => [...(where.lists?.(v) ?? []), ...(pricing.lists?.(v) ?? [])],
    validate: (context) => pricing.validate?.(context) ?? {},
    extra: pricing.extra,
  };
}
