import { useId, useState, type ClipboardEvent } from 'react';

import { Field, inputShellClass } from '@/components/forms';

const inputClass = (error?: string) =>
  [
    inputShellClass(error),
    'h-12 w-full px-sm text-body-lg text-text disabled:bg-sunken disabled:text-muted',
  ].join(' ');

/**
 * The whole amount in pasted text: a decimal part is dropped, not run into the digits
 * ("50.000,00" is 50.000), and thousand separators are skipped.
 */
function pastedWholeNumber(text: string): string {
  return text
    .trim()
    .replace(/[.,]\d{1,2}$/, '')
    .replace(/\D/g, '');
}

/** Puts a paste over the whole value through `take` as whole digits. */
const pasteWhole = (take: (digits: string) => void) => (e: ClipboardEvent<HTMLInputElement>) => {
  const input = e.currentTarget;
  // A paste into the middle of the value is left to the browser.
  if (input.selectionStart !== 0 || input.selectionEnd !== input.value.length) return;
  e.preventDefault();
  take(pastedWholeNumber(e.clipboardData.getData('text')));
};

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

/** "4,5" for 4.5: a percentage as typed in Vietnamese. */
const percentText = (value: number | null) => (value == null ? '' : String(value).replace('.', ','));
/** Up to two digits, then up to two decimals after a comma (a dot is taken as one). */
const PERCENT_TYPING = /^\d{0,2}(,\d{0,2})?$/;
/** The value a partly typed percentage stands for: none for empty, 0 or a lone comma. */
function percentOf(text: string): number | null {
  const n = Number(text.replace(',', '.'));
  return text !== '' && text !== ',' && Number.isFinite(n) && n > 0 ? n : null;
}

/** A percentage above 0, with up to two decimals ("4,5"); empty means "none". */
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
  // What is typed is kept as typed: "4," on the way to "4,5" stands for 4 but must stay on screen.
  const [text, setText] = useState(() => percentText(value));
  // A value set from outside (a form loaded or reset) replaces what was typed.
  const [seen, setSeen] = useState(value);
  if (value !== seen) {
    setSeen(value);
    if (percentOf(text) !== value) setText(percentText(value));
  }
  const take = (raw: string) => {
    const next = raw.trim().replace('.', ',');
    if (!PERCENT_TYPING.test(next)) return;
    const n = percentOf(next);
    if (max != null && n != null && n > max) return;
    setText(next);
    setSeen(n);
    onChange(n);
  };
  return (
    <Field htmlFor={id} label={label} error={error} helperText={helperText}>
      <div className="relative">
        <input
          id={id}
          inputMode="decimal"
          className={`${inputClass(error)} pr-10`}
          value={text}
          disabled={disabled}
          onChange={(e) => take(e.target.value)}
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
          onPaste={pasteWhole((digits) => {
            if (max != null && Number(digits) > max) return;
            onChange(digits ? Number(digits) : null);
          })}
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
