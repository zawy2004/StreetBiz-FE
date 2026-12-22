import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { vi } from 'vitest';
import type { ReactElement } from 'react';
import { ApiError } from '@/core/api';
import { useToastStore } from '@/components/feedback';
import { wardApi } from '@/features/ward-administration/ward-api';
import {
  wardConfigApi,
  type PlacementCheck,
  type WardPenaltyType,
  type WardSlot,
  type WardSlotGrid,
  type WardStreetFeature,
  type WardZone,
  type ZonePriceSuggestion,
} from '@/features/ward-administration/ward-config-api';
import { PenaltyScheduleScreen } from '@/features/ward-administration/screens/PenaltyScheduleScreen';
import { PricingScheduleScreen } from '@/features/ward-administration/screens/PricingScheduleScreen';
import { SlotGridEditorScreen } from '@/features/ward-administration/screens/SlotGridEditorScreen';
import { mapPlacing } from '@/features/ward-administration/components/ops/grid/map-placing';
import { useAuthStore } from '@/store/auth-store';

vi.mock('@/core/config/env', () => ({
  env: {
    apiBaseUrl: 'https://api.example.test/api',
    useMockApi: false,
    appEnv: 'test',
    enableAiCompliance: true,
  },
  isDev: true,
  isLiveApi: true,
}));

const insufficientDataSuggestion: ZonePriceSuggestion = {
  zoneId: 1,
  zoneName: 'Đường Nguyễn Văn Linh',
  currentPricePerDay: 30000,
  windowDays: 90,
  slotCount: 0,
  occupiedSlotDays: 0,
  availableSlotDays: 0,
  occupancyPercent: 0,
  applicationsInWindow: 0,
  rejectedApplications: 0,
  pendingApplications: 0,
  activeHolds: 0,
  direction: 'INSUFFICIENT_DATA',
  baselinePricePerDay: 30000,
  suggestedPricePerDay: 30000,
  minAllowedPricePerDay: 30000,
  maxAllowedPricePerDay: 30000,
  explanation: '[Hệ thống, không dùng AI] Tuyến chưa có ô nào để tính tỉ lệ lấp đầy.',
  isAiGenerated: false,
  aiLogId: null,
};

// Goong does not render in jsdom; the stand-in exposes the taps the screen needs. "map-click-double"
// replays what goong-map-react really does: two onClick calls for one physical tap.
vi.mock('@/features/ward-administration/components/SlotGridMap', () => ({
  SlotGridMap: ({
    onMapClick,
    focus,
    zoneAreas,
  }: {
    onMapClick: (p: { latitude: number; longitude: number }) => void;
    focus?: { key: number; area?: unknown[] } | null;
    zoneAreas?: { zoneName: string; rectangles: unknown[] }[];
  }) => (
    <>
      <output aria-label="map-focus-area">{focus?.area ? focus.area.length : 'none'}</output>
      <output aria-label="map-zone-areas">
        {(zoneAreas ?? []).map((z) => `${z.zoneName}:${z.rectangles.length}`).join(',')}
      </output>
      {/* ~32 m east of map-click-far: a third point, the line bends */}
      <button type="button" onClick={() => onMapClick({ latitude: 16.0503, longitude: 108.2203 })}>
        map-click-east
      </button>
      <button type="button" onClick={() => onMapClick({ latitude: 16.05, longitude: 108.22 })}>
        map-click
      </button>
      <button
        type="button"
        onClick={() => {
          onMapClick({ latitude: 16.05, longitude: 108.22 });
          onMapClick({ latitude: 16.05, longitude: 108.22 });
        }}
      >
        map-click-double
      </button>
      {/* ~33 m north of map-click */}
      <button type="button" onClick={() => onMapClick({ latitude: 16.0503, longitude: 108.22 })}>
        map-click-far
      </button>
      {/* ~1.7 m north of map-click: shorter than a 2 m slot, but clearly a second point */}
      <button type="button" onClick={() => onMapClick({ latitude: 16.050015, longitude: 108.22 })}>
        map-click-near
      </button>
    </>
  ),
}));

const zone: WardZone = {
  zoneId: 1,
  zoneName: 'Đường Nguyễn Văn Linh',
  zoneCode: 'HC1-NVL',
  pricePerDay: 30000,
  availableFrom: '05:00:00',
  availableTo: '22:00:00',
  isOvernight: false,
  regulationRef: 'QĐ 1247/QĐ-UBND',
  segmentFrom: null,
  segmentTo: null,
  applicationDeadline: null,
  slotCount: 3,
  activeSlotCount: 1,
  featureCount: 0,
  feeComponents: [],
  versionToken: 'zone-v1',
  priceDisplayUnit: 'DAY',
  pricePerMonth: null,
  rentalMode: 'STANDARD',
  quarterDiscountPercent: null,
  eventStartDate: null,
  eventEndDate: null,
};

function mount(ui: ReactElement) {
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
  render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <MemoryRouter>{ui}</MemoryRouter>
    </QueryClientProvider>,
  );
}

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  useAuthStore.setState({ user: null, sessionExpired: false });
});

describe('WARD-03 penalty schedule', () => {
  beforeEach(() => {
    // This section loads alongside the rates; unit tests must not call a live API.
    vi.spyOn(wardConfigApi, 'getCompliancePolicy').mockResolvedValue({
      violationThresholdCount: null,
      violationWindowDays: null,
      unpaidPenaltyGraceDays: null,
      updatedAt: null,
      updatedByName: null,
    });
  });

  const types: WardPenaltyType[] = [
    {
      violationType: 'UNAUTHORIZED_BUSINESS_USE',
      description: 'Sử dụng trái phép vỉa hè',
      isActive: true,
      hasLegalBasis: true,
      current: {
        scheduleId: 7,
        amount: 2_500_000,
        bracketMin: 2_000_000,
        bracketMax: 3_000_000,
        legalBasis: 'Nghị định 168/2024/NĐ-CP (khung 2.000.000 - 3.000.000đ)',
        effectiveFrom: '2026-01-01',
        effectiveTo: null,
        createdAt: '2026-01-01T00:00:00Z',
        isInUse: false,
        actorName: 'Nguyễn Thị Hồng Vân',
      },
      scheduled: null,
    },
    {
      violationType: 'OUTSIDE_HOURS',
      description: 'Kinh doanh ngoài khung giờ',
      isActive: true,
      hasLegalBasis: false,
      current: null,
      scheduled: null,
    },
  ];

  it('flags types without a legal basis', async () => {
    vi.spyOn(wardConfigApi, 'penaltyOverview').mockResolvedValue(types);
    mount(<PenaltyScheduleScreen />);
    expect(await screen.findByText('⚠️ THIẾU CĂN CỨ PHÁP LÝ')).toBeInTheDocument();
    expect(screen.getByText(/1 hành vi chưa có căn cứ pháp lý/)).toBeInTheDocument();
  });

  it('computes the bracket midpoint and sends the rate it replaces', async () => {
    vi.spyOn(wardConfigApi, 'penaltyOverview').mockResolvedValue(types);
    const save = vi.spyOn(wardConfigApi, 'setPenaltyRate').mockResolvedValue(types[0]!);
    mount(<PenaltyScheduleScreen />);

    fireEvent.click((await screen.findAllByRole('button', { name: 'Đặt mức mới' }))[0]!);
    fireEvent.change(screen.getByLabelText('Văn bản (số hiệu)'), {
      target: { value: 'Nghị định 168/2024/NĐ-CP' },
    });
    fireEvent.change(screen.getByLabelText('Điều'), { target: { value: '12' } });
    fireEvent.change(screen.getByLabelText('Khoản'), { target: { value: '5' } });
    fireEvent.change(screen.getByLabelText('Hành vi theo văn bản'), {
      target: { value: 'kinh doanh trái phép' },
    });
    fireEvent.change(screen.getByLabelText('Khung tối đa (cá nhân)'), {
      target: { value: '4000000' },
    });

    expect(screen.getByText('3.000.000đ')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Lưu mức phạt' }));
    await waitFor(() =>
      expect(save).toHaveBeenCalledWith(
        expect.objectContaining({
          bracketMin: 2_000_000,
          bracketMax: 4_000_000,
          expectedCurrentScheduleId: 7,
          article: '12',
        }),
      ),
    );
  });

  it('records what the decree allows besides the fine, off unless ticked', async () => {
    vi.spyOn(wardConfigApi, 'penaltyOverview').mockResolvedValue(types);
    const save = vi.spyOn(wardConfigApi, 'setPenaltyRate').mockResolvedValue(types[0]!);
    mount(<PenaltyScheduleScreen />);

    fireEvent.click((await screen.findAllByRole('button', { name: 'Đặt mức mới' }))[0]!);
    fireEvent.change(screen.getByLabelText('Văn bản (số hiệu)'), {
      target: { value: 'Nghị định 168/2024/NĐ-CP' },
    });
    fireEvent.change(screen.getByLabelText('Điều'), { target: { value: '12' } });
    fireEvent.change(screen.getByLabelText('Khoản'), { target: { value: '5' } });
    fireEvent.change(screen.getByLabelText('Hành vi theo văn bản'), {
      target: { value: 'kinh doanh trái phép' },
    });
    fireEvent.click(screen.getByRole('checkbox', { name: /Cảnh cáo/ }));
    fireEvent.click(screen.getByRole('checkbox', { name: /Tước quyền sử dụng giấy phép/ }));

    // A frame half filled, or upside down, cannot be saved.
    fireEvent.change(screen.getByLabelText('Tước giấy phép tối thiểu (tháng)'), {
      target: { value: '3' },
    });
    expect(screen.getByRole('alert')).toHaveTextContent('Nhập đủ khung');
    fireEvent.change(screen.getByLabelText('Tước giấy phép tối đa (tháng)'), {
      target: { value: '2' },
    });
    expect(screen.getByRole('alert')).toHaveTextContent('không được nhỏ hơn');
    expect(screen.getByRole('button', { name: 'Lưu mức phạt' })).toBeDisabled();
    fireEvent.change(screen.getByLabelText('Tước giấy phép tối đa (tháng)'), {
      target: { value: '6' },
    });

    fireEvent.click(screen.getByRole('button', { name: 'Lưu mức phạt' }));
    await waitFor(() =>
      expect(save).toHaveBeenCalledWith(
        expect.objectContaining({
          allowsWarning: true,
          permitSuspensionMinMonths: 3,
          permitSuspensionMaxMonths: 6,
          allowsConfiscation: false,
        }),
      ),
    );
  });

  it('explains a concurrent edit instead of a generic error', async () => {
    vi.spyOn(wardConfigApi, 'penaltyOverview').mockResolvedValue(types);
    vi.spyOn(wardConfigApi, 'setPenaltyRate').mockRejectedValue(
      new ApiError('conflict', 409, 'stale'),
    );
    mount(<PenaltyScheduleScreen />);

    fireEvent.click((await screen.findAllByRole('button', { name: 'Đặt mức mới' }))[0]!);
    fireEvent.change(screen.getByLabelText('Văn bản (số hiệu)'), {
      target: { value: 'NĐ 168/2024' },
    });
    fireEvent.change(screen.getByLabelText('Điều'), { target: { value: '12' } });
    fireEvent.change(screen.getByLabelText('Khoản'), { target: { value: '5' } });
    fireEvent.change(screen.getByLabelText('Hành vi theo văn bản'), { target: { value: 'x' } });
    fireEvent.click(screen.getByRole('button', { name: 'Lưu mức phạt' }));

    await waitFor(() =>
      expect(JSON.stringify(useToastStore.getState())).toContain('cán bộ khác cập nhật'),
    );
  });
});

describe('WARD-02 pricing & hours', () => {
  // Editing an existing zone also mounts the AIC-07 price-suggestion box; stub it by
  // default so tests that don't care about it don't hit the network.
  beforeEach(() => {
    vi.spyOn(wardConfigApi, 'priceSuggestion').mockResolvedValue(insufficientDataSuggestion);
  });

  it('requires an impact preview and a reason before saving a zone change', async () => {
    vi.spyOn(wardConfigApi, 'listZones').mockResolvedValue([zone]);
    const preview = vi.spyOn(wardConfigApi, 'previewZoneImpact').mockResolvedValue({
      amountChanged: true,
      hoursChanged: false,
      pendingApplications: [
        {
          kind: 'RENTAL_APPLICATION',
          id: 1,
          slotCode: 'A-01',
          vendorName: 'Hộ A',
          termDays: 30,
          currentTotal: 900000,
          newTotal: 1200000,
        },
      ],
      openRenewals: [],
      activeContractsAffectedByHours: 0,
      totalDelta: 300000,
      vendorsToNotify: 1,
    });
    const update = vi.spyOn(wardConfigApi, 'updateZone').mockResolvedValue(zone);
    mount(<PricingScheduleScreen />);

    fireEvent.click(await screen.findByRole('button', { name: /Đường Nguyễn Văn Linh/ }));
    fireEvent.change(screen.getByLabelText('Giá thuê mỗi ngày'), { target: { value: '40000' } });
    const save = screen.getByRole('button', { name: 'Lưu thay đổi' });
    expect(save).toBeDisabled();

    fireEvent.click(screen.getByRole('button', { name: 'Xem tác động trước khi lưu' }));
    expect(await screen.findByText(/Tổng chênh lệch/)).toBeInTheDocument();
    expect(preview).toHaveBeenCalledWith(1, 40000, '05:00:00', '22:00:00', [], {
      priceDisplayUnit: 'DAY',
      pricePerMonth: null,
      quarterDiscountPercent: null,
    });
    expect(save).toBeDisabled();

    fireEvent.change(screen.getByLabelText('Lý do thay đổi'), {
      target: { value: 'Theo quyết định mới' },
    });
    fireEvent.click(save);
    await waitFor(() =>
      expect(update).toHaveBeenCalledWith(
        1,
        expect.objectContaining({
          pricePerDay: 40000,
          versionToken: 'zone-v1',
          changeReason: 'Theo quyết định mới',
          regulationNumber: null,
        }),
      ),
    );
  });

  it('treats a new quarterly discount as a price change and sends it with the zone', async () => {
    vi.spyOn(wardConfigApi, 'listZones').mockResolvedValue([zone]);
    const preview = vi.spyOn(wardConfigApi, 'previewZoneImpact').mockResolvedValue({
      amountChanged: true,
      hoursChanged: false,
      pendingApplications: [],
      openRenewals: [],
      activeContractsAffectedByHours: 0,
      totalDelta: 0,
      vendorsToNotify: 0,
    });
    const update = vi.spyOn(wardConfigApi, 'updateZone').mockResolvedValue(zone);
    mount(<PricingScheduleScreen />);

    fireEvent.click(await screen.findByRole('button', { name: /Đường Nguyễn Văn Linh/ }));
    fireEvent.change(screen.getByLabelText(/Giảm giá khi thuê theo quý/), {
      target: { value: '10' },
    });

    fireEvent.click(screen.getByRole('button', { name: 'Xem tác động trước khi lưu' }));
    expect(await screen.findByText(/Tổng chênh lệch/)).toBeInTheDocument();
    expect(preview).toHaveBeenCalledWith(1, 30000, '05:00:00', '22:00:00', [], {
      priceDisplayUnit: 'DAY',
      pricePerMonth: null,
      quarterDiscountPercent: 10,
    });

    fireEvent.change(screen.getByLabelText('Lý do thay đổi'), {
      target: { value: 'Khuyến mãi quý' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Lưu thay đổi' }));
    await waitFor(() =>
      expect(update).toHaveBeenCalledWith(
        1,
        expect.objectContaining({ quarterDiscountPercent: 10 }),
      ),
    );
  });

  it('saves a pure metadata edit with a reason but no impact preview', async () => {
    vi.spyOn(wardConfigApi, 'listZones').mockResolvedValue([zone]);
    const preview = vi.spyOn(wardConfigApi, 'previewZoneImpact');
    const update = vi.spyOn(wardConfigApi, 'updateZone').mockResolvedValue(zone);
    mount(<PricingScheduleScreen />);

    fireEvent.click(await screen.findByRole('button', { name: /Đường Nguyễn Văn Linh/ }));
    // Price, hours and fee components are untouched -- only a metadata field changes.
    fireEvent.change(screen.getByLabelText('Đoạn từ'), { target: { value: 'Ngã tư mới' } });

    expect(
      screen.queryByRole('button', { name: 'Xem tác động trước khi lưu' }),
    ).not.toBeInTheDocument();
    // The server keeps a reason for every change of a zone.
    const save = screen.getByRole('button', { name: 'Lưu thay đổi' });
    expect(save).toBeDisabled();
    expect(screen.getByText('Nhập lý do thay đổi để lưu.')).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Lý do thay đổi'), {
      target: { value: 'Đổi điểm đầu' },
    });
    expect(save).not.toBeDisabled();
    fireEvent.click(save);

    await waitFor(() =>
      expect(update).toHaveBeenCalledWith(
        1,
        expect.objectContaining({ segmentFrom: 'Ngã tư mới' }),
      ),
    );
    expect(preview).not.toHaveBeenCalled();
  });

  it('requires the impact preview when only the fee components change, price and hours untouched', async () => {
    vi.spyOn(wardConfigApi, 'listZones').mockResolvedValue([zone]);
    vi.spyOn(wardConfigApi, 'previewZoneImpact').mockResolvedValue({
      amountChanged: true,
      hoursChanged: false,
      pendingApplications: [],
      openRenewals: [],
      activeContractsAffectedByHours: 0,
      totalDelta: 0,
      vendorsToNotify: 0,
    });
    mount(<PricingScheduleScreen />);

    fireEvent.click(await screen.findByRole('button', { name: /Đường Nguyễn Văn Linh/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Thêm khoản phí' }));
    fireEvent.change(screen.getByLabelText('Tên khoản phí'), { target: { value: 'Phí vệ sinh' } });

    const save = screen.getByRole('button', { name: 'Lưu thay đổi' });
    expect(save).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Xem tác động trước khi lưu' })).toBeInTheDocument();
  });

  it('marks an overnight window', async () => {
    vi.spyOn(wardConfigApi, 'listZones').mockResolvedValue([zone]);
    mount(<PricingScheduleScreen />);
    fireEvent.click(await screen.findByRole('button', { name: /Đường Nguyễn Văn Linh/ }));
    fireEvent.change(screen.getByLabelText('Giờ bắt đầu'), { target: { value: '18:00' } });
    fireEvent.change(screen.getByLabelText('Giờ kết thúc'), { target: { value: '02:00' } });
    expect(screen.getByText(/CA QUA ĐÊM/)).toBeInTheDocument();
  });

  it('applies a price suggestion to the field but still requires preview + reason to save', async () => {
    vi.spyOn(wardConfigApi, 'listZones').mockResolvedValue([zone]);
    vi.spyOn(wardConfigApi, 'priceSuggestion').mockResolvedValue({
      ...insufficientDataSuggestion,
      slotCount: 3,
      occupiedSlotDays: 243,
      availableSlotDays: 270,
      occupancyPercent: 90,
      direction: 'RAISE',
      baselinePricePerDay: 33000,
      suggestedPricePerDay: 33000,
      explanation: '[Hệ thống, không dùng AI] Tỉ lệ lấp đầy 90%, đề nghị tăng giá.',
    });
    const save = vi.spyOn(wardConfigApi, 'updateZone').mockResolvedValue(zone);
    mount(<PricingScheduleScreen />);

    fireEvent.click(await screen.findByRole('button', { name: /Đường Nguyễn Văn Linh/ }));
    expect(await screen.findByText(/33.000/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Áp dụng giá gợi ý' }));
    expect(screen.getByLabelText('Giá thuê mỗi ngày')).toHaveValue('33.000');

    // Applying the suggestion only fills the field -- saving is unchanged.
    const saveButton = screen.getByRole('button', { name: 'Lưu thay đổi' });
    expect(saveButton).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: 'Xem tác động trước khi lưu' }));
    expect(save).not.toHaveBeenCalled();
  });
});

describe('WARD-01 slot grid', () => {
  const grid: WardSlotGrid = {
    slots: [],
    features: [],
    boundaryConfigured: false,
    clearanceCheckEnabled: false,
  };
  // The placing tabs are hidden on the screen for now; these tests still cover what they do.
  beforeEach(() => {
    mapPlacing.enabled = true;
  });
  afterEach(() => {
    mapPlacing.enabled = false;
  });

  it('draws a zone on the map: two taps are its area, a new zone or a wider one, never a stretch', async () => {
    mapPlacing.enabled = false;
    vi.spyOn(wardConfigApi, 'listZones').mockResolvedValue([zone]);
    vi.spyOn(wardConfigApi, 'slotGrid').mockResolvedValue(grid);
    const add = vi.spyOn(wardConfigApi, 'addStreetSegments');
    mount(<SlotGridEditorScreen />);

    expect(await screen.findByText(/Đoạn đường và ô thêm ở tab Sơ đồ/)).toBeInTheDocument();
    fireEvent.click(await screen.findByRole('button', { name: 'map-click' }));
    expect(screen.getByText('Đã chấm đầu khu')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'map-click-far' }));

    expect(screen.queryByRole('button', { name: /Đặt ô theo đoạn/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Đặt từng ô/ })).not.toBeInTheDocument();
    expect(screen.getByText('Tim khu dài khoảng 33 m')).toBeInTheDocument();
    // The area being drawn is shown with the zones' own.
    expect(screen.getByLabelText('map-zone-areas')).toHaveTextContent('Vùng đang vẽ:1');
    expect(screen.getByRole('button', { name: 'Tạo khu vực mới từ vùng này' })).toBeEnabled();
    expect(screen.getByRole('button', { name: `Mở rộng ${zone.zoneName}` })).toBeEnabled();
    // Nothing on the map adds a stretch to a zone.
    expect(screen.queryByLabelText('Thêm vào khu có sẵn')).not.toBeInTheDocument();
    expect(add).not.toHaveBeenCalled();

    // A third tap starts a new line.
    fireEvent.click(screen.getByRole('button', { name: 'map-click-east' }));
    expect(screen.getByText('Đã chấm đầu khu')).toBeInTheDocument();
  });

  it('makes a new zone of the area drawn, without any stretch', async () => {
    mapPlacing.enabled = false;
    useToastStore.setState(useToastStore.getInitialState());
    vi.spyOn(globalThis, 'fetch').mockImplementation(async () => new Response('{}'));
    vi.spyOn(wardConfigApi, 'listZones').mockResolvedValue([zone]);
    vi.spyOn(wardConfigApi, 'slotGrid').mockResolvedValue(grid);
    const made = { ...zone, zoneId: 9, zoneName: 'Phố mới', versionToken: 'v9' };
    const create = vi.spyOn(wardConfigApi, 'createZone').mockResolvedValue(made);
    const add = vi.spyOn(wardConfigApi, 'addStreetSegments');
    mount(<SlotGridEditorScreen />);

    fireEvent.click(await screen.findByRole('button', { name: 'map-click' }));
    fireEvent.click(screen.getByRole('button', { name: 'map-click-far' }));
    fireEvent.click(screen.getByRole('button', { name: 'Tạo khu vực mới từ vùng này' }));

    expect(screen.getByRole('heading', { name: 'Tạo khu vực mới' })).toBeInTheDocument();
    // Both ends are there already: nothing more to tap.
    expect(
      screen.queryByText(/Chạm hai điểm trên bản đồ: đầu và cuối khu/),
    ).not.toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Tên khu vực'), { target: { value: 'Phố mới' } });
    fireEvent.change(screen.getByLabelText('Mã khu vực'), { target: { value: 'hc-pm' } });
    fireEvent.change(screen.getByLabelText('Giá thuê mỗi ngày'), { target: { value: '30000' } });
    fireEvent.change(screen.getByRole('combobox', { name: 'Đoạn từ' }), { target: { value: 'A' } });
    fireEvent.change(screen.getByRole('combobox', { name: 'Đoạn đến' }), {
      target: { value: 'B' },
    });
    fireEvent.click(screen.getAllByRole('button', { name: 'Tạo khu vực' }).at(-1)!);

    const axis = {
      startLatitude: 16.05,
      startLongitude: 108.22,
      endLatitude: 16.0503,
      endLongitude: 108.22,
    };
    await waitFor(() => expect(create).toHaveBeenCalled());
    expect(create.mock.calls[0]![0]).toMatchObject({ zoneName: 'Phố mới', areaAxis: axis });
    await waitFor(() => expect(useToastStore.getState().message).toBe('Đã tạo khu vực'));
    // Its stretches are drawn in Sơ đồ, not here.
    expect(add).not.toHaveBeenCalled();
  });

  it('extends a zone to the area drawn: the zone is saved with its new centre line', async () => {
    mapPlacing.enabled = false;
    vi.spyOn(globalThis, 'fetch').mockImplementation(async () => new Response('{}'));
    // A 22 m zone along lng 108.22 from map-click, with a stretch the length of it.
    const short = {
      startLatitude: 16.05,
      startLongitude: 108.22,
      endLatitude: 16.0502,
      endLongitude: 108.22,
    };
    const shortZone: WardZone = {
      ...zone,
      areaAxis: short,
      streetSegments: [{ segmentId: 5, axis: short, plannedSlotsA: null, plannedSlotsB: null }],
    };
    vi.spyOn(wardConfigApi, 'listZones').mockResolvedValue([shortZone]);
    vi.spyOn(wardConfigApi, 'slotGrid').mockResolvedValue(grid);
    const update = vi.spyOn(wardConfigApi, 'updateZone').mockResolvedValue(shortZone);
    mount(<SlotGridEditorScreen />);

    // Longer to the north: the stretch still inside.
    fireEvent.click(await screen.findByRole('button', { name: 'map-click' }));
    fireEvent.click(screen.getByRole('button', { name: 'map-click-far' }));
    fireEvent.click(screen.getByRole('button', { name: `Mở rộng ${zone.zoneName}` }));

    expect(
      screen.getByRole('heading', { name: `Mở rộng khu vực ${zone.zoneName}` }),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Lưu thay đổi' })).toBeDisabled();
    fireEvent.change(screen.getByLabelText('Lý do thay đổi'), {
      target: { value: 'Mở rộng theo quyết định mới' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Lưu thay đổi' }));

    await waitFor(() => expect(update).toHaveBeenCalledTimes(1));
    expect(update.mock.calls[0]![0]).toBe(zone.zoneId);
    expect(update.mock.calls[0]![1]).toMatchObject({
      areaAxis: {
        startLatitude: 16.05,
        startLongitude: 108.22,
        endLatitude: 16.0503,
        endLongitude: 108.22,
      },
      versionToken: zone.versionToken,
      changeReason: 'Mở rộng theo quyết định mới',
    });
  });

  it('will not extend a zone to an area that leaves one of its stretches out', async () => {
    mapPlacing.enabled = false;
    const line = {
      startLatitude: 16.05,
      startLongitude: 108.22,
      endLatitude: 16.0503,
      endLongitude: 108.22,
    };
    vi.spyOn(wardConfigApi, 'listZones').mockResolvedValue([
      {
        ...zone,
        areaAxis: line,
        streetSegments: [{ segmentId: 5, axis: line, plannedSlotsA: null, plannedSlotsB: null }],
      },
    ]);
    vi.spyOn(wardConfigApi, 'slotGrid').mockResolvedValue(grid);
    mount(<SlotGridEditorScreen />);

    // Off to the east: the end of the stretch some 20 m off the new line.
    fireEvent.click(await screen.findByRole('button', { name: 'map-click' }));
    fireEvent.click(screen.getByRole('button', { name: 'map-click-east' }));

    expect(screen.getByText(/Đoạn 1 của khu sẽ nằm ngoài vùng mới/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: `Mở rộng ${zone.zoneName}` })).toBeDisabled();
    // A new zone of it is still fine.
    expect(screen.getByRole('button', { name: 'Tạo khu vực mới từ vùng này' })).toBeEnabled();
  });

  it('draws a zone only inside the ward, and never one shorter than 10 m', async () => {
    mapPlacing.enabled = false;
    useToastStore.setState(useToastStore.getInitialState());
    vi.spyOn(wardConfigApi, 'listZones').mockResolvedValue([zone]);
    vi.spyOn(wardConfigApi, 'slotGrid').mockResolvedValue({ ...grid, boundaryConfigured: true });
    vi.spyOn(wardApi, 'verify')
      .mockResolvedValueOnce({ inside: false, wardId: 1, boundaryVersion: 'v1' })
      .mockResolvedValue({ inside: true, wardId: 1, boundaryVersion: 'v1' });
    mount(<SlotGridEditorScreen />);

    fireEvent.click(await screen.findByRole('button', { name: 'map-click-east' }));
    await waitFor(() =>
      expect(JSON.stringify(useToastStore.getState())).toContain('chỉ vẽ khu vực trong phường'),
    );
    expect(screen.queryByText('Đã chấm đầu khu')).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'map-click' }));
    expect(await screen.findByText('Đã chấm đầu khu')).toBeInTheDocument();
    // ~1.7 m away: not a second end.
    fireEvent.click(screen.getByRole('button', { name: 'map-click-near' }));
    await waitFor(() =>
      expect(JSON.stringify(useToastStore.getState())).toContain(
        'Hai đầu khu phải cách nhau ít nhất 10 m',
      ),
    );
    expect(screen.getByText('Đã chấm đầu khu')).toBeInTheDocument();
    expect(screen.queryByText(/Tim khu dài khoảng/)).not.toBeInTheDocument();
  });

  it('takes the first end back, and clears the line on leaving the map', async () => {
    mapPlacing.enabled = false;
    vi.spyOn(wardConfigApi, 'listZones').mockResolvedValue([zone]);
    vi.spyOn(wardConfigApi, 'slotGrid').mockResolvedValue(grid);
    mount(<SlotGridEditorScreen />);

    fireEvent.click(await screen.findByRole('button', { name: 'map-click' }));
    fireEvent.click(screen.getByRole('button', { name: 'Bỏ điểm này' }));
    expect(screen.queryByText('Đã chấm đầu khu')).not.toBeInTheDocument();

    // (Another spot: the same one again at once reads as the map's double call for one tap.)
    fireEvent.click(screen.getByRole('button', { name: 'map-click-far' }));
    fireEvent.click(screen.getByRole('button', { name: 'map-click-east' }));
    expect(screen.getByText(/Tim khu dài khoảng/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Vẽ lại' }));
    expect(screen.queryByText(/Tim khu dài khoảng/)).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'map-click' }));
    fireEvent.click(screen.getByRole('button', { name: 'map-click-far' }));
    fireEvent.click(screen.getByRole('tab', { name: 'Sơ đồ' }));
    // The plan opens on a zone: its grid loads first.
    fireEvent.click(await screen.findByRole('tab', { name: 'Bản đồ' }));
    expect(await screen.findByRole('button', { name: 'map-click' })).toBeInTheDocument();
    expect(screen.queryByText(/Tim khu dài khoảng/)).not.toBeInTheDocument();
  });

  it('redraws the line of a zone being extended with new taps while its form is open', async () => {
    mapPlacing.enabled = false;
    vi.spyOn(globalThis, 'fetch').mockImplementation(async () => new Response('{}'));
    vi.spyOn(wardConfigApi, 'listZones').mockResolvedValue([zone]);
    vi.spyOn(wardConfigApi, 'slotGrid').mockResolvedValue(grid);
    const update = vi.spyOn(wardConfigApi, 'updateZone').mockResolvedValue(zone);
    mount(<SlotGridEditorScreen />);

    fireEvent.click(await screen.findByRole('button', { name: 'map-click' }));
    fireEvent.click(screen.getByRole('button', { name: 'map-click-far' }));
    fireEvent.click(screen.getByRole('button', { name: `Mở rộng ${zone.zoneName}` }));
    expect(screen.getByLabelText('map-zone-areas')).toHaveTextContent(`${zone.zoneName}:1`);

    // A third tap starts the line over: one end only, so it cannot be saved yet.
    fireEvent.click(screen.getByRole('button', { name: 'map-click-east' }));
    expect(screen.getByText(/Chạm hai điểm trên bản đồ: đầu và cuối khu/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Lưu thay đổi' })).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: 'map-click' }));
    fireEvent.change(screen.getByLabelText('Lý do thay đổi'), {
      target: { value: 'Mở rộng theo quyết định mới' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Lưu thay đổi' }));

    await waitFor(() => expect(update).toHaveBeenCalledTimes(1));
    expect(update.mock.calls[0]![1]).toMatchObject({
      areaAxis: {
        startLatitude: 16.0503,
        startLongitude: 108.2203,
        endLatitude: 16.05,
        endLongitude: 108.22,
      },
    });
  });

  it('closes the extend form without saving anything', async () => {
    mapPlacing.enabled = false;
    vi.spyOn(globalThis, 'fetch').mockImplementation(async () => new Response('{}'));
    vi.spyOn(wardConfigApi, 'listZones').mockResolvedValue([zone]);
    vi.spyOn(wardConfigApi, 'slotGrid').mockResolvedValue(grid);
    const update = vi.spyOn(wardConfigApi, 'updateZone');
    mount(<SlotGridEditorScreen />);

    fireEvent.click(await screen.findByRole('button', { name: 'map-click' }));
    fireEvent.click(screen.getByRole('button', { name: 'map-click-far' }));
    fireEvent.click(screen.getByRole('button', { name: `Mở rộng ${zone.zoneName}` }));
    fireEvent.click(screen.getByRole('button', { name: 'Đóng' }));

    expect(screen.queryByRole('heading', { name: /Mở rộng khu vực/ })).not.toBeInTheDocument();
    expect(screen.getByText(/Chạm hai điểm dọc tim đường để vẽ vùng khu/)).toBeInTheDocument();
    expect(update).not.toHaveBeenCalled();
  });

  it('sends a zone without an area from Sơ đồ back to the map to draw one', async () => {
    mapPlacing.enabled = false;
    vi.spyOn(wardConfigApi, 'listZones').mockResolvedValue([zone]);
    vi.spyOn(wardConfigApi, 'slotGrid').mockResolvedValue(grid);
    mount(<SlotGridEditorScreen />);

    fireEvent.click(await screen.findByRole('tab', { name: 'Sơ đồ' }));
    expect(await screen.findByText(/chưa có vùng khu/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Vẽ vùng ở Bản đồ' }));

    expect(await screen.findByRole('tab', { name: 'Bản đồ' })).toHaveAttribute(
      'aria-selected',
      'true',
    );
    expect(screen.getByText(/Chạm hai điểm dọc tim đường để vẽ vùng khu/)).toBeInTheDocument();
  });

  it('a plain edit of a zone never sends a new centre line', async () => {
    vi.spyOn(wardConfigApi, 'listZones').mockResolvedValue([zone]);
    const update = vi.spyOn(wardConfigApi, 'updateZone').mockResolvedValue(zone);
    mount(<PricingScheduleScreen />);
    fireEvent.click(await screen.findByRole('button', { name: /Đường Nguyễn Văn Linh/ }));
    expect(
      screen.getByRole('heading', { name: `Sửa khu vực ${zone.zoneName}` }),
    ).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Tên khu vực'), {
      target: { value: 'Nguyễn Văn Linh mới' },
    });
    fireEvent.change(screen.getByLabelText('Lý do thay đổi'), { target: { value: 'Đổi tên' } });
    fireEvent.click(screen.getByRole('button', { name: 'Lưu thay đổi' }));
    await waitFor(() => expect(update).toHaveBeenCalledTimes(1));
    expect(update.mock.calls[0]![1].areaAxis).toBeNull();
  });

  it('says when the ward boundary is not configured', async () => {
    vi.spyOn(wardConfigApi, 'listZones').mockResolvedValue([zone]);
    vi.spyOn(wardConfigApi, 'slotGrid').mockResolvedValue(grid);
    mount(<SlotGridEditorScreen />);
    expect(
      await screen.findByText(/Chưa cấu hình ranh giới phường chính thức/),
    ).toBeInTheDocument();
  });

  // The stretch from map-click to map-click-far, worked one slot at a time, a tap on map-click.
  async function placeOnStretch() {
    fireEvent.click(await screen.findByRole('button', { name: 'map-click' }));
    fireEvent.click(screen.getByRole('button', { name: 'map-click-far' }));
    fireEvent.click(screen.getByRole('button', { name: /^Đặt từng ô/ }));
    fireEvent.click(screen.getByRole('button', { name: 'map-click' }));
  }

  it('blocks a slot the server says sits on a no-business feature', async () => {
    vi.spyOn(wardConfigApi, 'listZones').mockResolvedValue([zone]);
    vi.spyOn(wardConfigApi, 'slotGrid').mockResolvedValue(grid);
    const blocked: PlacementCheck = {
      boundaryVerified: false,
      issues: [
        {
          severity: 'BLOCK',
          code: 'feature_blocks_business',
          message: 'Ô đè lên Trạm biến áp',
          featureId: 1,
          slotId: null,
          distanceMeters: 0,
        },
      ],
    };
    vi.spyOn(wardConfigApi, 'checkPlacement').mockResolvedValue(blocked);
    mount(<SlotGridEditorScreen />);

    await placeOnStretch();
    fireEvent.click(await screen.findByRole('button', { name: 'Ô sạp cỡ khác…' }));
    expect(await screen.findByText(/Ô đè lên Trạm biến áp/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Thêm ô' })).toBeDisabled();
  });

  it('needs an acknowledgement with a reason before saving over a warning', async () => {
    vi.spyOn(wardConfigApi, 'listZones').mockResolvedValue([zone]);
    vi.spyOn(wardConfigApi, 'slotGrid').mockResolvedValue(grid);
    vi.spyOn(wardConfigApi, 'checkPlacement').mockResolvedValue({
      boundaryVerified: false,
      issues: [
        {
          severity: 'WARN',
          code: 'slot_overlap',
          message: 'Có thể chồng lấn ô A-01',
          featureId: null,
          slotId: 5,
          distanceMeters: 0.5,
        },
      ],
    });
    const create = vi.spyOn(wardConfigApi, 'createSlot').mockResolvedValue({
      slot: {
        slotId: 9,
        slotCode: 'HC1-NVL-001',
        zoneId: 1,
        zoneName: zone.zoneName,
        latitude: 16.05,
        longitude: 108.22,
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
        versionToken: 't',
        imageUrls: [],
      },
      check: { boundaryVerified: false, issues: [] },
    });
    mount(<SlotGridEditorScreen />);

    await placeOnStretch();
    fireEvent.click(await screen.findByRole('button', { name: 'Ô sạp cỡ khác…' }));
    await screen.findByText(/Có thể chồng lấn ô A-01/);
    const add = screen.getByRole('button', { name: 'Thêm ô' });
    expect(add).toBeDisabled();

    fireEvent.click(screen.getByLabelText('Tôi đã xem cảnh báo và vẫn muốn lưu'));
    fireEvent.change(screen.getByLabelText('Lý do bỏ qua cảnh báo'), {
      target: { value: 'Hai ô ghép' },
    });
    fireEvent.click(add);
    await waitFor(() =>
      expect(create).toHaveBeenCalledWith(
        expect.objectContaining({
          zoneId: 1,
          acknowledgeWarnings: true,
          warningReason: 'Hai ô ghép',
          slotCode: null,
        }),
      ),
    );
  });

  const slot = (over: Partial<WardSlot>): WardSlot => ({
    slotId: 1,
    slotCode: 'NVL-01',
    zoneId: 1,
    zoneName: zone.zoneName,
    latitude: 16.05,
    longitude: 108.22,
    widthMeters: 2,
    lengthMeters: 3,
    status: 'AVAILABLE',
    source: 'WARD_DEFINED',
    hasPower: false,
    hasWater: false,
    hasTrashBin: false,
    businessCategory: null,
    canHardDelete: false,
    canEditGeometry: true,
    versionToken: 'v1',
    imageUrls: [],
    ...over,
  });

  async function mountGrid() {
    vi.spyOn(wardConfigApi, 'listZones').mockResolvedValue([zone]);
    vi.spyOn(wardConfigApi, 'slotGrid').mockResolvedValue(grid);
    mount(<SlotGridEditorScreen />);
    await screen.findByRole('button', { name: 'map-click' });
  }
  // The stretch first (two taps), then "Rải hàng loạt" on it.
  async function openBatch(end: 'map-click-far' = 'map-click-far') {
    await mountGrid();
    fireEvent.click(screen.getByRole('button', { name: 'map-click' }));
    fireEvent.click(screen.getByRole('button', { name: end }));
    fireEvent.click(screen.getByRole('button', { name: /^Rải hàng loạt/ }));
  }

  it('counts one physical tap once even though the map library fires onClick twice', async () => {
    await mountGrid();
    fireEvent.click(screen.getByRole('button', { name: 'map-click-double' }));
    expect(screen.getByText(/Đã có điểm đầu/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'map-click-far' }));
    // Two distinct pins: the start survived the duplicate call, so a real stretch is measured.
    expect(screen.getByText(/Dài khoảng 33 m/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /^Rải hàng loạt/ }));
    expect(screen.getByText(/Đoạn dài khoảng/)).toBeInTheDocument();
  });

  it('shows the segment length and how many slots it fits before any server call', async () => {
    const preview = vi.spyOn(wardConfigApi, 'previewBatch');
    await openBatch();
    // 33.4 m, 2 m slots, 1 m gap: floor((33.4 - 2) / 3) + 1 = 11, same formula as SlotLine.Positions.
    expect(screen.getByText(/rải được khoảng 11 ô/)).toBeInTheDocument();
    expect(preview).not.toHaveBeenCalled();
  });

  async function showZone(shown: WardZone) {
    vi.spyOn(wardConfigApi, 'listZones').mockResolvedValue([shown]);
    vi.spyOn(wardConfigApi, 'slotGrid').mockResolvedValue(grid);
    mount(<SlotGridEditorScreen />);
    await screen.findByRole('button', { name: 'map-click' });
    fireEvent.click(screen.getByRole('button', { name: /^Khu vực: / }));
    fireEvent.mouseDown(screen.getByRole('option', { name: new RegExp(shown.zoneName) }));
    await screen.findByRole('button', { name: new RegExp(`^Khu vực: ${shown.zoneName}`) });
  }

  it('deletes an empty zone shown after confirming, but says why one with slots stays', async () => {
    useToastStore.setState(useToastStore.getInitialState());
    const remove = vi.spyOn(wardConfigApi, 'deleteZone').mockResolvedValue(undefined);
    await showZone({ ...zone, slotCount: 2, featureCount: 1 });
    expect(screen.queryByRole('button', { name: 'Xoá khu vực' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Xoá khu vực' }));
    expect(JSON.stringify(useToastStore.getState())).toContain('còn 2 ô, 1 chướng ngại vật');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(remove).not.toHaveBeenCalled();
    cleanup();

    await showZone({ ...zone, slotCount: 0, featureCount: 0 });
    fireEvent.click(screen.getByRole('button', { name: 'Xoá khu vực' }));
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Xoá' }));
    await waitFor(() => expect(remove).toHaveBeenCalledTimes(1));
    expect(remove).toHaveBeenCalledWith(expect.objectContaining({ zoneId: 1 }));
    expect(JSON.stringify(useToastStore.getState())).toContain('Đã xoá khu vực');
  });

  it('takes a line for a new zone anywhere in the ward, but not outside it', async () => {
    vi.spyOn(wardConfigApi, 'listZones').mockResolvedValue([zone]);
    vi.spyOn(wardConfigApi, 'slotGrid').mockResolvedValue({ ...grid, boundaryConfigured: true });
    const verify = vi
      .spyOn(wardApi, 'verify')
      .mockResolvedValueOnce({ inside: false, wardId: 1, boundaryVersion: 'v1' })
      .mockResolvedValueOnce({ inside: true, wardId: 1, boundaryVersion: 'v1' });
    useToastStore.setState(useToastStore.getInitialState());
    mount(<SlotGridEditorScreen />);
    await screen.findByRole('button', { name: 'map-click' });

    fireEvent.click(screen.getByRole('button', { name: 'map-click-east' }));
    await waitFor(() =>
      expect(JSON.stringify(useToastStore.getState())).toContain('nằm ngoài phường của bạn'),
    );
    expect(screen.queryByText('Đã chấm điểm đầu')).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'map-click' }));
    expect(await screen.findByText('Đã chấm điểm đầu')).toBeInTheDocument();
    expect(verify).toHaveBeenCalledTimes(2);
  });

  it("draws every zone's area and flies to a zone picked in the search box", async () => {
    const stretch = {
      segmentId: 5,
      axis: {
        startLatitude: 16.05,
        startLongitude: 108.22,
        endLatitude: 16.0505,
        endLongitude: 108.22,
      },
      plannedSlotsA: null,
      plannedSlotsB: null,
    };
    vi.spyOn(wardConfigApi, 'listZones').mockResolvedValue([
      { ...zone, streetSegments: [stretch] },
    ]);
    vi.spyOn(wardConfigApi, 'slotGrid').mockResolvedValue(grid);
    mount(<SlotGridEditorScreen />);
    await screen.findByRole('button', { name: 'map-click' });
    expect(screen.getByLabelText('map-zone-areas')).toHaveTextContent(`${zone.zoneName}:1`);
    // Opened on "Tất cả": the whole ward is framed straight away.
    expect(await screen.findByLabelText('map-focus-area')).toHaveTextContent('4');

    fireEvent.click(screen.getByRole('button', { name: /^Khu vực: / }));
    fireEvent.mouseDown(screen.getByRole('option', { name: new RegExp(zone.zoneName) }));

    // The four corners of its one rectangle.
    expect(await screen.findByLabelText('map-focus-area')).toHaveTextContent('4');
  });

  it('refuses a next point closer than 10 m: no stretch that short is ever picked', async () => {
    await mountGrid();
    fireEvent.click(screen.getByRole('button', { name: 'map-click' }));
    fireEvent.click(screen.getByRole('button', { name: 'map-click-near' }));
    // Still waiting for the next point: no stretch, nothing to spread along.
    expect(screen.getByText(/Đã có điểm đầu/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Rải hàng loạt/ })).not.toBeInTheDocument();
  });

  it('lets the one point picked be taken back, so a stray first tap can be removed', async () => {
    await mountGrid();
    fireEvent.click(screen.getByRole('button', { name: 'map-click' }));
    expect(screen.getByText('Đã chấm điểm đầu')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Bỏ điểm này' }));

    expect(screen.queryByText('Đã chấm điểm đầu')).not.toBeInTheDocument();
    expect(screen.getByText(/Chọn đoạn vỉa hè: chạm/)).toBeInTheDocument();
  });

  it('names the ends of a new zone from two taps on the map, without making a stretch', async () => {
    useToastStore.setState(useToastStore.getInitialState());
    // What the geocoder knows near either tap: an intersection and a landmark.
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = new URL(String(input));
      const [x, y] = url.searchParams.get('location')!.split(',').map(Number);
      const type = url.searchParams.get('featureTypes');
      const address =
        type === 'StreetInt'
          ? { Address: 'Đường Bạch Đằng & Đường Lê Duẩn' }
          : type === 'POI'
            ? { PlaceName: 'Cầu Rồng' }
            : {};
      return new Response(JSON.stringify({ address, location: { x, y } }));
    });
    await mountGrid();
    fireEvent.click(screen.getByRole('button', { name: 'Thêm khu vực' }));
    expect(screen.getByRole('heading', { name: 'Tạo khu vực mới' })).toBeInTheDocument();
    const from = screen.getByRole('combobox', { name: 'Đoạn từ' }) as HTMLInputElement;
    const to = screen.getByRole('combobox', { name: 'Đoạn đến' }) as HTMLInputElement;
    expect(from.value).toBe('');
    // The two taps are the zone's own centre line: it cannot be made before both are there.
    expect(screen.getByText(/Chạm hai điểm trên bản đồ: đầu và cuối khu/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'map-click' }));
    await waitFor(() => expect(from.value).toBe('Nút giao Bạch Đằng – Lê Duẩn'));
    expect(to.value).toBe('');
    fireEvent.click(screen.getByRole('button', { name: 'map-click-far' }));
    await waitFor(() => expect(to.value).toBe('Nút giao Bạch Đằng – Lê Duẩn'));

    expect(
      screen.queryByText(/Chạm hai điểm trên bản đồ: đầu và cuối khu/),
    ).not.toBeInTheDocument();
    // The taps only name the ends: no line is picked, nothing to add to a zone.
    expect(screen.queryByText(/Dài khoảng/)).not.toBeInTheDocument();
    expect(screen.queryByText('Đã chấm điểm đầu')).not.toBeInTheDocument();

    // Another name near the end is one pick away.
    fireEvent.focus(to);
    const list = await screen.findByRole('listbox', { name: 'Gợi ý cho Đoạn đến' });
    fireEvent.mouseDown(within(list).getByRole('option', { name: 'Cầu Rồng' }));
    expect(to.value).toBe('Cầu Rồng');
  });

  it("lists a slot's change history with who, what and why", async () => {
    vi.spyOn(wardConfigApi, 'listZones').mockResolvedValue([zone]);
    vi.spyOn(wardConfigApi, 'slotGrid').mockResolvedValue({ ...grid, slots: [slot({})] });
    const history = vi.spyOn(wardConfigApi, 'slotHistory').mockResolvedValue([
      {
        auditId: 2,
        action: 'SLOT_STATUS_CHANGED',
        actorName: 'Nguyễn Thị Hồng Vân',
        createdAt: '2026-09-20T03:00:00Z',
        details: JSON.stringify({
          before: { status: 'AVAILABLE' },
          after: { status: 'SUSPENDED' },
          reason: 'Thi công cống',
        }),
      },
      {
        auditId: 1,
        action: 'SLOT_UPDATED',
        actorName: 'Nguyễn Thị Hồng Vân',
        createdAt: '2026-09-19T03:00:00Z',
        details: JSON.stringify({
          before: {
            slotCode: 'NVL-01',
            zoneId: 1,
            latitude: 16.05,
            longitude: 108.22,
            widthMeters: 2,
            lengthMeters: 2,
            hasPower: false,
          },
          after: {
            slotCode: 'NVL-01',
            zoneId: 1,
            latitude: 16.05,
            longitude: 108.22,
            widthMeters: 2,
            lengthMeters: 3,
            hasPower: true,
          },
        }),
      },
    ]);
    mount(<SlotGridEditorScreen />);

    fireEvent.click(await screen.findByRole('button', { name: /NVL-01/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Lịch sử thay đổi' }));
    expect(await screen.findByText('Trống → Tạm ngưng')).toBeInTheDocument();
    expect(screen.getByText('Lý do: Thi công cống')).toBeInTheDocument();
    expect(screen.getByText('Kích thước 2×2 → 2×3 m')).toBeInTheDocument();
    expect(screen.getByText('Điện: không → có')).toBeInTheDocument();
    expect(history).toHaveBeenCalledWith(1);
  });

  it('suspends every selected free slot with one reason and skips slots in use', async () => {
    vi.spyOn(wardConfigApi, 'listZones').mockResolvedValue([zone]);
    vi.spyOn(wardConfigApi, 'slotGrid').mockResolvedValue({
      ...grid,
      slots: [
        slot({ slotId: 1, slotCode: 'NVL-01' }),
        slot({ slotId: 2, slotCode: 'NVL-02', versionToken: 'v2' }),
        slot({ slotId: 3, slotCode: 'NVL-03', status: 'ACTIVE' }),
      ],
    });
    const setStatus = vi
      .spyOn(wardConfigApi, 'setSlotStatus')
      .mockImplementation(async (s) => ({ ...s, status: 'SUSPENDED' }));
    mount(<SlotGridEditorScreen />);

    fireEvent.click(await screen.findByRole('button', { name: 'Chọn nhiều ô' }));
    fireEvent.click(screen.getByRole('button', { name: 'Chọn tất cả 3 ô khớp bộ lọc' }));
    expect(screen.getByText(/1 ô đang có đơn hoặc hợp đồng sẽ được bỏ qua/)).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Lý do (áp dụng cho tất cả ô đã chọn)'), {
      target: { value: 'Thi công vỉa hè' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Tạm ngưng 2 ô' }));

    await waitFor(() => expect(setStatus).toHaveBeenCalledTimes(2));
    expect(setStatus).toHaveBeenCalledWith(
      expect.objectContaining({ slotId: 1, versionToken: 'v1' }),
      'SUSPENDED',
      'Thi công vỉa hè',
    );
    expect(setStatus).toHaveBeenCalledWith(
      expect.objectContaining({ slotId: 2, versionToken: 'v2' }),
      'SUSPENDED',
      'Thi công vỉa hè',
    );
  });

  it('paginates a long slot list, 20 per page, and resets to page 1 on a new search', async () => {
    const slots = Array.from({ length: 25 }, (_, i) =>
      slot({
        slotId: i + 1,
        slotCode: `NVL-${String(i + 1).padStart(2, '0')}`,
        versionToken: `v${i + 1}`,
      }),
    );
    vi.spyOn(wardConfigApi, 'listZones').mockResolvedValue([zone]);
    vi.spyOn(wardConfigApi, 'slotGrid').mockResolvedValue({ ...grid, slots });
    mount(<SlotGridEditorScreen />);

    expect(await screen.findByText('Ô trên lưới (25)')).toBeInTheDocument();
    expect(screen.getByText('Trang 1/2')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /NVL-01\b/ })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /NVL-21\b/ })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Trang trước' })).toBeDisabled();

    fireEvent.click(screen.getByRole('button', { name: 'Trang sau' }));
    expect(screen.getByText('Trang 2/2')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /NVL-21\b/ })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /NVL-01\b/ })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Trang sau' })).toBeDisabled();

    fireEvent.change(screen.getByLabelText('Tìm theo mã ô'), { target: { value: 'NVL-0' } });
    expect(screen.getByText('Ô trên lưới (9/25 khớp bộ lọc)')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /NVL-01\b/ })).toBeInTheDocument();
    expect(screen.queryByText(/Trang \d\/\d/)).not.toBeInTheDocument();
  });

  it('says why a rented slot cannot be moved or turned', async () => {
    vi.spyOn(wardConfigApi, 'listZones').mockResolvedValue([zone]);
    vi.spyOn(wardConfigApi, 'slotGrid').mockResolvedValue({
      ...grid,
      slots: [slot({ status: 'ACTIVE', canEditGeometry: false })],
    });
    mount(<SlotGridEditorScreen />);

    fireEvent.click(await screen.findByRole('button', { name: /NVL-01/ }));
    expect(
      screen.getByText(/Ô đang cho thuê: không dời, xoay hay đổi cỡ được/),
    ).toBeInTheDocument();
  });

  it('explains why a slot with an open application cannot be suspended here', async () => {
    vi.spyOn(wardConfigApi, 'listZones').mockResolvedValue([zone]);
    vi.spyOn(wardConfigApi, 'slotGrid').mockResolvedValue({
      ...grid,
      slots: [slot({ status: 'PENDING_APPLICATION', canEditGeometry: false })],
    });
    mount(<SlotGridEditorScreen />);

    fireEvent.click(await screen.findByRole('button', { name: /NVL-01/ }));
    expect(screen.getByText(/có đơn thuê chờ xử lý: duyệt hoặc từ chối/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Tạm ngưng ô' })).not.toBeInTheDocument();
  });

  it('edits a street feature in place, keeping its position unless a new one is tapped', async () => {
    const feature: WardStreetFeature = {
      featureId: 4,
      zoneId: 1,
      featureType: 'HYDRANT',
      label: 'Trụ nước',
      latitude: 16.06,
      longitude: 108.21,
      blocksBusiness: true,
      note: null,
      clearanceMeters: null,
      versionToken: 'f1',
    };
    vi.spyOn(wardConfigApi, 'listZones').mockResolvedValue([zone]);
    vi.spyOn(wardConfigApi, 'slotGrid').mockResolvedValue({ ...grid, features: [feature] });
    const update = vi
      .spyOn(wardConfigApi, 'updateFeature')
      .mockResolvedValue({ feature, affectedSlots: [] });
    mount(<SlotGridEditorScreen />);

    fireEvent.click(await screen.findByRole('tab', { name: 'Chướng ngại vật' }));
    fireEvent.click(screen.getByRole('button', { name: 'map-click' })); // stray tap before choosing "Sửa"
    fireEvent.click(screen.getByRole('button', { name: 'Sửa' }));
    fireEvent.change(screen.getByLabelText('Tên / mô tả ngắn'), {
      target: { value: 'Trụ nước PCCC số 2' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Lưu thay đổi' }));

    await waitFor(() =>
      expect(update).toHaveBeenCalledWith(
        feature,
        expect.objectContaining({
          label: 'Trụ nước PCCC số 2',
          latitude: 16.06,
          longitude: 108.21,
        }),
      ),
    );
  });
});
