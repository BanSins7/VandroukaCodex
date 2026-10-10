"use client";

import { useEffect } from "react";
import L from "leaflet";
import { CircleMarker, MapContainer, TileLayer, Tooltip, useMap } from "react-leaflet";
import "leaflet/dist/leaflet.css";
import { CARTO_OSM_ATTRIBUTION, CARTO_VOYAGER_TILE_URL } from "@/lib/cartoBasemap";
import { catalogDisplayName } from "@/lib/catalogLocations";
import { catalogLocalizedCityLabel } from "@/lib/catalogLocalization";
import type { CatalogLocation } from "@/types/tripLocationsCatalog";
import styles from "./TripLocationsCatalogMap.module.scss";

interface TripLocationsCatalogMapProps {
  places: CatalogLocation[];
  locale: string;
  selectedIds: Set<string>;
  onPlaceClick: (place: CatalogLocation) => void;
}

function FitFilteredPlaces({ places }: { places: CatalogLocation[] }) {
  const map = useMap();

  useEffect(() => {
    const coordinates = places
      .map((place) => place.coordinates)
      .filter(([lat, lng]) => Number.isFinite(lat) && Number.isFinite(lng));

    if (coordinates.length === 0) return;
    if (coordinates.length === 1) {
      map.setView(coordinates[0], 12, { animate: false });
      return;
    }

    const bounds = L.latLngBounds(coordinates.map(([lat, lng]) => L.latLng(lat, lng)));
    map.fitBounds(bounds, { padding: [28, 28], maxZoom: 12, animate: false });
  }, [map, places]);

  return null;
}

export function TripLocationsCatalogMap({
  places,
  locale,
  selectedIds,
  onPlaceClick,
}: TripLocationsCatalogMapProps) {
  return (
    <div className={styles.mapFrame} data-testid="trip-locations-catalog-map">
      <MapContainer
        center={[53.7098, 27.9534]}
        zoom={7}
        scrollWheelZoom
        className={styles.map}
      >
        <TileLayer attribution={CARTO_OSM_ATTRIBUTION} url={CARTO_VOYAGER_TILE_URL} />
        <FitFilteredPlaces places={places} />

        {places.map((place) => {
          const selected = selectedIds.has(place.id);
          return (
            <CircleMarker
              key={place.id}
              center={place.coordinates}
              radius={selected ? 9 : 7}
              pathOptions={{
                color: selected ? "#184d6b" : "#315f78",
                fillColor: selected ? "#184d6b" : "#ffffff",
                fillOpacity: selected ? 0.95 : 0.9,
                weight: selected ? 3 : 2,
              }}
              eventHandlers={{ click: () => onPlaceClick(place) }}
            >
              <Tooltip direction="top" offset={[0, -8]} opacity={1}>
                <strong>{catalogDisplayName(place, locale)}</strong>
                {place.city ? <><br />{catalogLocalizedCityLabel(place.city, locale)}</> : null}
              </Tooltip>
            </CircleMarker>
          );
        })}
      </MapContainer>
    </div>
  );
}
