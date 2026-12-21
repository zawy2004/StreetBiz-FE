import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from 'vitest';

import {
  complianceApi,
  wardApi,
  type WardViolationItem,
} from '@/features/ward-administration/ward-api';
import { useAuthStore } from '@/store/auth-store';

vi.mock('@/core/config/env', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/core/config/env')>();
  return { ...actual, isLiveApi: true, env: { ...actual.env, enableAiCompliance: false } };
});

const { ViolationLogScreen } =
  await import('@/features/ward-administration/screens/ViolationLogScreen');

const item = (over: Partial<WardViolationItem>): WardViolationItem => ({
  violationId: 1,
  contractId: 3,
  slotCode: 'NVL-01',
  vendorName: 'Bánh mì Cô Lan',
  violationType: 'ENCROACHMENT',
  violationTypeName: 'Lấn chiếm vỉa hè',
  status: 'PENDING_SANCTION',
  penaltyAmount: null,
  recordedAt: '2026-12-04T02:30:00Z',
  recordedByName: 'Cán bộ Minh',
  ...over,
});

const page = (count: number, from: number) =>
  Array.from({ length: count }, (_, i) =>
    item({ violationId: from + i, vendorName: `Hộ số ${from + i}` }),
  );

function Where() {
  const location = useLocation();
  return <p data-testid="where">{location.pathname}</p>;
}

function renderAt(path: string) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route path="/ward/patrol/violations" element={<ViolationLogScreen />} />
          <Route path="*" element={<Where />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

let list: MockInstance<typeof complianceApi.listViolations>;

beforeEach(() => {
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
  list = vi.spyOn(complianceApi, 'listViolations').mockResolvedValue([
    item({ violationId: 7 }),
    item({
      violationId: 6,
      slotCode: 'BĐ-03',
      vendorName: null,
      violationTypeName: 'Không niêm yết giá',
      status: 'UNPAID',
      penaltyAmount: 1500000,
    }),
  ]);
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  useAuthStore.setState({ user: null, sessionExpired: false });
});

describe('ward violation log /ward/patrol/violations', () => {
  it('lists the records waiting for a sanction first, with household, violation, fine and who recorded it', async () => {
    renderAt('/ward/patrol/violations');

    const rows = await screen.findByRole('list', { name: 'Biên bản vi phạm' });
    expect(list).toHaveBeenCalledWith('PENDING_SANCTION', 1);
    expect(within(rows).getAllByRole('listitem')).toHaveLength(2);
    expect(within(rows).getByText('Bánh mì Cô Lan')).toBeInTheDocument();
    expect(within(rows).getByText('NVL-01')).toBeInTheDocument();
    expect(within(rows).getByText('Lấn chiếm vỉa hè')).toBeInTheDocument();
    expect(within(rows).getByText(/Chờ xử phạt/i)).toBeInTheDocument();
    // Recorded at 09:30 Vietnam time, by whom.
    expect(
      within(rows).getAllByText(/(09:30.*04\/12\/2026|04\/12\/2026.*09:30), Cán bộ Minh/),
    ).toHaveLength(2);
    // A record without a household name still reads as one, with its fine.
    expect(within(rows).getByText('Hộ kinh doanh')).toBeInTheDocument();
    expect(within(rows).getByText(/1\.500\.000/)).toBeInTheDocument();
    expect(within(rows).getByText(/Chưa nộp phạt/i)).toBeInTheDocument();
    // One page only: no paging.
    expect(screen.queryByRole('navigation', { name: 'Phân trang' })).not.toBeInTheDocument();
  });

  it('filters by stage and opens a record', async () => {
    const user = userEvent.setup();
    renderAt('/ward/patrol/violations');
    await screen.findByRole('list', { name: 'Biên bản vi phạm' });

    await user.click(screen.getByRole('tab', { name: 'Đã quyết định' }));
    await waitFor(() =>
      expect(list).toHaveBeenCalledWith('UNPAID,PAID,WARNED,WAIVED,CANCELLED', 1),
    );
    await user.click(screen.getByRole('tab', { name: 'Tất cả' }));
    await waitFor(() => expect(list).toHaveBeenCalledWith(undefined, 1));

    await user.click(
      await screen.findByRole('link', { name: 'Bánh mì Cô Lan, Lấn chiếm vỉa hè, Chờ xử phạt' }),
    );
    expect(screen.getByTestId('where')).toHaveTextContent('/ward/patrol/violations/7');
  });

  it('pages by 20 and goes back to the first page when the stage changes', async () => {
    list.mockImplementation(async (_status, p = 1) => (p === 1 ? page(20, 1) : page(3, 21)));
    const user = userEvent.setup();
    renderAt('/ward/patrol/violations');

    await screen.findByText('Hộ số 1');
    const paging = screen.getByRole('navigation', { name: 'Phân trang' });
    expect(within(paging).getByRole('button', { name: /Trang trước/ })).toBeDisabled();
    await user.click(within(paging).getByRole('button', { name: /Trang sau/ }));

    expect(await screen.findByText('Hộ số 21')).toBeInTheDocument();
    expect(list).toHaveBeenLastCalledWith('PENDING_SANCTION', 2);
    expect(screen.getByText('Trang 2')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Trang sau/ })).toBeDisabled();

    await user.click(screen.getByRole('tab', { name: 'Tất cả' }));
    await waitFor(() => expect(list).toHaveBeenLastCalledWith(undefined, 1));
  });

  it('says so when there is no record, and links to recording one', async () => {
    list.mockResolvedValue([]);
    const user = userEvent.setup();
    renderAt('/ward/patrol/violations');

    expect(await screen.findByText('Không có biên bản')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /Ghi nhận vi phạm/ }));
    expect(screen.getByTestId('where')).toHaveTextContent('/ward/patrol/violations/new');
  });
});
