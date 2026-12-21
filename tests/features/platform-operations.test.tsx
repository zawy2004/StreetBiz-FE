import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { useToastStore } from '@/components/feedback';
import { DA_NANG_WARDS } from '@/core/auth/danang-wards';
import { auditActionLabel } from '@/features/platform-administration/components/audit-labels';
import {
  platformApi,
  PlatformApiError,
  usePlatformSession,
  type AuditLogEntry,
  type PlatformOfficer,
  type PlatformPage,
  type PlatformRefund,
} from '@/features/platform-administration/platform-api';

const { AuditLogsScreen, OfficersScreen, RefundsScreen } =
  await import('@/features/platform-administration/screens');

function mount(path: string, element: ReactNode) {
  const route = path.split('?')[0]!;
  return render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route path={route} element={element} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

const page = <T,>(items: T[], totalCount = items.length): PlatformPage<T> => ({
  items,
  page: 1,
  pageSize: 20,
  totalCount,
});

const ward = DA_NANG_WARDS[0]!;

const officer = (extra: Partial<PlatformOfficer> = {}): PlatformOfficer => ({
  userId: 41,
  fullName: 'Phan Thị Lan',
  phoneNumber: '0911222333',
  wardUnitId: ward.unitId,
  wardName: ward.unitName,
  accountStatus: 'ACTIVE',
  sanctionAuthorityTitle: null,
  createdAt: '2026-11-01T03:00:00Z',
  lastLoginAt: null,
  activeSessions: 0,
  ...extra,
});

const refund = (extra: Partial<PlatformRefund> = {}): PlatformRefund => ({
  refundId: 7,
  orderId: 70,
  orderCode: 'SB-0070',
  customerName: 'Trần Hồng Anh',
  storefrontName: 'Bánh xèo Cô Tư',
  amount: 45_000,
  refundReason: 'ORDER_REJECTED',
  complaintId: null,
  provider: 'MOMO',
  status: 'PENDING',
  reference: null,
  requestedAt: '2026-12-04T03:00:00Z',
  completedAt: null,
  refundedByHousehold: false,
  dueAt: null,
  overdue: false,
  customerConfirmedAt: null,
  disputedAt: null,
  disputeNote: null,
  ...extra,
});

beforeEach(() => {
  usePlatformSession.setState({
    token: 'platform-token',
    admin: { userId: 9, name: 'Đỗ Quốc Anh' },
    generation: 1,
  });
  vi.spyOn(platformApi, 'me').mockResolvedValue({ userId: 9, name: 'Đỗ Quốc Anh' });
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  usePlatformSession.setState({ token: '', admin: null, generation: 0 });
  sessionStorage.clear();
});

describe('ward officer accounts', () => {
  it('lists officers with their ward and full sign-in number', async () => {
    const list = vi
      .spyOn(platformApi, 'officers')
      .mockResolvedValue(page([officer({ sanctionAuthorityTitle: 'Chủ tịch UBND Phường' })]));
    mount('/platform/officers', <OfficersScreen />);

    const rows = await screen.findByRole('list', { name: 'Danh sách cán bộ phường' });
    expect(within(rows).getByText('0911222333')).toBeInTheDocument();
    expect(within(rows).getByText(/Ký quyết định: Chủ tịch UBND Phường/)).toBeInTheDocument();
    expect(list).toHaveBeenCalledWith({ page: 1, pageSize: 20 });
  });

  it('creates an officer only with a valid phone, name and ward, then shows the temporary password once', async () => {
    vi.spyOn(platformApi, 'officers').mockResolvedValue(page([]));
    const create = vi
      .spyOn(platformApi, 'createOfficer')
      .mockResolvedValue({ officer: officer(), temporaryPassword: 'Tmp#Pass2026' });
    const user = userEvent.setup();
    mount('/platform/officers', <OfficersScreen />);

    await user.click(await screen.findByRole('button', { name: 'Thêm cán bộ' }));
    const dialog = screen.getByRole('dialog');
    const confirm = within(dialog).getByRole('button', { name: 'Tạo tài khoản' });
    await user.type(within(dialog).getByLabelText('Số điện thoại đăng nhập'), '12345');
    expect(within(dialog).getByText('Dạng 0xxxxxxxxx hoặc +84xxxxxxxxx.')).toBeInTheDocument();
    await user.clear(within(dialog).getByLabelText('Số điện thoại đăng nhập'));
    await user.type(within(dialog).getByLabelText('Số điện thoại đăng nhập'), '0911222333');
    await user.type(within(dialog).getByLabelText('Họ tên'), 'Phan Thị Lan');
    expect(confirm).toBeDisabled();
    await user.click(within(dialog).getByLabelText('Phường phụ trách'));
    await user.click(screen.getByRole('option', { name: ward.unitName }));
    await user.click(confirm);

    await waitFor(() =>
      expect(create).toHaveBeenCalledWith({
        phoneNumber: '0911222333',
        fullName: 'Phan Thị Lan',
        wardUnitId: ward.unitId,
        sanctionAuthorityTitle: null,
        // Bước 5: a new officer starts as a specialist unless more functions are ticked.
        functions: ['SPECIALIST'],
      }),
    );
    const credential = await screen.findByRole('dialog', { name: /Đã tạo tài khoản cán bộ/ });
    expect(within(credential).getByText('Tmp#Pass2026')).toBeInTheDocument();
    await user.click(within(credential).getByRole('button', { name: 'Tôi đã lưu, đóng' }));
    expect(screen.queryByText('Tmp#Pass2026')).not.toBeInTheDocument();
  });

  it('keeps the create dialog open and shows a taken phone number', async () => {
    vi.spyOn(platformApi, 'officers').mockResolvedValue(page([]));
    vi.spyOn(platformApi, 'createOfficer').mockRejectedValue(
      new PlatformApiError(409, 'Số điện thoại này đã có tài khoản.'),
    );
    const user = userEvent.setup();
    mount('/platform/officers', <OfficersScreen />);

    await user.click(await screen.findByRole('button', { name: 'Thêm cán bộ' }));
    const dialog = screen.getByRole('dialog');
    await user.type(within(dialog).getByLabelText('Số điện thoại đăng nhập'), '0911222333');
    await user.type(within(dialog).getByLabelText('Họ tên'), 'Phan Thị Lan');
    await user.click(within(dialog).getByLabelText('Phường phụ trách'));
    await user.click(screen.getByRole('option', { name: ward.unitName }));
    await user.click(within(dialog).getByRole('button', { name: 'Tạo tài khoản' }));

    expect(await within(dialog).findByRole('alert')).toHaveTextContent(
      'Số điện thoại này đã có tài khoản.',
    );
  });

  it('suspends with a reason and withdraws the sanction title with an empty field', async () => {
    vi.spyOn(platformApi, 'officers').mockResolvedValue(
      page([officer({ sanctionAuthorityTitle: 'Chủ tịch UBND Phường' })]),
    );
    const suspend = vi
      .spyOn(platformApi, 'suspendOfficer')
      .mockResolvedValue(officer({ accountStatus: 'SUSPENDED' }));
    const setTitle = vi.spyOn(platformApi, 'setSanctionAuthority').mockResolvedValue(officer());
    const user = userEvent.setup();
    mount('/platform/officers', <OfficersScreen />);

    await user.click(await screen.findByRole('button', { name: 'Khoá' }));
    let dialog = screen.getByRole('dialog');
    await user.type(within(dialog).getByLabelText('Lý do khoá (bắt buộc)'), 'Nghỉ việc');
    await user.click(within(dialog).getByRole('button', { name: 'Khoá tài khoản' }));
    await waitFor(() => expect(suspend).toHaveBeenCalledWith(41, 'Nghỉ việc'));

    await user.click(await screen.findByRole('button', { name: 'Thẩm quyền ký' }));
    dialog = screen.getByRole('dialog');
    await user.clear(within(dialog).getByLabelText('Chức danh'));
    await user.click(within(dialog).getByRole('button', { name: 'Thu hồi thẩm quyền' }));
    await waitFor(() => expect(setTitle).toHaveBeenCalledWith(41, null));
    await waitFor(() =>
      expect(useToastStore.getState().message).toBe('Đã thu hồi thẩm quyền ký của Phan Thị Lan'),
    );
  });

  it('resets the password after confirming and shows the new temporary one', async () => {
    vi.spyOn(platformApi, 'officers').mockResolvedValue(page([officer()]));
    const reset = vi
      .spyOn(platformApi, 'resetOfficerPassword')
      .mockResolvedValue({ officer: officer(), temporaryPassword: 'New#Pass2026' });
    const user = userEvent.setup();
    mount('/platform/officers', <OfficersScreen />);

    await user.click(await screen.findByRole('button', { name: 'Cấp lại mật khẩu' }));
    await user.click(
      within(screen.getByRole('dialog')).getByRole('button', { name: 'Cấp lại mật khẩu' }),
    );

    await waitFor(() => expect(reset).toHaveBeenCalledWith(41));
    expect(await screen.findByText('New#Pass2026')).toBeInTheDocument();
  });
});

describe('order refunds', () => {
  it('opens on the pending refunds and switches status', async () => {
    const list = vi.spyOn(platformApi, 'refunds').mockResolvedValue(page([refund()]));
    const user = userEvent.setup();
    mount('/platform/refunds', <RefundsScreen />);

    const rows = await screen.findByRole('list', { name: 'Danh sách hoàn tiền' });
    expect(within(rows).getByText('Đơn SB-0070')).toBeInTheDocument();
    expect(list).toHaveBeenCalledWith({ status: 'PENDING', page: 1, pageSize: 20 });

    await user.click(screen.getByRole('tab', { name: /Đã hoàn/ }));
    await waitFor(() =>
      expect(list).toHaveBeenLastCalledWith({ status: 'SUCCESS', page: 1, pageSize: 20 }),
    );
  });

  it('records a refund only with a transfer reference', async () => {
    vi.spyOn(platformApi, 'refunds').mockResolvedValue(page([refund()]));
    const mark = vi
      .spyOn(platformApi, 'markRefunded')
      .mockResolvedValue(refund({ status: 'SUCCESS', reference: 'FT26339' }));
    const user = userEvent.setup();
    mount('/platform/refunds', <RefundsScreen />);

    await user.click(await screen.findByRole('button', { name: 'Đã hoàn tiền' }));
    const dialog = screen.getByRole('dialog');
    const confirm = within(dialog).getByRole('button', { name: 'Đã hoàn tiền' });
    expect(confirm).toBeDisabled();
    await user.type(within(dialog).getByLabelText('Mã giao dịch hoàn tiền'), ' FT26339 ');
    await user.click(confirm);

    await waitFor(() => expect(mark).toHaveBeenCalledWith(7, 'FT26339'));
    await waitFor(() =>
      expect(useToastStore.getState().message).toBe('Đã ghi nhận hoàn tiền đơn SB-0070'),
    );
  });

  it('only follows a payOS refund: the household deadline, overdue flag and customer answer, with no button', async () => {
    vi.spyOn(platformApi, 'refunds').mockResolvedValue(
      page([
        refund({
          provider: 'PAYOS',
          refundedByHousehold: true,
          dueAt: '2026-12-07T03:00:00Z',
          overdue: true,
          disputedAt: '2026-12-04T05:00:00Z',
          disputeNote: 'Chưa thấy tiền về',
        }),
      ]),
    );
    mount('/platform/refunds', <RefundsScreen />);

    const rows = await screen.findByRole('list', { name: 'Danh sách hoàn tiền' });
    expect(within(rows).getByText('QUÁ HẠN')).toBeInTheDocument();
    expect(within(rows).getByText(/Hộ kinh doanh quá hạn hoàn tiền/)).toBeInTheDocument();
    expect(within(rows).getByText(/Chưa thấy tiền về/)).toBeInTheDocument();
    expect(within(rows).queryByRole('button', { name: 'Đã hoàn tiền' })).not.toBeInTheDocument();
  });

  it('keeps the dialog and reloads on a 409', async () => {
    const list = vi.spyOn(platformApi, 'refunds').mockResolvedValue(page([refund()]));
    vi.spyOn(platformApi, 'markRefunded').mockRejectedValue(
      new PlatformApiError(409, 'Khoản hoàn tiền đã được ghi nhận hoặc đã đổi trạng thái.'),
    );
    const user = userEvent.setup();
    mount('/platform/refunds', <RefundsScreen />);

    await user.click(await screen.findByRole('button', { name: 'Đã hoàn tiền' }));
    const dialog = screen.getByRole('dialog');
    await user.type(within(dialog).getByLabelText('Mã giao dịch hoàn tiền'), 'FT1234');
    await user.click(within(dialog).getByRole('button', { name: 'Đã hoàn tiền' }));

    expect(await within(dialog).findByRole('alert')).toHaveTextContent('đã được ghi nhận');
    await waitFor(() => expect(list.mock.calls.length).toBeGreaterThan(1));
  });
});

describe('audit log', () => {
  const entry = (extra: Partial<AuditLogEntry> = {}): AuditLogEntry => ({
    auditId: 501,
    createdAt: '2026-12-04T03:00:00Z',
    actorUserId: 3,
    actorName: 'Phan Thị Lan',
    actorMaskedPhone: '091****333',
    actorRole: 'WARD_AUTHORITY',
    actorWardName: 'Phường Hải Châu',
    action: 'SANCTION_DECISION_ISSUED',
    entityType: 'Penalty',
    entityId: 9,
    details: '{"amount":500000}',
    ...extra,
  });

  beforeEach(() => {
    vi.spyOn(platformApi, 'auditLogFacets').mockResolvedValue({
      actions: [
        { value: 'ADM_ACCOUNT_SUSPEND', count: 2 },
        { value: 'SANCTION_DECISION_ISSUED', count: 1 },
      ],
      entityTypes: [
        { value: 'Penalty', count: 1 },
        { value: 'UserAccount', count: 2 },
      ],
    });
  });

  it('names the action, the actor with their ward and the record, and shows the details on demand', async () => {
    const list = vi.spyOn(platformApi, 'auditLogs').mockResolvedValue(page([entry()]));
    const user = userEvent.setup();
    mount('/platform/audit-logs', <AuditLogsScreen />);

    const rows = await screen.findByRole('list', { name: 'Nhật ký thao tác' });
    expect(within(rows).getByText('Ban hành quyết định xử phạt')).toBeInTheDocument();
    expect(within(rows).getByText(/Phường Hải Châu/)).toBeInTheDocument();
    expect(within(rows).getByRole('button', { name: 'Quyết định phạt #9' })).toBeInTheDocument();
    expect(list).toHaveBeenCalledWith({ page: 1, pageSize: 50 });

    await user.click(within(rows).getByText('Chi tiết'));
    expect(within(rows).getByText(/"amount": 500000/)).toBeInTheDocument();
  });

  it('sends each filter, narrows to an actor or a record from a row, and clears them', async () => {
    const list = vi.spyOn(platformApi, 'auditLogs').mockResolvedValue(page([entry()], 120));
    const user = userEvent.setup();
    mount('/platform/audit-logs', <AuditLogsScreen />);
    await screen.findByRole('list', { name: 'Nhật ký thao tác' });

    await user.click(await screen.findByRole('combobox', { name: 'Hành động' }));
    await user.click(await screen.findByRole('option', { name: /ADM_ACCOUNT_SUSPEND/ }));
    await user.click(screen.getByRole('tab', { name: /Cán bộ phường/ }));
    await user.click(screen.getByLabelText('Gồm cả đăng nhập'));
    await waitFor(() =>
      expect(list).toHaveBeenLastCalledWith({
        actorRole: 'WARD_AUTHORITY',
        action: 'ADM_ACCOUNT_SUSPEND',
        includeSignIns: 'true',
        page: 1,
        pageSize: 50,
      }),
    );

    await user.click(screen.getByRole('button', { name: 'Phan Thị Lan' }));
    await waitFor(() =>
      expect(list).toHaveBeenLastCalledWith(expect.objectContaining({ actorUserId: 3 })),
    );

    await user.click(screen.getAllByRole('button', { name: 'Xoá bộ lọc' })[0]!);
    await waitFor(() => expect(list).toHaveBeenLastCalledWith({ page: 1, pageSize: 50 }));
  });

  it('opens already narrowed to the record in the link', async () => {
    const list = vi.spyOn(platformApi, 'auditLogs').mockResolvedValue(page([]));
    mount('/platform/audit-logs?entityType=UserAccount&entityId=31', <AuditLogsScreen />);

    await waitFor(() =>
      expect(list).toHaveBeenCalledWith({
        entityType: 'UserAccount',
        entityId: 31,
        page: 1,
        pageSize: 50,
      }),
    );
    expect(await screen.findByText('Đang xem trên Tài khoản #31.')).toBeInTheDocument();
  });

  it('refuses a reversed day range without asking the server', async () => {
    const list = vi.spyOn(platformApi, 'auditLogs').mockResolvedValue(page([]));
    const user = userEvent.setup();
    mount('/platform/audit-logs', <AuditLogsScreen />);
    await waitFor(() => expect(list).toHaveBeenCalledTimes(1));

    await user.type(screen.getByLabelText('Từ ngày'), '2026-12-05');
    await user.type(screen.getByLabelText('Đến ngày'), '2026-12-01');

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Ngày kết thúc phải sau ngày bắt đầu.',
    );
    expect(list).not.toHaveBeenCalledWith(expect.objectContaining({ to: '2026-12-01' }));
  });

  it('labels unknown codes by module and falls back to the code itself', () => {
    expect(auditActionLabel('ADM_ACCOUNT_SUSPEND')).toBe('Khoá tài khoản');
    expect(auditActionLabel('PERMIT_SOMETHING_NEW')).toBe('Giấy phép');
    expect(auditActionLabel('MYSTERY_CODE')).toBe('MYSTERY_CODE');
  });
});
