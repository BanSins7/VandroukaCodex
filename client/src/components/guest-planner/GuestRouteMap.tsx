"use client";

import { useEffect } from "react";
import { CircleMarker, MapContainer, Polyline, TileLayer, Tooltip, useMap } from "react-leaflet";
import type { GuestPlannerPlace } from "@/lib/guestPlanner";

function FitRoute({ points }: { points: [number, number][] }) {
  const map = useMap();
  useEffect(() => {
    if (points.length === 1) map.setView(points[0], 9);
    else if (points.length > 1) map.fitBounds(points, { padding: [28, 28], maxZoom: 10 });
  }, [map, points]);
  return null;
}

export default function GuestRouteMap({
  departure,
  places,
  geometry,
  label,
}: {
  departure: { label: string; lat?: number; lng?: number };
  places: GuestPlannerPlace[];
  geometry: [number, number][] | null;
  label: string;
}) {
  const poiPoints = places.map((place) => place.coordinates);
  const points = departure.lat !== undefined && departure.lng !== undefined
    ? [[departure.lat, departure.lng] as [number, number], ...poiPoints]
    : poiPoints;
  const center = points[0] ?? [53.7098, 27.9534];

  return (
    <MapContainer center={center} zoom={7} scrollWheelZoom={false} aria-label={label}>
      <TileLayer
        attribution="&copy; OpenStreetMap contributors"
        url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
      />
      <FitRoute points={geometry?.length ? geometry : points} />
      {geometry && <Polyline positions={geometry} pathOptions={{ color: "#b43f32", weight: 4, opacity: 0.88 }} />}
      {departure.lat !== undefined && departure.lng !== undefined && (
        <CircleMarker center={[departure.lat, departure.lng]} radius={8} pathOptions={{ color: "#152d43", fillColor: "#152d43", fillOpacity: 1 }}>
          <Tooltip>{departure.label}</Tooltip>
        </CircleMarker>
      )}
      {places.map((place, index) => (
        <CircleMarker key={place.id} center={place.coordinates} radius={9} pathOptions={{ color: "#fffaf0", weight: 3, fillColor: "#b43f32", fillOpacity: 1 }}>
          <Tooltip>{index + 1}. {place.name}</Tooltip>
        </CircleMarker>
      ))}
    </MapContainer>
  );
}
