import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import {
  AreaCard,
  FirstAreaPointCard,
} from '@/features/ward-administration/components/ops/grid/AreaCard';
import {
  axisOfEnds,
  leftOutsideArea,
} from '@/features/ward-administration/components/ops/grid/area-redraw';
import type {
  WardSlot,
  WardZone,
  ZoneStreetAxis,
} from '@/features/ward-administration/ward-config-api';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

// A street along lng 108.22, ~0.0001° of latitude ≈ 11 m.
const line = (fromLat: number, toLat: number, lng = 108.22): ZoneStreetAxis => ({
  startLatitude: fromLat,
  startLongitude: lng,
  endLatitude: toLat,
  endLongitude: lng,
});

const zoneOf = (over: Partial<WardZone>): WardZone =>
  ({
    zoneId: 1,
    zoneName: 'Bạch Đằng',
    areaHalfWidthMeters: 15,
    areaAxis: line(16.05, 16.051),
    streetSegments: [],
    ...over,
  }) as WardZone;

const slotAt = (code: string, latitude: number, longitude = 108.22, zoneId = 1): WardSlot =>
  ({
    slotId: Number(code.replace(/\D/g, '')),
    slotCode: code,
    zoneId,
    latitude,
    longitude,
  }) as WardSlot;

describe('a zone area redrawn on the map', () => {
  it('takes the two taps, in order, as the centre line', () => {
    expect(
      axisOfEnds([
        { latitude: 16.05, longitude: 108.22 },
        { latitude: 16.06, longitude: 108.23 },
      ]),
    ).toEqual({
      startLatitude: 16.05,
      startLongitude: 108.22,
      endLatitude: 16.06,
      endLongitude: 108.23,
    });
  });

  it('leaves nothing out when the new area holds every stretch and slot', () => {
    const zone = zoneOf({
      streetSegments: [
        { segmentId: 7, axis: line(16.0502, 16.0508), plannedSlotsA: null, plannedSlotsB: null },
      ],
    });
    const left = leftOutsideArea(zone, line(16.0495, 16.052), [slotAt('S-1', 16.0505, 108.2201)]);
    expect(left).toEqual({ stretches: [], slots: [] });
  });

  it('names each stretch the new area would leave out, by its number in the zone', () => {
    const zone = zoneOf({
      streetSegments: [
        { segmentId: 7, axis: line(16.0501, 16.0504), plannedSlotsA: null, plannedSlotsB: null },
        { segmentId: 8, axis: line(16.0506, 16.0509), plannedSlotsA: null, plannedSlotsB: null },
      ],
    });
    // Covers only the first one.
    expect(leftOutsideArea(zone, line(16.05, 16.0505), []).stretches).toEqual([2]);
    // A stretch only half inside is out too.
    expect(leftOutsideArea(zone, line(16.05, 16.0507), []).stretches).toEqual([2]);
  });

  it('holds a slot that stood inside the old area, but not one already outside it', () => {
    const zone = zoneOf({});
    const slots = [
      slotAt('S-1', 16.0508), // inside the old area, outside a shorter one
      slotAt('S-2', 16.06), // ~1 km north: outside already
      slotAt('S-3', 16.0502), // inside both
      slotAt('X-4', 16.0508, 108.22, 2), // another zone's slot
    ];
    expect(leftOutsideArea(zone, line(16.05, 16.0505), slots).slots).toEqual(['S-1']);
  });

  it('holds a slot as far as the half width either side, not further', () => {
    const zone = zoneOf({});
    // ~10.7 m and ~32 m east of the line.
    const slots = [slotAt('S-1', 16.0503, 108.2201), slotAt('S-2', 16.0503, 108.2203)];
    // The new line moved 0.0001° east: S-1 is now on it; S-2 was never inside.
    expect(leftOutsideArea(zone, line(16.05, 16.051, 108.2201), slots).slots).toEqual([]);
    // Moved west instead: S-1 is ~21 m off it, out.
    expect(leftOutsideArea(zone, line(16.05, 16.051, 108.2199), slots).slots).toEqual(['S-1']);
  });

  it('on a zone with no area yet holds every slot it has', () => {
    const zone = zoneOf({ areaAxis: null });
    const slots = [slotAt('S-1', 16.06), slotAt('S-2', 16.0502)];
    expect(leftOutsideArea(zone, line(16.05, 16.0505), slots).slots).toEqual(['S-1']);
  });

  it('on a zone made before areas reads the old area from its stretches', () => {
    const zone = zoneOf({
      areaAxis: null,
      streetSegments: [
        { segmentId: 7, axis: line(16.05, 16.0505), plannedSlotsA: null, plannedSlotsB: null },
      ],
    });
    const slots = [slotAt('S-1', 16.0504), slotAt('S-2', 16.06)];
    // S-1 sat along the stretch; S-2 was nowhere near it, so it is not held.
    expect(leftOutsideArea(zone, line(16.05, 16.0505), slots)).toEqual({
      stretches: [],
      slots: [],
    });
    expect(leftOutsideArea(zone, line(16.0505, 16.052), slots)).toEqual({
      stretches: [1],
      slots: ['S-1'],
    });
  });
});

describe('the card for an area drawn on the map', () => {
  const zones = [
    zoneOf({ zoneId: 1, zoneName: 'Bạch Đằng' }),
    zoneOf({ zoneId: 2, zoneName: 'Hoàng Diệu', areaAxis: line(16.07, 16.071) }),
  ];
  const ends = (toLat: number) =>
    [
      { latitude: 16.05, longitude: 108.22 },
      { latitude: toLat, longitude: 108.22 },
    ] as const;
  const renderCard = (over: Partial<Parameters<typeof AreaCard>[0]> = {}) => {
    const props = {
      ends: ends(16.0512),
      zones,
      slots: [] as WardSlot[],
      defaultZoneId: 1,
      onNewZone: vi.fn(),
      onExtend: vi.fn(),
      onReset: vi.fn(),
      ...over,
    };
    render(<AreaCard {...props} />);
    return props;
  };

  it('measures the line and offers a new zone or a wider one', () => {
    const props = renderCard();
    expect(screen.getByText('Tim khu dài khoảng 133 m')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Tạo khu vực mới từ vùng này' }));
    expect(props.onNewZone).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole('button', { name: 'Mở rộng Bạch Đằng' }));
    expect(props.onExtend).toHaveBeenLastCalledWith(1);
  });

  it('extends another zone picked in the list', () => {
    // Hoàng Diệu is ~2 km away: its slots and stretches (none) do not stop it, the server checks the rest.
    const props = renderCard();
    fireEvent.click(screen.getByRole('combobox', { name: 'Mở rộng khu có sẵn' }));
    fireEvent.click(screen.getByRole('option', { name: 'Hoàng Diệu' }));
    fireEvent.click(screen.getByRole('button', { name: 'Mở rộng Hoàng Diệu' }));
    expect(props.onExtend).toHaveBeenLastCalledWith(2);
  });

  it('keeps a line under 10 m from becoming a zone or an area', () => {
    renderCard({ ends: ends(16.05005) });
    expect(screen.getByText(/phải cách nhau ít nhất 10 m/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Tạo khu vực mới từ vùng này' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Mở rộng Bạch Đằng' })).toBeDisabled();
  });

  it('will not extend a zone past one of its slots, and says which', () => {
    renderCard({
      ends: ends(16.0504),
      slots: [slotAt('S-1', 16.0508), slotAt('S-2', 16.0509)],
    });
    expect(screen.getByText(/2 ô sẽ nằm ngoài vùng mới \(S-1, S-2\)/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Mở rộng Bạch Đằng' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Tạo khu vực mới từ vùng này' })).toBeEnabled();
  });

  it('shows only the first five slots left out', () => {
    const slots = Array.from({ length: 7 }, (_, i) => slotAt(`S-${i + 1}`, 16.0506 + i * 0.00005));
    renderCard({ ends: ends(16.0504), slots });
    expect(
      screen.getByText(/7 ô sẽ nằm ngoài vùng mới \(S-1, S-2, S-3, S-4, S-5, …\)/),
    ).toBeInTheDocument();
  });

  it('has nothing to extend in a ward with no zone yet', () => {
    renderCard({ zones: [], defaultZoneId: null });
    expect(screen.queryByLabelText('Mở rộng khu có sẵn')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Tạo khu vực mới từ vùng này' })).toBeEnabled();
  });

  it('starts over on "Vẽ lại"', () => {
    const props = renderCard();
    fireEvent.click(screen.getByRole('button', { name: 'Vẽ lại' }));
    expect(props.onReset).toHaveBeenCalled();
  });

  it('lets a stray first end be taken back', () => {
    const undo = vi.fn();
    render(<FirstAreaPointCard onUndo={undo} />);
    fireEvent.click(screen.getByRole('button', { name: 'Bỏ điểm này' }));
    expect(undo).toHaveBeenCalled();
  });
});
