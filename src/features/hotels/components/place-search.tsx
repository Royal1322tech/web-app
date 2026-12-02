import { useEffect, useId, useRef, useState, type KeyboardEvent } from "react";
import { Icon } from "@/components/ui/icon";
import { b2bSession } from "@/features/auth/b2b-session";
import { useLocale } from "@/features/localization/locale-provider";
import { ApiError } from "@/lib/api/client";
import {
  PLACE_QUERY_MIN, PLACE_RADIUS, fetchPlaceDetails, fetchPlaceSuggestions, newPlacesSession,
  type PlaceDetails, type PlaceSuggestion,
} from "../api/b2b-places";
import auto from "./destination-autocomplete.module.css";
import styles from "./results-map-view.module.css";

const DEBOUNCE_MS = 400;
/** Suggestions (and their opaque place IDs) expire after 10 minutes; refresh a little early. */
const SUGGESTION_TTL_MS = 9 * 60_000;
const RADII = [500, 1000, 2000, 5000, 10000] as const;
type Failure = "expired" | "not_found" | "invalid" | "rate_limited" | "unavailable" | "signed_out" | "forbidden" | "network";
type Lookup = { key: string; items?: PlaceSuggestion[]; failure?: Failure; at?: number };

const failureText: Record<Failure, [string, string]> = {
  expired: ["These suggestions expired. We refreshed them; choose the place again.", "انتهت صلاحية الاقتراحات. حدّثناها؛ اختر المكان مرة أخرى."],
  not_found: ["That place is no longer available. Search again.", "هذا المكان لم يعد متاحًا. ابحث مرة أخرى."],
  invalid: ["Check the place name and try again.", "تحقق من اسم المكان وحاول مرة أخرى."],
  rate_limited: ["Too many searches. Wait a moment, then try again.", "عمليات بحث كثيرة. انتظر قليلًا ثم حاول مرة أخرى."],
  unavailable: ["Place search isn't available right now. Try again shortly.", "البحث عن الأماكن غير متاح حاليًا. حاول مرة أخرى بعد قليل."],
  signed_out: ["Sign in to search places.", "سجّل الدخول للبحث عن الأماكن."],
  forbidden: ["Your account can't search places.", "لا يمكن لحسابك البحث عن الأماكن."],
  network: ["We couldn't reach the server. Check your connection.", "تعذر الوصول إلى الخادم. تحقق من اتصالك."],
};

function classify(error: unknown): Failure {
  if (!(error instanceof ApiError)) return "unavailable";
  if (error.status === 404) return "not_found";
  if (error.kind === "validation") return "invalid";
  if (error.kind === "rate_limited") return "rate_limited";
  if (error.kind === "unauthorized") return "signed_out";
  if (error.kind === "forbidden") return "forbidden";
  if (error.kind === "network" || error.kind === "timeout") return "network";
  return "unavailable";
}

/**
 * "Search for a place" (a landmark, hospital, venue…) in the searched destination, then a radius.
 * Suggestions and details go through the Royal backend with one session token per typing session;
 * the token is reused for the details call and replaced after a choice, a clear or a new destination.
 */
export function PlaceSearch({ destination, language, place, onChoose, onRadius, onClear }: {
  destination: string;
  language: "en" | "ar";
  place: { name: string; radius: number } | null;
  onChoose: (place: PlaceDetails, radius: number) => void;
  onRadius: (radius: number) => void;
  onClear: () => void;
}) {
  const { t, locale } = useLocale();
  const listId = useId();
  const [text, setText] = useState("");
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const [settled, setSettled] = useState("");
  const [lookup, setLookup] = useState<Lookup | null>(null);
  const [detailsFailure, setDetailsFailure] = useState<Failure | null>(null);
  const [resolving, setResolving] = useState(false);
  const session = useRef<string | null>(null);
  const [refresh, setRefresh] = useState(0);
  const detailsRequest = useRef<AbortController | null>(null);
  const blurTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const [radius, setRadius] = useState<number>(place?.radius ?? PLACE_RADIUS.default);

  // A new destination starts a new session and drops anything typed for the old one.
  useEffect(() => {
    session.current = null;
    return () => detailsRequest.current?.abort();
  }, [destination]);

  const query = text.trim();
  const tooShort = query.length < PLACE_QUERY_MIN;
  useEffect(() => {
    const timer = setTimeout(() => setSettled(query), DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [query]);

  const key = `${destination}:${language}:${settled}:${refresh}`;
  useEffect(() => {
    if (settled.length < PLACE_QUERY_MIN) return;
    const controller = new AbortController();
    const token = b2bSession.token();
    if (!token) { queueMicrotask(() => setLookup({ key, failure: "signed_out" })); return; }
    session.current ??= newPlacesSession();
    fetchPlaceSuggestions(settled, { destination, language, sessionToken: session.current }, { token, signal: controller.signal, locale: language })
      .then((items) => { if (!controller.signal.aborted) setLookup({ key, items, at: Date.now() }); })
      .catch((reason: unknown) => { if (!controller.signal.aborted) setLookup({ key, failure: classify(reason) }); });
    return () => controller.abort();
  }, [key, settled, destination, language]);

  const current = lookup?.key === `${destination}:${language}:${query}:${refresh}` && settled === query ? lookup : null;
  const items = current?.items ?? [];
  const expanded = open && !tooShort && !resolving;

  function expire() {
    session.current = null;
    setResolving(false); setLookup(null); setOpen(true); setActive(-1);
    setDetailsFailure("expired");
    setRefresh((value) => value + 1);
  }

  function choose(suggestion: PlaceSuggestion) {
    const token = b2bSession.token();
    if (!token) { setDetailsFailure("signed_out"); return; }
    // An expired suggestion list: start a new session and fetch fresh suggestions instead of sending a stale ID.
    if (current?.at && Date.now() - current.at > SUGGESTION_TTL_MS) { expire(); return; }
    detailsRequest.current?.abort();
    const controller = new AbortController();
    detailsRequest.current = controller;
    session.current ??= newPlacesSession();
    setOpen(false); setActive(-1); setResolving(true); setDetailsFailure(null);
    fetchPlaceDetails(suggestion.place_id, { destination, language, sessionToken: session.current }, { token, signal: controller.signal, locale: language })
      .then((details) => {
        if (controller.signal.aborted) return;
        session.current = null; // the session ends with this choice
        setText(""); setResolving(false);
        onChoose(details, radius);
      })
      .catch((reason: unknown) => {
        if (controller.signal.aborted) return;
        setResolving(false);
        if (reason instanceof ApiError && (reason.status === 404 || reason.status === 410)) { expire(); return; }
        session.current = null;
        setDetailsFailure(classify(reason));
      });
  }

  function clear() {
    detailsRequest.current?.abort();
    session.current = null;
    setText(""); setDetailsFailure(null); setResolving(false);
    onClear();
  }

  function onKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === "ArrowDown" && items.length) { event.preventDefault(); setOpen(true); setActive((index) => (index + 1) % items.length); }
    else if (event.key === "ArrowUp" && items.length) { event.preventDefault(); setActive((index) => (index <= 0 ? items.length - 1 : index - 1)); }
    else if (event.key === "Enter") { event.preventDefault(); if (expanded && items[active]) choose(items[active]); }
    else if (event.key === "Escape") setOpen(false);
  }

  const km = new Intl.NumberFormat(locale, { maximumFractionDigits: 1 });
  const radiusLabel = (metres: number) => metres < 1000 ? t(`${metres} m`, `${metres} م`) : t(`${km.format(metres / 1000)} km`, `${km.format(metres / 1000)} كم`);
  const optionId = (index: number) => `${listId}-${index}`;
  const failure = detailsFailure ?? current?.failure ?? null;

  return (
    <div className={styles.placeGroup} data-place-search>
     <div className={styles.location}>
      <label htmlFor="map-place" className={styles.locationLabel}><Icon name="search" />{t("Search for a place", "ابحث عن مكان")}</label>
      <div className={`${styles.locationBox} ${auto.box}`}>
        {place && (
          <span className={styles.chip} data-place-chip>
            <bdi>{place.name}</bdi>
            <button type="button" onClick={clear} title={t("Clear place", "مسح المكان")} aria-label={t(`Clear ${place.name}`, `مسح ${place.name}`)}>×</button>
          </span>
        )}
        <input
          id="map-place"
          type="text"
          role="combobox"
          autoComplete="off"
          maxLength={120}
          value={text}
          placeholder={t("A landmark, hospital or venue", "معلم أو مستشفى أو مكان")}
          aria-autocomplete="list"
          aria-expanded={expanded}
          aria-controls={listId}
          aria-activedescendant={expanded && active >= 0 ? optionId(active) : undefined}
          aria-describedby={failure ? `${listId}-error` : undefined}
          onChange={(event) => { setText(event.target.value); setOpen(true); setActive(-1); setDetailsFailure(null); }}
          onFocus={() => { clearTimeout(blurTimer.current); setOpen(true); }}
          onClick={() => { clearTimeout(blurTimer.current); setOpen(true); }}
          onBlur={() => { blurTimer.current = setTimeout(() => setOpen(false), 150); }}
          onKeyDown={onKeyDown}
        />
        {expanded && (
          <div className={auto.panel} role="presentation" onMouseDown={(event) => event.preventDefault()}>
            {!current && <p className={auto.state} role="status">{t("Searching places…", "جارٍ البحث عن الأماكن…")}</p>}
            {current?.items && items.length === 0 && <p className={auto.state} role="status" data-place-state="empty">{t("No places match. Try another name.", "لا توجد أماكن مطابقة. جرّب اسمًا آخر.")}</p>}
            <ul id={listId} role="listbox" aria-label={t("Places", "الأماكن")} className={auto.list} hidden={items.length === 0}>
              {items.map((item, index) => (
                <li key={item.place_id} id={optionId(index)} role="option" aria-selected={index === active} className={auto.option} data-place-option onClick={() => choose(item)} onKeyDown={(event) => { if (event.key === "Enter") choose(item); }}>
                  <b><bdi>{item.name}</bdi></b>
                  {item.address && <small><bdi>{item.address}</bdi></small>}
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
      {resolving && <p className={styles.note} role="status">{t("Finding this place…", "جارٍ تحديد المكان…")}</p>}
      {failure && (
        <p id={`${listId}-error`} className={`${styles.note} ${auto.error}`} role="alert" data-place-state={failure}>{t(...failureText[failure])}</p>
      )}
     </div>
      <label className={styles.sort}>
        <span className={styles.fieldLabel}>{t("Radius", "النطاق")}</span>
        <select id="map-radius" value={place?.radius ?? radius} onChange={(event) => { const next = Number(event.target.value); setRadius(next); if (place) onRadius(next); }}>
          {RADII.map((metres) => <option key={metres} value={metres}>{radiusLabel(metres)}</option>)}
        </select>
      </label>
    </div>
  );
}
