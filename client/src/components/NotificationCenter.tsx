"use client";

import { motion, AnimatePresence } from "motion/react";
import { useEffect, useMemo, useRef, useState } from "react";
import { useAccessibleOverlay } from "@/hooks/useAccessibleOverlay";
import { Bell, X, Clock, MapPin, Users, CreditCard, Check, Trash2, MessageSquare } from "lucide-react";
import { useTranslation } from "react-i18next";
import { useRouter } from "next/navigation";
import { cn } from "../lib/utils";
import { formatDistanceToNow } from "date-fns";
import { getDateFnsLocale } from "@/lib/dateUtils";
import { useTripsStore } from "../store/tripsStore";
import { useAuthStore } from "../store/authStore";
import { countUnreadMessages } from "@/lib/tripChatCardActions";
import { useSubscriptionStore } from "../store/subscriptionStore";
import { api } from "@/lib/apiClient";
import styles from "./NotificationCenter.module.scss";

export interface Notification {
  id: string;
  type: "reminder" | "group" | "payment" | "route" | "system" | "chat";
  title: string;
  message: string;
  timestamp: string;
  read: boolean;
  actionUrl?: string;
}

interface NotificationCenterProps {
  isOpen: boolean;
  onClose: () => void;
  onUnreadCountChange?: (count: number) => void;
}

type RemoteNotificationResponse = { items: Notification[] };
type NotificationCenterState = { readIds: string[]; deletedIds: string[] };

const getNotificationIcon = (type: Notification["type"]) => {
  switch (type) {
    case "reminder": return <Clock size={18} />;
    case "group":    return <Users size={18} />;
    case "payment":  return <CreditCard size={18} />;
    case "route":    return <MapPin size={18} />;
    case "chat":     return <MessageSquare size={18} />;
    case "system":   return <Bell size={18} />;
  }
};

const getNotificationIconStyle = (
  type: Notification["type"]
): Record<string, string> => {
  switch (type) {
    case "reminder":
      return { "--icon-bg": "var(--c-warning-soft)", "--icon-color": "var(--c-warning)" };
    case "group":
      return { "--icon-bg": "var(--c-brand-soft)", "--icon-color": "var(--c-brand)" };
    case "payment":
      return { "--icon-bg": "var(--c-success-soft)", "--icon-color": "var(--c-success)" };
    case "route":
      return { "--icon-bg": "var(--c-info-soft)", "--icon-color": "var(--c-brand)" };
    case "chat":
      return { "--icon-bg": "var(--c-info-soft)", "--icon-color": "var(--c-brand)" };
    case "system":
      return { "--icon-bg": "var(--c-bg-subtle)", "--icon-color": "var(--c-text-muted)" };
  }
};

export function NotificationCenter({ isOpen, onClose, onUnreadCountChange }: NotificationCenterProps) {
  const { t, i18n } = useTranslation();
  const router = useRouter();
  const trips = useTripsStore((s) => s.trips);
  const user = useAuthStore((s) => s.user);
  const { tier, subscription } = useSubscriptionStore();

  const dateLocale = getDateFnsLocale(i18n.language);

  // Генерируем уведомления из реальных данных store
  const generatedNotifications = useMemo((): Notification[] => {
    const items: Notification[] = [];

    trips.forEach((trip) => {
      // Уведомление о созданном маршруте
      if (trip.route) {
        items.push({
          id: `route-${trip.id}`,
          type: "route",
          title: t("notifications.generated.routeTitle"),
          message: t("notifications.generated.routeMessage", {
            destination: trip.route.destination,
            count: trip.route.points?.length ?? 0,
            duration: trip.route.totalDuration,
          }),
          timestamp: trip.updatedAt,
          read: false,
        });
      }

      // Уведомление о новых участниках
      if ((trip.members ?? []).length > 0) {
        const lastMember = trip.members[trip.members.length - 1];
        items.push({
          id: `member-${trip.id}-${lastMember.id}`,
          type: "group",
          title: t("notifications.generated.memberTitle"),
          message: t("notifications.generated.memberMessage", { name: lastMember.name, trip: trip.name }),
          timestamp: lastMember.joinedAt,
          read: true,
        });
      }

      // Уведомление о pending invites
      if ((trip.pendingInvites ?? []).length > 0) {
        const invite = trip.pendingInvites[trip.pendingInvites.length - 1];
        items.push({
          id: `invite-${trip.id}-${invite.email}`,
          type: "group",
          title: t("notifications.generated.inviteTitle"),
          message: t("notifications.generated.inviteMessage", { email: invite.email, trip: trip.name }),
          timestamp: new Date(invite.createdAt).toISOString(),
          read: true,
        });
      }

      const unreadCount = countUnreadMessages(
        trip.groupMessages,
        trip.lastReadMessageId,
        user?.id
      );
      if (unreadCount > 0) {
        const unreadMessages = trip.groupMessages.filter(
          (m) => m.userId !== user?.id && m.type !== "system" && !m.deleted
        );
        const lastIdx = trip.lastReadMessageId
          ? trip.groupMessages.findIndex((m) => m.id === trip.lastReadMessageId)
          : -1;
        const last = trip.groupMessages.slice(lastIdx + 1).find(
          (m) => m.userId !== user?.id && m.type !== "system" && !m.deleted
        ) ?? unreadMessages[unreadMessages.length - 1];
        if (last) {
          items.push({
            id: `chat-${trip.id}-${last.id}`,
            type: "chat",
            title: t("notifications.generated.chatTitle"),
            message: t("notifications.generated.chatMessage", {
              trip: trip.name,
              message: `${last.text.slice(0, 60)}${last.text.length > 60 ? "…" : ""}`,
            }),
            timestamp: last.timestamp,
            read: false,
          });
        }
      }
    });

    // Уведомление о тарифе
    if (subscription?.startDate) {
      items.push({
        id: `subscription-${tier}`,
        type: "payment",
        title: t("notifications.generated.subscriptionTitle"),
        message: t(
          tier === "FREE"
            ? "notifications.generated.subscriptionFreeMessage"
            : "notifications.generated.subscriptionPaidMessage",
          { tier },
        ),
        timestamp: new Date(subscription.startDate).toISOString(),
        read: true,
      });
    }

    // Системное приветствие если нет поездок
    if (trips.length === 0) {
      items.push({
        id: "welcome",
        type: "system",
        title: t("notifications.generated.welcomeTitle"),
        message: t("notifications.generated.welcomeMessage"),
        timestamp: new Date().toISOString(),
        read: false,
      });
    }

    // Сортируем по дате — новые первые
    return items.sort(
      (a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime()
    );
  }, [trips, user, tier, subscription, t]);

  // Persisted server reminders are merged with derived notifications. Read/deleted
  // state for derived notifications is persisted per user on the backend as well,
  // so reopening the panel or reloading the app does not resurrect them.
  const [remoteNotifications, setRemoteNotifications] = useState<Notification[]>([]);
  const panelRef = useRef<HTMLDivElement>(null);
  useAccessibleOverlay({ open: isOpen, containerRef: panelRef, onClose });
  const [readIds, setReadIds] = useState<Set<string>>(new Set());
  const [deletedIds, setDeletedIds] = useState<Set<string>>(new Set());
  const [centerStateLoaded, setCenterStateLoaded] = useState(false);

  useEffect(() => {
    if (!user?.id) {
      setRemoteNotifications([]);
      setReadIds(new Set());
      setDeletedIds(new Set());
      setCenterStateLoaded(false);
      onUnreadCountChange?.(0);
      return;
    }

    let cancelled = false;
    const refreshRemote = async () => {
      try {
        const response = await api.get<RemoteNotificationResponse>("/notifications?limit=50", {
          headers: { "Accept-Language": i18n.language },
        });
        if (!cancelled) setRemoteNotifications(response.items ?? []);
      } catch {
        // Keep the last known list during a transient network failure.
      }
    };

    void Promise.all([
      refreshRemote(),
      api.get<NotificationCenterState>("/notifications/state")
        .then((state) => {
          if (cancelled) return;
          setReadIds(new Set(state.readIds ?? []));
          setDeletedIds(new Set(state.deletedIds ?? []));
        })
        .catch(() => undefined)
        .finally(() => { if (!cancelled) setCenterStateLoaded(true); }),
    ]);

    const timer = window.setInterval(() => void refreshRemote(), 60_000);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [i18n.language, onUnreadCountChange, user?.id]);

  function persistCenterState(nextReadIds: Set<string>, nextDeletedIds: Set<string>) {
    void api.put<NotificationCenterState>("/notifications/state", {
      readIds: [...nextReadIds].slice(-500),
      deletedIds: [...nextDeletedIds].slice(-500),
    }).catch(() => undefined);
  }

  const remoteIds = useMemo(() => new Set(remoteNotifications.map((item) => item.id)), [remoteNotifications]);
  const notifications = useMemo(() => {
    const generated = generatedNotifications
      .filter((item) => !deletedIds.has(item.id) && !remoteIds.has(item.id))
      .map((item) => ({ ...item, read: item.read || readIds.has(item.id) }));
    return [...remoteNotifications, ...generated].sort(
      (a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime(),
    );
  }, [deletedIds, generatedNotifications, readIds, remoteIds, remoteNotifications]);

  const unreadCount = notifications.filter((item) => !item.read).length;

  useEffect(() => {
    if (!centerStateLoaded) return;
    onUnreadCountChange?.(unreadCount);
  }, [centerStateLoaded, onUnreadCountChange, unreadCount]);

  const markAsRead = (id: string) => {
    if (remoteIds.has(id)) {
      setRemoteNotifications((items) => items.map((item) => item.id === id ? { ...item, read: true } : item));
      void api.patch(`/notifications/${encodeURIComponent(id)}/read`).catch(() => undefined);
      return;
    }
    setReadIds((prev) => {
      const next = new Set(prev);
      next.add(id);
      persistCenterState(next, deletedIds);
      return next;
    });
  };

  const markAllAsRead = () => {
    const nextReadIds = new Set(readIds);
    generatedNotifications.forEach((item) => nextReadIds.add(item.id));
    setReadIds(nextReadIds);
    persistCenterState(nextReadIds, deletedIds);
    setRemoteNotifications((items) => items.map((item) => ({ ...item, read: true })));
    if (remoteNotifications.some((item) => !item.read)) {
      void api.post("/notifications/read-all").catch(() => undefined);
    }
  };

  const deleteNotification = (id: string) => {
    if (remoteIds.has(id)) {
      setRemoteNotifications((items) => items.filter((item) => item.id !== id));
      void api.delete(`/notifications/${encodeURIComponent(id)}`).catch(() => undefined);
      return;
    }
    setDeletedIds((prev) => {
      const next = new Set(prev);
      next.add(id);
      persistCenterState(readIds, next);
      return next;
    });
  };

  return (
    <AnimatePresence>
      {isOpen && (
        <>
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className={styles.overlay}
            onClick={onClose}
          />
          <motion.div
            initial={{ opacity: 0, x: 20, scale: 0.95 }}
            animate={{ opacity: 1, x: 0, scale: 1 }}
            exit={{ opacity: 0, x: 20, scale: 0.95 }}
            ref={panelRef}
            className={styles.panel}
            role="dialog"
            aria-modal="true"
            aria-label={t("notifications.title")}
            tabIndex={-1}
          >
            <div className={styles.header}>
              <div className={styles.headerTitle}>
                <Bell size={20} />
                <h2>{t("notifications.title")}</h2>
                {unreadCount > 0 && (
                  <span className={styles.badge}>{unreadCount}</span>
                )}
              </div>
              <div className={styles.headerActions}>
                {unreadCount > 0 && (
                  <button type="button" onClick={markAllAsRead} className={styles.markAllButton}>
                    <Check size={14} /> {t("notifications.markAllRead")}
                  </button>
                )}
                <button
                  type="button"
                  onClick={onClose}
                  className={styles.closeButton}
                  aria-label={t("notifications.close")}
                  title={t("common.close")}
                >
                  <X size={20} />
                </button>
              </div>
            </div>

            <div className={styles.content}>
              {notifications.length === 0 ? (
                <div className={styles.empty}>
                  <Bell size={40} />
                  <p>{t("notifications.noNotifications")}</p>
                </div>
              ) : (
                <div className={styles.list}>
                  {notifications.map((notification) => (
                    <motion.div
                      key={notification.id}
                      initial={{ opacity: 0, y: 10 }}
                      animate={{ opacity: 1, y: 0 }}
                      className={cn(styles.item, !notification.read && styles.unread)}
                    >
                      <button
                        type="button"
                        className={styles.itemOpen}
                        onClick={() => {
                          markAsRead(notification.id);
                          if (notification.actionUrl) {
                            onClose();
                            router.push(notification.actionUrl);
                          }
                        }}
                      >
                        <span
                        className={styles.itemIcon}
                        style={getNotificationIconStyle(notification.type)}
                      >
                        {getNotificationIcon(notification.type)}
                      </span>
                      <span className={styles.itemContent}>
                        <span className={styles.itemTitle}>{notification.title}</span>
                        <span className={styles.itemMessage}>{notification.message}</span>
                        <span className={styles.itemTime}>
                          {formatDistanceToNow(new Date(notification.timestamp), {
                            addSuffix: true,
                            locale: dateLocale,
                          })}
                        </span>
                      </span>
                      </button>
                      <button
                        type="button"
                        className={styles.deleteButton}
                        aria-label={t("notifications.delete")}
                        title={t("common.delete")}
                        onClick={(e) => {
                          e.stopPropagation();
                          deleteNotification(notification.id);
                        }}
                      >
                        <Trash2 size={14} />
                      </button>
                      {!notification.read && <div className={styles.unreadDot} />}
                    </motion.div>
                  ))}
                </div>
              )}
            </div>
          </motion.div>
        </>
      )}
    </AnimatePresence>
  );
}

export function NotificationBell({ onClick, count }: { onClick: () => void; count: number }) {
  return (
    <button type="button" onClick={onClick} className={styles.bellButton}>
      <Bell size={20} />
      {count > 0 && (
        <motion.span
          initial={{ scale: 0 }}
          animate={{ scale: 1 }}
          className={styles.bellBadge}
        >
          {count}
        </motion.span>
      )}
    </button>
  );
}
