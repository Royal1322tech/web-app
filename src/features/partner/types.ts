/* Declarative model of the partner forms: each wizard step lists its fields and repeatable lists. */
export interface Bi { en: string; ar: string }
export const bi = (en: string, ar: string): Bi => ({ en, ar });
export type Values = Record<string, string>;
export type Errors = Record<string, string>;
export type Translate = (en: string, ar: string) => string;

export interface Option { value: string; label: Bi }
export type FieldType = "heading" | "note" | "text" | "email" | "phone" | "number" | "date" | "textarea" | "country" | "select" | "radio" | "checkbox" | "checks" | "file";
export interface FieldDef {
  id: string;
  type: FieldType;
  label: Bi;
  optional?: boolean;
  options?: Option[];
  hint?: Bi;
  /** Never written to any browser storage and masked on review screens. */
  sensitive?: boolean;
  /** Personal details (names, contacts, addresses, plates): shown on review, never written to browser storage. */
  private?: boolean;
  /** Text fields: suggestions only; anything can be typed. */
  suggestions?: Bi[];
  wide?: boolean;
  ltr?: boolean;
  maxLength?: number;
  min?: number;
  max?: number;
  autoComplete?: string;
  /** File fields: documents allow PDF, images allow photos only. */
  accept?: "documents" | "images";
  maxFiles?: number;
  check?: (value: string, values: Values, t: Translate) => string | undefined;
}
export interface ListDef {
  key: string;
  title: Bi;
  itemName: Bi;
  addLabel: Bi;
  fields: (item: Values) => FieldDef[];
  min?: number;
  max?: number;
  emptyText?: Bi;
}
export interface UploadedFile { id: string; name: string; size: number; url: string; image: boolean }
export type Item = Values & { id: string };
export interface FlowData {
  values: Values;
  files: Record<string, UploadedFile[]>;
  lists: Record<string, Item[]>;
  /** The furthest step the visitor has validly reached. */
  reached: number;
  submittedId?: string;
}
export interface StepContext { data: FlowData; t: Translate }
export interface StepDef {
  title: Bi;
  intro?: Bi;
  fields?: (values: Values) => FieldDef[];
  lists?: (values: Values) => ListDef[];
  extra?: (context: StepContext & { errors: Errors }) => React.ReactNode;
  validate?: (context: StepContext) => Errors;
  /** Review rows for answers that `extra` collects. */
  summary?: (data: FlowData, locale: "en" | "ar") => { label: Bi; value: string }[];
}

export type FlowKey = "agency" | "owner" | "listing";
/** What the tracking screens may show: names and dates only, never identity, licence or bank details. */
export interface Application {
  id: string;
  partner: "agency" | "owner";
  title: string;
  submittedAt: string;
  facts: { label: Bi; value: string }[];
}
