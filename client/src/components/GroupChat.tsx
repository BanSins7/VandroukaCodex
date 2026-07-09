"use client";

import { AnimatePresence, motion } from "motion/react";
import { createPortal } from "react-dom";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useVirtualizer } from "@tanstack/react-virtual";
import {
  ArrowDown,
  AtSign,
  BarChart2,
  Bot,
  Check,
  CheckCheck,
  Info,
  Loader2,
  MapPin,
  MapPinOff,
  Maximize2,
  MessageCircle,
  Minimize2,
  Pencil,
  Plus,
  Reply,
  Search,
  Send,
  Smile,
  Sparkles,
  Trash2,
  Users,
  WifiOff,
  X,
} from "lucide-react";

import { format, isToday, isYesterday } from "date-fns";
import { be, enUS, ru, zhCN } from "date-fns/locale";
import { useTranslation } from "react-i18next";
import { useTripsStore, type GroupMessage } from "../store/tripsStore";
import { useShallow } from "zustand/react/shallow";
import { useAuthStore } from "../store/authStore";
import { useSubscriptionStore } from "../store/subscriptionStore";
import { useGroupChat } from "../hooks/useGroupChat";
import { useOptionalGroupChatContext } from "../contexts/GroupChatContext";
import { Avatar, AvatarGroup, Modal } from "./ui";
import { cn } from "../lib/utils";
import { PollMessage } from "./PollMessage";
import { normalizeAppLocale } from "../lib/dateUtils";
import { showToast } from "../lib/toast";
import toast from "react-hot-toast";
import { ALESYA_ID, ALESYA_MENTION, ALESYA_NAME } from "../lib/alesyaMentions";
import { triggerAlesyaReply, invokeAlesyaWidget } from "../lib/alesyaChatReply";
import { AlesyaMessageCards } from "./trip-workspace/chat/AlesyaMessageCards";
import { TripSummarySystemCard } from "./trip-workspace/chat/TripSummarySystemCard";
import { isTripSummarySystemMessage } from "../lib/tripSummarySystemMessage";
import { ChatMarkdown } from "./chat/ChatMarkdown";
import { EmojiPickerClient } from "./EmojiPickerClient";
import styles from "./GroupChat.module.scss";
import modalStyles from "@/components/ui/Modal.module.scss";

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

const REACTION_EMOJIS = ["👍", "❤️", "😊", "🎉", "🔥", "👏"];
const DATE_FNS_LOCALES = { ru, en: enUS, be, zh: zhCN } as const;

function formatMessageDay(value: string, locale: string, today: string, yesterday: string) {
  const date = new Date(value);
  if (isToday(date)) return today;
  if (isYesterday(date)) return yesterday;
  return format(date, "d MMMM", { locale: DATE_FNS_LOCALES[normalizeAppLocale(locale)] });
}

function formatMessageTime(value: string) {
  return format(new Date(value), "HH:mm");
}

function formatReplyPreview(text: string, maxLength = 100): string {
  const plain = text
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/`([^`]+)`/g, "$1")
    .replace(/\*\*([^*]+)\*\*/g, "$1")
    .replace(/\*([^*]+)\*/g, "$1")
    .replace(/__([^_]+)__/g, "$1")
    .replace(/_([^_]+)_/g, "$1")
    .replace(/^#+\s+/gm, "")
    .replace(/\s+/g, " ")
    .trim();
  if (plain.length <= maxLength) return plain;
  return `${plain.slice(0, maxLength).trim()}…`;
}

const AI_GUIDE_MENTION = ALESYA_MENTION;
const AI_GUIDE_ID = ALESYA_ID;
const AI_GUIDE_NAME = ALESYA_NAME;

export function GroupChat({ groupId, currentUserId, isOpen, onClose, onOpen, variant = "panel", hideHeader = false, messengerMode = false, onRegisterSend, mockMode = false, alesyaBranding = false, toolbarPortal = null, composePrefill = null, onCardAction }: GroupChatProps) {
  const { t, i18n } = useTranslation();
  const activeTripId = useTripsStore((s) => s.activeTrip);
  const activeTrip = useTripsStore((s) =>
    s.trips.find((t) => t.id === (s.activeTrip ?? groupId)) ?? null
  );
  const { addGroupMessage, updateGroupMessage, loadMoreGroupMessages, markChatRead } = useTripsStore(
    useShallow((s) => ({
      addGroupMessage: s.addGroupMessage,
      updateGroupMessage: s.updateGroupMessage,
      loadMoreGroupMessages: s.loadMoreGroupMessages,
      markChatRead: s.markChatRead,
    }))
  );
  const { user, isGuest } = useAuthStore();
  const { canUse } = useSubscriptionStore();
  const allowGuestChat = mockMode || alesyaBranding;
  const useMockPipeline = mockMode || (alesyaBranding && isGuest);

  const notifyGuestAuthRequired = () => {
    toast.error(t("groupChatExtra.authRequired"), { id: "group-chat-auth-required" });
  };
  const storedMessages = useMemo(() => activeTrip?.groupMessages ?? [], [activeTrip?.groupMessages]);

  const allParticipants = useMemo(() => {
    const members = activeTrip?.members ?? [];
    const people = [
      { id: user?.id ?? "me", name: user?.name ?? t("common.you"), avatar: user?.avatar },
      ...members
        .filter((member) => member.id !== user?.id)
        .map((member) => ({ id: member.id, name: member.name, avatar: member.avatar })),
    ];
    if (alesyaBranding || mockMode) {
      return [
        ...people,
        { id: ALESYA_ID, name: ALESYA_NAME, avatar: undefined as string | undefined },
      ];
    }
    return people;
  }, [activeTrip?.members, user, alesyaBranding, mockMode]);

  const groupChatFromContext = useOptionalGroupChatContext();
  const groupChatFromHook = useGroupChat(
    groupChatFromContext ? null : (activeTrip?.id ?? groupId),
    currentUserId
  );
  const {
    connected,
    connectionState,
    typingUsers: wsTypingUsers,
    onlineUsers,
    sendMessage: wsSendMessage,
    sendTyping,
    sendStopTyping,
    sendAiTyping,
    sendAiStopTyping,
    addReaction: wsAddReaction,
    createPoll,
    votePoll,
    sendLocationShare,
    sendLocationOff,
    deleteMessage: wsDeleteMessage,
    editMessage: wsEditMessage,
    loadMoreMessages: wsLoadMoreMessages,
    markAsRead: wsMarkAsRead,
  } = groupChatFromContext ?? groupChatFromHook;

  const chatHasMore = activeTrip?.chatHasMore ?? false;
  const isOrganizer =
    activeTrip?.ownerId === user?.id ||
    (activeTrip?.members ?? []).some((m) => m.id === user?.id && m.role === "organizer");

  const [input, setInput] = useState("");
  const [query, setQuery] = useState("");
  const [sendError, setSendError] = useState<string | null>(null);
  const [isSending, setIsSending] = useState(false);
  const [mentionQuery, setMentionQuery] = useState<string | null>(null);
  const [replyingTo, setReplyingTo] = useState<GroupMessage | null>(null);
  const [showReactionsFor, setShowReactionsFor] = useState<string | null>(null);
  const [deliveredMessages, setDeliveredMessages] = useState<Set<string>>(new Set());
  const [showPollComposer, setShowPollComposer] = useState(false);
  const [pollQuestion, setPollQuestion] = useState("");
  const [pollOptions, setPollOptions] = useState(["", ""]);
  const [isSubmittingPoll, setIsSubmittingPoll] = useState(false);
  const [isSharingLocation, setIsSharingLocation] = useState(false);
  const [fullscreen, setFullscreen] = useState(false);
  const [showEmojiPicker, setShowEmojiPicker] = useState(false);
  const [aiGuideTyping, setAiGuideTyping] = useState(false);
  const [editingMessage, setEditingMessage] = useState<GroupMessage | null>(null);
  const [editDraft, setEditDraft] = useState("");
  const [isSavingEdit, setIsSavingEdit] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [showScrollToBottom, setShowScrollToBottom] = useState(false);
  const [unreadSinceScroll, setUnreadSinceScroll] = useState(0);
  const nearBottomRef = useRef(true);
  const lastMessageIdRef = useRef<string | null>(null);
  const locationWatchId = useRef<number | null>(null);
  const locationThrottle = useRef<number>(0);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const messagesContainerRef = useRef<HTMLDivElement>(null);
  const loadMoreSentinelRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const typingTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const markReadTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const filteredMessages = useMemo(() => {
    const normalizedQuery = query.trim().toLowerCase();
    if (!normalizedQuery) return storedMessages;

    return storedMessages.filter((message) => {
      const participant = allParticipants.find((p) => p.id === message.userId);
      return `${message.text} ${message.userName ?? ""} ${participant?.name ?? ""}`
        .toLowerCase()
        .includes(normalizedQuery);
    });
  }, [allParticipants, query, storedMessages]);

  const participantById = useMemo(
    () => new Map(allParticipants.map((participant) => [participant.id, participant])),
    [allParticipants]
  );

  const onlineCount = Math.max(onlineUsers.length, connected ? 1 : 0);
  const groupMessagesLoading = activeTrip?.groupMessagesLoading ?? false;
  const showPinnedTripSummary = Boolean(alesyaBranding && activeTrip);
  const chatMessages = useMemo(
    () =>
      showPinnedTripSummary
        ? filteredMessages.filter((message) => !isTripSummarySystemMessage(message))
        : filteredMessages,
    [filteredMessages, showPinnedTripSummary]
  );
  const hasMessages = storedMessages.length > 0 || showPinnedTripSummary;
  const hasChatMessages = chatMessages.length > 0;
  const isSearching = query.trim().length > 0;
  const useVirtualMessages = chatMessages.length > 40 && !isSearching;
  const messageVirtualizer = useVirtualizer({
    count: chatMessages.length,
    getScrollElement: () => messagesContainerRef.current,
    estimateSize: () => 96,
    overscan: 12,
  });
  const quickMessages = t("groupChatExtra.quickMessages", { returnObjects: true });
  const quickMessageItems = Array.isArray(quickMessages) ? quickMessages as string[] : [];
  const aiQuickActions = t("groupsMessenger.aiQuickActions", { returnObjects: true });
  const tripQuickActions = t("tripWorkspace.chat.quickActions", { returnObjects: true });
  const aiQuickActionItems = alesyaBranding && Array.isArray(tripQuickActions)
    ? (tripQuickActions as string[])
    : Array.isArray(aiQuickActions)
      ? (aiQuickActions as string[])
      : [];
  const canTriggerAlesya = alesyaBranding || mockMode || canUse("canAccessGroupChat");
  const aiMentionPrefix = alesyaBranding ? `@${ALESYA_NAME}` : "@AI Гид";
  const aiGuideHint = alesyaBranding
    ? t("tripWorkspace.chat.alesyaHint")
    : t("groupsMessenger.aiGuideHint");

  const handleAlesyaTypingChange = useCallback(
    (typing: boolean) => {
      setAiGuideTyping(typing);
      if (!useMockPipeline) {
        if (typing) sendAiTyping();
        else sendAiStopTyping();
      }
    },
    [useMockPipeline, sendAiTyping, sendAiStopTyping]
  );

  const alesyaTypingVisible =
    aiGuideTyping || wsTypingUsers.some((typingUser) => typingUser.userId === ALESYA_ID);
  const humanTypingUsers = wsTypingUsers.filter((typingUser) => typingUser.userId !== ALESYA_ID);

  useEffect(() => {
    if (isSearching) return;
    const lastMessage = storedMessages.at(-1);
    const lastId = lastMessage?.id ?? null;
    const isNewMessage = lastId !== null && lastId !== lastMessageIdRef.current;
    lastMessageIdRef.current = lastId;

    if (!isNewMessage) {
      // Initial mount or unrelated re-render: snap to bottom without animation.
      const container = messagesContainerRef.current;
      if (container && nearBottomRef.current) {
        container.scrollTop = container.scrollHeight;
      }
      return;
    }

    if (nearBottomRef.current) {
      messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
    } else {
      const isOwn = lastMessage?.userId === currentUserId;
      if (isOwn) {
        // User just sent a message — always pin to bottom.
        nearBottomRef.current = true;
        setShowScrollToBottom(false);
        setUnreadSinceScroll(0);
        messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
      } else {
        setUnreadSinceScroll((prev) => prev + 1);
      }
    }
  }, [isSearching, storedMessages, currentUserId]);

  useEffect(() => {
    const container = messagesContainerRef.current;
    if (!container) return;

    const handleScroll = () => {
      const distanceFromBottom =
        container.scrollHeight - container.scrollTop - container.clientHeight;
      const isNear = distanceFromBottom < 120;
      nearBottomRef.current = isNear;
      setShowScrollToBottom(!isNear);
      if (isNear && unreadSinceScroll !== 0) {
        setUnreadSinceScroll(0);
      }
    };

    container.addEventListener("scroll", handleScroll, { passive: true });
    handleScroll();
    return () => container.removeEventListener("scroll", handleScroll);
  }, [activeTrip?.id, unreadSinceScroll]);

  const scrollToBottom = () => {
    nearBottomRef.current = true;
    setShowScrollToBottom(false);
    setUnreadSinceScroll(0);
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  };

  useEffect(() => {
    if (!composePrefill || !isOpen) return;
    setInput(composePrefill);
    setMentionQuery(null);
    setTimeout(() => textareaRef.current?.focus(), 80);
  }, [composePrefill, isOpen]);

  useEffect(() => {
    if (!isOpen || !activeTrip || useMockPipeline || isSearching) return;
    const last = storedMessages.at(-1);
    if (!last) return;
    if (markReadTimer.current) clearTimeout(markReadTimer.current);
    markReadTimer.current = setTimeout(() => {
      if (wsMarkAsRead) {
        void wsMarkAsRead(last.id);
      } else {
        void markChatRead(activeTrip.id, last.id);
      }
    }, 800);
    return () => {
      if (markReadTimer.current) clearTimeout(markReadTimer.current);
    };
  }, [isOpen, activeTrip, storedMessages, useMockPipeline, isSearching, wsMarkAsRead, markChatRead]);

  const handleLoadMore = async () => {
    if (!activeTrip || loadingMore || !chatHasMore) return;
    setLoadingMore(true);
    const container = messagesContainerRef.current;
    const prevHeight = container?.scrollHeight ?? 0;
    try {
      const loaded = useMockPipeline
        ? false
        : wsLoadMoreMessages
          ? await wsLoadMoreMessages()
          : await loadMoreGroupMessages(activeTrip.id);
      if (loaded && container) {
        requestAnimationFrame(() => {
          const newHeight = container.scrollHeight;
          container.scrollTop += newHeight - prevHeight;
        });
      }
    } finally {
      setLoadingMore(false);
    }
  };

  useEffect(() => {
    const sentinel = loadMoreSentinelRef.current;
    const container = messagesContainerRef.current;
    if (!sentinel || !container || !chatHasMore || isSearching) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) void handleLoadMore();
      },
      { root: container, threshold: 0.1 }
    );
    observer.observe(sentinel);
    return () => observer.disconnect();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chatHasMore, isSearching, activeTrip?.id]);

  useEffect(() => {
    if (isOpen) {
      onOpen?.();
      setTimeout(() => textareaRef.current?.focus(), 120);
    }
  }, [isOpen, onOpen]);

  useEffect(() => {
    const textarea = textareaRef.current;
    if (!textarea) return;
    const onFocus = () => { document.body.dataset.chatFocused = "true"; };
    const onBlur = () => { delete document.body.dataset.chatFocused; };
    textarea.addEventListener("focus", onFocus);
    textarea.addEventListener("blur", onBlur);
    return () => {
      textarea.removeEventListener("focus", onFocus);
      textarea.removeEventListener("blur", onBlur);
      delete document.body.dataset.chatFocused;
    };
  }, []);

  useEffect(() => {
    if (!textareaRef.current) return;
    textareaRef.current.style.height = "auto";
    textareaRef.current.style.height = `${Math.min(textareaRef.current.scrollHeight, 112)}px`;
  }, [input]);

  useEffect(() => {
    return () => {
      if (typingTimer.current) clearTimeout(typingTimer.current);
      if (locationWatchId.current !== null) {
        navigator.geolocation.clearWatch(locationWatchId.current);
      }
    };
  }, []);

  const mentionSuggestions = useMemo(() => {
    if (mentionQuery === null) return [];
    const normalizedQuery = mentionQuery.toLowerCase();
    const human = allParticipants.filter(
      (participant) =>
        participant.id !== currentUserId &&
        participant.id !== AI_GUIDE_ID &&
        participant.name.toLowerCase().includes(normalizedQuery)
    );
    const aiMatches =
      canTriggerAlesya &&
      AI_GUIDE_NAME.toLowerCase().includes(normalizedQuery);
    const aiEntry = aiMatches ? [{ id: AI_GUIDE_ID, name: AI_GUIDE_NAME, avatar: undefined as string | undefined }] : [];
    return [...aiEntry, ...human];
  }, [allParticipants, currentUserId, mentionQuery, canTriggerAlesya]);

  const handleInputChange = (value: string) => {
    setInput(value);
    setSendError(null);

    const cursorPos = textareaRef.current?.selectionStart ?? value.length;
    const textBeforeCursor = value.slice(0, cursorPos);
    const mentionMatch = textBeforeCursor.match(/@([\p{L}\p{N}_-]*)$/u);
    setMentionQuery(mentionMatch ? mentionMatch[1] : null);

    if (value.trim()) {
      sendTyping();
      if (typingTimer.current) clearTimeout(typingTimer.current);
      typingTimer.current = setTimeout(() => sendStopTyping(), 2000);
    } else {
      sendStopTyping();
    }
  };

  const handleSelectMention = (name: string) => {
    const cursorPos = textareaRef.current?.selectionStart ?? input.length;
    const textBeforeCursor = input.slice(0, cursorPos);
    const textAfterCursor = input.slice(cursorPos);
    const replaced = textBeforeCursor.replace(/@([\p{L}\p{N}_-]*)$/u, `@${name}, `);
    setInput(replaced + textAfterCursor);
    setMentionQuery(null);
    setTimeout(() => {
      if (!textareaRef.current) return;
      textareaRef.current.focus();
      textareaRef.current.setSelectionRange(replaced.length, replaced.length);
    }, 0);
  };

  const handleAlesyaQuickPick = (prompt: string) => {
    if (!activeTrip || !canTriggerAlesya) return;
    void invokeAlesyaWidget({
      prompt,
      trip: activeTrip,
      recentMessages: storedMessages,
      livePersist: !useMockPipeline,
      onTypingChange: handleAlesyaTypingChange,
      addLocalMessage: (msg) => addGroupMessage(activeTrip.id, msg),
    });
  };

  const handleSend = async (textOverride?: string) => {
    const text = (textOverride ?? input).trim();
    if (!text || isSending) return;
    if (isGuest && !allowGuestChat) {
      notifyGuestAuthRequired();
      return;
    }
    if (!activeTrip) {
      showToast.error(t("groupChatExtra.noActiveTrip"));
      return;
    }

    const replyTarget = replyingTo;
    setInput("");
    setReplyingTo(null);
    setMentionQuery(null);
    setSendError(null);
    setIsSending(true);
    sendStopTyping();

    try {
      if (useMockPipeline) {
        const messageId = `local-${Date.now()}`;
        addGroupMessage(activeTrip.id, {
          id: messageId,
          userId: currentUserId,
          userName: user?.name ?? t("common.you"),
          userAvatar: user?.avatar,
          text,
          timestamp: new Date().toISOString(),
          type: "user",
          replyTo: replyTarget?.id,
          reactions: [],
        });
        setDeliveredMessages((prev) => new Set(prev).add(messageId));

        if (canTriggerAlesya && AI_GUIDE_MENTION.test(text)) {
          void triggerAlesyaReply({
            text,
            trip: activeTrip,
            recentMessages: storedMessages,
            livePersist: false,
            onTypingChange: handleAlesyaTypingChange,
            addLocalMessage: (msg) => addGroupMessage(activeTrip.id, msg),
          });
        }
      } else {
        const message = await wsSendMessage(text, replyTarget?.id);
        if (message?.id) {
          setDeliveredMessages((prev) => new Set(prev).add(message.id));
        }

        if (canTriggerAlesya && AI_GUIDE_MENTION.test(text)) {
          void triggerAlesyaReply({
            text,
            trip: activeTrip,
            recentMessages: storedMessages,
            livePersist: true,
            onTypingChange: handleAlesyaTypingChange,
            addLocalMessage: (msg) => addGroupMessage(activeTrip.id, msg),
          });
        }
      }
    } catch {
      setInput(text);
      setReplyingTo(replyTarget);
      setSendError(t("groupChatExtra.sendError"));
      showToast.error(t("groupChatExtra.sendError"));
    } finally {
      setIsSending(false);
    }
  };

  const sendRef = useRef(handleSend);
  sendRef.current = handleSend;

  useEffect(() => {
    if (!onRegisterSend) return;
    onRegisterSend((text: string) => {
      void sendRef.current(text);
    });
  }, [onRegisterSend]);

  const handleAddReaction = async (messageId: string, emoji: string) => {
    if (isGuest && !allowGuestChat) {
      notifyGuestAuthRequired();
      return;
    }
    if (useMockPipeline && activeTrip) {
      const message = storedMessages.find((m) => m.id === messageId);
      if (!message) return;
      const reactions = [...(message.reactions ?? [])];
      const existing = reactions.find((r) => r.emoji === emoji);
      if (existing) {
        if (existing.userIds.includes(currentUserId)) {
          existing.userIds = existing.userIds.filter((id) => id !== currentUserId);
        } else {
          existing.userIds.push(currentUserId);
        }
      } else {
        reactions.push({ emoji, userIds: [currentUserId] });
      }
      updateGroupMessage(
        activeTrip.id,
        messageId,
        { reactions: reactions.filter((r) => r.userIds.length > 0) }
      );
      setShowReactionsFor(null);
      return;
    }
    try {
      await wsAddReaction(messageId, emoji);
      setShowReactionsFor(null);
    } catch {
      showToast.error(t("groupChatExtra.reactionError"));
    }
  };

  const handleToggleLocation = () => {
    if (isGuest && !allowGuestChat) {
      notifyGuestAuthRequired();
      return;
    }
    if (!connected) {
      showToast.error(t("groupChatExtra.wsDisconnected"));
      return;
    }
    if (isSharingLocation) {
      setIsSharingLocation(false);
      if (locationWatchId.current !== null) {
        navigator.geolocation.clearWatch(locationWatchId.current);
        locationWatchId.current = null;
      }
      sendLocationOff();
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
          sendLocationShare(pos.coords.latitude, pos.coords.longitude);
        },
        () => {
          setIsSharingLocation(false);
          showToast.error(t("groupChatExtra.locationError"));
        },
        { enableHighAccuracy: true, maximumAge: 5000 }
      );
    }
  };

  const handleSubmitPoll = async () => {
    const question = pollQuestion.trim();
    const options = pollOptions.map((o) => o.trim()).filter(Boolean);
    if (isGuest && !allowGuestChat) {
      notifyGuestAuthRequired();
      return;
    }
    if (!activeTrip) {
      showToast.error(t("groupChatExtra.noActiveTrip"));
      return;
    }
    if (!question || options.length < 2) {
      showToast.error(t("groupChatExtra.pollValidationError"));
      return;
    }
    setIsSubmittingPoll(true);
    try {
      await createPoll(question, options);
      resetPollComposer();
    } catch {
      showToast.error(t("groupChatExtra.pollCreateError"));
    } finally {
      setIsSubmittingPoll(false);
    }
  };

  const resetPollComposer = () => {
    setShowPollComposer(false);
    setPollQuestion("");
    setPollOptions(["", ""]);
  };

  const toolbarInHeader = hideHeader ? Boolean(toolbarPortal) : true;

  const wsEligible = !useMockPipeline && !isGuest;
  const connectionPillVariant: "connecting" | "reconnecting" | "offline" | null = (() => {
    if (!wsEligible) return null;
    if (connectionState === "connecting") return "connecting";
    if (connectionState === "reconnecting") return "reconnecting";
    if (connectionState === "offline") return "offline";
    return null;
  })();
  const showConnectionPill = Boolean(connectionPillVariant);
  const connectionPillText = (() => {
    switch (connectionPillVariant) {
      case "connecting":
        return t("groupChatExtra.wsConnecting");
      case "reconnecting":
        return t("groupChatExtra.wsReconnecting");
      case "offline":
        return t("groupChatExtra.wsOffline");
      default:
        return "";
    }
  })();

  const headerStatusText = (() => {
    if (!wsEligible) {
      return t("tripWorkspace.chat.alesyaHint");
    }
    if (connectionState === "connecting") {
      return t("groupChatExtra.wsConnecting");
    }
    if (connectionState === "reconnecting") {
      return t("groupChatExtra.wsReconnecting");
    }
    if (connectionState === "offline") {
      return t("groupChatExtra.wsOffline");
    }
    if (connected) {
      return t("groupChatExtra.onlineStatus", { online: onlineCount, total: allParticipants.length });
    }
    return t("groupChatExtra.wsConnecting");
  })();

  const renderToolbar = (compact = false) => (
    <div className={cn(styles.toolbar, compact && styles.headerToolbar)}>
      <label className={styles.searchBox}>
        <Search size={15} />
        <input
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder={t("groupChatExtra.searchPlaceholder")}
          aria-label={t("groupChatExtra.searchPlaceholder")}
        />
        {query && (
          <button type="button" onClick={() => setQuery("")} aria-label={t("common.clear")}>
            <X size={14} />
          </button>
        )}
      </label>
      <div className={styles.toolbarActions}>
        <button
          type="button"
          className={cn(styles.toolbarBtn, showPollComposer && styles.active)}
          onClick={() => setShowPollComposer(true)}
          title={t("groupChatExtra.createPoll")}
          aria-label={t("groupChatExtra.createPoll")}
        >
          <BarChart2 size={15} />
        </button>
        {connected && typeof navigator !== "undefined" && navigator.geolocation && (
          <button
            type="button"
            className={cn(styles.toolbarBtn, isSharingLocation && styles.locationActive)}
            onClick={handleToggleLocation}
            title={isSharingLocation ? t("groupChatExtra.stopLocation") : t("groupChatExtra.shareLocation")}
            aria-label={isSharingLocation ? t("groupChatExtra.stopLocation") : t("groupChatExtra.shareLocation")}
          >
            {isSharingLocation ? <MapPinOff size={15} /> : <MapPin size={15} />}
          </button>
        )}
      </div>
    </div>
  );

  const renderPollModal = () => (
    <Modal
      open={showPollComposer}
      onClose={resetPollComposer}
      title={t("groupChatExtra.newPoll")}
      size="sm"
      className={styles.pollModal}
      headerClassName={modalStyles.headerCompact}
      bodyClassName={modalStyles.bodyCompact}
      footerClassName={modalStyles.footerCompact}
      footer={
        <div className={styles.pollActions}>
          <button type="button" className={styles.pollCancel} onClick={resetPollComposer}>
            {t("common.cancel")}
          </button>
          <button
            type="button"
            className={styles.pollSubmit}
            onClick={handleSubmitPoll}
            disabled={isSubmittingPoll || !pollQuestion.trim() || pollOptions.filter(Boolean).length < 2}
          >
            {t("groupChatExtra.createPoll")}
          </button>
        </div>
      }
    >
      <div className={styles.pollModalBody}>
        <input
          className={styles.pollInput}
          placeholder={t("groupChatExtra.pollQuestion")}
          value={pollQuestion}
          onChange={(e) => setPollQuestion(e.target.value)}
          maxLength={200}
        />
        {pollOptions.map((opt, idx) => (
          <div key={idx} className={styles.pollOptionRow}>
            <input
              className={styles.pollInput}
              placeholder={t("groupChatExtra.pollOption", { n: idx + 1 })}
              value={opt}
              onChange={(e) => {
                const next = [...pollOptions];
                next[idx] = e.target.value;
                setPollOptions(next);
              }}
              maxLength={80}
            />
            {pollOptions.length > 2 && (
              <button
                type="button"
                className={styles.pollRemoveOption}
                onClick={() => setPollOptions(pollOptions.filter((_, i) => i !== idx))}
                aria-label={t("groupChatExtra.removeOption")}
              >
                <X size={13} />
              </button>
            )}
          </div>
        ))}
        {pollOptions.length < 6 && (
          <button
            type="button"
            className={styles.pollAddOption}
            onClick={() => setPollOptions([...pollOptions, ""])}
          >
            <Plus size={13} /> {t("groupChatExtra.addOption")}
          </button>
        )}
      </div>
    </Modal>
  );

  const handleVotePoll = async (messageId: string, optionId: string) => {
    if (isGuest && !allowGuestChat) {
      notifyGuestAuthRequired();
      return;
    }
    if (useMockPipeline && activeTrip) {
      const message = storedMessages.find((m) => m.id === messageId);
      if (!message?.poll) return;
      const poll = {
        ...message.poll,
        options: message.poll.options.map((opt) => {
          const voterIds = opt.voterIds.filter((id) => id !== currentUserId);
          if (opt.id === optionId) {
            return { ...opt, voterIds: [...voterIds, currentUserId] };
          }
          return { ...opt, voterIds };
        }),
      };
      updateGroupMessage(activeTrip.id, messageId, { poll });
      return;
    }
    try {
      await votePoll(messageId, optionId);
    } catch {
      showToast.error(t("groupChatExtra.voteError"));
    }
  };

  const getUser = (userId: string) => participantById.get(userId);
  const getReplyMessage = (replyToId: string) => storedMessages.find((message) => message.id === replyToId);

  const handleDeleteMessage = async (message: GroupMessage) => {
    if (!activeTrip || deletingId) return;
    if (isGuest && !allowGuestChat) {
      notifyGuestAuthRequired();
      return;
    }
    setDeletingId(message.id);
    try {
      if (useMockPipeline) {
        updateGroupMessage(activeTrip.id, message.id, { text: "", type: "system", deleted: true });
      } else {
        await wsDeleteMessage(message.id);
      }
    } catch {
      showToast.error(t("groupChatExtra.deleteError"));
    } finally {
      setDeletingId(null);
    }
  };

  const startEditMessage = (message: GroupMessage) => {
    setEditingMessage(message);
    setEditDraft(message.text);
    setReplyingTo(null);
  };

  const cancelEditMessage = () => {
    setEditingMessage(null);
    setEditDraft("");
  };

  const handleSaveEdit = async () => {
    if (!activeTrip || !editingMessage || isSavingEdit) return;
    const text = editDraft.trim();
    if (!text) return;
    setIsSavingEdit(true);
    try {
      if (useMockPipeline) {
        updateGroupMessage(activeTrip.id, editingMessage.id, {
          text,
          editedAt: new Date().toISOString(),
        });
      } else {
        await wsEditMessage(editingMessage.id, text);
      }
      cancelEditMessage();
    } catch {
      showToast.error(t("groupChatExtra.editError"));
    } finally {
      setIsSavingEdit(false);
    }
  };

  const handleCardAction = async (label: string) => {
    if (onCardAction) {
      await onCardAction(label);
      return;
    }
    showToast.success(t("tripWorkspace.chat.actionSaved", { label }));
  };

  const renderPinnedTripSummary = () => {
    if (!showPinnedTripSummary || !activeTrip) return null;

    return (
      <div className={cn(styles.messageBlock, styles.messageBlockOther, styles.messageBlockSummary, styles.tripSummaryPinned)}>
        <motion.div
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          className={styles.message}
        >
          <div className={styles.systemAvatar} aria-hidden>
            <Info size={16} />
          </div>
          <div className={styles.messageContent}>
            <span className={styles.userName}>{t("groupChatExtra.systemSender")}</span>
            <div className={styles.messageWrapper}>
              <div className={cn(styles.bubble, styles.otherBubble, styles.systemSummaryBubble)}>
                <TripSummarySystemCard
                  trip={activeTrip}
                  onPrompt={canTriggerAlesya ? handleAlesyaQuickPick : undefined}
                />
                {groupMessagesLoading && (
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
  };

  const renderMessageText = (text: string) =>
    text.split(/(@[\p{L}\p{N}_-]+)/gu).map((part, index) =>
      part.startsWith("@") ? (
        <span key={`${part}-${index}`} className={styles.mention}>
          {part}
        </span>
      ) : (
        part
      )
    );

  const renderMessage = (message: GroupMessage, index: number) => {
    const isDeleted = message.deleted || (message.type === "system" && !message.text && !isTripSummarySystemMessage(message));
    if (isDeleted) {
      const previousMessage = chatMessages[index - 1];
      const showDay = !previousMessage || formatMessageDay(previousMessage.timestamp, i18n.language, t("groupChatExtra.today"), t("groupChatExtra.yesterday")) !== formatMessageDay(message.timestamp, i18n.language, t("groupChatExtra.today"), t("groupChatExtra.yesterday"));
      return (
        <div key={message.id} className={styles.messageBlock}>
          {showDay && <div className={styles.dayDivider}>{formatMessageDay(message.timestamp, i18n.language, t("groupChatExtra.today"), t("groupChatExtra.yesterday"))}</div>}
          <p className={styles.deletedMessage}>{t("groupChatExtra.messageDeleted")}</p>
        </div>
      );
    }

    if (isTripSummarySystemMessage(message) && activeTrip) {
      const previousMessage = chatMessages[index - 1];
      const showDay =
        !previousMessage ||
        formatMessageDay(previousMessage.timestamp, i18n.language, t("groupChatExtra.today"), t("groupChatExtra.yesterday")) !==
          formatMessageDay(message.timestamp, i18n.language, t("groupChatExtra.today"), t("groupChatExtra.yesterday"));

      const systemName = message.userName ?? t("groupChatExtra.systemSender");

      return (
        <div key={message.id} className={cn(styles.messageBlock, styles.messageBlockOther, styles.messageBlockSummary)}>
          {showDay && (
            <div className={styles.dayDivider}>
              {formatMessageDay(message.timestamp, i18n.language, t("groupChatExtra.today"), t("groupChatExtra.yesterday"))}
            </div>
          )}
          <div className={styles.message}>
            <div className={styles.systemAvatar} aria-hidden>
              <Info size={16} />
            </div>
            <div className={styles.messageContent}>
              <span className={styles.userName}>{systemName}</span>
              <div className={styles.messageWrapper}>
                <div className={cn(styles.bubble, styles.otherBubble, styles.systemSummaryBubble)}>
                  <TripSummarySystemCard
                    trip={activeTrip}
                    onPrompt={canTriggerAlesya ? handleAlesyaQuickPick : undefined}
                  />
                </div>
                <div className={styles.messageFooter}>
                  <span
                    className={styles.time}
                    title={format(new Date(message.timestamp), "d MMMM yyyy, HH:mm", {
                      locale: DATE_FNS_LOCALES[normalizeAppLocale(i18n.language)],
                    })}
                  >
                    {formatMessageTime(message.timestamp)}
                  </span>
                </div>
              </div>
            </div>
          </div>
        </div>
      );
    }

    const isAI = (message.type as string) === "ai";
    const participant = isAI ? null : getUser(message.userId);
    const isOwn = !isAI && message.userId === currentUserId;
    const previousMessage = chatMessages[index - 1];
    const showDay = !previousMessage || formatMessageDay(previousMessage.timestamp, i18n.language, t("groupChatExtra.today"), t("groupChatExtra.yesterday")) !== formatMessageDay(message.timestamp, i18n.language, t("groupChatExtra.today"), t("groupChatExtra.yesterday"));
    const replyMessage = message.replyTo ? getReplyMessage(message.replyTo) : null;
    const replyParticipant = replyMessage ? getUser(replyMessage.userId) : null;
    const participantName = isAI ? AI_GUIDE_NAME : (message.userName ?? participant?.name ?? t("groupChatExtra.participant"));
    const hasRichAttachments = Boolean(message.attachments && message.attachments.length > 0);
    const canDelete = isOwn || isOrganizer;
    const canEdit = isOwn && message.type === "user";
    const isEditing = editingMessage?.id === message.id;

    return (
      <div key={message.id} className={cn(styles.messageBlock, isOwn ? styles.messageBlockOwn : styles.messageBlockOther)}>
        {showDay && <div className={styles.dayDivider}>{formatMessageDay(message.timestamp, i18n.language, t("groupChatExtra.today"), t("groupChatExtra.yesterday"))}</div>}
        <div className={cn(styles.message, isOwn && styles.own)}>
          {!isOwn && (
            isAI ? (
              <div className={styles.aiAvatar}>
                {alesyaBranding ? <Sparkles size={16} /> : <Bot size={16} />}
              </div>
            ) : (
              <Avatar
                src={message.userAvatar ?? participant?.avatar}
                name={participantName}
                size="sm"
                presence={onlineUsers.some((onlineUser) => onlineUser.userId === message.userId) ? "online" : null}
                className={styles.avatar}
              />
            )
          )}
          <div className={cn(styles.messageContent, isOwn && styles.own)}>
            {!isOwn && (
              <span className={cn(styles.userName, isAI && styles.aiName)}>
                {participantName}
              </span>
            )}

            <div className={styles.messageWrapper}>
              <div className={styles.bubbleRow}>
                {isOwn && (
                  <div className={styles.messageActions}>
                    {!isEditing && (
                      <>
                        <button
                          type="button"
                          className={styles.actionButton}
                          onClick={() => {
                            setReplyingTo(message);
                            textareaRef.current?.focus();
                          }}
                          title={t("groupChatExtra.reply")}
                          aria-label={t("groupChatExtra.reply")}
                        >
                          <Reply size={14} />
                        </button>
                        {canEdit && (
                          <button
                            type="button"
                            className={styles.actionButton}
                            onClick={() => startEditMessage(message)}
                            title={t("groupChatExtra.edit")}
                            aria-label={t("groupChatExtra.edit")}
                          >
                            <Pencil size={14} />
                          </button>
                        )}
                        {canDelete && message.type === "user" && (
                          <button
                            type="button"
                            className={styles.actionButton}
                            onClick={() => void handleDeleteMessage(message)}
                            disabled={deletingId === message.id}
                            title={t("groupChatExtra.delete")}
                            aria-label={t("groupChatExtra.delete")}
                          >
                            {deletingId === message.id ? <Loader2 size={14} className={styles.spin} /> : <Trash2 size={14} />}
                          </button>
                        )}
                        <button
                          type="button"
                          className={styles.actionButton}
                          onClick={() => setShowReactionsFor((current) => (current === message.id ? null : message.id))}
                          title={t("groupChatExtra.reaction")}
                          aria-label={t("groupChatExtra.reaction")}
                        >
                          <Smile size={14} />
                        </button>
                      </>
                    )}
                  </div>
                )}

                <div className={cn(styles.bubble, isOwn ? styles.ownBubble : isAI ? styles.aiBubble : styles.otherBubble)}>
                  {replyMessage && (
                    <button
                      type="button"
                      className={styles.replyPreview}
                      onClick={() => document.getElementById(`message-${replyMessage.id}`)?.scrollIntoView({ behavior: "smooth", block: "center" })}
                    >
                      <span className={styles.replyLine} />
                      <span className={styles.replyContent}>
                        <span className={styles.replyUser}>{replyParticipant?.name ?? replyMessage.userName ?? t("groupChatExtra.participant")}</span>
                        <span className={styles.replyText}>{formatReplyPreview(replyMessage.text)}</span>
                      </span>
                    </button>
                  )}
                  {message.type === "poll" && message.poll ? (
                    <PollMessage
                      poll={message.poll}
                      currentUserId={currentUserId}
                      variant={isOwn ? "own" : "other"}
                      onVote={(optionId) => handleVotePoll(message.id, optionId)}
                    />
                  ) : isEditing ? (
                    <div className={styles.editForm}>
                      <textarea
                        className={styles.editInput}
                        value={editDraft}
                        onChange={(e) => setEditDraft(e.target.value)}
                        rows={2}
                        maxLength={4000}
                      />
                      <div className={styles.editActions}>
                        <button type="button" className={styles.editCancel} onClick={cancelEditMessage}>
                          {t("common.cancel")}
                        </button>
                        <button
                          type="button"
                          className={styles.editSave}
                          onClick={() => void handleSaveEdit()}
                          disabled={isSavingEdit || !editDraft.trim()}
                        >
                          {isSavingEdit ? <Loader2 size={14} className={styles.spin} /> : t("common.save")}
                        </button>
                      </div>
                    </div>
                  ) : isAI ? (
                    <div id={`message-${message.id}`} className={styles.aiMarkdown}>
                      <ChatMarkdown>{message.text}</ChatMarkdown>
                    </div>
                  ) : (
                    <span id={`message-${message.id}`}>{renderMessageText(message.text)}</span>
                  )}
                  {message.reactions && message.reactions.length > 0 && (
                    <div className={styles.reactions}>
                      {message.reactions.map((reaction) => (
                        <button
                          key={reaction.emoji}
                          type="button"
                          className={cn(styles.reactionBadge, reaction.userIds.includes(currentUserId) && styles.active)}
                          onClick={() => handleAddReaction(message.id, reaction.emoji)}
                          aria-label={`Реакция ${reaction.emoji}`}
                        >
                          <span>{reaction.emoji}</span>
                          <span className={styles.reactionCount}>{reaction.userIds.length}</span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                {!isOwn && (
                  <div className={styles.messageActions}>
                    {!isEditing && (
                      <>
                        <button
                          type="button"
                          className={styles.actionButton}
                          onClick={() => {
                            setReplyingTo(message);
                            textareaRef.current?.focus();
                          }}
                          title={t("groupChatExtra.reply")}
                          aria-label={t("groupChatExtra.reply")}
                        >
                          <Reply size={14} />
                        </button>
                        {canEdit && (
                          <button
                            type="button"
                            className={styles.actionButton}
                            onClick={() => startEditMessage(message)}
                            title={t("groupChatExtra.edit")}
                            aria-label={t("groupChatExtra.edit")}
                          >
                            <Pencil size={14} />
                          </button>
                        )}
                        {canDelete && message.type === "user" && (
                          <button
                            type="button"
                            className={styles.actionButton}
                            onClick={() => void handleDeleteMessage(message)}
                            disabled={deletingId === message.id}
                            title={t("groupChatExtra.delete")}
                            aria-label={t("groupChatExtra.delete")}
                          >
                            {deletingId === message.id ? <Loader2 size={14} className={styles.spin} /> : <Trash2 size={14} />}
                          </button>
                        )}
                        <button
                          type="button"
                          className={styles.actionButton}
                          onClick={() => setShowReactionsFor((current) => (current === message.id ? null : message.id))}
                          title={t("groupChatExtra.reaction")}
                          aria-label={t("groupChatExtra.reaction")}
                        >
                          <Smile size={14} />
                        </button>
                      </>
                    )}
                  </div>
                )}
              </div>

              <AnimatePresence>
                {showReactionsFor === message.id && (
                  <motion.div
                    initial={{ opacity: 0, scale: 0.95, y: 4 }}
                    animate={{ opacity: 1, scale: 1, y: 0 }}
                    exit={{ opacity: 0, scale: 0.95, y: 4 }}
                    className={cn(styles.reactionPicker, isOwn && styles.reactionPickerOwn)}
                  >
                    {REACTION_EMOJIS.map((emoji) => (
                      <button
                        key={emoji}
                        type="button"
                        onClick={() => handleAddReaction(message.id, emoji)}
                        className={styles.reactionButton}
                        aria-label={`Поставить ${emoji}`}
                      >
                        {emoji}
                      </button>
                    ))}
                  </motion.div>
                )}
              </AnimatePresence>

              <div className={styles.messageFooter}>
              <span className={styles.time} title={format(new Date(message.timestamp), "d MMMM yyyy, HH:mm", { locale: DATE_FNS_LOCALES[normalizeAppLocale(i18n.language)] })}>
                {formatMessageTime(message.timestamp)}
                {message.editedAt && (
                  <span className={styles.editedLabel}>{t("groupChatExtra.edited")}</span>
                )}
              </span>
              {isOwn && (
                <span className={styles.status} title={deliveredMessages.has(message.id) ? t("groupChatExtra.delivered") : t("groupChatExtra.sent")}>
                  {deliveredMessages.has(message.id) ? <CheckCheck size={13} /> : <Check size={13} />}
                </span>
              )}
              </div>
            </div>
          </div>
          {isOwn && (
            <Avatar
              src={message.userAvatar ?? participant?.avatar}
              name={participantName}
              size="sm"
              className={styles.avatar}
            />
          )}
        </div>
        {hasRichAttachments && message.attachments && (
          <div className={cn(styles.messageAttachmentsRow, isOwn && styles.messageAttachmentsOwn)}>
            {!isOwn && <div className={styles.messageAttachmentsGutter} aria-hidden />}
            <AlesyaMessageCards
              attachments={message.attachments}
              className={styles.messageAttachments}
              onPrompt={canTriggerAlesya ? handleAlesyaQuickPick : undefined}
              onAction={(label) => void handleCardAction(label)}
            />
          </div>
        )}
      </div>
    );
  };

  const renderChat = () => (
    <div className={cn(styles.panel, variant === "inline" && styles.inline, messengerMode && styles.messenger, alesyaBranding && styles.tripMessenger, fullscreen && styles.fullscreen)} aria-label={t("groupChatExtra.panelAriaLabel")}>
            {!hideHeader && (
            <div className={styles.header}>
              <div className={styles.headerMain}>
                <AvatarGroup max={3} className={styles.headerAvatars}>
                  {allParticipants.map((participant) => (
                    <Avatar
                      key={participant.id}
                      src={participant.avatar}
                      name={participant.name}
                      size="sm"
                      presence={onlineUsers.some((onlineUser) => onlineUser.userId === participant.id) ? "online" : null}
                    />
                  ))}
                </AvatarGroup>
                <div className={styles.headerInfo}>
                  <h2>{activeTrip?.name ?? t("groupChatExtra.defaultTitle")}</h2>
                  <p>{headerStatusText}</p>
                </div>
              </div>
              <div className={styles.headerEnd}>
                {renderToolbar(true)}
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
                    <button type="button" onClick={onClose} className={styles.closeButton} aria-label={t("common.close")} title={t("common.close")}>
                      <X size={20} />
                    </button>
                  </div>
                )}
              </div>
            </div>
            )}

            {toolbarPortal && createPortal(renderToolbar(true), toolbarPortal)}

            {!toolbarInHeader && renderToolbar(false)}

            {renderPollModal()}

            <AnimatePresence>
              {showConnectionPill && connectionPillVariant && (
                <motion.div
                  key={connectionPillVariant}
                  className={styles.connectionPillWrap}
                  initial={{ opacity: 0, y: -8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -8 }}
                  transition={{ duration: 0.18 }}
                >
                  <div className={cn(styles.connectionPill, styles[connectionPillVariant])}>
                    {connectionPillVariant === "connecting" ? (
                      <Loader2 size={12} className={styles.pillSpinner} aria-hidden />
                    ) : connectionPillVariant === "offline" ? (
                      <WifiOff size={12} aria-hidden />
                    ) : (
                      <span className={styles.connectionDot} aria-hidden />
                    )}
                    <span>{connectionPillText}</span>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>

            <div className={styles.messages} ref={messagesContainerRef}>
              {chatHasMore && !isSearching && (
                <div ref={loadMoreSentinelRef} className={styles.loadMoreWrap}>
                  <button
                    type="button"
                    className={styles.loadMoreBtn}
                    onClick={() => void handleLoadMore()}
                    disabled={loadingMore}
                  >
                    {loadingMore ? (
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
                  <p>{messengerMode ? aiGuideHint : t("groupChatExtra.startDiscussionSub")}</p>
                  {messengerMode && aiQuickActionItems.length > 0 && (
                    <div className={styles.aiQuickActions}>
                      {aiQuickActionItems.map((action) => (
                        <button
                          key={action}
                          type="button"
                          onClick={() => handleSend(`${aiMentionPrefix}, ${action}`)}
                        >
                          {action}
                        </button>
                      ))}
                    </div>
                  )}
                  <div className={styles.quickMessages}>
                    {quickMessageItems.map((message) => (
                      <button key={message} type="button" onClick={() => handleSend(message)}>
                        {message}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {showPinnedTripSummary && renderPinnedTripSummary()}

              {hasMessages && !hasChatMessages && filteredMessages.length === 0 && (
                <div className={styles.emptyState}>
                  <div className={styles.emptyIcon}>
                    <Search size={24} />
                  </div>
                  <h3>{t("groupChatExtra.nothingFound")}</h3>
                  <p>{t("groupChatExtra.nothingFoundSub")}</p>
                </div>
              )}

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
                chatMessages.map(renderMessage)
              )}

              {alesyaTypingVisible && !isSearching && (
                <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className={styles.typingIndicator}>
                  <div className={styles.aiAvatar}>
                    {alesyaBranding ? <Sparkles size={15} /> : <Bot size={15} />}
                  </div>
                  <div className={styles.typingBubble}>
                    <span>
                      {alesyaBranding
                        ? t("tripWorkspace.chat.alesyaTyping")
                        : t("chat.aiGuideTyping")}
                    </span>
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
                    <span>{t("groupChatExtra.humanTyping", { names: humanTypingUsers.map((typingUser) => typingUser.userName).join(", ") })}</span>
                    <div className={styles.dots}>
                      <span className={styles.dot} />
                      <span className={styles.dot} />
                      <span className={styles.dot} />
                    </div>
                  </div>
                </motion.div>
              )}

              <div ref={messagesEndRef} />
            </div>

            <AnimatePresence>
              {showScrollToBottom && (
                <motion.button
                  key="scroll-to-bottom"
                  type="button"
                  className={styles.scrollToBottom}
                  initial={{ opacity: 0, y: 12, scale: 0.92 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: 12, scale: 0.92 }}
                  transition={{ duration: 0.18 }}
                  onClick={scrollToBottom}
                  aria-label={t("groupChatExtra.scrollToBottom")}
                >
                  <ArrowDown size={14} aria-hidden />
                  {unreadSinceScroll > 0 ? (
                    <span className={styles.unreadBadge}>
                      {unreadSinceScroll > 99 ? "99+" : unreadSinceScroll}
                    </span>
                  ) : null}
                </motion.button>
              )}
            </AnimatePresence>

            <div className={styles.inputArea}>
              {replyingTo && (
                <div className={styles.replyingTo}>
                  <div className={styles.replyingToContent}>
                    <Reply size={16} />
                    <div className={styles.replyingToText}>
                      <span className={styles.replyingToUser}>
                        {t("groupChatExtra.replyTo", { name: getUser(replyingTo.userId)?.name ?? replyingTo.userName ?? t("groupChatExtra.participantGenitive") })}
                      </span>
                      <span className={styles.replyingToMessage}>{formatReplyPreview(replyingTo.text)}</span>
                    </div>
                  </div>
                  <button type="button" onClick={() => setReplyingTo(null)} className={styles.cancelReply} aria-label={t("groupChatExtra.cancelReply")}>
                    <X size={16} />
                  </button>
                </div>
              )}

              <AnimatePresence>
                {mentionQuery !== null && mentionSuggestions.length > 0 && (
                  <motion.div
                    initial={{ opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: 8 }}
                    transition={{ duration: 0.15 }}
                    className={styles.mentionMenu}
                  >
                    {mentionSuggestions.map((participant) => (
                      <button
                        key={participant.id}
                        type="button"
                        className={styles.mentionItem}
                        onMouseDown={(event) => {
                          event.preventDefault();
                          handleSelectMention(participant.name);
                        }}
                      >
                        {participant.id === AI_GUIDE_ID ? (
                          <div className={styles.aiAvatar}>
                            {alesyaBranding ? <Sparkles size={16} /> : <Bot size={16} />}
                          </div>
                        ) : (
                          <Avatar src={participant.avatar} name={participant.name} size="sm" />
                        )}
                        <div className={styles.mentionInfo}>
                          <span className={cn(styles.mentionName, participant.id === AI_GUIDE_ID && styles.aiName)}>{participant.name}</span>
                          <span className={styles.mentionHandle}>
                            {participant.id === AI_GUIDE_ID ? t("chat.aiGuideHint") : `@${participant.name.toLowerCase().replace(/\s+/g, "")}`}
                          </span>
                        </div>
                      </button>
                    ))}
                  </motion.div>
                )}
              </AnimatePresence>

              {sendError && <div className={styles.sendError}>{sendError}</div>}

              {messengerMode && aiQuickActionItems.length > 0 && (
                <div className={styles.alisaBar}>
                  <div className={styles.alisaBarLabel}>
                    {alesyaBranding ? <Sparkles size={14} /> : <Bot size={14} />}
                    <span>{alesyaBranding ? ALESYA_NAME : t("groupsMessenger.alisaBar")}</span>
                  </div>
                  <div className={styles.alisaBarActions}>
                    {aiQuickActionItems.map((action) => (
                      <button key={action} type="button" onClick={() => handleSend(`${aiMentionPrefix}, ${action}`)}>
                        {action}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <div className={styles.inputWrapper}>
                <button
                  type="button"
                  className={cn(styles.mentionButton, mentionQuery !== null && styles.active)}
                  onClick={() => {
                    const pos = textareaRef.current?.selectionStart ?? input.length;
                    const nextInput = `${input.slice(0, pos)}@${input.slice(pos)}`;
                    setInput(nextInput);
                    setMentionQuery("");
                    setTimeout(() => {
                      textareaRef.current?.focus();
                      textareaRef.current?.setSelectionRange(pos + 1, pos + 1);
                    }, 0);
                  }}
                  title={t("groupChatExtra.mentionParticipant")}
                  aria-label={t("groupChatExtra.mentionParticipant")}
                >
                  <AtSign size={16} />
                </button>

                <textarea
                  ref={textareaRef}
                  value={input}
                  onChange={(event) => handleInputChange(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === "Escape" && mentionQuery !== null) {
                      setMentionQuery(null);
                      return;
                    }
                    if (event.key === "Enter" && !event.shiftKey) {
                      event.preventDefault();
                      handleSend();
                    }
                  }}
                  placeholder={t("groupChatExtra.composePlaceholder")}
                  rows={1}
                  className={styles.textarea}
                />

                <div className={styles.emojiPickerWrapper}>
                  <button
                    type="button"
                    className={cn(styles.iconBtn, showEmojiPicker && styles.active)}
                    onClick={() => setShowEmojiPicker((prev) => !prev)}
                    title={t("groupChatExtra.emoji")}
                    aria-label={t("groupChatExtra.emoji")}
                  >
                    <Smile size={16} />
                  </button>
                  {showEmojiPicker && (
                    <div className={styles.emojiPickerPopup}>
                      <EmojiPickerClient
                        onEmojiSelect={(emoji: { native: string }) => {
                          const pos = textareaRef.current?.selectionStart ?? input.length;
                          const next = `${input.slice(0, pos)}${emoji.native}${input.slice(pos)}`;
                          setInput(next);
                          setShowEmojiPicker(false);
                          setTimeout(() => {
                            const newPos = pos + emoji.native.length;
                            textareaRef.current?.focus();
                            textareaRef.current?.setSelectionRange(newPos, newPos);
                          }, 0);
                        }}
                        locale={normalizeAppLocale(i18n.language)}
                        theme="auto"
                        previewPosition="none"
                        skinTonePosition="none"
                      />
                    </div>
                  )}
                </div>

                <button
                  type="button"
                  onClick={() => handleSend()}
                  disabled={!input.trim() || isSending}
                  className={styles.sendButton}
                  aria-label={t("groupChatExtra.send")}
                  title={t("groupChatExtra.send")}
                >
                  <Send size={16} />
                </button>
              </div>

              <div className={styles.inputMeta}>
                <span>
                  <Users size={13} />
                  {t("groupChatExtra.participantCount", { count: allParticipants.length })}
                </span>
                <span>{t("groupChatExtra.inputHint")}</span>
              </div>
              </div>
          </div>
  );

  if (variant === "inline") {
    return renderChat();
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
          {renderChat()}
        </>
      )}
    </AnimatePresence>
  );
}
