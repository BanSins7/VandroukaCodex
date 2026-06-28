"use client";

import { Check } from "lucide-react";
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
  const totalVotes = poll.options.reduce((sum, o) => sum + o.voterIds.length, 0);
  const userVotedFor = poll.options.find((o) => o.voterIds.includes(currentUserId))?.id ?? null;
  const showResults = totalVotes > 0;

  return (
    <div className={cn(styles.root, variant === "own" ? styles.own : styles.other)}>
      <p className={styles.question}>{poll.question}</p>
      <div className={styles.options}>
        {poll.options.map((opt) => {
          const pct = totalVotes > 0 ? Math.round((opt.voterIds.length / totalVotes) * 100) : 0;
          const isVoted = opt.id === userVotedFor;

          return (
            <button
              key={opt.id}
              type="button"
              className={cn(styles.option, isVoted && styles.voted, showResults && styles.withResults)}
              onClick={() => onVote(opt.id)}
            >
              {showResults && (
                <div className={styles.optionBar} style={{ width: `${pct}%` }} aria-hidden />
              )}
              <span className={styles.optionText}>{opt.text}</span>
              {isVoted && (
                <Check size={14} className={styles.optionCheck} aria-hidden />
              )}
              {showResults && (
                <span className={styles.optionPct}>{pct}%</span>
              )}
            </button>
          );
        })}
      </div>
      <p className={styles.meta}>{totalVotes} {getVoteWord(totalVotes)}</p>
    </div>
  );
}

function getVoteWord(n: number) {
  if (n % 10 === 1 && n % 100 !== 11) return "голос";
  if (n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 10 || n % 100 >= 20)) return "голоса";
  return "голосов";
}
