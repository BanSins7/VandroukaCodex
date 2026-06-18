import { ReactNode } from "react";
import { cn } from "../../lib/utils";
import styles from "./Kbd.module.scss";

export function Kbd({ children, className }: { children: ReactNode; className?: string }) {
  return <kbd className={cn(styles.kbd, className)}>{children}</kbd>;
}

export function KbdGroup({ keys }: { keys: string[] }) {
  return (
    <span className={styles.group}>
      {keys.map((k, i) => (
        <span key={`${k}-${i}`} className={styles.keyItem}>
          <Kbd>{k}</Kbd>
          {i < keys.length - 1 && <span className={styles.plus}>+</span>}
        </span>
      ))}
    </span>
  );
}
