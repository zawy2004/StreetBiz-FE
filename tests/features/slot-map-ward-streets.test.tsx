import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, render, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { expect, vi } from 'vitest';

import type { SidewalkSlot } from '@/core/api/side-api';
import { useWorkspaceStore } from '@/features/sidewalk-slots/workspace-store';
import { useAuthStore } from '@/store/auth-store';

const searchSlots = vi.hoisted(() => vi.fn());

vi.mock('@/core/api/side-api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/core/api/side-api')>();
  return {
    ...actual,
    sideApi: { ...actual.sideApi, searchSlots, getZone: vi.fn(() => new Promise(() => {})) },
  };
});
vi.mock('@/features/sidewalk-slots/useHolds', () => ({ useHolds: () => ({ holds: [] }) }));
vi.mock('@/features/sidewalk-slots/components/SlotMapView', () => ({
  SlotMapView: () => <p>MAP</p>,
}));

const { SlotMapScreen } = await import('@/features/sidewalk-slots/screens/SlotMapScreen');

const slot = (slotId: number, zoneId: number, zoneName: string) =>
  ({
    slotId,
    slotCode: `S-${slotId}`,
    zoneId,
    zoneName,
    latitude: 16.06,
    longitude: 108.22,
  }) as SidewalkSlot;

afterEach(() => {
  cleanup();
  useAuthStore.setState({ user: null });
  useWorkspaceStore.setState({ zoneId: null, zones: [] });
});

describe("the vendor's list of streets", () => {
  it("offers every street of the vendor's ward, not only the ones in the first view", async () => {
    useAuthStore.setState({
      user: {
        id: '5',
        fullName: 'Vendor',
        phone: '0905000101',
        password: '',
        role_code: 'VENDOR',
        wardUnitId: 10,
        account_status: 'ACTIVE',
      },
    } as never);
    searchSlots.mockImplementation(async (params: Record<string, unknown>) => {
      // The ward: three streets.
      if (params.wardUnitId === 10)
        return [
          slot(1, 8, 'Đường Trần Phú'),
          slot(2, 1, 'Đường Bạch Đằng'),
          slot(3, 2, 'Đường Hoàng Diệu'),
        ];
      // The first view: one of them, and a street of the next ward.
      if ('minLat' in params) return [slot(3, 2, 'Đường Hoàng Diệu'), slot(9, 9, 'Đường Hàm Nghi')];
      return [];
    });

    render(
      <QueryClientProvider
        client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
      >
        <MemoryRouter>
          <SlotMapScreen />
        </MemoryRouter>
      </QueryClientProvider>,
    );

    await waitFor(() =>
      expect(useWorkspaceStore.getState().zones.map((z) => z.zoneName)).toEqual([
        'Đường Bạch Đằng',
        'Đường Hoàng Diệu',
        'Đường Trần Phú',
        'Đường Hàm Nghi',
      ]),
    );
    expect(searchSlots).toHaveBeenCalledWith(
      expect.objectContaining({ wardUnitId: 10, includeUnavailable: true }),
    );
  });
});
