import type { ReactElement } from 'react';

import { Button, Icon } from '@/components/common';
import { InspectorCard } from './fields';
import { PinPlusGlyph, StripGlyph } from './ModePalette';
import { formatSegment } from './placement';
import { MIN_STRETCH_METERS } from './street-axis';

export type SegmentAction = 'batch' | 'single';

const ACTIONS: { value: SegmentAction; label: string; hint: string; glyph: () => ReactElement }[] =
  [
    {
      value: 'batch',
      label: 'Rải hàng loạt',
      hint: 'Chia đều nhiều ô cùng cỡ dọc đoạn này.',
      glyph: StripGlyph,
    },
    {
      value: 'single',
      label: 'Đặt từng ô',
      hint: 'Chạm từng chỗ trên đoạn, chọn ô sạp hay chướng ngại vật.',
      glyph: PinPlusGlyph,
    },
  ];

/**
 * The stretch of sidewalk picked with two taps, and what to do on it: spread a run of slots
 * along it, or place items one by one on it. Once chosen it folds to one line, with the other
 * way and a fresh stretch one press away.
 */
export function SegmentCard({
  meters,
  action,
  onChoose,
  onReset,
  onNewZone,
  addToZone,
}: {
  meters: number;
  action: SegmentAction | null;
  onChoose: (action: SegmentAction) => void;
  onReset: () => void;
  /** Make this stretch a new zone: the zone form, then the stretch as its street axis. */
  onNewZone: () => void;
  /** With a zone chosen: add this stretch to it, as one more plan of the zone. */
  addToZone?: { zoneName: string; onAdd: () => void; busy?: boolean };
}) {
  const length = `${formatSegment(meters)} m`;
  // Two taps on one spot: nothing to place along.
  if (meters < 1)
    return (
      <InspectorCard
        eyebrow="Đoạn vỉa hè"
        title="Hai điểm trùng nhau"
        action={<Button label="Chọn lại đoạn" variant="ghost" fullWidth={false} onPress={onReset} />}
      >
        <p className="text-body-md text-text">Chạm điểm cuối ở chỗ khác điểm đầu.</p>
      </InspectorCard>
    );
  // The server keeps a zone's stretch only from this long.
  const tooShort = meters < MIN_STRETCH_METERS;
  if (action) {
    const other = ACTIONS.find((a) => a.value !== action)!;
    return (
      <div className="flex flex-wrap items-center gap-xs rounded-[16px] bg-card px-md py-sm shadow-card ring-1 ring-border">
        <p className="min-w-0 flex-1 text-body-md font-semibold text-text">
          Đoạn vỉa hè {length} · {ACTIONS.find((a) => a.value === action)!.label}
        </p>
        <Button
          label={`Đổi sang ${other.label.toLowerCase()}`}
          variant="outline"
          fullWidth={false}
          onPress={() => onChoose(other.value)}
        />
        <Button label="Chọn đoạn khác" variant="ghost" fullWidth={false} onPress={onReset} />
      </div>
    );
  }
  return (
    <InspectorCard
      eyebrow="Đoạn vỉa hè"
      title={`Dài khoảng ${length}`}
      action={<Button label="Chọn lại đoạn" variant="ghost" fullWidth={false} onPress={onReset} />}
    >
      <p className="text-body-md text-text">Đặt ô thế nào trên đoạn này?</p>
      <div className="grid gap-xs sm:grid-cols-2">
        {ACTIONS.map(({ value, label, hint, glyph: Glyph }) => (
          <button
            key={value}
            type="button"
            onClick={() => onChoose(value)}
            className="flex min-h-12 items-start gap-sm rounded-[14px] p-sm text-left ring-1 ring-border hover:bg-[rgb(var(--c-brand)/0.08)] hover:ring-brand focus-visible:ring-2 focus-visible:ring-brand"
          >
            <span className="shrink-0 text-primary">
              <Glyph />
            </span>
            <span className="min-w-0">
              <span className="block text-label font-semibold text-text">{label}</span>
              <span className="block text-body-sm text-muted">{hint}</span>
            </span>
          </button>
        ))}
      </div>
      {addToZone && (
        <Button
          label={`Thêm làm đoạn mới của ${addToZone.zoneName}`}
          variant="outline"
          icon={<Icon name="ruler-square" size={18} color="currentColor" />}
          disabled={tooShort}
          loading={addToZone.busy}
          onPress={addToZone.onAdd}
        />
      )}
      <Button
        label="Tạo khu vực mới cho đoạn này"
        variant="outline"
        icon={<Icon name="plus" size={18} color="currentColor" />}
        disabled={tooShort}
        onPress={onNewZone}
      />
      {tooShort && (
        <p className="text-body-sm text-muted">
          Một đoạn đường của khu phải dài ít nhất {MIN_STRETCH_METERS} m.
        </p>
      )}
    </InspectorCard>
  );
}
