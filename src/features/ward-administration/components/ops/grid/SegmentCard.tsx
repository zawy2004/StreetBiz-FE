import type { ReactElement } from 'react';

import { Button, Icon } from '@/components/common';
import { InspectorCard } from './fields';
import { PinPlusGlyph, StripGlyph } from './ModePalette';
import { formatSegment } from './placement';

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

/** Only the first point is down: say what comes next, and let it be taken back. */
export function FirstPointCard({ onUndo }: { onUndo: () => void }) {
  return (
    <InspectorCard eyebrow="Đoạn vỉa hè" title="Đã chấm điểm đầu">
      <p className="text-body-md text-text">Chạm điểm tiếp theo dọc đường để có đoạn vỉa hè.</p>
      <Button
        label="Bỏ điểm này"
        variant="ghost"
        fullWidth={false}
        icon={<Icon name="undo" size={18} color="currentColor" />}
        onPress={onUndo}
      />
    </InspectorCard>
  );
}

/**
 * The stretch of sidewalk picked on the map to place slots along (only while map placing is on):
 * two taps for a straight one, more for a street that bends. Then how to place: spread a run of
 * slots along it (a straight one only) or place items one by one. Once chosen the card folds to
 * one line. The map never adds a stretch to a zone: stretches are drawn in Sơ đồ.
 */
export function SegmentCard({
  pieceMeters,
  action,
  onChoose,
  onReset,
  onUndo,
  canPlace = true,
}: {
  /** Length of each straight piece, in order. */
  pieceMeters: readonly number[];
  action: SegmentAction | null;
  onChoose: (action: SegmentAction) => void;
  onReset: () => void;
  /** Drop the last point picked. */
  onUndo: () => void;
  /** False hides the placing choices. */
  canPlace?: boolean;
}) {
  const meters = pieceMeters.reduce((sum, m) => sum + m, 0);
  const pieces = pieceMeters.length;
  const length = `${formatSegment(meters)} m`;
  const shape = pieces > 1 ? `${pieces} khúc thẳng` : 'đoạn thẳng';
  // Two taps on one spot: nothing to place along.
  if (pieceMeters.some((m) => m < 1))
    return (
      <InspectorCard
        eyebrow="Đoạn vỉa hè"
        title="Hai điểm trùng nhau"
        action={
          <Button label="Chọn lại đoạn" variant="ghost" fullWidth={false} onPress={onReset} />
        }
      >
        <p className="text-body-md text-text">Chạm điểm tiếp theo ở chỗ khác điểm trước.</p>
      </InspectorCard>
    );
  // The batch spreads slots along one straight line.
  const batchAllowed = pieces === 1;
  if (action) {
    const other = ACTIONS.find((a) => a.value !== action)!;
    return (
      <div className="flex flex-wrap items-center gap-xs rounded-[16px] bg-card px-md py-sm shadow-card ring-1 ring-border">
        <p className="min-w-0 flex-1 text-body-md font-semibold text-text">
          Đoạn vỉa hè {length} · {ACTIONS.find((a) => a.value === action)!.label}
        </p>
        {(other.value !== 'batch' || batchAllowed) && (
          <Button
            label={`Đổi sang ${other.label.toLowerCase()}`}
            variant="outline"
            fullWidth={false}
            onPress={() => onChoose(other.value)}
          />
        )}
        <Button label="Chọn đoạn khác" variant="ghost" fullWidth={false} onPress={onReset} />
      </div>
    );
  }
  return (
    <InspectorCard
      eyebrow="Đoạn vỉa hè"
      title={`Dài khoảng ${length}, ${shape}`}
      action={<Button label="Chọn lại đoạn" variant="ghost" fullWidth={false} onPress={onReset} />}
    >
      <Button
        label="Bỏ điểm cuối"
        variant="ghost"
        fullWidth={false}
        icon={<Icon name="undo" size={18} color="currentColor" />}
        onPress={onUndo}
      />
      {canPlace && (
        <>
          <p className="text-body-md text-text">Đặt ô thế nào trên đoạn này?</p>
          <div className="grid gap-xs sm:grid-cols-2">
            {ACTIONS.map(({ value, label, hint, glyph: Glyph }) => {
              const disabled = value === 'batch' && !batchAllowed;
              return (
                <button
                  key={value}
                  type="button"
                  disabled={disabled}
                  onClick={() => onChoose(value)}
                  className="flex min-h-12 items-start gap-sm rounded-[14px] p-sm text-left ring-1 ring-border hover:bg-[rgb(var(--c-brand)/0.08)] hover:ring-brand focus-visible:ring-2 focus-visible:ring-brand disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:bg-transparent disabled:hover:ring-border"
                >
                  <span className="shrink-0 text-primary">
                    <Glyph />
                  </span>
                  <span className="min-w-0">
                    <span className="block text-label font-semibold text-text">{label}</span>
                    <span className="block text-body-sm text-muted">
                      {disabled ? 'Chỉ dùng cho đoạn thẳng 2 điểm.' : hint}
                    </span>
                  </span>
                </button>
              );
            })}
          </div>
        </>
      )}
    </InspectorCard>
  );
}
