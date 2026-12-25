/** One entry of the group chat: a message, a system notice or a deleted message. */
import type { ReactNode } from "react";
import { AnimatePresence, motion } from "motion/react";
import { Bot, Check, CheckCheck, Info, Loader2, Pencil, Reply, Smile, Sparkles, Trash2 } from "lucide-react";
import { useTranslation } from "react-i18next";
import { ALESYA_NAME } from "../../lib/alesyaMentions";
import { normalizeAppLocale } from "../../lib/dateUtils";
import { groupLifecycleCopy } from "../../lib/groupLifecycleCopy";
import { isTripSummarySystemMessage } from "../../lib/tripSummarySystemMessage";
import { cn } from "../../lib/utils";
import type { GroupMessage } from "../../store/tripsStore";
import { PollMessage } from "../PollMessage";
import { AlesyaMessageCards } from "../trip-workspace/chat/AlesyaMessageCards";
import { TripSummarySystemCard } from "../trip-workspace/chat/TripSummarySystemCard";
import { Avatar } from "../ui";
import { ChatMarkdown } from "./ChatMarkdown";
import {
  alesyaAnswerText,
  formatFullTime,
  formatMessageDay,
  formatMessageTime,
  formatReplyPreview,
} from "./groupChatFormat";
import type { GroupChatRoom } from "./useGroupChatRoom";
import type { MessageActions } from "./useMessageActions";
import styles from "../GroupChat.module.scss";

const REACTION_EMOJIS = ["👍", "❤️", "😊", "🎉", "🔥", "👏"];

interface GroupChatMessageProps {
  room: GroupChatRoom;
  message: GroupMessage;
  previousMessage: GroupMessage | undefined;
  actions: MessageActions;
  delivered: boolean;
  onReply: (message: GroupMessage) => void;
  onAlesyaPrompt: (prompt: string) => void;
  onCardAction: (label: string) => void;
}

export function GroupChatMessage(props: GroupChatMessageProps) {
  const { t } = useTranslation();
  const { message, previousMessage, room } = props;
  const isSummary = isTripSummarySystemMessage(message);

  if (message.deleted || (message.type === "system" && !message.text && !isSummary)) {
    return (
      <div className={styles.messageBlock}>
        <DayDivider message={message} previousMessage={previousMessage} />
        <p className={styles.deletedMessage}>{t("groupChatExtra.messageDeleted")}</p>
      </div>
    );
  }
  if (message.type === "system" && !isSummary && message.text) {
    return (
      <SystemNotice {...props} sender={t("groupChatExtra.systemSender")}>
        <SystemEventText message={message} />
      </SystemNotice>
    );
  }
  if (isSummary && room.trip) {
    return (
      <SystemNotice {...props} sender={message.userName ?? t("groupChatExtra.systemSender")} showFullTime>
        <TripSummarySystemCard trip={room.trip} />
      </SystemNotice>
    );
  }
  return <PersonMessage {...props} />;
}

function DayDivider({
  message,
  previousMessage,
}: {
  message: GroupMessage;
  previousMessage: GroupMessage | undefined;
}) {
  const { t, i18n } = useTranslation();
  const dayOf = (item: GroupMessage) =>
    formatMessageDay(item.timestamp, i18n.language, t("groupChatExtra.today"), t("groupChatExtra.yesterday"));
  const day = dayOf(message);
  if (previousMessage && dayOf(previousMessage) === day) return null;
  return <div className={styles.dayDivider}>{day}</div>;
}

function SystemEventText({ message }: { message: GroupMessage }) {
  const { t } = useTranslation();
  const event = message.attachments?.find((attachment) => attachment.type === "system-event");
  if (event?.type !== "system-event") return <span>{message.text}</span>;
  return (
    <span>
      {event.event === "member-left"
        ? t("groupChatExtra.memberLeftSystem", { name: event.actorName })
        : t("groupChatExtra.memberRemovedSystem", { name: event.actorName })}
    </span>
  );
}

function SystemNotice({
  message,
  previousMessage,
  sender,
  showFullTime = false,
  children,
}: GroupChatMessageProps & {
  sender: string;
  showFullTime?: boolean;
  children: ReactNode;
}) {
  const { i18n } = useTranslation();
  return (
    <div className={cn(styles.messageBlock, styles.messageBlockOther, styles.messageBlockSummary)}>
      <DayDivider message={message} previousMessage={previousMessage} />
      <div className={styles.message}>
        <div className={styles.systemAvatar} aria-hidden>
          <Info size={16} />
        </div>
        <div className={styles.messageContent}>
          <span className={styles.userName}>{sender}</span>
          <div className={styles.messageWrapper}>
            <div className={cn(styles.bubble, styles.otherBubble, styles.systemSummaryBubble)}>{children}</div>
            <div className={styles.messageFooter}>
              <span
                className={styles.time}
                title={showFullTime ? formatFullTime(message.timestamp, i18n.language) : undefined}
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

function MentionedText({ text }: { text: string }) {
  return text.split(/(@[\p{L}\p{N}_-]+)/gu).map((part, index) =>
    part.startsWith("@") ? (
      <span key={`${part}-${index}`} className={styles.mention}>
        {part}
      </span>
    ) : (
      part
    ),
  );
}

function MessageButtons({
  message,
  isOwn,
  canDelete,
  actions,
  onReply,
}: {
  message: GroupMessage;
  isOwn: boolean;
  canDelete: boolean;
  actions: MessageActions;
  onReply: () => void;
}) {
  const { t } = useTranslation();
  const isEditing = actions.editing.message?.id === message.id;
  return (
    <div className={styles.messageActions}>
      {!isEditing && (
        <>
          <button
            type="button"
            className={styles.actionButton}
            onClick={onReply}
            title={t("groupChatExtra.reply")}
            aria-label={t("groupChatExtra.reply")}
          >
            <Reply size={14} />
          </button>
          {isOwn && message.type === "user" && (
            <button
              type="button"
              className={styles.actionButton}
              onClick={() => actions.editing.start(message)}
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
              onClick={() => void actions.remove(message)}
              disabled={actions.deletingId === message.id}
              title={t("groupChatExtra.delete")}
              aria-label={t("groupChatExtra.delete")}
            >
              {actions.deletingId === message.id ? <Loader2 size={14} className={styles.spin} /> : <Trash2 size={14} />}
            </button>
          )}
          <button
            type="button"
            className={styles.actionButton}
            onClick={() => actions.toggleReactions(message.id)}
            title={t("groupChatExtra.reaction")}
            aria-label={t("groupChatExtra.reaction")}
          >
            <Smile size={14} />
          </button>
        </>
      )}
    </div>
  );
}

function PersonMessage({
  room,
  message,
  previousMessage,
  actions,
  delivered,
  onReply,
  onAlesyaPrompt,
  onCardAction,
}: GroupChatMessageProps) {
  const { t, i18n } = useTranslation();
  const { currentUserId, alesyaBranding, participantById, messages } = room;
  const { onlineUsers } = room.connection;
  const { editing } = actions;
  const groupCopy = groupLifecycleCopy(normalizeAppLocale(i18n.language));
  const isAI = (message.type as string) === "ai";
  const participant = isAI ? null : participantById.get(message.userId);
  const isOwn = !isAI && message.userId === currentUserId;
  const replyMessage = message.replyTo ? messages.find((item) => item.id === message.replyTo) : null;
  const replyParticipant = replyMessage ? participantById.get(replyMessage.userId) : null;
  const participantName = isAI
    ? ALESYA_NAME
    : (message.userName ?? participant?.name ?? t("groupChatExtra.participant"));
  const isEditing = editing.message?.id === message.id;
  const buttons = (
    <MessageButtons
      message={message}
      isOwn={isOwn}
      canDelete={isOwn || room.isOrganizer}
      actions={actions}
      onReply={() => onReply(message)}
    />
  );

  return (
    <div className={cn(styles.messageBlock, isOwn ? styles.messageBlockOwn : styles.messageBlockOther)}>
      <DayDivider message={message} previousMessage={previousMessage} />
      <div className={cn(styles.message, isOwn && styles.own)}>
        {!isOwn &&
          (isAI ? (
            <div className={styles.aiAvatar}>{alesyaBranding ? <Sparkles size={16} /> : <Bot size={16} />}</div>
          ) : (
            <Avatar
              src={message.userAvatar ?? participant?.avatar}
              name={participantName}
              size="sm"
              presence={onlineUsers.some((onlineUser) => onlineUser.userId === message.userId) ? "online" : null}
              className={styles.avatar}
            />
          ))}
        <div className={cn(styles.messageContent, isOwn && styles.own)}>
          {!isOwn && (
            <span className={cn(styles.userName, isAI && styles.aiName)}>
              {participantName}
              {message.authorRole === "curator" ? ` · ${groupCopy.curator}` : ""}
            </span>
          )}

          <div className={styles.messageWrapper}>
            <div className={styles.bubbleRow}>
              {isOwn && buttons}

              <div
                className={cn(styles.bubble, isOwn ? styles.ownBubble : isAI ? styles.aiBubble : styles.otherBubble)}
              >
                {replyMessage && (
                  <button
                    type="button"
                    className={styles.replyPreview}
                    onClick={() =>
                      document
                        .getElementById(`message-${replyMessage.id}`)
                        ?.scrollIntoView({ behavior: "smooth", block: "center" })
                    }
                  >
                    <span className={styles.replyLine} />
                    <span className={styles.replyContent}>
                      <span className={styles.replyUser}>
                        {replyParticipant?.name ?? replyMessage.userName ?? t("groupChatExtra.participant")}
                      </span>
                      <span className={styles.replyText}>{formatReplyPreview(replyMessage.text)}</span>
                    </span>
                  </button>
                )}
                {message.type === "poll" && message.poll ? (
                  <PollMessage
                    poll={message.poll}
                    currentUserId={currentUserId}
                    variant={isOwn ? "own" : "other"}
                    onVote={(optionId) => actions.vote(message.id, optionId)}
                  />
                ) : isEditing ? (
                  <div className={styles.editForm}>
                    <textarea
                      className={styles.editInput}
                      value={editing.draft}
                      onChange={(e) => editing.setDraft(e.target.value)}
                      rows={2}
                      maxLength={4000}
                    />
                    <div className={styles.editActions}>
                      <button type="button" className={styles.editCancel} onClick={editing.cancel}>
                        {t("common.cancel")}
                      </button>
                      <button
                        type="button"
                        className={styles.editSave}
                        onClick={() => void editing.save()}
                        disabled={editing.saving || !editing.draft.trim()}
                      >
                        {editing.saving ? <Loader2 size={14} className={styles.spin} /> : t("common.save")}
                      </button>
                    </div>
                  </div>
                ) : isAI ? (
                  <div id={`message-${message.id}`} className={styles.aiMarkdown}>
                    <ChatMarkdown>{alesyaAnswerText(message.text) ?? t("onboarding.alesyaError")}</ChatMarkdown>
                  </div>
                ) : (
                  <span id={`message-${message.id}`}>
                    <MentionedText text={message.text} />
                  </span>
                )}
                {message.reactions && message.reactions.length > 0 && (
                  <div className={styles.reactions}>
                    {message.reactions.map((reaction) => (
                      <button
                        key={reaction.emoji}
                        type="button"
                        className={cn(styles.reactionBadge, reaction.userIds.includes(currentUserId) && styles.active)}
                        onClick={() => actions.react(message.id, reaction.emoji)}
                        aria-label={t("groupChat.reactionLabel", { emoji: reaction.emoji })}
                      >
                        <span>{reaction.emoji}</span>
                        <span className={styles.reactionCount}>{reaction.userIds.length}</span>
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {!isOwn && buttons}
            </div>

            <AnimatePresence>
              {actions.reactionsFor === message.id && (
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
                      onClick={() => actions.react(message.id, emoji)}
                      className={styles.reactionButton}
                      aria-label={t("groupChat.addReactionLabel", { emoji })}
                    >
                      {emoji}
                    </button>
                  ))}
                </motion.div>
              )}
            </AnimatePresence>

            <div className={styles.messageFooter}>
              <span className={styles.time} title={formatFullTime(message.timestamp, i18n.language)}>
                {formatMessageTime(message.timestamp)}
                {message.editedAt && <span className={styles.editedLabel}>{t("groupChatExtra.edited")}</span>}
              </span>
              {isOwn && (
                <span
                  className={styles.status}
                  title={delivered ? t("groupChatExtra.delivered") : t("groupChatExtra.sent")}
                >
                  {delivered ? <CheckCheck size={13} /> : <Check size={13} />}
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
      {message.attachments && message.attachments.length > 0 && (
        <div className={cn(styles.messageAttachmentsRow, isOwn && styles.messageAttachmentsOwn)}>
          {!isOwn && <div className={styles.messageAttachmentsGutter} aria-hidden />}
          <AlesyaMessageCards
            attachments={message.attachments}
            className={styles.messageAttachments}
            onPrompt={room.canTriggerAlesya ? onAlesyaPrompt : undefined}
            onAction={onCardAction}
          />
        </div>
      )}
    </div>
  );
}
