import { InputHTMLAttributes, ReactNode } from "react";
import { cn } from "../../lib/utils";
import styles from "./Checkbox.module.scss";

export interface CheckboxProps extends Omit<InputHTMLAttributes<HTMLInputElement>, "type"> {
  label?: ReactNode;
  description?: ReactNode;
  indeterminate?: boolean;
}

export function Checkbox({
  label,
  description,
  indeterminate,
  className,
  checked,
  disabled,
  onChange,
  ...rest
}: CheckboxProps) {
  return (
    <label
      className={cn(
        styles.wrapper,
        checked && styles.checked,
        indeterminate && styles.indeterminate,
        disabled && styles.disabled,
        className
      )}
    >
      <input
        type="checkbox"
        checked={checked}
        disabled={disabled}
        onChange={onChange}
        className="sr-only"
        ref={(el) => {
          if (el) el.indeterminate = !!indeterminate;
        }}
        {...rest}
      />
      <span className={styles.box}>
        <svg className={styles.checkIcon} viewBox="0 0 16 16" fill="none" aria-hidden>
          <path d="M3.5 8.5L6.5 11.5L12.5 5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
        <svg className={styles.dashIcon} viewBox="0 0 16 16" fill="none" aria-hidden>
          <path d="M4 8H12" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
        </svg>
      </span>
      {(label || description) && (
        <span className={styles.textBlock}>
          {label && <span className={styles.label}>{label}</span>}
          {description && <span className={styles.description}>{description}</span>}
        </span>
      )}
    </label>
  );
}
