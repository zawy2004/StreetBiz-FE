import { useState } from 'react';

import { Button, Icon } from '@/components/common';
import { showToast } from '@/components/feedback';
import type { MapPoint } from '../../SlotGridMap';
import {
  errorMessage,
  featureTypeLabels,
  wardConfigApi,
  type StreetFeatureType,
  type WardSlot,
  type WardZone,
} from '../../../ward-config-api';
import { InspectorCard, SheetRule, ZoneSelect } from './fields';
import { DraftPlate } from './NewSlotForm';
import { hasBlock } from './placement';
import {
  FEATURE_TYPES,
  SLOT_TEMPLATES,
  templateLabel,
  type SlotTemplate,
} from './street-plan-model';
import { featureIcon } from './tokens';

/**
 * A tap on the map leaves an empty spot; this card asks what goes in it. A slot size or a
 * street feature is saved at once. A slot whose spot the placement check has something to say
 * about opens the full form instead, so the officer reads the warning there.
 */
export function PlacePicker({
  point,
  zones,
  defaultZoneId,
  onPlaced,
  onDetails,
  onCancel,
}: {
  point: MapPoint;
  zones: WardZone[];
  defaultZoneId: number;
  /** Saved; the new slot when a slot was placed. */
  onPlaced: (slot: WardSlot | null) => void;
  /** Open the full new-slot form for this spot, starting from a size if one was picked. */
  onDetails: (zoneId: number, size?: { widthMeters: number; lengthMeters: number }) => void;
  onCancel: () => void;
}) {
  const [zoneId, setZoneId] = useState(defaultZoneId);
  const [busy, setBusy] = useState(false);

  const save = async (work: () => Promise<void>) => {
    if (busy) return;
    setBusy(true);
    try {
      await work();
    } catch (error) {
      showToast(errorMessage(error));
    } finally {
      setBusy(false);
    }
  };

  const placeSlot = (template: SlotTemplate) =>
    save(async () => {
      const size = { widthMeters: template.depthMeters, lengthMeters: template.alongMeters };
      const check = await wardConfigApi.checkPlacement({ zoneId, ...point, ...size });
      if (check.issues.length > 0) {
        showToast(
          hasBlock(check.issues)
            ? 'Không đặt được ô ở đây, xem lý do trong khung.'
            : 'Vị trí có cảnh báo, xem và xác nhận trong khung.',
        );
        onDetails(zoneId, size);
        return;
      }
      const result = await wardConfigApi.createSlot({
        zoneId,
        ...point,
        ...size,
        slotCode: null,
        hasPower: false,
        hasWater: false,
        hasTrashBin: false,
        businessCategory: null,
        imageUrls: [],
        acknowledgeWarnings: false,
        warningReason: null,
      });
      showToast(`Đã thêm ô ${result.slot.slotCode}`);
      onPlaced(result.slot);
    });

  const placeFeature = (type: StreetFeatureType) =>
    save(async () => {
      const label = featureTypeLabels[type];
      const result = await wardConfigApi.createFeature({
        zoneId,
        featureType: type,
        label,
        ...point,
        blocksBusiness: true,
        note: null,
      });
      const near = result.affectedSlots.length;
      showToast(
        near
          ? `Đã thêm ${label.toLowerCase()}. ${near} ô đang ở quá gần, xem lại các ô đó.`
          : `Đã thêm ${label.toLowerCase()}`,
      );
      onPlaced(null);
    });

  const choice = (key: string, icon: string, label: string, onClick: () => void) => (
    <button
      key={key}
      type="button"
      disabled={busy}
      onClick={onClick}
      className="flex min-h-11 items-center gap-1.5 rounded-[10px] px-sm py-1 text-left text-body-sm font-semibold text-text ring-1 ring-border hover:bg-[rgb(var(--c-brand)/0.08)] hover:ring-brand focus-visible:ring-2 focus-visible:ring-brand disabled:opacity-50"
    >
      <Icon name={icon} size={18} color="currentColor" className="shrink-0" />
      <span className="min-w-0 break-words">{label}</span>
    </button>
  );

  return (
    <InspectorCard
      header={
        <div className="flex items-center gap-sm border-b border-border bg-[#FFF3E8] px-md py-sm dark:bg-[#2A2420]">
          <DraftPlate />
          <div className="min-w-0">
            <h2 className="font-sign text-[22px] font-extrabold leading-tight text-text [font-stretch:90%]">
              Ô trống
            </h2>
            <p className="text-body-md text-text/80">
              {busy ? 'Đang lưu…' : 'Chọn thứ cần đặt vào vị trí này.'}
            </p>
          </div>
        </div>
      }
    >
      <ZoneSelect zones={zones} value={zoneId} onChange={setZoneId} />
      <SheetRule>Ô sạp</SheetRule>
      <div role="group" aria-label="Ô sạp" className="grid grid-cols-3 gap-xs">
        {SLOT_TEMPLATES.map((t) =>
          choice(
            `slot-${templateLabel(t)}`,
            'view-grid-outline',
            templateLabel(t),
            () => void placeSlot(t),
          ),
        )}
      </div>
      <SheetRule>Chướng ngại vật</SheetRule>
      <div role="group" aria-label="Chướng ngại vật" className="grid grid-cols-2 gap-xs">
        {FEATURE_TYPES.map((type) =>
          choice(
            `feature-${type}`,
            featureIcon(type),
            featureTypeLabels[type],
            () => void placeFeature(type),
          ),
        )}
      </div>
      <div className="flex flex-col gap-xs pt-xs">
        <Button
          label="Ô sạp cỡ khác…"
          variant="outline"
          disabled={busy}
          onPress={() => onDetails(zoneId)}
        />
        <Button label="Bỏ ô trống" variant="ghost" disabled={busy} onPress={onCancel} />
      </div>
    </InspectorCard>
  );
}
