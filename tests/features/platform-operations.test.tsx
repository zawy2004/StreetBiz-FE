import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { useToastStore } from '@/components/feedback';
import { DA_NANG_WARDS } from '@/core/auth/danang-wards';
import {
  platformApi,
  PlatformApiError,
  usePlatformSession,
  type PlatformOfficer,
  type PlatformPage,
  type PlatformRefund,
} from '@/features/platform-administration/platform-api';

const { OfficersScreen, RefundsScreen } = await import('@/features/platform-administration/screens');

function mount(path: string, element: ReactNode) {
  return render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route path={path} element={element} />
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
  provider: 'PAYOS',
  status: 'PENDING',
  reference: null,
  requestedAt: '2026-12-04T03:00:00Z',
  completedAt: null,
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
    await user.selectOptions(within(dialog).getByLabelText('Phường phụ trách'), String(ward.unitId));
    await user.click(confirm);

    await waitFor(() =>
      expect(create).toHaveBeenCalledWith({
        phoneNumber: '0911222333',
        fullName: 'Phan Thị Lan',
        wardUnitId: ward.unitId,
        sanctionAuthorityTitle: null,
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
    await user.selectOptions(within(dialog).getByLabelText('Phường phụ trách'), String(ward.unitId));
    await user.click(within(dialog).getByRole('button', { name: 'Tạo tài khoản' }));

    expect(await within(dialog).findByRole('alert')).toHaveTextContent('Số điện thoại này đã có tài khoản.');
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
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Cấp lại mật khẩu' }));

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
