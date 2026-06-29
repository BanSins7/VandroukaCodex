import { HTMLAttributes } from "react";
import { cn } from "../../lib/utils";
import styles from "./Divider.module.scss";

export interface DividerProps extends HTMLAttributes<HTMLDivElement> {
  label?: string;
  orientation?: "horizontal" | "vertical";
}

export function Divider({ label, orientation = "horizontal", className, ...rest }: DividerProps) {
  if (orientation === "vertical") {
    return <div className={cn(styles.vertical, className)} role="separator" {...rest} />;
  }

  if (label) {
    return (
      <div className={cn(styles.withLabel, className)} role="separator" {...rest}>
        <span className={styles.line} />
        <span className={styles.label}>{label}</span>
        <span className={styles.line} />
      </div>
    );
  }

  return <hr className={cn(styles.horizontal, className)} {...rest} />;
}
