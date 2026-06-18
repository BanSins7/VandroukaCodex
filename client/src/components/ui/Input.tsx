import {
  forwardRef,
  InputHTMLAttributes,
  TextareaHTMLAttributes,
  SelectHTMLAttributes,
  ReactNode,
} from "react";
import { cn } from "../../lib/utils";
import styles from "./Input.module.scss";

interface CommonFieldProps {
  label?: string;
  hint?: ReactNode;
  error?: ReactNode;
  /** Visual size variant — "md" (default) or "lg" */
  fieldSize?: "md" | "lg";
}

export interface InputProps
  extends Omit<InputHTMLAttributes<HTMLInputElement>, "prefix" | "size">,
    CommonFieldProps {
  iconLeft?: ReactNode;
  iconRight?: ReactNode;
  prefix?: ReactNode;
  suffix?: ReactNode;
}

export const Input = forwardRef<HTMLInputElement, InputProps>(function Input(
  {
    label,
    hint,
    error,
    fieldSize,
    iconLeft,
    iconRight,
    prefix,
    suffix,
    className,
    id,
    ...rest
  },
  ref
) {
  const inputId = id ?? rest.name;
  const invalid = Boolean(error);

  return (
    <label className={styles.field} htmlFor={inputId}>
      {label && <span className={styles.label}>{label}</span>}

      <div className={styles.wrapper}>
        {prefix && <span className={styles.prefix}>{prefix}</span>}
        {iconLeft && <span className={styles.iconLeft}>{iconLeft}</span>}
        <input
          id={inputId}
          ref={ref}
          aria-invalid={invalid || undefined}
          className={cn(
            styles.control,
            fieldSize === "lg" && styles.lg,
            invalid && styles.invalid,
            iconLeft && styles.iconPadLeft,
            iconRight && styles.iconPadRight,
            prefix && styles.hasPrefix,
            suffix && styles.hasSuffix,
            className
          )}
          {...rest}
        />
        {iconRight && <span className={styles.iconRight}>{iconRight}</span>}
        {suffix && <span className={styles.suffix}>{suffix}</span>}
      </div>

      {error ? (
        <span className={styles.error}>{error}</span>
      ) : hint ? (
        <span className={styles.hint}>{hint}</span>
      ) : null}
    </label>
  );
});

export interface TextareaProps
  extends TextareaHTMLAttributes<HTMLTextAreaElement>,
    CommonFieldProps {}

export const Textarea = forwardRef<HTMLTextAreaElement, TextareaProps>(
  function Textarea({ label, hint, error, fieldSize, className, id, ...rest }, ref) {
    const inputId = id ?? rest.name;
    const invalid = Boolean(error);
    return (
      <label className={styles.field} htmlFor={inputId}>
        {label && <span className={styles.label}>{label}</span>}
        <textarea
          id={inputId}
          ref={ref}
          aria-invalid={invalid || undefined}
          className={cn(
            styles.control,
            fieldSize === "lg" && styles.lg,
            invalid && styles.invalid,
            className
          )}
          {...rest}
        />
        {error ? (
          <span className={styles.error}>{error}</span>
        ) : hint ? (
          <span className={styles.hint}>{hint}</span>
        ) : null}
      </label>
    );
  }
);

export interface SelectProps
  extends SelectHTMLAttributes<HTMLSelectElement>,
    CommonFieldProps {
  children: ReactNode;
}

export const Select = forwardRef<HTMLSelectElement, SelectProps>(function Select(
  { label, hint, error, fieldSize, className, id, children, ...rest },
  ref
) {
  const inputId = id ?? rest.name;
  const invalid = Boolean(error);
  return (
    <label className={styles.field} htmlFor={inputId}>
      {label && <span className={styles.label}>{label}</span>}
      <select
        id={inputId}
        ref={ref}
        aria-invalid={invalid || undefined}
        className={cn(
          styles.control,
          fieldSize === "lg" && styles.lg,
          invalid && styles.invalid,
          className
        )}
        {...rest}
      >
        {children}
      </select>
      {error ? (
        <span className={styles.error}>{error}</span>
      ) : hint ? (
        <span className={styles.hint}>{hint}</span>
      ) : null}
    </label>
  );
});
