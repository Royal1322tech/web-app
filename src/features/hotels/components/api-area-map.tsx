import "leaflet/dist/leaflet.css";
import "./hotel-map-view.css";
import "./api-area-map.css";
import { useEffect } from "react";
import { divIcon, latLngBounds } from "leaflet";
import { Circle, MapContainer, Marker, Popup, TileLayer, useMap } from "react-leaflet";
import { Link } from "react-router-dom";
import { useLocale } from "@/features/localization/locale-provider";
import type { HotelArea, MapHotel } from "../api/b2b-hotel-map";
import type { GeoPoint } from "../lib/geo";

/*
 * Map for "Search on map" (API build). Reuses the Leaflet pieces of the demo search map (tiles,
 * marker and popup styles) without changing the demo components. The view is framed on the area
 * and its hotels only: it never moves to the user's location, so no map tile is requested for it.
 */
export interface AreaMapMarker { hotel: MapHotel; distanceKm: number; href: string; state: unknown }

const centreIcon = divIcon({ className: "hotel-map-event", html: "<span></span>", iconSize: [28, 28], iconAnchor: [14, 28], popupAnchor: [0, -28] });
const userIcon = divIcon({ className: "hotel-map-event hotel-map-event--user", html: "<span></span>", iconSize: [28, 28], iconAnchor: [14, 28], popupAnchor: [0, -28] });
function hotelIcon(label: string) {
  // The label is a number from the list, so it holds no markup.
  return divIcon({ className: "hotel-map-marker", html: `<span dir="ltr">${label}</span>`, iconSize: [40, 30], iconAnchor: [20, 15], popupAnchor: [0, -15] });
}

function FitArea({ area, markers }: { area: HotelArea; markers: readonly AreaMapMarker[] }) {
  const map = useMap();
  // The key holds the coordinates themselves, so the effect runs only when the framed points change.
  const key = [[area.latitude, area.longitude], ...markers.map(({ hotel }) => [hotel.latitude, hotel.longitude])].map((pair) => pair.join(",")).join("|");
  useEffect(() => {
    const points = key.split("|").map((pair) => pair.split(",").map(Number) as [number, number]);
    if (points.length === 1) map.setView(points[0], 13);
    else map.fitBounds(latLngBounds(points).pad(0.15), { maxZoom: 15 });
  }, [map, key]);
  return null;
}

export default function ApiAreaMap({ area, markers, user, formatDistance, referenceLabel }: {
  area: HotelArea;
  markers: readonly AreaMapMarker[];
  user: GeoPoint | null;
  formatDistance: (km: number) => string;
  referenceLabel: string;
}) {
  const { t, locale } = useLocale();
  const areaName = t(area.name_en, area.name_ar);
  return (
    <div className="hotel-map__frame" data-area-map>
      <div dir="ltr" className="hotel-map__canvas-wrap">
        <MapContainer center={[area.latitude, area.longitude]} zoom={13} scrollWheelZoom={false} className="hotel-map__canvas hotel-area-map__canvas">
          <TileLayer
            url="https://tile.openstreetmap.org/{z}/{x}/{y}.png"
            attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
            maxZoom={19}
          />
          <FitArea area={area} markers={markers} />
          <Circle center={[area.latitude, area.longitude]} radius={area.radius_km * 1000} pathOptions={{ weight: 1, fillOpacity: 0.04 }} />
          <Marker position={[area.latitude, area.longitude]} icon={centreIcon} title={t(`Centre of ${area.name_en}`, `وسط ${area.name_ar}`)} alt={t(`Centre of ${area.name_en}`, `وسط ${area.name_ar}`)} />
          {user && <Marker position={[user.latitude, user.longitude]} icon={userIcon} title={t("Your location", "موقعك")} alt={t("Your location", "موقعك")} zIndexOffset={500} />}
          {markers.map(({ hotel, distanceKm, href, state }, index) => (
            <Marker key={hotel.hid} position={[hotel.latitude, hotel.longitude]} icon={hotelIcon(String(index + 1))} title={hotel.name} alt={hotel.name}>
              <Popup>
                <div className="hotel-map__popup" dir={locale === "ar" ? "rtl" : "ltr"} data-area-map-popup={hotel.hid}>
                  <strong><bdi>{hotel.name}</bdi></strong>
                  {hotel.stars ? <span aria-label={t(`${Math.round(hotel.stars)}-star hotel`, `فندق ${Math.round(hotel.stars)} نجوم`)}>{"★".repeat(Math.round(hotel.stars))}</span> : null}
                  <span data-distance>{t(`${formatDistance(distanceKm)} km ${referenceLabel}`, `${formatDistance(distanceKm)} كم ${referenceLabel}`)}</span>
                  <small>{t("Straight-line, approximate", "مسافة مباشرة تقريبية")}</small>
                  <Link to={href} state={state}>{t("View rooms", "عرض الغرف")}</Link>
                </div>
              </Popup>
            </Marker>
          ))}
        </MapContainer>
      </div>
      <p className="hotel-area-map__caption">{t(`Hotels in ${areaName}`, `فنادق في ${areaName}`)}</p>
    </div>
  );
}
