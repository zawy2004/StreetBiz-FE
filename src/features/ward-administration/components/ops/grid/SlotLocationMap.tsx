import { lazy, Suspense, useMemo } from 'react';

import { Button, Icon } from '@/components/common';
import { LoadingState } from '@/components/feedback';
import { zoneStreetBearings } from '@/features/sidewalk-slots/slot-3d';
import type { WardSlot, WardStreetFeature } from '../../../ward-config-api';
import { MapLoading } from './GridWorkbench';

// The map bundle loads only when the officer asks to see the slot.
const SlotGridMap = lazy(() =>
  import('../../SlotGridMap').then((m) => ({ default: m.SlotGridMap })),
);

const noop = () => undefined;

/**
 * Where the slot stands, on a small map of its street: the slot is picked out among the other
 * slots and features of its zone. Tapping another slot opens that one; nothing is edited here.
 */
export function SlotLocationMap({
  slot,
  slots,
  features,
  onPickSlot,
  onClose,
}: {
  slot: WardSlot;
  /** Every slot of the ward grid; the map shows those of the slot's zone. */
  slots: WardSlot[];
  features: WardStreetFeature[];
  onPickSlot: (slot: WardSlot) => void;
  onClose: () => void;
}) {
  // The slot first: the map opens on the first slot it is given.
  const zoneSlots = useMemo(
    () => [slot, ...slots.filter((s) => s.zoneId === slot.zoneId && s.slotId !== slot.slotId)],
    [slot, slots],
  );
  const zoneFeatures = useMemo(
    () => features.filter((f) => f.zoneId === slot.zoneId),
    [features, slot.zoneId],
  );
  const streetBearings = useMemo(() => zoneStreetBearings(slots), [slots]);
  const focus = useMemo(
    () => ({ point: { latitude: slot.latitude, longitude: slot.longitude }, key: slot.slotId }),
    [slot.latitude, slot.longitude, slot.slotId],
  );
  const googleMaps = `https://www.google.com/maps?q=${slot.latitude},${slot.longitude}`;

  return (
    <section
      aria-label={`Vị trí ô ${slot.slotCode}`}
      className="sb-pop flex flex-col overflow-hidden rounded-[20px] bg-card shadow-card ring-1 ring-border"
    >
      <div className="flex items-start justify-between gap-sm border-b border-border px-md py-sm">
        <div className="min-w-0 pt-1">
          <p className="text-body-xs font-semibold uppercase tracking-[0.06em] text-muted">
            Vị trí ô
          </p>
          <h2 className="font-sign text-[22px] font-extrabold leading-tight text-text">
            {slot.slotCode} · {slot.zoneName}
          </h2>
          <p className="text-body-sm text-muted">
            {slot.latitude.toFixed(6)}, {slot.longitude.toFixed(6)} ·{' '}
            <a
              href={googleMaps}
              target="_blank"
              rel="noreferrer"
              className="font-semibold text-primary hover:underline"
            >
              Mở Google Maps
            </a>
          </p>
        </div>
        <Button label="Ẩn bản đồ" variant="ghost" fullWidth={false} onPress={onClose} />
      </div>
      <div className="relative h-[300px] bg-sunken sm:h-[360px]">
        <Suspense fallback={<MapLoading label={<LoadingState label="Đang tải bản đồ" />} />}>
          <SlotGridMap
            slots={zoneSlots}
            features={zoneFeatures}
            selectedSlotId={slot.slotId}
            pins={[]}
            candidates={[]}
            focus={focus}
            streetBearings={streetBearings}
            onMapClick={noop}
            onSelectSlot={(picked) => {
              if (picked.slotId !== slot.slotId) onPickSlot(picked);
            }}
          />
        </Suspense>
      </div>
      <p className="flex items-center gap-xs px-md py-xs text-body-sm text-muted">
        <Icon name="information-outline" size={16} color="currentColor" className="shrink-0" />Ô
        đang mở có viền nổi bật. Chạm một ô khác trên bản đồ để mở ô đó.
      </p>
    </section>
  );
}
