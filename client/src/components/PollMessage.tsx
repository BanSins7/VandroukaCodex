"use client";

import { Check } from "lucide-react";
import { useTranslation } from "react-i18next";
import { cn } from "../lib/utils";
import type { Poll } from "../store/tripsStore";
import styles from "./PollMessage.module.scss";

interface Props {
  poll: Poll;
  currentUserId: string;
  variant?: "own" | "other";
  onVote: (optionId: string) => void;
}

export function PollMessage({ poll, currentUserId, variant = "other", onVote }: Props) {
  const { t, i18n } = useTranslation();
  const totalVotes = poll.options.reduce((sum, option) => sum + option.voterIds.length, 0);
  const userVotedFor = poll.options.find((option) => option.voterIds.includes(currentUserId))?.id ?? null;
  const showResults = totalVotes > 0;
  const votePlural = new Intl.PluralRules(i18n.language).select(totalVotes);

  return (
    <div className={cn(styles.root, variant === "own" ? styles.own : styles.other)}>
      <p className={styles.question}>{poll.question}</p>
      <div className={styles.options}>
        {poll.options.map((option) => {
          const pct = totalVotes > 0 ? Math.round((option.voterIds.length / totalVotes) * 100) : 0;
          const isVoted = option.id === userVotedFor;

          return (
            <button
              key={option.id}
              type="button"
              className={cn(styles.option, isVoted && styles.voted, showResults && styles.withResults)}
              onClick={() => onVote(option.id)}
            >
              {showResults && <div className={styles.optionBar} style={{ width: `${pct}%` }} aria-hidden />}
              <span className={styles.optionText}>{option.text}</span>
              {isVoted && <Check size={14} className={styles.optionCheck} aria-hidden />}
              {showResults && <span className={styles.optionPct}>{pct}%</span>}
            </button>
          );
        })}
      </div>
      <p className={styles.meta}>{t(`poll.votes.${votePlural}`, { count: totalVotes })}</p>
    </div>
  );
}
