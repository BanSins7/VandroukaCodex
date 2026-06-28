import { HTMLAttributes, ReactNode, useEffect, useState } from "react";
import { cn } from "../../lib/utils";
import styles from "./Avatar.module.scss";

export type AvatarSize = "xs" | "sm" | "md" | "lg" | "xl";

export interface AvatarProps extends HTMLAttributes<HTMLSpanElement> {
  src?: string;
  name?: string;
  alt?: string;
  size?: AvatarSize;
  squared?: boolean;
  presence?: "online" | "offline" | null;
  className?: string;
}

function initials(name?: string) {
  if (!name) return "?";
  const parts = name.trim().split(/\s+/).slice(0, 2);
  return parts.map((p) => p[0]?.toUpperCase() ?? "").join("") || "?";
}

export function Avatar({
  src,
  name,
  alt,
  size = "md",
  squared,
  presence,
  className,
  ...rest
}: AvatarProps) {
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [src]);

  const label = alt ?? name;
  const showImage = Boolean(src) && !failed;

  return (
    <span
      className={cn(styles.avatar, styles[size], squared && styles.squared, className)}
      role={label ? "img" : undefined}
      aria-label={label}
      {...rest}
    >
      {showImage ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={src}
          alt=""
          aria-hidden
          loading="lazy"
          onError={() => setFailed(true)}
        />
      ) : (
        <span aria-hidden>{initials(name)}</span>
      )}
      {presence && (
        <span
          className={cn(
            styles.presence,
            presence === "offline" && styles.offline
          )}
          aria-label={presence}
        />
      )}
    </span>
  );
}

export interface AvatarGroupProps {
  max?: number;
  children: ReactNode[];
  size?: AvatarSize;
  className?: string;
}

export function AvatarGroup({ max = 3, children, className }: AvatarGroupProps) {
  const visible = children.slice(0, max);
  const rest = children.length - visible.length;
  return (
    <span className={cn(styles.group, className)}>
      {visible}
      {rest > 0 && <span className={styles.more}>+{rest}</span>}
    </span>
  );
}
