import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { expect, vi } from 'vitest';

import {
  wardConfigApi,
  type WardSlot,
  type WardStreetFeature,
  type WardZone,
} from '@/features/ward-administration/ward-config-api';
import {
  axisFrame,
  featureCross,
  slotCross,
  suggestAxis,
} from '@/features/ward-administration/components/ops/grid/street-axis';
import {
  firstFreeBay,
  layoutOnAxis,
  nearestBay,
  planRow,
  shareOut,
} from '@/features/ward-administration/components/ops/grid/street-plan-model';
import {
  DesignerDnd,
  DesignerPalette,
  StreetDesigner,
} from '@/features/ward-administration/components/ops/grid/StreetDesigner';
import { SlotPlanView } from '@/features/ward-administration/components/ops/grid/SlotPlanView';
import { PlacePicker } from '@/features/ward-administration/components/ops/grid/PlacePicker';
import { snapToSegment } from '@/features/ward-administration/components/ops/grid/placement';
import { SegmentCard } from '@/features/ward-administration/components/ops/grid/SegmentCard';

vi.mock('@/core/config/env', () => ({
  env: { apiBaseUrl: 'https://api.example.test/api', useMockApi: false, appEnv: 'test' },
  isDev: true,
  isLiveApi: true,
}));

vi.mock('@/features/ward-administration/components/SlotGridMap', () => ({
  SlotGridMap: () => <div>map</div>,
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

  it('spreads the planned positions evenly and puts each slot on the nearest one', () => {
    const layout = layoutOnAxis(frame, slots, features);
    // 100 m and 8 positions: one every 12,5 m. S-2 (10 m) is on the 1st, S-1 (40 m) on the 4th.
    const row = planRow(layout, 'A', 100, 8);
    expect(row.pitchMeters).toBeCloseTo(12.5);
    expect(
      row.bays.map((b) => (b.item?.kind === 'slot' ? b.item.placed.item.slotCode : null)),
    ).toEqual(['S-2', null, null, 'S-1', null, null, null, null]);
    expect(firstFreeBay(row)?.centerMeters).toBeCloseTo(18.75);
    expect(nearestBay(row, 33)?.index).toBe(2);
    // Not planned yet: the slots in order and one free position after them.
    const open = planRow(layout, 'A', 100, null);
    expect(
      open.bays.map((b) => (b.item?.kind === 'slot' ? b.item.placed.item.slotCode : null)),
    ).toEqual(['S-2', 'S-1', null]);
  });

  it('leaves a free position where a slot between two others was removed', () => {
    const three = [0, 1, 2].map((i) => slot(10 + i, ...pt(frame.toPoint(i * 33 + 16, 5))));
    const withoutMiddle = layoutOnAxis(frame, [three[0]!, three[2]!], []);
    const row = planRow(withoutMiddle, 'A', 100, 3);
    expect(
      row.bays.map((b) => (b.item?.kind === 'slot' ? b.item.placed.item.slotCode : null)),
    ).toEqual(['S-10', null, 'S-12']);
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
    // 5 positions, 20 m apart: S-2 (10 m) on the 1st, S-1 (40 m) on the 3rd.
    const plus = rowA.getAllByRole('button', { name: /^Thêm vào dãy A/ });
    expect(plus).toHaveLength(3);
    fireEvent.click(rowA.getByRole('button', { name: /^Thêm vào dãy A, vị trí 2 / }));
    const menu = screen.getByRole('menu');
    fireEvent.click(within(menu).getByRole('menuitem', { name: 'Cây xanh' }));
    expect(onPlace).toHaveBeenCalledWith('A', expect.any(Number), {
      kind: 'feature',
      type: 'TREE',
    });
    expect(onPlace.mock.calls[0]![1]).toBeCloseTo(frame.lengthMeters * 0.3, 0);
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /^Ô S-3/ }));
    expect(onSelectSlot).toHaveBeenCalledWith(slots[2]);
    expect(screen.getByText(/1 mục nằm xa mọi đoạn đường/)).toBeInTheDocument();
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

describe('what to do on a picked stretch', () => {
  it('offers spreading slots, placing them one by one, or a new zone for it', () => {
    const onChoose = vi.fn();
    const onNewZone = vi.fn();
    render(
      <SegmentCard
        meters={52.4}
        action={null}
        onChoose={onChoose}
        onReset={vi.fn()}
        onNewZone={onNewZone}
      />,
    );
    expect(screen.getByText('Dài khoảng 52 m')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /^Rải hàng loạt/ }));
    expect(onChoose).toHaveBeenCalledWith('batch');
    fireEvent.click(screen.getByRole('button', { name: /^Đặt từng ô/ }));
    expect(onChoose).toHaveBeenCalledWith('single');
    fireEvent.click(screen.getByRole('button', { name: 'Tạo khu vực mới cho đoạn này' }));
    expect(onNewZone).toHaveBeenCalled();
  });

  it('keeps a stretch under 10 m from becoming a zone or part of one', () => {
    render(
      <SegmentCard
        meters={6}
        action={null}
        onChoose={vi.fn()}
        onReset={vi.fn()}
        onNewZone={vi.fn()}
        addToZone={{ zoneName: 'Bạch Đằng', onAdd: vi.fn() }}
      />,
    );
    expect(screen.getByRole('button', { name: 'Tạo khu vực mới cho đoạn này' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Thêm làm đoạn mới của Bạch Đằng' })).toBeDisabled();
    expect(screen.getByText(/phải dài ít nhất 10 m/)).toBeInTheDocument();
  });

  it('asks for another end when both taps landed on one spot', () => {
    render(
      <SegmentCard
        meters={0.2}
        action={null}
        onChoose={vi.fn()}
        onReset={vi.fn()}
        onNewZone={vi.fn()}
      />,
    );
    expect(screen.getByText('Hai điểm trùng nhau')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Đặt từng ô/ })).not.toBeInTheDocument();
  });

  it('folds to one line once a way is chosen, with the other way one press away', () => {
    const onChoose = vi.fn();
    const onReset = vi.fn();
    render(
      <SegmentCard
        meters={52.4}
        action="single"
        onChoose={onChoose}
        onReset={onReset}
        onNewZone={vi.fn()}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Đổi sang rải hàng loạt' }));
    expect(onChoose).toHaveBeenCalledWith('batch');
    fireEvent.click(screen.getByRole('button', { name: 'Chọn đoạn khác' }));
    expect(onReset).toHaveBeenCalled();
  });
});
