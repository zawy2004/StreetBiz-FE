import { cleanup, configure, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { useToastStore } from '@/components/feedback';
import {
  complianceApi,
  wardApi,
  type PenaltyScheduleItem,
  type WardViolationTarget,
} from '@/features/ward-administration/ward-api';
import { wardConfigApi } from '@/features/ward-administration/ward-config-api';

vi.mock('@/core/config/env', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/core/config/env')>();
  return { ...actual, isLiveApi: true };
});

const { RecordViolationScreen } =
  await import('@/features/ward-administration/screens/RecordViolationScreen');

configure({ asyncUtilTimeout: 5_000 });

const SCHEDULES: PenaltyScheduleItem[] = [
  {
    scheduleId: 1,
    violationType: 'UNAUTHORIZED_BUSINESS_USE',
    violationTypeName: 'Sử dụng trái phép vỉa hè để kinh doanh',
    penaltyAmount: 2500000,
    legalBasis: 'Nghị định 168/2024/NĐ-CP, Điều 12',
  },
];

const LAN: WardViolationTarget = {
  vendorId: 11,
  ownerName: 'Trần Thị Lan',
  phone: '0905000101',
  storeNames: ['Bánh mì Cô Lan', 'Xôi Cô Lan'],
  slots: [
    { contractId: 501, slotId: 41, slotCode: 'A-01', zoneName: 'Khu A', contractStatus: 'ACTIVE' },
    {
      contractId: 502,
      slotId: 42,
      slotCode: 'A-02',
      zoneName: 'Khu A',
      contractStatus: 'SUSPENDED',
    },
  ],
};

function setup() {
  const search = vi
    .spyOn(complianceApi, 'searchViolationTargets')
    .mockImplementation(async (q: string) =>
      q === ''
        ? { items: [LAN], total: 26 }
        : q.toLowerCase() === 'a-01'
          ? { items: [LAN], total: 1 }
          : { items: [], total: 0 },
    );
  vi.spyOn(complianceApi, 'listPenaltySchedules').mockResolvedValue(SCHEDULES);
  vi.spyOn(wardApi, 'me').mockResolvedValue({ sanctionAuthorityTitle: null } as never);
  vi.spyOn(wardConfigApi, 'slotGrid').mockResolvedValue({ slots: [] } as never);
  vi.spyOn(wardConfigApi, 'listZones').mockResolvedValue([] as never);
  const record = vi
    .spyOn(complianceApi, 'recordViolation')
    // Only the request matters here; refusing it keeps the screen on step 1.
    .mockRejectedValue(new Error('stop'));
  return { search, record };
}

function renderScreen() {
  return render(
    <MemoryRouter initialEntries={['/ward/patrol/violations/new']}>
      <Routes>
        <Route path="/ward/patrol/violations/new" element={<RecordViolationScreen />} />
      </Routes>
    </MemoryRouter>,
  );
}

const STEP1 = 'Lập biên bản vi phạm (Bước 1)';

async function finishRecord(user: ReturnType<typeof userEvent.setup>) {
  await user.click(await screen.findByRole('radio', { name: /Sử dụng trái phép vỉa hè/ }));
  await user.type(screen.getByLabelText('Mô tả chi tiết vi phạm tại hiện trường'), 'Lấn vạch');
  await user.click(screen.getByRole('button', { name: STEP1 }));
}

describe('RecordViolationScreen household search (live)', { timeout: 20_000 }, () => {
  beforeEach(() => useToastStore.setState({ message: null }));
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('chooses nobody by itself and says how many households are not shown', async () => {
    setup();
    renderScreen();

    await screen.findByRole('radio', { name: 'Bánh mì Cô Lan · Xôi Cô Lan (Trần Thị Lan)' });
    expect(
      screen.getByText('Hiện 1/26 hộ. Gõ thêm tên, số điện thoại hoặc mã ô để thu hẹp.'),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: STEP1 })).toBeDisabled();
    expect(screen.getByText(/^Còn thiếu: hộ kinh doanh/)).toBeInTheDocument();
  });

  it('searches on the server once typing stops', async () => {
    const { search } = setup();
    const user = userEvent.setup();
    renderScreen();
    await screen.findByText(/Hiện 1\/26 hộ/);

    await user.type(screen.getByLabelText('Tìm hộ kinh doanh'), 'A-01');
    await screen.findByText('1 hộ khớp “A-01”.');
    expect(search).toHaveBeenLastCalledWith('A-01');
    // Debounced: not one request per key.
    expect(search.mock.calls.length).toBeLessThan(4);

    await user.clear(screen.getByLabelText('Tìm hộ kinh doanh'));
    await user.type(screen.getByLabelText('Tìm hộ kinh doanh'), 'không có');
    expect(await screen.findByText(/Không có hộ nào khớp “không có”/)).toBeInTheDocument();
  });

  it('a slot chip names the contract and slot, and the pick folds into one card', async () => {
    const { record } = setup();
    const user = userEvent.setup();
    renderScreen();

    expect(
      await screen.findByRole('radio', { name: 'Ô A-02 · Khu A — Bánh mì Cô Lan · Xôi Cô Lan' }),
    ).toHaveTextContent('tạm ngưng');
    await user.click(
      screen.getByRole('radio', { name: 'Ô A-01 · Khu A — Bánh mì Cô Lan · Xôi Cô Lan' }),
    );

    // The list is gone; the choice stays visible with a way back.
    expect(screen.queryByLabelText('Tìm hộ kinh doanh')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Đổi' })).toBeInTheDocument();

    await finishRecord(user);
    await waitFor(() => expect(record).toHaveBeenCalledTimes(1));
    expect(record.mock.calls[0]![0]).toMatchObject({ contractId: 501, slotId: 41, vendorId: 11 });
  });

  it('records against someone not registered with no vendor at all', async () => {
    const { record } = setup();
    const user = userEvent.setup();
    renderScreen();

    await user.click(
      await screen.findByRole('button', { name: 'Người vi phạm chưa đăng ký với phường' }),
    );
    expect(screen.getByText(/Ghi họ tên, đặc điểm nhận dạng/)).toBeInTheDocument();

    await finishRecord(user);
    await waitFor(() => expect(record).toHaveBeenCalledTimes(1));
    expect(record.mock.calls[0]![0]).toMatchObject({
      contractId: undefined,
      slotId: undefined,
      vendorId: undefined,
    });
  });
});
