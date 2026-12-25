/** Dialogs of the route editor: stop menu, stop details, visit time, transport. */
import { Banknote, BedDouble, Clock3, ExternalLink, MapPin, Trash2, Utensils } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Badge, Button, Input, Modal, SafeImage } from "@/components/ui";
import type { ExternalMapProvider } from "@/lib/externalMapLinks";
import { ORIGIN_STOP_ID } from "@/lib/routeLegRouting";
import { cn } from "@/lib/utils";
import type { RouteLeg, RouteStop } from "@/types/tripRoute";
import { formatDayTime } from "./routeEditing";
import { MAP_PROVIDER_OPTIONS, legModeIcon, tagIcon } from "./routeLabels";
import type { RouteEditing } from "./useRouteEditing";
import styles from "../TripRouteView.module.scss";

export function StopMenuDialog({
  stop,
  onClose,
  onEditTime,
  onOpenInMaps,
  onRemove,
}: {
  stop: RouteStop | null;
  onClose: () => void;
  onEditTime: (stop: RouteStop) => void;
  onOpenInMaps: (stop: RouteStop, provider: ExternalMapProvider) => void;
  onRemove: (stop: RouteStop) => void;
}) {
  const { t } = useTranslation();
  return (
    <Modal
      open={!!stop}
      onClose={onClose}
      title={stop?.name}
      size="sm"
      footer={
        <div className={styles.modalFooter}>
          <Button variant="outline" onClick={onClose}>
            {t("common.cancel")}
          </Button>
        </div>
      }
    >
      {stop && (
        <ul className={styles.menuList}>
          {stop.type !== "free-day" && (
            <li>
              <button type="button" onClick={() => onEditTime(stop)}>
                <Clock3 size={18} />
                {t("tripWorkspace.route.editTime")}
              </button>
            </li>
          )}
          {stop.type !== "free-day" && MAP_PROVIDER_OPTIONS.map(({ provider, labelKey }) => (
            <li key={provider}>
              <button
                type="button"
                onClick={() => onOpenInMaps(stop, provider)}
              >
                <ExternalLink size={18} />
                {t(labelKey)}
              </button>
            </li>
          ))}
          {stop.type !== "free-day" && stop.id !== ORIGIN_STOP_ID && (
            <li>
              <button type="button" className={styles.menuDanger} onClick={() => onRemove(stop)}>
                <Trash2 size={18} />
                {t("tripWorkspace.route.removeStop")}
              </button>
            </li>
          )}
        </ul>
      )}
    </Modal>
  );
}

export function StopDetailsDialog({
  stop,
  time,
  imageFailed,
  onClose,
  onImageError,
  onOpenInMaps,
}: {
  stop: RouteStop | null;
  time: string;
  imageFailed: boolean;
  onClose: () => void;
  onImageError: () => void;
  onOpenInMaps: (stop: RouteStop, provider: ExternalMapProvider) => void;
}) {
  const { t } = useTranslation();
  return (
    <Modal
      open={!!stop}
      onClose={onClose}
      title={stop?.name}
      subtitle={
        stop
          ? formatDayTime(stop.day, time, t)
          : undefined
      }
      size="md"
      footer={
        stop && stop.type !== "free-day" ? (
          <div className={styles.modalFooter}>
            {MAP_PROVIDER_OPTIONS.map(({ provider, labelKey }) => (
              <Button
                key={provider}
                variant="outline"
                leftIcon={<ExternalLink size={14} />}
                onClick={() => onOpenInMaps(stop, provider)}
              >
                {t(labelKey)}
              </Button>
            ))}
          </div>
        ) : undefined
      }
    >
      {stop && (() => {
        const isServiceStop = stop.type === "accommodation" || stop.type === "restaurant";
        const rawDetailPhoto = isServiceStop ? "" : stop.image;
        const detailPhoto = imageFailed ? "" : rawDetailPhoto;
        const DetailIcon =
          stop.id === ORIGIN_STOP_ID
            ? MapPin
            : stop.type === "accommodation"
              ? BedDouble
              : stop.type === "restaurant"
                ? Utensils
                : MapPin;
        return (
          <div className={styles.stopDetail}>
            {detailPhoto ? (
              <div className={styles.stopDetailImageWrap}>
                <SafeImage
                  src={detailPhoto}
                  alt={stop.name}
                  fill
                  className={styles.stopDetailImage}
                  loading="eager"
                  onError={onImageError}
                />
              </div>
            ) : (
              <div className={styles.stopDetailIcon}>
                <DetailIcon size={30} aria-hidden />
              </div>
            )}
            <p>{stop.description}</p>
            {stop.cost && (
              <div className={styles.stopDetailCost}>
                <Banknote size={15} aria-hidden />
                <span>
                  {stop.cost.minAmount != null && stop.cost.maxAmount != null
                    ? `${stop.cost.minAmount}-${stop.cost.maxAmount} ${stop.cost.currency}`
                    : `${stop.cost.amount} ${stop.cost.currency}`}
                </span>
              </div>
            )}
            {stop.tags.length > 0 && (
              <div className={styles.tags}>
                {stop.tags.map((tag) => {
                  const Icon = tagIcon(tag.id);
                  return (
                    <Badge key={tag.id} tone={tag.tone ?? "neutral"} size="sm">
                      {Icon && <Icon size={12} aria-hidden />}
                      {t(tag.labelKey)}
                    </Badge>
                  );
                })}
              </div>
            )}
          </div>
        );
      })()}
    </Modal>
  );
}

export function StopTimeDialog({ editor }: { editor: RouteEditing["timeEditor"] }) {
  const { t } = useTranslation();
  return (
    <Modal
      open={!!editor.stop}
      onClose={editor.close}
      title={t("tripWorkspace.route.editTime")}
      subtitle={editor.stop?.name}
      footer={
        <div className={styles.modalFooter}>
          <Button variant="outline" onClick={editor.close}>
            {t("common.cancel")}
          </Button>
          <Button variant="primary" onClick={editor.save}>
            {t("common.save")}
          </Button>
        </div>
      }
    >
      <Input
        type="time"
        label={t("tripWorkspace.route.stopTime")}
        value={editor.value}
        onChange={(e) => editor.setValue(e.target.value)}
      />
    </Modal>
  );
}

export function LegTransportDialog({ picker, stops, displayLegs }: {
  picker: RouteEditing["legPicker"];
  stops: RouteStop[];
  displayLegs: RouteLeg[];
}) {
  const { t } = useTranslation();
  return (
    <Modal
      open={picker.index != null}
      onClose={picker.close}
      title={t("tripWorkspace.route.selectTransport")}
      subtitle={
        picker.index != null
          ? `${stops[picker.index]?.name ?? ""} → ${stops[picker.index + 1]?.name ?? ""}`
          : undefined
      }
    >
      {picker.index != null && picker.index >= 0 && displayLegs[picker.index] && (
        <div className={styles.transportPicker}>
          <p className={styles.transportPickerHint}>
            {t("tripWorkspace.route.selectTransportHint")}
          </p>
          <div className={styles.transportModes}>
            {picker.options.map((option) => {
              const Icon = legModeIcon(option.mode);
              const isActive = displayLegs[picker.index]?.mode === option.mode;
              return (
                <button
                  key={option.mode}
                  type="button"
                  className={cn(styles.transportModeBtn, isActive && styles.transportModeBtnActive)}
                  onClick={() => void picker.select(option.mode)}
                  disabled={picker.saving}
                >
                  <Icon size={16} aria-hidden />
                  <span className={styles.transportModeLabel}>
                    {t(option.labelKey)}
                    <span className={styles.transportModeMeta}>
                      {option.duration} · {option.distance}
                    </span>
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      )}
    </Modal>
  );
}
