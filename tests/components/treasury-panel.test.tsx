import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { vi } from 'vitest';

import { useToastStore } from '@/components/feedback';
import { TreasuryPanel } from '@/features/ward-administration/components/finance/TreasuryPanel';
import {
  wardFinanceApi,
  type TreasuryImportSummary,
  type TreasuryLine,
  type WardTreasuryAccount,
} from '@/features/ward-administration/ward-finance-api';
import { useAuthStore } from '@/store/auth-store';

const saveFile = vi.hoisted(() => vi.fn());
vi.mock('@/core/utils/save-file', () => ({ saveFile }));
vi.mock('@/core/config/env', () => ({
  env: { apiBaseUrl: 'https://api.example.test/api', useMockApi: false, appEnv: 'test' },
  isDev: true,
  isLiveApi: true,
}));

/**
 * A fine is paid to the State Treasury, so a household's receipt is only a claim. The ward declares
 * the Treasury account its decisions name, and imports the Treasury's own list of collected fines:
 * the lines that match settle the receipts, the ones that do not are shown to the officer.
 */

const account = (over: Partial<WardTreasuryAccount> = {}): WardTreasuryAccount => ({
  accountNumber: '3511.0.1058023.00000',
  accountName: 'Kho bạc Nhà nước khu vực II',
  bankName: null,
  canEdit: true,
  ...over,
});

const line = (over: Partial<TreasuryLine>): TreasuryLine => ({
  lineNo: 1,
  paidOn: '2026-11-20',
  reference: 'KB-0001',
  decisionNumber: null,
  amount: 500_000,
  payerName: 'Phạm Thị Lan',
  result: 'RECEIPT_ACCEPTED',
  penaltyId: 3,
  receiptId: 21,
  vendorName: 'Xe bánh mì Hai',
  note: null,
  ...over,
});

const summary = (lines: TreasuryLine[]): TreasuryImportSummary => ({
  importId: 4,
  lineCount: lines.length,
  acceptedCount: lines.filter((l) => l.result === 'RECEIPT_ACCEPTED').length,
  confirmedCount: lines.filter((l) => l.result === 'RECEIPT_CONFIRMED').length,
  paidWithoutReceiptCount: lines.filter((l) => l.result === 'PAID_WITHOUT_RECEIPT').length,
  unmatchedCount: lines.filter((l) => l.result === 'NOT_FOUND' || l.result === 'AMOUNT_MISMATCH').length,
  lines,
});

function mount(acc: WardTreasuryAccount = account(), unchecked = 0, importsList: Awaited<ReturnType<typeof wardFinanceApi.treasuryStatements>>['imports'] = []) {
  useAuthStore.setState({
    user: {
      id: '1', fullName: 'Ward', phone: '0983000001', password: '', role_code: 'WARD_AUTHORITY',
      wardUnitId: 1, account_status: 'ACTIVE',
    },
    sessionExpired: false,
  });
  vi.spyOn(wardFinanceApi, 'treasuryAccount').mockResolvedValue(acc);
  vi.spyOn(wardFinanceApi, 'treasuryStatements').mockResolvedValue({
    uncheckedAcceptedCount: unchecked,
    imports: importsList,
  });
  return render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <TreasuryPanel />
    </QueryClientProvider>,
  );
}

const xlsx = () =>
  new File(['x'], 'bang-ke.xlsx', {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });

beforeEach(() => useToastStore.getState().hide());
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  saveFile.mockReset();
  useAuthStore.setState({ user: null, sessionExpired: false });
});

describe('Treasury account on the sanction decisions', () => {
  it('shows the declared account', async () => {
    mount();

    expect(await screen.findByText('3511.0.1058023.00000')).toBeInTheDocument();
    expect(screen.getByText('Kho bạc Nhà nước khu vực II')).toBeInTheDocument();
    expect(screen.getByText('ĐÃ KHAI')).toBeInTheDocument();
  });

  it('says so when none is declared, and lets the sanction authority declare it', async () => {
    const save = vi.spyOn(wardFinanceApi, 'saveTreasuryAccount').mockResolvedValue(account());
    mount(account({ accountNumber: null, accountName: null, canEdit: true }));

    expect(await screen.findByText(/Chưa khai tài khoản/)).toBeInTheDocument();
    expect(screen.getByText('CHƯA KHAI')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Khai tài khoản Kho bạc' }));
    const saveButton = screen.getByRole('button', { name: 'Lưu tài khoản' });
    expect(saveButton).toBeDisabled();

    await userEvent.type(screen.getByLabelText(/Số tài khoản thu ngân sách/), '3511.0.1058023.00000');
    await userEvent.type(screen.getByLabelText(/Tên đơn vị Kho bạc/), 'Kho bạc Nhà nước khu vực II');
    await userEvent.click(saveButton);

    await waitFor(() =>
      expect(save).toHaveBeenCalledWith({
        accountNumber: '3511.0.1058023.00000',
        accountName: 'Kho bạc Nhà nước khu vực II',
        bankName: null,
      }),
    );
  });

  it('leaves it to the Chairman or Vice-Chairman: another officer only reads it', async () => {
    mount(account({ canEdit: false }));

    await screen.findByText('3511.0.1058023.00000');
    expect(screen.queryByRole('button', { name: 'Đổi tài khoản' })).not.toBeInTheDocument();
    expect(screen.getByText(/Chỉ Chủ tịch, Phó Chủ tịch UBND phường/)).toBeInTheDocument();
  });
});

describe('Treasury statement import', () => {
  it('sends the .xlsx the officer picks and reports what matched', async () => {
    const upload = vi.spyOn(wardFinanceApi, 'importTreasuryStatement').mockResolvedValue(
      summary([
        line({ lineNo: 1 }),
        line({ lineNo: 2, result: 'PAID_WITHOUT_RECEIPT', reference: 'KB-0002', receiptId: null, vendorName: 'Quán Hai' }),
        line({ lineNo: 3, result: 'NOT_FOUND', reference: 'KB-0099', penaltyId: null, receiptId: null, vendorName: null, note: 'Không có khoản phạt khớp' }),
      ]),
    );
    mount();
    await screen.findByText('3511.0.1058023.00000');

    const file = xlsx();
    await userEvent.upload(screen.getByLabelText('Chọn bảng kê Kho bạc'), file);

    await waitFor(() => expect(upload).toHaveBeenCalledWith(file));
    const result = await screen.findByText('Kết quả đối chiếu');
    const box = result.parentElement!;
    expect(within(box).getByText(/3 dòng · 1 biên lai được ghi nhận/)).toBeInTheDocument();
    expect(within(box).getByText('1 dòng không khớp')).toBeInTheDocument();
  });

  it('lists only the lines that need the officer: unmatched ones, with the reason', async () => {
    vi.spyOn(wardFinanceApi, 'importTreasuryStatement').mockResolvedValue(
      summary([
        line({ lineNo: 1 }),
        line({ lineNo: 2, result: 'AMOUNT_MISMATCH', reference: 'KB-0002', note: 'Nộp thiếu 100.000 đ' }),
        line({ lineNo: 3, result: 'NOT_FOUND', reference: 'KB-0099', penaltyId: null, receiptId: null, vendorName: null, note: 'Không có khoản phạt khớp' }),
      ]),
    );
    mount();
    await screen.findByText('3511.0.1058023.00000');

    await userEvent.upload(screen.getByLabelText('Chọn bảng kê Kho bạc'), xlsx());

    const table = await screen.findByRole('table');
    expect(within(table).getByText('Nộp thiếu 100.000 đ')).toBeInTheDocument();
    expect(within(table).getByText('Không có khoản phạt khớp')).toBeInTheDocument();
    expect(within(table).getByText('THIẾU TIỀN')).toBeInTheDocument();
    expect(within(table).getByText('KB-0099')).toBeInTheDocument();
    expect(within(table).queryByText('KB-0001')).not.toBeInTheDocument();
  });

  it('says every line matched when none is left over', async () => {
    vi.spyOn(wardFinanceApi, 'importTreasuryStatement').mockResolvedValue(summary([line({ lineNo: 1 })]));
    mount();
    await screen.findByText('3511.0.1058023.00000');

    await userEvent.upload(screen.getByLabelText('Chọn bảng kê Kho bạc'), xlsx());

    expect(await screen.findByText('Mọi dòng đều khớp với khoản phạt của phường.')).toBeInTheDocument();
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
  });

  it('shows the server refusal of a file it cannot read', async () => {
    vi.spyOn(wardFinanceApi, 'importTreasuryStatement').mockRejectedValue(new Error('Tệp không đúng mẫu'));
    mount();
    await screen.findByText('3511.0.1058023.00000');

    await userEvent.upload(screen.getByLabelText('Chọn bảng kê Kho bạc'), xlsx());

    await waitFor(() => expect(useToastStore.getState().message).toContain('Tệp không đúng mẫu'));
    expect(screen.queryByText('Kết quả đối chiếu')).not.toBeInTheDocument();
  });

  it('downloads the template', async () => {
    const blob = new Blob(['xlsx']);
    vi.spyOn(wardFinanceApi, 'treasuryTemplate').mockResolvedValue(blob);
    mount();

    await userEvent.click(await screen.findByRole('button', { name: 'Tải tệp mẫu' }));

    await waitFor(() => expect(saveFile).toHaveBeenCalledWith(blob, 'Bang-ke-thu-phat-Kho-bac.xlsx'));
  });

  it('reminds the officer of accepted receipts the Treasury has not listed yet', async () => {
    mount(account(), 2);

    expect(await screen.findByRole('status')).toHaveTextContent(
      '2 biên lai đã ghi nhận nhưng chưa có trong bảng kê nào của Kho bạc.',
    );
  });

  it('keeps the statements already imported and opens one to read its lines', async () => {
    const rows = [line({ lineNo: 1, reference: 'KB-0555' })];
    vi.spyOn(wardFinanceApi, 'treasuryStatement').mockResolvedValue(rows);
    mount(account(), 0, [
      {
        importId: 4,
        fileName: 'bang-ke-thang-11.xlsx',
        periodFrom: '2026-11-01',
        periodTo: '2026-11-30',
        lineCount: 12,
        matchedCount: 11,
        importedByName: 'Nguyễn Văn An',
        importedAt: '2026-12-01T03:00:00Z',
      },
    ]);

    expect(await screen.findByText('bang-ke-thang-11.xlsx')).toBeInTheDocument();
    expect(screen.getByText(/11\/12 dòng khớp/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Xem dòng' }));

    expect(await screen.findByText('KB-0555')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Đóng' }));
    expect(screen.queryByText('KB-0555')).not.toBeInTheDocument();
  });
});
