"use client";

import { ImgHTMLAttributes, ReactNode, useEffect, useState } from "react";
import { ImageIcon, User } from "lucide-react";
import { cn } from "@/lib/utils";
import styles from "./SafeImage.module.scss";

export type SafeImageVariant = "avatar" | "content";

export function getInitials(name?: string): string {
  if (!name) return "";
  const parts = name.trim().split(/\s+/).slice(0, 2);
  return parts.map((p) => p[0]?.toUpperCase() ?? "").join("");
}

export interface SafeImageProps extends Omit<ImgHTMLAttributes<HTMLImageElement>, "src" | "alt"> {
  src?: string | null;
  alt?: string;
  variant?: SafeImageVariant;
  /** Used for avatar initials when the image fails or is missing. */
  name?: string;
  fallback?: ReactNode;
  fallbackClassName?: string;
  iconSize?: number;
  /** Fill the parent container (position absolute, inset 0). */
  fill?: boolean;
}

export function SafeImage({
  src,
  alt,
  variant = "content",
  name,
  fallback,
  fallbackClassName,
  className,
  iconSize,
  fill,
  ...imgProps
}: SafeImageProps) {
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [src]);

  const showFallback = !src || failed;
  const label = alt ?? name;

  if (showFallback) {
    if (fallback) {
      return (
        <span
          className={cn(fill && styles.fill, fallbackClassName, className)}
          role={label ? "img" : undefined}
          aria-label={label}
        >
          {fallback}
        </span>
      );
    }

    const initials = getInitials(name);
    const resolvedIconSize =
      iconSize ?? (variant === "avatar" ? 16 : 24);

    return (
      <span
        className={cn(
          styles.fallback,
          variant === "avatar" ? styles.avatarFallback : styles.contentFallback,
          fill && styles.fill,
          fallbackClassName,
          className
        )}
        role={label ? "img" : undefined}
        aria-label={label}
        aria-hidden={!label || undefined}
      >
        {variant === "avatar" ? (
          initials ? (
            <span aria-hidden>{initials}</span>
          ) : (
            <User size={resolvedIconSize} aria-hidden />
          )
        ) : (
          <ImageIcon size={resolvedIconSize} aria-hidden />
        )}
      </span>
    );
  }

  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={src}
      alt=""
      aria-label={label}
      className={cn(fill && styles.fillImg, className)}
      {...imgProps}
      onError={(event) => {
        imgProps.onError?.(event);
        setFailed(true);
      }}
    />
  );
}
