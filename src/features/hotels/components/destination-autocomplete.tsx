import { Fragment, useEffect, useId, useRef, useState, type KeyboardEvent } from "react";
import { b2bSession } from "@/features/auth/b2b-session";
import { useLocale } from "@/features/localization/locale-provider";
import {
  DESTINATION_QUERY_MAX,
  DESTINATION_QUERY_MIN,
  classifyDestinationError,
  fetchDestinations,
  rememberDestination,
  type ApiDestination,
  type DestinationFailure,
  type DestinationLookup,
} from "../api/b2b-destinations";
import type { OfflineProperty } from "../api/offline-property";
import { destinationName } from "../lib/destination-name";
import styles from "./destination-autocomplete.module.css";

const DEBOUNCE_MS = 400;
type Lookup = { query: string; result?: DestinationLookup; failure?: DestinationFailure };
/** One row of the list: a supplier city/region, or a Royal offline property (a direct hotel pick). */
type Option = { kind: "destination"; destination: ApiDestination } | { kind: "property"; property: OfflineProperty };
const optionKey = (option: Option) => (option.kind === "destination" ? option.destination.id : `offline:${option.property.property_id}`);

const failureText: Record<DestinationFailure, [string, string]> = {
  signed_out: ["Sign in to search destinations.", "سجّل الدخول للبحث عن الوجهات."],
  forbidden: ["Your account can't search hotels.", "لا يمكن لحسابك البحث عن الفنادق."],
  rate_limited: ["Too many searches. Wait a moment, then keep typing.", "عمليات بحث كثيرة. انتظر قليلًا ثم تابع الكتابة."],
  unavailable: ["Destination search isn't available right now. Try again shortly.", "البحث عن الوجهات غير متاح حاليًا. حاول مرة أخرى بعد قليل."],
  network: ["We couldn't reach the server. Check your connection.", "تعذر الوصول إلى الخادم. تحقق من اتصالك."],
};

/**
 * Destination field backed by GET /b2b/destinations (API builds). Typing waits 400 ms before one
 * request; a newer query cancels the older request and late replies are ignored. Choosing a result
 * stores its ID (never the display name) through `onChange`.
 * Matching Royal offline properties are listed as their own group of direct hotel picks. Choosing one
 * calls `onProperty` (and clears the destination); typing or choosing a city calls `onProperty(null)`.
 * Without `onProperty` the properties group is not offered.
 */
export function DestinationAutocomplete({ value, onChange, onProperty, error, inputId = "destination" }: {
  value: string;
  onChange: (id: string) => void;
  onProperty?: (property: OfflineProperty | null) => void;
  error?: string;
  inputId?: string;
}) {
  const { t, locale } = useLocale();
  const language = locale === "ar" ? "ar" : "en";
  const listId = useId();
  const [text, setText] = useState("");
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const [settled, setSettled] = useState("");
  const [lookup, setLookup] = useState<Lookup | null>(null);
  const [label, setLabel] = useState<string | null>(null);
  const blurTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  // The visible text follows the chosen destination until the user types something else.
  const shown = label ?? (text || (value ? destinationName(value, locale) ?? "" : ""));
  const query = text.trim();
  const tooShort = query.length < DESTINATION_QUERY_MIN;

  useEffect(() => {
    const timer = setTimeout(() => setSettled(query), DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [query]);

  useEffect(() => {
    if (settled.length < DESTINATION_QUERY_MIN) return;
    const controller = new AbortController();
    const token = b2bSession.token();
    const key = `${language}:${settled}`;
    if (!token) { queueMicrotask(() => setLookup({ query: key, failure: "signed_out" })); return; }
    fetchDestinations(settled, language, { token, signal: controller.signal })
      .then((result) => { if (!controller.signal.aborted) setLookup({ query: key, result }); })
      .catch((reason: unknown) => { if (!controller.signal.aborted) setLookup({ query: key, failure: classifyDestinationError(reason) }); });
    return () => controller.abort();
  }, [settled, language]);

  const current = lookup?.query === `${language}:${query}` && settled === query ? lookup : null;
  const options: Option[] = [
    ...(current?.result?.destinations ?? []).map((destination): Option => ({ kind: "destination", destination })),
    ...(onProperty ? current?.result?.offlineProperties ?? [] : []).map((property): Option => ({ kind: "property", property })),
  ];
  const hasProperties = options.some((option) => option.kind === "property");
  const hasDestinations = options.some((option) => option.kind === "destination");
  const loading = !tooShort && !current;
  const expanded = open && !tooShort && label === null;

  function choose(destination: ApiDestination) {
    rememberDestination(destination, language);
    setLabel(destination.country ? `${destination.name}, ${destination.country}` : destination.name);
    setText("");
    setOpen(false);
    setActive(-1);
    onProperty?.(null);
    onChange(destination.id);
  }

  function chooseProperty(property: OfflineProperty) {
    setLabel(property.name);
    setText("");
    setOpen(false);
    setActive(-1);
    if (value) onChange("");
    onProperty?.(property);
  }

  const pick = (option: Option) => (option.kind === "destination" ? choose(option.destination) : chooseProperty(option.property));

  function onKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === "ArrowDown" && options.length) { event.preventDefault(); setOpen(true); setActive((index) => (index + 1) % options.length); }
    else if (event.key === "ArrowUp" && options.length) { event.preventDefault(); setActive((index) => (index <= 0 ? options.length - 1 : index - 1)); }
    else if (event.key === "Enter" && expanded && active >= 0 && options[active]) { event.preventDefault(); pick(options[active]); }
    else if (event.key === "Escape" && expanded) { event.preventDefault(); setOpen(false); }
  }

  const optionId = (index: number) => `${listId}-option-${index}`;
  return (
    <div className={styles.box} data-destination-autocomplete data-value={value || undefined}>
      <input
        id={inputId}
        type="text"
        role="combobox"
        autoComplete="off"
        spellCheck={false}
        maxLength={DESTINATION_QUERY_MAX}
        placeholder={t("City or region", "مدينة أو منطقة")}
        value={shown}
        aria-autocomplete="list"
        aria-expanded={expanded}
        aria-controls={listId}
        aria-activedescendant={expanded && active >= 0 ? optionId(active) : undefined}
        aria-invalid={!!error}
        aria-describedby={error ? `${inputId}-error` : undefined}
        onChange={(event) => {
          setText(event.target.value);
          setLabel(null);
          setOpen(true);
          setActive(-1);
          if (value) onChange("");
          onProperty?.(null);
        }}
        onFocus={() => setOpen(true)}
        onBlur={() => { blurTimer.current = setTimeout(() => setOpen(false), 150); }}
        onKeyDown={onKeyDown}
      />
      {expanded && (
        // Keeps focus in the input while an option is clicked (keyboard users stay in the input).
        <div className={styles.panel} role="presentation" onMouseDown={(event) => { event.preventDefault(); clearTimeout(blurTimer.current); }}>
          {loading && <p className={styles.state} role="status">{t("Searching destinations…", "جارٍ البحث عن الوجهات…")}</p>}
          {current?.failure && <p className={styles.error} role="alert" data-destination-state={current.failure}>{t(...failureText[current.failure])}</p>}
          {current?.result && options.length === 0 && <p className={styles.state} role="status" data-destination-state="empty">{t("No destinations match. Check the spelling or try another city.", "لا توجد وجهات مطابقة. تحقق من الكتابة أو جرّب مدينة أخرى.")}</p>}
          {current?.result && !current.result.supplierAvailable && options.length > 0 && <p className={styles.state} role="status" data-destination-state="supplier_unavailable">{t("City and region results aren't available right now. Matching hotels are shown below.", "نتائج المدن والمناطق غير متاحة حاليًا. تظهر الفنادق المطابقة أدناه.")}</p>}
          <ul id={listId} role="listbox" aria-label={hasProperties && !hasDestinations ? t("Hotels", "الفنادق") : t("Destinations", "الوجهات")} className={styles.list} hidden={options.length === 0}>
            {options.map((option, index) => (
              <Fragment key={optionKey(option)}>
                {/* Group headings only label the two groups when both appear; they are not options. */}
                {hasProperties && hasDestinations && index === 0 && <li role="presentation" className={styles.group}>{t("Cities and regions", "المدن والمناطق")}</li>}
                {hasProperties && hasDestinations && option.kind === "property" && options[index - 1]?.kind === "destination" && <li role="presentation" className={styles.group} data-offline-group>{t("Hotels", "الفنادق")}</li>}
                <li
                  id={optionId(index)}
                  role="option"
                  aria-selected={index === active}
                  {...(option.kind === "destination" ? { "data-destination-id": option.destination.id } : { "data-offline-property-id": option.property.property_id })}
                  className={styles.option}
                  onClick={() => pick(option)}
                  onKeyDown={(event) => { if (event.key === "Enter") pick(option); }}
                >
                  {option.kind === "destination" ? (
                    <>
                      <b><bdi>{option.destination.name}</bdi></b>
                      <small><bdi>{[option.destination.parent, option.destination.country].filter(Boolean).join(" · ")}</bdi></small>
                    </>
                  ) : (
                    <>
                      <b><bdi>{option.property.name}</bdi></b>
                      <small><bdi>{[t("Hotel", "فندق"), option.property.address ?? option.property.city].filter(Boolean).join(" · ")}</bdi></small>
                    </>
                  )}
                </li>
              </Fragment>
            ))}
          </ul>
        </div>
      )}
      {!expanded && !value && !error && query.length > 0 && tooShort && <p className={styles.hint}>{t("Type at least 2 letters.", "اكتب حرفين على الأقل.")}</p>}
    </div>
  );
}
