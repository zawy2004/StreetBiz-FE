import { useId, useRef, useState, type ClipboardEvent } from 'react';

import { Icon } from '@/components/common';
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

/** "4,5" for 4.5: a number as typed in Vietnamese. */
const decimalText = (value: number | null) =>
  value == null ? '' : String(value).replace('.', ',');
/** The value a partly typed number stands for: none for empty, 0 or a lone comma. */
function decimalOf(text: string): number | null {
  const n = Number(text.replace(',', '.'));
  return text !== '' && text !== ',' && Number.isFinite(n) && n > 0 ? n : null;
}

type DecimalProps = Omit<NativeProps, 'value' | 'onChange' | 'min' | 'max'> & {
  value: number | null;
  onChange: (value: number | null) => void;
  /** Highest value: a keystroke that would go past it is not taken. */
  max?: number;
};

/**
 * A number above 0 typed the Vietnamese way ("4,5"; a dot is taken as the comma), with at most
 * `digits` whole digits and `decimals` decimals, and its unit shown at the end. Empty means "none".
 */
function DecimalInput({
  label,
  value,
  onChange,
  error,
  helperText,
  disabled,
  max,
  unit,
  digits,
  decimals,
}: DecimalProps & { unit: string; digits: number; decimals: number }) {
  const id = useId();
  const typing = new RegExp(String.raw`^\d{0,${digits}}(,\d{0,${decimals}})?$`);
  // What is typed is kept as typed: "4," on the way to "4,5" stands for 4 but must stay on screen.
  const [text, setText] = useState(() => decimalText(value));
  // A value set from outside (a form loaded or reset) replaces what was typed.
  const [seen, setSeen] = useState(value);
  if (value !== seen) {
    setSeen(value);
    if (decimalOf(text) !== value) setText(decimalText(value));
  }
  const take = (raw: string) => {
    const next = raw.trim().replace('.', ',');
    if (!typing.test(next)) return;
    const n = decimalOf(next);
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
          {unit}
        </span>
      </div>
    </Field>
  );
}

/** A percentage above 0, with up to two decimals ("4,5"); empty means "none". */
export function PercentInput(props: DecimalProps) {
  return <DecimalInput {...props} unit="%" digits={2} decimals={2} />;
}

/** A distance in metres above 0, with one decimal at most ("22,5"); empty means "none". */
export function MetersInput(props: DecimalProps) {
  return <DecimalInput {...props} unit="m" digits={2} decimals={1} />;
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

/**
 * Free text with suggestions to pick from: the list opens when the field is focused or its arrow
 * is pressed, and a pick replaces what is typed. Without suggestions it is a plain text field.
 */
export function SuggestInput({
  label,
  value,
  onChange,
  suggestions,
  loading = false,
  helperText,
  maxLength,
  placeholder,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  suggestions: readonly string[];
  /** Suggestions still being looked up. */
  loading?: boolean;
  helperText?: string;
  maxLength?: number;
  placeholder?: string;
}) {
  const id = useId();
  const listId = `${id}-list`;
  const inputRef = useRef<HTMLInputElement>(null);
  const [open, setOpen] = useState(false);
  const offered = suggestions.length > 0 || loading;
  const show = open && offered;
  return (
    <Field htmlFor={id} label={label} helperText={helperText}>
      <div className="relative">
        <input
          ref={inputRef}
          id={id}
          role="combobox"
          aria-expanded={show}
          aria-controls={listId}
          aria-autocomplete="list"
          autoComplete="off"
          className={`${inputClass()} ${offered ? 'pr-12' : ''}`}
          value={value}
          maxLength={maxLength}
          placeholder={placeholder}
          onChange={(e) => onChange(e.target.value)}
          onFocus={() => setOpen(true)}
          onBlur={() => setOpen(false)}
          onKeyDown={(e) => {
            if (e.key === 'Escape') setOpen(false);
            else if (e.key === 'ArrowDown') setOpen(true);
          }}
        />
        {offered && (
          <button
            type="button"
            tabIndex={-1}
            aria-label={`Gợi ý cho ${label}`}
            // mousedown, not click: the field keeps its focus, so its blur does not close the list.
            onMouseDown={(e) => {
              e.preventDefault();
              setOpen((o) => !o);
              inputRef.current?.focus();
            }}
            className="absolute right-1 top-1/2 flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-[10px] text-muted hover:bg-sunken hover:text-text"
          >
            <Icon name={show ? 'chevron-up' : 'chevron-down'} size={20} color="currentColor" />
          </button>
        )}
        {show && (
          <ul
            id={listId}
            role="listbox"
            aria-label={`Gợi ý cho ${label}`}
            className="absolute left-0 right-0 top-full z-20 mt-1 max-h-60 overflow-y-auto rounded-[12px] bg-card py-1 shadow-card ring-1 ring-border"
          >
            {suggestions.length === 0 ? (
              <li className="px-sm py-xs text-body-md text-muted">Đang tìm tên quanh đầu đoạn…</li>
            ) : (
              suggestions.map((s) => (
                <li
                  key={s}
                  role="option"
                  aria-selected={s === value}
                  onMouseDown={(e) => {
                    e.preventDefault();
                    onChange(s);
                    setOpen(false);
                  }}
                  className={`cursor-pointer px-sm py-xs text-body-md hover:bg-tint-primary ${
                    s === value ? 'font-semibold text-primary' : 'text-text'
                  }`}
                >
                  {s}
                </li>
              ))
            )}
          </ul>
        )}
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
