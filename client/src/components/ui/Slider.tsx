import { forwardRef, InputHTMLAttributes, useCallback } from "react";
import { cn } from "../../lib/utils";
import styles from "./Slider.module.scss";

export interface SliderProps extends Omit<InputHTMLAttributes<HTMLInputElement>, "type" | "onChange"> {
  label?: string;
  showValue?: boolean;
  formatValue?: (value: number) => string;
  onChange?: (value: number) => void;
  color?: "brand" | "success" | "warning" | "danger";
}

export const Slider = forwardRef<HTMLInputElement, SliderProps>(function Slider(
  {
    label,
    showValue,
    formatValue = String,
    min = 0,
    max = 100,
    step = 1,
    value,
    defaultValue,
    onChange,
    disabled,
    color,
    className,
    ...rest
  },
  ref
) {
  const current = Number(value ?? defaultValue ?? min);
  const percent = ((current - Number(min)) / (Number(max) - Number(min))) * 100;

  const handleChange = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      onChange?.(Number(e.target.value));
    },
    [onChange]
  );

  return (
    <label className={cn(styles.wrapper, disabled && styles.disabled, className)}>
      {(label || showValue) && (
        <div className={styles.header}>
          {label && <span className={styles.label}>{label}</span>}
          {showValue && <span className={styles.value}>{formatValue(current)}</span>}
        </div>
      )}
      <div className={styles.trackWrapper}>
        <div className={styles.track}>
          <div
            className={cn(styles.fill, color && styles[color])}
            style={{ width: `${percent}%` }}
          />
        </div>
        <input
          ref={ref}
          type="range"
          min={min}
          max={max}
          step={step}
          value={value}
          defaultValue={defaultValue}
          disabled={disabled}
          onChange={handleChange}
          className={styles.input}
          {...rest}
        />
      </div>
    </label>
  );
});
