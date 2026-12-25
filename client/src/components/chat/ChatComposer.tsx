import { useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { AtSign, Bot, Reply, Send, Smile, Sparkles, Users, X } from "lucide-react";
import { useTranslation } from "react-i18next";
import { ALESYA_ID } from "../../lib/alesyaMentions";
import { normalizeAppLocale } from "../../lib/dateUtils";
import { cn } from "../../lib/utils";
import { EmojiPickerClient } from "../EmojiPickerClient";
import { Avatar } from "../ui";
import { formatReplyPreview } from "./groupChatFormat";
import type { ChatComposerState } from "./useChatComposer";
import type { GroupChatRoom } from "./useGroupChatRoom";
import styles from "../GroupChat.module.scss";

export function ChatComposer({ room, composer }: { room: GroupChatRoom; composer: ChatComposerState }) {
  const { t, i18n } = useTranslation();
  const { alesyaBranding, participants, participantById } = room;
  const { mentions } = composer;
  const [showEmojiPicker, setShowEmojiPicker] = useState(false);

  return (
    <div className={styles.inputArea}>
      {composer.replyingTo && (
        <div className={styles.replyingTo}>
          <div className={styles.replyingToContent}>
            <Reply size={16} />
            <div className={styles.replyingToText}>
              <span className={styles.replyingToUser}>
                {t("groupChatExtra.replyTo", {
                  name:
                    participantById.get(composer.replyingTo.userId)?.name ??
                    composer.replyingTo.userName ??
                    t("groupChatExtra.participantGenitive"),
                })}
              </span>
              <span className={styles.replyingToMessage}>{formatReplyPreview(composer.replyingTo.text)}</span>
            </div>
          </div>
          <button
            type="button"
            onClick={composer.cancelReply}
            className={styles.cancelReply}
            aria-label={t("groupChatExtra.cancelReply")}
          >
            <X size={16} />
          </button>
        </div>
      )}

      <AnimatePresence>
        {mentions.active && mentions.suggestions.length > 0 && (
          <motion.div
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 8 }}
            transition={{ duration: 0.15 }}
            className={styles.mentionMenu}
          >
            {mentions.suggestions.map((participant) => (
              <button
                key={participant.id}
                type="button"
                className={styles.mentionItem}
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => mentions.select(participant.name)}
              >
                {participant.id === ALESYA_ID ? (
                  <div className={styles.aiAvatar}>{alesyaBranding ? <Sparkles size={16} /> : <Bot size={16} />}</div>
                ) : (
                  <Avatar src={participant.avatar} name={participant.name} size="sm" />
                )}
                <div className={styles.mentionInfo}>
                  <span className={cn(styles.mentionName, participant.id === ALESYA_ID && styles.aiName)}>
                    {participant.name}
                  </span>
                  <span className={styles.mentionHandle}>
                    {participant.id === ALESYA_ID
                      ? t("chat.aiGuideHint")
                      : `@${participant.name.toLowerCase().replace(/\s+/g, "")}`}
                  </span>
                </div>
              </button>
            ))}
          </motion.div>
        )}
      </AnimatePresence>

      {composer.sendError && <div className={styles.sendError}>{composer.sendError}</div>}

      <div className={styles.inputWrapper}>
        <button
          type="button"
          className={cn(styles.mentionButton, mentions.active && styles.active)}
          onClick={mentions.start}
          title={t("groupChatExtra.mentionParticipant")}
          aria-label={t("groupChatExtra.mentionParticipant")}
        >
          <AtSign size={16} />
        </button>

        <textarea
          ref={composer.textareaRef}
          value={composer.input}
          onChange={(event) => composer.changeInput(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Escape" && mentions.active) {
              mentions.cancel();
              return;
            }
            if (event.key === "Enter" && !event.shiftKey) {
              event.preventDefault();
              composer.send();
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
                  composer.insertAtCursor(emoji.native);
                  setShowEmojiPicker(false);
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
          onClick={() => composer.send()}
          disabled={!composer.input.trim() || composer.sending}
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
          {t("groupChatExtra.participantCount", { count: participants.length })}
        </span>
        <span>{t("groupChatExtra.inputHint")}</span>
      </div>
    </div>
  );
}
