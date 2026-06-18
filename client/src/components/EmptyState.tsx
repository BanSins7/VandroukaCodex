import { motion } from "motion/react";
import { LucideIcon } from "lucide-react";
import { Button } from "./UILegacy";
import styles from "./EmptyState.module.scss";

interface EmptyStateProps {
  icon: LucideIcon;
  title: string;
  description: string;
  actionLabel?: string;
  onAction?: () => void;
  illustration?: string;
}

export function EmptyState({
  icon: Icon,
  title,
  description,
  actionLabel,
  onAction,
  illustration,
}: EmptyStateProps) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      className={styles.container}
    >
      {illustration ? (
        <motion.div
          initial={{ scale: 0.8 }}
          animate={{ scale: 1 }}
          transition={{ type: "spring", stiffness: 200 }}
          className={styles.illustration}
        >
          <img src={illustration} alt={title} />
        </motion.div>
      ) : (
        <motion.div
          initial={{ scale: 0 }}
          animate={{ scale: 1 }}
          transition={{ type: "spring", stiffness: 200, delay: 0.1 }}
          className={styles.iconWrapper}
        >
          <Icon size={48} />
        </motion.div>
      )}

      <motion.h3
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.2 }}
        className={styles.title}
      >
        {title}
      </motion.h3>

      <motion.p
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.3 }}
        className={styles.description}
      >
        {description}
      </motion.p>

      {actionLabel && onAction && (
        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.4 }}
        >
          <Button onClick={onAction} className={styles.action}>
            {actionLabel}
          </Button>
        </motion.div>
      )}
    </motion.div>
  );
}

// Animated SVG illustrations
export function EmptyIllustration({ type }: { type: "travel" | "map" | "chat" | "activities" }) {
  const illustrations = {
    travel: (
      <svg viewBox="0 0 200 200" className={styles.svg}>
        <motion.circle
          cx="100"
          cy="100"
          r="80"
          fill="none"
          stroke="#4A90E2"
          strokeWidth="2"
          strokeDasharray="10 5"
          initial={{ pathLength: 0 }}
          animate={{ pathLength: 1, rotate: 360 }}
          transition={{ duration: 2, repeat: Infinity, ease: "linear" }}
        />
        <motion.path
          d="M100 40 L120 80 L160 80 L130 105 L145 145 L100 120 L55 145 L70 105 L40 80 L80 80 Z"
          fill="#50C878"
          initial={{ scale: 0 }}
          animate={{ scale: [0, 1.1, 1] }}
          transition={{ duration: 0.6, delay: 0.3 }}
        />
      </svg>
    ),
    map: (
      <svg viewBox="0 0 200 200" className={styles.svg}>
        <motion.rect
          x="40"
          y="40"
          width="120"
          height="120"
          rx="10"
          fill="none"
          stroke="#4A90E2"
          strokeWidth="2"
          initial={{ pathLength: 0 }}
          animate={{ pathLength: 1 }}
          transition={{ duration: 1 }}
        />
        <motion.circle
          cx="100"
          cy="100"
          r="15"
          fill="#FF6B6B"
          initial={{ scale: 0, y: -50 }}
          animate={{ scale: 1, y: 0 }}
          transition={{ type: "spring", stiffness: 200, delay: 0.5 }}
        />
        <motion.path
          d="M100 115 Q100 130 100 140"
          stroke="#FF6B6B"
          strokeWidth="3"
          fill="none"
          initial={{ pathLength: 0 }}
          animate={{ pathLength: 1 }}
          transition={{ duration: 0.3, delay: 0.7 }}
        />
      </svg>
    ),
    chat: (
      <svg viewBox="0 0 200 200" className={styles.svg}>
        <motion.rect
          x="40"
          y="60"
          width="100"
          height="70"
          rx="15"
          fill="#4A90E2"
          opacity="0.2"
          initial={{ x: -100 }}
          animate={{ x: 40 }}
          transition={{ duration: 0.5 }}
        />
        <motion.rect
          x="60"
          y="90"
          width="100"
          height="70"
          rx="15"
          fill="#50C878"
          opacity="0.3"
          initial={{ x: 300 }}
          animate={{ x: 60 }}
          transition={{ duration: 0.5, delay: 0.2 }}
        />
        <motion.circle
          cx="90"
          cy="125"
          r="3"
          fill="#2C3E50"
          animate={{ scale: [1, 1.5, 1] }}
          transition={{ duration: 1, repeat: Infinity, delay: 0.5 }}
        />
        <motion.circle
          cx="105"
          cy="125"
          r="3"
          fill="#2C3E50"
          animate={{ scale: [1, 1.5, 1] }}
          transition={{ duration: 1, repeat: Infinity, delay: 0.7 }}
        />
        <motion.circle
          cx="120"
          cy="125"
          r="3"
          fill="#2C3E50"
          animate={{ scale: [1, 1.5, 1] }}
          transition={{ duration: 1, repeat: Infinity, delay: 0.9 }}
        />
      </svg>
    ),
    activities: (
      <svg viewBox="0 0 200 200" className={styles.svg}>
        {[0, 1, 2].map((i) => (
          <motion.rect
            key={i}
            x={40 + i * 45}
            y="60"
            width="35"
            height="80"
            rx="8"
            fill={["#4A90E2", "#50C878", "#6C63FF"][i]}
            opacity="0.3"
            initial={{ y: 200 }}
            animate={{ y: 60 }}
            transition={{ duration: 0.5, delay: i * 0.1 }}
          />
        ))}
        <motion.path
          d="M40 140 L75 120 L110 130 L145 110 L180 125"
          stroke="#F5A623"
          strokeWidth="3"
          fill="none"
          initial={{ pathLength: 0 }}
          animate={{ pathLength: 1 }}
          transition={{ duration: 1, delay: 0.5 }}
        />
      </svg>
    ),
  };

  return (
    <div className={styles.illustrationWrapper}>
      {illustrations[type]}
    </div>
  );
}
