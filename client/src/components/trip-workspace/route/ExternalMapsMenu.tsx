import { useEffect, useRef } from "react";
import { ChevronDown, ExternalLink, Map as MapIcon } from "lucide-react";
import type { TFunction } from "i18next";
import type { ExternalMapProvider } from "@/lib/externalMapLinks";
import { cn } from "@/lib/utils";
import { MAP_PROVIDER_OPTIONS } from "./routeLabels";
import styles from "../TripRouteView.module.scss";

interface ExternalMapsMenuProps {
  isOpen: boolean;
  onToggle: () => void;
  onClose: () => void;
  onSelect: (provider: ExternalMapProvider) => void;
  t: TFunction;
  label?: string;
  ariaLabel?: string;
  className?: string;
  triggerClassName?: string;
  icon?: "external" | "map";
}

export function ExternalMapsMenu({
  isOpen,
  onToggle,
  onClose,
  onSelect,
  t,
  label,
  ariaLabel,
  className,
  triggerClassName,
  icon = "external",
}: ExternalMapsMenuProps) {
  const ref = useRef<HTMLDivElement>(null);
  const TriggerIcon = icon === "map" ? MapIcon : ExternalLink;
  const resolvedLabel = label ?? t("tripWorkspace.route.openInMaps");
  const resolvedAriaLabel = ariaLabel ?? resolvedLabel;

  useEffect(() => {
    if (!isOpen) return;
    const handlePointerDown = (event: MouseEvent) => {
      if (ref.current && !ref.current.contains(event.target as Node)) {
        onClose();
      }
    };
    document.addEventListener("mousedown", handlePointerDown);
    return () => document.removeEventListener("mousedown", handlePointerDown);
  }, [isOpen, onClose]);

  return (
    <div className={cn(styles.mapsMenuWrap, className)} ref={ref} onClick={(e) => e.stopPropagation()}>
      <button
        type="button"
        className={cn(styles.mapsMenuTrigger, triggerClassName)}
        aria-label={resolvedAriaLabel}
        aria-expanded={isOpen}
        aria-haspopup="menu"
        onClick={onToggle}
      >
        <TriggerIcon size={icon === "map" ? 15 : 12} aria-hidden />
        <span>{resolvedLabel}</span>
        <ChevronDown size={12} className={cn(styles.mapsMenuChevron, isOpen && styles.mapsMenuChevronOpen)} aria-hidden />
      </button>
      {isOpen && (
        <div className={styles.mapsMenuDropdown} role="menu">
          {MAP_PROVIDER_OPTIONS.map(({ provider, labelKey }) => (
            <button
              key={provider}
              type="button"
              role="menuitem"
              className={styles.mapsMenuItem}
              onClick={() => onSelect(provider)}
            >
              {t(labelKey)}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
