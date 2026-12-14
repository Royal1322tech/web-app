import { lazy, Suspense, useEffect, useId, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { Icon } from "@/components/ui/icon";
import { b2bSession } from "@/features/auth/b2b-session";
import type { HotelSearchCriteria } from "@/features/home/schemas/hotel-search.schema";
import { useLocale } from "@/features/localization/locale-provider";
import { ApiError } from "@/lib/api/client";
import { HeartButton } from "@/features/favourites/heart-button";
import { fetchAreaMap, fetchHotelAreas, mapHotelKey, toMapRequest, type AreaMapResult, type HotelArea, type MapTarget } from "../api/b2b-hotel-map";
import { offlineOffersPath } from "@/features/offline/api/offline-cards";
import { OfflinePhoto } from "@/features/offline/components/offline-photo";
import { SourceNotice } from "@/features/offline/components/source-notice";
import { placesSearchEnabled, clampRadius, type PlaceDetails } from "../api/b2b-places";
import { destinationName as destinationLabel } from "../lib/destination-name";
import { haversineKm } from "../lib/geo";
import { roomsPath, type RoomsHotelSummary } from "../lib/rooms-route";
import { stayQuery } from "../lib/stay-query";
import type { AreaMapMarker, MapCentre } from "./api-area-map";
import { MapBoundary } from "./hotel-location";
import { PlaceSearch } from "./place-search";
import { ViewLocationButton } from "./view-location-button";
import styles from "./results-map-view.module.css";

const ApiAreaMap = lazy(() => import("./api-area-map"));

/** URL parameters of the map view (a chosen public place, never the user's own location). "near" is legacy. */
export const MAP_VIEW_PARAMS = ["view", "area", "near", "place", "plat", "plng", "radius"] as const;
const CITY_SLUG = /^[a-z][a-z0-9-]{1,39}$/;

type AreasState = { key: string; areas: HotelArea[]; defaultArea: string | null; failed?: boolean };
type MapFailure = "not_mappable" | "unavailable" | "rate_limited" | "signed_out" | "network";
type MapState = { key: string; result?: AreaMapResult; failure?: MapFailure };
type ChosenPlace = { name: string; latitude: number; longitude: number; radius: number };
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
 * list on one side, a sticky map on the other. It opens on the city centre; an area of the city can
 * be chosen, or (when enabled) a place with a radius. The browser's own location is never used.
 */
export function ResultsMapView({ criteria, destinationName }: { criteria: HotelSearchCriteria; destinationName: string }) {
  const { t, locale } = useLocale();
  const language = locale === "ar" ? "ar" : "en";
  const [params, setParams] = useSearchParams();
  const destination = criteria.destination;
  const city = CITY_SLUG.test(destination) ? destination : null;
  const areaParam = params.get("area");
  const place = placesSearchEnabled ? readPlace(params) : null;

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
  // The city centre needs no area list, so it is requested at once.
  const areasReady = !city || !areaParam || !!place || areasState?.key === areasKey;
  const areas = city && areasState?.key === areasKey ? areasState.areas : [];

  // 2) City centre by default; an area only when the user chose one; a chosen place wins over both.
  const selected = place ? null : areas.find((area) => area.slug === areaParam) ?? null;

  // 3) One map request: the place (lat/lng/radius, no area), the area, or the city centre.
  const target: MapTarget = place ? { destination, latitude: place.latitude, longitude: place.longitude, radius: place.radius }
    : selected ? { area: selected.slug, destination } : { destination };
  // The request body is the key: it holds the target, the stay and the language (never the user's location).
  const mapKey = areasReady ? JSON.stringify(toMapRequest(target, criteria, language)) : null;
  const [mapState, setMapState] = useState<MapState | null>(null);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (mapKey === null) return;
    const controller = new AbortController();
    const token = b2bSession.token();
    if (!token) { queueMicrotask(() => setMapState({ key: mapKey, failure: "signed_out" })); return; }
    fetchAreaMap(JSON.parse(mapKey) as ReturnType<typeof toMapRequest>, { token, signal: controller.signal, locale: language })
      .then((result) => { if (!controller.signal.aborted) setMapState({ key: mapKey, result }); })
      .catch((error: unknown) => { if (!controller.signal.aborted) setMapState({ key: mapKey, failure: classify(error) }); });
    return () => controller.abort();
  }, [mapKey, language, attempt]);
  const current = mapState !== null && mapState.key === mapKey ? mapState : null;
  // While another area loads, the previous map stays on screen (no blank block); a failure replaces it.
  const result = current ? current.result ?? null : mapState?.result ?? null;

  // 5) Distances (haversine, km with one decimal) from the backend's reference: the authoritative centre.
  const reference = result?.reference ?? null;
  const from = reference;
  // A place reply has no name: the place the user chose names it.
  const localName = reference ? (language === "ar" ? reference.name_ar ?? reference.name_en : reference.name_en ?? reference.name_ar) : null;
  const refName = (reference?.type === "place" ? place?.name : null) ?? localName ?? (reference?.type === "place" ? t("the selected place", "المكان المحدد") : destinationName);
  const referenceLabel = reference?.type === "place" ? t(`from ${refName}`, `من ${refName}`)
    : reference?.type === "area" ? t(`from the centre of ${refName}`, `من وسط ${refName}`)
    : t("from the city centre", "من وسط المدينة");
  const oneDecimal = useMemo(() => new Intl.NumberFormat(locale, { minimumFractionDigits: 1, maximumFractionDigits: 1 }), [locale]);
  const formatDistance = (km: number) => oneDecimal.format(km);
  const [sort, setSort] = useState<Sort>("distance");
  const markers: AreaMapMarker[] = useMemo(() => {
    if (!result || !from) return [];
    const query = stayQuery(criteria);
    const list = result.data.hotels.map((hotel) => {
      const distanceKm = haversineKm(from, hotel);
      // Offline pins open their offers; only a supplier hid ever reaches the rooms page.
      if (hotel.offline || hotel.hid === null) return { hotel, distanceKm, href: offlineOffersPath(hotel.offline?.propertyId ?? "", query), state: undefined };
      const summary: RoomsHotelSummary = { hid: hotel.hid, name: hotel.name, address: hotel.address, stars: hotel.stars, image: hotel.image, latitude: hotel.latitude, longitude: hotel.longitude };
      return { hotel, distanceKm, href: roomsPath(hotel.hid, query), state: { hotel: summary } };
    });
    return sort === "distance" ? [...list].sort((a, b) => a.distanceKm - b.distanceKm) : list;
  }, [result, from, sort, criteria]);

  // 6) Card <-> pin highlight, and the mobile List | Map toggle.
  const [active, setActive] = useState<string | null>(null);
  const [pane, setPane] = useState<"list" | "map">("list");
  const cards = useRef(new Map<string, HTMLLIElement>());
  const selectFromPin = (key: string) => {
    setActive(key);
    cards.current.get(key)?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  };

  const update = (change: (next: URLSearchParams) => void) => {
    const next = new URLSearchParams(params);
    change(next);
    // Filter changes replace the entry, so Back still returns to the list.
    setParams(next, { replace: true });
  };
  const clearPlaceParams = (next: URLSearchParams) => { for (const key of ["near", "place", "plat", "plng", "radius"]) next.delete(key); };
  const chooseArea = (slug: string) => update((next) => { clearPlaceParams(next); next.set("area", slug); });
  const removeArea = () => update((next) => { clearPlaceParams(next); next.delete("area"); });
  // A place replaces any area (never both); clearing it returns to the city centre.
  const choosePlace = (chosen: PlaceDetails, radius: number) => update((next) => {
    clearPlaceParams(next); next.delete("area");
    next.set("place", chosen.name); next.set("plat", String(chosen.latitude)); next.set("plng", String(chosen.longitude)); next.set("radius", String(clampRadius(radius)));
  });
  const changeRadius = (radius: number) => update((next) => { next.set("radius", String(clampRadius(radius))); });
  const clearPlace = () => update((next) => { clearPlaceParams(next); next.delete("area"); });
  const showList = () => update((next) => { for (const key of MAP_VIEW_PARAMS) next.delete(key); });

  const cityName = reference?.type === "city" ? refName
    : areas[0] ? t(areas[0].city_name_en, areas[0].city_name_ar) : destinationName;
  const centre: MapCentre | null = reference ? {
    latitude: reference.latitude,
    longitude: reference.longitude,
    radiusKm: reference.type === "area" ? reference.radius_km : reference.type === "place" ? reference.radius_km ?? (place ? place.radius / 1000 : null) : null,
    label: reference.type === "place" ? refName : t(`Centre of ${refName}`, `وسط ${refName}`),
    kind: reference.type,
  } : null;
  const loading = !current;
  const retry = () => { setMapState(null); setAttempt((value) => value + 1); };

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
          cityName={cityName}
          onChoose={chooseArea}
          onRemove={removeArea}
        />
        {placesSearchEnabled && (
          <PlaceSearch destination={destination} language={language} place={place} onChoose={choosePlace} onRadius={changeRadius} onClear={clearPlace} />
        )}
        <label className={styles.sort}>
          <span className={styles.fieldLabel}>{t("Sort", "الترتيب")}</span>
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
          <p data-distance-reference={reference?.type ?? "city"}>
            <strong>{reference?.type === "place" ? t(`Distances from ${refName}`, `المسافات من ${refName}`)
              : reference?.type === "area" ? t(`Distances from the centre of ${refName}`, `المسافات من وسط ${refName}`)
              : t("Distances from the city centre", "المسافات من وسط المدينة")}</strong>
            <small>{t("Straight-line, approximate (not a driving distance).", "مسافة مباشرة تقريبية (وليست مسافة القيادة).")}</small>
          </p>
          {centre?.radiusKm ? <span className={styles.radiusChip} data-map-radius><Icon name="pin" aria-hidden="true" />{t(`Radius ${radiusText(centre.radiusKm, locale)}`, `النطاق ${radiusText(centre.radiusKm, locale)}`)}</span> : null}
        </div>
      )}

      {result && <SourceNotice sources={result.sources} partial={result.partial} />}

      <div className={styles.paneToggle} role="group" aria-label={t("View", "العرض")}>
        <button type="button" aria-pressed={pane === "list"} onClick={() => setPane("list")} data-pane-button="list">{t("List", "القائمة")}</button>
        <button type="button" aria-pressed={pane === "map"} onClick={() => setPane("map")} data-pane-button="map">{t("Map", "الخريطة")}</button>
      </div>

      {loading && (
        <div className={styles.split} data-map-state="loading" role="status" aria-busy="true">
          <div className={styles.listPane}>
            <p className={styles.note}>{t("Finding hotels for the map…", "جارٍ البحث عن فنادق للخريطة…")}</p>
            {[0, 1, 2].map((index) => <div key={index} className={styles.skeleton} aria-hidden="true" />)}
          </div>
          <div className={`${styles.mapPane} ${styles.mapSkeleton}`} aria-hidden="true" />
        </div>
      )}
      {current?.failure && (
        <div className={styles.errorPanel} role="alert" data-map-state={current.failure}>
          <Icon name="info" aria-hidden="true" />
          <p>{t(...failureText[current.failure])}</p>
          <div className={styles.errorActions}>
            {current.failure !== "signed_out" && current.failure !== "not_mappable" && (
              <button type="button" className="button button--primary" onClick={retry} data-map-retry>{t("Try again", "حاول مرة أخرى")}</button>
            )}
            {place && <button type="button" className="button button--outline" onClick={clearPlace}>{t("Back to city centre", "العودة إلى وسط المدينة")}</button>}
          </div>
        </div>
      )}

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
            {markers.length === 0 && result.data.without_location === 0 && (
              <div className={styles.emptyPanel} data-map-state="empty">
                <p>{t("No hotels were found here for these dates.", "لم يتم العثور على فنادق هنا لهذه التواريخ.")}</p>
                {place && <small>{t("Try a larger radius or another place.", "جرّب نطاقًا أوسع أو مكانًا آخر.")}</small>}
                {place && <button type="button" className="button button--outline" onClick={clearPlace}>{t("Back to city centre", "العودة إلى وسط المدينة")}</button>}
              </div>
            )}
            <ol className={styles.list} data-map-list>
              {markers.map(({ hotel, distanceKm, href, state }) => {
                const id = mapHotelKey(hotel);
                return (
                <li
                  key={id}
                  ref={(element) => { if (element) cards.current.set(id, element); else cards.current.delete(id); }}
                  data-map-card={id}
                  data-active={active === id || undefined}
                  className={styles.card}
                  onMouseEnter={() => setActive(id)}
                  onFocus={() => setActive(id)}
                >
                  <div className={styles.media}>
                    {hotel.offline ? <OfflinePhoto photoId={hotel.offline.photoId} />
                      : hotel.image ? <img src={hotel.image} alt="" loading="lazy" decoding="async" referrerPolicy="no-referrer" />
                      : <span className={styles.placeholder} aria-hidden="true"><Icon name="building" /></span>}
                  </div>
                  <div className={styles.body}>
                    {hotel.stars ? <p className={styles.stars} aria-label={t(`${Math.round(hotel.stars)}-star hotel`, `فندق ${Math.round(hotel.stars)} نجوم`)}>{"★".repeat(Math.round(hotel.stars))}</p> : null}
                    <div className={styles.nameLine}>
                      <h3 className={styles.name}><bdi>{hotel.name}</bdi></h3>
                      {hotel.hid !== null && <HeartButton variant="inline" className={styles.mapHeart} label={hotel.name} target={{ kind: "hotel", hotelId: String(hotel.hid), live: { name: hotel.name, address: hotel.address, stars: hotel.stars, image: hotel.image, hotelName: null, bedding: null } }} />}
                    </div>
                    {hotel.address && <p className={styles.address}><Icon name="pin" /><bdi>{hotel.address}</bdi></p>}
                    <p className={styles.distance} data-distance-km={distanceKm.toFixed(1)}>
                      <bdi>{t(`${formatDistance(distanceKm)} km ${referenceLabel}`, `${formatDistance(distanceKm)} كم ${referenceLabel}`)}</bdi>
                      <small>{t("straight-line, approximate", "مسافة مباشرة تقريبية")}</small>
                    </p>
                    <div className={styles.actions}>
                      <Link to={href} state={state} className="button button--primary">{hotel.offline ? t("View offers", "عرض العروض") : t("View rooms", "عرض الغرف")}<Icon name="arrowRight" /></Link>
                      <ViewLocationButton hotel={{ name: hotel.name, address: hotel.address, city: destinationLabel(criteria.destination, "en") ?? destinationName, latitude: hotel.latitude, longitude: hotel.longitude }} />
                    </div>
                  </div>
                </li>
                );
              })}
            </ol>
          </div>
          <div className={styles.mapPane} data-map-pane>
            <MapBoundary fallback={<p className={styles.error}>{t("The map could not load. The list still works.", "تعذر تحميل الخريطة. ما زالت القائمة متاحة.")}</p>}>
              <Suspense fallback={<p className={styles.note}>{t("Loading map…", "جارٍ تحميل الخريطة…")}</p>}>
                <ApiAreaMap centre={centre} markers={markers} active={active} onActivate={setActive} onSelect={selectFromPin}
                  formatDistance={formatDistance} referenceLabel={referenceLabel} visible={pane === "map"} />
              </Suspense>
            </MapBoundary>
          </div>
        </div>
      )}
    </section>
  );
}

/** The Location box: the selected area as a removable chip and typed suggestions from this city's areas. */
function LocationFilter({ areas, selected, cityName, onChoose, onRemove }: {
  areas: HotelArea[];
  selected: HotelArea | null;
  cityName: string;
  onChoose: (slug: string) => void;
  onRemove: () => void;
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
        {areas.length === 0 && !selected && <span className={styles.cityOnly} data-location-city>{t(`All of ${cityName}`, `كل ${cityName}`)}</span>}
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
    </div>
  );
}

function radiusText(km: number, locale: string): string {
  const number = new Intl.NumberFormat(locale, { maximumFractionDigits: 1 }).format(km);
  return locale === "ar" ? `${number} كم` : `${number} km`;
}

function classify(error: unknown): MapFailure {
  if (!(error instanceof ApiError)) return "unavailable";
  if (error.code === "DESTINATION_NOT_MAPPABLE" || error.code === "AREA_NOT_FOUND" || error.kind === "validation") return "not_mappable";
  if (error.kind === "unauthorized") return "signed_out";
  if (error.kind === "rate_limited") return "rate_limited";
  if (error.kind === "network" || error.kind === "timeout") return "network";
  return "unavailable";
}

/** The chosen place from the URL: a name, finite coordinates and a 500–10000 m radius, or nothing. */
function readPlace(params: URLSearchParams): ChosenPlace | null {
  const name = params.get("place")?.trim();
  const latitude = Number(params.get("plat"));
  const longitude = Number(params.get("plng"));
  if (!name || !params.get("plat") || !params.get("plng") || !Number.isFinite(latitude) || !Number.isFinite(longitude)) return null;
  if (Math.abs(latitude) > 90 || Math.abs(longitude) > 180) return null;
  return { name: name.slice(0, 160), latitude, longitude, radius: clampRadius(Number(params.get("radius") ?? NaN)) };
}
