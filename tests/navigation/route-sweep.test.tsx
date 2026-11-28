import { render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

import { useAuthStore } from '@/store/auth-store';
import type { RoleCode } from '@/core/types/role';

// Maps need WebGL, which jsdom does not have; every screen around them still renders.
vi.mock('@/features/ward-administration/components/SlotGridMap', () => ({ SlotGridMap: () => <div>map</div> }));
vi.mock('@/features/vendor-map/components/ActiveVendorMap', () => ({ ActiveVendorMap: () => null }));
vi.mock('@/features/sidewalk-slots/components/LocationPicker', () => ({ LocationPicker: () => <div>map</div> }));
vi.mock('@/features/sidewalk-slots/components/SlotMapView', () => ({ SlotMapView: () => <div>map</div> }));
vi.mock('@/features/sidewalk-slots/components/Slot3DPreview', () => ({ Slot3DPreview: () => null }));

const { AppRouter } = await import('@/router');

const USERS: Record<RoleCode, { id: string; fullName: string; vendorId?: string }> = {
  CUSTOMER: { id: 'USR-CUS', fullName: 'Trần Hồng Anh' },
  VENDOR: { id: 'USR-VEN-1', fullName: 'Nguyễn Thị Hoa', vendorId: 'VEN-001' },
  WARD_AUTHORITY: { id: 'USR-WARD', fullName: 'Phạm Văn Sơn' },
  PLATFORM_ADMIN: { id: 'USR-ADM', fullName: 'Đỗ Quốc Anh' },
};

function signIn(role: RoleCode | null) {
  useAuthStore.setState({
    user: role
      ? { ...USERS[role], phone: '0905000001', password: '', role_code: role, account_status: 'ACTIVE' }
      : null,
    sessionExpired: false,
  });
}

function Where() {
  return <output data-testid="where">{useLocation().pathname}</output>;
}

async function visit(path: string) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[path]}>
        <AppRouter />
        <Where />
      </MemoryRouter>
    </QueryClientProvider>,
  );
  // The lazy screen has loaded once its fallback is gone.
  await waitFor(() => expect(screen.queryByText('Đang tải…')).not.toBeInTheDocument(), { timeout: 15_000 });
  expect(screen.queryByText('Không tìm thấy trang.')).not.toBeInTheDocument();
}

const PUBLIC = [
  '/auth/sign-in',
  '/auth/sign-in/otp',
  '/auth/register',
  '/auth/password/reset-request',
  '/legal/terms',
  '/legal/privacy',
  '/legal/slot-rules',
  '/legal/basis',
  '/q/demo-token',
];

const CUSTOMER = [
  '/customer/explore',
  '/customer/explore/search',
  '/customer/explore/cart',
  '/customer/explore/vendors/VEN-001',
  '/customer/explore/stores/STF-001',
  '/customer/scan',
  '/customer/reports',
  '/customer/chat',
  '/customer/checkout',
  '/customer/account',
  '/customer/orders',
  '/orders',
  '/account',
  '/account/password',
  '/account/sessions',
  '/account/login-history',
];

const VENDOR = [
  '/vendor/home',
  '/vendor/onboarding',
  '/vendor/account',
  '/vendor/registrations',
  '/vendor/registrations/new/type',
  '/vendor/registrations/new/details',
  '/vendor/registrations/REG-001',
  '/vendor/slots',
  '/vendor/slots/mine',
  '/vendor/slots/rental-applications',
  '/vendor/slots/slot-proposals/new',
  '/vendor/slots/contracts',
  '/vendor/slots/transfers',
  '/vendor/finance',
  '/vendor/finance/invoices',
  '/vendor/finance/payments',
  '/vendor/finance/violations',
  '/vendor/finance/payout-account',
  '/vendor/tax',
  '/vendor/tax/ledger',
  '/vendor/tax/filings',
  '/vendor/tax/estimate',
  '/vendor/tax/settings',
  '/vendor/chat',
  '/vendor/store',
  '/vendor/store/menu',
  '/vendor/store/food-safety',
  '/vendor/store/food-safety/new',
  '/vendor/store/orders',
  '/vendor/store/sales',
  '/vendor/store/counter',
  '/vendor/orders',
  '/vendor/orders/sales-summary',
  '/vendor/orders/scan',
];

const WARD = [
  '/ward/dashboard',
  '/ward/reports',
  '/ward/finance',
  '/ward/finance/payout-account',
  '/ward/finance/receipts',
  '/ward/tax',
  '/ward/reports/debtors',
  '/ward/inbox',
  '/ward/inbox/reviews',
  '/ward/inbox/food-safety',
  '/ward/inbox/vendor-reports',
  '/ward/slots',
  '/ward/slots/editor',
  '/ward/patrol',
  '/ward/patrol/violations/new',
  '/ward/settings/pricing',
  '/ward/settings/penalties',
];

const PLATFORM = [
  '/platform/dashboard',
  '/platform/accounts',
  '/platform/categories',
  '/platform/moderation',
  '/platform/tax-policies',
];

describe('every route renders its screen', () => {
  afterEach(() => signIn(null));

  it.each(PUBLIC)('guest: %s', async (path) => {
    signIn(null);
    await visit(path);
    expect(screen.getByTestId('where')).toHaveTextContent(path);
  });

  it.each(CUSTOMER)('customer: %s', async (path) => {
    signIn('CUSTOMER');
    await visit(path);
  });

  it.each(VENDOR)('vendor: %s', async (path) => {
    signIn('VENDOR');
    await visit(path);
  });

  it.each(WARD)('ward officer: %s', async (path) => {
    signIn('WARD_AUTHORITY');
    await visit(path);
  });

  it.each(PLATFORM)('platform admin: %s', async (path) => {
    signIn('PLATFORM_ADMIN');
    await visit(path);
  });
});

describe('routes that only redirect', () => {
  afterEach(() => signIn(null));

  it('sends a guest from the root to the landing page', async () => {
    signIn(null);
    await visit('/');
    expect(screen.getByTestId('where')).toHaveTextContent(/^\/$/);
  });

  it.each([
    ['CUSTOMER', '/customer/explore'],
    ['VENDOR', '/vendor/home'],
    ['WARD_AUTHORITY', '/ward/dashboard'],
    ['PLATFORM_ADMIN', '/platform/dashboard'],
  ] as const)('sends a signed-in %s from the root to their home', async (role, home) => {
    signIn(role);
    await visit('/');
    await waitFor(() => expect(screen.getByTestId('where')).toHaveTextContent(home));
  });

  it('keeps old ward review links working', async () => {
    signIn('WARD_AUTHORITY');
    await visit('/ward-reviews/registrations/REG-002');
    await waitFor(() =>
      expect(screen.getByTestId('where')).toHaveTextContent('/ward/inbox/reviews/registrations/REG-002'),
    );
  });

  it('sends a guest who opens a signed-in page to sign in', async () => {
    signIn(null);
    await visit('/account');
    await waitFor(() => expect(screen.getByTestId('where')).toHaveTextContent('/auth/sign-in'));
  });

  it('shows the not-found page with a link home for an unknown address', async () => {
    signIn('VENDOR');
    render(
      <QueryClientProvider client={new QueryClient()}>
        <MemoryRouter initialEntries={['/khong-co-trang-nay']}>
          <AppRouter />
        </MemoryRouter>
      </QueryClientProvider>,
    );
    expect(await screen.findByText('Không tìm thấy trang.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Về trang chủ' })).toHaveAttribute('href', '/vendor/home');
  });
});
