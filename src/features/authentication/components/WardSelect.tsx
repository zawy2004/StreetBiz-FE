import { useId } from 'react';

import { Dropdown, HelpTip } from '@/components/forms';
import { useWards } from '@/core/auth/useWards';

const NONE = '— Chọn phường/xã —';

type Props = {
  value: number | undefined;
  onChange: (unitId: number | undefined) => void;
  label?: string;
  helperText?: string;
  error?: string;
  /** Hides the "no selection" option, for the required ward on a registration. */
  required?: boolean;
};

/**
 * Ward picker backed by `GET /api/administrative-units/wards`. The list is long (94 units),
 * so it opens with a search box that ignores diacritics.
 */
export function WardSelect({
  value,
  onChange,
  label = 'Phường/xã',
  helperText,
  error,
  required,
}: Props) {
  const { wards, loading, error: loadError } = useWards();
  const id = useId();
  const messageId = `${id}-message`;
  const message = error ?? loadError;

  return (
    <div className="flex flex-col gap-2xs">
      <div className="relative flex items-center gap-1">
        <label htmlFor={id} className="text-label text-text">
          {label}
        </label>
        {helperText ? <HelpTip text={helperText} id={message ? undefined : messageId} /> : null}
      </div>
      <Dropdown
        id={id}
        ariaLabel={label}
        value={value === undefined ? '' : String(value)}
        options={[
          ...(!required || value === undefined ? [{ value: '', label: NONE }] : []),
          // No district to tell apart since 1/7/2025: every ward's parent is the city itself.
          ...wards.map((ward) => ({ value: String(ward.unitId), label: ward.unitName })),
        ]}
        onChange={(v) => onChange(v === '' ? undefined : Number(v))}
        placeholder={NONE}
        triggerLabel={loading ? 'Đang tải danh sách…' : undefined}
        disabled={loading || wards.length === 0}
        invalid={Boolean(message)}
        describedBy={message || helperText ? messageId : undefined}
        searchable
        searchPlaceholder="Tìm phường/xã, không cần dấu…"
        menuMinWidth={260}
        triggerClassName={[
          'flex h-12 w-full items-center gap-xs rounded-sm border bg-card px-sm text-body-lg text-text outline-none transition-[border-color,box-shadow] focus-visible:border-primary focus-visible:shadow-[0_0_0_3px_rgb(var(--c-primary)/0.16)] disabled:opacity-60 aria-expanded:border-primary',
          message ? 'border-error' : 'border-border',
        ].join(' ')}
        chevronClassName="text-muted"
      />
      {message ? (
        <span id={messageId} className="text-body-sm text-error">
          {message}
        </span>
      ) : null}
    </div>
  );
}
