import { MapPin, MoreHorizontal } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Badge, SafeImage } from "@/components/ui";
import type { ExternalMapProvider } from "@/lib/externalMapLinks";
import { cn } from "@/lib/utils";
import type { RouteStop } from "@/types/tripRoute";
import { ExternalMapsMenu } from "./ExternalMapsMenu";
import { formatDayTime } from "./routeEditing";
import { tagIcon } from "./routeLabels";
import styles from "../TripRouteView.module.scss";

export function RouteOriginCard({ stop }: { stop: RouteStop }) {
  const { t } = useTranslation();
  return (
  <article className={cn(styles.stopCard, styles.originCard)}>
    <div className={styles.originIconWrap} aria-hidden>
      <MapPin size={18} />
    </div>
    <div className={styles.stopCardBody}>
      <span className={styles.originEyebrow}>
        {t("tripWorkspace.route.fromMyLocation")}
      </span>
      <h3 className={styles.stopName}>{stop.name}</h3>
      <p className={styles.stopDescription}>{stop.description}</p>
    </div>
  </article>
  );
}

interface RouteStopCardProps {
  stop: RouteStop;
  /** Position in the route, counted from 1. */
  index: number;
  time: string;
  isActive: boolean;
  imageFailed: boolean;
  mapsMenuOpen: boolean;
  onActivate: () => void;
  onImageError: () => void;
  onMapsMenuChange: (open: boolean) => void;
  onOpenInMaps: (provider: ExternalMapProvider) => void;
  onOpenMenu: () => void;
  onTagClick: (tagId: string) => void;
}

export function RouteStopCard({
  stop,
  index,
  time,
  isActive,
  imageFailed,
  mapsMenuOpen,
  onActivate,
  onImageError,
  onMapsMenuChange,
  onOpenInMaps,
  onOpenMenu,
  onTagClick,
}: RouteStopCardProps) {
  const { t } = useTranslation();
  const displayName = stop.type === "free-day"
    ? t("tripWorkspace.route.freeDayTitle")
    : stop.name;
  const displayDescription = stop.type === "free-day"
    ? t("tripWorkspace.route.freeDayDescription")
    : stop.description;
  const isServiceStop = stop.type === "accommodation" || stop.type === "restaurant";
  const rawPhotoSrc = isServiceStop ? "" : stop.image;
  const photoSrc = imageFailed ? "" : rawPhotoSrc;
  const stopNumber = String(index).padStart(2, "0");
  const stopMarker = stop.type === "accommodation" ? "H" : stopNumber;
  const mapsMenu = stop.type !== "free-day" && (
    <ExternalMapsMenu
      isOpen={mapsMenuOpen}
      onToggle={() => onMapsMenuChange(!mapsMenuOpen)}
      onClose={() => onMapsMenuChange(false)}
      onSelect={onOpenInMaps}
      t={t}
    />
  );
  return (
    <article
      id={`route-stop-${encodeURIComponent(stop.id)}`}
      className={cn(
        styles.stopCard,
        stop.type === "accommodation" && styles.stopCardAccommodation,
        stop.type === "restaurant" && styles.stopCardRestaurant,
        isActive && styles.stopCardActive
      )}
      onClick={onActivate}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          onActivate();
        }
      }}
      tabIndex={0}
      role="button"
      aria-pressed={isActive}
    >
      {photoSrc ? (
        <div className={styles.stopImageWrap}>
          <SafeImage
            src={photoSrc}
            alt={displayName}
            fill
            className={styles.stopImage}
            loading="eager"
            onError={onImageError}
          />
          <div className={styles.stopImageOverlay}>
            {mapsMenu}
            <span className={styles.stopIndex}>{stopMarker}</span>
          </div>
        </div>
      ) : null}

      <div className={styles.stopCardBody}>
        <div className={styles.stopCardTop}>
          <span className={styles.stopMeta}>{formatDayTime(stop.day, time, t)}</span>
          <div className={styles.stopTopActions}>
            {!photoSrc && (
              <>
                {mapsMenu}
                <span className={styles.stopIndex}>{stopMarker}</span>
              </>
            )}
            {stop.type !== "free-day" && (
              <button
                type="button"
                className={styles.menuBtn}
                aria-label={t("common.more")}
                onClick={(e) => {
                  e.stopPropagation();
                  onOpenMenu();
                }}
              >
                <MoreHorizontal size={16} />
              </button>
            )}
          </div>
        </div>

        <h3 className={styles.stopName}>{displayName}</h3>
        <p className={styles.stopDescription}>{displayDescription}</p>

        {stop.tags.length > 0 && (
          <div className={styles.tags}>
            {stop.tags.map((tag) => {
              const Icon = tagIcon(tag.id);
              return (
                <button
                  key={tag.id}
                  type="button"
                  className={styles.tagBtn}
                  onClick={(e) => {
                    e.stopPropagation();
                    onTagClick(tag.id);
                  }}
                >
                  <Badge tone={tag.tone ?? "neutral"} size="sm">
                    {Icon && <Icon size={12} aria-hidden />}
                    {t(tag.labelKey)}
                  </Badge>
                </button>
              );
            })}
          </div>
        )}
      </div>
    </article>
  );
}
