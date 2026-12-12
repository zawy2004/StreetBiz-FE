import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ReactNode } from 'react';

import type { RegistrationStatus } from '@/core/api';
import { NewRegistrationGuard } from '@/features/business-registrations/components/NewRegistrationGuard';
import {
  findLiveRegistration,
  isLiveRegistration,
} from '@/features/business-registrations/live-registration';
import { useNewRegistrationStore } from '@/features/business-registrations/new-registration-store';
import { RegistrationsListScreen } from '@/features/business-registrations/screens/RegistrationsListScreen';

// BR-06 / HKD-03: an account that already holds a live file cannot start another one in the UI
// (the backend refuses it with 409 anyway); rejected, withdrawn and terminated files free it.
const state = vi.hoisted(() => ({
  registrations: [] as { registrationId: number; registrationStatus: string }[],
  isLoading: false,
}));

vi.mock('@/features/business-registrations/useRegistrations', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useRegistrations: () => ({
    registrations: state.registrations,
    isLoading: state.isLoading,
    isError: false,
    error: null,
    refetch: () => {},
  }),
}));

// The cards and the consents card are not under test here.
vi.mock('@/features/business-registrations/components/list/ListParts', () => ({
  FolderSkeleton: () => null,
  RegisterThenRentStrip: () => null,
  RegistrationsSummary: () => null,
  RegistrationFolderCard: ({ registration }: { registration: { registrationId: number } }) => (
    <div>Hồ sơ {registration.registrationId}</div>
  ),
}));
vi.mock('@/features/business-registrations/components/FilingConsentsCard', () => ({
  FilingConsentsCard: () => null,
}));

function Where() {
  return <div data-testid="where">{useLocation().pathname}</div>;
}

function mount(path: string, element: ReactNode) {
  render(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route path={path} element={element} />
          <Route path="*" element={<Where />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

const reg = (registrationId: number, registrationStatus: RegistrationStatus) => ({
  registrationId,
  registrationStatus,
});

beforeEach(() => {
  state.registrations = [];
  state.isLoading = false;
  useNewRegistrationStore.getState().reset();
});

afterEach(cleanup);

describe('live registration rule', () => {
  it('treats every status but rejected, withdrawn and terminated as live, drafts included', () => {
    const live: RegistrationStatus[] = [
      'DRAFT',
      'SUBMITTED',
      'RECEIVED',
      'UNDER_REVIEW',
      'PENDING_APPROVAL',
      'AWAITING_TAX_CODE',
      'MORE_INFORMATION_REQUIRED',
      'APPROVED',
      'SUSPENDED',
    ];
    for (const s of live) expect(isLiveRegistration(s)).toBe(true);
    for (const s of ['REJECTED', 'WITHDRAWN', 'TERMINATED'] as const) {
      expect(isLiveRegistration(s)).toBe(false);
    }
  });

  it('finds the live file among ended ones', () => {
    expect(findLiveRegistration([reg(1, 'REJECTED'), reg(2, 'APPROVED')])?.registrationId).toBe(2);
    expect(findLiveRegistration([reg(1, 'REJECTED'), reg(3, 'WITHDRAWN')])).toBeUndefined();
  });
});

describe('registrations list', () => {
  it('offers to open the approved file instead of starting a new one', async () => {
    state.registrations = [reg(47, 'APPROVED')];
    const user = userEvent.setup();
    mount('/vendor/registrations', <RegistrationsListScreen />);

    expect(screen.queryByRole('button', { name: 'Đăng ký kinh doanh mới' })).not.toBeInTheDocument();
    expect(screen.getByText(/chỉ được đăng ký 01 hộ kinh doanh/)).toBeInTheDocument();

    await user.click(screen.getAllByRole('button', { name: 'Mở hồ sơ #47' })[0]!);
    expect(screen.getByTestId('where')).toHaveTextContent('/vendor/registrations/47');
  });

  it('still offers a new registration when every earlier file has ended', () => {
    state.registrations = [reg(4, 'REJECTED'), reg(7, 'WITHDRAWN')];
    mount('/vendor/registrations', <RegistrationsListScreen />);

    expect(screen.getAllByRole('button', { name: 'Đăng ký kinh doanh mới' }).length).toBeGreaterThan(0);
    expect(screen.queryByText(/chỉ được đăng ký 01 hộ kinh doanh/)).not.toBeInTheDocument();
  });
});

describe('new-registration wizard guard', () => {
  const wizard = (
    <NewRegistrationGuard>
      <div>Bước chọn lối vào</div>
    </NewRegistrationGuard>
  );

  it('sends an account with a live file back to its registrations', () => {
    state.registrations = [reg(47, 'APPROVED')];
    mount('/vendor/registrations/new/type', wizard);

    expect(screen.queryByText('Bước chọn lối vào')).not.toBeInTheDocument();
    expect(screen.getByTestId('where')).toHaveTextContent(/^\/vendor\/registrations$/);
  });

  it('counts a draft as the live file', () => {
    state.registrations = [reg(8, 'DRAFT')];
    mount('/vendor/registrations/new/type', wizard);

    expect(screen.getByTestId('where')).toHaveTextContent(/^\/vendor\/registrations$/);
  });

  it('opens for an account without a live file', () => {
    state.registrations = [reg(4, 'REJECTED')];
    mount('/vendor/registrations/new/type', wizard);

    expect(screen.getByText('Bước chọn lối vào')).toBeInTheDocument();
  });

  it('opens when the vendor is editing their own file', () => {
    state.registrations = [reg(47, 'MORE_INFORMATION_REQUIRED')];
    useNewRegistrationStore.getState().loadForEdit({ registrationId: 47 });
    mount('/vendor/registrations/new/type', wizard);

    expect(screen.getByText('Bước chọn lối vào')).toBeInTheDocument();
  });

  it('waits for the list before deciding', () => {
    state.isLoading = true;
    mount('/vendor/registrations/new/type', wizard);

    expect(screen.queryByText('Bước chọn lối vào')).not.toBeInTheDocument();
    expect(screen.queryByTestId('where')).not.toBeInTheDocument();
  });
});
