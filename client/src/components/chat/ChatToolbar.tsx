import { BarChart2, MapPin, MapPinOff, Search, X } from "lucide-react";
import { useTranslation } from "react-i18next";
import { cn } from "../../lib/utils";
import styles from "../GroupChat.module.scss";

interface ChatToolbarProps {
  compact: boolean;
  query: string;
  onQueryChange: (query: string) => void;
  pollOpen: boolean;
  onOpenPoll: () => void;
  connected: boolean;
  location: { isSharing: boolean; toggle: () => void };
}

export function ChatToolbar({
  compact,
  query,
  onQueryChange,
  pollOpen,
  onOpenPoll,
  connected,
  location,
}: ChatToolbarProps) {
  const { t } = useTranslation();
  return (
    <div className={cn(styles.toolbar, compact && styles.headerToolbar)}>
      <label className={styles.searchBox}>
        <Search size={15} />
        <input
          value={query}
          onChange={(event) => onQueryChange(event.target.value)}
          placeholder={t("groupChatExtra.searchPlaceholder")}
          aria-label={t("groupChatExtra.searchPlaceholder")}
        />
        {query && (
          <button type="button" onClick={() => onQueryChange("")} aria-label={t("common.clear")}>
            <X size={14} />
          </button>
        )}
      </label>
      <div className={styles.toolbarActions}>
        <button
          type="button"
          className={cn(styles.toolbarBtn, pollOpen && styles.active)}
          onClick={onOpenPoll}
          title={t("groupChatExtra.createPoll")}
          aria-label={t("groupChatExtra.createPoll")}
        >
          <BarChart2 size={15} />
        </button>
        {connected && typeof navigator !== "undefined" && navigator.geolocation && (
          <button
            type="button"
            className={cn(styles.toolbarBtn, location.isSharing && styles.locationActive)}
            onClick={location.toggle}
            title={location.isSharing ? t("groupChatExtra.stopLocation") : t("groupChatExtra.shareLocation")}
            aria-label={location.isSharing ? t("groupChatExtra.stopLocation") : t("groupChatExtra.shareLocation")}
          >
            {location.isSharing ? <MapPinOff size={15} /> : <MapPin size={15} />}
          </button>
        )}
      </div>
    </div>
  );
}
