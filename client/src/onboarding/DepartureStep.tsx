"use client";

import { useState, useCallback, useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import {
  MapPin,
  Crosshair,
  Search,
  Loader2,
  Plus,
  Minus,
  Navigation,
} from "lucide-react";
import type { DepartureLocation } from "./onboardingTypes";
import { geocodeCity } from "@/lib/mapApi";
import styles from "./DepartureStep.module.scss";

interface DepartureStepProps {
  departureLocation: DepartureLocation;
  onDepartureLocationChange: (location: DepartureLocation) => void;
}

const MINSK_LAT = 53.9006;
const MINSK_LNG = 27.559;

const LEAFLET_CSS_HREF = "https://unpkg.com/leaflet@1.9.4/dist/leaflet.css";

export function DepartureStep({
  departureLocation,
  onDepartureLocationChange,
}: DepartureStepProps) {
  const { t } = useTranslation();
  const [geoLoading, setGeoLoading] = useState(false);
  const [geoError, setGeoError] = useState("");
  const [searchValue, setSearchValue] = useState(departureLocation.label);
  const [mapCenter, setMapCenter] = useState<[number, number]>([
    departureLocation.lat ?? MINSK_LAT,
    departureLocation.lng ?? MINSK_LNG,
  ]);
  const [mapZoom, setMapZoom] = useState(12);
  const mapRef = useRef<HTMLDivElement>(null);
  const mapInstanceRef = useRef<unknown>(null);
  const markerRef = useRef<unknown>(null);
  const initialCenterRef = useRef<[number, number]>([
    departureLocation.lat ?? MINSK_LAT,
    departureLocation.lng ?? MINSK_LNG,
  ]);
  const initialZoomRef = useRef(12);

  const displayedLat = departureLocation.lat ?? MINSK_LAT;
  const displayedLng = departureLocation.lng ?? MINSK_LNG;

  const displayedCity =
    departureLocation.city ??
    departureLocation.label.split(",")[0]?.trim() ??
    "";
  const displayedCountry =
    departureLocation.country ??
    departureLocation.label
      .split(",")
      .slice(1)
      .join(",")
      .trim() ??
    "";

  useEffect(() => {
    setSearchValue(departureLocation.label);
    if (departureLocation.lat != null && departureLocation.lng != null) {
      setMapCenter([departureLocation.lat, departureLocation.lng]);
    }
  }, [departureLocation]);

  useEffect(() => {
    async function initMap() {
      if (!mapRef.current) return;

      const leaflet = await import("leaflet");
      const L = (leaflet.default ?? leaflet) as typeof import("leaflet");

      if (!document.querySelector(`link[href="${LEAFLET_CSS_HREF}"]`)) {
        const link = document.createElement("link");
        link.rel = "stylesheet";
        link.href = LEAFLET_CSS_HREF;
        link.crossOrigin = "";
        document.head.appendChild(link);
      }

      if (mapInstanceRef.current) {
        (mapInstanceRef.current as import("leaflet").Map).remove();
        mapInstanceRef.current = null;
      }

      const map = L.map(mapRef.current, {
        center: initialCenterRef.current,
        zoom: initialZoomRef.current,
        zoomControl: false,
        attributionControl: false,
        dragging: false,
        scrollWheelZoom: false,
        doubleClickZoom: false,
        touchZoom: false,
      });

      L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
        maxZoom: 19,
      }).addTo(map);

      const customIcon = L.divIcon({
        className: styles.markerIcon,
        html: `<div class="${styles.markerPin}"><svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="#8A5A78" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 10c0 4.993-5.539 10.193-7.399 11.799a1 1 0 0 1-1.202 0C9.539 20.193 4 14.993 4 10a8 8 0 0 1 16 0"/><circle cx="12" cy="10" r="3"/></svg></div>`,
        iconSize: [28, 28],
        iconAnchor: [14, 28],
      });

      const marker = L.marker(mapCenter, { icon: customIcon }).addTo(map);
      markerRef.current = marker;
      mapInstanceRef.current = map;

      setTimeout(() => map.invalidateSize(), 100);
    }

    initMap();

    return () => {
      if (mapInstanceRef.current) {
        (mapInstanceRef.current as import("leaflet").Map).remove();
        mapInstanceRef.current = null;
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (mapInstanceRef.current) {
      const map = mapInstanceRef.current as import("leaflet").Map;
      const marker = markerRef.current as import("leaflet").Marker | null;
      map.setView(mapCenter, mapZoom);
      if (marker) {
        marker.setLatLng(mapCenter);
      }
    }
  }, [mapCenter, mapZoom]);

  const handleUseCurrentLocation = useCallback(() => {
    if (!navigator.geolocation) {
      setGeoError(t("onboarding.geoUnavailable"));
      return;
    }

    setGeoLoading(true);
    setGeoError("");

    navigator.geolocation.getCurrentPosition(
      (position) => {
        const { latitude, longitude } = position.coords;
        const newLocation: DepartureLocation = {
          label: `${latitude.toFixed(4)}, ${longitude.toFixed(4)}`,
          lat: latitude,
          lng: longitude,
          source: "browser-geolocation",
        };
        onDepartureLocationChange(newLocation);
        setMapCenter([latitude, longitude]);
        setMapZoom(14);
        setGeoLoading(false);

        fetch(
          `https://nominatim.openstreetmap.org/reverse?lat=${latitude}&lon=${longitude}&format=json`,
          { headers: { "User-Agent": "Vandrouka Travel App" } }
        )
          .then((res) => res.json())
          .then((data) => {
            if (data?.address) {
              const city =
                data.address.city ??
                data.address.town ??
                data.address.village ??
                data.address.state ??
                "";
              const country = data.address.country ?? "";
              const label =
                city && country
                  ? `${city}, ${country}`
                  : data.display_name ?? newLocation.label;
              onDepartureLocationChange({
                ...newLocation,
                label,
                city,
                country,
                source: "browser-geolocation",
              });
            }
          })
          .catch(() => {});
      },
      () => {
        setGeoError(t("onboarding.geoDenied"));
        setGeoLoading(false);
      },
      { timeout: 10000, enableHighAccuracy: false }
    );
  }, [t, onDepartureLocationChange]);

  const handleSearchBlur = useCallback(() => {
    const val = searchValue.trim();
    if (!val) return;

    const parts = val.split(",").map((s) => s.trim());
    const city = parts[0] || "";
    const country = parts.slice(1).join(",").trim() || undefined;

    if (city) {
      geocodeCity(city, country)
        .then((coords) => {
          if (coords) {
            onDepartureLocationChange({
              label: val,
              city,
              country,
              lat: coords.lat,
              lng: coords.lon,
              source: "geocode",
            });
            setMapCenter([coords.lat, coords.lon]);
            setMapZoom(12);
          } else {
            onDepartureLocationChange({
              label: val,
              city,
              country,
              source: "manual",
            });
          }
        })
        .catch(() => {
          onDepartureLocationChange({
            label: val,
            city,
            country,
            source: "manual",
          });
        });
    }
  }, [searchValue, onDepartureLocationChange]);

  const handleSearchKeyDown = useCallback(
    (e: React.KeyboardEvent) => {
      if (e.key === "Enter") {
        e.preventDefault();
        handleSearchBlur();
      }
    },
    [handleSearchBlur]
  );

  const handleZoomIn = useCallback(() => {
    setMapZoom((z) => Math.min(z + 1, 18));
  }, []);

  const handleZoomOut = useCallback(() => {
    setMapZoom((z) => Math.max(z - 1, 3));
  }, []);

  const handleLocate = useCallback(() => {
    setMapCenter([displayedLat, displayedLng]);
    setMapZoom(14);
  }, [displayedLat, displayedLng]);

  return (
    <div className={styles.wrap}>
      <h1 className={styles.title}>{t("onboarding.departureTitle")}</h1>

      <div className={styles.columns}>
        <div className={styles.leftCol}>
          <button
            type="button"
            className={styles.geoBtn}
            onClick={handleUseCurrentLocation}
            disabled={geoLoading}
          >
            {geoLoading ? (
              <Loader2 size={18} className={styles.spin} />
            ) : (
              <Crosshair size={18} />
            )}
            <span>
              {geoLoading
                ? t("onboarding.detectingLocation")
                : t("onboarding.useCurrentLocation")}
            </span>
          </button>

          {geoError && <p className={styles.geoError}>{geoError}</p>}

          <div className={styles.searchWrap}>
            <Search size={16} className={styles.searchIcon} />
            <input
              type="text"
              className={styles.searchInput}
              placeholder={t("onboarding.departurePlaceholder")}
              value={searchValue}
              onChange={(e) => setSearchValue(e.target.value)}
              onBlur={handleSearchBlur}
              onKeyDown={handleSearchKeyDown}
            />
          </div>
        </div>

        <div className={styles.rightCol}>
          <div className={styles.mapCard}>
            <div ref={mapRef} className={styles.mapContainer} />

            <div className={styles.mapControls}>
              <button
                type="button"
                className={styles.mapCtrlBtn}
                onClick={handleZoomIn}
                aria-label="Zoom in"
              >
                <Plus size={14} />
              </button>
              <button
                type="button"
                className={styles.mapCtrlBtn}
                onClick={handleZoomOut}
                aria-label="Zoom out"
              >
                <Minus size={14} />
              </button>
              <button
                type="button"
                className={styles.mapCtrlBtn}
                onClick={handleLocate}
                aria-label="Locate"
              >
                <Navigation size={14} />
              </button>
            </div>

            <div className={styles.locationCard}>
              <MapPin size={14} className={styles.locationPin} />
              <div className={styles.locationInfo}>
                <span className={styles.locationCity}>
                  {displayedCity || t("onboarding.currentLocation")}
                </span>
                {displayedCountry && (
                  <span className={styles.locationCountry}>
                    {displayedCountry}
                  </span>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
