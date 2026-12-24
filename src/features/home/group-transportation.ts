import type { IconName } from "@/components/ui/icon";

/** The Group Transportation service: one definition for the Home page product cards and the Transportation landing. */
export const groupTransportation: { en: string; ar: string; description: string; descriptionAr: string; icon: IconName; image: string; to: string; cta: [en: string, ar: string] } = {
  en: "Group Transportation",
  ar: "نقل المجموعات",
  description: "Organize passenger numbers and destinations in a structured group quotation request.",
  descriptionAr: "نظّم أعداد المسافرين والوجهات في طلب عرض سعر منسق للمجموعة.",
  icon: "people",
  image: "/images/services/group-transportation.jpg",
  to: "/group-quotation",
  cta: ["Prepare an enquiry", "جهز استفسارًا"],
};
