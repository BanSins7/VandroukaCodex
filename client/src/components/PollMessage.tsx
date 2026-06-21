"use client";

import { cn } from "../lib/utils";
import { Check } from "lucide-react";
import type { Poll } from "../store/tripsStore";
import { useTranslation } from "react-i18next";
import styles from "./PollMessage.module.scss";

interface Props {
  poll: Poll;
  currentUserId: string;
  onVote: (optionId: string) => void;
}

export function PollMessage({ poll, currentUserId, onVote }: Props) {
  const { t } = useTranslation();
  const totalVotes = poll.options.reduce((sum, o) => sum + o.voterIds.length, 0);
  const userVotedFor = poll.options.find((o) => o.voterIds.includes(currentUserId))?.id ?? null;

  return (
    <div className={styles.root}>
      <p className={styles.question}>{poll.question}</p>
      <div className={styles.options}>
        {poll.options.map((opt) => {
          const pct = totalVotes > 0 ? Math.round((opt.voterIds.length / totalVotes) * 100) : 0;
          const isVoted = opt.id === userVotedFor;

          return (
            <button
              key={opt.id}
              type="button"
              className={cn(styles.option, isVoted && styles.voted, isVoted && styles.selected)}
              onClick={() => onVote(opt.id)}
            >
              <div className={styles.optionBar} style={{ width: `${pct}%` }} />
              <span className={styles.optionText}>{opt.text}</span>
              <span className={styles.optionPct}>{pct}%</span>
              {isVoted && (
                <span className={styles.selectedCheck}><Check size={12} /></span>
              )}
            </button>
          );
        })}
      </div>
      <p className={styles.meta}>{totalVotes} {getVoteWord(totalVotes, t)}</p>
    </div>
  );
}

function getVoteWord(n: number, t: (key: string, fallback: string) => string) {
  const forms = t("groupChatExtra.voteForms", "голос/голоса/голосов");
  const parts = forms.split("/");
  if (n % 10 === 1 && n % 100 !== 11) return parts[0];
  if (n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 10 || n % 100 >= 20)) return parts[1];
  return parts[2];
}
