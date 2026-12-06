import { useMemo, useState, type ReactNode } from 'react';

import { Button } from '@/components/common';
import { EmptyState } from '@/components/feedback';
import type { SidewalkSlot, StreetFeature, ZoneStretch } from '@/core/api/side-api';
import { buildCorridor } from '../corridor-model';
import type { SlotFilters } from '../slot-stats';
import { PAVING } from '../slot-visuals';
import { buildStreetLayout } from '../street-geometry';
import { shareOutByStretch } from '../zone-stretches';
import { CorridorPlan } from './CorridorPlan';

type Props = {
  zoneName: string;
  slots: SidewalkSlot[];
  features: StreetFeature[];
  filters: SlotFilters;
  showFeatures: boolean;
  selectedSlotId: number | null;
  myHeldSlotIds: ReadonlySet<number>;
  cardWidthPx: number;
  nowMs: number;
  onSelect: (slot: SidewalkSlot) => void;
  /** Switches the workspace to the map, offered when the slots do not form a street. */
  onShowMap: () => void;
  /** The stretches of street the ward drew for the zone; each gets its own plan. */
  stretches?: readonly ZoneStretch[];
  /** Changes on every pick of a slot, even the same one again: its stretch is brought up. */
  slotPickCount?: number;
};

/**
 * The zone's street plan: one per stretch of street the ward drew for the zone, laid out on
 * that stretch's centre line (a tab each when there are several), or one plan fitted through
 * the slots of a zone with no stretch.
 */
export function ZonePlan({ stretches = [], slotPickCount, ...props }: Props) {
  if (stretches.length === 0) return <StreetPlan {...props} />;
  return <StretchPlans stretches={stretches} slotPickCount={slotPickCount} {...props} />;
}

function StretchPlans({
  stretches,
  slotPickCount = 0,
  slots,
  features,
  selectedSlotId,
  ...rest
}: Omit<Props, 'stretches'> & { stretches: readonly ZoneStretch[] }) {
  const share = useMemo(
    () => shareOutByStretch(stretches, slots, features),
    [stretches, slots, features],
  );
  const stretchOf = (slotId: number | null) =>
    slotId == null ? -1 : share.slots.findIndex((g) => g.some((s) => s.slotId === slotId));
  // The stretch shown, by id: a stretch the ward deletes or reorders does not swap the plan.
  const [tabId, setTabId] = useState(
    () => stretches[Math.max(0, stretchOf(selectedSlotId))]!.segmentId,
  );
  // A slot picked elsewhere (the map, the search), even the one already selected, brings up its
  // stretch.
  const [seenPick, setSeenPick] = useState(slotPickCount);
  if (slotPickCount !== seenPick) {
    setSeenPick(slotPickCount);
    const i = stretchOf(selectedSlotId);
    if (i >= 0) setTabId(stretches[i]!.segmentId);
  }
  const index = Math.max(
    0,
    stretches.findIndex((s) => s.segmentId === tabId),
  );
  const here = share.slots[index]!;

  return (
    <div className="flex flex-col gap-sm">
      {stretches.length > 1 && (
        <div role="tablist" aria-label="Đoạn đường" className="flex flex-wrap gap-xs">
          {stretches.map((stretch, i) => (
            <button
              key={stretch.segmentId}
              type="button"
              role="tab"
              aria-selected={i === index}
              onClick={() => setTabId(stretch.segmentId)}
              className={tabClass(i === index)}
            >
              Đoạn {i + 1} · {share.slots[i]!.length} ô
            </button>
          ))}
        </div>
      )}
      <StreetPlan
        key={stretches[index]!.segmentId}
        {...rest}
        slots={here}
        features={share.features[index]!}
        selectedSlotId={selectedSlotId}
        axis={stretches[index]}
        emptyTitle={
          here.length === 0 && share.offStreetSlots > 0
            ? 'Không có ô nào gần đoạn đường này'
            : stretches.length > 1
              ? 'Đoạn này chưa có ô nào'
              : undefined
        }
        emptyShowsMap={here.length === 0 && share.offStreetSlots > 0}
      />
      {share.offStreet > 0 && (
        <p className="text-body-sm text-muted">
          {share.offStreet} mục nằm xa mọi đoạn của tuyến này (xem ở chế độ Bản đồ).
        </p>
      )}
    </div>
  );
}

const tabClass = (active: boolean) =>
  [
    'flex h-9 items-center rounded-full px-sm text-body-sm font-semibold ring-1',
    active
      ? 'bg-primary text-on-primary ring-primary'
      : 'bg-card text-text ring-border hover:bg-sunken',
  ].join(' ');

/**
 * Fits the slots to a street and draws them as the street plan, or
 * says why they cannot be drawn as one (no slots, or not laid out along a road).
 */
function StreetPlan({
  slots,
  zoneName,
  features,
  selectedSlotId,
  onShowMap,
  emptyTitle = 'Tuyến này chưa có ô nào',
  emptyShowsMap = false,
  axis,
  ...rest
}: Omit<Props, 'stretches' | 'slotPickCount'> & {
  emptyTitle?: string;
  emptyShowsMap?: boolean;
  axis?: ZoneStretch;
}) {
  const layout = useMemo(() => buildStreetLayout(slots, axis), [slots, axis]);
  const corridor = useMemo(
    () => (layout.kind === 'strip' ? buildCorridor(layout, features) : null),
    [layout, features],
  );

  if (layout.kind === 'empty') {
    return (
      <EmptyPavement>
        <EmptyState
          title={emptyTitle}
          icon="view-grid-outline"
          action={
            emptyShowsMap ? (
              <Button label="Bản đồ" variant="outline" fullWidth={false} onPress={onShowMap} />
            ) : undefined
          }
        />
      </EmptyPavement>
    );
  }
  if (layout.kind === 'not-a-street' || !corridor) {
    return (
      <EmptyPavement>
        <EmptyState
          icon="map-outline"
          title="Các ô ở đây không xếp thành một tuyến đường"
          description="Hãy xem ở chế độ Bản đồ."
          action={<Button label="Bản đồ" variant="outline" fullWidth={false} onPress={onShowMap} />}
        />
      </EmptyPavement>
    );
  }

  const selected = slots.find((s) => s.slotId === selectedSlotId);
  const placed =
    selected && layout.kind === 'strip'
      ? layout.placed.find((p) => p.slot.slotId === selected.slotId)
      : undefined;

  return (
    <div className="flex flex-col gap-xs">
      <CorridorPlan
        corridor={corridor}
        roadName={zoneName}
        selectedSlotId={selectedSlotId}
        selectedAlongMeters={placed ? Math.round(placed.centerMeters) : null}
        {...rest}
      />
      {corridor.offStreet.length > 0 && (
        <p className="text-body-sm text-muted">
          {corridor.offStreet.length} ô không nằm trên tuyến này (không hiển thị trên sơ đồ).
        </p>
      )}
    </div>
  );
}

/** An empty stretch of paved sidewalk with its kerb, so a street with nothing to show still reads as a street. */
function EmptyPavement({ children }: { children: ReactNode }) {
  return (
    <div className="overflow-hidden rounded-[20px] border border-border bg-card shadow-card">
      <div className={PAVING}>{children}</div>
      <div aria-hidden="true" className="sb-kerb sb-kerb-thin" />
      <div aria-hidden="true" className="h-10 bg-[#E6EAEE] dark:bg-[#1D2833]" />
    </div>
  );
}
