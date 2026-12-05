import "leaflet/dist/leaflet.css";
import "./hotel-map-view.css";
import { useEffect, useMemo, useRef, useState } from "react";
import { divIcon, latLngBounds } from "leaflet";
import { MapContainer, Marker, Polyline, TileLayer, Tooltip, useMap } from "react-leaflet";
import { Icon } from "@/components/ui/icon";
import { useLocale } from "@/features/localization/locale-provider";
import { haversineKm, type GeoPoint } from "../lib/geo";
import { cachedRoute, drivingRouteSource, type DrivingRoute } from "../lib/driving-route";
import styles from "./hotel-location-dialog.module.css";

export interface LocationTarget { name: string; address: string | null; point: GeoPoint }
export interface SelectedPlace { name: string; point: GeoPoint }

const hotelIcon = divIcon({ className: "hotel-map-event hotel-map-event--reference", html: "<span></span>", iconSize: [28, 28], iconAnchor: [14, 28] });
const placeIcon = divIcon({ className: styles.placePin, html: "<span></span>", iconSize: [22, 22], iconAnchor: [11, 11] });

/** Fits the hotel (and the place and route, when shown) once per change of what is shown. */
function Fit({ points }: { points: [number, number][] }) {
  const map = useMap();
  const key = JSON.stringify(points);
  useEffect(() => {
    // The dialog has just opened: let Leaflet measure its final size first.
    map.invalidateSize();
    const list = JSON.parse(key) as [number, number][];
    if (list.length === 1) map.setView(list[0], 15);
    else map.fitBounds(latLngBounds(list), { padding: [36, 36], maxZoom: 16 });
  }, [map, key]);
  return null;
}

type RouteState = { status: "idle" | "loading" | "unavailable" | "failed" } | { status: "done"; route: DrivingRoute };

/**
 * The hotel on an OpenStreetMap map inside the site: a modal on larger screens, full screen on phones.
 * With a chosen place it adds the straight-line distance and, when a routing source exists, the road
 * distance, an estimated driving time and the route. Only verified coordinates reach this dialog.
 */
export default function HotelLocationDialog({ hotel, place, onClose }: { hotel: LocationTarget; place: SelectedPlace | null; onClose: () => void }) {
  const { t, locale } = useLocale();
  const dialog = useRef<HTMLDialogElement>(null);
  const [route, setRoute] = useState<RouteState>({ status: place ? (drivingRouteSource ? "loading" : "unavailable") : "idle" });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const element = dialog.current;
    if (element && !element.open) element.showModal();
    return () => { if (element?.open) element.close(); };
  }, []);

  // Keyed by coordinates (not object identity), so a parent re-render never repeats or cancels the request;
  // a different place cancels the previous one.
  const from = `${hotel.point.latitude},${hotel.point.longitude}`;
  const to = place ? `${place.point.latitude},${place.point.longitude}` : null;
  useEffect(() => {
    if (!to || !drivingRouteSource) return;
    const source = drivingRouteSource;
    const controller = new AbortController();
    const [fromLat, fromLng] = from.split(",").map(Number);
    const [toLat, toLng] = to.split(",").map(Number);
    queueMicrotask(() => { if (!controller.signal.aborted) setRoute({ status: "loading" }); });
    cachedRoute(source, { latitude: fromLat, longitude: fromLng }, { latitude: toLat, longitude: toLng }, controller.signal)
      .then((result) => { if (!controller.signal.aborted) setRoute({ status: "done", route: result }); })
      .catch(() => { if (!controller.signal.aborted) setRoute({ status: "failed" }); });
    return () => controller.abort();
  }, [from, to, attempt]);

  const number = useMemo(() => new Intl.NumberFormat(locale, { minimumFractionDigits: 1, maximumFractionDigits: 1 }), [locale]);
  const km = (value: number) => t(`${number.format(value)} km`, `${number.format(value)} كم`);
  const minutes = (seconds: number) => {
    const total = Math.max(1, Math.round(seconds / 60));
    const hours = Math.floor(total / 60);
    const rest = total % 60;
    return hours ? t(`${hours} h ${rest} min`, `${hours} س ${rest} د`) : t(`${total} min`, `${total} د`);
  };
  const straight = place ? haversineKm(hotel.point, place.point) : null;
  const hotelLatLng: [number, number] = [hotel.point.latitude, hotel.point.longitude];
  const placeLatLng: [number, number] | null = place ? [place.point.latitude, place.point.longitude] : null;
  const path = route.status === "done" ? route.route.path : null;
  const points = useMemo(() => [hotelLatLng, ...(placeLatLng ? [placeLatLng] : []), ...(path ?? [])], [hotelLatLng[0], hotelLatLng[1], placeLatLng?.[0], placeLatLng?.[1], path]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <dialog ref={dialog} className={styles.dialog} aria-labelledby="hotel-location-title" onClose={onClose} onCancel={(event) => { event.preventDefault(); dialog.current?.close(); }} data-hotel-location-dialog>
      <div className={styles.head}>
        <div className={styles.heading}>
          <h2 id="hotel-location-title"><bdi>{hotel.name}</bdi></h2>
          {hotel.address && <p><Icon name="pin" aria-hidden="true" /><bdi>{hotel.address}</bdi></p>}
        </div>
        <button type="button" className={styles.close} onClick={() => dialog.current?.close()} aria-label={t("Close map", "إغلاق الخريطة")} data-location-close>
          <Icon name="close" aria-hidden="true" />
        </button>
      </div>

      <div className={styles.map} dir="ltr">
        <MapContainer center={hotelLatLng} zoom={15} scrollWheelZoom className={styles.canvas} keyboard>
          <TileLayer url="https://tile.openstreetmap.org/{z}/{x}/{y}.png" attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors' maxZoom={19} />
          <Marker position={hotelLatLng} icon={hotelIcon} title={hotel.name} alt={hotel.name} />
          {placeLatLng && place && (
            <Marker position={placeLatLng} icon={placeIcon} title={place.name} alt={place.name}>
              <Tooltip direction="top" offset={[0, -10]} permanent>{place.name}</Tooltip>
            </Marker>
          )}
          {path && <Polyline positions={path} pathOptions={{ color: "#1d5fbf", weight: 5, opacity: 0.85 }} />}
          <Fit points={points} />
        </MapContainer>
      </div>

      {place && straight !== null && (
        <dl className={styles.facts} data-location-distances>
          <div className={styles.place}><dt>{t("To", "إلى")}</dt><dd><bdi>{place.name}</bdi></dd></div>
          <div data-straight-distance><dt>{t("Straight-line distance", "المسافة المباشرة")}</dt><dd>{km(straight)}</dd></div>
          <div data-driving-distance>
            <dt>{t("Driving distance", "مسافة القيادة")}</dt>
            <dd>{route.status === "done" ? km(route.route.distanceMeters / 1000) : <RouteNote state={route.status} onRetry={() => setAttempt((value) => value + 1)} />}</dd>
          </div>
          <div data-driving-duration>
            <dt>{t("Estimated driving time", "وقت القيادة التقديري")}</dt>
            <dd>{route.status === "done" ? minutes(route.route.durationSeconds) : <span className={styles.muted}>{t("—", "—")}</span>}</dd>
          </div>
          {route.status === "done" && <p className={styles.footnote}>{t("Estimated by road, without live traffic.", "تقديرية حسب الطريق، دون حركة المرور الحالية.")}</p>}
        </dl>
      )}
    </dialog>
  );
}

function RouteNote({ state, onRetry }: { state: "idle" | "loading" | "unavailable" | "failed"; onRetry: () => void }) {
  const { t } = useLocale();
  if (state === "loading") return <span className={styles.muted} role="status">{t("Calculating…", "جارٍ الحساب…")}</span>;
  if (state === "failed") return <span className={styles.failed} role="alert">{t("Couldn't be calculated.", "تعذر الحساب.")} <button type="button" onClick={onRetry}>{t("Try again", "حاول مرة أخرى")}</button></span>;
  return <span className={styles.muted} data-route-unavailable>{t("Not available yet", "غير متاحة بعد")}</span>;
}
