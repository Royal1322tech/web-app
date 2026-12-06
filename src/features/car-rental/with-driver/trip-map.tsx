import "leaflet/dist/leaflet.css";
import "@/features/hotels/components/hotel-map-view.css";
import { useEffect } from "react";
import { divIcon, latLngBounds } from "leaflet";
import { MapContainer, Marker, TileLayer, useMap, useMapEvents } from "react-leaflet";

/* Lazy-loaded OpenStreetMap view. Markers only for points that have real coordinates; no route line, distance or duration is ever drawn. */
const icon = divIcon({ className: "hotel-map-event hotel-map-event--reference", html: "<span></span>", iconSize: [28, 28], iconAnchor: [14, 28] });
export interface MapPoint { lat: number; lng: number; label: string }

function Fit({ points, centre }: { points: MapPoint[]; centre: [number, number] }) {
  const map = useMap();
  useEffect(() => {
    if (points.length > 1) map.fitBounds(latLngBounds(points.map((p) => [p.lat, p.lng] as [number, number])), { padding: [32, 32], maxZoom: 15 });
    else map.setView(points[0] ? [points[0].lat, points[0].lng] : centre, points[0] ? 14 : 11);
  }, [map, points, centre]);
  return null;
}
function Picker({ onPick }: { onPick: (lat: number, lng: number) => void }) {
  useMapEvents({ click: (event) => onPick(Number(event.latlng.lat.toFixed(5)), Number(event.latlng.lng.toFixed(5))) });
  return null;
}

export default function TripMap({ centre, points, onPick }: { centre: [number, number]; points: MapPoint[]; onPick?: (lat: number, lng: number) => void }) {
  return (
    <div dir="ltr" style={{ width: "100%", height: "100%" }} data-trip-map>
      <MapContainer center={centre} zoom={11} scrollWheelZoom={false} style={{ width: "100%", height: "100%" }} dragging touchZoom>
        <TileLayer url="https://tile.openstreetmap.org/{z}/{x}/{y}.png" attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors' maxZoom={19} />
        {points.map((point) => <Marker key={`${point.lat},${point.lng}`} position={[point.lat, point.lng]} icon={icon} title={point.label} alt={point.label} />)}
        <Fit points={points} centre={centre} />
        {onPick && <Picker onPick={onPick} />}
      </MapContainer>
    </div>
  );
}
