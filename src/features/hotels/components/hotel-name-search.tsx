import { useEffect, useId, useRef, useState, type KeyboardEvent } from "react";
import { b2bSession } from "@/features/auth/b2b-session";
import { useLocale } from "@/features/localization/locale-provider";
import { classifyDestinationError, type DestinationFailure } from "../api/b2b-destinations";
import { HOTEL_QUERY_MAX, HOTEL_QUERY_MIN, fetchHotelSuggestions, suggestionKey, type HotelSuggestion } from "../api/b2b-hotel-suggest";
import styles from "./destination-autocomplete.module.css";

const DEBOUNCE_MS = 400;
type Lookup = { query: string; items?: HotelSuggestion[]; failure?: DestinationFailure };

const failureText: Record<DestinationFailure, [string, string]> = {
  signed_out: ["Sign in to search hotels.", "سجّل الدخول للبحث عن الفنادق."],
  forbidden: ["Your account can't search hotels.", "لا يمكن لحسابك البحث عن الفنادق."],
  rate_limited: ["Too many searches. Wait a moment, then keep typing.", "عمليات بحث كثيرة. انتظر قليلًا ثم تابع الكتابة."],
  unavailable: ["Hotel search isn't available right now. Try again shortly.", "البحث عن الفنادق غير متاح حاليًا. حاول مرة أخرى بعد قليل."],
  network: ["We couldn't reach the server. Check your connection.", "تعذر الوصول إلى الخادم. تحقق من اتصالك."],
};

/**
 * Hotel name field backed by GET /b2b/hotels/suggest. Same behaviour as the destination field:
 * one request 400 ms after typing settles, older requests are cancelled and late replies ignored.
 * Choosing a hotel calls `onSelect`; nothing is searched until then.
 */
export function HotelNameSearch({ onSelect, onTextChange, error, inputId = "hotel-name" }: {
  onSelect: (hotel: HotelSuggestion) => void;
  /** Fired only when the user types/edits the text (not when choosing a suggestion). */
  onTextChange?: (text: string) => void;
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
  const blurTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  const query = text.trim();
  const tooShort = query.length < HOTEL_QUERY_MIN;

  useEffect(() => {
    const timer = setTimeout(() => setSettled(query), DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [query]);

  useEffect(() => {
    if (settled.length < HOTEL_QUERY_MIN) return;
    const controller = new AbortController();
    const token = b2bSession.token();
    const key = `${language}:${settled}`;
    if (!token) { queueMicrotask(() => setLookup({ query: key, failure: "signed_out" })); return; }
    fetchHotelSuggestions(settled, language, { token, signal: controller.signal })
      .then((items) => { if (!controller.signal.aborted) setLookup({ query: key, items }); })
      .catch((reason: unknown) => { if (!controller.signal.aborted) setLookup({ query: key, failure: classifyDestinationError(reason) }); });
    return () => controller.abort();
  }, [settled, language]);

  const current = lookup?.query === `${language}:${query}` && settled === query ? lookup : null;
  const items = current?.items ?? [];
  const loading = !tooShort && !current;
  const expanded = open && !tooShort;

  function choose(hotel: HotelSuggestion) {
    setText(hotel.name);
    setOpen(false);
    setActive(-1);
    onSelect(hotel);
  }

  function onKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === "ArrowDown" && items.length) { event.preventDefault(); setOpen(true); setActive((index) => (index + 1) % items.length); }
    else if (event.key === "ArrowUp" && items.length) { event.preventDefault(); setActive((index) => (index <= 0 ? items.length - 1 : index - 1)); }
    else if (event.key === "Enter") {
      // Enter never submits the destination form behind this field.
      event.preventDefault();
      if (expanded && active >= 0 && items[active]) choose(items[active]);
    }
    else if (event.key === "Escape" && expanded) { event.preventDefault(); setOpen(false); }
  }

  const optionId = (index: number) => `${listId}-option-${index}`;
  const describedBy = error ? `${inputId}-error` : undefined;
  return (
    <div className={styles.box} data-hotel-name-search>
      <input
        id={inputId}
        type="text"
        role="combobox"
        autoComplete="off"
        spellCheck={false}
        maxLength={HOTEL_QUERY_MAX}
        placeholder={t("Type a hotel name", "اكتب اسم الفندق")}
        value={text}
        aria-autocomplete="list"
        aria-expanded={expanded}
        aria-controls={listId}
        aria-activedescendant={expanded && active >= 0 ? optionId(active) : undefined}
        aria-invalid={!!error}
        aria-describedby={describedBy}
        onChange={(event) => { setText(event.target.value); setOpen(true); setActive(-1); onTextChange?.(event.target.value); }}
        // Refocusing cancels a pending close from an earlier blur (e.g. after clicking Search).
        onFocus={() => { clearTimeout(blurTimer.current); setOpen(true); }}
        onClick={() => { clearTimeout(blurTimer.current); setOpen(true); }}
        onBlur={() => { blurTimer.current = setTimeout(() => setOpen(false), 150); }}
        onKeyDown={onKeyDown}
      />
      {expanded && (
        <div className={styles.panel} role="presentation" onMouseDown={(event) => { event.preventDefault(); clearTimeout(blurTimer.current); }}>
          {loading && <p className={styles.state} role="status">{t("Searching hotels…", "جارٍ البحث عن الفنادق…")}</p>}
          {current?.failure && <p className={styles.error} role="alert" data-hotel-name-state={current.failure}>{t(...failureText[current.failure])}</p>}
          {current?.items && items.length === 0 && <p className={styles.state} role="status" data-hotel-name-state="empty">{t("No hotels match. Check the spelling or try another name.", "لا توجد فنادق مطابقة. تحقق من الكتابة أو جرّب اسمًا آخر.")}</p>}
          <ul id={listId} role="listbox" aria-label={t("Hotels", "الفنادق")} className={styles.list} hidden={items.length === 0}>
            {items.map((hotel, index) => (
              <li
                key={suggestionKey(hotel)}
                id={optionId(index)}
                role="option"
                aria-selected={index === active}
                {...(hotel.source === "offline" ? { "data-offline-property-id": hotel.property_id } : { "data-hotel-hid": hotel.hid })}
                className={styles.option}
                onClick={() => choose(hotel)}
                onKeyDown={(event) => { if (event.key === "Enter") choose(hotel); }}
              >
                <b><bdi>{hotel.name}</bdi></b>
                <small><bdi>{[hotel.source === "supplier" && hotel.stars ? t(`${Math.round(hotel.stars)}-star`, `${Math.round(hotel.stars)} نجوم`) : null, hotel.address ?? hotel.city].filter(Boolean).join(" · ")}</bdi></small>
              </li>
            ))}
          </ul>
        </div>
      )}
      {!expanded && !error && query.length > 0 && tooShort && <p className={styles.hint}>{t("Type at least 2 letters.", "اكتب حرفين على الأقل.")}</p>}
      {error && <p id={`${inputId}-error`} className={styles.error} role="alert">{error}</p>}
    </div>
  );
}
