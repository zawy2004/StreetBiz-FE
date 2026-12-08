import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ReactElement } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// Found by the Playwright journeys: a decided case still offered "Duyệt / Từ chối", and the
// server accepted a second decision on a rental application, rejecting one whose contract
// and permit were already active. The screens now offer a decision only on an open case and
// reload the case when another officer got there first.

vi.mock('@/core/config/env', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/core/config/env')>()),
  isLiveApi: true,
}));
vi.mock('@/features/ward-administration/ward-integrity-api', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useRegistrationIntegrity: () => ({ data: undefined, isLoading: false, isError: false }),
}));

const { useToastStore } = await import('@/components/feedback');
const { ApiError } = await import('@/core/api/problem');
const { RegistrationReviewScreen } =
  await import('@/features/ward-administration/screens/RegistrationReviewScreen');
const { RentalApplicationReviewScreen } =
  await import('@/features/ward-administration/screens/RentalApplicationReviewScreen');
const { complianceApi } = await import('@/features/ward-administration/ward-api');

const toast = () => useToastStore.getState().message;
const conflict = () =>
  new ApiError('conflict', 409, 'Hồ sơ đã được xử lý hoặc thay đổi trạng thái trước đó.');

function mount(path: string, pattern: string, element: ReactElement) {
  render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <MemoryRouter initialEntries={['/ward/inbox', path]} initialIndex={1}>
        <Routes>
          <Route path={pattern} element={element} />
          <Route path="/ward/inbox" element={<p>hộp thư</p>} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

const enrollment = (status: string) =>
  ({
    id: '7',
    displayName: 'Bánh xèo Kiểm Thử',
    ownerName: 'Trần Văn Kiểm',
    idNumber: null,
    vendorType: 'ITINERANT',
    status,
    address: null,
    latitude: null,
    longitude: null,
    createdAt: '2026-11-30T04:34:00Z',
    reviewReason: null,
    reviewedBy: null,
    reviewedAt: null,
    evidence: [],
    aiCheck: null,
    ownerProfile: null,
    businessProfile: null,
    foodSafetyCommitmentAt: null,
    householdMembers: [],
    identityVerified: true,
    identityVerifiedAt: '2026-11-30T04:35:00Z',
    identityVerifiedByName: 'Cán bộ A',
    identityVerificationNote: 'khớp',
    kycChecks: [],
    assistedByAi: false,
  }) as never;

const rental = (status: string) =>
  ({
    id: '52',
    applicationMethod: 'MANUAL_SELECTED',
    requestedTermDays: 90,
    status,
    registrationId: 10,
    registrationStatus: 'APPROVED',
    vendorName: 'Xe nước ép Tám Ù',
    vendorPhone: '0905000102',
    slotId: 12,
    slotCode: 'NVL-12',
    slotStreet: 'HC1-NVL',
    slotWidth: 2,
    slotLength: 3,
    pricePerDay: 30000,
    createdAt: '2026-11-30T04:38:00Z',
    reviewReason: null,
    reviewedBy: null,
    reviewedAt: null,
    canApprove: status === 'PENDING',
    blockers: [],
  }) as never;

beforeEach(() => useToastStore.setState({ message: undefined } as never));
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('a registration that is no longer open', () => {
  it.each(['APPROVED', 'REJECTED', 'WITHDRAWN', 'MORE_INFORMATION_REQUIRED'])(
    'offers no decision once it is %s',
    async (status) => {
      vi.spyOn(complianceApi, 'getEnrollment').mockResolvedValue(enrollment(status));
      mount(
        '/ward/inbox/registrations/7',
        '/ward/inbox/registrations/:id',
        <RegistrationReviewScreen />,
      );

      expect(await screen.findByText('Hồ sơ không còn chờ quyết định')).toBeInTheDocument();
      for (const name of [/^Duyệt/, 'Yêu cầu bổ sung', 'Từ chối']) {
        expect(screen.queryByRole('button', { name })).not.toBeInTheDocument();
      }
      expect(screen.queryByLabelText(/Ghi chú phản hồi/)).not.toBeInTheDocument();
    },
  );

  it('reloads the file when another officer decided it first', async () => {
    const load = vi
      .spyOn(complianceApi, 'getEnrollment')
      .mockResolvedValueOnce(enrollment('SUBMITTED'))
      .mockResolvedValue(enrollment('APPROVED'));
    const decide = vi.spyOn(complianceApi, 'decideEnrollment').mockRejectedValue(conflict());
    mount(
      '/ward/inbox/registrations/7',
      '/ward/inbox/registrations/:id',
      <RegistrationReviewScreen />,
    );

    fireEvent.change(await screen.findByLabelText(/Ghi chú phản hồi/), {
      target: { value: 'Ảnh CCCD bị mờ' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Từ chối' }));

    expect(await screen.findByText('Hồ sơ không còn chờ quyết định')).toBeInTheDocument();
    expect(decide).toHaveBeenCalledWith('7', 'REJECT', 'Ảnh CCCD bị mờ', 'SUBMITTED');
    expect(load).toHaveBeenCalledTimes(2);
    expect(toast()).toBe('Hồ sơ đã được xử lý hoặc thay đổi trạng thái trước đó.');
    expect(screen.queryByRole('button', { name: 'Từ chối' })).not.toBeInTheDocument();
  });

  it('still offers every decision while the file waits for the ward', async () => {
    vi.spyOn(complianceApi, 'getEnrollment').mockResolvedValue(enrollment('UNDER_REVIEW'));
    mount(
      '/ward/inbox/registrations/7',
      '/ward/inbox/registrations/:id',
      <RegistrationReviewScreen />,
    );

    expect(await screen.findByRole('button', { name: 'Duyệt & cấp giấy chứng nhận' })).toBeEnabled();
    expect(screen.getByRole('button', { name: 'Yêu cầu bổ sung' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Từ chối' })).toBeInTheDocument();
    expect(screen.queryByText('Hồ sơ không còn chờ quyết định')).not.toBeInTheDocument();
  });
});

describe('a rental application that is no longer open', () => {
  it.each(['APPROVED', 'REJECTED', 'WITHDRAWN'])(
    'offers no decision once it is %s',
    async (status) => {
      vi.spyOn(complianceApi, 'getRentalApplication').mockResolvedValue(rental(status));
      mount(
        '/ward/inbox/rental-applications/52',
        '/ward/inbox/rental-applications/:id',
        <RentalApplicationReviewScreen />,
      );

      expect(await screen.findByText('Hồ sơ không còn chờ quyết định')).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: 'Từ chối' })).not.toBeInTheDocument();
      expect(screen.queryByRole('button', { name: 'Duyệt & Cấp phép số' })).not.toBeInTheDocument();
    },
  );

  it('reloads the application when another officer decided it first', async () => {
    const load = vi
      .spyOn(complianceApi, 'getRentalApplication')
      .mockResolvedValueOnce(rental('PENDING'))
      .mockResolvedValue(rental('APPROVED'));
    vi.spyOn(complianceApi, 'decideRentalApplication').mockRejectedValue(conflict());
    mount(
      '/ward/inbox/rental-applications/52',
      '/ward/inbox/rental-applications/:id',
      <RentalApplicationReviewScreen />,
    );

    fireEvent.click(await screen.findByRole('button', { name: 'Duyệt & Cấp phép số' }));

    await waitFor(() => expect(load).toHaveBeenCalledTimes(2));
    expect(await screen.findByText('Hồ sơ không còn chờ quyết định')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Từ chối' })).not.toBeInTheDocument();
  });
});
