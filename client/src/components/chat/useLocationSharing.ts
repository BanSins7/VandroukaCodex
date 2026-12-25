/** Shares the visitor's position with the other participants while it is switched on. */
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { showToast } from "../../lib/toast";
import type { GroupChatRoom } from "./useGroupChatRoom";

export function useLocationSharing(room: GroupChatRoom) {
  const { t } = useTranslation();
  const { connection } = room;
  const [isSharingLocation, setIsSharingLocation] = useState(false);
  const locationWatchId = useRef<number | null>(null);
  const locationThrottle = useRef<number>(0);

  useEffect(() => {
    return () => {
      if (locationWatchId.current !== null) {
        navigator.geolocation.clearWatch(locationWatchId.current);
      }
    };
  }, []);

  const handleToggleLocation = () => {
    if (room.guestIsBlocked()) return;
    if (!connection.connected) {
      showToast.error(t("groupChatExtra.wsDisconnected"));
      return;
    }
    if (isSharingLocation) {
      setIsSharingLocation(false);
      if (locationWatchId.current !== null) {
        navigator.geolocation.clearWatch(locationWatchId.current);
        locationWatchId.current = null;
      }
      connection.sendLocationOff();
    } else {
      if (!navigator.geolocation) {
        showToast.error(t("groupChatExtra.locationUnsupported"));
        return;
      }
      setIsSharingLocation(true);
      locationWatchId.current = navigator.geolocation.watchPosition(
        (pos) => {
          const now = Date.now();
          if (now - locationThrottle.current < 5000) return;
          locationThrottle.current = now;
          connection.sendLocationShare(pos.coords.latitude, pos.coords.longitude);
        },
        () => {
          setIsSharingLocation(false);
          showToast.error(t("groupChatExtra.locationError"));
        },
        { enableHighAccuracy: true, maximumAge: 5000 },
      );
    }
  };

  return { isSharing: isSharingLocation, toggle: handleToggleLocation };
}
