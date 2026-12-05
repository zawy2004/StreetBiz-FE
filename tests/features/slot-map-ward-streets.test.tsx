import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, render, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { expect, vi } from 'vitest';

import type { SidewalkSlot } from '@/core/api/side-api';
import { useWorkspaceStore } from '@/features/sidewalk-slots/workspace-store';
import { useAuthStore } from '@/store/auth-store';

const searchSlots = vi.hoisted(() => vi.fn());
const listWardZones = vi.hoisted(() => vi.fn());
const registration = vi.hoisted(() => ({ current: null as { wardUnitId: number } | null }));

vi.mock('@/core/api/side-api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/core/api/side-api')>();
  return {
    ...actual,
    sideApi: {
      ...actual.sideApi,
      searchSlots,
      listWardZones,
      getZone: vi.fn(() => new Promise(() => {})),
    },
  };
});
vi.mock('@/features/sidewalk-slots/useHolds', () => ({
  useHolds: () => ({ holds: [] }),
  useApprovedRegistration: () => registration.current,
}));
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
  registration.current = null;
  listWardZones.mockReset();
  useAuthStore.setState({ user: null });
  useWorkspaceStore.setState({ zoneId: null, zones: [] });
});

describe("the vendor's list of streets", () => {
  const renderScreen = () =>
    render(
      <QueryClientProvider
        client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
      >
        <MemoryRouter>
          <SlotMapScreen />
        </MemoryRouter>
      </QueryClientProvider>,
    );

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
    // The ward: three streets, Trần Phú with no slot yet.
    listWardZones.mockResolvedValue([
      { zoneId: 8, zoneName: 'Đường Trần Phú' },
      { zoneId: 1, zoneName: 'Đường Bạch Đằng' },
      { zoneId: 2, zoneName: 'Đường Hoàng Diệu' },
    ]);
    searchSlots.mockImplementation(async (params: Record<string, unknown>) =>
      // The first view: one of them, and a street of the next ward.
      'minLat' in params ? [slot(3, 2, 'Đường Hoàng Diệu'), slot(9, 9, 'Đường Hàm Nghi')] : [],
    );

    renderScreen();

    await waitFor(() =>
      expect(useWorkspaceStore.getState().zones.map((z) => z.zoneName)).toEqual([
        'Đường Bạch Đằng',
        'Đường Hoàng Diệu',
        'Đường Trần Phú',
        'Đường Hàm Nghi',
      ]),
    );
    expect(listWardZones).toHaveBeenCalledWith(10);
    // The street opened first is the ward's first by name.
    await waitFor(() => expect(useWorkspaceStore.getState().zoneId).toBe(1));
  });

  it("lists the ward of the vendor's approved registration before the account's", async () => {
    useAuthStore.setState({
      user: { id: '5', role_code: 'VENDOR', wardUnitId: 10, account_status: 'ACTIVE' },
    } as never);
    registration.current = { wardUnitId: 11 };
    listWardZones.mockResolvedValue([{ zoneId: 9, zoneName: 'Đường Hàm Nghi' }]);
    searchSlots.mockResolvedValue([]);

    renderScreen();

    await waitFor(() => expect(listWardZones).toHaveBeenCalledWith(11));
    expect(listWardZones).not.toHaveBeenCalledWith(10);
  });
});
