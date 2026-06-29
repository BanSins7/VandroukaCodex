import { ReactNode } from "react";
import styles from "./PlumTheme.module.scss";

export interface PlumThemeProps {
  children: ReactNode;
  className?: string;
}

export function PlumTheme({ children, className }: PlumThemeProps) {
  return (
    <div className={`${styles.root} ${className ?? ""}`}>
      {children}
    </div>
  );
}
