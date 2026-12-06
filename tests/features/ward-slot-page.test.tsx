import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { wardApi } from '@/features/ward-administration/ward-api';
import {
  wardConfigApi,
  type WardSlot,
  type WardSlotTenancy,
  type WardZone,
} from '@/features/ward-administration/ward-config-api';
import {
  remaining,
  termText,
  todayInVietnam,
} from '@/features/ward-administration/components/ops/grid/tenancy-format';
import { useAuthStore } from '@/store/auth-store';

vi.mock('@/core/config/env', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/core/config/env')>();
  return { ...actual, isLiveApi: true, env: { ...actual.env, enableAiCompliance: false } };
});

const toast = vi.hoisted(() => ({ showToast: vi.fn() }));
vi.mock('@/components/feedback', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/components/feedback')>()),
  ...toast,
}));

// Stands in for the Goong map: says which slot it picks out and which slots it was given, and
// lets a test tap another slot.
vi.mock('@/features/ward-administration/components/SlotGridMap', () => ({
  SlotGridMap: ({
    slots,
    selectedSlotId,
    focus,
    onSelectSlot,
  }: {
    slots: WardSlot[];
    selectedSlotId: number | null;
    focus?: { point: { latitude: number; longitude: number } } | null;
    onSelectSlot: (slot: WardSlot) => void;
  }) => (
    <div data-testid="slot-map">
      <p>
        map selected={String(selectedSlotId)} focus=
        {focus ? `${focus.point.latitude},${focus.point.longitude}` : 'none'}
      </p>
      <p>slots={slots.map((s) => s.slotCode).join(',')}</p>
      {slots.map((s) => (
        <button key={s.slotId} type="button" onClick={() => onSelectSlot(s)}>
          map-{s.slotCode}
        </button>
      ))}
    </div>
  ),
}));

const { SlotEditScreen } = await import('@/features/ward-administration/screens/SlotEditScreen');
const { SlotGridEditorScreen } =
  await import('@/features/ward-administration/screens/SlotGridEditorScreen');

const zone = (zoneId: number, zoneName: string) =>
  ({
    zoneId,
    zoneName,
    pricePerDay: 30000,
    availableFrom: '05:00:00',
    availableTo: '22:00:00',
    isOvernight: false,
    priceDisplayUnit: 'DAY',
    pricePerMonth: null,
    versionToken: `z${zoneId}`,
  }) as WardZone;

const slot = (over: Partial<WardSlot>): WardSlot => ({
  slotId: 1,
  slotCode: 'NVL-01',
  zoneId: 1,
  zoneName: 'Đường Nguyễn Văn Linh',
  latitude: 16.05,
  longitude: 108.22,
  widthMeters: 2,
  lengthMeters: 3,
  status: 'ACTIVE',
  source: 'WARD_DEFINED',
  hasPower: false,
  hasWater: false,
  hasTrashBin: false,
  businessCategory: null,
  canHardDelete: false,
  canEditGeometry: false,
  versionToken: 'v1',
  imageUrls: [],
  ...over,
});

const SLOTS = [
  slot({ slotId: 1, slotCode: 'NVL-01' }),
  slot({
    slotId: 2,
    slotCode: 'NVL-02',
    status: 'AVAILABLE',
    canEditGeometry: true,
    latitude: 16.0505,
  }),
  slot({ slotId: 3, slotCode: 'BD-01', zoneId: 2, zoneName: 'Đường Bạch Đằng' }),
];

const RENTED: WardSlotTenancy = {
  current: {
    contractId: 500,
    vendorName: 'Hộ kinh doanh Cô Lan',
    vendorPhone: '0905000101',
    storefrontName: 'Bánh mì & Xôi Cô Lan',
    contractStatus: 'ACTIVE',
    startDate: '2026-11-01',
    endDate: '2026-12-31',
    renewalCount: 2,
  },
  openRenewal: {
    renewalId: 7,
    status: 'PENDING',
    requestedTermDays: 90,
    currentEndDate: '2026-12-31',
    proposedEndDate: '2027-03-31',
    createdAt: '2026-12-01T02:00:00Z',
  },
  openApplication: null,
  past: [
    {
      contractId: 400,
      vendorName: 'Hộ bà Tư',
      vendorPhone: null,
      storefrontName: null,
      contractStatus: 'EXPIRED',
      startDate: '2026-05-01',
      endDate: '2026-07-30',
      renewalCount: 0,
    },
  ],
};

function Where() {
  const location = useLocation();
  return <p data-testid="where">{location.pathname + location.search}</p>;
}

const renderAt = (path: string) =>
  render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route path="/ward/slots/editor" element={<SlotGridEditorScreen />} />
          <Route path="/ward/slots/:slotId" element={<SlotEditScreen />} />
          <Route path="*" element={<p>other page</p>} />
        </Routes>
        <Where />
      </MemoryRouter>
    </QueryClientProvider>,
  );

beforeEach(() => {
  // Only Date is faked: 10:00 on 05/12/2026 in Vietnam.
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-12-05T03:00:00Z'));
  useAuthStore.setState({
    user: {
      id: '1',
      fullName: 'Ward',
      phone: '0983000001',
      password: '',
      role_code: 'WARD_AUTHORITY',
      wardUnitId: 1,
      account_status: 'ACTIVE',
    },
    sessionExpired: false,
  });
  vi.spyOn(wardApi, 'me').mockResolvedValue({
    userId: '1',
    wardId: 1,
    name: 'Ward',
    sanctionAuthorityTitle: null,
  });
  vi.spyOn(wardConfigApi, 'listZones').mockResolvedValue([
    zone(1, 'Đường Nguyễn Văn Linh'),
    zone(2, 'Đường Bạch Đằng'),
  ]);
  vi.spyOn(wardConfigApi, 'slotGrid').mockResolvedValue({
    slots: SLOTS,
    features: [],
    boundaryConfigured: true,
    clearanceCheckEnabled: false,
  });
  vi.spyOn(wardConfigApi, 'slotTenancy').mockResolvedValue(RENTED);
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
  useAuthStore.setState({ user: null, sessionExpired: false });
});

describe('slot page: who rents the slot', () => {
  it('names the tenant, the term, the end date, the renewals and the renewal waiting', async () => {
    renderAt('/ward/slots/1');

    const card = (await screen.findByText('Hộ kinh doanh Cô Lan')).closest('section')!;
    const within_ = within(card as HTMLElement);
    expect(within_.getByText('Bánh mì & Xôi Cô Lan')).toBeInTheDocument();
    expect(within_.getByRole('link', { name: /0905/ })).toHaveAttribute('href', 'tel:0905000101');
    expect(within_.getByText('01/11/2026 – 31/12/2026')).toBeInTheDocument();
    expect(within_.getByText('60 ngày (2 tháng)')).toBeInTheDocument();
    // Status chips print their label in capitals.
    expect(within_.getByText(/^còn 26 ngày$/i)).toBeInTheDocument();
    expect(within_.getByText(/^đang thuê$/i)).toBeInTheDocument();
    expect(within_.getByText('Đã gia hạn 2 lần')).toBeInTheDocument();
    expect(within_.getByText(/Đang xin gia hạn thêm 90 ngày \(3 tháng\)/)).toBeInTheDocument();
    expect(within_.getByText('31/03/2027')).toBeInTheDocument();
    expect(within_.getByRole('link', { name: /Xem hồ sơ gia hạn/ })).toHaveAttribute(
      'href',
      '/ward/inbox/renewals/7',
    );
    expect(within_.getByRole('link', { name: /Xem hợp đồng/ })).toHaveAttribute(
      'href',
      '/ward/finance/500',
    );
    // An earlier tenant, with the dates of their contract.
    expect(within_.getByRole('link', { name: 'Hộ bà Tư' })).toHaveAttribute(
      'href',
      '/ward/finance/400',
    );
    expect(within_.getByText('01/05/2026 – 30/07/2026')).toBeInTheDocument();
    expect(wardConfigApi.slotTenancy).toHaveBeenCalledWith(1);
  });

  it('shows the application waiting on a free slot', async () => {
    vi.mocked(wardConfigApi.slotTenancy).mockResolvedValue({
      current: null,
      openRenewal: null,
      openApplication: {
        applicationId: 42,
        vendorName: 'Hộ anh Nam',
        status: 'PENDING',
        requestedTermDays: 30,
        createdAt: '2026-12-03T01:00:00Z',
      },
      past: [],
    });
    renderAt('/ward/slots/2');

    expect(await screen.findByText('Đơn thuê đang chờ duyệt: Hộ anh Nam')).toBeInTheDocument();
    expect(
      screen.getByText(/Xin thuê 30 ngày \(1 tháng\), gửi ngày 03\/12\/2026/),
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Xem đơn thuê/ })).toHaveAttribute(
      'href',
      '/ward/inbox/rental-applications/42',
    );
  });

  it('says plainly when nobody rents the slot', async () => {
    vi.mocked(wardConfigApi.slotTenancy).mockResolvedValue({
      current: null,
      openRenewal: null,
      openApplication: null,
      past: [],
    });
    renderAt('/ward/slots/2');

    expect(await screen.findByText(/Ô chưa có ai thuê/)).toBeInTheDocument();
  });
});

describe('slot page: where the slot is', () => {
  it('shows a small map of the slot and its street on demand, and opens another slot tapped there', async () => {
    const user = userEvent.setup();
    renderAt('/ward/slots/1');

    await screen.findByRole('heading', { name: 'Sửa ô' });
    expect(screen.queryByTestId('slot-map')).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Xem ô trên bản đồ' }));
    const map = await screen.findByTestId('slot-map');
    // The slot first and picked out; only the slots of its own street around it.
    expect(within(map).getByText('slots=NVL-01,NVL-02')).toBeInTheDocument();
    expect(within(map).getByText('map selected=1 focus=16.05,108.22')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Mở Google Maps' })).toHaveAttribute(
      'href',
      'https://www.google.com/maps?q=16.05,108.22',
    );

    await user.click(within(map).getByRole('button', { name: 'map-NVL-02' }));
    expect(screen.getByTestId('where')).toHaveTextContent('/ward/slots/2');
  });

  it('hides the map again', async () => {
    const user = userEvent.setup();
    renderAt('/ward/slots/1');

    await user.click(await screen.findByRole('button', { name: 'Xem ô trên bản đồ' }));
    expect(await screen.findByTestId('slot-map')).toBeInTheDocument();
    await user.click(screen.getAllByRole('button', { name: 'Ẩn bản đồ' })[0]!);
    expect(screen.queryByTestId('slot-map')).not.toBeInTheDocument();
  });
});

describe('slot page: Cấu hình lại', () => {
  it('opens the map editor on this slot, picked, with its sheet open', async () => {
    const user = userEvent.setup();
    renderAt('/ward/slots/2');

    await user.click(await screen.findByRole('button', { name: 'Cấu hình lại trên lưới ô' }));

    // The editor centres on the slot and opens its sheet; the link is then dropped.
    expect(await screen.findByText('map selected=2 focus=16.0505,108.22')).toBeInTheDocument();
    expect(screen.getByDisplayValue('NVL-02')).toBeInTheDocument();
    expect(screen.getByTestId('where')).toHaveTextContent(/^\/ward\/slots\/editor$/);
  });

  it('says so when the linked slot is not on the grid', async () => {
    renderAt('/ward/slots/editor?slot=999');

    await waitFor(() =>
      expect(toast.showToast).toHaveBeenCalledWith(
        'Không tìm thấy ô này trên lưới ô, có thể ô đã bị xoá.',
      ),
    );
    await waitFor(() =>
      expect(screen.getByTestId('where')).toHaveTextContent(/^\/ward\/slots\/editor$/),
    );
    expect(screen.getByText('map selected=null focus=none')).toBeInTheDocument();
  });
});

describe('slot tenancy wording', () => {
  it('counts the days left in Vietnam time and flags the last two weeks', () => {
    // 23:30 on 04/12 UTC is already 05/12 in Vietnam.
    expect(todayInVietnam(new Date('2026-12-04T17:30:00Z'))).toBe('2026-12-05');
    expect(remaining('2026-12-31', '2026-12-05')).toEqual({ text: 'Còn 26 ngày', tone: 'ok' });
    expect(remaining('2026-12-15', '2026-12-05')).toEqual({ text: 'Còn 10 ngày', tone: 'pending' });
    expect(remaining('2026-12-05', '2026-12-05')).toEqual({
      text: 'Hết hạn hôm nay',
      tone: 'danger',
    });
    expect(remaining('2026-12-01', '2026-12-05')).toEqual({
      text: 'Đã quá hạn 4 ngày',
      tone: 'danger',
    });
  });

  it('gives whole months beside the days', () => {
    expect(termText(90)).toBe('90 ngày (3 tháng)');
    expect(termText(45)).toBe('45 ngày');
    expect(termText(7)).toBe('7 ngày');
  });
});
