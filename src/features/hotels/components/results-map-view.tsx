import { lazy, Suspense, useEffect, useId, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { Icon } from "@/components/ui/icon";
import { b2bSession } from "@/features/auth/b2b-session";
import type { HotelSearchCriteria } from "@/features/home/schemas/hotel-search.schema";
import { useLocale } from "@/features/localization/locale-provider";
import { ApiError } from "@/lib/api/client";
import { fetchAreaMap, fetchHotelAreas, toMapRequest, type AreaMapResult, type HotelArea, type MapTarget } from "../api/b2b-hotel-map";
import { haversineKm, type GeoPoint } from "../lib/geo";
import { roomsPath, type RoomsHotelSummary } from "../lib/rooms-route";
import { stayQuery } from "../lib/stay-query";
import type { AreaMapMarker, MapCentre } from "./api-area-map";
import { MapBoundary } from "./hotel-location";
import { ViewLocationButton } from "./view-location-button";
import styles from "./results-map-view.module.css";

const ApiAreaMap = lazy(() => import("./api-area-map"));

/** URL parameters of the map view. They never hold the user's coordinates. */
export const MAP_VIEW_PARAMS = ["view", "area", "near"] as const;
const NO_AREA = "none";
const CITY_SLUG = /^[a-z][a-z0-9-]{1,39}$/;

type AreasState = { key: string; areas: HotelArea[]; defaultArea: string | null; failed?: boolean };
type MapFailure = "not_mappable" | "unavailable" | "rate_limited" | "signed_out" | "network";
type MapState = { key: string; result?: AreaMapResult; failure?: MapFailure };
type GeoState = { point: GeoPoint } | { failed: "denied" | "unavailable" };
type Sort = "distance" | "supplier";

const failureText: Record<MapFailure, [string, string]> = {
  not_mappable: ["The map isn't available for this destination yet.", "الخريطة غير متاحة لهذه الوجهة بعد."],
  unavailable: ["Hotels for the map aren't available right now. Try again shortly.", "فنادق الخريطة غير متاحة حاليًا. حاول مرة أخرى بعد قليل."],
  rate_limited: ["Too many searches. Wait a moment, then try again.", "عمليات بحث كثيرة. انتظر قليلًا ثم حاول مرة أخرى."],
  signed_out: ["Sign in to search hotels.", "سجّل الدخول للبحث عن الفنادق."],
  network: ["We couldn't reach the server. Check your connection.", "تعذر الوصول إلى الخادم. تحقق من اتصالك."],
};

/**
 * "View on map" for the current search (same destination, dates and guests). Split view: hotel
 * list on one side, a sticky map on the other. The Location filter preselects the city's default
 * area (removable); another area of the city can be typed; or the user's current location can be
 * used. That location stays in this browser: it is never sent, stored, put in the URL or logged.
 */
export function ResultsMapView({ criteria, destinationName }: { criteria: HotelSearchCriteria; destinationName: string }) {
  const { t, locale } = useLocale();
  const language = locale === "ar" ? "ar" : "en";
  const [params, setParams] = useSearchParams();
  const destination = criteria.destination;
  const city = CITY_SLUG.test(destination) ? destination : null;
  const areaParam = params.get("area");
  const near = params.get("near") === "me";

  // 1) The city's curated areas (and its default area).
  const areasKey = `${city ?? ""}:${language}`;
  const [areasState, setAreasState] = useState<AreasState | null>(null);
  useEffect(() => {
    if (!city) return;
    const controller = new AbortController();
    const token = b2bSession.token();
    if (!token) { queueMicrotask(() => setAreasState({ key: areasKey, areas: [], defaultArea: null, failed: true })); return; }
    fetchHotelAreas(city, { token, signal: controller.signal, locale: language })
      .then(({ areas, defaultArea }) => { if (!controller.signal.aborted) setAreasState({ key: areasKey, areas: areas.filter((area) => area.city === city), defaultArea }); })
      .catch(() => { if (!controller.signal.aborted) setAreasState({ key: areasKey, areas: [], defaultArea: null, failed: true }); });
    return () => controller.abort();
  }, [city, areasKey, language]);
  const areasReady = !city || areasState?.key === areasKey;
  const areas = city && areasState?.key === areasKey ? areasState.areas : [];
  const defaultArea = city && areasState?.key === areasKey ? areasState.defaultArea : null;

  // 2) The selected area: none with "near me" or after removing the chip; else the URL's, else the default.
  const selected = near || areaParam === NO_AREA ? null
    : areas.find((area) => area.slug === (areaParam ?? defaultArea)) ?? null;

  // 3) One map request for the area, or for the whole destination (city mode).
  const target: MapTarget = selected ? { area: selected.slug, destination } : { destination };
  // The request body is the key: it holds the target, the stay and the language (never the user's location).
  const mapKey = areasReady ? JSON.stringify(toMapRequest(target, criteria, language)) : null;
  const [mapState, setMapState] = useState<MapState | null>(null);
  useEffect(() => {
    if (mapKey === null) return;
    const controller = new AbortController();
    const token = b2bSession.token();
    if (!token) { queueMicrotask(() => setMapState({ key: mapKey, failure: "signed_out" })); return; }
    fetchAreaMap(JSON.parse(mapKey) as ReturnType<typeof toMapRequest>, { token, signal: controller.signal, locale: language })
      .then((result) => { if (!controller.signal.aborted) setMapState({ key: mapKey, result }); })
      .catch((error: unknown) => { if (!controller.signal.aborted) setMapState({ key: mapKey, failure: classify(error) }); });
    return () => controller.abort();
  }, [mapKey, language]);
  const current = mapState !== null && mapState.key === mapKey ? mapState : null;
  // While another area loads, the previous map stays on screen (no blank block); a failure replaces it.
  const result = current ? current.result ?? null : mapState?.result ?? null;

  // 4) The user's location, only while "near=me" is on. Read in the browser and kept in memory.
  const [geo, setGeo] = useState<GeoState | null>(null);
  useEffect(() => {
    if (!near || geo) return;
    if (typeof navigator === "undefined" || !navigator.geolocation || !window.isSecureContext) {
      queueMicrotask(() => setGeo({ failed: "unavailable" }));
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (position) => setGeo({ point: { latitude: position.coords.latitude, longitude: position.coords.longitude } }),
      (error) => setGeo({ failed: error.code === error.PERMISSION_DENIED ? "denied" : "unavailable" }),
      { enableHighAccuracy: false, timeout: 10000, maximumAge: 300000 },
    );
  }, [near, geo]);
  const user = near && geo && "point" in geo ? geo.point : null;
  const geoFailed = near && geo && "failed" in geo ? geo.failed : null;
  const locating = near && !geo;

  // 5) Distances (haversine, km with one decimal) from the user, the area centre or the city centre.
  const reference = result?.reference ?? null;
  const from: GeoPoint | null = user ?? reference;
  const referenceLabel = user ? t("from your location", "من موقعك")
    : reference?.type === "area" ? t(`from the centre of ${reference.name_en}`, `من وسط ${reference.name_ar}`)
    : t("from the city centre", "من وسط المدينة");
  const oneDecimal = useMemo(() => new Intl.NumberFormat(locale, { minimumFractionDigits: 1, maximumFractionDigits: 1 }), [locale]);
  const formatDistance = (km: number) => oneDecimal.format(km);
  const [sort, setSort] = useState<Sort>("distance");
  const markers: AreaMapMarker[] = useMemo(() => {
    if (!result || !from) return [];
    const query = stayQuery(criteria);
    const list = result.data.hotels.map((hotel) => {
      const summary: RoomsHotelSummary = { hid: hotel.hid, name: hotel.name, address: hotel.address, stars: hotel.stars, image: hotel.image, latitude: hotel.latitude, longitude: hotel.longitude };
      return { hotel, distanceKm: haversineKm(from, hotel), href: roomsPath(hotel.hid, query), state: { hotel: summary } };
    });
    return sort === "distance" ? [...list].sort((a, b) => a.distanceKm - b.distanceKm) : list;
  }, [result, from, sort, criteria]);

  // 6) Card <-> pin highlight, and the mobile List | Map toggle.
  const [active, setActive] = useState<number | null>(null);
  const [pane, setPane] = useState<"list" | "map">("list");
  const cards = useRef(new Map<number, HTMLLIElement>());
  const selectFromPin = (hid: number) => {
    setActive(hid);
    cards.current.get(hid)?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  };

  const update = (change: (next: URLSearchParams) => void) => {
    const next = new URLSearchParams(params);
    change(next);
    // Filter changes replace the entry, so Back still returns to the list.
    setParams(next, { replace: true });
  };
  const chooseArea = (slug: string) => update((next) => { next.set("area", slug); next.delete("near"); });
  const removeArea = () => update((next) => { next.set("area", NO_AREA); next.delete("near"); });
  const startMyLocation = () => { setGeo(null); update((next) => { next.set("area", NO_AREA); next.set("near", "me"); }); };
  const stopMyLocation = () => { setGeo(null); update((next) => { next.set("area", NO_AREA); next.delete("near"); }); };
  const showList = () => update((next) => { for (const key of MAP_VIEW_PARAMS) next.delete(key); });

  const cityName = reference?.type === "city" ? t(reference.name_en, reference.name_ar)
    : areas[0] ? t(areas[0].city_name_en, areas[0].city_name_ar) : destinationName;
  const centre: MapCentre | null = reference ? {
    latitude: reference.latitude,
    longitude: reference.longitude,
    radiusKm: reference.type === "area" ? reference.radius_km : null,
    label: t(`Centre of ${reference.name_en}`, `وسط ${reference.name_ar}`),
  } : null;
  const loading = !current;

  return (
    <section className={styles.view} data-results-map data-pane={pane} aria-label={t(`Hotels in ${destinationName} on the map`, `فنادق ${destinationName} على الخريطة`)}>
      <div className={styles.head}>
        <h2 className={styles.title}>{t(`Hotels in ${destinationName} on the map`, `فنادق ${destinationName} على الخريطة`)}</h2>
        <button type="button" className="button button--outline" onClick={showList} data-show-list><Icon name="menu" />{t("Show list", "عرض القائمة")}</button>
      </div>

      <div className={styles.toolbar}>
        <LocationFilter
          areas={areas}
          selected={selected}
          near={near}
          cityName={cityName}
          onChoose={chooseArea}
          onRemove={removeArea}
          onUseMyLocation={startMyLocation}
          onStopMyLocation={stopMyLocation}
          locating={locating}
        />
        <label className={styles.sort}>
          <span>{t("Sort", "الترتيب")}</span>
          <select id="map-sort" value={sort} onChange={(event) => setSort(event.target.value as Sort)}>
            <option value="distance">{t("Nearest first", "الأقرب أولًا")}</option>
            <option value="supplier">{t("Recommended", "المقترح")}</option>
          </select>
        </label>
        {result && (
          <p className={styles.count} role="status" data-map-count>
            {t(`${result.data.total} ${result.data.total === 1 ? "hotel" : "hotels"}, ${result.data.without_location} without location yet`, `${result.data.total} فندق، ${result.data.without_location} بدون موقع بعد`)}
          </p>
        )}
      </div>

      {result && (
        <div className={styles.reference}>
          <p data-distance-reference={user ? "user" : reference?.type ?? "city"}>
            <strong>{user ? t("Distances from your location", "المسافات من موقعك")
              : reference?.type === "area" ? t(`Distances from the centre of ${reference.name_en}`, `المسافات من وسط ${reference.name_ar}`)
              : t("Distances from the city centre", "المسافات من وسط المدينة")}</strong>
            <small>{t("Straight-line, approximate (not a driving distance).", "مسافة مباشرة تقريبية (وليست مسافة القيادة).")}</small>
          </p>
          {geoFailed && (
            <p className={styles.note} role="status" data-geo-state={geoFailed}>
              {geoFailed === "denied"
                ? t("Location permission was not given, so distances are from the city centre.", "لم يتم السماح بتحديد الموقع، لذلك المسافات من وسط المدينة.")
                : t("Your location isn't available, so distances are from the city centre.", "موقعك غير متاح، لذلك المسافات من وسط المدينة.")}
            </p>
          )}
          {near && <p className={styles.privacy}>{t("Your location is used only in this browser to measure distance. It is not saved or sent.", "يُستخدم موقعك في هذا المتصفح فقط لقياس المسافة، ولا يُحفظ ولا يُرسل.")}</p>}
        </div>
      )}

      <div className={styles.paneToggle} role="group" aria-label={t("View", "العرض")}>
        <button type="button" aria-pressed={pane === "list"} onClick={() => setPane("list")} data-pane-button="list">{t("List", "القائمة")}</button>
        <button type="button" aria-pressed={pane === "map"} onClick={() => setPane("map")} data-pane-button="map">{t("Map", "الخريطة")}</button>
      </div>

      {loading && <p className={styles.note} role="status" aria-busy="true" data-map-state="loading">{t("Finding hotels for the map…", "جارٍ البحث عن فنادق للخريطة…")}</p>}
      {current?.failure && <p className={styles.error} role="alert" data-map-state={current.failure}>{t(...failureText[current.failure])}</p>}

      {result && centre && (
        <div className={styles.split}>
          <div className={styles.listPane} data-map-list-pane>
            {result.data.without_location > 0 && (
              <p className={styles.note} data-map-partial>
                {markers.length === 0
                  ? t(`No hotel here has a location yet: ${result.data.without_location} ${result.data.without_location === 1 ? "hotel has" : "hotels have"} no location yet.`, `لا يوجد فندق له موقع هنا بعد: ${result.data.without_location} فندق بدون موقع بعد.`)
                  : t(`${result.data.without_location} ${result.data.without_location === 1 ? "hotel has" : "hotels have"} no location yet and ${result.data.without_location === 1 ? "isn't" : "aren't"} on the map.`, `${result.data.without_location} فندق بدون موقع بعد ولا يظهر على الخريطة.`)}
              </p>
            )}
            {result.data.truncated && <p className={styles.note}>{t("Showing the first 200.", "يتم عرض أول 200.")}</p>}
            {markers.length === 0 && result.data.without_location === 0 && <p className={styles.note} data-map-state="empty">{t("No hotels were found here for these dates.", "لم يتم العثور على فنادق هنا لهذه التواريخ.")}</p>}
            <ol className={styles.list} data-map-list>
              {markers.map(({ hotel, distanceKm, href, state }) => (
                <li
                  key={hotel.hid}
                  ref={(element) => { if (element) cards.current.set(hotel.hid, element); else cards.current.delete(hotel.hid); }}
                  data-map-card={hotel.hid}
                  data-active={active === hotel.hid || undefined}
                  className={styles.card}
                  onMouseEnter={() => setActive(hotel.hid)}
                  onFocus={() => setActive(hotel.hid)}
                >
                  <div className={styles.media}>
                    {hotel.image ? <img src={hotel.image} alt="" loading="lazy" decoding="async" referrerPolicy="no-referrer" />
                      : <span className={styles.placeholder} aria-hidden="true"><Icon name="building" /></span>}
                  </div>
                  <div className={styles.body}>
                    {hotel.stars ? <p className={styles.stars} aria-label={t(`${Math.round(hotel.stars)}-star hotel`, `فندق ${Math.round(hotel.stars)} نجوم`)}>{"★".repeat(Math.round(hotel.stars))}</p> : null}
                    <h3 className={styles.name}><bdi>{hotel.name}</bdi></h3>
                    {hotel.address && <p className={styles.address}><Icon name="pin" /><bdi>{hotel.address}</bdi></p>}
                    <p className={styles.distance} data-distance-km={distanceKm.toFixed(1)}>
                      <bdi>{t(`${formatDistance(distanceKm)} km ${referenceLabel}`, `${formatDistance(distanceKm)} كم ${referenceLabel}`)}</bdi>
                      <small>{t("straight-line, approximate", "مسافة مباشرة تقريبية")}</small>
                    </p>
                    <div className={styles.actions}>
                      <Link to={href} state={state} className="button button--primary">{t("View rooms", "عرض الغرف")}<Icon name="arrowRight" /></Link>
                      <ViewLocationButton coordinates={{ latitude: hotel.latitude, longitude: hotel.longitude }} />
                    </div>
                  </div>
                </li>
              ))}
            </ol>
          </div>
          <div className={styles.mapPane} data-map-pane>
            <MapBoundary fallback={<p className={styles.error}>{t("The map could not load. The list still works.", "تعذر تحميل الخريطة. ما زالت القائمة متاحة.")}</p>}>
              <Suspense fallback={<p className={styles.note}>{t("Loading map…", "جارٍ تحميل الخريطة…")}</p>}>
                <ApiAreaMap centre={centre} markers={markers} user={user} active={active} onActivate={setActive} onSelect={selectFromPin}
                  formatDistance={formatDistance} referenceLabel={referenceLabel} visible={pane === "map"} />
              </Suspense>
            </MapBoundary>
          </div>
        </div>
      )}
    </section>
  );
}

/** The Location box: the selected area as a removable chip, typed suggestions from this city's areas, and "Use my current location". */
function LocationFilter({ areas, selected, near, cityName, onChoose, onRemove, onUseMyLocation, onStopMyLocation, locating }: {
  areas: HotelArea[];
  selected: HotelArea | null;
  near: boolean;
  cityName: string;
  onChoose: (slug: string) => void;
  onRemove: () => void;
  onUseMyLocation: () => void;
  onStopMyLocation: () => void;
  locating: boolean;
}) {
  const { t } = useLocale();
  const listId = useId();
  const [text, setText] = useState("");
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);
  const query = text.trim().toLocaleLowerCase();
  const options = areas.filter((area) => area.slug !== selected?.slug && (!query || area.name_en.toLocaleLowerCase().includes(query) || area.name_ar.includes(text.trim())));
  const expanded = open && areas.length > 0 && options.length > 0;
  const choose = (area: HotelArea) => { setText(""); setOpen(false); setActiveIndex(-1); onChoose(area.slug); };
  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "ArrowDown" && options.length) { event.preventDefault(); setOpen(true); setActiveIndex((index) => (index + 1) % options.length); }
    else if (event.key === "ArrowUp" && options.length) { event.preventDefault(); setActiveIndex((index) => (index <= 0 ? options.length - 1 : index - 1)); }
    else if (event.key === "Enter") { event.preventDefault(); const pick = options[activeIndex] ?? (query ? options[0] : undefined); if (pick) choose(pick); }
    else if (event.key === "Escape") { setOpen(false); }
  };

  return (
    <div className={styles.location} data-location-filter>
      <label htmlFor="map-location" className={styles.locationLabel}><Icon name="pin" />{t("Location", "الموقع")}</label>
      <div className={styles.locationBox}>
        {selected && (
          <span className={styles.chip} data-location-chip={selected.slug}>
            <bdi>{t(selected.name_en, selected.name_ar)}</bdi>
            <button type="button" onClick={onRemove} aria-label={t(`Remove ${selected.name_en}`, `إزالة ${selected.name_ar}`)}>×</button>
          </span>
        )}
        {near && (
          <span className={styles.chip} data-location-chip="me">
            {t("Your location", "موقعك")}
            <button type="button" onClick={onStopMyLocation} aria-label={t("Stop using my location", "إيقاف استخدام موقعي")}>×</button>
          </span>
        )}
        {areas.length > 0 && (
          <input
            id="map-location"
            type="text"
            role="combobox"
            autoComplete="off"
            value={text}
            placeholder={t(`Type an area in ${cityName}`, `اكتب منطقة في ${cityName}`)}
            aria-autocomplete="list"
            aria-expanded={expanded}
            aria-controls={listId}
            aria-activedescendant={expanded && activeIndex >= 0 ? `${listId}-${activeIndex}` : undefined}
            onChange={(event) => { setText(event.target.value); setOpen(true); setActiveIndex(-1); }}
            onFocus={() => setOpen(true)}
            onBlur={() => setTimeout(() => setOpen(false), 150)}
            onKeyDown={onKeyDown}
          />
        )}
        {areas.length === 0 && !near && <span className={styles.cityOnly} data-location-city>{t(`All of ${cityName}`, `كل ${cityName}`)}</span>}
      </div>
      {expanded && (
        <ul id={listId} role="listbox" className={styles.options} aria-label={t(`Areas in ${cityName}`, `مناطق ${cityName}`)} onMouseDown={(event) => event.preventDefault()}>
          {options.map((area, index) => (
            <li key={area.slug} id={`${listId}-${index}`} role="option" aria-selected={index === activeIndex} data-area-option={area.slug} onClick={() => choose(area)} onKeyDown={(event) => { if (event.key === "Enter") choose(area); }}>
              <bdi>{t(area.name_en, area.name_ar)}</bdi>
            </li>
          ))}
        </ul>
      )}
      {!near && (
        <button type="button" className={`button button--outline ${styles.nearMe}`} onClick={onUseMyLocation} data-use-my-location>
          <Icon name="pin" />{t("Use my current location", "استخدم موقعي الحالي")}
        </button>
      )}
      {near && locating && <span className={styles.note} role="status">{t("Finding your location…", "جارٍ تحديد موقعك…")}</span>}
    </div>
  );
}

function classify(error: unknown): MapFailure {
  if (!(error instanceof ApiError)) return "unavailable";
  if (error.code === "DESTINATION_NOT_MAPPABLE" || error.code === "AREA_NOT_FOUND" || error.kind === "validation") return "not_mappable";
  if (error.kind === "unauthorized") return "signed_out";
  if (error.kind === "rate_limited") return "rate_limited";
  if (error.kind === "network" || error.kind === "timeout") return "network";
  return "unavailable";
}
