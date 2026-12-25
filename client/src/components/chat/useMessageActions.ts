/** What a visitor can do with one message: react, vote, edit and delete. */
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { showToast } from "../../lib/toast";
import { useTripsStore, type GroupMessage } from "../../store/tripsStore";
import type { GroupChatRoom } from "./useGroupChatRoom";

export function useMessageActions(room: GroupChatRoom) {
  const { t } = useTranslation();
  const { trip, messages, currentUserId, localOnly, connection } = room;
  const updateGroupMessage = useTripsStore((state) => state.updateGroupMessage);
  const [showReactionsFor, setShowReactionsFor] = useState<string | null>(null);
  const [editingMessage, setEditingMessage] = useState<GroupMessage | null>(null);
  const [editDraft, setEditDraft] = useState("");
  const [isSavingEdit, setIsSavingEdit] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const handleAddReaction = async (messageId: string, emoji: string) => {
    if (room.guestIsBlocked()) return;
    if (localOnly && trip) {
      const message = messages.find((m) => m.id === messageId);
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
      updateGroupMessage(trip.id, messageId, { reactions: reactions.filter((r) => r.userIds.length > 0) });
      setShowReactionsFor(null);
      return;
    }
    try {
      await connection.addReaction(messageId, emoji);
      setShowReactionsFor(null);
    } catch {
      showToast.error(t("groupChatExtra.reactionError"));
    }
  };

  const handleVotePoll = async (messageId: string, optionId: string) => {
    if (room.guestIsBlocked()) return;
    if (localOnly && trip) {
      const message = messages.find((m) => m.id === messageId);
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
      updateGroupMessage(trip.id, messageId, { poll });
      return;
    }
    try {
      await connection.votePoll(messageId, optionId);
    } catch {
      showToast.error(t("groupChatExtra.voteError"));
    }
  };

  const handleDeleteMessage = async (message: GroupMessage) => {
    if (!trip || deletingId) return;
    if (room.guestIsBlocked()) return;
    setDeletingId(message.id);
    try {
      if (localOnly) {
        updateGroupMessage(trip.id, message.id, { text: "", type: "system", deleted: true });
      } else {
        await connection.deleteMessage(message.id);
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
  };

  const cancelEditMessage = () => {
    setEditingMessage(null);
    setEditDraft("");
  };

  const handleSaveEdit = async () => {
    if (!trip || !editingMessage || isSavingEdit) return;
    const text = editDraft.trim();
    if (!text) return;
    setIsSavingEdit(true);
    try {
      if (localOnly) {
        updateGroupMessage(trip.id, editingMessage.id, {
          text,
          editedAt: new Date().toISOString(),
        });
      } else {
        await connection.editMessage(editingMessage.id, text);
      }
      cancelEditMessage();
    } catch {
      showToast.error(t("groupChatExtra.editError"));
    } finally {
      setIsSavingEdit(false);
    }
  };

  return {
    reactionsFor: showReactionsFor,
    toggleReactions: (messageId: string) =>
      setShowReactionsFor((current) => (current === messageId ? null : messageId)),
    react: handleAddReaction,
    vote: handleVotePoll,
    remove: handleDeleteMessage,
    deletingId,
    editing: {
      message: editingMessage,
      start: startEditMessage,
      cancel: cancelEditMessage,
      draft: editDraft,
      setDraft: setEditDraft,
      save: handleSaveEdit,
      saving: isSavingEdit,
    },
  };
}

export type MessageActions = ReturnType<typeof useMessageActions>;
