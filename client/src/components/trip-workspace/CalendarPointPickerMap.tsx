"use client";

import { CircleMarker, MapContainer, TileLayer, useMap, useMapEvents } from "react-leaflet";
import { useEffect, useMemo } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import styles from "./CalendarPointPickerMap.module.scss";

type CalendarPointPickerMapProps = {
  routeCoordinates: [number, number][];
  selected: [number, number] | null;
  onSelect: (coordinates: [number, number]) => void;
};

function validCoordinate(point: [number, number]): boolean {
  return Number.isFinite(point[0]) && Number.isFinite(point[1]) && point[0] !== 0 && point[1] !== 0;
}

function FitRoute({ coordinates }: { coordinates: [number, number][] }) {
  const map = useMap();
  const key = coordinates.map((point) => point.join(",")).join(";");

  useEffect(() => {
    const valid = coordinates.filter(validCoordinate);
    if (valid.length === 0) return;
    const frame = requestAnimationFrame(() => {
      try {
        map.invalidateSize();
        if (valid.length === 1) {
          map.setView(valid[0]!, 12, { animate: false });
          return;
        }
        map.fitBounds(L.latLngBounds(valid), { padding: [36, 36], maxZoom: 12, animate: false });
      } catch {
        // Leaflet can briefly receive zero-sized modal bounds during open animation.
      }
    });
    return () => cancelAnimationFrame(frame);
  }, [key, map, coordinates]);

  return null;
}

function ClickPicker({ onSelect }: { onSelect: (coordinates: [number, number]) => void }) {
  useMapEvents({
    click(event) {
      onSelect([event.latlng.lat, event.latlng.lng]);
    },
  });
  return null;
}

export function CalendarPointPickerMap({ routeCoordinates, selected, onSelect }: CalendarPointPickerMapProps) {
  const validRouteCoordinates = useMemo(
    () => routeCoordinates.filter(validCoordinate),
    [routeCoordinates]
  );
  const center = useMemo<[number, number]>(() => {
    if (validRouteCoordinates.length === 0) return [53.9023, 27.5619];
    const lat = validRouteCoordinates.reduce((sum, point) => sum + point[0], 0) / validRouteCoordinates.length;
    const lng = validRouteCoordinates.reduce((sum, point) => sum + point[1], 0) / validRouteCoordinates.length;
    return [lat, lng];
  }, [validRouteCoordinates]);

  return (
    <div className={styles.wrap}>
      <MapContainer center={center} zoom={validRouteCoordinates.length ? 10 : 7} scrollWheelZoom className={styles.map}>
        <TileLayer
          attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OSM</a> &copy; <a href="https://carto.com/">CARTO</a>'
          url="https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png"
          maxZoom={19}
          detectRetina
        />
        <FitRoute coordinates={validRouteCoordinates} />
        <ClickPicker onSelect={onSelect} />
        {selected ? (
          <CircleMarker
            center={selected}
            radius={9}
            pathOptions={{ weight: 4, fillOpacity: 0.92 }}
          />
        ) : null}
      </MapContainer>
    </div>
  );
}
