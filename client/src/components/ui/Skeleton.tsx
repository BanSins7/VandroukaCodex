import { HTMLAttributes, CSSProperties, type JSX } from "react";
import { cn } from "../../lib/utils";
import styles from "./Skeleton.module.scss";

export interface SkeletonProps extends HTMLAttributes<HTMLDivElement> {
  variant?: "line" | "text" | "circle" | "block";
  width?: string | number;
  height?: string | number;
}

export function Skeleton({
  variant = "block",
  width,
  height,
  className,
  style,
  ...rest
}: SkeletonProps) {
  const s: CSSProperties = { ...style };
  if (width !== undefined) s.width = typeof width === "number" ? `${width}px` : width;
  if (height !== undefined) s.height = typeof height === "number" ? `${height}px` : height;

  return (
    <div
      aria-hidden
      className={cn(styles.skeleton, styles[variant], className)}
      style={s}
      {...rest}
    />
  );
}
