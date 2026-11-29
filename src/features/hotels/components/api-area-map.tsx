import "leaflet/dist/leaflet.css";
import "./hotel-map-view.css";
import "./api-area-map.css";
import { useEffect } from "react";
import { divIcon, latLngBounds } from "leaflet";
import { Circle, MapContainer, Marker, Popup, TileLayer, useMap } from "react-leaflet";
import { Link } from "react-router-dom";
import { useLocale } from "@/features/localization/locale-provider";
import type { MapHotel } from "../api/b2b-hotel-map";
import type { GeoPoint } from "../lib/geo";

/*
 * Map of the results map view (API build). Reuses the Leaflet pieces of the demo search map (OSM
 * tiles, marker and popup styles) without changing the demo components. The view is framed on the
 * reference point and the hotels only: it never moves to the user's location, so no map tile is
 * requested for it.
 */
export interface AreaMapMarker { hotel: MapHotel; distanceKm: number; href: string; state: unknown }
export interface MapCentre extends GeoPoint { label: string; radiusKm: number | null }

const referenceIcon = divIcon({ className: "hotel-map-event hotel-map-event--reference", html: "<span></span>", iconSize: [28, 28], iconAnchor: [14, 28], popupAnchor: [0, -28] });
const userIcon = divIcon({ className: "hotel-map-event hotel-map-event--user", html: "<span></span>", iconSize: [28, 28], iconAnchor: [14, 28], popupAnchor: [0, -28] });
function pinIcon(label: string, active: boolean) {
  // The label is a formatted number and a fixed unit, so it holds no markup.
  return divIcon({ className: `hotel-map-marker${active ? " hotel-map-marker--active" : ""}`, html: `<span dir="ltr">${label}</span>`, iconSize: [72, 30], iconAnchor: [36, 15], popupAnchor: [0, -15] });
}

function Frame({ centre, markers }: { centre: MapCentre; markers: readonly AreaMapMarker[] }) {
  const map = useMap();
  // The key holds the coordinates themselves, so the view is reframed only when the points change.
  const key = [[centre.latitude, centre.longitude], ...markers.map(({ hotel }) => [hotel.latitude, hotel.longitude])].map((pair) => pair.join(",")).join("|");
  const radius = centre.radiusKm ?? 0;
  useEffect(() => {
    const points = key.split("|").map((pair) => pair.split(",").map(Number) as [number, number]);
    if (points.length === 1) {
      // No hotel with a location: still frame the reference point and its circle.
      map.setView(points[0], radius > 6 ? 11 : radius > 2 ? 13 : 14);
      return;
    }
    map.fitBounds(latLngBounds(points).pad(0.15), { maxZoom: 15 });
  }, [map, key, radius]);
  return null;
}

/** Keeps Leaflet's size right when its container is shown again (mobile List | Map toggle). */
function Resize({ visible }: { visible: boolean }) {
  const map = useMap();
  useEffect(() => { if (visible) map.invalidateSize(); }, [map, visible]);
  return null;
}

export default function ApiAreaMap({ centre, markers, user, active, onActivate, onSelect, formatDistance, referenceLabel, visible = true }: {
  centre: MapCentre;
  markers: readonly AreaMapMarker[];
  user: GeoPoint | null;
  active: number | null;
  onActivate: (hid: number | null) => void;
  onSelect: (hid: number) => void;
  formatDistance: (km: number) => string;
  referenceLabel: string;
  visible?: boolean;
}) {
  const { t, locale } = useLocale();
  return (
    <div className="hotel-map__frame api-area-map" data-area-map>
      <div dir="ltr" className="hotel-map__canvas-wrap api-area-map__wrap">
        <MapContainer center={[centre.latitude, centre.longitude]} zoom={13} scrollWheelZoom className="hotel-map__canvas hotel-area-map__canvas">
          <TileLayer
            url="https://tile.openstreetmap.org/{z}/{x}/{y}.png"
            attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
            maxZoom={19}
          />
          <Frame centre={centre} markers={markers} />
          <Resize visible={visible} />
          {centre.radiusKm !== null && <Circle center={[centre.latitude, centre.longitude]} radius={centre.radiusKm * 1000} pathOptions={{ weight: 1, fillOpacity: 0.04 }} />}
          <Marker position={[centre.latitude, centre.longitude]} icon={referenceIcon} title={centre.label} alt={centre.label} />
          {user && <Marker position={[user.latitude, user.longitude]} icon={userIcon} title={t("Your location", "موقعك")} alt={t("Your location", "موقعك")} zIndexOffset={500} />}
          {markers.map(({ hotel, distanceKm, href, state }) => {
            const isActive = active === hotel.hid;
            return (
              <Marker
                key={hotel.hid}
                position={[hotel.latitude, hotel.longitude]}
                icon={pinIcon(t(`${formatDistance(distanceKm)} km`, `${formatDistance(distanceKm)} كم`), isActive)}
                title={hotel.name}
                alt={hotel.name}
                zIndexOffset={isActive ? 1000 : 0}
                eventHandlers={{
                  mouseover: () => onActivate(hotel.hid),
                  click: () => onSelect(hotel.hid),
                }}
              >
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
            );
          })}
        </MapContainer>
      </div>
    </div>
  );
}
