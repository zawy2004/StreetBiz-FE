import { useId, useState, type ReactElement } from 'react';

import { Button, Icon } from '@/components/common';
import type { WardZone } from '../../../ward-config-api';
import { InspectorCard } from './fields';
import { PinPlusGlyph, StripGlyph } from './ModePalette';
import { formatSegment } from './placement';
import { MIN_STRETCH_METERS } from './street-axis';
import { Dropdown, dropdownFieldClass, HelpLine } from '@/components/forms';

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
 * The stretch of sidewalk picked on the map: two taps for a straight one, more for a street that
 * bends (each piece between two taps becomes one stretch of the zone). Then what to do with it:
 * spread a run of slots along it (a straight one only), place items one by one on it, add it to a
 * zone, or make it a new zone. Once an action is chosen the card folds to one line.
 */
export function SegmentCard({
  pieceMeters,
  action,
  onChoose,
  onReset,
  onUndo,
  zones,
  defaultZoneId,
  onAddToZone,
  adding = false,
  blockedNote = null,
  canPlace = true,
  onNewZone,
  newZoneNote = null,
}: {
  /** Length of each straight piece, in order. */
  pieceMeters: readonly number[];
  action: SegmentAction | null;
  onChoose: (action: SegmentAction) => void;
  onReset: () => void;
  /** Drop the last point picked. */
  onUndo: () => void;
  /** The zones the line can be added to: none when it lies along a stretch. */
  zones: readonly WardZone[];
  /** The zone the add button offers first: the one shown, else the nearest. */
  defaultZoneId: number | null;
  /** Add every piece to this zone, as more stretches of it. */
  onAddToZone: (zoneId: number) => void;
  adding?: boolean;
  /** Why the line cannot be added to any zone (it lies along a stretch), when it cannot. */
  blockedNote?: string | null;
  /** False hides placing items on the stretch: it is picked only for a zone. */
  canPlace?: boolean;
  /** Make a new zone of this line: its two ends are the zone's centre line, its pieces its stretches. */
  onNewZone?: () => void;
  /** A caution for a new zone made of this line (a curve that leaves the default area). */
  newZoneNote?: string | null;
}) {
  const [zoneId, setZoneId] = useState(defaultZoneId ?? zones[0]?.zoneId ?? null);
  const zoneFieldId = useId();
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
  // The server keeps a zone's stretch only from this long: every piece must be.
  const tooShort = pieceMeters.some((m) => m < MIN_STRETCH_METERS);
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
  const chosen = zones.find((z) => z.zoneId === zoneId) ?? null;
  return (
    <InspectorCard
      eyebrow="Đoạn vỉa hè"
      title={`Dài khoảng ${length}, ${shape}`}
      action={<Button label="Chọn lại đoạn" variant="ghost" fullWidth={false} onPress={onReset} />}
    >
      <HelpLine
        label="Đường cong"
        text={
          'Đường cong: chạm tiếp các điểm dọc theo đường, mỗi khúc giữa hai điểm thành một đoạn của khu.'
        }
        className="text-body-sm text-muted"
      />
      <p className="text-body-sm text-muted">
        Thêm đoạn vào một khu có sẵn, hoặc tạo khu vực mới từ đoạn này (hai đầu đoạn là tim khu).
        Chạm gần đầu hoặc cuối khu (trong 5 m) thì đoạn nối liền vào khu, chạm chỗ khác thì thành
        đoạn riêng của khu. Đoạn không được nằm đè lên đoạn cũ.
      </p>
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
                      {disabled
                        ? 'Chỉ dùng cho đoạn thẳng 2 điểm. Đường cong: thêm vào khu rồi rải ở Sơ đồ.'
                        : hint}
                    </span>
                  </span>
                </button>
              );
            })}
          </div>
        </>
      )}
      {zones.length > 0 && (
        <div className="flex flex-col gap-xs rounded-[14px] p-sm ring-1 ring-border">
          <div className="flex flex-col gap-1">
            <label htmlFor={zoneFieldId} className="text-label font-semibold text-text">
              Thêm vào khu có sẵn
            </label>
            <Dropdown
              id={zoneFieldId}
              ariaLabel="Thêm vào khu có sẵn"
              value={zoneId == null ? '' : String(zoneId)}
              options={zones.map((z) => ({ value: String(z.zoneId), label: z.zoneName }))}
              onChange={(v) => setZoneId(Number(v))}
              placeholder="Chọn khu vực"
              searchPlaceholder="Tìm khu vực, không cần dấu…"
              menuMinWidth={260}
              triggerClassName={dropdownFieldClass()}
              chevronClassName="text-muted"
            />
          </div>
          <Button
            label={
              chosen
                ? `Thêm ${pieces > 1 ? `${pieces} đoạn` : 'đoạn này'} vào ${chosen.zoneName}`
                : 'Thêm vào khu này'
            }
            variant="outline"
            icon={<Icon name="ruler-square" size={18} color="currentColor" />}
            disabled={tooShort || zoneId == null}
            loading={adding}
            onPress={() => {
              if (zoneId != null) onAddToZone(zoneId);
            }}
          />
        </div>
      )}
      {onNewZone && (
        <Button
          label="Tạo khu vực mới cho đoạn này"
          variant="outline"
          icon={<Icon name="plus" size={18} color="currentColor" />}
          disabled={tooShort || adding}
          onPress={onNewZone}
        />
      )}
      {onNewZone && newZoneNote && <p className="text-body-sm text-muted">{newZoneNote}</p>}
      {blockedNote && <p className="text-body-sm text-danger">{blockedNote}</p>}
      {tooShort && (
        <p className="text-body-sm text-muted">
          Mỗi đoạn đường của khu phải dài ít nhất {MIN_STRETCH_METERS} m.
        </p>
      )}
    </InspectorCard>
  );
}
