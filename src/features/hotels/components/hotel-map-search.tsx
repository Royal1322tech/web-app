import { lazy, Suspense, useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { Icon } from "@/components/ui/icon";
import { b2bSession } from "@/features/auth/b2b-session";
import type { HotelSearchCriteria } from "@/features/home/schemas/hotel-search.schema";
import { useLocale } from "@/features/localization/locale-provider";
import { ApiError } from "@/lib/api/client";
import { fetchAreaMap, fetchHotelAreas, toAreaMapRequest, type AreaMapResult, type HotelArea } from "../api/b2b-hotel-map";
import { haversineKm, type GeoPoint } from "../lib/geo";
import { roomsPath, type RoomsHotelSummary } from "../lib/rooms-route";
import { stayQuery } from "../lib/stay-query";
import type { AreaMapMarker } from "./api-area-map";
import { MapBoundary } from "./hotel-location";
import styles from "./hotel-map-search.module.css";

const ApiAreaMap = lazy(() => import("./api-area-map"));

type Areas = { status: "loading" } | { status: "ready"; areas: HotelArea[] } | { status: "error" };
type Search =
  | { status: "idle" }
  | { status: "loading" }
  | { status: "error"; failure: "unavailable" | "rate_limited" | "signed_out" | "network" }
  | { status: "done"; result: AreaMapResult; criteria: HotelSearchCriteria };
type Geo = { status: "off" } | { status: "locating" } | { status: "on"; point: GeoPoint } | { status: "failed"; reason: "denied" | "unavailable" };
type Sort = "distance" | "supplier";

const failureText = {
  unavailable: ["Hotels for this area aren't available right now. Try again shortly.", "فنادق هذه المنطقة غير متاحة حاليًا. حاول مرة أخرى بعد قليل."],
  rate_limited: ["Too many searches. Wait a moment, then try again.", "عمليات بحث كثيرة. انتظر قليلًا ثم حاول مرة أخرى."],
  signed_out: ["Sign in to search hotels.", "سجّل الدخول للبحث عن الفنادق."],
  network: ["We couldn't reach the server. Check your connection.", "تعذر الوصول إلى الخادم. تحقق من اتصالك."],
} as const;

/**
 * "Search on map": pick a city and one of its areas, then see the area's hotels on a map and in a
 * list with straight-line distances. Distances are measured from the area centre, or from the
 * user's location when they choose it. That location is used ONLY in this browser: it is never
 * sent in any request, stored or logged, and the map is never moved to it.
 */
export function HotelMapSearch({ validateStay }: { validateStay: () => HotelSearchCriteria | null }) {
  const { t, locale } = useLocale();
  const language = locale === "ar" ? "ar" : "en";
  const [areas, setAreas] = useState<Areas>({ status: "loading" });
  const [city, setCity] = useState("");
  const [areaSlug, setAreaSlug] = useState("");
  const [search, setSearch] = useState<Search>({ status: "idle" });
  const [geo, setGeo] = useState<Geo>({ status: "off" });
  const [sort, setSort] = useState<Sort>("distance");
  const [stayError, setStayError] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    const token = b2bSession.token();
    if (!token) { queueMicrotask(() => setAreas({ status: "error" })); return; }
    fetchHotelAreas({ token, signal: controller.signal, locale: language })
      .then((list) => { if (!controller.signal.aborted) setAreas({ status: "ready", areas: list }); })
      .catch(() => { if (!controller.signal.aborted) setAreas({ status: "error" }); });
    return () => controller.abort();
  }, [language]);

  const allAreas = areas.status === "ready" ? areas.areas : [];
  const cities = useMemo(() => [...new Map(allAreas.map((area) => [area.city, area])).values()], [allAreas]);
  const selectedCity = city || cities[0]?.city || "";
  const cityAreas = allAreas.filter((area) => area.city === selectedCity);
  const area = cityAreas.find((candidate) => candidate.slug === areaSlug) ?? cityAreas[0] ?? null;

  const shown = search.status === "done" ? search.result : null;
  const shownAreaName = shown ? t(shown.area.name_en, shown.area.name_ar) : "";
  const referenceLabel = geo.status === "on" ? t("from your location", "من موقعك") : t(`from the centre of ${shown?.area.name_en ?? ""}`, `من وسط ${shown?.area.name_ar ?? ""}`);
  const oneDecimal = useMemo(() => new Intl.NumberFormat(locale, { minimumFractionDigits: 1, maximumFractionDigits: 1 }), [locale]);
  const formatDistance = (km: number) => oneDecimal.format(km);

  const markers: AreaMapMarker[] = useMemo(() => {
    if (search.status !== "done") return [];
    const { result, criteria } = search;
    const from: GeoPoint = geo.status === "on" ? geo.point : { latitude: result.area.latitude, longitude: result.area.longitude };
    const query = stayQuery({ ...criteria, destination: result.area.city });
    const list = result.data.hotels.map((hotel) => {
      const summary: RoomsHotelSummary = { hid: hotel.hid, name: hotel.name, address: hotel.address, stars: hotel.stars, image: hotel.image, latitude: hotel.latitude, longitude: hotel.longitude };
      return { hotel, distanceKm: haversineKm(from, hotel), href: roomsPath(hotel.hid, query), state: { hotel: summary } };
    });
    return sort === "distance" ? [...list].sort((a, b) => a.distanceKm - b.distanceKm) : list;
  }, [search, geo, sort]);

  function showHotels() {
    if (!area) return;
    const criteria = validateStay();
    if (!criteria) { setStayError(true); return; }
    setStayError(false);
    const token = b2bSession.token();
    if (!token) { setSearch({ status: "error", failure: "signed_out" }); return; }
    setSearch({ status: "loading" });
    fetchAreaMap(toAreaMapRequest(area.slug, criteria, language), { token, locale: language })
      .then((result) => setSearch({ status: "done", result, criteria }))
      .catch((error: unknown) => setSearch({ status: "error", failure: classify(error) }));
  }

  function locateUser() {
    if (typeof navigator === "undefined" || !navigator.geolocation || !window.isSecureContext) { setGeo({ status: "failed", reason: "unavailable" }); return; }
    setGeo({ status: "locating" });
    navigator.geolocation.getCurrentPosition(
      (position) => setGeo({ status: "on", point: { latitude: position.coords.latitude, longitude: position.coords.longitude } }),
      (error) => setGeo({ status: "failed", reason: error.code === error.PERMISSION_DENIED ? "denied" : "unavailable" }),
      { enableHighAccuracy: false, timeout: 10000, maximumAge: 300000 },
    );
  }

  return (
    <div className={styles.mapSearch} data-map-search>
      {areas.status === "loading" && <p className={styles.note} role="status">{t("Loading areas…", "جارٍ تحميل المناطق…")}</p>}
      {areas.status === "error" && <p className={styles.error} role="alert" data-map-search-state="areas-error">{t("Areas aren't available right now. Try again shortly.", "المناطق غير متاحة حاليًا. حاول مرة أخرى بعد قليل.")}</p>}
      {areas.status === "ready" && allAreas.length === 0 && <p className={styles.note} role="status" data-map-search-state="no-areas">{t("No areas are available yet.", "لا توجد مناطق متاحة بعد.")}</p>}
      {areas.status === "ready" && allAreas.length > 0 && (
        <div className={styles.pickers}>
          <label className={styles.field}>
            <span><Icon name="pin" />{t("City", "المدينة")}</span>
            <select id="map-city" value={selectedCity} onChange={(event) => { setCity(event.target.value); setAreaSlug(""); setSearch({ status: "idle" }); }}>
              {cities.map((option) => <option key={option.city} value={option.city}>{t(option.city_name_en, option.city_name_ar)}</option>)}
            </select>
          </label>
          <label className={styles.field}>
            <span><Icon name="globe" />{t("Area", "المنطقة")}</span>
            <select id="map-area" value={area?.slug ?? ""} onChange={(event) => { setAreaSlug(event.target.value); setSearch({ status: "idle" }); }}>
              {cityAreas.map((option) => <option key={option.slug} value={option.slug}>{t(option.name_en, option.name_ar)}</option>)}
            </select>
          </label>
          <button type="button" className={`button button--primary ${styles.show}`} onClick={showHotels} disabled={!area || search.status === "loading"}>
            <Icon name="search" />{t("Show hotels on map", "اعرض الفنادق على الخريطة")}
          </button>
        </div>
      )}
      {stayError && <p className={styles.error} role="alert" data-map-search-state="stay">{t("Choose your check-in and check-out dates above first.", "اختر تاريخي الوصول والمغادرة أعلاه أولًا.")}</p>}
      {search.status === "loading" && <p className={styles.note} role="status" aria-busy="true">{t("Finding hotels in this area…", "جارٍ البحث عن فنادق في هذه المنطقة…")}</p>}
      {search.status === "error" && <p className={styles.error} role="alert" data-map-search-state={search.failure}>{t(failureText[search.failure][0], failureText[search.failure][1])}</p>}

      {shown && (
        <section className={styles.results} aria-label={t(`Hotels in ${shown.area.name_en}`, `فنادق في ${shown.area.name_ar}`)} data-map-results>
          <div className={styles.reference}>
            <p data-distance-reference={geo.status === "on" ? "user" : "area"}>
              <strong>{geo.status === "on" ? t("Distances from your location", "المسافات من موقعك") : t(`Distances from the centre of ${shown.area.name_en}`, `المسافات من وسط ${shown.area.name_ar}`)}</strong>
              <small>{t("Straight-line, approximate (not a driving distance).", "مسافة مباشرة تقريبية (وليست مسافة القيادة).")}</small>
            </p>
            {geo.status === "on" ? (
              <button type="button" className="button button--outline" onClick={() => setGeo({ status: "off" })}>{t("Use the area centre", "استخدم وسط المنطقة")}</button>
            ) : (
              <button type="button" className="button button--outline" onClick={locateUser} disabled={geo.status === "locating"} data-use-my-location>
                <Icon name="pin" />{geo.status === "locating" ? t("Finding your location…", "جارٍ تحديد موقعك…") : t("Use my current location", "استخدم موقعي الحالي")}
              </button>
            )}
          </div>
          {geo.status === "failed" && (
            <p className={styles.note} role="status" data-geo-state={geo.reason}>
              {geo.reason === "denied"
                ? t(`Location permission was not given, so distances are from the centre of ${shown.area.name_en}.`, `لم يتم السماح بتحديد الموقع، لذلك المسافات من وسط ${shown.area.name_ar}.`)
                : t(`Your location isn't available, so distances are from the centre of ${shown.area.name_en}.`, `موقعك غير متاح، لذلك المسافات من وسط ${shown.area.name_ar}.`)}
            </p>
          )}
          <p className={styles.privacy}>{t("Your location is used only in this browser to measure distance. It is not saved or sent.", "يُستخدم موقعك في هذا المتصفح فقط لقياس المسافة، ولا يُحفظ ولا يُرسل.")}</p>

          <p className={styles.note} role="status" data-map-coverage>
            {t(`${shown.data.located} ${shown.data.located === 1 ? "hotel" : "hotels"} on the map in ${shown.area.name_en}.`, `${shown.data.located} فندق على الخريطة في ${shown.area.name_ar}.`)}
            {shown.data.without_location > 0 && <> {t(`${shown.data.without_location} more ${shown.data.without_location === 1 ? "hotel has" : "hotels have"} no location yet and ${shown.data.without_location === 1 ? "isn't" : "aren't"} on the map.`, `${shown.data.without_location} فندق آخر بدون موقع بعد ولا يظهر على الخريطة.`)}</>}
            {shown.data.truncated && <> {t("Showing the first 200.", "يتم عرض أول 200.")}</>}
          </p>

          {markers.length > 0 && (
            <>
              <MapBoundary fallback={<p className={styles.error}>{t("The map could not load. The list below still works.", "تعذر تحميل الخريطة. ما زالت القائمة أدناه متاحة.")}</p>}>
                <Suspense fallback={<p className={styles.note}>{t("Loading map…", "جارٍ تحميل الخريطة…")}</p>}>
                  <ApiAreaMap area={shown.area} markers={markers} user={geo.status === "on" ? geo.point : null} formatDistance={formatDistance} referenceLabel={referenceLabel} />
                </Suspense>
              </MapBoundary>
              <div className={styles.listHead}>
                <h3>{t(`Hotels in ${shownAreaName}`, `فنادق في ${shownAreaName}`)}</h3>
                <label className={styles.sort}>
                  <span>{t("Sort", "الترتيب")}</span>
                  <select id="map-sort" value={sort} onChange={(event) => setSort(event.target.value as Sort)}>
                    <option value="distance">{t("Nearest first", "الأقرب أولًا")}</option>
                    <option value="supplier">{t("Recommended", "المقترح")}</option>
                  </select>
                </label>
              </div>
              <ol className={styles.list} data-map-list>
                {markers.map(({ hotel, distanceKm, href, state }, index) => (
                  <li key={hotel.hid} data-map-hotel={hotel.hid}>
                    <span className={styles.index} aria-hidden="true">{index + 1}</span>
                    <div className={styles.hotel}>
                      <strong><bdi>{hotel.name}</bdi></strong>
                      {hotel.stars ? <span className={styles.stars} aria-label={t(`${Math.round(hotel.stars)}-star hotel`, `فندق ${Math.round(hotel.stars)} نجوم`)}>{"★".repeat(Math.round(hotel.stars))}</span> : null}
                      <span className={styles.distance} data-distance-km={distanceKm.toFixed(1)}>
                        <Icon name="pin" />
                        <bdi>{t(`${formatDistance(distanceKm)} km ${referenceLabel}`, `${formatDistance(distanceKm)} كم ${referenceLabel}`)}</bdi>
                      </span>
                    </div>
                    <Link to={href} state={state} className="button button--primary">{t("View rooms", "عرض الغرف")}<Icon name="arrowRight" /></Link>
                  </li>
                ))}
              </ol>
            </>
          )}
          {markers.length === 0 && <p className={styles.note} data-map-search-state="empty">{t("No hotels with a location were found in this area for these dates.", "لم يتم العثور على فنادق لها موقع في هذه المنطقة لهذه التواريخ.")}</p>}
        </section>
      )}
    </div>
  );
}

function classify(error: unknown): "unavailable" | "rate_limited" | "signed_out" | "network" {
  if (!(error instanceof ApiError)) return "unavailable";
  if (error.kind === "unauthorized") return "signed_out";
  if (error.kind === "rate_limited") return "rate_limited";
  if (error.kind === "network" || error.kind === "timeout") return "network";
  return "unavailable";
}
