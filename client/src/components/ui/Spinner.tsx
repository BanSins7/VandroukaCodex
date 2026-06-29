import { cn } from "../../lib/utils";
import styles from "./Spinner.module.scss";

export interface SpinnerProps {
  size?: "sm" | "md" | "lg";
  className?: string;
}

export function Spinner({ size = "md", className }: SpinnerProps) {
  return <span className={cn(styles.spinner, styles[size], className)} aria-hidden />;
}
