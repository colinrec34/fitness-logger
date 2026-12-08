import { useEffect } from "react";
import { MapContainer, Marker, Popup, TileLayer, useMap } from "react-leaflet";
import "../lib/leafletIconFix";

function Recenter({ lat, lon }: { lat: number; lon: number }) {
  const map = useMap();
  useEffect(() => {
    map.setView([lat, lon], 12, { animate: true });
  }, [lat, lon, map]);
  return null;
}

// A small map with one marker: where a session took place.
export default function LocationMap({ name, lat, lon }: { name: string; lat: number; lon: number }) {
  return (
    <MapContainer center={[lat, lon]} zoom={11} scrollWheelZoom={false} className="h-full w-full">
      <TileLayer url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" />
      <Marker position={[lat, lon]}>
        <Popup>{name}</Popup>
      </Marker>
      <Recenter lat={lat} lon={lon} />
    </MapContainer>
  );
}
