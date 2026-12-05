import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { expect, vi } from 'vitest';

import type { SidewalkSlot, StreetFeature, ZoneStretch } from '@/core/api/side-api';
import { ZonePlan } from '@/features/sidewalk-slots/components/ZonePlan';
import { NO_FILTERS } from '@/features/sidewalk-slots/slot-stats';
import { shareOutByStretch } from '@/features/sidewalk-slots/zone-stretches';

// About 107 m running east, and a second one about 200 m north of it.
const EAST: ZoneStretch = {
  segmentId: 1,
  startLatitude: 16.06,
  startLongitude: 108.22,
  endLatitude: 16.06,
  endLongitude: 108.221,
};
const NORTH: ZoneStretch = { ...EAST, segmentId: 2, startLatitude: 16.0618, endLatitude: 16.0618 };

const slot = (slotId: number, latitude: number, longitude: number) =>
  ({
    slotId,
    slotCode: `S-0${slotId}`,
    zoneId: 1,
    zoneName: 'Bạch Đằng',
    wardUnitId: 10,
    latitude,
    longitude,
    widthMeters: 2,
    lengthMeters: 2,
    slotStatus: 'AVAILABLE',
    source: 'WARD_DEFINED',
    pricePerDay: 20000,
    availableFrom: null,
    availableTo: null,
    distanceMeters: null,
    imageUrls: [],
    hasPower: false,
    hasWater: false,
    hasTrashBin: false,
    businessCategory: null,
    tenantName: null,
    holdExpiresAt: null,
    priceDisplayUnit: 'DAY',
    pricePerMonth: null,
  }) as unknown as SidewalkSlot;

const tree = (featureId: number, latitude: number, longitude: number): StreetFeature => ({
  featureId,
  featureType: 'TREE',
  label: 'Cây xanh',
  latitude,
  longitude,
  blocksBusiness: false,
  note: null,
});

// Two on the east stretch (one 15 m past its end), one on the north one, one far from both.
const slots = [
  slot(1, 16.06005, 108.2203),
  slot(2, 16.05995, 108.22114),
  slot(3, 16.06185, 108.2205),
  slot(4, 16.07, 108.22),
];

afterEach(cleanup);

describe("the vendor's plan of a zone drawn as several stretches", () => {
  it('puts each slot and feature on the nearest stretch within 30 m', () => {
    const share = shareOutByStretch([EAST, NORTH], slots, [tree(9, 16.06175, 108.2207)]);

    expect(share.slots.map((g) => g.map((s) => s.slotId))).toEqual([[1, 2], [3]]);
    expect(share.features[1]!.map((f) => f.featureId)).toEqual([9]);
    expect(share.offStreet).toBe(1);
  });

  const plan = (
    stretches: ZoneStretch[],
    selectedSlotId: number | null = null,
    zoneSlots: SidewalkSlot[] = slots,
    {
      features = [],
      slotPickCount = 0,
    }: { features?: StreetFeature[]; slotPickCount?: number } = {},
  ) => (
    <ZonePlan
      zoneName="Bạch Đằng"
      slots={zoneSlots}
      features={features}
      slotPickCount={slotPickCount}
      filters={NO_FILTERS}
      showFeatures
      selectedSlotId={selectedSlotId}
      myHeldSlotIds={new Set()}
      cardWidthPx={96}
      nowMs={Date.parse('2026-12-05T03:00:00Z')}
      onSelect={vi.fn()}
      onShowMap={vi.fn()}
      stretches={stretches}
    />
  );

  it('draws one plan per stretch, with a tab each', () => {
    render(plan([EAST, NORTH]));

    expect(screen.getByRole('tab', { name: 'Đoạn 1 · 2 ô' }).getAttribute('aria-selected')).toBe(
      'true',
    );
    expect(screen.queryByTestId('slot-card-S-01')).not.toBeNull();
    expect(screen.queryByTestId('slot-card-S-03')).toBeNull();
    expect(screen.getByText(/1 mục nằm xa mọi đoạn của tuyến này/)).not.toBeNull();

    fireEvent.click(screen.getByRole('tab', { name: 'Đoạn 2 · 1 ô' }));
    expect(screen.queryByTestId('slot-card-S-03')).not.toBeNull();
    expect(screen.queryByTestId('slot-card-S-01')).toBeNull();
  });

  it('brings up the stretch of a slot picked on the map, even the one already selected', () => {
    const { rerender } = render(plan([EAST, NORTH]));
    rerender(plan([EAST, NORTH], 3, slots, { slotPickCount: 1 }));
    const second = () => screen.getByRole('tab', { name: 'Đoạn 2 · 1 ô' });
    expect(second().getAttribute('aria-selected')).toBe('true');

    // The vendor looks at stretch 1, then picks the same slot again.
    fireEvent.click(screen.getByRole('tab', { name: 'Đoạn 1 · 2 ô' }));
    rerender(plan([EAST, NORTH], 3, slots, { slotPickCount: 2 }));
    expect(second().getAttribute('aria-selected')).toBe('true');
  });

  it('keeps the stretch shown when the ward removes another one', () => {
    const { rerender } = render(plan([EAST, NORTH]));
    fireEvent.click(screen.getByRole('tab', { name: 'Đoạn 2 · 1 ô' }));
    const third = { ...NORTH, segmentId: 3, startLatitude: 16.065, endLatitude: 16.065 };
    rerender(plan([NORTH, third]));

    expect(screen.queryByTestId('slot-card-S-03')).not.toBeNull();
  });

  it('draws both sides of a stretch whose slots are all on one side', () => {
    // South of EAST, heading east: right of it, row B.
    render(plan([EAST], null, [slot(2, 16.05995, 108.2205)]));

    expect(screen.getByText('DÃY A · 0 Ô')).not.toBeNull();
    expect(screen.getByText('DÃY B · 1 Ô')).not.toBeNull();
  });

  it('draws a feature up to 30 m past the end of its stretch, and counts the ones on no plan', () => {
    render(
      plan([EAST], null, slots.slice(0, 1), {
        // 28 m past EAST's end, and far from it.
        features: [tree(7, 16.06005, 108.22126), tree(8, 16.07, 108.23)],
      }),
    );

    expect(screen.queryByTestId('feature-card-7')).not.toBeNull();
    expect(screen.queryByTestId('feature-card-8')).toBeNull();
    expect(screen.getByText(/1 mục nằm xa mọi đoạn/)).not.toBeNull();
  });

  it('says so when a stretch has no slot near it but the zone has some far away', () => {
    render(plan([EAST], null, [slot(4, 16.07, 108.22)]));

    expect(screen.getByText('Không có ô nào gần đoạn đường này')).not.toBeNull();
    expect(screen.getByRole('button', { name: 'Bản đồ' })).not.toBeNull();
  });

  it("lays a stretch out on the ward's centre line: left of it row A, right of it row B", () => {
    // Two slots: a line fitted through them would put both in one row.
    render(plan([EAST], null, slots.slice(0, 2)));

    expect(screen.queryByRole('tablist')).toBeNull();
    expect(screen.getByText('DÃY A · 1 Ô')).not.toBeNull();
    expect(screen.getByText('DÃY B · 1 Ô')).not.toBeNull();
    expect(screen.getByText('Cuối tuyến · 123 m')).not.toBeNull();
  });

  it('fits a line through the slots of a zone the ward drew no stretch for', () => {
    render(plan([], null, slots.slice(0, 2)));

    expect(screen.getByText('DÃY Ô · 2 Ô')).not.toBeNull();
  });
});
