import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { expect, vi } from 'vitest';

import {
  distanceMeters,
  wardConfigApi,
  type WardSlot,
  type WardStreetFeature,
  type WardZone,
} from '@/features/ward-administration/ward-config-api';
import {
  axisFrame,
  featureCross,
  pathPieces,
  slotCross,
  suggestAxis,
  zoneAreaPolygon,
} from '@/features/ward-administration/components/ops/grid/street-axis';
import {
  firstFreeBay,
  freeSpot,
  layoutOnAxis,
  nearestBay,
  planRow,
  rowGapMeters,
  rowKerbMeters,
  shareOut,
  splitPieces,
  stretchCuts,
} from '@/features/ward-administration/components/ops/grid/street-plan-model';
import {
  DesignerDnd,
  DesignerPalette,
  StreetDesigner,
} from '@/features/ward-administration/components/ops/grid/StreetDesigner';
import { SlotPlanView } from '@/features/ward-administration/components/ops/grid/SlotPlanView';
import { PlacePicker } from '@/features/ward-administration/components/ops/grid/PlacePicker';
import {
  snapToPath,
  snapToSegment,
} from '@/features/ward-administration/components/ops/grid/placement';
import { areaView } from '@/features/sidewalk-slots/useSceneCamera';
import { SegmentCard } from '@/features/ward-administration/components/ops/grid/SegmentCard';
import {
  insideAreas,
  insideOwnSquare,
  joinToZone,
  keepOnOwnStretch,
  nearestEnd,
  overlapOf,
  pointInsideZone,
  stretchInsideZone,
  zoneAreaShapes,
} from '@/features/ward-administration/components/ops/grid/zone-areas';
import { useToastStore } from '@/components/feedback';

vi.mock('@/core/config/env', () => ({
  env: { apiBaseUrl: 'https://api.example.test/api', useMockApi: false, appEnv: 'test' },
  isDev: true,
  isLiveApi: true,
}));

// Goong does not render in jsdom: the stand-in shows how many zone areas it was given and lets a
// test tap near the street (inside the zone's area) or far from it.
vi.mock('@/features/ward-administration/components/SlotGridMap', () => ({
  SlotGridMap: ({
    zoneAreas,
    onMapClick,
    draft,
  }: {
    zoneAreas?: unknown[];
    draft?: { bearing?: number | null } | null;
    onMapClick?: (p: { latitude: number; longitude: number }) => void;
  }) => (
    <div>
      map
      <span aria-label="map-zone-areas">{zoneAreas?.length ?? 0}</span>
      <span aria-label="map-draft-bearing">{draft?.bearing ?? ''}</span>
      <button onClick={() => onMapClick?.({ latitude: 16.0701, longitude: 108.2205 })}>
        tap-near
      </button>
      <button onClick={() => onMapClick?.({ latitude: 16.07, longitude: 108.2202 })}>tap-in</button>
      <button onClick={() => onMapClick?.({ latitude: 16.08, longitude: 108.23 })}>
        tap-far-1
      </button>
      <button onClick={() => onMapClick?.({ latitude: 16.081, longitude: 108.231 })}>
        tap-far-2
      </button>
      {/* ~3 m west of the zone's head (EAST's start), then 107 m further west */}
      <button onClick={() => onMapClick?.({ latitude: 16.07, longitude: 108.21997 })}>
        tap-head
      </button>
      <button onClick={() => onMapClick?.({ latitude: 16.07, longitude: 108.219 })}>
        tap-west
      </button>
      {/* ~3 m east of the zone's tail (NORTH's end), then 114 m east of it */}
      <button onClick={() => onMapClick?.({ latitude: 16.0718, longitude: 108.22096 })}>
        tap-tail
      </button>
      <button onClick={() => onMapClick?.({ latitude: 16.0718, longitude: 108.222 })}>
        tap-beyond
      </button>
    </div>
  ),
}));

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

// About 100 m due east along Bạch Đằng's latitude.
const EAST = {
  startLatitude: 16.07,
  startLongitude: 108.22,
  endLatitude: 16.07,
  endLongitude: 108.220935,
};

const slot = (id: number, latitude: number, longitude: number, extra: Partial<WardSlot> = {}) =>
  ({
    slotId: id,
    slotCode: `S-${id}`,
    zoneId: 1,
    zoneName: 'Bạch Đằng',
    latitude,
    longitude,
    widthMeters: 2,
    lengthMeters: 2,
    status: 'AVAILABLE',
    source: 'WARD_DEFINED',
    hasPower: false,
    hasWater: false,
    hasTrashBin: false,
    businessCategory: null,
    canHardDelete: true,
    canEditGeometry: true,
    versionToken: `v${id}`,
    imageUrls: [],
    ...extra,
  }) as WardSlot;

const feature = (id: number, latitude: number, longitude: number) =>
  ({
    featureId: id,
    zoneId: 1,
    featureType: 'TREE',
    label: `Cây ${id}`,
    latitude,
    longitude,
    blocksBusiness: false,
    note: null,
    clearanceMeters: null,
    versionToken: `f${id}`,
  }) as WardStreetFeature;

describe('slot plan: sharing items out between stretches', () => {
  it('puts each item on the nearest stretch within 30 m, and counts the rest', () => {
    const east = axisFrame(EAST);
    const north = axisFrame({ ...EAST, startLatitude: 16.0718, endLatitude: 16.0718 });
    const near = slot(1, ...pt(east.toPoint(50, 6)));
    const pastTheEnd = slot(2, ...pt(east.toPoint(120, 6))); // 20 m past EAST's end
    const up = slot(3, ...pt(north.toPoint(10, -6)));
    const far = slot(4, 16.075, 108.2205);
    const tree = feature(9, ...pt(north.toPoint(40, 5)));

    const share = shareOut([east, north], [near, pastTheEnd, up, far], [tree]);

    expect(share.slots[0]!.map((s) => s.slotId)).toEqual([1, 2]);
    expect(share.slots[1]!.map((s) => s.slotId)).toEqual([3]);
    expect(share.features[1]!.map((f) => f.featureId)).toEqual([9]);
    expect(share.offStreet).toBe(1);
  });
});

describe('zone stretches: running on from a zone, never over one', () => {
  const NORTH_AXIS = { ...EAST, startLatitude: 16.0718, endLatitude: 16.0718 };
  const stretched = {
    zoneId: 1,
    zoneName: 'Bạch Đằng',
    streetSegments: [
      { segmentId: 1, axis: EAST, plannedSlotsA: null, plannedSlotsB: null },
      { segmentId: 2, axis: NORTH_AXIS, plannedSlotsA: null, plannedSlotsB: null },
    ],
  } as WardZone;
  const head = { latitude: 16.07, longitude: 108.22 };
  const tail = { latitude: 16.0718, longitude: 108.220935 };
  const at = (latitude: number, longitude: number) => ({ latitude, longitude });

  it("sets a line's end on the zone's tail or head and turns it to run on from there", () => {
    // Starts about 3 m from the tail and goes away: kept, first point on the tail.
    expect(joinToZone(stretched, [at(16.0718, 108.22096), at(16.0718, 108.222)])).toEqual([
      tail,
      at(16.0718, 108.222),
    ]);
    // Starts about 3 m from the head and goes away: turned, so it ends on the head.
    expect(joinToZone(stretched, [at(16.07, 108.21997), at(16.07, 108.219)])).toEqual([
      at(16.07, 108.219),
      head,
    ]);
    // Drawn towards the head: kept, last point on the head.
    expect(joinToZone(stretched, [at(16.07, 108.219), at(16.07, 108.21997)])).toEqual([
      at(16.07, 108.219),
      head,
    ]);
    // Drawn towards the tail: turned, so it starts on the tail.
    expect(joinToZone(stretched, [at(16.0718, 108.222), at(16.0718, 108.22096)])).toEqual([
      tail,
      at(16.0718, 108.222),
    ]);
  });

  it('does not pull an end more than a few metres onto the zone', () => {
    // About 11 m from the head: inside the 15 m half width, but too far to be a slip of the finger.
    const near = [at(16.07, 108.2199), at(16.07, 108.219)];
    expect(joinToZone(stretched, near)).toEqual(near);
    expect(nearestEnd(stretched, at(16.07, 108.2199))).toBeNull();
    expect(nearestEnd(stretched, at(16.07, 108.21997))).toEqual({ side: 'head', point: head });
  });

  it('leaves a line that is near neither end as it is', () => {
    const middle = [at(16.0701, 108.2205), at(16.0701, 108.2208)];
    expect(joinToZone(stretched, middle)).toEqual(middle);
    expect(joinToZone({ ...stretched, streetSegments: [] }, middle)).toEqual(middle);
  });

  it('finds the stretch a line lies along, not one it crosses or runs on from', () => {
    expect(overlapOf([at(16.07, 108.2201), at(16.07, 108.2205)], [stretched])).toEqual({
      zoneName: 'Bạch Đằng',
      segmentNumber: 1,
    });
    // On the same line but running on past the tail.
    expect(overlapOf([tail, at(16.0718, 108.222)], [stretched])).toBeNull();
    // A cross street through the middle of the first stretch.
    expect(overlapOf([at(16.0698, 108.22046), at(16.0702, 108.22046)], [stretched])).toBeNull();
    // The stretch being redrawn is left out...
    expect(overlapOf([at(16.07, 108.2201), at(16.07, 108.2205)], [stretched], 1)).toBeNull();
    // ...but not the zone's other stretches: redrawing stretch 2 over stretch 1 is an overlap.
    expect(overlapOf([at(16.07, 108.2201), at(16.07, 108.2205)], [stretched], 2)).toEqual({
      zoneName: 'Bạch Đằng',
      segmentNumber: 1,
    });
  });
});

describe('slot plan: street axis math', () => {
  it('turns along/across metres into a coordinate and back', () => {
    const frame = axisFrame(EAST);
    expect(frame.lengthMeters).toBeGreaterThan(99);
    expect(frame.lengthMeters).toBeLessThan(101);
    for (const [along, cross] of [
      [0, 0],
      [37.5, 5],
      [80, -6.5],
    ] as const) {
      const back = frame.locate(frame.toPoint(along, cross));
      expect(back.alongMeters).toBeCloseTo(along, 0);
      expect(back.crossMeters).toBeCloseTo(cross, 0);
    }
  });

  it('puts side A on the left going start to end: north of an eastbound street, west of a northbound one', () => {
    expect(axisFrame(EAST).toPoint(10, slotCross('A', 2)).latitude).toBeGreaterThan(16.07);
    expect(axisFrame(EAST).toPoint(10, slotCross('B', 2)).latitude).toBeLessThan(16.07);
    const north = axisFrame({ ...EAST, endLatitude: 16.071, endLongitude: 108.22 });
    expect(north.toPoint(10, featureCross('A')).longitude).toBeLessThan(108.22);
  });

  it('measures across from the row given, and from the two-lane kerb without one', () => {
    expect(slotCross('A', 2)).toBe(5);
    expect(slotCross('B', 3, 7.5)).toBe(-9);
    expect(featureCross('B')).toBe(-5);
    expect(featureCross('A', 7.5)).toBe(8.5);
  });

  it('reads where a side starts from its slots: the median edge, furniture left out', () => {
    const frame = axisFrame(EAST);
    const layout = layoutOnAxis(
      frame,
      [
        // Edges at 7.5 m and 7.5 m, and one stray slot at 4 m that must not move the row.
        slot(1, ...pt(frame.toPoint(10, -8.5))),
        slot(2, ...pt(frame.toPoint(20, -9)), { widthMeters: 3 }),
        slot(3, ...pt(frame.toPoint(30, -5))),
      ],
      [feature(9, ...pt(frame.toPoint(40, 6)))],
    );
    expect(rowKerbMeters(layout, 'B')).toBeCloseTo(7.5, 0);
    expect(rowKerbMeters(layout, 'A')).toBeNull();
  });

  it('suggests the street from dots on both of its sides', () => {
    const frame = axisFrame(EAST);
    const dots = [10, 30, 50, 70].flatMap((along) => [
      frame.toPoint(along, 6),
      frame.toPoint(along, -6),
    ]);
    const suggested = suggestAxis(dots)!;
    const fitted = axisFrame(suggested);
    // Runs west to east along the dots, past the outermost ones, through their middle.
    expect(suggested.endLongitude).toBeGreaterThan(suggested.startLongitude);
    expect(fitted.lengthMeters).toBeGreaterThan(65);
    for (const dot of dots) expect(Math.abs(fitted.locate(dot).crossMeters)).toBeCloseTo(6, 0);
    expect(suggestAxis(dots.slice(0, 1))).toBeNull();
  });
});

describe('slot plan: layout read from coordinates', () => {
  const frame = axisFrame(EAST);
  const slots = [
    slot(1, ...pt(frame.toPoint(40, 5))),
    slot(2, ...pt(frame.toPoint(10, 5))),
    slot(3, ...pt(frame.toPoint(20, -5))),
    // Another street, 200 m away: not drawn on this plan.
    slot(4, ...pt(frame.toPoint(20, 200))),
  ];
  const features = [feature(9, ...pt(frame.toPoint(25, -5)))];

  it('places dots from the map on their side, in their order along the street', () => {
    const layout = layoutOnAxis(frame, slots, features);
    expect(layout.slots.map((p) => [p.item.slotCode, p.side])).toEqual([
      ['S-2', 'A'],
      ['S-3', 'B'],
      ['S-1', 'A'],
    ]);
    expect(layout.features.map((p) => p.side)).toEqual(['B']);
    expect(layout.offStreet).toBe(1);
  });

  it('packs the slots first, in their order, and the free positions after them', () => {
    const layout = layoutOnAxis(frame, slots, features);
    // 8 positions: S-2 (10 m) and S-1 (40 m) take the 1st and 2nd, six are free behind them.
    const row = planRow(layout, 'A', 100, 8);
    expect(
      row.bays.map((b) => (b.item?.kind === 'slot' ? b.item.placed.item.slotCode : null)),
    ).toEqual(['S-2', 'S-1', null, null, null, null, null, null]);
    // A free position stands for the spot just past the last slot (it ends at 41 m, 1 m of gap,
    // and a 3 m slot is centred 1,5 m in).
    expect(firstFreeBay(row)?.index).toBe(2);
    expect(firstFreeBay(row)?.centerMeters).toBeCloseTo(43.5, 1);
    expect(nearestBay(row, 12)?.index).toBe(0);
    // Not planned yet: the slots in order and one free position after them.
    const open = planRow(layout, 'A', 100, null);
    expect(
      open.bays.map((b) => (b.item?.kind === 'slot' ? b.item.placed.item.slotCode : null)),
    ).toEqual(['S-2', 'S-1', null]);
  });

  it('closes up on a slot removed from between two others; the free position goes behind', () => {
    const three = [0, 1, 2].map((i) => slot(10 + i, ...pt(frame.toPoint(i * 33 + 16, 5))));
    const withoutMiddle = layoutOnAxis(frame, [three[0]!, three[2]!], []);
    const row = planRow(withoutMiddle, 'A', 100, 3);
    expect(
      row.bays.map((b) => (b.item?.kind === 'slot' ? b.item.placed.item.slotCode : null)),
    ).toEqual(['S-10', 'S-12', null]);
  });

  it('puts a new item in the widest gap when there is no room left past the last one', () => {
    // Slots at 10 m and 96 m on a 100 m street: past the last (ends 97 m) is under 4 m, so the
    // new one goes in the middle of the 11–95 m gap.
    const far = [10, 96].map((along, i) => slot(20 + i, ...pt(frame.toPoint(along, 5))));
    const row = planRow(layoutOnAxis(frame, far, []), 'A', 100, 3);
    expect(row.bays[2]!.item).toBeNull();
    expect(row.bays[2]!.centerMeters).toBeCloseTo(53, 0);
    // An empty side: the first position is at the start of the street.
    const empty = planRow(layoutOnAxis(frame, [], []), 'A', 100, 2);
    expect(empty.bays.map((b) => b.centerMeters)).toEqual([1.5, 1.5]);
  });

  it('keeps a new item as close as the slots on the row keep to each other, 1 m at most', () => {
    const rowOf = (...alongs: number[]) =>
      planRow(
        layoutOnAxis(
          frame,
          alongs.map((along, i) =>
            slot(30 + i, ...pt(frame.toPoint(along, 5)), { lengthMeters: 3 }),
          ),
          [],
        ),
        'A',
        100,
        null,
      ).bays.flatMap((b) => b.item ?? []);
    // Touching slots (8.5–11.5, 11.5–14.5): a 2 m one starts at 14.5, a 3 m one too.
    expect(freeSpot(rowOf(10, 13), 100, 2)).toBeCloseTo(15.5, 0);
    expect(freeSpot(rowOf(10, 13), 100, 3)).toBeCloseTo(16, 0);
    // Half a metre apart, and far apart (capped), and one slot alone.
    expect(rowGapMeters(rowOf(10, 13.5))).toBeCloseTo(0.5, 0);
    expect(rowGapMeters(rowOf(10, 40))).toBe(1);
    expect(rowGapMeters(rowOf(10))).toBe(1);
  });

  it('puts a new item beside the slot just added or moved, before it when the next is taken', () => {
    const rowOf = (...alongs: number[]) =>
      planRow(
        layoutOnAxis(
          frame,
          alongs.map((along, i) => slot(30 + i, ...pt(frame.toPoint(along, 5)))),
          [],
        ),
        'A',
        100,
        null,
      ).bays.flatMap((b) => b.item ?? []);
    // After the anchor (9–11 m, then 1 m), not after the last slot of the row.
    expect(freeSpot(rowOf(10, 40), 100, 2, 30)).toBeCloseTo(13, 0);
    // The next slot starts right after the anchor: before it instead.
    expect(freeSpot(rowOf(10, 12), 100, 2, 30)).toBeCloseTo(8, 0);
    // At the far end with a neighbour right before it: next to that neighbour, not in the wide
    // gap in the middle of the street.
    const crowded = freeSpot(rowOf(10, 88, 90), 91, 2, 32);
    expect(crowded).toBeGreaterThan(83);
    expect(crowded).toBeLessThan(87);
    // No anchor, or one on the other side: after the last one, as before.
    expect(freeSpot(rowOf(10, 40), 100, 2)).toBeCloseTo(43, 0);
    expect(freeSpot(rowOf(10, 40), 100, 2, 99)).toBeCloseTo(43, 0);
  });

  it('gives street furniture its own position, like a slot', () => {
    // Row B: S-3 at 20 m (0–25 m: the 1st position), a tree at 25 m (the 2nd). Four positions.
    const row = planRow(layoutOnAxis(frame, slots, features), 'B', 100, 4);
    expect(row.bays.map((b) => b.item?.kind ?? null)).toEqual(['slot', 'feature', null, null]);
  });

  it('still lays a row out when the street has no length (both ends tapped on one spot)', () => {
    const point = axisFrame(EAST).start;
    const flat = axisFrame({
      startLatitude: point.latitude,
      startLongitude: point.longitude,
      endLatitude: point.latitude,
      endLongitude: point.longitude,
    });
    const layout = layoutOnAxis(flat, [slot(1, point.latitude, point.longitude)], []);
    const row = planRow(layout, 'A', flat.lengthMeters, 3);
    expect(row.bays.map((b) => b.item?.kind ?? null)).toEqual(['slot', null, null]);
  });

  it('keeps the first slot of a side off the slot facing it across the street', () => {
    const onA = (along: number) => slot(1, ...pt(frame.toPoint(along, 5)), { lengthMeters: 3 });
    // A slot at the start of side A (0.5-3.5 m): side B's first position is no longer squarely across.
    const facing = planRow(layoutOnAxis(frame, [onA(2)], []), 'B', 100, 1).bays[0]!.centerMeters;
    expect(Math.abs(facing - 2)).toBeGreaterThanOrEqual(1.4);
    // Half a slot over: the two still overlap by half, so they read as one bay, not a mirrored pair.
    expect(Math.abs(facing - 2)).toBeLessThanOrEqual(3);
    // Far from it, nothing moves: the same spot as a street with nothing on side A.
    const clear = planRow(layoutOnAxis(frame, [onA(60)], []), 'B', 100, 1).bays[0]!.centerMeters;
    expect(clear).toBeCloseTo(
      planRow(layoutOnAxis(frame, [], []), 'B', 100, 1).bays[0]!.centerMeters,
      5,
    );
  });

  it('gives every slot a position even when more stand there than planned', () => {
    const layout = layoutOnAxis(frame, slots, features);
    const row = planRow(layout, 'A', 100, 1);
    expect(row.bays).toHaveLength(2);
    expect(row.overflow).toBe(1);
  });

  const renderPlan = (
    props: Partial<Parameters<typeof StreetDesigner>[0]> = {},
    planned: { A: number | null; B: number | null } = { A: 5, B: 5 },
  ) => {
    const layout = layoutOnAxis(frame, slots, features);
    return render(
      <DesignerDnd onDrop={vi.fn()}>
        <StreetDesigner
          frame={frame}
          layout={layout}
          rows={{
            A: planRow(layout, 'A', frame.lengthMeters, planned.A),
            B: planRow(layout, 'B', frame.lengthMeters, planned.B),
          }}
          roadName="Bạch Đằng\"
          selectedSlotId={null}
          draft={null}
          onPlace={vi.fn()}
          onSelectSlot={vi.fn()}
          onSelectFeature={vi.fn()}
          {...props}
        />
      </DesignerDnd>,
    );
  };

  it('draws every planned position: the slots, and a "+" for each free one', () => {
    const onPlace = vi.fn();
    const onSelectSlot = vi.fn();
    renderPlan({ onPlace, onSelectSlot });

    const rowA = within(screen.getByTestId('designer-row-A'));
    const codes = rowA
      .getAllByRole('button', { name: /^Ô S-/ })
      .map((b) => b.getAttribute('aria-label')!.split(',')[0]);
    expect(codes).toEqual(['Ô S-2', 'Ô S-1']);
    expect(rowA.getByRole('button', { name: /^Ô S-2/ })).toHaveTextContent('#S-2');
    expect(screen.getByText('DÃY A · 2 Ô · 2/5 VỊ TRÍ')).toBeInTheDocument();
    // The tree in row B is a card on its own position.
    expect(screen.getByText('DÃY B · 1 Ô · 1 CHƯỚNG NGẠI · 2/5 VỊ TRÍ')).toBeInTheDocument();
    expect(
      within(screen.getByTestId('designer-row-B')).getByRole('button', {
        name: /^Cây xanh: Cây 9, vị trí 2/,
      }),
    ).toHaveTextContent('CHƯỚNG NGẠI');
    // 5 positions: S-2 and S-1 first, then three free ones.
    const plus = rowA.getAllByRole('button', { name: /^Thêm vào dãy A/ });
    expect(
      plus.map((b) => b.getAttribute('aria-label')!.split(',')[1]!.trim().slice(0, 9)),
    ).toEqual(['vị trí 3 ', 'vị trí 4 ', 'vị trí 5 ']);
    fireEvent.click(rowA.getByRole('button', { name: /^Thêm vào dãy A, vị trí 3 / }));
    const menu = screen.getByRole('menu');
    fireEvent.click(within(menu).getByRole('menuitem', { name: 'Cây xanh' }));
    expect(onPlace).toHaveBeenCalledWith('A', expect.any(Number), {
      kind: 'feature',
      type: 'TREE',
    });
    // Just past S-1, which ends at 41 m.
    expect(onPlace.mock.calls[0]![1]).toBeCloseTo(43.5, 0);
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /^Ô S-3/ }));
    expect(onSelectSlot).toHaveBeenCalledWith(slots[2]);
    expect(screen.getByText(/1 mục nằm xa mọi đoạn đường/)).toBeInTheDocument();
  });

  it('keeps cards the same width on both sides, however many positions each has', () => {
    // 6 positions on side A, 3 on side B: B ends sooner instead of stretching its cards.
    renderPlan({}, { A: 6, B: 3 });
    const widthOf = (el: HTMLElement) => parseFloat(el.style.width);
    const cellA = widthOf(
      within(screen.getByTestId('designer-row-A')).getAllByRole('button', {
        name: /^Thêm vào dãy A/,
      })[0]!,
    );
    const cellB = widthOf(
      within(screen.getByTestId('designer-row-B')).getAllByRole('button', {
        name: /^Thêm vào dãy B/,
      })[0]!,
    );
    expect(cellB).toBe(cellA);
  });

  it('offers a delete × on the selected slot only', () => {
    const onDeleteSlot = vi.fn();
    renderPlan({ selectedSlotId: 2, onDeleteSlot });
    expect(screen.getAllByRole('button', { name: /^Xoá ô/ })).toHaveLength(1);
    fireEvent.click(screen.getByRole('button', { name: 'Xoá ô S-2' }));
    expect(onDeleteSlot).toHaveBeenCalledWith(slots[1]);
  });

  it('adds a tray item on a plain press, without dragging', () => {
    const onAddSlot = vi.fn();
    const onAddFeature = vi.fn();
    render(
      <DesignerDnd onDrop={vi.fn()}>
        <DesignerPalette onAddSlot={onAddSlot} onAddFeature={onAddFeature} />
      </DesignerDnd>,
    );
    fireEvent.click(screen.getByRole('button', { name: /^3 × 2 m/ }));
    expect(onAddSlot).toHaveBeenCalledWith({ alongMeters: 3, depthMeters: 2 });
    fireEvent.click(screen.getByRole('button', { name: /^Cây xanh/ }));
    expect(onAddFeature).toHaveBeenCalledWith('TREE');
  });
});

describe('slot plan: cutting a stretch where its clusters are apart', () => {
  const frame = axisFrame(EAST);
  const layoutOf = (...along: [number, number][]) =>
    layoutOnAxis(
      frame,
      along.map(([a, cross], i) => slot(i + 1, ...pt(frame.toPoint(a, cross)))),
      [],
    );

  it('cuts in the middle of a gap wider than 10 m that neither side of the street crosses', () => {
    // 2 m slots: 9-11 and 19-21 on side A, 69-71 and 79-81 on side B; nothing from 21 to 69.
    const layout = layoutOf([10, 5], [20, 5], [70, -5], [80, -5]);
    const cuts = stretchCuts(layout, frame.lengthMeters);
    expect(cuts).toHaveLength(1);
    // Coordinates are rounded to 6 decimals (~0.1 m), so the slots sit a little off their metres.
    expect(cuts[0]).toBeCloseTo(45, 0);
    // Side B filling the gap, 8 m apart, keeps the stretch whole.
    const bridged = layoutOf(
      [10, 5],
      [20, 5],
      ...[30, 40, 50, 60, 70, 80].map((a): [number, number] => [a, -5]),
    );
    expect(stretchCuts(bridged, frame.lengthMeters)).toEqual([]);
  });

  it('measures gaps between slots only: furniture neither closes a gap nor makes a piece', () => {
    const slots = [10, 20, 70, 80].map((a, i) => slot(i + 1, ...pt(frame.toPoint(a, 5))));
    // A hydrant and a lamp stand in the gap, 8 m apart: the gap is still 48 m between the slots.
    const furniture = [30, 38, 46, 54, 62].map((a, i) =>
      feature(i + 1, ...pt(frame.toPoint(a, 5))),
    );
    const cuts = stretchCuts(layoutOnAxis(frame, slots, furniture), frame.lengthMeters);
    expect(cuts).toHaveLength(1);
    expect(cuts[0]).toBeCloseTo(45, 0);
  });

  it('leaves gaps of 10 m or less, and cuts that would leave a piece under 10 m', () => {
    // 8 m between neighbours.
    expect(stretchCuts(layoutOf([10, 5], [20, 5], [30, 5]), frame.lengthMeters)).toEqual([]);
    // A 13 m gap, but its middle is 8.5 m from the start.
    expect(stretchCuts(layoutOf([1, 5], [16, 5]), frame.lengthMeters)).toEqual([]);
  });

  it('cuts the stretch into pieces that share their cut and keep its own ends', () => {
    const layout = layoutOf([10, 5], [20, 5], [70, -5], [80, -5]);
    const [first, second] = splitPieces(frame, layout, [45], { a: 5, b: null });

    expect(first!.axis.startLatitude).toBe(EAST.startLatitude);
    expect(first!.axis.startLongitude).toBe(EAST.startLongitude);
    expect(second!.axis.endLatitude).toBe(EAST.endLatitude);
    expect(second!.axis.endLongitude).toBe(EAST.endLongitude);
    expect(first!.axis.endLatitude).toBe(second!.axis.startLatitude);
    expect(first!.axis.endLongitude).toBe(second!.axis.startLongitude);
    expect(axisFrame(first!.axis).lengthMeters).toBeCloseTo(45, 0);
  });

  it('keeps a side unplanned, and shares a planned side out without changing its total', () => {
    const layout = layoutOf([10, 5], [20, 5], [70, -5], [80, -5]);
    const pieces = splitPieces(frame, layout, [45], { a: 5, b: null });
    // Side A holds two slots, in the first piece; the other three positions go by length.
    expect(pieces.map((p) => p.plannedSlotsA)).toEqual([3, 2]);
    expect(pieces.map((p) => p.plannedSlotsB)).toEqual([null, null]);

    const planned = splitPieces(frame, layout, [45], { a: 2, b: 2 });
    expect(planned.map((p) => [p.plannedSlotsA, p.plannedSlotsB])).toEqual([
      [2, 0],
      [0, 2],
    ]);
  });
});

describe('slot plan view', () => {
  const zone = {
    zoneId: 1,
    zoneName: 'Bạch Đằng',
    pricePerDay: 30000,
    availableFrom: '05:00:00',
    availableTo: '22:00:00',
    isOvernight: false,
    priceDisplayUnit: 'DAY',
    pricePerMonth: null,
    versionToken: 'z1',
    streetSegments: [],
  } as unknown as WardZone;
  const frame = axisFrame(EAST);
  // The zone with one stretch, EAST, and its positions per side.
  const onStretch = (a: number | null = null, b: number | null = null) =>
    ({
      ...zone,
      streetSegments: [{ segmentId: 1, axis: EAST, plannedSlotsA: a, plannedSlotsB: b }],
    }) as WardZone;
  // A zone that had no stretch comes back from the server with the one just added.
  const withNewStretch = (axis: typeof EAST) =>
    ({
      ...zone,
      versionToken: 'z2',
      streetSegments: [{ segmentId: 7, axis, plannedSlotsA: null, plannedSlotsB: null }],
    }) as WardZone;
  let savePlanned: ReturnType<typeof vi.spyOn>;
  beforeEach(() => {
    savePlanned = vi.spyOn(wardConfigApi, 'updateStreetSegment').mockResolvedValue(zone);
    vi.spyOn(wardConfigApi, 'addStreetSegment').mockImplementation(async (_zoneId, axis) =>
      withNewStretch(axis),
    );
  });

  const renderView = (z: WardZone, slots: WardSlot[]) =>
    render(
      <QueryClientProvider client={new QueryClient()}>
        <SlotPlanView zones={[z]} zoneId={1} slots={slots} features={[]} onRefresh={vi.fn()} />
      </QueryClientProvider>,
    );

  it('draws a zone without a saved axis from its slots, and saves that axis', async () => {
    const save = vi.spyOn(wardConfigApi, 'addStreetSegment').mockResolvedValue(zone);
    renderView(zone, [slot(1, ...pt(frame.toPoint(10, 5))), slot(2, ...pt(frame.toPoint(60, 5)))]);

    expect(screen.getByLabelText('Sơ đồ vẽ ô tuyến Bạch Đằng')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Lưu đoạn này' }));
    await waitFor(() => expect(save).toHaveBeenCalledTimes(1));
    expect(save.mock.calls[0]![0]).toBe(1);
    expect(save.mock.calls[0]![2]).toBe('z1');
  });

  it('offers to split a saved stretch at a gap between its clusters, and saves the pieces', async () => {
    const split = vi.spyOn(wardConfigApi, 'splitStreetSegment').mockResolvedValue(zone);
    renderView(onStretch(6, 4), [
      slot(1, ...pt(frame.toPoint(10, 5))),
      slot(2, ...pt(frame.toPoint(80, 5))),
    ]);

    fireEvent.click(screen.getByRole('button', { name: 'Tách thành 2 đoạn' }));

    await waitFor(() => expect(split).toHaveBeenCalledTimes(1));
    const [zoneId, segmentId, pieces, token] = split.mock.calls[0]!;
    expect([zoneId, segmentId, token]).toEqual([1, 1, 'z1']);
    expect(pieces).toHaveLength(2);
    expect(pieces[0]!.axis.startLatitude).toBe(EAST.startLatitude);
    expect(pieces[1]!.axis.endLongitude).toBe(EAST.endLongitude);
    // 6 positions on side A and 4 on side B, kept in total.
    expect(pieces.map((p) => p.plannedSlotsA)).toEqual([2, 4]);
    expect(pieces.reduce((sum, p) => sum + (p.plannedSlotsB ?? 0), 0)).toBe(4);
  });

  it('does not offer a split when the slots stand close together, or the stretch is not saved', () => {
    const close = [slot(1, ...pt(frame.toPoint(10, 5))), slot(2, ...pt(frame.toPoint(20, 5)))];
    const { unmount } = renderView(onStretch(), close);
    expect(screen.queryByRole('button', { name: /^Tách thành/ })).not.toBeInTheDocument();
    unmount();
    // Far apart, but the axis is only read from the slots, not saved yet.
    renderView(zone, [slot(1, ...pt(frame.toPoint(10, 5))), slot(2, ...pt(frame.toPoint(80, 5)))]);
    expect(screen.queryByRole('button', { name: /^Tách thành/ })).not.toBeInTheDocument();
  });

  it('asks for the two ends of the street when there is nothing to read it from', () => {
    renderView(zone, []);
    expect(screen.getByText(/Khu này chưa có đoạn đường nào/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Lưu đoạn' })).toBeDisabled();
  });

  it('saves a slot at once from a "+" cell when its spot is clear', async () => {
    vi.spyOn(wardConfigApi, 'checkPlacement').mockResolvedValue({
      boundaryVerified: true,
      issues: [],
    });
    const created = slot(50, 16.07, 108.2201);
    const create = vi
      .spyOn(wardConfigApi, 'createSlot')
      .mockResolvedValue({ slot: created, check: { boundaryVerified: true, issues: [] } });
    renderView(onStretch(), []);
    fireEvent.click(screen.getByRole('button', { name: /^Thêm vào dãy B/ }));
    fireEvent.click(screen.getByRole('menuitem', { name: '2 × 2 m' }));

    await waitFor(() => expect(create).toHaveBeenCalledTimes(1));
    const input = create.mock.calls[0]![0];
    // Dãy B of an eastbound street is its south side.
    expect(input.latitude).toBeLessThan(16.07);
    expect(input.widthMeters).toBe(2);
    expect(input.acknowledgeWarnings).toBe(false);
  });

  it('lines a new slot up with the slots already on that side of a wide street', async () => {
    vi.spyOn(wardConfigApi, 'checkPlacement').mockResolvedValue({
      boundaryVerified: true,
      issues: [],
    });
    const create = vi.spyOn(wardConfigApi, 'createSlot').mockResolvedValue({
      slot: slot(50, 16.07, 108.2201),
      check: { boundaryVerified: true, issues: [] },
    });
    renderView(onStretch(), [
      slot(1, ...pt(frame.toPoint(10, -8.5))),
      slot(2, ...pt(frame.toPoint(20, -8.5))),
    ]);
    fireEvent.click(screen.getByRole('button', { name: /^Thêm vào dãy B/ }));
    fireEvent.click(screen.getByRole('menuitem', { name: '2 × 2 m' }));

    await waitFor(() => expect(create).toHaveBeenCalledTimes(1));
    const { crossMeters } = frame.locate(create.mock.calls[0]![0]);
    expect(Math.abs(crossMeters + 8.5)).toBeLessThan(0.2);
  });

  it('adds a slot flush with a row whose slots touch, at the size picked', async () => {
    vi.spyOn(wardConfigApi, 'checkPlacement').mockResolvedValue({
      boundaryVerified: true,
      issues: [],
    });
    const create = vi.spyOn(wardConfigApi, 'createSlot').mockResolvedValue({
      slot: slot(50, 16.07, 108.2201),
      check: { boundaryVerified: true, issues: [] },
    });
    renderView(onStretch(), [
      slot(1, ...pt(frame.toPoint(10, -8.5)), { lengthMeters: 3 }),
      slot(2, ...pt(frame.toPoint(13, -8.5)), { lengthMeters: 3 }),
    ]);
    fireEvent.click(screen.getByRole('button', { name: /^Thêm vào dãy B/ }));
    fireEvent.click(screen.getByRole('menuitem', { name: '2 × 2 m' }));

    await waitFor(() => expect(create).toHaveBeenCalledTimes(1));
    const { alongMeters } = frame.locate(create.mock.calls[0]![0]);
    expect(Math.abs(alongMeters - 15.5)).toBeLessThan(0.2);
  });

  it('turns the selected slot on the map as soon as it is turned in the panel', async () => {
    vi.spyOn(wardConfigApi, 'checkPlacement').mockResolvedValue({
      boundaryVerified: true,
      issues: [],
    });
    renderView(onStretch(), [slot(1, ...pt(frame.toPoint(10, -8.5)))]);
    fireEvent.click(screen.getByRole('button', { name: /^Ô S-1,/ }));
    fireEvent.click(screen.getByRole('button', { name: '+15°' }));

    expect(await screen.findByLabelText('map-draft-bearing')).toHaveTextContent('15');
  });

  it('opens the form instead when the spot has a warning', async () => {
    vi.spyOn(wardConfigApi, 'checkPlacement').mockResolvedValue({
      boundaryVerified: true,
      issues: [
        {
          severity: 'WARN',
          code: 'slot_overlap',
          message: 'Có thể chồng lấn ô S-1',
          featureId: null,
          slotId: 1,
          distanceMeters: 1,
        },
      ],
    });
    const create = vi.spyOn(wardConfigApi, 'createSlot');
    renderView(onStretch(), []);
    fireEvent.click(screen.getByRole('button', { name: /^Thêm vào dãy A/ }));
    fireEvent.click(screen.getByRole('menuitem', { name: '3 × 3 m' }));

    expect(await screen.findByRole('heading', { name: 'Ô mới' })).toBeInTheDocument();
    expect(create).not.toHaveBeenCalled();
  });

  it('pins the axis read from the slots before the first change, so no slot changes side', async () => {
    const order: string[] = [];
    vi.spyOn(wardConfigApi, 'addStreetSegment').mockImplementation(async (_zoneId, axis) => {
      order.push('axis');
      return withNewStretch(axis);
    });
    vi.spyOn(wardConfigApi, 'checkPlacement').mockResolvedValue({
      boundaryVerified: true,
      issues: [],
    });
    vi.spyOn(wardConfigApi, 'createSlot').mockImplementation(async () => {
      order.push('slot');
      return { slot: slot(50, 16.07, 108.2201), check: { boundaryVerified: true, issues: [] } };
    });
    renderView(zone, [slot(1, ...pt(frame.toPoint(10, 5))), slot(2, ...pt(frame.toPoint(60, 5)))]);
    fireEvent.click(screen.getByRole('button', { name: /^Thêm vào dãy A/ }));
    fireEvent.click(screen.getByRole('menuitem', { name: '2 × 2 m' }));

    await waitFor(() => expect(order).toEqual(['axis', 'slot']));
    // The positions are then pinned on that new stretch, with the token its save returned.
    expect(savePlanned.mock.calls[0]![2]).toBe('z2');
  });

  it('pins the positions shown before the first change, so adding a slot adds no position', async () => {
    const order: string[] = [];
    savePlanned.mockImplementation(async () => {
      order.push('planned');
      return zone;
    });
    vi.spyOn(wardConfigApi, 'checkPlacement').mockResolvedValue({
      boundaryVerified: true,
      issues: [],
    });
    vi.spyOn(wardConfigApi, 'createSlot').mockImplementation(async () => {
      order.push('slot');
      return { slot: slot(50, 16.07, 108.2201), check: { boundaryVerified: true, issues: [] } };
    });
    // Nothing planned: row A shows its 2 slots and one free position, row B one free position.
    renderView(onStretch(), [
      slot(1, ...pt(frame.toPoint(10, 5))),
      slot(2, ...pt(frame.toPoint(60, 5))),
    ]);
    fireEvent.click(screen.getByRole('button', { name: /^Thêm vào dãy A/ }));
    fireEvent.click(screen.getByRole('menuitem', { name: '2 × 2 m' }));

    await waitFor(() => expect(order).toEqual(['planned', 'slot']));
    expect(savePlanned).toHaveBeenCalledWith(
      1,
      { segmentId: 1, axis: EAST, plannedSlotsA: 3, plannedSlotsB: 1 },
      'z1',
    );
  });

  it('leaves planned positions alone once they are set', async () => {
    vi.spyOn(wardConfigApi, 'checkPlacement').mockResolvedValue({
      boundaryVerified: true,
      issues: [],
    });
    const create = vi.spyOn(wardConfigApi, 'createSlot').mockResolvedValue({
      slot: slot(50, 16.07, 108.2201),
      check: { boundaryVerified: true, issues: [] },
    });
    renderView(onStretch(4, 2), [slot(1, ...pt(frame.toPoint(10, 5)))]);
    fireEvent.click(screen.getAllByRole('button', { name: /^Thêm vào dãy A/ })[0]!);
    fireEvent.click(screen.getByRole('menuitem', { name: '2 × 2 m' }));

    await waitFor(() => expect(create).toHaveBeenCalledTimes(1));
    expect(savePlanned).not.toHaveBeenCalled();
  });

  it("reloads the zone after pinning the positions, even when the spot's warning stops the slot", async () => {
    vi.spyOn(wardConfigApi, 'checkPlacement').mockResolvedValue({
      boundaryVerified: true,
      issues: [
        {
          severity: 'WARN',
          code: 'slot_overlap',
          message: 'Có thể chồng lấn ô S-1',
          featureId: null,
          slotId: 1,
          distanceMeters: 1,
        },
      ],
    });
    // The server now holds the positions, under a new token.
    savePlanned.mockResolvedValue({ ...onStretch(2, 1), versionToken: 'z2' } as WardZone);
    const onRefresh = vi.fn();
    render(
      <QueryClientProvider client={new QueryClient()}>
        <SlotPlanView
          zones={[onStretch()]}
          zoneId={1}
          slots={[slot(1, ...pt(frame.toPoint(10, 5)))]}
          features={[]}
          onRefresh={onRefresh}
        />
      </QueryClientProvider>,
    );
    fireEvent.click(screen.getAllByRole('button', { name: /^Thêm vào dãy A/ })[0]!);
    fireEvent.click(screen.getByRole('menuitem', { name: '2 × 2 m' }));
    await screen.findByRole('heading', { name: 'Ô mới' });
    await waitFor(() => expect(onRefresh).toHaveBeenCalled());

    // Before the reload lands, the next drop knows the positions are already pinned.
    fireEvent.click(screen.getAllByRole('button', { name: /^Thêm vào dãy B/ })[0]!);
    fireEvent.click(screen.getByRole('menuitem', { name: '2 × 2 m' }));
    await waitFor(() => expect(wardConfigApi.checkPlacement).toHaveBeenCalledTimes(2));
    expect(savePlanned).toHaveBeenCalledTimes(1);
  });

  it('places nothing on the plan while a stretch is being redrawn', async () => {
    const check = vi.spyOn(wardConfigApi, 'checkPlacement');
    renderView(onStretch(), [slot(1, ...pt(frame.toPoint(10, 5)))]);
    fireEvent.click(screen.getByRole('button', { name: 'Vẽ lại đoạn' }));
    fireEvent.click(screen.getAllByRole('button', { name: /^Thêm vào dãy A/ })[0]!);
    fireEvent.click(screen.getByRole('menuitem', { name: '2 × 2 m' }));

    await new Promise((r) => setTimeout(r, 20));
    expect(check).not.toHaveBeenCalled();
    expect(savePlanned).not.toHaveBeenCalled();
  });

  it('opens on the slot just added on the map, selected and scrolled into view', () => {
    const scroll = vi.fn();
    Element.prototype.scrollIntoView = scroll;
    const far = slot(7, ...pt(frame.toPoint(90, 5)));
    render(
      <QueryClientProvider client={new QueryClient()}>
        <SlotPlanView
          zones={[onStretch()]}
          zoneId={1}
          slots={[slot(1, ...pt(frame.toPoint(10, 5))), far]}
          features={[]}
          initialSlotId={7}
          onRefresh={vi.fn()}
        />
      </QueryClientProvider>,
    );
    expect(screen.getByRole('button', { name: /^Ô S-7/ })).toHaveAttribute('aria-pressed', 'true');
    expect(scroll).toHaveBeenCalledWith(expect.objectContaining({ inline: 'center' }));
  });

  it('adds the next slot beside the one just added or moved, not at the end of the row', async () => {
    Element.prototype.scrollIntoView = vi.fn();
    vi.spyOn(wardConfigApi, 'checkPlacement').mockResolvedValue({
      boundaryVerified: true,
      issues: [],
    });
    const create = vi.spyOn(wardConfigApi, 'createSlot').mockResolvedValue({
      slot: slot(50, 16.07, 108.2201),
      check: { boundaryVerified: true, issues: [] },
    });
    render(
      <QueryClientProvider client={new QueryClient()}>
        <SlotPlanView
          zones={[onStretch()]}
          zoneId={1}
          slots={[slot(1, ...pt(frame.toPoint(10, -5))), slot(2, ...pt(frame.toPoint(60, -5)))]}
          features={[]}
          initialSlotId={1}
          onRefresh={vi.fn()}
        />
      </QueryClientProvider>,
    );
    fireEvent.click(screen.getByRole('button', { name: /^Thêm vào dãy B/ }));
    fireEvent.click(screen.getByRole('menuitem', { name: '2 × 2 m' }));

    await waitFor(() => expect(create).toHaveBeenCalledTimes(1));
    expect(frame.locate(create.mock.calls[0]![0]).alongMeters).toBeCloseTo(13, 0);
  });

  it('keeps a move of the selected slot on its own stretch, and says so', () => {
    Element.prototype.scrollIntoView = vi.fn();
    render(
      <QueryClientProvider client={new QueryClient()}>
        <SlotPlanView
          zones={[onStretch()]}
          zoneId={1}
          slots={[slot(1, ...pt(frame.toPoint(10, -5)))]}
          features={[]}
          initialSlotId={1}
          onRefresh={vi.fn()}
        />
      </QueryClientProvider>,
    );
    fireEvent.click(screen.getByRole('button', { name: 'tap-far-1' }));
    expect(JSON.stringify(useToastStore.getState())).toContain('Ô chỉ dời trong đoạn của nó.');
  });

  // A second stretch about 200 m north of EAST.
  const NORTH = { ...EAST, startLatitude: 16.0718, endLatitude: 16.0718 };
  const twoStretches = {
    ...zone,
    streetSegments: [
      { segmentId: 1, axis: EAST, plannedSlotsA: null, plannedSlotsB: null },
      { segmentId: 2, axis: NORTH, plannedSlotsA: null, plannedSlotsB: null },
    ],
  } as WardZone;

  it('shows one plan per stretch, each with the items nearest to it', () => {
    const south = slot(1, ...pt(frame.toPoint(20, 5)));
    const north = slot(2, ...pt(axisFrame(NORTH).toPoint(30, 5)));
    const nowhere = slot(3, 16.08, 108.22);
    renderView(twoStretches, [south, north, nowhere]);

    expect(screen.getByRole('tab', { name: 'Đoạn 1 · 1 ô' })).toHaveAttribute(
      'aria-selected',
      'true',
    );
    expect(screen.getByRole('button', { name: /^Ô S-1/ })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Ô S-2/ })).not.toBeInTheDocument();
    expect(screen.getByText(/1 mục nằm xa mọi đoạn đường/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('tab', { name: 'Đoạn 2 · 1 ô' }));
    expect(screen.getByRole('button', { name: /^Ô S-2/ })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Ô S-1/ })).not.toBeInTheDocument();
  });

  it('opens on the stretch holding the slot just added on the map', () => {
    const north = slot(2, ...pt(axisFrame(NORTH).toPoint(30, 5)));
    render(
      <QueryClientProvider client={new QueryClient()}>
        <SlotPlanView
          zones={[twoStretches]}
          zoneId={1}
          slots={[slot(1, ...pt(frame.toPoint(20, 5))), north]}
          features={[]}
          initialSlotId={2}
          onRefresh={vi.fn()}
        />
      </QueryClientProvider>,
    );
    expect(screen.getByRole('tab', { name: 'Đoạn 2 · 1 ô' })).toHaveAttribute(
      'aria-selected',
      'true',
    );
    expect(screen.getByRole('button', { name: /^Ô S-2/ })).toHaveAttribute('aria-pressed', 'true');
  });

  it('starts a new stretch from "Thêm đoạn", drawn with two taps on the map', () => {
    renderView(twoStretches, []);
    fireEvent.click(screen.getByRole('button', { name: 'Thêm đoạn' }));

    expect(screen.getByRole('tab', { name: 'Đoạn 3 (đang vẽ)' })).toBeInTheDocument();
    expect(screen.getByText(/Chạm đầu và cuối đoạn mới/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Lưu đoạn' })).toBeDisabled();
  });

  it("draws the zones' areas on the small map too", () => {
    renderView(twoStretches, []);
    expect(screen.getByLabelText('map-zone-areas')).toHaveTextContent('1');
  });

  it("runs a new stretch on from the zone's head, drawn so it still ends there", async () => {
    const save = vi.spyOn(wardConfigApi, 'addStreetSegment').mockResolvedValue(twoStretches);
    useToastStore.setState(useToastStore.getInitialState());
    renderView(twoStretches, []);
    fireEvent.click(screen.getByRole('button', { name: 'Thêm đoạn' }));

    // A first tap near the head is set on the head.
    fireEvent.click(screen.getByRole('button', { name: 'tap-head' }));
    fireEvent.click(screen.getByRole('button', { name: 'tap-west' }));

    fireEvent.click(screen.getByRole('button', { name: 'Lưu đoạn' }));
    await waitFor(() => expect(save).toHaveBeenCalledTimes(1));
    expect(save.mock.calls[0]![1]).toMatchObject({
      startLatitude: 16.07,
      startLongitude: 108.219,
      endLatitude: 16.07,
      endLongitude: 108.22,
    });
  });

  it("runs a new stretch on from the zone's tail, starting exactly on it", async () => {
    const save = vi.spyOn(wardConfigApi, 'addStreetSegment').mockResolvedValue(twoStretches);
    renderView(twoStretches, []);
    fireEvent.click(screen.getByRole('button', { name: 'Thêm đoạn' }));
    fireEvent.click(screen.getByRole('button', { name: 'tap-tail' }));
    fireEvent.click(screen.getByRole('button', { name: 'tap-beyond' }));

    fireEvent.click(screen.getByRole('button', { name: 'Lưu đoạn' }));
    await waitFor(() => expect(save).toHaveBeenCalledTimes(1));
    expect(save.mock.calls[0]![1]).toMatchObject({
      startLatitude: 16.0718,
      startLongitude: 108.220935,
      endLongitude: 108.222,
    });
  });

  it('takes a new stretch away from both ends of the zone as it is, a stretch of its own', async () => {
    const save = vi.spyOn(wardConfigApi, 'addStreetSegment').mockResolvedValue(twoStretches);
    useToastStore.setState(useToastStore.getInitialState());
    renderView(twoStretches, []);
    fireEvent.click(screen.getByRole('button', { name: 'Thêm đoạn' }));
    // ~55 m from the head, then far to the north-east: crosses the first stretch, lies along nothing.
    fireEvent.click(screen.getByRole('button', { name: 'tap-near' }));
    fireEvent.click(screen.getByRole('button', { name: 'tap-far-1' }));

    expect(JSON.stringify(useToastStore.getState())).not.toContain('Chạm gần đầu hoặc cuối khu');
    fireEvent.click(screen.getByRole('button', { name: 'Lưu đoạn' }));
    await waitFor(() => expect(save).toHaveBeenCalledTimes(1));
    expect(save.mock.calls[0]![1]).toMatchObject({
      startLatitude: 16.0701,
      startLongitude: 108.2205,
      endLatitude: 16.08,
      endLongitude: 108.23,
    });
  });

  it('will not save a new stretch that lies along a stretch of the zone', () => {
    renderView(twoStretches, []);
    fireEvent.click(screen.getByRole('button', { name: 'Thêm đoạn' }));
    fireEvent.click(screen.getByRole('button', { name: 'tap-head' }));
    // 21 m east of the head: back along the stretch it starts from.
    fireEvent.click(screen.getByRole('button', { name: 'tap-in' }));

    expect(screen.getByText(/Đoạn này đè lên đoạn 1 của khu Bạch Đằng/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Lưu đoạn' })).toBeDisabled();
  });

  it('deletes the stretch shown after confirming, keeping its items', async () => {
    const remove = vi.spyOn(wardConfigApi, 'deleteStreetSegment').mockResolvedValue(zone);
    const removeSlot = vi.spyOn(wardConfigApi, 'deleteSlot');
    renderView(twoStretches, [slot(1, ...pt(frame.toPoint(20, 5)))]);
    fireEvent.click(screen.getByRole('tab', { name: /^Đoạn 2/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Xoá đoạn' }));
    expect(await screen.findByText('Xoá đoạn 2 của Bạch Đằng?')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Xoá' }));

    await waitFor(() => expect(remove).toHaveBeenCalledWith(1, 2, 'z1'));
    expect(removeSlot).not.toHaveBeenCalled();
  });

  it('deletes the selected slot after confirming', async () => {
    const s = { ...slot(1, ...pt(frame.toPoint(10, 5))), canHardDelete: true } as WardSlot;
    const remove = vi.spyOn(wardConfigApi, 'deleteSlot').mockResolvedValue(undefined);
    vi.spyOn(wardConfigApi, 'slotHistory').mockResolvedValue([]);
    renderView(onStretch(), [s]);
    fireEvent.click(screen.getByRole('button', { name: /^Ô S-1/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Xoá ô S-1' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Xoá' }));

    await waitFor(() => expect(remove).toHaveBeenCalledWith(s));
  });

  it('clears the zone: every deletable slot and every feature, keeping slots with a history', async () => {
    const free = slot(1, ...pt(frame.toPoint(10, 5)));
    const rented = { ...slot(2, ...pt(frame.toPoint(20, 5))), canHardDelete: false } as WardSlot;
    const tree = feature(9, ...pt(frame.toPoint(15, -5)));
    const removeSlot = vi.spyOn(wardConfigApi, 'deleteSlot').mockResolvedValue(undefined);
    const removeFeature = vi.spyOn(wardConfigApi, 'deleteFeature').mockResolvedValue(undefined);
    render(
      <QueryClientProvider client={new QueryClient()}>
        <SlotPlanView
          zones={[onStretch()]}
          zoneId={1}
          slots={[free, rented]}
          features={[tree]}
          onRefresh={vi.fn()}
        />
      </QueryClientProvider>,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Xoá tất cả' }));
    expect(await screen.findByText(/Xoá 1 ô và 1 chướng ngại vật/)).toBeInTheDocument();
    expect(screen.getByText(/1 ô đã có lịch sử/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Xoá' }));

    await waitFor(() => expect(removeSlot).toHaveBeenCalledTimes(1));
    expect(removeSlot).toHaveBeenCalledWith(free);
    expect(removeFeature).toHaveBeenCalledWith(tree);
  });
});

function pt(p: { latitude: number; longitude: number }): [number, number] {
  return [p.latitude, p.longitude];
}

describe('empty spot on the map', () => {
  const zone = {
    zoneId: 1,
    zoneName: 'Bạch Đằng',
    pricePerDay: 30000,
    availableFrom: '05:00:00',
    availableTo: '22:00:00',
    isOvernight: false,
    priceDisplayUnit: 'DAY',
    pricePerMonth: null,
    versionToken: 'z1',
  } as unknown as WardZone;
  const point = { latitude: 16.07, longitude: 108.2245 };
  const renderPicker = (over: Partial<Parameters<typeof PlacePicker>[0]> = {}) => {
    const props = {
      point,
      zones: [zone],
      defaultZoneId: 1,
      onPlaced: vi.fn(),
      onDetails: vi.fn(),
      onCancel: vi.fn(),
      ...over,
    };
    render(<PlacePicker {...props} />);
    return props;
  };
  const clear = { boundaryVerified: true, issues: [] };

  it('saves a slot of the picked size at once when its spot is clear', async () => {
    vi.spyOn(wardConfigApi, 'checkPlacement').mockResolvedValue(clear);
    const created = slot(50, point.latitude, point.longitude);
    const create = vi
      .spyOn(wardConfigApi, 'createSlot')
      .mockResolvedValue({ slot: created, check: clear });
    const props = renderPicker();

    expect(screen.getByRole('heading', { name: 'Ô trống' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: '3 × 2 m' }));

    await waitFor(() => expect(props.onPlaced).toHaveBeenCalledWith(created));
    expect(create).toHaveBeenCalledWith(
      expect.objectContaining({
        zoneId: 1,
        ...point,
        widthMeters: 2,
        lengthMeters: 3,
        slotCode: null,
      }),
    );
    expect(props.onDetails).not.toHaveBeenCalled();
  });

  it('opens the full form, with the picked size, when the spot has a warning', async () => {
    vi.spyOn(wardConfigApi, 'checkPlacement').mockResolvedValue({
      boundaryVerified: true,
      issues: [
        {
          severity: 'WARN',
          code: 'slot_overlap',
          message: 'Có thể chồng lấn',
          featureId: null,
          slotId: 5,
          distanceMeters: 0.5,
        },
      ],
    });
    const create = vi.spyOn(wardConfigApi, 'createSlot');
    const props = renderPicker();
    fireEvent.click(screen.getByRole('button', { name: '3 × 3 m' }));

    await waitFor(() =>
      expect(props.onDetails).toHaveBeenCalledWith(1, { widthMeters: 3, lengthMeters: 3 }),
    );
    expect(create).not.toHaveBeenCalled();
  });

  it('saves a street feature at once', async () => {
    const add = vi.spyOn(wardConfigApi, 'createFeature').mockResolvedValue({
      feature: feature(9, point.latitude, point.longitude),
      affectedSlots: [],
    });
    const props = renderPicker();
    fireEvent.click(screen.getByRole('button', { name: 'Cây xanh' }));

    await waitFor(() => expect(props.onPlaced).toHaveBeenCalledWith(null));
    expect(add).toHaveBeenCalledWith(
      expect.objectContaining({ zoneId: 1, featureType: 'TREE', label: 'Cây xanh', ...point }),
    );
  });

  it('opens the full form for another size, or drops the empty spot', () => {
    const props = renderPicker();
    fireEvent.click(screen.getByRole('button', { name: 'Ô sạp cỡ khác…' }));
    expect(props.onDetails).toHaveBeenCalledWith(1);
    fireEvent.click(screen.getByRole('button', { name: 'Bỏ ô trống' }));
    expect(props.onCancel).toHaveBeenCalled();
  });
});

describe('a spot on a picked stretch of sidewalk', () => {
  const a = { latitude: 16.07, longitude: 108.224 };
  const b = { latitude: 16.0705, longitude: 108.224 };

  it('lands on the stretch, level with the tap', () => {
    const p = snapToSegment({ latitude: 16.0702, longitude: 108.2242 }, a, b);
    expect(p).toEqual({ latitude: 16.0702, longitude: 108.224 });
  });

  it('stops at the ends of the stretch', () => {
    expect(snapToSegment({ latitude: 16.06, longitude: 108.23 }, a, b)).toEqual(a);
    expect(snapToSegment({ latitude: 16.08, longitude: 108.2 }, a, b)).toEqual(b);
  });
});

describe('the square of a zone made with a centre line of its own', () => {
  const own = {
    startLatitude: 16.07,
    startLongitude: 108.21995,
    endLatitude: 16.072,
    endLongitude: 108.21995,
  };
  const square = {
    zoneId: 7,
    zoneName: 'Lê Duẩn',
    areaAxis: own,
    areaHalfWidthMeters: 15,
    streetSegments: [],
  } as unknown as WardZone;

  it('is drawn at once, before the zone has a stretch', () => {
    const [shape] = zoneAreaShapes([square]);
    expect(shape).toMatchObject({ zoneId: 7, zoneName: 'Lê Duẩn' });
    expect(shape!.rectangles).toHaveLength(1);
  });

  it('marks where each stretch stops with a line across the street at both ends', () => {
    const stretched = {
      ...square,
      streetSegments: [
        { segmentId: 1, axis: own, plannedSlotsA: null, plannedSlotsB: null },
        {
          segmentId: 2,
          axis: { ...own, startLatitude: 16.072, endLatitude: 16.074 },
          plannedSlotsA: null,
          plannedSlotsB: null,
        },
      ],
    } as unknown as WardZone;
    const limits = zoneAreaShapes([stretched])[0]!.limits!;
    expect(limits).toHaveLength(4);
    // Each runs across the street, 15 m either side of the centre line (about 30 m in all).
    for (const [left, right] of limits) expect(distanceMeters(left!, right!)).toBeCloseTo(30, 0);
  });

  it("keeps every stretch's end lines inside the zone's area, even for a stretch off its centre", () => {
    // About 10 m east of the centre line and slanting: a line 15 m either side of the stretch
    // itself would reach past the area's edge.
    const slanted = {
      ...square,
      streetSegments: [
        {
          segmentId: 1,
          axis: {
            startLatitude: 16.0705,
            startLongitude: 108.22004,
            endLatitude: 16.0712,
            endLongitude: 108.22008,
          },
          plannedSlotsA: null,
          plannedSlotsB: null,
        },
      ],
    } as unknown as WardZone;
    const frame = axisFrame(own);
    const limits = zoneAreaShapes([slanted])[0]!.limits!;
    expect(limits).toHaveLength(2);
    for (const line of limits)
      for (const point of line) {
        const { alongMeters, crossMeters } = frame.locate(point);
        expect(Math.abs(crossMeters)).toBeLessThanOrEqual(15.01);
        expect(alongMeters).toBeGreaterThanOrEqual(-0.01);
        expect(alongMeters).toBeLessThanOrEqual(frame.lengthMeters + 0.01);
      }
  });

  it('holds a line inside it, and refuses one that leaves it', () => {
    const at = (latitude: number, longitude = 108.21995) => ({ latitude, longitude });
    expect(insideOwnSquare(square, [at(16.0705), at(16.0715)])).toBe(true);
    expect(insideOwnSquare(square, [at(16.0715), at(16.0745)])).toBe(false);
    expect(insideOwnSquare(square, [at(16.0705, 108.2204), at(16.0715, 108.2204)])).toBe(false);
  });

  it('is no limit on an older zone, which has no square of its own', () => {
    const older = { ...square, areaAxis: null } as unknown as WardZone;
    expect(
      insideOwnSquare(older, [
        { latitude: 16.5, longitude: 108.5 },
        { latitude: 16.6, longitude: 108.5 },
      ]),
    ).toBe(true);
  });
});

describe('what to do on a picked stretch', () => {
  const zones = [
    { zoneId: 1, zoneName: 'Bạch Đằng' },
    { zoneId: 2, zoneName: 'Hoàng Diệu' },
  ] as unknown as WardZone[];
  const renderCard = (over: Partial<Parameters<typeof SegmentCard>[0]> = {}) => {
    const props = {
      pieceMeters: [52.4],
      action: null,
      onChoose: vi.fn(),
      onReset: vi.fn(),
      onUndo: vi.fn(),
      zones,
      defaultZoneId: 1,
      onAddToZone: vi.fn(),
      ...over,
    };
    render(<SegmentCard {...props} />);
    return props;
  };

  it('offers spreading slots or placing them one by one, and never a new zone for the line', () => {
    const props = renderCard();
    expect(screen.getByText('Dài khoảng 52 m, đoạn thẳng')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /^Rải hàng loạt/ }));
    expect(props.onChoose).toHaveBeenCalledWith('batch');
    fireEvent.click(screen.getByRole('button', { name: /^Đặt từng ô/ }));
    expect(props.onChoose).toHaveBeenCalledWith('single');
    expect(
      screen.queryByRole('button', { name: 'Tạo khu vực mới cho đoạn này' }),
    ).not.toBeInTheDocument();
  });

  it('says why a line lying along a stretch cannot be added', () => {
    renderCard({ zones: [], blockedNote: 'Đoạn này đè lên đoạn 1 của khu Bạch Đằng.' });
    expect(screen.getByText('Đoạn này đè lên đoạn 1 của khu Bạch Đằng.')).toBeInTheDocument();
    expect(screen.queryByLabelText('Thêm vào khu có sẵn')).not.toBeInTheDocument();
  });

  it('adds the line to the zone offered first, or to another one picked', () => {
    const props = renderCard();
    fireEvent.click(screen.getByRole('button', { name: 'Thêm đoạn này vào Bạch Đằng' }));
    expect(props.onAddToZone).toHaveBeenLastCalledWith(1);
    fireEvent.click(screen.getByRole('combobox', { name: 'Thêm vào khu có sẵn' }));
    fireEvent.click(screen.getByRole('option', { name: 'Hoàng Diệu' }));
    fireEvent.click(screen.getByRole('button', { name: 'Thêm đoạn này vào Hoàng Diệu' }));
    expect(props.onAddToZone).toHaveBeenLastCalledWith(2);
  });

  it('counts the pieces of a line that bends, and spreads a batch on a straight one only', () => {
    renderCard({ pieceMeters: [40, 35, 30] });
    expect(screen.getByText('Dài khoảng 105 m, 3 khúc thẳng')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^Rải hàng loạt/ })).toBeDisabled();
    expect(screen.getByRole('button', { name: /^Đặt từng ô/ })).toBeEnabled();
    expect(screen.getByRole('button', { name: 'Thêm 3 đoạn vào Bạch Đằng' })).toBeEnabled();
  });

  it('drops the last point picked', () => {
    const props = renderCard({ pieceMeters: [40, 35] });
    fireEvent.click(screen.getByRole('button', { name: 'Bỏ điểm cuối' }));
    expect(props.onUndo).toHaveBeenCalled();
  });

  it('keeps a stretch under 10 m from becoming part of a zone', () => {
    renderCard({ pieceMeters: [6] });
    expect(screen.getByRole('button', { name: 'Thêm đoạn này vào Bạch Đằng' })).toBeDisabled();
    expect(screen.getByText(/phải dài ít nhất 10 m/)).toBeInTheDocument();
  });

  it('asks for another point when two taps landed on one spot', () => {
    renderCard({ pieceMeters: [0.2] });
    expect(screen.getByText('Hai điểm trùng nhau')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Đặt từng ô/ })).not.toBeInTheDocument();
  });

  it('folds to one line once a way is chosen, with the other way one press away', () => {
    const props = renderCard({ action: 'single' });
    fireEvent.click(screen.getByRole('button', { name: 'Đổi sang rải hàng loạt' }));
    expect(props.onChoose).toHaveBeenCalledWith('batch');
    fireEvent.click(screen.getByRole('button', { name: 'Chọn đoạn khác' }));
    expect(props.onReset).toHaveBeenCalled();
  });

  it('offers no batch from a folded line that bends', () => {
    renderCard({ action: 'single', pieceMeters: [40, 35] });
    expect(
      screen.queryByRole('button', { name: 'Đổi sang rải hàng loạt' }),
    ).not.toBeInTheDocument();
  });
});

describe("a zone's area on the map", () => {
  it('is the rectangle along a centre line, half its width either side', () => {
    const corners = zoneAreaPolygon(EAST, 15);
    const frame = axisFrame(EAST);
    const local = corners.map((c) => frame.locate(c));
    expect(local.map((p) => Math.round(p.alongMeters))).toEqual([
      0,
      Math.round(frame.lengthMeters),
      Math.round(frame.lengthMeters),
      0,
    ]);
    expect(local.map((p) => Math.round(p.crossMeters))).toEqual([15, 15, -15, -15]);
  });

  it("tells a point inside a stretch's rectangle from one outside it", () => {
    const frame = axisFrame(EAST);
    const axes = [EAST];
    expect(insideAreas(axes, 15, frame.toPoint(50, 10))).toBe(true);
    expect(insideAreas(axes, 15, frame.toPoint(50, 20))).toBe(false);
    // Just past the end is outside too.
    expect(insideAreas(axes, 15, frame.toPoint(frame.lengthMeters + 10, 0))).toBe(false);
    expect(insideAreas(axes, 25, frame.toPoint(50, 20))).toBe(true);
  });

  it('keeps a stretch of a zone that has an area wholly inside it; a zone with none takes any', () => {
    const stretch = (id: number, axis = EAST) => ({
      segmentId: id,
      axis,
      plannedSlotsA: null,
      plannedSlotsB: null,
    });
    const bare = { zoneId: 1, zoneName: 'A', streetSegments: [] } as unknown as WardZone;
    const one = { ...bare, streetSegments: [stretch(1)] } as unknown as WardZone;
    const frame = axisFrame(EAST);
    const far1 = { latitude: 16.08, longitude: 108.23 };
    const far2 = { latitude: 16.081, longitude: 108.231 };
    const in1 = frame.toPoint(10, 5);
    const in2 = frame.toPoint(90, -5);
    expect(stretchInsideZone(bare, far1, far2)).toBe(true);
    expect(pointInsideZone(bare, far1)).toBe(true);
    expect(stretchInsideZone(one, in1, in2)).toBe(true);
    // One end inside is not enough.
    expect(stretchInsideZone(one, in1, far1)).toBe(false);
    expect(pointInsideZone(one, far1)).toBe(false);
    // Redrawing its only stretch: no area yet to keep to.
    expect(stretchInsideZone(one, far1, far2, 1)).toBe(true);
    expect(zoneAreaShapes([bare, one]).map((z) => z.zoneId)).toEqual([1]);

    // An L of two stretches: both ends of a shortcut inside, its middle off the corner.
    const north = {
      startLatitude: 16.07,
      startLongitude: 108.220935,
      endLatitude: 16.0709,
      endLongitude: 108.220935,
    };
    const ell = { ...bare, streetSegments: [stretch(1), stretch(2, north)] } as unknown as WardZone;
    const foot = frame.toPoint(5, 0);
    const top = axisFrame(north).toPoint(axisFrame(north).lengthMeters - 5, 0);
    expect(pointInsideZone(ell, foot) && pointInsideZone(ell, top)).toBe(true);
    expect(stretchInsideZone(ell, foot, top)).toBe(false);
  });

  it('keeps a moved slot on the stretch it stands on, the whole of it inside', () => {
    const frame = axisFrame(EAST);
    const zone = {
      zoneId: 1,
      streetSegments: [{ segmentId: 1, axis: EAST, plannedSlotsA: null, plannedSlotsB: null }],
    } as unknown as WardZone;
    const moved = slot(1, ...pt(frame.toPoint(10, -5)), { lengthMeters: 3 });

    const inside = frame.toPoint(50, -6);
    expect(keepOnOwnStretch(zone, moved, inside)).toEqual({ point: inside, clamped: false });

    // Past the far end and far to the side: half its length short of the end, half its depth
    // short of the area's edge.
    const out = keepOnOwnStretch(zone, moved, frame.toPoint(frame.lengthMeters + 40, -60));
    const local = frame.locate(out.point);
    expect(out.clamped).toBe(true);
    expect(local.alongMeters).toBeCloseTo(frame.lengthMeters - 1.5, 0);
    expect(local.crossMeters).toBeCloseTo(-14, 0);

    // Before the start.
    const back = keepOnOwnStretch(zone, moved, frame.toPoint(-30, -5));
    expect(frame.locate(back.point).alongMeters).toBeCloseTo(1.5, 0);

    // A zone with no stretch keeps to nothing.
    const bare = { zoneId: 1, streetSegments: [] } as unknown as WardZone;
    const far = { latitude: 16.08, longitude: 108.23 };
    expect(keepOnOwnStretch(bare, moved, far)).toEqual({ point: far, clamped: false });
  });

  it('splits a line of points into its straight pieces', () => {
    const a = { latitude: 16.07, longitude: 108.224 };
    const b = { latitude: 16.0705, longitude: 108.224 };
    const c = { latitude: 16.0705, longitude: 108.225 };
    expect(pathPieces([a, b, c])).toEqual([
      [a, b],
      [b, c],
    ]);
    expect(pathPieces([a])).toEqual([]);
  });

  it('lands a tap on the nearest piece of a line that bends', () => {
    const a = { latitude: 16.07, longitude: 108.224 };
    const b = { latitude: 16.0705, longitude: 108.224 };
    const c = { latitude: 16.0705, longitude: 108.225 };
    // Beside the second (east-west) piece: lands on it, not on the first.
    expect(snapToPath({ latitude: 16.0706, longitude: 108.2245 }, [a, b, c])).toEqual({
      latitude: 16.0705,
      longitude: 108.2245,
    });
  });

  it('frames an area: its middle, as close as it fits', () => {
    const corners = zoneAreaPolygon(EAST, 15);
    const view = areaView(corners, 800, 500)!;
    expect(view.latitude).toBeCloseTo(EAST.startLatitude, 4);
    expect(view.longitude).toBeCloseTo((EAST.startLongitude + EAST.endLongitude) / 2, 4);
    // ~100 m across 700 px: a street-level zoom, kept within the map's range.
    expect(view.zoom).toBeGreaterThan(17);
    expect(view.zoom).toBeLessThanOrEqual(19);
    // A whole ward fits further out.
    const wide = areaView([corners[0]!, { latitude: 16.1, longitude: 108.3 }], 800, 500)!;
    expect(wide.zoom).toBeLessThan(view.zoom);
    expect(areaView([], 800, 500)).toBeNull();
  });
});
