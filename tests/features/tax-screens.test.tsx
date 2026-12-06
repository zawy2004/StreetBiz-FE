import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactNode } from 'react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { useToastStore } from '@/components/feedback';
import type {
  RevenueLedgerDto,
  TaxDeclarationsDto,
  TaxFilingSheetDto,
  TaxOverviewDto,
  TaxPolicyDto,
  TaxProfileDto,
  TaxReferralDto,
  WardTaxDashboardDto,
  WardTaxHouseholdsDto,
} from '@/core/api';
import { platformApi, usePlatformSession } from '@/features/platform-administration/platform-api';
import { todayIso } from '@/features/tax/tax-format';

const client = vi.hoisted(() => ({
  apiGet: vi.fn(),
  apiGetBlob: vi.fn(),
  apiPost: vi.fn(),
  apiPut: vi.fn(),
  apiDelete: vi.fn(),
  apiUpload: vi.fn(),
}));
const saveFile = vi.hoisted(() => vi.fn());

vi.mock('@/core/api/client', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/core/api/client')>()),
  ...client,
}));
vi.mock('@/core/utils/save-file', () => ({ saveFile }));
vi.mock('@/core/config/env', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/core/config/env')>()),
  isLiveApi: true,
}));

const {
  TaxHomeScreen,
  RevenueLedgerScreen,
  TaxFilingsScreen,
  TaxFilingGuideScreen,
  TaxEstimateScreen,
  TaxSettingsScreen,
  WardTaxScreen,
} = await import('@/features/tax/screens');
const { TaxPoliciesScreen } = await import('@/features/platform-administration/screens/TaxPoliciesScreen');

// ------------------------------------------------------------------------------ fixtures

const policy: TaxPolicyDto = {
  policyId: 2,
  taxYear: 2026,
  versionNo: 1,
  inherited: false,
  legalBasis: 'Nghị định 141/2026/NĐ-CP',
  revenueThreshold: 1_000_000_000,
  eInvoiceThreshold: 1_000_000_000,
  group2Ceiling: 3_000_000_000,
  group3Ceiling: 50_000_000_000,
  pitDeductsThreshold: true,
  pitProfitRateG2: 0.15,
  pitProfitRateG3: 0.17,
  pitProfitRateG4: 0.2,
  annualNoticeMonth: 1,
  annualNoticeDay: 31,
  warnRatio: 0.8,
  note: null,
  createdAt: '2026-01-02T00:00:00Z',
  rates: [
    { code: 'FOOD_SERVICE', name: 'Dịch vụ ăn uống', vatRate: 0.03, pitRate: 0.015, note: null },
    { code: 'OTHER', name: 'Ngành khác', vatRate: 0.02, pitRate: 0.01, note: 'Chưa phân loại' },
  ],
};

const profile: TaxProfileDto = {
  exists: true,
  taxCode: '0123456789',
  industryCode: 'FOOD_SERVICE',
  industryName: 'Dịch vụ ăn uống',
  eInvoiceRegistered: false,
  shareRevenueWithWard: false,
  consentUpdatedAt: null,
};

const overview = (extra: Partial<TaxOverviewDto> = {}): TaxOverviewDto => ({
  taxYear: 2026,
  today: '2026-10-18',
  yearEnded: false,
  policy,
  revenue: { online: 540_000_000, recorded: 100_000_000, total: 640_000_000 },
  group: 'G1',
  groupDescription: 'Doanh thu dưới ngưỡng không chịu thuế',
  level: 'NEAR',
  thresholdRatio: 0.64,
  remainingToThreshold: 360_000_000,
  projection: {
    enough: true,
    daysOfData: 200,
    dailyRate: 3_200_000,
    projectedRevenue: 1_168_000_000,
    projectedGroup: 'G2',
    projectedLevel: 'OVER',
    willCross: true,
    crossingDate: '2026-12-12',
  },
  obligations: [
    { code: 'KEEP_REVENUE_BOOK', title: 'Ghi chép doanh thu hằng ngày', detail: 'StreetBiz tự ghi đơn hàng.', kind: 'TODO', done: true },
    { code: 'ANNUAL_REVENUE_NOTICE', title: 'Thông báo doanh thu thực tế của năm', detail: 'Hạn 31/01 năm sau.', kind: 'TODO', done: false },
  ],
  obligationsOnceOver: [{ code: 'EINVOICE', title: 'Dùng hoá đơn điện tử', detail: 'Khi doanh thu trên ngưỡng.', kind: 'TODO', done: null }],
  nextDeadline: {
    periodType: 'YEAR',
    periodNo: 0,
    label: 'Thông báo doanh thu năm 2026',
    dueDate: '2027-01-31',
    daysLeft: 105,
    status: 'NOT_YET',
  },
  profile,
  months: Array.from({ length: 12 }, (_, index) => ({
    month: index + 1,
    online: index < 10 ? 54_000_000 : 0,
    recorded: index < 10 ? 10_000_000 : 0,
    total: index < 10 ? 64_000_000 : 0,
  })),
  disclaimer: 'Số liệu chỉ để tham khảo.',
  ...extra,
});

const ledger: RevenueLedgerDto = {
  year: 2026,
  month: 10,
  totals: { online: 250_000, recorded: 300_000, total: 550_000 },
  days: [
    {
      date: '2026-10-18',
      online: 150_000,
      onlineOrders: 2,
      recorded: 300_000,
      total: 450_000,
      entries: [
        { entryId: 5, date: '2026-10-18', amount: 300_000, channel: 'CASH', note: 'Bán tại chỗ', createdAt: '2026-10-18T03:00:00Z', voided: false, voidReason: null },
      ],
    },
    {
      date: '2026-10-17',
      online: 100_000,
      onlineOrders: 1,
      recorded: 0,
      total: 100_000,
      entries: [
        { entryId: 4, date: '2026-10-17', amount: 500_000, channel: 'CASH', note: null, createdAt: '2026-10-17T03:00:00Z', voided: true, voidReason: 'Nhập nhầm' },
      ],
    },
  ],
};

const declarations: TaxDeclarationsDto = {
  taxYear: 2026,
  today: '2026-10-18',
  group: 'G1',
  disclaimer: 'Số liệu chỉ để tham khảo.',
  periods: [
    {
      periodType: 'YEAR', periodNo: 0, label: 'Thông báo doanh thu năm 2026', start: '2026-01-01', end: '2026-12-31',
      dueDate: '2027-01-31', status: 'OPEN', required: true, canFile: true, systemRevenue: 850_000_000, filing: null,
    },
    {
      periodType: 'QUARTER', periodNo: 3, label: 'Quý 3/2026', start: '2026-07-01', end: '2026-09-30',
      dueDate: '2026-10-31', status: 'FILED', required: true, canFile: true, systemRevenue: 300_000_000,
      filing: {
        revenueDeclared: 300_000_000, revenueSystem: 300_000_000, filedOn: '2026-10-10', authorityReference: 'BN-77',
        receiptUrl: null, note: null, createdAt: '2026-10-10T03:00:00Z', updatedAt: null,
      },
    },
    {
      periodType: 'QUARTER', periodNo: 4, label: 'Quý 4/2026', start: '2026-10-01', end: '2026-12-31',
      dueDate: '2027-01-31', status: 'NOT_REQUIRED', required: false, canFile: false, systemRevenue: 0, filing: null,
    },
  ],
};

const filingSheet = (extra: Partial<TaxFilingSheetDto> = {}): TaxFilingSheetDto => ({
  taxYear: 2026,
  periodType: 'QUARTER',
  periodNo: 3,
  label: 'Quý 3/2026',
  start: '2026-07-01',
  end: '2026-09-30',
  dueDate: '2026-10-31',
  status: 'OPEN',
  required: true,
  formCode: '01/CNKD',
  formName: 'Tờ khai thuế đối với hộ kinh doanh, cá nhân kinh doanh',
  formsNote: 'Mẫu theo Thông tư 18/2026/TT-BTC.',
  vendorName: 'Phạm Thị Lan',
  businessName: 'Bánh mì Cô Lan',
  taxCode: '0123456789',
  industryCode: 'FOOD_SERVICE',
  industryName: 'Dịch vụ ăn uống',
  vatRate: 0.03,
  pitRate: 0.015,
  online: 200_000_000,
  recorded: 120_000_000,
  total: 320_000_000,
  cumulativeThroughEnd: 1_100_000_000,
  threshold: 1_000_000_000,
  taxable: true,
  vatEstimate: 9_600_000,
  pitEstimate: 4_800_000,
  pitNote: 'Đã trừ ngưỡng 1 tỷ',
  months: [],
  steps: ['Mở eTax Mobile và chọn Kê khai.', 'Điền doanh thu của kỳ rồi nộp tờ khai.'],
  channels: [
    { name: 'eTax Mobile', description: 'Ứng dụng của Tổng cục Thuế', url: null },
    { name: 'Cổng thuế điện tử', description: 'Khai và nộp trên máy tính', url: 'https://thuedientu.gdt.gov.vn' },
  ],
  disclaimer: 'Bản nháp số liệu, không phải tờ khai.',
  ...extra,
});

const dashboard: WardTaxDashboardDto = {
  taxYear: 2026, today: '2026-10-18', policy, householdCount: 12, activeCount: 9, suspendedCount: 1, endedCount: 2,
  notStartedCount: 0, withTaxCode: 7, withoutTaxCode: 5, sharingRevenue: 3, groups: { g1: 8, g2: 2, g3: 0, g4: 0, noRevenue: 2 },
  nearThresholdCount: 1, overThresholdCount: 2, noticeFiled: 4, noticeNotFiled: 8, noticeDueDate: '2027-01-31',
  pendingReferrals: 3, reportedReferrals: 1, disclaimer: 'Số liệu chỉ để tham khảo.',
};

const households: WardTaxHouseholdsDto = {
  taxYear: 2026,
  households: [
    {
      vendorId: 1, displayName: 'Bánh mì Cô Lan', ownerName: 'Phạm Thị Lan', phone: '0905000101', address: '123 NVL',
      businessLine: 'Ăn uống', vendorType: 'FIXED_STOREFRONT', status: 'ACTIVE', slotCodes: ['NVL-01'], permitStatus: 'ACTIVE',
      approvedAt: '2026-01-05T00:00:00Z', lastInspectionAt: null, lastOrderAt: null, hasTaxCode: true,
      taxCodeMasked: '••••••••1234', eInvoiceRegistered: false, noticeFiled: true, sharesRevenue: true, revenue: 850_000_000, group: 'G1',
    },
    {
      vendorId: 2, displayName: 'Xe nước ép', ownerName: 'Hoàng Văn Tám', phone: null, address: null, businessLine: null,
      vendorType: 'ITINERANT', status: 'ENDED', slotCodes: [], permitStatus: null, approvedAt: '2026-02-05T00:00:00Z',
      lastInspectionAt: null, lastOrderAt: null, hasTaxCode: false, taxCodeMasked: '', eInvoiceRegistered: false,
      noticeFiled: false, sharesRevenue: false, revenue: null, group: null,
    },
  ],
};

const referral = (extra: Partial<TaxReferralDto> = {}): TaxReferralDto => ({
  referralId: 7,
  reasonCode: 'ADDRESS_CHANGED',
  reasonLabel: 'Đổi địa điểm kinh doanh',
  summary: 'Hộ Bánh mì Cô Lan được duyệt đổi địa điểm sang 200 Hoàng Diệu.',
  vendorId: 1,
  vendorName: 'Bánh mì Cô Lan',
  detectedAt: '2026-10-14T03:00:00Z',
  status: 'PENDING',
  handledAt: null,
  handledByName: null,
  authorityReference: null,
  handlingNote: null,
  ...extra,
});

/** Answers each GET by the longest matching path prefix. */
function serve(routes: Record<string, unknown>) {
  client.apiGet.mockImplementation(async (url: string) => {
    const path = Object.keys(routes)
      .filter((prefix) => url.startsWith(prefix))
      .sort((a, b) => b.length - a.length)[0];
    if (path === undefined) throw new Error(`unexpected GET ${url}`);
    return routes[path];
  });
}

function mount(path: string, route: string, element: ReactNode) {
  return render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route path={route} element={element} />
          <Route path="*" element={<p>OTHER PAGE</p>} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  useToastStore.getState().hide();
});
afterEach(cleanup);

// ------------------------------------------------------------------------- household screens

describe('TaxHomeScreen', () => {
  it('shows revenue against the threshold, the forecast and the next deadline', async () => {
    serve({ '/vendor/tax/overview': overview() });
    mount('/vendor/tax', '/vendor/tax', <TaxHomeScreen />);

    expect(await screen.findByText('Doanh thu năm 2026 đến nay')).toBeInTheDocument();
    expect(screen.getByText('640.000.000 đ')).toBeInTheDocument();
    expect(screen.getByText(/Còn 360\.000\.000 đ nữa là chạm ngưỡng 1\.000\.000\.000 đ\/năm\./)).toBeInTheDocument();
    expect(screen.getByText('GẦN NGƯỠNG')).toBeInTheDocument();
    expect(screen.getByText(/Dự kiến vượt ngưỡng vào 12\/12\/2026\./)).toBeInTheDocument();
    expect(screen.getByText('Thông báo doanh thu năm 2026')).toBeInTheDocument();
    expect(screen.getByText(/Hạn 31\/01\/2027 · còn 105 ngày/)).toBeInTheDocument();
    expect(screen.getByText('Số liệu chỉ để tham khảo.')).toBeInTheDocument();
  });

  it('says how far over the threshold the household is', async () => {
    serve({
      '/vendor/tax/overview': overview({
        level: 'OVER',
        group: 'G2',
        revenue: { online: 1_050_000_000, recorded: 0, total: 1_050_000_000 },
        // The API never sends a negative remainder: past the threshold it is 0, and the screen
        // must not turn that into "-0 đ".
        remainingToThreshold: 0,
      }),
    });
    mount('/vendor/tax', '/vendor/tax', <TaxHomeScreen />);

    expect(await screen.findByText(/Đã vượt ngưỡng 1\.000\.000\.000 đ khoảng 50\.000\.000 đ\./)).toBeInTheDocument();
    expect(screen.getByText('ĐÃ VƯỢT NGƯỠNG')).toBeInTheDocument();
  });

  it('explains that a forecast needs two weeks of sales', async () => {
    serve({
      '/vendor/tax/overview': overview({
        projection: {
          enough: false, daysOfData: 5, dailyRate: 0, projectedRevenue: 0, projectedGroup: 'G1',
          projectedLevel: 'SAFE', willCross: false, crossingDate: null,
        },
      }),
    });
    mount('/vendor/tax', '/vendor/tax', <TaxHomeScreen />);

    expect(await screen.findByText(/Chưa đủ dữ liệu để dự báo: cần ít nhất 14 ngày/)).toBeInTheDocument();
  });

  it('downloads the revenue book as a workbook', async () => {
    serve({ '/vendor/tax/overview': overview() });
    const blob = new Blob(['x']);
    client.apiGetBlob.mockResolvedValue(blob);
    mount('/vendor/tax', '/vendor/tax', <TaxHomeScreen />);

    await userEvent.click(await screen.findByRole('button', { name: /Tải sổ doanh thu \(Excel\)/ }));

    await waitFor(() => expect(saveFile).toHaveBeenCalledWith(blob, 'so-doanh-thu-2026.xlsx'));
    expect(client.apiGetBlob).toHaveBeenCalledWith('/vendor/tax/revenue-book/export?year=2026');
  });

  describe('reminder to record direct sales', () => {
    beforeEach(() => localStorage.clear());

    it('counts the days since the last direct sale was recorded and opens the add sheet for today', async () => {
      serve({ '/vendor/tax/overview': overview({ lastRecordedDate: '2026-10-15' }) });
      mount('/vendor/tax', '/vendor/tax', <TaxHomeScreen />);

      const banner = await screen.findByRole('region', { name: 'Đã 3 ngày bạn chưa ghi bán trực tiếp' });
      expect(within(banner).getByText('Lần ghi gần nhất: 15/10/2026')).toBeInTheDocument();

      await userEvent.click(within(banner).getByRole('button', { name: /Ghi doanh thu hôm nay/ }));
      expect(await screen.findByText('OTHER PAGE')).toBeInTheDocument();
    });

    it('says so plainly to a household that has never recorded one', async () => {
      serve({ '/vendor/tax/overview': overview({ lastRecordedDate: null }) });
      mount('/vendor/tax', '/vendor/tax', <TaxHomeScreen />);

      const banner = await screen.findByRole('region', { name: 'Bạn chưa ghi khoản bán trực tiếp nào' });
      expect(within(banner).queryByText(/Lần ghi gần nhất/)).not.toBeInTheDocument();
    });

    it('stays away once today is recorded, and when the API does not say', async () => {
      serve({ '/vendor/tax/overview': overview({ lastRecordedDate: '2026-10-18' }) });
      const first = mount('/vendor/tax', '/vendor/tax', <TaxHomeScreen />);
      await screen.findByText('Doanh thu năm 2026 đến nay');
      expect(screen.queryByRole('region', { name: /chưa ghi/ })).not.toBeInTheDocument();
      first.unmount();

      serve({ '/vendor/tax/overview': overview() });
      mount('/vendor/tax', '/vendor/tax', <TaxHomeScreen />);
      await screen.findByText('Doanh thu năm 2026 đến nay');
      expect(screen.queryByRole('region', { name: /chưa ghi/ })).not.toBeInTheDocument();
    });

    it('is not shown on an earlier year, whose book is closed', async () => {
      serve({ '/vendor/tax/overview': overview({ taxYear: 2026, today: '2027-01-10', yearEnded: true, lastRecordedDate: null }) });
      mount('/vendor/tax', '/vendor/tax', <TaxHomeScreen />);

      await screen.findByText('Doanh thu năm 2026 đến nay');
      expect(screen.queryByRole('region', { name: /chưa ghi/ })).not.toBeInTheDocument();
    });

    it('hides for the rest of the day when the household did not sell directly', async () => {
      serve({ '/vendor/tax/overview': overview({ lastRecordedDate: '2026-10-17' }) });
      const first = mount('/vendor/tax', '/vendor/tax', <TaxHomeScreen />);

      const banner = await screen.findByRole('region', { name: 'Hôm nay bạn chưa ghi bán trực tiếp' });
      await userEvent.click(within(banner).getByRole('button', { name: 'Hôm nay không bán trực tiếp' }));
      expect(screen.queryByRole('region', { name: /chưa ghi/ })).not.toBeInTheDocument();
      expect(localStorage.getItem('streetbiz.tax.noDirectSalesOn')).toBe('2026-10-18');
      first.unmount();

      // Opened again the same day: still hidden. The next day it is back.
      mount('/vendor/tax', '/vendor/tax', <TaxHomeScreen />);
      await screen.findByText('Doanh thu năm 2026 đến nay');
      expect(screen.queryByRole('region', { name: /chưa ghi/ })).not.toBeInTheDocument();
      cleanup();

      serve({ '/vendor/tax/overview': overview({ today: '2026-10-19', lastRecordedDate: '2026-10-17' }) });
      mount('/vendor/tax', '/vendor/tax', <TaxHomeScreen />);
      expect(await screen.findByRole('region', { name: 'Đã 2 ngày bạn chưa ghi bán trực tiếp' })).toBeInTheDocument();
    });

    it('still works where the browser refuses storage', async () => {
      const getItem = vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
        throw new Error('blocked');
      });
      const setItem = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
        throw new Error('blocked');
      });
      try {
        serve({ '/vendor/tax/overview': overview({ lastRecordedDate: '2026-10-17' }) });
        mount('/vendor/tax', '/vendor/tax', <TaxHomeScreen />);

        const banner = await screen.findByRole('region', { name: 'Hôm nay bạn chưa ghi bán trực tiếp' });
        await userEvent.click(within(banner).getByRole('button', { name: 'Hôm nay không bán trực tiếp' }));
        expect(screen.queryByRole('region', { name: /chưa ghi/ })).not.toBeInTheDocument();
      } finally {
        getItem.mockRestore();
        setItem.mockRestore();
      }
    });
  });

  it('shows an error with a retry when the overview cannot be loaded', async () => {
    client.apiGet.mockRejectedValue(new Error('boom'));
    mount('/vendor/tax', '/vendor/tax', <TaxHomeScreen />);

    expect(await screen.findByText('Không tải được dữ liệu')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Thử lại' })).toBeInTheDocument();
  });
});

describe('RevenueLedgerScreen', () => {
  it('lists the month by day, marks voided entries and totals the month', async () => {
    serve({ '/vendor/tax/ledger': ledger });
    mount('/vendor/tax/ledger', '/vendor/tax/ledger', <RevenueLedgerScreen />);

    expect(await screen.findByText('18/10/2026')).toBeInTheDocument();
    expect(screen.getByText('550.000 đ')).toBeInTheDocument();
    expect(screen.getByText(/2 đơn StreetBiz đã hoàn tất · 150\.000 đ/)).toBeInTheDocument();
    expect(screen.getByText(/Đã huỷ: Nhập nhầm · không tính vào doanh thu/)).toBeInTheDocument();
    // A voided entry cannot be voided again.
    expect(screen.queryByRole('button', { name: 'Huỷ khoản 500.000 đ' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Huỷ khoản 300.000 đ' })).toBeInTheDocument();
  });

  it('records a direct sale with the date, amount and channel chosen', async () => {
    serve({ '/vendor/tax/ledger': ledger });
    client.apiPost.mockResolvedValue({});
    mount('/vendor/tax/ledger', '/vendor/tax/ledger', <RevenueLedgerScreen />);

    await userEvent.click(await screen.findByRole('button', { name: /Ghi doanh thu/ }));
    const dialog = await screen.findByRole('dialog');
    const submit = within(dialog).getByRole('button', { name: 'Ghi vào sổ' });
    expect(submit).toBeDisabled();

    await userEvent.type(within(dialog).getByLabelText('Số tiền (đồng)'), '2500000');
    expect(within(dialog).getByLabelText('Số tiền (đồng)')).toHaveValue('2.500.000');
    await userEvent.click(within(dialog).getByRole('radio', { name: 'Chuyển khoản' }));
    await userEvent.type(within(dialog).getByLabelText('Ghi chú (không bắt buộc)'), 'Khách quen');
    expect(submit).toBeEnabled();
    await userEvent.click(submit);

    await waitFor(() => expect(client.apiPost).toHaveBeenCalledTimes(1));
    expect(client.apiPost).toHaveBeenCalledWith('/vendor/tax/revenue-entries', {
      date: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/),
      amount: 2_500_000,
      channel: 'BANK_TRANSFER',
      note: 'Khách quen',
    });
  });

  it('opens the add sheet on the day a reminder link names, on that day\'s month', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-11-02T09:00:00'));
    try {
      serve({ '/vendor/tax/ledger': ledger });
      mount('/vendor/tax/ledger?add=2026-10-15', '/vendor/tax/ledger', <RevenueLedgerScreen />);

      const dialog = await screen.findByRole('dialog');
      expect(within(dialog).getByLabelText('Ngày bán')).toHaveValue('2026-10-15');
      expect(client.apiGet).toHaveBeenCalledWith('/vendor/tax/ledger?year=2026&month=10');
    } finally {
      vi.useRealTimers();
    }
  });

  it('opens the add sheet for today from the banner, and lets it be closed', async () => {
    serve({ '/vendor/tax/ledger': ledger });
    mount('/vendor/tax/ledger?add=today', '/vendor/tax/ledger', <RevenueLedgerScreen />);

    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByLabelText('Ngày bán')).toHaveValue(todayIso());
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });

  it('ignores an add link for a future day', async () => {
    serve({ '/vendor/tax/ledger': ledger });
    mount('/vendor/tax/ledger?add=2999-01-01', '/vendor/tax/ledger', <RevenueLedgerScreen />);

    await screen.findByText('18/10/2026');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('refuses an amount above the per-entry limit', async () => {
    serve({ '/vendor/tax/ledger': ledger });
    mount('/vendor/tax/ledger', '/vendor/tax/ledger', <RevenueLedgerScreen />);

    await userEvent.click(await screen.findByRole('button', { name: /Ghi doanh thu/ }));
    const dialog = await screen.findByRole('dialog');
    await userEvent.type(within(dialog).getByLabelText('Số tiền (đồng)'), '10000000001');

    expect(within(dialog).getByText('Một lần ghi tối đa 10 tỷ đồng.')).toBeInTheDocument();
    expect(within(dialog).getByRole('button', { name: 'Ghi vào sổ' })).toBeDisabled();
  });

  it('voids an entry with the reason given', async () => {
    serve({ '/vendor/tax/ledger': ledger });
    client.apiPost.mockResolvedValue({});
    mount('/vendor/tax/ledger', '/vendor/tax/ledger', <RevenueLedgerScreen />);

    await userEvent.click(await screen.findByRole('button', { name: 'Huỷ khoản 300.000 đ' }));
    const dialog = await screen.findByRole('dialog');
    await userEvent.type(within(dialog).getByLabelText('Lý do (không bắt buộc)'), 'Ghi trùng');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Huỷ khoản này' }));

    await waitFor(() =>
      expect(client.apiPost).toHaveBeenCalledWith('/vendor/tax/revenue-entries/5/void', { reason: 'Ghi trùng' }),
    );
  });
});

describe('TaxFilingsScreen', () => {
  it('lists the yearly notice and quarters with their status', async () => {
    serve({ '/vendor/tax/declarations': declarations });
    mount('/vendor/tax/filings', '/vendor/tax/filings', <TaxFilingsScreen />);

    expect(await screen.findByText('Thông báo doanh thu năm 2026')).toBeInTheDocument();
    expect(screen.getByText('ĐẾN KỲ KHAI')).toBeInTheDocument();
    expect(screen.getByText('ĐÃ NỘP')).toBeInTheDocument();
    expect(screen.getByText('CHƯA PHẢI KHAI')).toBeInTheDocument();
    expect(screen.getByText(/Biên nhận: BN-77/)).toBeInTheDocument();
    // Only a period that can be filed offers the button; a not-required quarter does not.
    expect(screen.getAllByRole('button', { name: 'Xác nhận đã nộp' })).toHaveLength(1);
    expect(screen.getByRole('button', { name: 'Gỡ xác nhận' })).toBeInTheDocument();
  });

  it('warns when the declared revenue is below what StreetBiz records for the period', async () => {
    const [year, quarter3, quarter4] = declarations.periods;
    serve({
      '/vendor/tax/declarations': {
        ...declarations,
        periods: [year, { ...quarter3, underDeclared: true, systemRevenue: 340_000_000 }, quarter4],
      },
    });
    mount('/vendor/tax/filings', '/vendor/tax/filings', <TaxFilingsScreen />);

    expect(await screen.findByRole('alert')).toHaveTextContent('thấp hơn doanh thu StreetBiz đang ghi nhận');
    expect(screen.getByRole('alert')).toHaveTextContent('340.000.000 đ');
  });

  it('confirms a filing prefilled with the revenue StreetBiz recorded', async () => {
    serve({ '/vendor/tax/declarations': declarations });
    client.apiPut.mockResolvedValue({});
    mount('/vendor/tax/filings', '/vendor/tax/filings', <TaxFilingsScreen />);

    await userEvent.click(await screen.findByRole('button', { name: 'Xác nhận đã nộp' }));
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByLabelText('Doanh thu bạn đã khai (đồng)')).toHaveValue('850.000.000');
    await userEvent.type(within(dialog).getByLabelText('Mã biên nhận / số tham chiếu (không bắt buộc)'), 'BN-2027-1');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Xác nhận đã nộp' }));

    await waitFor(() => expect(client.apiPut).toHaveBeenCalledTimes(1));
    expect(client.apiPut).toHaveBeenCalledWith('/vendor/tax/declarations/2026/year/0', {
      revenueDeclared: 850_000_000,
      filedOn: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/),
      authorityReference: 'BN-2027-1',
      receiptUrl: null,
      note: null,
    });
  });

  it('takes back a confirmation only after asking', async () => {
    serve({ '/vendor/tax/declarations': declarations });
    client.apiDelete.mockResolvedValue(undefined);
    mount('/vendor/tax/filings', '/vendor/tax/filings', <TaxFilingsScreen />);

    await userEvent.click(await screen.findByRole('button', { name: 'Gỡ xác nhận' }));
    expect(client.apiDelete).not.toHaveBeenCalled();
    const dialog = await screen.findByRole('dialog');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Gỡ xác nhận' }));

    await waitFor(() => expect(client.apiDelete).toHaveBeenCalledWith('/vendor/tax/declarations/2026/quarter/3'));
  });
});

describe('TaxEstimateScreen', () => {
  const estimate = {
    taxYear: 2026, basis: 'ACTUAL', revenue: 1_200_000_000, industryCode: 'FOOD_SERVICE', industryName: 'Dịch vụ ăn uống',
    group: 'G2', groupDescription: 'Doanh thu từ 1 tỷ đến 3 tỷ', taxable: true, vatRate: 0.03, pitRate: 0.015,
    vat: 36_000_000, pitBase: 200_000_000, pitOnRevenue: 3_000_000, totalOnRevenue: 39_000_000, effectiveRate: 0.0325,
    costRatio: null, profit: null, pitProfitRate: null, pitOnProfit: null, totalOnProfit: null, cheaper: null,
    pitDeductsThreshold: true, revenueThreshold: 1_000_000_000, legalBasis: 'Nghị định 141/2026/NĐ-CP',
    disclaimer: 'Số liệu chỉ để tham khảo.',
  };

  it('shows the revenue-based tax with its working', async () => {
    serve({ '/vendor/tax/estimate': estimate });
    mount('/vendor/tax/estimate', '/vendor/tax/estimate', <TaxEstimateScreen />);

    expect(await screen.findByText('Tính theo tỷ lệ trên doanh thu')).toBeInTheDocument();
    expect(screen.getByText('Thuế GTGT (3%)')).toBeInTheDocument();
    expect(screen.getByText('36.000.000 đ')).toBeInTheDocument();
    expect(screen.getByText(/Tính trên phần doanh thu vượt 1\.000\.000\.000 đ: 200\.000\.000 đ/)).toBeInTheDocument();
    expect(screen.getByText('39.000.000 đ')).toBeInTheDocument();
  });

  it('says income is the only method once revenue passes the group-2 ceiling', async () => {
    serve({
      '/vendor/tax/estimate': {
        ...estimate,
        revenue: 4_000_000_000,
        group: 'G3',
        groupDescription: 'Doanh thu trên 3 tỷ đến 50 tỷ',
        revenueMethodAllowed: false,
      },
    });
    mount('/vendor/tax/estimate', '/vendor/tax/estimate', <TaxEstimateScreen />);

    expect(await screen.findByRole('note')).toHaveTextContent('bắt buộc tính theo thu nhập');
    expect(screen.queryByText('Tính theo tỷ lệ trên doanh thu')).not.toBeInTheDocument();
  });

  it('offers both methods while revenue is within the group-2 ceiling', async () => {
    serve({ '/vendor/tax/estimate': { ...estimate, revenueMethodAllowed: true } });
    mount('/vendor/tax/estimate', '/vendor/tax/estimate', <TaxEstimateScreen />);

    expect(await screen.findByText('Tính theo tỷ lệ trên doanh thu')).toBeInTheDocument();
    expect(screen.queryByRole('note')).not.toBeInTheDocument();
  });

  it('says there is nothing to pay below the threshold', async () => {
    serve({ '/vendor/tax/estimate': { ...estimate, taxable: false, group: 'G1', revenue: 500_000_000 } });
    mount('/vendor/tax/estimate', '/vendor/tax/estimate', <TaxEstimateScreen />);

    expect(await screen.findByText('CHƯA PHẢI NỘP THUẾ')).toBeInTheDocument();
    expect(screen.queryByText('Tính theo tỷ lệ trên doanh thu')).not.toBeInTheDocument();
  });

  it('tells the household when the forecast fell back to actual revenue', async () => {
    serve({ '/vendor/tax/estimate': estimate });
    mount('/vendor/tax/estimate', '/vendor/tax/estimate', <TaxEstimateScreen />);

    await userEvent.click(await screen.findByRole('tab', { name: 'Dự báo cả năm' }));

    expect(await screen.findByText(/Chưa đủ dữ liệu để dự báo cả năm/)).toBeInTheDocument();
  });

  it('asks for a figure before trying one of its own', async () => {
    serve({ '/vendor/tax/estimate': estimate });
    mount('/vendor/tax/estimate', '/vendor/tax/estimate', <TaxEstimateScreen />);

    await userEvent.click(await screen.findByRole('tab', { name: 'Thử số khác' }));

    expect(screen.getByText(/Nhập doanh thu cả năm muốn thử/)).toBeInTheDocument();
    await userEvent.type(screen.getByLabelText('Doanh thu cả năm muốn thử (đồng)'), '1200000000');
    await waitFor(() =>
      expect(client.apiGet).toHaveBeenCalledWith(expect.stringContaining('revenue=1200000000')),
    );
  });
});

describe('TaxFilingGuideScreen', () => {
  const open = (sheet: TaxFilingSheetDto = filingSheet(), search = '?period=QUARTER-3') => {
    serve({ '/vendor/tax/declarations': declarations, '/vendor/tax/filing-sheet': sheet });
    return mount(`/vendor/tax/guide${search}`, '/vendor/tax/guide', <TaxFilingGuideScreen />);
  };

  it('says StreetBiz files nothing, then gives the form, the recorded figures and a reference tax', async () => {
    open();

    expect(await screen.findByText('Mẫu 01/CNKD')).toBeInTheDocument();
    expect(screen.getByText(/không khai, không nộp thuế thay/)).toBeInTheDocument();
    expect(screen.getByText('Tờ khai thuế đối với hộ kinh doanh, cá nhân kinh doanh')).toBeInTheDocument();
    expect(screen.getByText('320.000.000 đ')).toBeInTheDocument();
    expect(screen.getByText('Thuế GTGT tham khảo')).toBeInTheDocument();
    expect(screen.getByText('9.600.000 đ')).toBeInTheDocument();
    expect(screen.getByText('Thuế TNCN tham khảo')).toBeInTheDocument();
    expect(screen.getByText('Đã trừ ngưỡng 1 tỷ')).toBeInTheDocument();
  });

  it('lists the steps in order and links the official channels', async () => {
    open();

    const first = await screen.findByText('Mở eTax Mobile và chọn Kê khai.');
    const second = screen.getByText('Điền doanh thu của kỳ rồi nộp tờ khai.');
    expect(first.compareDocumentPosition(second) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Cổng thuế điện tử' })).toHaveAttribute(
      'href',
      'https://thuedientu.gdt.gov.vn',
    );
    // A channel with no address is described, not linked.
    expect(screen.getByText('Ứng dụng của Tổng cục Thuế')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'eTax Mobile' })).not.toBeInTheDocument();
  });

  it('shows only a notice of revenue, with no tax due, for the yearly period', async () => {
    open(
      filingSheet({
        periodType: 'YEAR',
        periodNo: 0,
        label: 'Thông báo doanh thu năm 2026',
        formCode: '01/TKN-CNKD',
        vatEstimate: null,
        pitEstimate: null,
        pitNote: null,
      }),
      '?period=YEAR-0',
    );

    expect(await screen.findByText('Mẫu 01/TKN-CNKD')).toBeInTheDocument();
    expect(screen.getByText('Không (chỉ thông báo doanh thu)')).toBeInTheDocument();
    expect(screen.queryByText('Thuế GTGT tham khảo')).not.toBeInTheDocument();
  });

  it('opens the next period still to file when the link names none', async () => {
    open(filingSheet({ periodType: 'YEAR', periodNo: 0, label: 'Thông báo doanh thu năm 2026' }), '');

    await screen.findByText('Mẫu 01/CNKD');
    await waitFor(() =>
      expect(client.apiGet).toHaveBeenCalledWith(expect.stringContaining('periodType=YEAR')),
    );
  });

  it('switches period from the strip of periods', async () => {
    open();
    await screen.findByText('Mẫu 01/CNKD');

    await userEvent.click(screen.getByRole('button', { name: /Thông báo doanh thu năm 2026/ }));

    await waitFor(() =>
      expect(client.apiGet).toHaveBeenCalledWith(expect.stringContaining('periodType=YEAR')),
    );
  });

  it('downloads the figures as a draft PDF', async () => {
    client.apiGetBlob.mockResolvedValue(new Blob(['pdf']));
    open();

    await userEvent.click(await screen.findByRole('button', { name: 'Tải bản nháp số liệu (PDF)' }));

    await waitFor(() =>
      expect(client.apiGetBlob).toHaveBeenCalledWith(expect.stringContaining('/vendor/tax/filing-sheet/export')),
    );
    expect(saveFile).toHaveBeenCalledWith(expect.any(Blob), 'so-lieu-khai-thue-2026-quarter-3.pdf');
  });

  it('points to where a filing already made is confirmed', async () => {
    open();

    expect(await screen.findByRole('link', { name: /Xác nhận ở Thông báo & kê khai/ })).toHaveAttribute(
      'href',
      '/vendor/tax/filings',
    );
  });

  it('shows an error with a retry when the figures cannot be loaded', async () => {
    client.apiGet.mockRejectedValue(new Error('boom'));
    mount('/vendor/tax/guide', '/vendor/tax/guide', <TaxFilingGuideScreen />);

    expect(await screen.findByRole('button', { name: /thử lại/i })).toBeInTheDocument();
  });
});

describe('TaxSettingsScreen', () => {
  it('keeps the ward blind to revenue until the household opts in, then saves the choice', async () => {
    serve({ '/vendor/tax/profile': profile, '/vendor/tax/overview': overview() });
    client.apiPut.mockResolvedValue({});
    mount('/vendor/tax/settings', '/vendor/tax/settings', <TaxSettingsScreen />);

    const toggle = await screen.findByRole('switch', { name: /Cho phép phường xem doanh thu/ });
    expect(toggle).toHaveAttribute('aria-checked', 'false');
    const save = screen.getByRole('button', { name: 'Lưu' });
    expect(save).toBeDisabled();

    await userEvent.click(toggle);
    expect(toggle).toHaveAttribute('aria-checked', 'true');
    await userEvent.click(save);

    await waitFor(() =>
      expect(client.apiPut).toHaveBeenCalledWith('/vendor/tax/profile', {
        taxCode: '0123456789',
        industryCode: 'FOOD_SERVICE',
        eInvoiceRegistered: false,
        shareRevenueWithWard: true,
        bankAccountsNotified: false,
      }),
    );
  });

  it('records that the bank accounts were told to the tax office (mẫu 01/BK-STK)', async () => {
    serve({ '/vendor/tax/profile': profile, '/vendor/tax/overview': overview() });
    client.apiPut.mockResolvedValue({});
    mount('/vendor/tax/settings', '/vendor/tax/settings', <TaxSettingsScreen />);

    const toggle = await screen.findByRole('switch', { name: /Đã thông báo tài khoản ngân hàng/ });
    expect(toggle).toHaveAttribute('aria-checked', 'false');
    await userEvent.click(toggle);
    await userEvent.click(screen.getByRole('button', { name: 'Lưu' }));

    await waitFor(() =>
      expect(client.apiPut).toHaveBeenCalledWith(
        '/vendor/tax/profile',
        expect.objectContaining({ bankAccountsNotified: true }),
      ),
    );
  });

  it('rejects a malformed tax code and clears it when emptied', async () => {
    serve({ '/vendor/tax/profile': profile, '/vendor/tax/overview': overview() });
    client.apiPut.mockResolvedValue({});
    mount('/vendor/tax/settings', '/vendor/tax/settings', <TaxSettingsScreen />);

    const code = await screen.findByLabelText('Mã số thuế');
    await userEvent.clear(code);
    await userEvent.type(code, '12345');
    expect(screen.getByText(/Mã số thuế gồm 10 số/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Lưu' })).toBeDisabled();

    await userEvent.clear(code);
    await userEvent.click(screen.getByRole('button', { name: 'Lưu' }));
    await waitFor(() =>
      expect(client.apiPut).toHaveBeenCalledWith('/vendor/tax/profile', expect.objectContaining({ taxCode: null })),
    );
  });

  it('offers the industries of the policy in force with their rates', async () => {
    serve({ '/vendor/tax/profile': profile, '/vendor/tax/overview': overview() });
    mount('/vendor/tax/settings', '/vendor/tax/settings', <TaxSettingsScreen />);

    expect(await screen.findByRole('radio', { name: /Dịch vụ ăn uống/ })).toHaveAttribute('aria-checked', 'true');
    expect(screen.getByText(/GTGT 3% · TNCN 1,5%/)).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: /Ngành khác/ })).toHaveAttribute('aria-checked', 'false');
  });
});

// ------------------------------------------------------------------------------ ward screen

describe('WardTaxScreen', () => {
  const wardRoutes = () =>
    serve({
      '/ward/tax/dashboard': dashboard,
      '/ward/tax/households': households,
      '/ward/tax/referrals': [referral()],
      '/ward/tax/announcements': [],
    });

  it('shows counts only on the overview, never a household', async () => {
    wardRoutes();
    mount('/ward/tax', '/ward/tax', <WardTaxScreen />);

    expect(await screen.findByText('7/12')).toBeInTheDocument(); // tax codes
    expect(screen.getByText('4/12')).toBeInTheDocument(); // notice filed
    expect(screen.getByText('3/12')).toBeInTheDocument(); // sharing revenue
    expect(screen.getByText(/Hạn 31\/01\/2027/)).toBeInTheDocument();
    expect(screen.getByText(/Chỉ là số tổng hợp, không nêu tên hộ/)).toBeInTheDocument();
    expect(screen.queryByText('Bánh mì Cô Lan')).not.toBeInTheDocument();
  });

  it('points to the legal page instead of quoting the policy decree on the overview', async () => {
    wardRoutes();
    mount('/ward/tax', '/ward/tax', <WardTaxScreen />);

    await screen.findByText('7/12');
    expect(screen.queryByText(/Căn cứ:/)).not.toBeInTheDocument();
    expect(screen.queryByText(/phiên bản/)).not.toBeInTheDocument();
    const link = screen.getByRole('link', { name: 'Căn cứ pháp lý' });
    expect(link).toHaveAttribute('href', '/legal/basis#thue');
    expect(link).toHaveAttribute('title', 'Nghị định 141/2026/NĐ-CP');
  });

  it('shows revenue only for the household that shares it, with the tax code masked', async () => {
    wardRoutes();
    mount('/ward/tax', '/ward/tax', <WardTaxScreen />);
    await userEvent.click(await screen.findByRole('tab', { name: 'Hộ kinh doanh' }));

    expect(await screen.findByText('Bánh mì Cô Lan')).toBeInTheDocument();
    expect(screen.getByText('850.000.000 đ')).toBeInTheDocument();
    expect(screen.getByText('••••••••1234')).toBeInTheDocument();
    expect(screen.getByText('Không chia sẻ')).toBeInTheDocument();
    expect(screen.getByText('Chưa khai')).toBeInTheDocument();
  });

  it('narrows the household list by filter and by an accent-free search', async () => {
    wardRoutes();
    mount('/ward/tax', '/ward/tax', <WardTaxScreen />);
    await userEvent.click(await screen.findByRole('tab', { name: 'Hộ kinh doanh' }));
    await screen.findByText('Bánh mì Cô Lan');

    await userEvent.click(screen.getByRole('tab', { name: /Chưa có mã số thuế/ }));
    expect(screen.queryByText('Bánh mì Cô Lan')).not.toBeInTheDocument();
    expect(screen.getByText('Xe nước ép')).toBeInTheDocument();

    await userEvent.click(screen.getByRole('tab', { name: /Tất cả/ }));
    await userEvent.type(screen.getByLabelText('Tìm theo tên hộ, chủ hộ hoặc ô'), 'banh mi');
    expect(screen.getByText('Bánh mì Cô Lan')).toBeInTheDocument();
    expect(screen.queryByText('Xe nước ép')).not.toBeInTheDocument();
  });

  it('records that a case was passed to the tax office', async () => {
    wardRoutes();
    client.apiPost.mockResolvedValue({});
    mount('/ward/tax', '/ward/tax', <WardTaxScreen />);
    await userEvent.click(await screen.findByRole('tab', { name: 'Đề nghị cơ quan thuế' }));

    expect(await screen.findByText('Đổi địa điểm kinh doanh')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Đã báo cơ quan thuế' }));
    const dialog = await screen.findByRole('dialog');
    await userEvent.type(within(dialog).getByLabelText('Số công văn / tham chiếu (không bắt buộc)'), 'CV-12/PHƯỜNG');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Ghi nhận đã báo' }));

    await waitFor(() =>
      expect(client.apiPost).toHaveBeenCalledWith('/ward/tax/referrals/7/report', {
        reference: 'CV-12/PHƯỜNG',
        note: null,
      }),
    );
  });

  it('needs a reason before a case is dismissed', async () => {
    wardRoutes();
    client.apiPost.mockResolvedValue({});
    mount('/ward/tax', '/ward/tax', <WardTaxScreen />);
    await userEvent.click(await screen.findByRole('tab', { name: 'Đề nghị cơ quan thuế' }));

    await userEvent.click(await screen.findByRole('button', { name: 'Không cần báo' }));
    const dialog = await screen.findByRole('dialog');
    const confirm = within(dialog).getByRole('button', { name: 'Ghi nhận không cần báo' });
    expect(confirm).toBeDisabled();
    await userEvent.type(within(dialog).getByLabelText('Lý do không cần báo'), 'Đã báo trực tiếp');
    await userEvent.click(confirm);

    await waitFor(() =>
      expect(client.apiPost).toHaveBeenCalledWith('/ward/tax/referrals/7/dismiss', { reason: 'Đã báo trực tiếp' }),
    );
  });

  it('looks for new cases on request and reports how many it found', async () => {
    wardRoutes();
    client.apiPost.mockResolvedValue({ created: 2, autoClosed: 0, pending: 5 });
    mount('/ward/tax', '/ward/tax', <WardTaxScreen />);
    await userEvent.click(await screen.findByRole('tab', { name: 'Đề nghị cơ quan thuế' }));

    await userEvent.click(await screen.findByRole('button', { name: /Tìm trường hợp mới/ }));

    await waitFor(() => expect(client.apiPost).toHaveBeenCalledWith('/ward/tax/referrals/refresh'));
    await waitFor(() => expect(useToastStore.getState().message).toBe('Tìm thấy 2 trường hợp mới'));
  });

  it('asks before sending an announcement and then sends it to the chosen group', async () => {
    wardRoutes();
    client.apiPost.mockResolvedValue({ recipientCount: 8 });
    mount('/ward/tax', '/ward/tax', <WardTaxScreen />);
    await userEvent.click(await screen.findByRole('tab', { name: 'Thông báo' }));

    await userEvent.click(await screen.findByRole('button', { name: /Mẫu: Nhắc thông báo doanh thu năm/ }));
    await userEvent.click(screen.getByRole('button', { name: 'Gửi thông báo' }));
    expect(client.apiPost).not.toHaveBeenCalled();
    expect(screen.getByText(/Không thể thu hồi sau khi gửi/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Gửi' }));

    await waitFor(() =>
      expect(client.apiPost).toHaveBeenCalledWith('/ward/tax/announcements', {
        segment: 'NOT_FILED',
        taxYear: expect.any(Number),
        title: 'Nhắc thông báo doanh thu năm',
        body: expect.stringContaining('thông báo doanh thu thực tế của năm'),
      }),
    );
  });

  it('exports the workbook for the tax office', async () => {
    wardRoutes();
    const blob = new Blob(['x']);
    client.apiGetBlob.mockResolvedValue(blob);
    mount('/ward/tax', '/ward/tax', <WardTaxScreen />);

    await userEvent.click(await screen.findByRole('button', { name: /Xuất danh sách cho cơ quan thuế/ }));

    await waitFor(() => expect(saveFile).toHaveBeenCalledWith(blob, expect.stringMatching(/^ho-kinh-doanh-thue-\d{4}\.xlsx$/)));
  });
});

// -------------------------------------------------------------------------- platform screen

describe('TaxPoliciesScreen', () => {
  beforeEach(() => {
    usePlatformSession.setState({ token: 'platform-token', admin: { userId: 9, name: 'Quản trị' }, generation: 1 });
  });
  afterEach(() => {
    vi.restoreAllMocks();
    usePlatformSession.setState({ token: '', admin: null, generation: 0 });
  });

  it('lists the versions with the one in force marked', async () => {
    vi.spyOn(platformApi, 'me').mockResolvedValue({ userId: 9, name: 'Quản trị' });
    vi.spyOn(platformApi, 'taxPolicies').mockResolvedValue([
      { policy: { ...policy, versionNo: 2, policyId: 3 }, inForce: true },
      { policy, inForce: false },
    ]);
    mount('/platform/tax-policies', '/platform/tax-policies', <TaxPoliciesScreen />);

    expect(await screen.findByText('Năm 2026 · phiên bản 2')).toBeInTheDocument();
    expect(screen.getByText('Năm 2026 · phiên bản 1')).toBeInTheDocument();
    expect(screen.getByText('ĐANG ÁP DỤNG')).toBeInTheDocument();
    expect(screen.getByText('ĐÃ THAY THẾ')).toBeInTheDocument();
  });

  it('publishes a new version prefilled from the one in force, rates as ratios', async () => {
    vi.spyOn(platformApi, 'me').mockResolvedValue({ userId: 9, name: 'Quản trị' });
    vi.spyOn(platformApi, 'taxPolicies').mockResolvedValue([{ policy, inForce: true }]);
    const create = vi.spyOn(platformApi, 'createTaxPolicy').mockResolvedValue({ policy: { ...policy, versionNo: 2 }, inForce: true });
    mount('/platform/tax-policies', '/platform/tax-policies', <TaxPoliciesScreen />);

    await userEvent.click(await screen.findByRole('button', { name: 'Ban hành phiên bản mới' }));
    const basis = screen.getByLabelText('Căn cứ pháp lý');
    expect(basis).toHaveValue('Nghị định 141/2026/NĐ-CP');
    expect(screen.getByLabelText('Ngưỡng doanh thu không chịu thuế (đồng/năm)')).toHaveValue('1.000.000.000');

    await userEvent.clear(basis);
    await userEvent.type(basis, 'Thông tư mới');
    await userEvent.click(screen.getByRole('button', { name: 'Ban hành phiên bản mới' }));

    await waitFor(() => expect(create).toHaveBeenCalledTimes(1));
    expect(create.mock.calls[0]![0]).toMatchObject({
      taxYear: 2026,
      legalBasis: 'Thông tư mới',
      revenueThreshold: 1_000_000_000,
      pitProfitRateG2: 0.15,
      warnRatio: 0.8,
      annualNoticeMonth: 1,
      annualNoticeDay: 31,
      rates: [
        { code: 'FOOD_SERVICE', vatRate: 0.03, pitRate: 0.015 },
        { code: 'OTHER', vatRate: 0.02, pitRate: 0.01, note: 'Chưa phân loại' },
      ],
    });
  });

  it('will not publish thresholds that do not rise', async () => {
    vi.spyOn(platformApi, 'me').mockResolvedValue({ userId: 9, name: 'Quản trị' });
    vi.spyOn(platformApi, 'taxPolicies').mockResolvedValue([{ policy, inForce: true }]);
    const create = vi.spyOn(platformApi, 'createTaxPolicy');
    mount('/platform/tax-policies', '/platform/tax-policies', <TaxPoliciesScreen />);

    await userEvent.click(await screen.findByRole('button', { name: 'Ban hành phiên bản mới' }));
    const ceiling = screen.getByLabelText('Trần nhóm 2 (đồng/năm)');
    await userEvent.clear(ceiling);
    await userEvent.type(ceiling, '500000000');

    expect(screen.getByText(/Các mốc phải tăng dần/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Ban hành phiên bản mới' })).toBeDisabled();
    expect(create).not.toHaveBeenCalled();
  });
});
