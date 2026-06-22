"use client";

import { AnimatePresence, motion } from "motion/react";
import { useEffect, useMemo, useRef, useState, lazy, Suspense } from "react";
import {
  AtSign,
  BarChart2,
  Bot,
  Check,
  CheckCheck,
  MapPin,
  MapPinOff,
  Maximize2,
  MessageCircle,
  Minimize2,
  Plus,
  Reply,
  Search,
  Send,
  Smile,
  Users,
  WifiOff,
  X,
} from "lucide-react";

const EmojiPicker = lazy(() => import("@emoji-mart/react"));
import emojiData from "@emoji-mart/data";
import { format, isToday, isYesterday } from "date-fns";
import { be, enUS, ru, zhCN } from "date-fns/locale";
import { useTranslation } from "react-i18next";
import { useTripsStore, type GroupMessage } from "../store/tripsStore";
import { useAuthStore } from "../store/authStore";
import { useSubscriptionStore } from "../store/subscriptionStore";
import { api } from "../lib/apiClient";
import { useGroupChat } from "../hooks/useGroupChat";
import { Avatar, AvatarGroup } from "./ui";
import { cn } from "../lib/utils";
import { PollMessage } from "./PollMessage";
import { normalizeAppLocale } from "../lib/dateUtils";
import { showToast } from "../lib/toast";
import styles from "./GroupChat.module.scss";

interface GroupChatProps {
  groupId: string;
  currentUserId: string;
  isOpen: boolean;
  onClose: () => void;
  onOpen?: () => void;
  variant?: "panel" | "inline";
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

const AI_GUIDE_MENTION = /(?:@AI[\s ]?[Гг]ид|@AI[\s ]?[Gg]uide|Алиса|алес[ья])/iu;
const AI_GUIDE_ID = "ai-guide";
const AI_GUIDE_NAME = "AI Гид";

export function GroupChat({ groupId, currentUserId, isOpen, onClose, onOpen, variant = "panel" }: GroupChatProps) {
  const { t, i18n } = useTranslation();
  const { trips, activeTrip: activeTripId } = useTripsStore();
  const { user, isGuest } = useAuthStore();
  const { canUse } = useSubscriptionStore();
  const activeTrip = trips.find((t) => t.id === (activeTripId ?? groupId)) ?? null;
  const storedMessages = useMemo(() => activeTrip?.groupMessages ?? [], [activeTrip?.groupMessages]);

  const allParticipants = useMemo(() => {
    const members = activeTrip?.members ?? [];
    return [
      { id: user?.id ?? "me", name: user?.name ?? t("groupChat.you"), avatar: user?.avatar },
      ...members
        .filter((member) => member.id !== user?.id)
        .map((member) => ({ id: member.id, name: member.name, avatar: member.avatar })),
    ];
  }, [activeTrip?.members, user]);

  const {
    connected,
    typingUsers: wsTypingUsers,
    onlineUsers,
    sendMessage: wsSendMessage,
    sendTyping,
    sendStopTyping,
    addReaction: wsAddReaction,
    createPoll,
    votePoll,
    sendLocationShare,
    sendLocationOff,
  } = useGroupChat(activeTrip?.id ?? groupId, currentUserId);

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
  const locationWatchId = useRef<number | null>(null);
  const locationThrottle = useRef<number>(0);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const typingTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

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
  const hasMessages = storedMessages.length > 0;
  const isSearching = query.trim().length > 0;
  const quickMessages = t("groupChatExtra.quickMessages", { returnObjects: true });
  const quickMessageItems = Array.isArray(quickMessages) ? quickMessages as string[] : [];

  useEffect(() => {
    if (!isSearching) {
      messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
    }
  }, [isSearching, storedMessages]);

  useEffect(() => {
    if (isOpen) {
      onOpen?.();
      setTimeout(() => textareaRef.current?.focus(), 120);
    }
  }, [isOpen, onOpen]);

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
        participant.id !== currentUserId && participant.name.toLowerCase().includes(normalizedQuery)
    );
    const aiMatches = canUse("canAccessGroupChat") && (AI_GUIDE_NAME.toLowerCase().includes(normalizedQuery) || "алеса алеся алиса".includes(normalizedQuery));
    const aiEntry = aiMatches ? [{ id: AI_GUIDE_ID, name: AI_GUIDE_NAME, avatar: undefined as string | undefined }] : [];
    return [...aiEntry, ...human];
  }, [allParticipants, currentUserId, mentionQuery, canUse]);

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

  const handleSend = async (textOverride?: string) => {
    const text = (textOverride ?? input).trim();
    if (!text || isSending) return;
    if (isGuest) {
      showToast.error(t("groupChatExtra.authRequired"));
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
      const message = await wsSendMessage(text, replyTarget?.id);
      if (message?.id) {
        setDeliveredMessages((prev) => new Set(prev).add(message.id));
      }

      // AI Guide: detect @AI Гид mention in sent message
      if (AI_GUIDE_MENTION.test(text) && canUse("canAccessGroupChat") && activeTrip) {
        const question = text.replace(AI_GUIDE_MENTION, "").trim() || text;
        const aiContext = {
          tripName: activeTrip.name,
          memberCount: activeTrip.members?.length ?? 1,
          startDate: activeTrip.startDate,
          endDate: activeTrip.endDate,
          destination: activeTrip.route?.destination,
          places: activeTrip.route?.points?.map((p) => p.name).slice(0, 8),
        };
        setAiGuideTyping(true);
        fetch("/api/ai/group-chat", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ message: question, aiContext }),
        })
          .then((r) => r.json())
          .then((data) => {
            if (data.reply) {
              return api.post(`/trips/${activeTrip.id}/messages`, { text: data.reply, type: "ai" });
            }
          })
          .catch(() => {/* silent — chat already sent */})
          .finally(() => setAiGuideTyping(false));
      } else if (AI_GUIDE_MENTION.test(text) && !canUse("canAccessGroupChat")) {
        showToast.info(t("groupChatExtra.aiGuideUpgrade", "AI Guide is available on the Paid plan. Upgrade to ask questions in group chat."));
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

  const handleAddReaction = async (messageId: string, emoji: string) => {
    if (isGuest) {
      showToast.error(t("groupChatExtra.authRequired"));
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
    if (isGuest) {
      showToast.error(t("groupChatExtra.authRequired"));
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
    if (isGuest) {
      showToast.error(t("groupChatExtra.authRequired"));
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
      setShowPollComposer(false);
      setPollQuestion("");
      setPollOptions(["", ""]);
    } catch {
      showToast.error(t("groupChatExtra.pollCreateError"));
    } finally {
      setIsSubmittingPoll(false);
    }
  };

  const handleVotePoll = async (messageId: string, optionId: string) => {
    if (isGuest) {
      showToast.error(t("groupChatExtra.authRequired"));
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
    const isAI = (message.type as string) === "ai";
    const participant = isAI ? null : getUser(message.userId);
    const isOwn = !isAI && message.userId === currentUserId;
    const previousMessage = filteredMessages[index - 1];
    const showDay = !previousMessage || formatMessageDay(previousMessage.timestamp, i18n.language, t("groupChatExtra.today"), t("groupChatExtra.yesterday")) !== formatMessageDay(message.timestamp, i18n.language, t("groupChatExtra.today"), t("groupChatExtra.yesterday"));
    const replyMessage = message.replyTo ? getReplyMessage(message.replyTo) : null;
    const replyParticipant = replyMessage ? getUser(replyMessage.userId) : null;
    const participantName = isAI ? AI_GUIDE_NAME : (message.userName ?? participant?.name ?? t("groupChat.participant"));

    return (
      <div key={message.id} className={styles.messageBlock}>
        {showDay && <div className={styles.dayDivider}>{formatMessageDay(message.timestamp, i18n.language, t("groupChatExtra.today"), t("groupChatExtra.yesterday"))}</div>}
        <motion.div
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          className={cn(styles.message, isOwn && styles.own)}
        >
          {!isOwn && (
            isAI ? (
              <div className={styles.aiAvatar}>
                <Bot size={16} />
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
              <div className={cn(styles.bubble, isOwn ? styles.ownBubble : isAI ? styles.aiBubble : styles.otherBubble)}>
                {replyMessage && (
                  <button
                    type="button"
                    className={styles.replyPreview}
                    onClick={() => document.getElementById(`message-${replyMessage.id}`)?.scrollIntoView({ behavior: "smooth", block: "center" })}
                  >
                    <span className={styles.replyLine} />
                    <span className={styles.replyContent}>
                      <span className={styles.replyUser}>{replyParticipant?.name ?? replyMessage.userName ?? t("groupChat.participant")}</span>
                      <span className={styles.replyText}>{replyMessage.text}</span>
                    </span>
                  </button>
                )}
                {message.type === "poll" && message.poll ? (
                  <PollMessage
                    poll={message.poll}
                    currentUserId={currentUserId}
                    onVote={(optionId) => handleVotePoll(message.id, optionId)}
                  />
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
                        aria-label={`${t("groupChat.reaction")} ${reaction.emoji}`}
                      >
                        <span>{reaction.emoji}</span>
                        <span className={styles.reactionCount}>{reaction.userIds.length}</span>
                      </button>
                    ))}
                  </div>
                )}
                <div className={styles.bubbleMeta}>
                  <span className={styles.time} title={format(new Date(message.timestamp), "d MMMM yyyy, HH:mm", { locale: DATE_FNS_LOCALES[normalizeAppLocale(i18n.language)] })}>
                    {formatMessageTime(message.timestamp)}
                  </span>
                  {isOwn && (
                    <span className={styles.status} title={deliveredMessages.has(message.id) ? t("groupChat.delivered") : t("groupChat.sent")}>
                      {deliveredMessages.has(message.id) ? <CheckCheck size={13} /> : <Check size={13} />}
                    </span>
                  )}
                </div>
              </div>

              <div className={styles.messageActions}>
                <button
                  type="button"
                  className={styles.actionButton}
                  onClick={() => {
                    setReplyingTo(message);
                    textareaRef.current?.focus();
                  }}
                  title={t("groupChat.reply")}
                  aria-label={t("groupChat.reply")}
                >
                  <Reply size={14} />
                </button>
                <button
                  type="button"
                  className={styles.actionButton}
                  onClick={() => setShowReactionsFor((current) => (current === message.id ? null : message.id))}
                  title={t("groupChat.reaction")}
                  aria-label={t("groupChat.reaction")}
                >
                  <Smile size={14} />
                </button>

                <AnimatePresence>
                  {showReactionsFor === message.id && (
                    <motion.div
                      initial={{ opacity: 0, scale: 0.95, y: 4 }}
                      animate={{ opacity: 1, scale: 1, y: 0 }}
                      exit={{ opacity: 0, scale: 0.95, y: 4 }}
                      className={styles.reactionPicker}
                    >
                      {REACTION_EMOJIS.map((emoji) => (
                        <button
                          key={emoji}
                          type="button"
                          onClick={() => handleAddReaction(message.id, emoji)}
                          className={styles.reactionButton}
                          aria-label={`${t("groupChat.reaction")} ${emoji}`}
                        >
                          {emoji}
                        </button>
                      ))}
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
            </div>
          </div>
        </motion.div>
      </div>
    );
  };

  const renderChat = () => (
    <div className={cn(styles.panel, variant === "inline" && styles.inline, fullscreen && styles.fullscreen)} aria-label={t("groupChat.label")}>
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
                  <h2>{activeTrip?.name ?? t("groupChat.label")}</h2>
                  <p>
                    {connected
                      ? t("groupChat.onlineCount", { online: onlineCount, total: allParticipants.length })
                      : t("groupChat.realtimeLive")}
                  </p>
                </div>
              </div>
              {variant !== "inline" && (
                <div className={styles.headerActions}>
                  <button
                    type="button"
                    className={styles.closeButton}
                    onClick={() => setFullscreen((v) => !v)}
                    aria-label={fullscreen ? t("groupChatExtra.exitFullscreen", "Свернуть") : t("groupChatExtra.fullscreen", "На весь экран")}
                    title={fullscreen ? t("groupChatExtra.exitFullscreen", "Свернуть") : t("groupChatExtra.fullscreen", "На весь экран")}
                  >
                    {fullscreen ? <Minimize2 size={18} /> : <Maximize2 size={18} />}
                  </button>
                  <button type="button" onClick={onClose} className={styles.closeButton} aria-label={t("groupChat.close")} title={t("groupChat.close")}>
                    <X size={20} />
                  </button>
                </div>
              )}
            </div>

            <div className={styles.toolbar}>
              <label className={styles.searchBox}>
                <Search size={15} />
                <input
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                  placeholder={t("groupChat.searchPlaceholder")}
                  aria-label={t("groupChat.search")}
                />
                {query && (
                  <button type="button" onClick={() => setQuery("")} aria-label={t("groupChat.clearSearch")}>
                    <X size={14} />
                  </button>
                )}
              </label>
              <div className={styles.toolbarActions}>
                <button
                  type="button"
                  className={cn(styles.toolbarBtn, showPollComposer && styles.active)}
                  onClick={() => setShowPollComposer((p) => !p)}
                  title={t("groupChat.createPoll")}
                  aria-label={t("groupChat.createPoll")}
                >
                  <BarChart2 size={15} />
                </button>
                {connected && typeof navigator !== "undefined" && navigator.geolocation && (
                  <button
                    type="button"
                    className={cn(styles.toolbarBtn, isSharingLocation && styles.locationActive)}
                    onClick={handleToggleLocation}
                    title={isSharingLocation ? t("groupChat.stopLocation") : t("groupChat.shareLocation")}
                    aria-label={isSharingLocation ? t("groupChat.stopLocation") : t("groupChat.shareLocation")}
                  >
                    {isSharingLocation ? <MapPinOff size={15} /> : <MapPin size={15} />}
                  </button>
                )}
              </div>
            </div>

            <AnimatePresence>
              {showPollComposer && (
                <motion.div
                  initial={{ opacity: 0, height: 0 }}
                  animate={{ opacity: 1, height: "auto" }}
                  exit={{ opacity: 0, height: 0 }}
                  className={styles.pollComposer}
                >
                  <p className={styles.pollComposerTitle}>{t("groupChatExtra.newPoll")}</p>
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
                          aria-label={t("groupChat.deleteOption")}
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
                      <Plus size={13} /> {t("groupChatExtra.addOption", "Добавить вариант")}
                    </button>
                  )}
                  <div className={styles.pollActions}>
                    <button
                      type="button"
                      className={styles.pollCancel}
                      onClick={() => { setShowPollComposer(false); setPollQuestion(""); setPollOptions(["", ""]); }}
                    >
                      {t("settings.cancel")}
                    </button>
                    <button
                      type="button"
                      className={styles.pollSubmit}
                      onClick={handleSubmitPoll}
                      disabled={isSubmittingPoll || !pollQuestion.trim() || pollOptions.filter(Boolean).length < 2}
                    >
                      {t("groupChat.createPoll")}
                    </button>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>

            {!connected && (
              <div className={styles.connectionNotice}>
                <WifiOff size={15} />
                <span>{t("groupChatExtra.wsDisconnected")}</span>
              </div>
            )}

            <div className={styles.messages}>
              {!hasMessages && (
                <div className={styles.emptyState}>
                  <div className={styles.emptyIcon}>
                    <MessageCircle size={24} />
                  </div>
                  <h3>{t("groupChatExtra.startDiscussion")}</h3>
                  <p>{t("groupChatExtra.startDiscussionSub")}</p>
                  <div className={styles.quickMessages}>
                    {quickMessageItems.map((message) => (
                      <button key={message} type="button" onClick={() => handleSend(message)}>
                        {message}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {hasMessages && filteredMessages.length === 0 && (
                <div className={styles.emptyState}>
                  <div className={styles.emptyIcon}>
                    <Search size={24} />
                  </div>
                  <h3>{t("groupChatExtra.nothingFound")}</h3>
                  <p>{t("groupChatExtra.nothingFoundSub")}</p>
                </div>
              )}

              {filteredMessages.map(renderMessage)}

              {aiGuideTyping && !isSearching && (
                <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className={styles.typingIndicator}>
                  <div className={cn(styles.aiAvatar, styles.aiAvatarSm)}><Bot size={13} /></div>
                  <div className={styles.typingBubble}>
                    <span>{t("chat.aiGuideTyping", "AI Гид печатает")}</span>
                    <div className={styles.dots}>
                      <span className={styles.dot} />
                      <span className={styles.dot} />
                      <span className={styles.dot} />
                    </div>
                  </div>
                </motion.div>
              )}

              {wsTypingUsers.length > 0 && !isSearching && (
                <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className={styles.typingIndicator}>
                  <div className={styles.typingBubble}>
                    <span>{wsTypingUsers.map((typingUser) => typingUser.userName).join(", ")} {t("groupChatExtra.isTyping", "печатает")}</span>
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

            <div className={styles.inputArea}>
              {replyingTo && (
                <div className={styles.replyingTo}>
                  <div className={styles.replyingToContent}>
                    <Reply size={16} />
                    <div className={styles.replyingToText}>
                      <span className={styles.replyingToUser}>
                        {t("groupChat.replyTo", { name: getUser(replyingTo.userId)?.name ?? replyingTo.userName ?? t("groupChat.participant") })}
                      </span>
                      <span className={styles.replyingToMessage}>{replyingTo.text}</span>
                    </div>
                  </div>
                  <button type="button" onClick={() => setReplyingTo(null)} className={styles.cancelReply} aria-label={t("groupChat.cancelReply")}>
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
                          <div className={styles.aiAvatar}><Bot size={16} /></div>
                        ) : (
                          <Avatar src={participant.avatar} name={participant.name} size="sm" />
                        )}
                        <div className={styles.mentionInfo}>
                          <span className={cn(styles.mentionName, participant.id === AI_GUIDE_ID && styles.aiName)}>{participant.name}</span>
                          <span className={styles.mentionHandle}>
                            {participant.id === AI_GUIDE_ID ? t("chat.aiGuideHint", "Задайте вопрос AI-гиду") : `@${participant.name.toLowerCase().replace(/\s+/g, "")}`}
                          </span>
                        </div>
                      </button>
                    ))}
                  </motion.div>
                )}
              </AnimatePresence>

              {sendError && <div className={styles.sendError}>{sendError}</div>}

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
                  title={t("groupChat.mention")}
                  aria-label={t("groupChat.mention")}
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
                  placeholder={t("groupChat.messagePlaceholder")}
                  rows={1}
                  className={styles.textarea}
                />

                <div className={styles.emojiPickerWrapper}>
                  <button
                    type="button"
                    className={cn(styles.iconBtn, showEmojiPicker && styles.active)}
                    onClick={() => setShowEmojiPicker((prev) => !prev)}
                    title={t("groupChat.emoji")}
                    aria-label={t("groupChat.emoji")}
                  >
                    <Smile size={16} />
                  </button>
                  {showEmojiPicker && (
                    <div className={styles.emojiPickerPopup}>
                      <Suspense fallback={<div className={styles.emojiPickerLoading}>…</div>}>
                        <EmojiPicker
                          data={emojiData}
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
                      </Suspense>
                    </div>
                  )}
                </div>

                <button
                  type="button"
                  onClick={() => handleSend()}
                  disabled={!input.trim() || isSending}
                  className={styles.sendButton}
                  aria-label={t("groupChat.send")}
                  title={t("groupChat.send")}
                >
                  <Send size={16} />
                </button>
              </div>

              <div className={styles.inputMeta}>
                <span>
                  <Users size={13} />
                  {allParticipants.length} {t("groupChatExtra.participants", "участников")}
                </span>
                <span>{t("groupChatExtra.enterToSend", "Enter - отправить, Shift + Enter - новая строка")}</span>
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
