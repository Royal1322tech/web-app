import "leaflet/dist/leaflet.css";
import "./hotel-map-view.css";
import { useEffect } from "react";
import { divIcon } from "leaflet";
import { MapContainer, Marker, TileLayer, useMap } from "react-leaflet";
import type { GeoPoint } from "../lib/geo";

const hotelIcon = divIcon({ className: "hotel-map-event hotel-map-event--reference", html: "<span></span>", iconSize: [28, 28], iconAnchor: [14, 28] });

/** Centres on the hotel whenever its coordinates change (and not on other re-renders, so panning is kept). */
function Centre({ point }: { point: GeoPoint }) {
  const map = useMap();
  const { latitude, longitude } = point;
  useEffect(() => { map.setView([latitude, longitude], 15); }, [map, latitude, longitude]);
  return null;
}

/** One OpenStreetMap view with exactly one marker: the selected hotel. Other hotels are never drawn. */
export default function SingleHotelMap({ point, label }: { point: GeoPoint; label: string }) {
  return (
    <div dir="ltr" className="single-hotel-map" data-single-hotel-map>
      <MapContainer center={[point.latitude, point.longitude]} zoom={15} scrollWheelZoom={false} className="single-hotel-map__canvas">
        <TileLayer
          url="https://tile.openstreetmap.org/{z}/{x}/{y}.png"
          attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
          maxZoom={19}
        />
        <Marker position={[point.latitude, point.longitude]} icon={hotelIcon} title={label} alt={label} />
        <Centre point={point} />
      </MapContainer>
    </div>
  );
}
