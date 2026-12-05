import { useId } from 'react';

import { Field, inputShellClass } from '@/components/forms';

const inputClass = (error?: string) =>
  [
    inputShellClass(error),
    'h-12 w-full px-sm text-body-lg text-text disabled:bg-sunken disabled:text-muted',
  ].join(' ');

type NativeProps = {
  label: string;
  value: string;
  onChange: (value: string) => void;
  error?: string;
  helperText?: string;
  min?: string;
  /**
   * Latest day allowed: the picker greys out later days and a later typed day is not taken.
   * (No such block for `min`: typing a year goes through 0002, 0020... on its way.)
   */
  max?: string;
  disabled?: boolean;
};

export function DateInput({
  label,
  value,
  onChange,
  error,
  helperText,
  min,
  max,
  disabled,
}: NativeProps) {
  const id = useId();
  return (
    <Field htmlFor={id} label={label} error={error} helperText={helperText}>
      <input
        id={id}
        type="date"
        className={inputClass(error)}
        value={value}
        min={min}
        max={max}
        disabled={disabled}
        onChange={(e) => {
          if (max && e.target.value && e.target.value > max) return;
          onChange(e.target.value);
        }}
      />
    </Field>
  );
}

export function TimeInput({ label, value, onChange, error, helperText, disabled }: NativeProps) {
  const id = useId();
  return (
    <Field htmlFor={id} label={label} error={error} helperText={helperText}>
      <input
        id={id}
        type="time"
        className={inputClass(error)}
        value={value}
        disabled={disabled}
        onChange={(e) => onChange(e.target.value)}
      />
    </Field>
  );
}

/** A whole percentage, 1–99; empty means "none". */
export function PercentInput({
  label,
  value,
  onChange,
  error,
  helperText,
  disabled,
  max,
}: Omit<NativeProps, 'value' | 'onChange' | 'min' | 'max'> & {
  value: number | null;
  onChange: (value: number | null) => void;
  /** Highest percentage: a keystroke that would go past it is not taken. */
  max?: number;
}) {
  const id = useId();
  return (
    <Field htmlFor={id} label={label} error={error} helperText={helperText}>
      <div className="relative">
        <input
          id={id}
          inputMode="numeric"
          className={`${inputClass(error)} pr-10`}
          value={value == null ? '' : String(value)}
          disabled={disabled}
          onChange={(e) => {
            const digits = e.target.value.replace(/\D/g, '').slice(0, 2);
            if (max != null && Number(digits) > max) return;
            onChange(digits && Number(digits) > 0 ? Number(digits) : null);
          }}
        />
        <span className="pointer-events-none absolute right-sm top-1/2 -translate-y-1/2 text-muted">
          %
        </span>
      </div>
    </Field>
  );
}

/** VND is always a whole number: digits only, shown with Vietnamese thousand separators. */
export function MoneyInput({
  label,
  value,
  onChange,
  error,
  helperText,
  disabled,
  max,
}: Omit<NativeProps, 'value' | 'onChange' | 'min' | 'max'> & {
  value: number | null;
  onChange: (value: number | null) => void;
  /** Highest amount: a keystroke that would go past it is not taken. */
  max?: number;
}) {
  const id = useId();
  return (
    <Field htmlFor={id} label={label} error={error} helperText={helperText}>
      <div className="relative">
        <input
          id={id}
          inputMode="numeric"
          className={`${inputClass(error)} pr-10`}
          value={value == null ? '' : value.toLocaleString('vi-VN')}
          disabled={disabled}
          onChange={(e) => {
            const digits = e.target.value.replace(/\D/g, '');
            if (max != null && Number(digits) > max) return;
            onChange(digits ? Number(digits) : null);
          }}
        />
        <span className="pointer-events-none absolute right-sm top-1/2 -translate-y-1/2 text-muted">
          đ
        </span>
      </div>
    </Field>
  );
}

export function Checkbox({
  label,
  checked,
  onChange,
  disabled,
}: {
  label: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
  disabled?: boolean;
}) {
  return (
    <label className="flex min-h-11 cursor-pointer items-center gap-sm text-body-md text-text">
      <input
        type="checkbox"
        className="h-5 w-5"
        checked={checked}
        disabled={disabled}
        onChange={(e) => onChange(e.target.checked)}
      />
      {label}
    </label>
  );
}
