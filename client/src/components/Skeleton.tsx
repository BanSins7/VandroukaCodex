import { motion } from "motion/react";
import { cn } from "../lib/utils";
import styles from "./Skeleton.module.scss";

interface SkeletonProps {
  className?: string;
  variant?: "text" | "circular" | "rectangular";
  width?: string | number;
  height?: string | number;
}

export function Skeleton({ className, variant = "rectangular", width, height }: SkeletonProps) {
  const style = {
    width: width || "100%",
    height: height || (variant === "text" ? "1rem" : "100%"),
  };

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      className={cn(
        styles.skeleton,
        variant === "text" && styles.text,
        variant === "circular" && styles.circular,
        variant === "rectangular" && styles.rectangular,
        className
      )}
      style={style}
    />
  );
}

export function SkeletonCard() {
  return (
    <div className={cn("glass-card", styles.skeletonCard)}>
      <Skeleton height={160} className={styles.cardImage} />
      <div className={styles.cardContent}>
        <Skeleton height={24} width="70%" />
        <Skeleton height={16} width="50%" />
        <div className={styles.cardFooter}>
          <Skeleton height={20} width={80} />
          <Skeleton height={32} width={100} className={styles.cardButton} />
        </div>
      </div>
    </div>
  );
}

export function SkeletonActivityCard() {
  return (
    <div className={cn("glass-card", styles.activityCard)}>
      <Skeleton height={200} className={styles.activityImage} />
      <div className={styles.activityContent}>
        <div className={styles.activityHeader}>
          <Skeleton height={20} width="60%" />
          <Skeleton height={16} width={40} />
        </div>
        <Skeleton height={14} width="90%" />
        <Skeleton height={14} width="70%" />
        <div className={styles.activityFooter}>
          <Skeleton height={24} width={80} className={styles.activityBadge} />
          <Skeleton height={20} width={60} />
        </div>
      </div>
    </div>
  );
}

export function SkeletonMessage() {
  return (
    <div className={styles.message}>
      <Skeleton variant="circular" width={32} height={32} />
      <div className={styles.messageContent}>
        <Skeleton height={12} width={80} />
        <Skeleton height={40} width="70%" className={styles.messageBubble} />
      </div>
    </div>
  );
}

export function SkeletonTable() {
  return (
    <div className={styles.table}>
      {[...Array(5)].map((_, i) => (
        <div key={i} className={styles.tableRow}>
          <Skeleton width={40} height={40} className={styles.tableIcon} />
          <div className={styles.tableRowContent}>
            <Skeleton height={16} width="60%" />
            <Skeleton height={12} width="40%" />
          </div>
          <Skeleton height={20} width={80} />
        </div>
      ))}
    </div>
  );
}
