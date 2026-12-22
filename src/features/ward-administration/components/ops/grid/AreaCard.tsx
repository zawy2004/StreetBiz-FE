import { useId, useState } from 'react';

import { Button, Icon } from '@/components/common';
import { Dropdown, dropdownFieldClass } from '@/components/forms';
import type { MapPoint } from '../../SlotGridMap';
import { distanceMeters, type WardSlot, type WardZone } from '../../../ward-config-api';
import { axisOfEnds, leftOutsideArea } from './area-redraw';
import { ZONE_LIMITS } from '../schedule/zone-limits';
import { InspectorCard } from './fields';
import { formatSegment } from './placement';
import { MIN_STRETCH_METERS } from './street-axis';

/** Only the first end is down: say what comes next, and let it be taken back. */
export function FirstAreaPointCard({ onUndo }: { onUndo: () => void }) {
  return (
    <InspectorCard eyebrow="Vùng khu vực" title="Đã chấm đầu khu">
      <p className="text-body-md text-text">
        Chạm điểm cuối khu, dọc theo tim đường. Hai điểm này là tim khu.
      </p>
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
 * The map draws zones, not stretches: two taps are a centre line, the zone's area that line with
 * the half width either side. It becomes a new zone, or the new area of a zone that exists (made
 * longer or moved), as long as that zone's stretches and slots stay inside it. Stretches are
 * drawn in Sơ đồ, inside the area.
 */
export function AreaCard({
  ends,
  zones,
  slots,
  defaultZoneId,
  onNewZone,
  onExtend,
  onReset,
}: {
  ends: readonly [MapPoint, MapPoint];
  zones: readonly WardZone[];
  slots: readonly WardSlot[];
  /** The zone offered first for "Mở rộng": the one shown, else the nearest. */
  defaultZoneId: number | null;
  onNewZone: () => void;
  onExtend: (zoneId: number) => void;
  onReset: () => void;
}) {
  const [zoneId, setZoneId] = useState(defaultZoneId ?? zones[0]?.zoneId ?? null);
  const fieldId = useId();
  const meters = distanceMeters(ends[0], ends[1]);
  const tooShort = meters < MIN_STRETCH_METERS;
  const chosen = zones.find((z) => z.zoneId === zoneId) ?? null;
  const left = chosen ? leftOutsideArea(chosen, axisOfEnds(ends), slots) : null;
  const blocked = !!left && (left.stretches.length > 0 || left.slots.length > 0);
  return (
    <InspectorCard
      eyebrow="Vùng khu vực"
      title={`Tim khu dài khoảng ${formatSegment(meters)} m`}
      action={<Button label="Vẽ lại" variant="ghost" fullWidth={false} onPress={onReset} />}
    >
      <p className="text-body-sm text-muted">
        Vùng khu là hình chữ nhật dọc theo hai điểm vừa chạm, mỗi bên tim{' '}
        {ZONE_LIMITS.defaultAreaHalfWidth} m (đổi được trong form). Đoạn đường và ô của khu thêm ở
        Sơ đồ, bên trong vùng này.
      </p>
      {tooShort && (
        <p className="text-body-sm text-danger">
          Hai đầu khu phải cách nhau ít nhất {MIN_STRETCH_METERS} m.
        </p>
      )}
      <Button
        label="Tạo khu vực mới từ vùng này"
        variant="outline"
        icon={<Icon name="plus" size={18} color="currentColor" />}
        disabled={tooShort}
        onPress={onNewZone}
      />
      {zones.length > 0 && (
        <div className="flex flex-col gap-xs rounded-[14px] p-sm ring-1 ring-border">
          <div className="flex flex-col gap-1">
            <label htmlFor={fieldId} className="text-label font-semibold text-text">
              Mở rộng khu có sẵn
            </label>
            <Dropdown
              id={fieldId}
              ariaLabel="Mở rộng khu có sẵn"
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
          <p className="text-body-sm text-muted">
            Vùng của khu được thay bằng vùng vừa vẽ: vẽ dài hơn để mở rộng khu. Mọi đoạn và ô của
            khu phải còn nằm trong vùng mới.
          </p>
          <Button
            label={chosen ? `Mở rộng ${chosen.zoneName}` : 'Mở rộng khu này'}
            variant="outline"
            icon={<Icon name="ruler-square" size={18} color="currentColor" />}
            disabled={tooShort || !chosen || blocked}
            onPress={() => {
              if (chosen) onExtend(chosen.zoneId);
            }}
          />
          {left && left.stretches.length > 0 && (
            <p className="text-body-sm text-danger">
              Đoạn {left.stretches.join(', ')} của khu sẽ nằm ngoài vùng mới: vẽ vùng bao trọn các
              đoạn của khu.
            </p>
          )}
          {left && left.slots.length > 0 && (
            <p className="text-body-sm text-danger">
              {left.slots.length} ô sẽ nằm ngoài vùng mới ({left.slots.slice(0, 5).join(', ')}
              {left.slots.length > 5 ? ', …' : ''}): vẽ vùng bao trọn các ô.
            </p>
          )}
        </div>
      )}
    </InspectorCard>
  );
}
