import type { IconName } from "@/components/ui/icon";

/* Declarative model of the partner forms: each wizard step lists its fields and repeatable lists. */
export interface Bi { en: string; ar: string }
export const bi = (en: string, ar: string): Bi => ({ en, ar });
export type Values = Record<string, string>;
export type Errors = Record<string, string>;
export type Translate = (en: string, ar: string) => string;

export interface Option { value: string; label: Bi; hint?: Bi }
export type FieldType = "heading" | "note" | "text" | "email" | "phone" | "number" | "date" | "textarea" | "country" | "select" | "combo" | "radio" | "checkbox" | "checks" | "file";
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
  /* Presentation only (Car Owner design). */
  icon?: IconName;
  /** Text inside the empty round upload (default: Upload Photo). */
  uploadLabel?: Bi;
  /** File fields drawn as a round photo upload. */
  round?: boolean;
  /** File fields drawn as upload tiles. */
  tile?: boolean;
  /** Checkboxes drawn as a switch. */
  toggle?: boolean;
  /** Text shown inside the input, before the value: the chosen currency. */
  unit?: string;
  /**
   * Kept for a later API version: hidden, and left out of validation and review, while the current API
   * has nowhere to save it (see `deferred.ts`).
   */
  deferred?: boolean;
  /** File fields: the server requires an expiry date with this document (stored as `<id>Expiry`). */
  expiry?: boolean;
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
export type UploadStatus = "queued" | "uploading" | "done" | "failed";
/** A chosen file. `file` is held in memory only, until the server has it. */
export interface UploadedFile { id: string; name: string; size: number; url: string; image: boolean; file?: File; status?: UploadStatus; error?: string }
export type Item = Values & { id: string };
export interface FlowData {
  values: Values;
  files: Record<string, UploadedFile[]>;
  lists: Record<string, Item[]>;
  /** The furthest step the visitor has validly reached. */
  reached: number;
  submittedId?: string;
}
/** A titled card of the Car Owner design: field ids, `list:key` or `extra`. */
export interface Group { key: string; title?: Bi; icon?: IconName; note?: Bi; items: string[] }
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
  /* Presentation only (Car Owner design): heading, hero line, cards, side column and review thumbnails. */
  icon?: IconName;
  short?: Bi;
  /** One line under the step's name in the progress list. */
  blurb?: Bi;
  description?: Bi;
  heroText?: Bi;
  groups?: Group[];
  aside?: (context: StepContext) => React.ReactNode;
  media?: (data: FlowData) => React.ReactNode;
  /** Replaces the step's cards with its own body (tables, drawers, document groups, review). Validation still uses fields, lists and validate. */
  body?: (context: StepContext & { errors: Errors; go: (step: number) => void; binding: import("./fields").Binding }) => React.ReactNode;
}

export type FlowKey = "agency" | "owner";
/** What the tracking screens may show: names and dates only, never identity, licence or bank details. */
export interface Application {
  /** The server's application id (not a credential). */
  id: string;
  /** The server's application number, shown to the applicant. */
  number: string;
  /** The last status the server reported. */
  status: string;
  partner: "agency" | "owner";
  title: string;
  submittedAt: string;
  facts: { label: Bi; value: string }[];
  /** Counts of what was submitted (names and numbers only). */
  vehicles?: number;
  drivers?: number;
  documents?: number;
}
