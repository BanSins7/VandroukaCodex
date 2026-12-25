import { useState } from "react";
import { Plus, X } from "lucide-react";
import { useTranslation } from "react-i18next";
import modalStyles from "@/components/ui/Modal.module.scss";
import { showToast } from "../../lib/toast";
import { Modal } from "../ui";
import type { GroupChatRoom } from "./useGroupChatRoom";
import styles from "../GroupChat.module.scss";

export function PollComposer({ room, open, onClose }: { room: GroupChatRoom; open: boolean; onClose: () => void }) {
  const { t } = useTranslation();
  const { trip, connection } = room;
  const [pollQuestion, setPollQuestion] = useState("");
  const [pollOptions, setPollOptions] = useState(["", ""]);
  const [isSubmittingPoll, setIsSubmittingPoll] = useState(false);

  const handleSubmitPoll = async () => {
    const question = pollQuestion.trim();
    const options = pollOptions.map((o) => o.trim()).filter(Boolean);
    if (room.guestIsBlocked()) return;
    if (!trip) {
      showToast.error(t("groupChatExtra.noActiveTrip"));
      return;
    }
    if (!question || options.length < 2) {
      showToast.error(t("groupChatExtra.pollValidationError"));
      return;
    }
    setIsSubmittingPoll(true);
    try {
      await connection.createPoll(question, options);
      resetPollComposer();
    } catch {
      showToast.error(t("groupChatExtra.pollCreateError"));
    } finally {
      setIsSubmittingPoll(false);
    }
  };

  const resetPollComposer = () => {
    onClose();
    setPollQuestion("");
    setPollOptions(["", ""]);
  };

  return (
    <Modal
      open={open}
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
          <button type="button" className={styles.pollAddOption} onClick={() => setPollOptions([...pollOptions, ""])}>
            <Plus size={13} /> {t("groupChatExtra.addOption")}
          </button>
        )}
      </div>
    </Modal>
  );
}
