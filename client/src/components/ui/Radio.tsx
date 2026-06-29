import { InputHTMLAttributes, ReactNode } from "react";
import { cn } from "../../lib/utils";
import styles from "./Radio.module.scss";

export interface RadioOption {
  value: string;
  label: ReactNode;
  description?: ReactNode;
  disabled?: boolean;
}

export interface RadioGroupProps {
  name: string;
  value: string;
  onChange: (value: string) => void;
  options: RadioOption[];
  direction?: "row" | "column";
  className?: string;
}

export function RadioGroup({
  name,
  value,
  onChange,
  options,
  direction = "column",
  className,
}: RadioGroupProps) {
  return (
    <div
      className={cn(styles.group, direction === "row" && styles.row, className)}
      role="radiogroup"
    >
      {options.map((opt) => (
        <Radio
          key={opt.value}
          name={name}
          value={opt.value}
          checked={value === opt.value}
          onChange={() => onChange(opt.value)}
          label={opt.label}
          description={opt.description}
          disabled={opt.disabled}
        />
      ))}
    </div>
  );
}

export interface RadioProps extends Omit<InputHTMLAttributes<HTMLInputElement>, "type" | "onChange"> {
  label?: ReactNode;
  description?: ReactNode;
  onChange?: () => void;
}

export function Radio({
  label,
  description,
  checked,
  disabled,
  onChange,
  name,
  value,
  className,
  ...rest
}: RadioProps) {
  return (
    <label
      className={cn(
        styles.wrapper,
        checked && styles.checked,
        disabled && styles.disabled,
        className
      )}
    >
      <input
        type="radio"
        name={name}
        value={value}
        checked={checked}
        disabled={disabled}
        onChange={onChange}
        className="sr-only"
        {...rest}
      />
      <span className={styles.circle}>
        <span className={styles.dot} />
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
