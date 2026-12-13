import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { vi } from 'vitest';
import { vendorRegistrationApi } from '@/core/api';
import { wardApi } from '@/features/ward-administration/ward-api';
import {
  wardFinanceApi,
  type WardFinanceContractDetail,
  type WardFinanceContractItem,
  type WardPenaltyReceipt,
  type WardUnpaidPenalty,
} from '@/features/ward-administration/ward-finance-api';
import { WardFinanceScreen } from '@/features/ward-administration/screens/WardFinanceScreen';
import { WardPenaltiesScreen } from '@/features/ward-administration/screens/WardPenaltiesScreen';
import { useAuthStore } from '@/store/auth-store';

vi.mock('@/core/config/env', () => ({
  env: { apiBaseUrl: 'https://api.example.test/api', useMockApi: false, appEnv: 'test' },
  isDev: true,
  isLiveApi: true,
}));

/**
 * Fines are paid to the State Treasury, not through StreetBiz: the ward checks the receipt a
 * household sends, records the fine as paid, and annuls or amends a decision by a decision of its own.
 */

const listItem: WardFinanceContractItem = {
  contractId: 7,
  slotCode: 'NVL-01',
  zoneName: 'Đường Nguyễn Văn Linh',
  vendorName: 'Xe bánh mì Hai',
  vendorPhone: '0905000101',
  contractStatus: 'ACTIVE',
  startDate: '2026-09-01',
  endDate: '2026-11-29',
  outstanding: 0,
  overdueCount: 0,
  unpaidPenalties: 500_000,
  depositPaid: 0,
  depositRefunded: false,
};

const waiting: WardPenaltyReceipt = {
  receipt: {
    receiptId: 21,
    penaltyId: 3,
    status: 'SUBMITTED',
    receiptUrl: '/api/uploads/evidence/7/aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa.jpg',
    reference: 'KB-2026-77',
    paidOn: '2026-10-20',
    note: 'Nộp tại Kho bạc Hải Châu',
    submittedAt: '2026-10-20T03:00:00Z',
    reviewedAt: null,
    reviewNote: null,
  },
  vendorName: 'Xe bánh mì Hai',
  amount: 500_000,
  decisionNumber: 'QĐXP-1',
  violationLabel: 'Lấn ô',
  slotCode: 'NVL-01',
  penaltyStatus: 'UNPAID',
  reviewedByName: null,
};

const decided: WardPenaltyReceipt = {
  ...waiting,
  receipt: {
    ...waiting.receipt,
    receiptId: 20,
    status: 'REJECTED',
    reviewNote: 'Ảnh mờ',
    reviewedAt: '2026-10-19T03:00:00Z',
  },
  reviewedByName: 'Cán bộ An',
};

const detail = (penaltyStatus: 'PAID' | 'CANCELLED' | 'UNPAID'): WardFinanceContractDetail => ({
  contractId: 7,
  slotId: 1,
  slotCode: 'NVL-01',
  zoneName: 'Đường Nguyễn Văn Linh',
  rentalMode: 'STANDARD',
  vendorName: 'Xe bánh mì Hai',
  vendorPhone: '0905000101',
  contractStatus: 'ACTIVE',
  startDate: '2026-09-01',
  endDate: '2026-11-29',
  scheduleTotal: 0,
  outstanding: 0,
  items: [],
  penalties: [
    {
      penaltyId: 3,
      violationId: 9,
      violationType: 'Lấn ô',
      amount: 500_000,
      status: penaltyStatus,
      decisionNumber: 'QĐXP-1',
      createdAt: '2026-09-10T03:00:00Z',
      paidAt: penaltyStatus === 'PAID' ? '2026-09-12T03:00:00Z' : null,
      waiverReason: null,
    },
  ],
  depositPaid: 0,
  depositRefund: null,
  canRefundDeposit: false,
  refundBlockedReason: null,
  slotPriceOverride: null,
  zonePrice: 900_000,
});

function mount(path: string, authority: string | null = null) {
  useAuthStore.setState({
    user: {
      id: '1', fullName: 'Ward', phone: '0983000001', password: '', role_code: 'WARD_AUTHORITY',
      wardUnitId: 1, account_status: 'ACTIVE',
    },
    sessionExpired: false,
  });
  vi.spyOn(wardApi, 'me').mockResolvedValue({ userId: '1', wardId: 1, name: 'Ward', sanctionAuthorityTitle: authority });
  // The Treasury block under the receipts reads its own account and statements.
  vi.spyOn(wardFinanceApi, 'treasuryAccount').mockResolvedValue({
    accountNumber: '3511.0.0000000',
    accountName: 'Kho bạc Nhà nước khu vực',
    bankName: null,
    canEdit: authority !== null,
  });
  vi.spyOn(wardFinanceApi, 'treasuryStatements').mockResolvedValue({ uncheckedAcceptedCount: 0, imports: [] });
  // The receipt file is opened with the bearer token; nothing here needs its bytes.
  vi.spyOn(vendorRegistrationApi, 'downloadEvidenceFile').mockRejectedValue(new Error('no file in test'));
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route path="/ward/finance" element={<WardFinanceScreen />} />
          <Route path="/ward/penalties" element={<WardPenaltiesScreen />} />
          <Route path="/ward/finance/:contractId" element={<WardFinanceScreen />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  useAuthStore.setState({ user: null, sessionExpired: false });
});

const lateFine: WardUnpaidPenalty = {
  penaltyId: 3,
  violationId: 9,
  violationType: 'Lấn ô',
  amount: 500_000,
  decisionNumber: 'QĐXP-1',
  decidedAt: '2026-09-10T03:00:00Z',
  paymentDueDate: '2026-09-20',
  daysLate: 10,
  lateAmount: 2_500,
  payerName: 'Xe bánh mì Hai',
  payerPhone: '0905000101',
  slotCode: 'NVL-01',
  contractId: 7,
  receiptWaiting: false,
};

const fineWithReceipt: WardUnpaidPenalty = {
  ...lateFine,
  penaltyId: 4,
  violationId: 10,
  violationType: 'Để rác',
  amount: 300_000,
  decisionNumber: null,
  paymentDueDate: '2026-12-11',
  daysLate: 0,
  lateAmount: 0,
  payerName: 'Cơm gà Bà Tư',
  payerPhone: null,
  slotCode: null,
  contractId: null,
  receiptWaiting: true,
};

describe('Ward fines page: every unpaid fine of the ward in one list', () => {
  beforeEach(() => {
    vi.spyOn(wardFinanceApi, 'penaltyReceipts').mockResolvedValue([]);
  });

  it('leads with the fines past their date, what is owed late, and opens the contract that shows each', async () => {
    vi.spyOn(wardFinanceApi, 'unpaidPenalties').mockResolvedValue([lateFine, fineWithReceipt]);
    mount('/ward/penalties');

    const totals = await screen.findByLabelText('Tổng tiền phạt chưa nộp');
    expect(within(totals).getByText('1 khoản · chậm nộp thêm 2.500 đ')).toBeInTheDocument();
    expect(within(totals).getByText('2 khoản')).toBeInTheDocument();
    expect(within(totals).getByText('800.000 đ')).toBeInTheDocument();

    const late = screen.getByText('Xe bánh mì Hai · Lấn ô').closest('li') as HTMLElement;
    expect(within(late).getByText('QUÁ HẠN 10 NGÀY')).toBeInTheDocument();
    expect(within(late).getByText('Hạn 20/09/2026')).toBeInTheDocument();
    expect(within(late).getByText(/Tiền chậm nộp đến hôm nay: 2.500 đ/)).toBeInTheDocument();
    expect(within(late).getByRole('link', { name: /Mở hợp đồng ô NVL-01/ })).toHaveAttribute(
      'href',
      '/ward/finance/7',
    );

    const waitingRow = screen.getByText('Cơm gà Bà Tư · Để rác').closest('li') as HTMLElement;
    expect(within(waitingRow).getByText('CÓ BIÊN LAI CHỜ KIỂM TRA')).toBeInTheDocument();
    expect(within(waitingRow).getByText(/Chưa có số quyết định/)).toBeInTheDocument();
    // No contract of the household in the ward: nothing to open.
    expect(within(waitingRow).queryByRole('link')).not.toBeInTheDocument();
  });

  it('narrows the list to the fines past their date', async () => {
    vi.spyOn(wardFinanceApi, 'unpaidPenalties').mockResolvedValue([lateFine, fineWithReceipt]);
    mount('/ward/penalties');

    fireEvent.click(await screen.findByRole('tab', { name: 'Quá hạn (1)' }));

    expect(screen.getByText('Xe bánh mì Hai · Lấn ô')).toBeInTheDocument();
    expect(screen.queryByText('Cơm gà Bà Tư · Để rác')).not.toBeInTheDocument();
  });

  it('says so when every fine of the ward is paid', async () => {
    vi.spyOn(wardFinanceApi, 'unpaidPenalties').mockResolvedValue([]);
    mount('/ward/penalties');

    expect(await screen.findByText('Không có khoản phạt nào chưa nộp')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Tiền phạt chưa nộp' })).toBeInTheDocument();
  });
});

describe('Ward finance: Treasury receipts of fines', () => {
  beforeEach(() => {
    vi.spyOn(wardFinanceApi, 'listContracts').mockResolvedValue([listItem]);
    vi.spyOn(wardFinanceApi, 'unpaidPenalties').mockResolvedValue([]);
  });

  it('lists the receipts waiting for a check, with what the household wrote', async () => {
    vi.spyOn(wardFinanceApi, 'penaltyReceipts').mockResolvedValue([waiting, decided]);
    mount('/ward/penalties');

    expect(await screen.findByRole('heading', { name: 'Biên lai nộp phạt' })).toBeInTheDocument();
    const row = (await screen.findByText(/Xe bánh mì Hai · Lấn ô/)).closest('li') as HTMLElement;
    expect(within(row).getByText('CHỜ KIỂM TRA')).toBeInTheDocument();
    expect(within(row).getByText('Số chứng từ: KB-2026-77')).toBeInTheDocument();
    expect(within(row).getByText('QĐ số QĐXP-1')).toBeInTheDocument();
    expect(within(row).getByText('Hộ ghi: Nộp tại Kho bạc Hải Châu')).toBeInTheDocument();
    // The decided receipt is on the other tab.
    expect(screen.getAllByText(/Xe bánh mì Hai · Lấn ô/)).toHaveLength(1);
  });

  it('records the fine as paid only after the officer says the receipt was checked', async () => {
    vi.spyOn(wardFinanceApi, 'penaltyReceipts').mockResolvedValue([waiting]);
    const accept = vi
      .spyOn(wardFinanceApi, 'acceptPenaltyReceipt')
      .mockResolvedValue({ message: 'Đã ghi nhận khoản phạt đã nộp vào Kho bạc và phát hành hoá đơn.' });
    mount('/ward/penalties');

    fireEvent.click(await screen.findByRole('button', { name: 'Đã đối chiếu, ghi nhận đã nộp' }));
    const panel = await screen.findByRole('group', { name: 'Ghi nhận đã nộp Kho bạc' });
    expect(within(panel).getByText(/Chỉ ghi nhận sau khi đã đối chiếu với Kho bạc/)).toBeInTheDocument();
    expect(accept).not.toHaveBeenCalled();
    fireEvent.change(within(panel).getByLabelText('Ghi chú (nếu có)'), {
      target: { value: 'Khớp số tiền và ngày' },
    });
    fireEvent.click(within(panel).getByRole('button', { name: 'Ghi nhận đã nộp' }));

    await waitFor(() => expect(accept).toHaveBeenCalledWith(21, 'Khớp số tiền và ngày'));
  });

  it('will not turn a receipt down without a reason, then sends it back with the reason', async () => {
    vi.spyOn(wardFinanceApi, 'penaltyReceipts').mockResolvedValue([waiting]);
    const reject = vi
      .spyOn(wardFinanceApi, 'rejectPenaltyReceipt')
      .mockResolvedValue({ message: 'Đã gửi lại biên lai cho hộ.' });
    mount('/ward/penalties');

    fireEvent.click(await screen.findByRole('button', { name: 'Chưa chấp nhận' }));
    const panel = await screen.findByRole('group', { name: 'Từ chối biên lai' });
    const send = within(panel).getByRole('button', { name: 'Gửi lại cho hộ' });
    expect(send).toBeDisabled();

    fireEvent.change(within(panel).getByLabelText('Lý do *'), { target: { value: 'Ảnh mờ' } });
    expect(send).not.toBeDisabled();
    fireEvent.click(send);

    await waitFor(() => expect(reject).toHaveBeenCalledWith(21, 'Ảnh mờ'));
  });

  it('shows the receipts already handled, with who handled them, on their own tab', async () => {
    vi.spyOn(wardFinanceApi, 'penaltyReceipts').mockResolvedValue([waiting, decided]);
    mount('/ward/penalties');

    fireEvent.click(await screen.findByRole('tab', { name: /Đã xử lý \(1\)/ }));

    expect(await screen.findByText('CHƯA CHẤP NHẬN')).toBeInTheDocument();
    expect(screen.getByText('Phường ghi: Ảnh mờ')).toBeInTheDocument();
    expect(screen.getByText('Xử lý bởi Cán bộ An')).toBeInTheDocument();
    // A decided receipt has nothing left to press.
    expect(screen.queryByRole('button', { name: 'Chưa chấp nhận' })).not.toBeInTheDocument();
  });

  it('keeps receipts off the rent list and points to the fines page when one is waiting', async () => {
    vi.spyOn(wardFinanceApi, 'penaltyReceipts').mockResolvedValue([waiting, decided]);
    mount('/ward/finance');

    expect(await screen.findByRole('button', { name: /NVL-01.*Xe bánh mì Hai/ })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Biên lai nộp phạt' })).not.toBeInTheDocument();
    fireEvent.click(await screen.findByRole('button', { name: /1 biên lai nộp phạt/ }));

    expect(await screen.findByRole('heading', { name: 'Biên lai nộp phạt' })).toBeInTheDocument();
  });

  it('shows the receipts block on the fines page even before any household sent one', async () => {
    vi.spyOn(wardFinanceApi, 'penaltyReceipts').mockResolvedValue([]);
    mount('/ward/penalties');

    expect(await screen.findByRole('heading', { name: 'Biên lai nộp phạt' })).toBeInTheDocument();
    expect(await screen.findByText('Không có biên lai nào đang chờ')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Kho bạc Nhà nước' })).toBeInTheDocument();
  });
});

describe('Ward finance: correcting a sanction decision', () => {
  beforeEach(() => {
    vi.spyOn(wardFinanceApi, 'penaltyReceipts').mockResolvedValue([]);
  });

  it('annuls or amends a paid fine by a numbered decision of the decider (Điều 13 NĐ 118)', async () => {
    vi.spyOn(wardFinanceApi, 'getContract').mockResolvedValue(detail('PAID'));
    const correct = vi
      .spyOn(wardFinanceApi, 'correctPenalty')
      .mockResolvedValue({ message: 'Đã huỷ quyết định xử phạt.', id: 5 });
    mount('/ward/finance/7', 'Chủ tịch UBND Phường');

    fireEvent.click(await screen.findByRole('button', { name: 'Huỷ / sửa quyết định' }));
    const panel = await screen.findByRole('group', { name: 'Huỷ hoặc sửa quyết định xử phạt' });
    expect(within(panel).getByText(/Kho bạc hoàn theo Lệnh hoàn trả/)).toBeInTheDocument();
    const annul = within(panel).getByRole('button', { name: 'Ra quyết định huỷ' });
    expect(annul).toBeDisabled();

    fireEvent.change(within(panel).getByLabelText(/Số quyết định huỷ bỏ \/ sửa đổi/), {
      target: { value: '09/QĐ-HB' },
    });
    fireEvent.change(within(panel).getByLabelText(/Căn cứ huỷ \/ sửa/), {
      target: { value: 'Ghi sai hành vi trong biên bản' },
    });
    expect(annul).toBeEnabled();
    fireEvent.click(annul);
    await waitFor(() =>
      expect(correct).toHaveBeenCalledWith(3, {
        change: 'ANNUL',
        newAmount: null,
        decisionNumber: '09/QĐ-HB',
        reason: 'Ghi sai hành vi trong biên bản',
      }),
    );
  });

  it('amends a fine only down to a smaller amount', async () => {
    vi.spyOn(wardFinanceApi, 'getContract').mockResolvedValue(detail('PAID'));
    const correct = vi
      .spyOn(wardFinanceApi, 'correctPenalty')
      .mockResolvedValue({ message: 'Đã sửa quyết định xử phạt.', id: 6 });
    mount('/ward/finance/7', 'Chủ tịch UBND Phường');

    fireEvent.click(await screen.findByRole('button', { name: 'Huỷ / sửa quyết định' }));
    const panel = await screen.findByRole('group', { name: 'Huỷ hoặc sửa quyết định xử phạt' });
    fireEvent.click(within(panel).getByRole('tab', { name: 'Sửa số tiền phạt' }));
    fireEvent.change(within(panel).getByLabelText(/Số quyết định huỷ bỏ \/ sửa đổi/), {
      target: { value: '10/QĐ-SĐ' },
    });
    fireEvent.change(within(panel).getByLabelText(/Căn cứ huỷ \/ sửa/), {
      target: { value: 'Áp sai khung tiền phạt' },
    });
    const amend = within(panel).getByRole('button', { name: 'Ra quyết định sửa' });
    // The amount starts at today's 500.000, which is no change.
    expect(amend).toBeDisabled();
    fireEvent.change(within(panel).getByLabelText('Số tiền phạt đúng'), { target: { value: '300000' } });
    expect(amend).toBeEnabled();
    fireEvent.click(amend);
    await waitFor(() =>
      expect(correct).toHaveBeenCalledWith(3, {
        change: 'AMEND',
        newAmount: 300000,
        decisionNumber: '10/QĐ-SĐ',
        reason: 'Áp sai khung tiền phạt',
      }),
    );
  });

  it('offers no correction without the sanction authority, and calls an annulled fine by its name', async () => {
    vi.spyOn(wardFinanceApi, 'getContract').mockResolvedValue(detail('PAID'));
    mount('/ward/finance/7');
    expect(await screen.findByText(/Chỉ người đã ra quyết định xử phạt/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Huỷ / sửa quyết định' })).not.toBeInTheDocument();
    cleanup();

    vi.spyOn(wardFinanceApi, 'getContract').mockResolvedValue(detail('UNPAID'));
    mount('/ward/finance/7');
    // A fine is State money paid into the Treasury: the ward cannot record it as cash it took.
    expect(await screen.findByText(/Tiền phạt nộp vào Kho bạc Nhà nước, phường không thu/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Ghi nhận đã thu' })).not.toBeInTheDocument();
    cleanup();

    vi.spyOn(wardFinanceApi, 'getContract').mockResolvedValue(detail('CANCELLED'));
    mount('/ward/finance/7', 'Chủ tịch UBND Phường');
    expect(await screen.findByText('QUYẾT ĐỊNH ĐÃ HUỶ')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Huỷ / sửa quyết định' })).not.toBeInTheDocument();
  });

  it('lets only the officer with sanction authority reduce or waive a fine (Điều 77)', async () => {
    vi.spyOn(wardFinanceApi, 'getContract').mockResolvedValue(detail('UNPAID'));
    mount('/ward/finance/7');
    expect(await screen.findByText(/Chỉ Chủ tịch, Phó Chủ tịch UBND phường/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Giảm tiền phạt' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Miễn khoản phạt' })).not.toBeInTheDocument();
  });

  it('waives a fine with the number of the decision that waives it', async () => {
    vi.spyOn(wardFinanceApi, 'getContract').mockResolvedValue(detail('UNPAID'));
    const waive = vi
      .spyOn(wardFinanceApi, 'waivePenalty')
      .mockResolvedValue({ message: 'Đã miễn khoản phạt.' });
    mount('/ward/finance/7', 'Chủ tịch UBND Phường');

    fireEvent.click(await screen.findByRole('button', { name: 'Miễn khoản phạt' }));
    const panel = await screen.findByRole('group', { name: 'Miễn khoản phạt này' });
    const confirm = within(panel).getByRole('button', { name: 'Xác nhận miễn' });
    expect(confirm).toBeDisabled();
    fireEvent.change(within(panel).getByLabelText(/Lý do miễn/), { target: { value: 'Hộ nghèo, đã khắc phục' } });
    expect(confirm).toBeDisabled(); // the decision number is still missing
    fireEvent.change(within(panel).getByLabelText(/Số quyết định miễn tiền phạt/), { target: { value: '07/QĐ-MP' } });
    expect(confirm).toBeEnabled();
    fireEvent.click(confirm);

    await waitFor(() => expect(waive).toHaveBeenCalledWith(3, 'Hộ nghèo, đã khắc phục', '07/QĐ-MP'));
  });

  it('reduces a fine to a smaller amount by a decision', async () => {
    vi.spyOn(wardFinanceApi, 'getContract').mockResolvedValue(detail('UNPAID'));
    const reduce = vi
      .spyOn(wardFinanceApi, 'reducePenalty')
      .mockResolvedValue({ message: 'Đã giảm khoản phạt.' });
    mount('/ward/finance/7', 'Chủ tịch UBND Phường');

    fireEvent.click(await screen.findByRole('button', { name: 'Giảm tiền phạt' }));
    const panel = await screen.findByRole('group', { name: 'Giảm tiền phạt' });
    const confirm = within(panel).getByRole('button', { name: 'Xác nhận giảm' });
    // The amount starts at today's 500.000, which is not a reduction.
    expect(confirm).toBeDisabled();
    fireEvent.change(within(panel).getByLabelText('Số tiền phạt sau khi giảm'), { target: { value: '250000' } });
    fireEvent.change(within(panel).getByLabelText(/Số quyết định giảm tiền phạt/), { target: { value: '08/QĐ-GP' } });
    fireEvent.change(within(panel).getByLabelText(/Lý do giảm/), { target: { value: 'Hoàn cảnh khó khăn' } });
    expect(confirm).toBeEnabled();
    fireEvent.click(confirm);

    await waitFor(() => expect(reduce).toHaveBeenCalledWith(3, 250000, '08/QĐ-GP', 'Hoàn cảnh khó khăn'));
  });
});
