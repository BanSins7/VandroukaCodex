"use client";

import { AnimatePresence, motion } from "motion/react";
import { createPortal } from "react-dom";
import { useEffect, useMemo, useRef, useState } from "react";
import { useVirtualizer } from "@tanstack/react-virtual";
import { ArrowDown, Bot, Info, Loader2, Maximize2, MessageCircle, Minimize2, Sparkles, X } from "lucide-react";
import { useTranslation } from "react-i18next";
import { ALESYA_ID } from "../lib/alesyaMentions";
import { showToast } from "../lib/toast";
import { isTripSummarySystemMessage } from "../lib/tripSummarySystemMessage";
import { cn } from "../lib/utils";
import { useTripsStore, type GroupMessage, type Trip } from "../store/tripsStore";
import { ChatComposer } from "./chat/ChatComposer";
import { ChatToolbar } from "./chat/ChatToolbar";
import { GroupChatMessage } from "./chat/GroupChatMessage";
import { PollComposer } from "./chat/PollComposer";
import { useAlesyaInChat } from "./chat/useAlesyaInChat";
import { useChatComposer } from "./chat/useChatComposer";
import { useChatScroll } from "./chat/useChatScroll";
import { useGroupChatRoom } from "./chat/useGroupChatRoom";
import { useLocationSharing } from "./chat/useLocationSharing";
import { useMessageActions } from "./chat/useMessageActions";
import { TripSummarySystemCard } from "./trip-workspace/chat/TripSummarySystemCard";
import { Avatar, AvatarGroup } from "./ui";
import styles from "./GroupChat.module.scss";

interface GroupChatProps {
  groupId: string;
  currentUserId: string;
  isOpen: boolean;
  onClose: () => void;
  onOpen?: () => void;
  variant?: "panel" | "inline";
  hideHeader?: boolean;
  messengerMode?: boolean;
  onRegisterSend?: (send: (text: string) => void) => void;
  mockMode?: boolean;
  alesyaBranding?: boolean;
  /** When set, search and poll controls render into this element (e.g. trip header). */
  toolbarPortal?: HTMLElement | null;
  /** Prefill compose input (e.g. @mention from participants panel). */
  composePrefill?: string | null;
  /** Persist Alesya card button actions to backend. */
  onCardAction?: (label: string) => void | Promise<void>;
}

export function GroupChat({
  groupId,
  currentUserId,
  isOpen,
  onClose,
  onOpen,
  variant = "panel",
  hideHeader = false,
  messengerMode = false,
  onRegisterSend,
  mockMode = false,
  alesyaBranding = false,
  toolbarPortal = null,
  composePrefill = null,
  onCardAction,
}: GroupChatProps) {
  const { t } = useTranslation();
  const room = useGroupChatRoom({ groupId, currentUserId, mockMode, alesyaBranding });
  const { trip, messages, participants, connection } = room;
  const markChatRead = useTripsStore((state) => state.markChatRead);
  const [query, setQuery] = useState("");
  const [pollOpen, setPollOpen] = useState(false);
  const [fullscreen, setFullscreen] = useState(false);
  const isSearching = query.trim().length > 0;
  const alesya = useAlesyaInChat(room);
  const scroll = useChatScroll(room, isSearching);
  const composer = useChatComposer(room, scroll, alesya, { isOpen, onOpen, onRegisterSend, prefill: composePrefill });
  const actions = useMessageActions(room);
  const location = useLocationSharing(room);

  const filteredMessages = useMemo(() => {
    const normalizedQuery = query.trim().toLowerCase();
    if (!normalizedQuery) return messages;

    return messages.filter((message) => {
      const participant = participants.find((p) => p.id === message.userId);
      return `${message.text} ${message.userName ?? ""} ${participant?.name ?? ""}`
        .toLowerCase()
        .includes(normalizedQuery);
    });
  }, [participants, query, messages]);

  // The trip summary has its own place at the top of a trip chat.
  const pinnedTrip = alesyaBranding ? trip : null;
  const chatMessages = useMemo(
    () => (pinnedTrip ? filteredMessages.filter((message) => !isTripSummarySystemMessage(message)) : filteredMessages),
    [filteredMessages, pinnedTrip],
  );
  const hasMessages = messages.length > 0 || Boolean(pinnedTrip);
  const useVirtualMessages = chatMessages.length > 40 && !isSearching;
  const messageVirtualizer = useVirtualizer({
    count: chatMessages.length,
    getScrollElement: () => scroll.messagesContainerRef.current,
    estimateSize: () => 96,
    overscan: 12,
  });
  const quickMessages = t("groupChatExtra.quickMessages", { returnObjects: true });
  const quickMessageItems = Array.isArray(quickMessages) ? (quickMessages as string[]) : [];
  const alesyaHint = alesyaBranding ? t("tripWorkspace.chat.alesyaHint") : t("groupsMessenger.aiGuideHint");
  const humanTypingUsers = connection.typingUsers.filter((typingUser) => typingUser.userId !== ALESYA_ID);

  const { followIfNearBottom } = scroll;
  useEffect(() => {
    if (alesya.typing && !isSearching) followIfNearBottom();
  }, [alesya.typing, followIfNearBottom, isSearching]);

  const markReadTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const { localOnly } = room;
  const { markAsRead } = connection;
  useEffect(() => {
    if (!isOpen || !trip || localOnly || isSearching) return;
    const last = messages.at(-1);
    if (!last) return;
    if (markReadTimer.current) clearTimeout(markReadTimer.current);
    markReadTimer.current = setTimeout(() => {
      if (markAsRead) {
        void markAsRead(last.id);
      } else {
        void markChatRead(trip.id, last.id);
      }
    }, 800);
    return () => {
      if (markReadTimer.current) clearTimeout(markReadTimer.current);
    };
  }, [isOpen, trip, messages, localOnly, isSearching, markAsRead, markChatRead]);

  const handleCardAction = async (label: string) => {
    if (onCardAction) {
      await onCardAction(label);
      return;
    }
    showToast.success(t("tripWorkspace.chat.actionSaved", { label }));
  };

  const wsEligible = !room.localOnly && !room.isGuest;

  const statusText = (() => {
    if (!wsEligible) {
      return t("tripWorkspace.chat.alesyaHint");
    }
    if (connection.connectionState === "connecting") {
      return t("groupChatExtra.wsConnecting");
    }
    if (connection.connectionState === "reconnecting") {
      return t("groupChatExtra.wsReconnecting");
    }
    if (connection.connectionState === "offline") {
      return t("groupChatExtra.wsOffline");
    }
    if (connection.connected) {
      return t("groupChatExtra.onlineStatus", {
        online: Math.max(connection.onlineUsers.length, connection.connected ? 1 : 0),
        total: participants.length,
      });
    }
    return t("groupChatExtra.wsConnecting");
  })();

  const toolbar = (compact: boolean) => (
    <ChatToolbar
      compact={compact}
      query={query}
      onQueryChange={setQuery}
      pollOpen={pollOpen}
      onOpenPoll={() => setPollOpen(true)}
      connected={connection.connected}
      location={location}
    />
  );

  const renderMessage = (message: GroupMessage, index: number) => (
    <GroupChatMessage
      key={message.id}
      room={room}
      message={message}
      previousMessage={chatMessages[index - 1]}
      actions={actions}
      delivered={composer.deliveredMessages.has(message.id)}
      onReply={composer.replyTo}
      onAlesyaPrompt={alesya.ask}
      onCardAction={(label) => void handleCardAction(label)}
    />
  );

  const chat = (
    <div
      className={cn(
        styles.panel,
        variant === "inline" && styles.inline,
        messengerMode && styles.messenger,
        alesyaBranding && styles.tripMessenger,
        fullscreen && styles.fullscreen,
      )}
      aria-label={t("groupChatExtra.panelAriaLabel")}
    >
      {!hideHeader && (
        <div className={styles.header}>
          <div className={styles.headerMain}>
            <AvatarGroup max={3} className={styles.headerAvatars}>
              {participants.map((participant) => (
                <Avatar
                  key={participant.id}
                  src={participant.avatar}
                  name={participant.name}
                  size="sm"
                  presence={
                    room.connection.onlineUsers.some((onlineUser) => onlineUser.userId === participant.id)
                      ? "online"
                      : null
                  }
                />
              ))}
            </AvatarGroup>
            <div className={styles.headerInfo}>
              <h2>{trip?.name ?? t("groupChatExtra.defaultTitle")}</h2>
              <p>{statusText}</p>
            </div>
          </div>
          <div className={styles.headerEnd}>
            {toolbar(true)}
            {variant !== "inline" && (
              <div className={styles.headerActions}>
                <button
                  type="button"
                  className={styles.closeButton}
                  onClick={() => setFullscreen((v) => !v)}
                  aria-label={fullscreen ? t("groupChatExtra.exitFullscreen") : t("groupChatExtra.fullscreen")}
                  title={fullscreen ? t("groupChatExtra.exitFullscreen") : t("groupChatExtra.fullscreen")}
                >
                  {fullscreen ? <Minimize2 size={18} /> : <Maximize2 size={18} />}
                </button>
                <button
                  type="button"
                  onClick={onClose}
                  className={styles.closeButton}
                  aria-label={t("common.close")}
                  title={t("common.close")}
                >
                  <X size={20} />
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {toolbarPortal && createPortal(toolbar(true), toolbarPortal)}

      {hideHeader && !toolbarPortal && toolbar(false)}

      <PollComposer room={room} open={pollOpen} onClose={() => setPollOpen(false)} />

      <div className={styles.messages} ref={scroll.messagesContainerRef}>
        {scroll.hasMore && !isSearching && (
          <div ref={scroll.loadMoreSentinelRef} className={styles.loadMoreWrap}>
            <button
              type="button"
              className={styles.loadMoreBtn}
              onClick={() => void scroll.loadMore()}
              disabled={scroll.loadingMore}
            >
              {scroll.loadingMore ? (
                <>
                  <Loader2 size={14} className={styles.spin} />
                  {t("groupChatExtra.loadingMore")}
                </>
              ) : (
                t("groupChatExtra.loadOlder")
              )}
            </button>
          </div>
        )}
        {!hasMessages && (
          <div className={styles.emptyState}>
            <div className={styles.emptyIcon}>
              <MessageCircle size={24} />
            </div>
            <h3>{t("groupChatExtra.startDiscussion")}</h3>
            <p>{messengerMode ? alesyaHint : t("groupChatExtra.startDiscussionSub")}</p>
            <div className={styles.quickMessages}>
              {quickMessageItems.map((message) => (
                <button key={message} type="button" onClick={() => composer.send(message)}>
                  {message}
                </button>
              ))}
            </div>
          </div>
        )}

        {pinnedTrip && <PinnedTripSummary trip={pinnedTrip} />}

        {useVirtualMessages ? (
          <div
            className={styles.virtualList}
            style={{ height: messageVirtualizer.getTotalSize(), position: "relative", width: "100%" }}
          >
            {messageVirtualizer.getVirtualItems().map((virtualItem) => (
              <div
                key={chatMessages[virtualItem.index].id}
                data-index={virtualItem.index}
                ref={messageVirtualizer.measureElement}
                style={{
                  position: "absolute",
                  top: 0,
                  left: 0,
                  width: "100%",
                  transform: `translateY(${virtualItem.start}px)`,
                }}
              >
                {renderMessage(chatMessages[virtualItem.index], virtualItem.index)}
              </div>
            ))}
          </div>
        ) : (
          chatMessages.map((message, index) => renderMessage(message, index))
        )}

        {alesya.typing && !isSearching && (
          <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className={styles.typingIndicator}>
            <div className={styles.aiAvatar}>{alesyaBranding ? <Sparkles size={15} /> : <Bot size={15} />}</div>
            <div className={styles.typingBubble}>
              <span>{alesyaBranding ? t("tripWorkspace.chat.alesyaTyping") : t("chat.aiGuideTyping")}</span>
              <div className={styles.dots}>
                <span className={styles.dot} />
                <span className={styles.dot} />
                <span className={styles.dot} />
              </div>
            </div>
          </motion.div>
        )}

        {humanTypingUsers.length > 0 && !isSearching && (
          <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className={styles.typingIndicator}>
            <div className={styles.typingBubble}>
              <span>
                {t("groupChatExtra.humanTyping", {
                  names: humanTypingUsers.map((typingUser) => typingUser.userName).join(", "),
                })}
              </span>
              <div className={styles.dots}>
                <span className={styles.dot} />
                <span className={styles.dot} />
                <span className={styles.dot} />
              </div>
            </div>
          </motion.div>
        )}
      </div>

      <AnimatePresence>
        {scroll.showScrollToBottom && (
          <motion.button
            key="scroll-to-bottom"
            type="button"
            className={styles.scrollToBottom}
            initial={{ opacity: 0, y: 12, scale: 0.92 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 12, scale: 0.92 }}
            transition={{ duration: 0.18 }}
            onClick={scroll.scrollToBottom}
            aria-label={t("groupChatExtra.scrollToBottom")}
          >
            <ArrowDown size={14} aria-hidden />
            {scroll.unreadSinceScroll > 0 ? (
              <span className={styles.unreadBadge}>
                {scroll.unreadSinceScroll > 99 ? "99+" : scroll.unreadSinceScroll}
              </span>
            ) : null}
          </motion.button>
        )}
      </AnimatePresence>

      <ChatComposer room={room} composer={composer} />
    </div>
  );

  if (variant === "inline") {
    return chat;
  }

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
          {chat}
        </>
      )}
    </AnimatePresence>
  );
}

function PinnedTripSummary({ trip }: { trip: Trip }) {
  const { t } = useTranslation();
  return (
    <div
      className={cn(
        styles.messageBlock,
        styles.messageBlockOther,
        styles.messageBlockSummary,
        styles.tripSummaryPinned,
      )}
    >
      <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className={styles.message}>
        <div className={styles.systemAvatar} aria-hidden>
          <Info size={16} />
        </div>
        <div className={styles.messageContent}>
          <span className={styles.userName}>{t("groupChatExtra.systemSender")}</span>
          <div className={styles.messageWrapper}>
            <div className={cn(styles.bubble, styles.otherBubble, styles.systemSummaryBubble)}>
              <TripSummarySystemCard trip={trip} />
              {trip.groupMessagesLoading && (
                <div className={styles.tripSummaryLoadingOverlay} role="status" aria-live="polite">
                  <Loader2 size={16} className={styles.spin} aria-hidden />
                  <span>{t("groupChatExtra.loadingMore")}</span>
                </div>
              )}
            </div>
          </div>
        </div>
      </motion.div>
    </div>
  );
}
