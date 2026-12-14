import "leaflet/dist/leaflet.css";
import "./hotel-map-view.css";
import "./api-area-map.css";
import { useEffect, useRef, useState } from "react";
import { divIcon, latLngBounds } from "leaflet";
import { Circle, MapContainer, Marker, Popup, TileLayer, Tooltip, useMap, useMapEvents } from "react-leaflet";
import { Link } from "react-router-dom";
import { useLocale } from "@/features/localization/locale-provider";
import { mapHotelKey, type MapHotel } from "../api/b2b-hotel-map";
import type { GeoPoint } from "../lib/geo";

/*
 * Map of the results map view (API build). Reuses the Leaflet pieces of the demo search map (OSM
 * tiles, marker and popup styles) without changing the demo components. The view is framed on the
 * reference point and the hotels only: it never moves to the user's location, so no map tile is
 * requested for it.
 */
export interface AreaMapMarker { hotel: MapHotel; distanceKm: number; href: string; state: unknown }
export interface MapCentre extends GeoPoint { label: string; radiusKm: number | null; kind?: "area" | "city" | "place" }

const referenceIcon = divIcon({ className: "hotel-map-event hotel-map-event--reference", html: "<span></span>", iconSize: [28, 28], iconAnchor: [14, 28], popupAnchor: [0, -28] });
// A chosen place (hospital, landmark…) gets its own target marker, distinct from the hotel pins.
const placeIcon = divIcon({ className: "area-map-place", html: "<span></span>", iconSize: [34, 34], iconAnchor: [17, 17] });
function clusterIcon(count: number) {
  return divIcon({ className: "area-map-cluster", html: `<span dir="ltr">${count}</span>`, iconSize: [40, 40], iconAnchor: [20, 20] });
}
const CLUSTER_CELL = 44; // px: pins closer than this share a cluster until the map is zoomed in
const CLUSTER_MAX_ZOOM = 17;
function pinIcon(label: string, active: boolean) {
  // The label is a formatted number and a fixed unit, so it holds no markup.
  return divIcon({ className: `hotel-map-marker${active ? " hotel-map-marker--active" : ""}`, html: `<span dir="ltr">${label}</span>`, iconSize: [72, 30], iconAnchor: [36, 15], popupAnchor: [0, -15] });
}

function Frame({ centre, markers, visible }: { centre: MapCentre; markers: readonly AreaMapMarker[]; visible: boolean }) {
  const map = useMap();
  // The key holds the coordinates and radius themselves, so the view is reframed only when they change.
  const key = [[centre.latitude, centre.longitude], ...markers.map(({ hotel }) => [hotel.latitude, hotel.longitude])].map((pair) => pair.join(",")).join("|");
  const radius = centre.radiusKm ?? 0;
  const fit = useRef<() => void>(() => undefined);
  const touched = useRef(false); // the user panned or zoomed: a resize then keeps their view
  useEffect(() => {
    const points = key.split("|").map((pair) => pair.split(",").map(Number) as [number, number]);
    // The reference point, its radius circle and every returned hotel are in view.
    const bounds = latLngBounds(points);
    if (radius > 0) {
      // The circle's box, computed directly (a Leaflet circle only has bounds once it is on a map).
      const [lat, lng] = points[0];
      const dLat = (radius * 1000) / 111_320;
      const dLng = dLat / Math.max(Math.cos((lat * Math.PI) / 180), 0.01);
      bounds.extend([lat - dLat, lng - dLng]).extend([lat + dLat, lng + dLng]);
    }
    fit.current = () => {
      if (points.length === 1 && radius === 0) map.setView(points[0], 14);
      else map.fitBounds(bounds.pad(0.08), { maxZoom: 15 });
    };
    touched.current = false;
    // Only when the map is actually on screen (on phones the List view hides it; the observer below fits it when it appears).
    const container = map.getContainer();
    if (container.clientWidth > 0 && container.clientHeight > 0) { map.invalidateSize({ animate: false }); fit.current(); }
  }, [map, key, radius, visible]);

  // Viewport and orientation changes: Leaflet re-reads its size, then the view is refitted unless the user moved it.
  useEffect(() => {
    const container = map.getContainer();
    const markTouched = () => { touched.current = true; };
    const events = ["pointerdown", "wheel", "keydown"] as const;
    for (const name of events) container.addEventListener(name, markTouched, { passive: true });
    let frame = 0;
    const observer = new ResizeObserver(() => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        if (container.clientWidth === 0 || container.clientHeight === 0) return; // hidden (mobile List view)
        map.invalidateSize({ animate: false });
        if (!touched.current) fit.current();
      });
    });
    observer.observe(container);
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      for (const name of events) container.removeEventListener(name, markTouched);
    };
  }, [map]);
  return null;
}

type Group = { markers: AreaMapMarker[]; latitude: number; longitude: number };
/** Groups pins that would overlap at the current zoom (grid in screen pixels). The active pin stays on its own. */
function clusterMarkers(map: ReturnType<typeof useMap>, markers: readonly AreaMapMarker[], active: string | null): Group[] {
  const zoom = map.getZoom();
  if (zoom >= CLUSTER_MAX_ZOOM) return markers.map((marker) => ({ markers: [marker], latitude: marker.hotel.latitude, longitude: marker.hotel.longitude }));
  const cells = new Map<string, AreaMapMarker[]>();
  const singles: AreaMapMarker[] = [];
  for (const marker of markers) {
    if (mapHotelKey(marker.hotel) === active) { singles.push(marker); continue; }
    const point = map.project([marker.hotel.latitude, marker.hotel.longitude], zoom);
    const cell = `${Math.floor(point.x / CLUSTER_CELL)}:${Math.floor(point.y / CLUSTER_CELL)}`;
    cells.set(cell, [...(cells.get(cell) ?? []), marker]);
  }
  const groups: Group[] = singles.map((marker) => ({ markers: [marker], latitude: marker.hotel.latitude, longitude: marker.hotel.longitude }));
  for (const members of cells.values()) {
    groups.push({
      markers: members,
      latitude: members.reduce((sum, { hotel }) => sum + hotel.latitude, 0) / members.length,
      longitude: members.reduce((sum, { hotel }) => sum + hotel.longitude, 0) / members.length,
    });
  }
  return groups;
}

/** Re-clusters on zoom; a cluster click zooms to its hotels. */
function useClusters(markers: readonly AreaMapMarker[], active: string | null): Group[] {
  const map = useMap();
  const [zoom, setZoom] = useState(() => map.getZoom());
  useMapEvents({ zoomend: () => setZoom(map.getZoom()), resize: () => setZoom(map.getZoom()) });
  // `zoom` is read so the memo-free computation below re-runs when it changes.
  void zoom;
  return clusterMarkers(map, markers, active);
}

/** Keeps Leaflet's size right when its container is shown again (mobile List | Map toggle). */
function Resize({ visible }: { visible: boolean }) {
  const map = useMap();
  useEffect(() => { if (visible) map.invalidateSize(); }, [map, visible]);
  return null;
}

function HotelPins({ markers, active, onActivate, onSelect, formatDistance, referenceLabel }: {
  markers: readonly AreaMapMarker[]; active: string | null; onActivate: (key: string | null) => void; onSelect: (key: string) => void;
  formatDistance: (km: number) => string; referenceLabel: string;
}) {
  const { t, locale } = useLocale();
  const map = useMap();
  const groups = useClusters(markers, active);
  return (
    <>
      {groups.map((group) => {
        if (group.markers.length > 1) {
          const bounds = latLngBounds(group.markers.map(({ hotel }) => [hotel.latitude, hotel.longitude] as [number, number]));
          const title = t(`${group.markers.length} hotels. Zoom in.`, `${group.markers.length} فنادق. قرّب الخريطة.`);
          return (
            <Marker
              key={`cluster-${group.markers.map(({ hotel }) => mapHotelKey(hotel)).join("-")}`}
              position={[group.latitude, group.longitude]}
              icon={clusterIcon(group.markers.length)}
              title={title}
              alt={title}
              eventHandlers={{ click: () => map.fitBounds(bounds.pad(0.3), { maxZoom: CLUSTER_MAX_ZOOM }) }}
            />
          );
        }
        const { hotel, distanceKm, href, state } = group.markers[0];
        const id = mapHotelKey(hotel);
        const isActive = active === id;
        return (
          <Marker
            key={id}
            position={[hotel.latitude, hotel.longitude]}
            icon={pinIcon(t(`${formatDistance(distanceKm)} km`, `${formatDistance(distanceKm)} كم`), isActive)}
            title={hotel.name}
            alt={hotel.name}
            zIndexOffset={isActive ? 1000 : 0}
            eventHandlers={{ mouseover: () => onActivate(id), click: () => onSelect(id) }}
          >
            <Popup>
              <div className="hotel-map__popup" dir={locale === "ar" ? "rtl" : "ltr"} data-area-map-popup={id}>
                <strong><bdi>{hotel.name}</bdi></strong>
                {hotel.stars ? <span aria-label={t(`${Math.round(hotel.stars)}-star hotel`, `فندق ${Math.round(hotel.stars)} نجوم`)}>{"★".repeat(Math.round(hotel.stars))}</span> : null}
                <span data-distance>{t(`${formatDistance(distanceKm)} km ${referenceLabel}`, `${formatDistance(distanceKm)} كم ${referenceLabel}`)}</span>
                <small>{t("Straight-line, approximate", "مسافة مباشرة تقريبية")}</small>
                <Link to={href} state={state}>{hotel.offline ? t("View offers", "عرض العروض") : t("View rooms", "عرض الغرف")}</Link>
              </div>
            </Popup>
          </Marker>
        );
      })}
    </>
  );
}

export default function ApiAreaMap({ centre, markers, active, onActivate, onSelect, formatDistance, referenceLabel, visible = true }: {
  centre: MapCentre;
  markers: readonly AreaMapMarker[];
  active: string | null;
  onActivate: (key: string | null) => void;
  onSelect: (key: string) => void;
  formatDistance: (km: number) => string;
  referenceLabel: string;
  visible?: boolean;
}) {
  return (
    <div className="hotel-map__frame api-area-map" data-area-map>
      <div dir="ltr" className="hotel-map__canvas-wrap api-area-map__wrap">
        <MapContainer center={[centre.latitude, centre.longitude]} zoom={13} scrollWheelZoom className="hotel-map__canvas hotel-area-map__canvas">
          <TileLayer
            url="https://tile.openstreetmap.org/{z}/{x}/{y}.png"
            attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
            maxZoom={19}
          />
          <Resize visible={visible} />
          <Frame centre={centre} markers={markers} visible={visible} />
          {centre.radiusKm !== null && <Circle center={[centre.latitude, centre.longitude]} radius={centre.radiusKm * 1000} pathOptions={{ color: "#0f6f74", weight: 2, dashArray: "6 6", fillColor: "#0f6f74", fillOpacity: 0.06 }} />}
          <Marker position={[centre.latitude, centre.longitude]} icon={centre.kind === "place" ? placeIcon : referenceIcon} title={centre.label} alt={centre.label} zIndexOffset={900}>
            {centre.kind === "place" && <Tooltip permanent direction="top" offset={[0, -18]} className="area-map-place-label"><bdi>{centre.label}</bdi></Tooltip>}
          </Marker>
          <HotelPins markers={markers} active={active} onActivate={onActivate} onSelect={onSelect} formatDistance={formatDistance} referenceLabel={referenceLabel} />
        </MapContainer>
      </div>
    </div>
  );
}
