/*
 * What "List your car" is still waiting for. Both stay empty until they really exist: nothing here sends
 * data, makes up a confirmation or links to a page that isn't there.
 */
import type { Application } from "./model";

/** What the server confirms once it has received an application. */
export interface Receipt {
  /** When the server received it (ISO 8601), if it says. */
  submittedAt?: string;
}

/**
 * Sends the application. It must resolve only after the server confirms receipt, and reject otherwise.
 * null while there is no endpoint: the wizard then ends with "Copy summary" / "Send on WhatsApp", and the
 * "Application submitted" screen can't be reached.
 */
export const submitApplication: ((application: Application) => Promise<Receipt>) | null = null;

export interface Agreement { id: "terms" | "partner"; en: string; ar: string; url: string | null }

/**
 * Set each `url` to the published document to activate its link. Applicants are asked to accept them only
 * once both have a url and `submitApplication` exists.
 */
export const agreements: Agreement[] = [
  { id: "terms", en: "Terms & Conditions", ar: "الشروط والأحكام", url: null },
  { id: "partner", en: "Partner Agreement", ar: "اتفاقية الشريك", url: null },
];
