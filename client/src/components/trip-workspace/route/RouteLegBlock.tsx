import { useTranslation } from "react-i18next";
import type { OriginLegSegment } from "@/lib/routeLegRouting";
import type { RouteLeg } from "@/types/tripRoute";
import { isWalkingDistanceLeg } from "./routeEditing";
import { legModeIcon, legModeLabel } from "./routeLabels";
import styles from "../TripRouteView.module.scss";

/** The way between two stops. With onClick it is a button that changes the transport. */
export function RouteLegBlock({ leg, onClick }: { leg: RouteLeg | OriginLegSegment; onClick?: () => void }) {
  const { t } = useTranslation();
  const LegIcon = legModeIcon(leg.mode);
  const walkingDistance = isWalkingDistanceLeg(leg);
  const content = (
    <>
      <span className={styles.legIcon} aria-hidden>
        <LegIcon size={15} />
      </span>
      <span className={styles.legMain}>
        <span className={styles.legTitle}>{legModeLabel(leg.mode, t)}</span>
        <span className={styles.legMeta}>
          {walkingDistance ? t("tripWorkspace.route.walkingDistance") : leg.duration}
          {!walkingDistance && leg.distance && leg.distance !== "—" ? ` · ${leg.distance}` : ""}
          {leg.via ? ` · ${t("tripWorkspace.route.via")} ${leg.via}` : ""}
        </span>
      </span>
    </>
  );

  if (!onClick) {
    return (
      <div className={styles.leg} data-mode={leg.mode}>
        {content}
      </div>
    );
  }

  return (
    <button
      type="button"
      className={styles.leg}
      data-mode={leg.mode}
      onClick={onClick}
    >
      {content}
    </button>
  );
}
