/*
 * Special requests for a booking draft (docs/b2b-special-requests.md). The API takes one nullable
 * string, `special_requests` (≤256 Unicode code points). Presets are sent with their English labels,
 * in this fixed order, followed by the agent's own text, one per line; the UI language never changes
 * what is sent. Everything here is pure, so the limits can't drift between typing, pasting and presets.
 */
export const SPECIAL_REQUESTS_LIMIT = 256;

export const REQUEST_PRESETS = [
  { id: "king_bed", en: "King size bed", ar: "سرير كينج" },
  { id: "twin_beds", en: "Twin beds", ar: "سريران منفصلان" },
  { id: "honeymoon", en: "Honeymoon", ar: "شهر عسل" },
  { id: "early_check_in", en: "Early check-in", ar: "تسجيل وصول مبكر" },
  { id: "late_check_out", en: "Late check-out", ar: "تسجيل مغادرة متأخر" },
  { id: "mice_group", en: "MICE group", ar: "مجموعة مؤتمرات وفعاليات" },
  { id: "non_smoking", en: "Non-smoking room", ar: "غرفة لغير المدخنين" },
  { id: "high_floor", en: "High floor", ar: "طابق مرتفع" },
  { id: "connecting_rooms", en: "Connecting rooms", ar: "غرف متصلة" },
] as const;
export type RequestPresetId = (typeof REQUEST_PRESETS)[number]["id"];

/** Choosing one of these deselects the other. */
const EXCLUSIVE: Partial<Record<RequestPresetId, RequestPresetId>> = { king_bed: "twin_beds", twin_beds: "king_bed" };

export interface SpecialRequestsValue { presets: RequestPresetId[]; custom: string }
export const emptySpecialRequests: SpecialRequestsValue = { presets: [], custom: "" };

/** Unicode code points (an emoji or an Arabic letter is one), as the backend counts. */
export const codePoints = (value: string) => Array.from(value).length;

const ordered = (presets: readonly RequestPresetId[]) => REQUEST_PRESETS.filter((preset) => presets.includes(preset.id)).map((preset) => preset.en);

/** The lines as entered: presets in the fixed order, then the custom text (when there is any). */
function lines(value: SpecialRequestsValue) {
  return [...ordered(value.presets), ...(value.custom.length ? [value.custom] : [])];
}

/** Counted against the limit: labels, newline separators and the custom text exactly as typed. */
export const specialRequestsCount = (value: SpecialRequestsValue) => codePoints(lines(value).join("\n"));

/** What is sent: the combined text, trimmed; null when there is nothing to send. */
export function combineSpecialRequests(value: SpecialRequestsValue): string | null {
  const custom = value.custom.trim();
  const parts = [...ordered(value.presets), ...(custom ? [custom] : [])];
  const combined = parts.join("\n").trim();
  return combined ? combined : null;
}

/** Code points left for the custom text given the selected presets (one newline separates them). */
export function customAllowance(presets: readonly RequestPresetId[]) {
  const labels = ordered(presets);
  return SPECIAL_REQUESTS_LIMIT - codePoints(labels.join("\n")) - (labels.length ? 1 : 0);
}

/**
 * Selecting or clearing one preset, applied all at once (the King/Twin exclusion included). Returns null
 * when the result wouldn't fit: the caller keeps the previous selection and text unchanged.
 */
export function togglePreset(value: SpecialRequestsValue, id: RequestPresetId): SpecialRequestsValue | null {
  if (value.presets.includes(id)) return { ...value, presets: value.presets.filter((other) => other !== id) };
  const partner = EXCLUSIVE[id];
  const next = { ...value, presets: [...value.presets.filter((other) => other !== partner), id] };
  return specialRequestsCount(next) <= SPECIAL_REQUESTS_LIMIT ? next : null;
}

/** A typed change to the custom text: accepted only while everything still fits (never cut down). */
export function acceptCustom(value: SpecialRequestsValue, custom: string): SpecialRequestsValue | null {
  return codePoints(custom) <= customAllowance(value.presets) ? { ...value, custom } : null;
}

/**
 * A paste into the custom text, replacing [start, end): as much of the pasted text as fits is inserted;
 * the text already there is never shortened. Offsets are UTF-16 (as the textarea reports them).
 */
export function pasteCustom(value: SpecialRequestsValue, pasted: string, start: number, end: number): { value: SpecialRequestsValue; caret: number; shortened: boolean } | null {
  const before = value.custom.slice(0, start), after = value.custom.slice(end);
  const room = customAllowance(value.presets) - codePoints(before) - codePoints(after);
  if (room <= 0) return null;
  const fits = Array.from(pasted).slice(0, room).join("");
  if (!fits) return null;
  return { value: { ...value, custom: before + fits + after }, caret: before.length + fits.length, shortened: fits.length < pasted.length };
}

