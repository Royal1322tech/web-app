import type { Bilingual, Country, CancellationPolicyInfo, Vehicle } from "./types";

/* Temporary catalogue (no supplier data yet); ratings and reviews are left out until real ones exist. Coordinates are city and airport centres (for the map only). */
export const countries: Country[] = [
  { id: "eg", name: { en: "Egypt", ar: "مصر" }, dial: "+20", cities: [
    { id: "cairo", name: { en: "Cairo", ar: "القاهرة" }, lat: 30.0444, lng: 31.2357, airport: { code: "CAI", name: { en: "Cairo International Airport (CAI)", ar: "مطار القاهرة الدولي (CAI)" }, lat: 30.1219, lng: 31.4056 } },
    { id: "alexandria", name: { en: "Alexandria", ar: "الإسكندرية" }, lat: 31.2001, lng: 29.9187, airport: { code: "HBE", name: { en: "Borg El Arab Airport (HBE)", ar: "مطار برج العرب (HBE)" }, lat: 30.9177, lng: 29.6964 } },
    { id: "hurghada", name: { en: "Hurghada", ar: "الغردقة" }, lat: 27.2579, lng: 33.8116, airport: { code: "HRG", name: { en: "Hurghada International Airport (HRG)", ar: "مطار الغردقة الدولي (HRG)" }, lat: 27.1783, lng: 33.7994 } },
    { id: "sharm", name: { en: "Sharm El Sheikh", ar: "شرم الشيخ" }, lat: 27.9158, lng: 34.33, airport: { code: "SSH", name: { en: "Sharm El Sheikh International Airport (SSH)", ar: "مطار شرم الشيخ الدولي (SSH)" }, lat: 27.9773, lng: 34.3948 } },
  ] },
  { id: "ae", name: { en: "United Arab Emirates", ar: "الإمارات العربية المتحدة" }, dial: "+971", cities: [
    { id: "dubai", name: { en: "Dubai", ar: "دبي" }, lat: 25.2048, lng: 55.2708, airport: { code: "DXB", name: { en: "Dubai International Airport (DXB)", ar: "مطار دبي الدولي (DXB)" }, lat: 25.2532, lng: 55.3657 } },
    { id: "abudhabi", name: { en: "Abu Dhabi", ar: "أبوظبي" }, lat: 24.4539, lng: 54.3773, airport: { code: "AUH", name: { en: "Zayed International Airport (AUH)", ar: "مطار زايد الدولي (AUH)" }, lat: 24.433, lng: 54.6511 } },
  ] },
  { id: "sa", name: { en: "Saudi Arabia", ar: "المملكة العربية السعودية" }, dial: "+966", cities: [
    { id: "riyadh", name: { en: "Riyadh", ar: "الرياض" }, lat: 24.7136, lng: 46.6753, airport: { code: "RUH", name: { en: "King Khalid International Airport (RUH)", ar: "مطار الملك خالد الدولي (RUH)" }, lat: 24.9576, lng: 46.6988 } },
    { id: "jeddah", name: { en: "Jeddah", ar: "جدة" }, lat: 21.4858, lng: 39.1925, airport: { code: "JED", name: { en: "King Abdulaziz International Airport (JED)", ar: "مطار الملك عبدالعزيز الدولي (JED)" }, lat: 21.6796, lng: 39.1565 } },
  ] },
];
export const dialCodes = ["+20", "+971", "+966", "+44", "+1"] as const;

const baseInclusions: Bilingual[] = [
  { en: "Professional driver", ar: "سائق محترف" },
  { en: "Fuel included", ar: "الوقود مشمول" },
  { en: "Tolls & airport fees", ar: "الرسوم ورسوم المطار" },
];
const tariff = (hour: number) => ({ hour: hour * 100, halfDay: Math.round(hour * 4.4) * 100, fullDay: Math.round(hour * 7.5) * 100, transfer: Math.round(hour * 2.2) * 100, intercity: Math.round(hour * 9) * 100 });

export const vehicles: Vehicle[] = [
  { id: "economy-sedan", name: { en: "Economy car (or similar)", ar: "سيارة اقتصادية (أو مماثلة)" }, category: "economy", seats: 3, bags: 2, transmission: "automatic", features: ["ac"], images: ["/images/rental/categories/economy.webp"],
    inclusions: baseInclusions, overview: { en: "An efficient, comfortable car for short city trips and airport transfers with a professional driver.", ar: "سيارة اقتصادية ومريحة للرحلات داخل المدينة ونقل المطار مع سائق محترف." }, specs: { model: { en: "Compact sedan class", ar: "فئة السيدان الصغيرة" }, fuel: { en: "Petrol", ar: "بنزين" }, doors: 4 }, tariff: tariff(18) },
  { id: "luxury-sedan", name: { en: "Luxury sedan (or similar)", ar: "سيدان فاخرة (أو مماثلة)" }, category: "luxury", seats: 3, bags: 2, transmission: "automatic", features: ["ac", "wifi", "leather", "water", "usb"], images: ["/images/rental/categories/luxury.webp", "/images/rental/hero-sedan-motion.jpg"],
    inclusions: [...baseInclusions, { en: "Meet & greet (airport)", ar: "استقبال في المطار" }, { en: "Free waiting time (up to 60 min)", ar: "انتظار مجاني (حتى 60 دقيقة)" }], overview: { en: "A refined sedan for executives and VIP guests, with leather seating and onboard comforts.", ar: "سيدان راقية لكبار الزوار ورجال الأعمال مع مقاعد جلدية ومزايا إضافية." }, specs: { model: { en: "Executive sedan class", ar: "فئة السيدان التنفيذية" }, year: 2024, fuel: { en: "Petrol", ar: "بنزين" }, doors: 4 }, tariff: tariff(30) },
  { id: "premium-suv", name: { en: "Premium SUV (or similar)", ar: "دفع رباعي فاخرة (أو مماثلة)" }, category: "suv", seats: 5, bags: 4, transmission: "automatic", features: ["ac", "wifi", "large_luggage", "usb"], images: ["/images/rental/categories/suv.webp"],
    inclusions: [...baseInclusions, { en: "Meet & greet (airport)", ar: "استقبال في المطار" }], overview: { en: "A spacious SUV for families and small groups, with room for luggage.", ar: "سيارة دفع رباعي واسعة للعائلات والمجموعات الصغيرة مع مساحة للحقائب." }, specs: { model: { en: "Full-size SUV class", ar: "فئة الدفع الرباعي الكبيرة" }, year: 2023, fuel: { en: "Petrol", ar: "بنزين" }, doors: 5 }, tariff: tariff(34) },
  { id: "family-car", name: { en: "Family car (or similar)", ar: "سيارة عائلية (أو مماثلة)" }, category: "family", seats: 7, bags: 5, transmission: "automatic", features: ["ac", "child_seat", "large_luggage"], images: ["/images/rental/categories/family.webp"],
    inclusions: baseInclusions, overview: { en: "A seven-seat people carrier with a child seat on request.", ar: "سيارة بسبعة مقاعد مع مقعد أطفال عند الطلب." }, specs: { model: { en: "People carrier class", ar: "فئة السيارات العائلية" }, year: 2024, fuel: { en: "Petrol", ar: "بنزين" }, doors: 5 }, tariff: tariff(38) },
  { id: "passenger-van", name: { en: "Passenger van (or similar)", ar: "فان ركاب (أو مماثلة)" }, category: "van", seats: 8, bags: 8, transmission: "automatic", features: ["ac", "wifi", "large_luggage"], images: ["/images/rental/categories/van.webp"],
    inclusions: baseInclusions, overview: { en: "A van for groups of up to eight with generous luggage space.", ar: "فان لمجموعات حتى ثمانية أشخاص مع مساحة واسعة للحقائب." }, specs: { model: { en: "Passenger van class", ar: "فئة الفانات" }, fuel: { en: "Diesel", ar: "ديزل" }, doors: 4 }, tariff: tariff(45) },
  { id: "minibus", name: { en: "Minibus (or similar)", ar: "ميني باص (أو مماثلة)" }, category: "minibus", seats: 16, bags: 10, transmission: "manual", features: ["ac", "large_luggage"], images: ["/images/rental/categories/minibus.webp"],
    overview: { en: "A minibus for larger groups and event transfers.", ar: "ميني باص للمجموعات الكبيرة وانتقالات الفعاليات." }, specs: { model: { en: "Minibus class", ar: "فئة الميني باص" }, fuel: { en: "Diesel", ar: "ديزل" } }, tariff: tariff(70) },
];

export const cancellationPolicy: CancellationPolicyInfo = {
  type: "free", hoursBefore: 24,
  title: { en: "Free cancellation", ar: "إلغاء مجاني" },
  text: { en: "Cancel up to 24 hours before the pick-up time for a full refund.", ar: "يمكن الإلغاء حتى 24 ساعة قبل موعد الاستلام مع استرداد كامل." },
};
export const tripPolicy: Bilingual[] = [
  { en: "Be ready at the pick-up location at the scheduled time.", ar: "كن جاهزًا في موقع الاستلام في الموعد المحدد." },
  { en: "Extra waiting time beyond the included period may be charged.", ar: "قد يُحتسب وقت الانتظار الإضافي بعد المدة المشمولة." },
  { en: "The service includes a professional driver; fuel is included in the fare.", ar: "تشمل الخدمة سائقًا محترفًا، والوقود مشمول في السعر." },
  { en: "Vehicle model may vary within the same class.", ar: "قد يختلف طراز السيارة ضمن الفئة نفسها." },
];
