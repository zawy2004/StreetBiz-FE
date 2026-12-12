import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mode = vi.hoisted(() => ({ live: false }));
vi.mock('@/core/config/env', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/core/config/env')>();
  return {
    ...actual,
    get isLiveApi() {
      return mode.live;
    },
  };
});
vi.mock('@/features/ward-administration/ward-integrity-api', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useRegistrationIntegrity: () => ({ data: undefined, isLoading: false, isError: false }),
}));

const { useToastStore } = await import('@/components/feedback');
const { RegistrationReviewScreen } =
  await import('@/features/ward-administration/screens/RegistrationReviewScreen');
const { complianceApi } = await import('@/features/ward-administration/ward-api');
const { useMockDb } = await import('@/mocks/db');

const toast = () => useToastStore.getState().message;

function mount(id: string) {
  render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <MemoryRouter
        initialEntries={['/ward/inbox', `/ward/inbox/registrations/${id}`]}
        initialIndex={1}
      >
        <Routes>
          <Route path="/ward/inbox/registrations/:id" element={<RegistrationReviewScreen />} />
          <Route path="/ward/inbox" element={<p>hộp thư</p>} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

const detail = (over: Record<string, unknown> = {}) => ({
  id: '42',
  displayName: 'Bánh mì Cô Lan',
  ownerName: 'Nguyễn Thị Lan',
  idNumber: '048099000111',
  vendorType: 'FIXED_STOREFRONT',
  status: 'UNDER_REVIEW',
  address: '12 Bạch Đằng',
  createdAt: '2026-11-01T08:00:00Z',
  fastTrack: true,
  vendorId: 5,
  latitude: null,
  longitude: null,
  reviewReason: 'Đã xem',
  reviewedBy: 'Cán bộ A',
  reviewedAt: '2026-11-02T08:00:00Z',
  evidence: [
    { evidenceId: 1, type: 'ID_CARD_FRONT', label: 'CCCD mặt trước', fileUrl: 'https://x/a.jpg' },
  ],
  aiCheck: null,
  ownerProfile: {
    dateOfBirth: '1980-01-01',
    gender: 'Nữ',
    ethnicity: 'Kinh',
    nationality: 'Việt Nam',
    idType: 'CCCD',
    idIssuedDate: '2021-01-01',
    idIssuedPlace: 'Cục CS',
    permanentAddress: 'Đà Nẵng',
    contactAddress: 'Đà Nẵng',
  },
  businessProfile: {
    businessLine: 'Ăn uống',
    capitalAmount: 50_000_000,
    laborCount: 2,
    plannedStartDate: '2026-12-01',
  },
  foodSafetyCommitmentAt: '2026-11-01T08:00:00Z',
  householdMembers: [{ fullName: 'Trần Văn B', idNumber: '048099000333', relationship: 'Chồng' }],
  identityVerified: false,
  identityVerifiedAt: null,
  identityVerifiedByName: null,
  identityVerificationNote: null,
  kycChecks: [
    {
      checkType: 'LIVENESS',
      provider: 'VNPT eKYC',
      isMatch: true,
      similarityPercent: 96.4,
      confidencePercent: null,
      warnings: null,
      createdAt: '2026-11-01T08:00:00Z',
    },
  ],
  assistedByAi: true,
  ...over,
});

/** Bước 5: what RegistrationWorkflowPanel loads next to the dossier. */
const flow = (over: Record<string, unknown> = {}) => ({
  status: 'UNDER_REVIEW',
  assignedTo: 9,
  assignedToName: 'Cán bộ B',
  assignedAt: '2026-11-02T08:00:00Z',
  timeline: [],
  supplementRequests: [],
  allowedActions: ['decide', 'return', 'confirm-identity'],
  ...over,
});
const leader = {
  userId: 9,
  functions: ['RECEPTION', 'SPECIALIST', 'APPROVER'],
  separatedDuties: false,
  specialists: [],
};
function stubWorkflow(over: Record<string, unknown> = {}) {
  const timeline = vi
    .spyOn(complianceApi, 'registrationTimeline')
    .mockResolvedValue(flow(over) as never);
  vi.spyOn(complianceApi, 'myFunctions').mockResolvedValue(leader as never);
  return timeline;
}

const initialDb = useMockDb.getState();
beforeEach(() => {
  mode.live = false;
  useMockDb.setState(initialDb, true);
  useToastStore.setState({ message: undefined } as never);
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('registration review in the demo', () => {
  it('flags a low-confidence ID read and reruns the simulated scan', async () => {
    vi.useFakeTimers();
    mount('REG-002');
    expect(screen.getByText('[AI] Cần cán bộ kiểm tra kỹ đối chiếu CCCD gốc')).toBeInTheDocument();
    expect(screen.getByText('Ảnh chụp CCCD hơi mờ ở cụm số định danh')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Quét lại CCCD [AI]' }));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1300);
    });
    expect(toast()).toBe('Đã quét và đối chiếu CCCD (chế độ mô phỏng, không gọi AI thật)');
    expect(screen.getByText(/Khớp 94% thông tin khai báo/)).toBeInTheDocument();
  });

  it('asks for a note before confirming identity, then records it', () => {
    mount('REG-001');
    fireEvent.click(screen.getByRole('button', { name: 'Xác nhận đã đối chiếu CCCD' }));
    expect(toast()).toBe('Vui lòng ghi chú ngắn gọn cách đối chiếu CCCD trước khi xác nhận.');

    fireEvent.change(screen.getByLabelText('Ghi chú đối chiếu CCCD'), {
      target: { value: 'Đã xem CCCD gốc' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Xác nhận đã đối chiếu CCCD' }));
    return waitFor(() =>
      expect(toast()).toBe('Đã ghi nhận xác nhận (chế độ demo, máy chủ không kiểm tra).'),
    );
  });

  it.each([
    ['Duyệt & cấp giấy chứng nhận', 'APPROVED'],
    ['Từ chối', 'REJECTED'],
    ['Yêu cầu bổ sung', 'MORE_INFORMATION_REQUIRED'],
  ])('%s updates the demo record and goes back', async (label, status) => {
    mount('REG-002');
    fireEvent.change(screen.getByLabelText(/Ghi chú phản hồi/), { target: { value: 'Lý do' } });
    fireEvent.click(screen.getByRole('button', { name: label }));
    expect(await screen.findByText('hộp thư')).toBeInTheDocument();
    expect(toast()).toBe('Đã cập nhật hồ sơ (chế độ demo)');
    expect(
      useMockDb.getState().registrations.find((r) => r.id === 'REG-002')!.registration_status,
    ).toBe(status);
  });

  it('says so for an unknown registration and goes back', async () => {
    mount('REG-404');
    expect(
      screen.getByText('Không tìm thấy hồ sơ đăng ký điểm kinh doanh vỉa hè.'),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Quay lại' }));
    expect(await screen.findByText('hộp thư')).toBeInTheDocument();
  });
});

describe('registration review against the server', () => {
  beforeEach(() => {
    mode.live = true;
    stubWorkflow();
  });

  it('shows the full dossier and takes the decision in the workflow panel, not the old buttons', async () => {
    vi.spyOn(complianceApi, 'getEnrollment').mockResolvedValue(detail() as never);
    mount('42');

    expect(await screen.findByRole('heading', { name: 'Bánh mì Cô Lan' })).toBeInTheDocument();
    expect(document.body.textContent).toMatch(/xét nhanh/i);
    expect(screen.getByText(/soạn từ lời kể/)).toBeInTheDocument();
    expect(screen.getByText('Trần Văn B')).toBeInTheDocument();
    expect(screen.getByText(/Kết quả eKYC/)).toBeInTheDocument();
    expect(screen.getByText(/50\.000\.000 đ · 2 lao động/)).toBeInTheDocument();

    // Bước 5: the four steps live in the workflow panel; the one-officer buttons are demo-only.
    expect(
      await screen.findByRole('heading', { name: 'Quy trình xử lý hồ sơ' }),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/Chức năng của bạn: Tiếp nhận, Chuyên viên thẩm định, Lãnh đạo phê duyệt/),
    ).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Duyệt \(cần xác nhận CCCD trước\)/ })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Duyệt & cấp giấy chứng nhận' })).toBeNull();
  });

  it('asks for the number off the original CCCD when the file has none, and sends it', async () => {
    vi.spyOn(complianceApi, 'getEnrollment').mockResolvedValue(detail({ idNumber: null }) as never);
    const confirm = vi
      .spyOn(complianceApi, 'confirmIdentity')
      .mockResolvedValue(detail({ idNumber: '048099000999', identityVerified: true }) as never);
    mount('42');

    fireEvent.change(await screen.findByLabelText('Ghi chú đối chiếu CCCD'), {
      target: { value: 'khớp' },
    });
    const number = screen.getByLabelText('Số định danh trên CCCD gốc (12 chữ số)');
    fireEvent.change(number, { target: { value: '04809900' } });
    fireEvent.click(screen.getByRole('button', { name: 'Xác nhận đã đối chiếu CCCD' }));
    await waitFor(() => expect(toast()).toMatch(/nhập đủ 12 chữ số/));
    expect(confirm).not.toHaveBeenCalled();

    fireEvent.change(number, { target: { value: '0480-9900-0999' } });
    fireEvent.click(screen.getByRole('button', { name: 'Xác nhận đã đối chiếu CCCD' }));
    await waitFor(() => expect(confirm).toHaveBeenCalledWith('42', 'khớp', '048099000999'));
  });

  it('confirms identity on the server, which unlocks approval, then approves', async () => {
    vi.spyOn(complianceApi, 'getEnrollment').mockResolvedValue(detail() as never);
    const confirm = vi.spyOn(complianceApi, 'confirmIdentity').mockResolvedValue(
      detail({
        identityVerified: true,
        identityVerifiedAt: '2026-11-03T08:00:00Z',
        identityVerifiedByName: 'Cán bộ B',
        identityVerificationNote: 'khớp',
      }) as never,
    );
    const decide = vi
      .spyOn(complianceApi, 'decideRegistration')
      .mockResolvedValue(flow({ status: 'AWAITING_TAX_CODE', allowedActions: [] }) as never);
    mount('42');

    fireEvent.change(await screen.findByLabelText('Ghi chú đối chiếu CCCD'), {
      target: { value: ' khớp ' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Xác nhận đã đối chiếu CCCD' }));
    await waitFor(() => expect(toast()).toBe('Đã ghi nhận xác nhận đối chiếu CCCD thủ công.'));
    expect(confirm).toHaveBeenCalledWith('42', 'khớp');
    expect(screen.getByText('bởi Cán bộ B')).toBeInTheDocument();

    fireEvent.click(await screen.findByRole('button', { name: 'Phê duyệt' }));
    await waitFor(() =>
      expect(decide).toHaveBeenCalledWith('42', {
        decision: 'APPROVE',
        reason: 'Hồ sơ hợp lệ, đủ điều kiện cấp Giấy chứng nhận đăng ký hộ kinh doanh',
        items: undefined,
        expectedStatus: 'UNDER_REVIEW',
        confirmedHouseholdCode: null,
      }),
    );
    expect(toast()).toBe('Đã phê duyệt hồ sơ');
  });

  it('sends a rejection or a request for more papers with the note', async () => {
    vi.spyOn(complianceApi, 'getEnrollment').mockResolvedValue(detail() as never);
    const decide = vi
      .spyOn(complianceApi, 'decideRegistration')
      .mockRejectedValueOnce(new Error('Máy chủ từ chối'))
      .mockResolvedValue(
        flow({ status: 'MORE_INFORMATION_REQUIRED', allowedActions: [] }) as never,
      );
    mount('42');

    const verdicts = await screen.findByRole('radiogroup', { name: 'Ý kiến' });
    fireEvent.click(within(verdicts).getByLabelText('Từ chối'));
    // A refusal needs its reason before the button wakes up.
    expect(screen.getByRole('button', { name: 'Từ chối' })).toBeDisabled();
    fireEvent.change(screen.getByLabelText('Lý do quyết định'), { target: { value: 'Thiếu ảnh' } });
    fireEvent.click(screen.getByRole('button', { name: 'Từ chối' }));
    await waitFor(() => expect(toast()).toBe('Máy chủ từ chối'));

    fireEvent.click(within(verdicts).getByLabelText('Yêu cầu bổ sung'));
    fireEvent.click(screen.getByRole('button', { name: 'Yêu cầu bổ sung' }));
    await waitFor(() =>
      expect(decide).toHaveBeenLastCalledWith('42', {
        decision: 'MORE_INFO',
        reason: 'Thiếu ảnh',
        items: [],
        expectedStatus: 'UNDER_REVIEW',
        confirmedHouseholdCode: null,
      }),
    );
    expect(toast()).toBe('Đã ghi quyết định');
  });

  it('reads the ID card with AI, and reports a failed read or confirmation', async () => {
    vi.spyOn(complianceApi, 'getEnrollment').mockResolvedValue(detail() as never);
    const extract = vi
      .spyOn(complianceApi, 'aiDocumentExtract')
      .mockResolvedValueOnce({
        matchPercentage: 97,
        isMatch: true,
        needsManualVerification: false,
        summary: 'Khớp',
        discrepancies: [],
        isAiGenerated: true,
        aiLogId: 3,
      } as never)
      .mockResolvedValueOnce({
        matchPercentage: 0,
        isMatch: false,
        needsManualVerification: true,
        summary: 'Không có ảnh CCCD',
        discrepancies: [],
        isAiGenerated: false,
        aiLogId: null,
      } as never)
      .mockRejectedValueOnce(new Error('AI bận'));
    vi.spyOn(complianceApi, 'confirmIdentity').mockRejectedValue(new Error('Không xác nhận được'));
    mount('42');

    const scan = await screen.findByRole('button', { name: 'Quét lại CCCD [AI]' });
    fireEvent.click(scan);
    await waitFor(() => expect(toast()).toBe('Đã đối chiếu CCCD thành công [AI]'));
    fireEvent.click(screen.getByRole('button', { name: 'Quét lại CCCD [AI]' }));
    await waitFor(() => expect(toast()).toBe('Không có ảnh CCCD'));
    fireEvent.click(screen.getByRole('button', { name: 'Quét lại CCCD [AI]' }));
    await waitFor(() => expect(toast()).toBe('AI bận'));
    expect(extract).toHaveBeenCalledTimes(3);

    fireEvent.change(screen.getByLabelText('Ghi chú đối chiếu CCCD'), { target: { value: 'x' } });
    fireEvent.click(screen.getByRole('button', { name: 'Xác nhận đã đối chiếu CCCD' }));
    await waitFor(() => expect(toast()).toBe('Không xác nhận được'));
  });

  it('downloads the dossier as a file, and reports a failed download', async () => {
    vi.spyOn(complianceApi, 'getEnrollment').mockResolvedValue(detail() as never);
    vi.spyOn(complianceApi, 'downloadEnrollmentDocument')
      .mockResolvedValueOnce(new Blob(['x']))
      .mockRejectedValueOnce(new Error('Lỗi tải'));
    const createUrl = vi.fn(() => 'blob:1');
    const revoke = vi.fn();
    Object.assign(URL, { createObjectURL: createUrl, revokeObjectURL: revoke });
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});

    mount('42');
    fireEvent.click(await screen.findByRole('button', { name: 'Tải .docx' }));
    await waitFor(() => expect(revoke).toHaveBeenCalledWith('blob:1'));
    expect(click).toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: 'Tải .pdf' }));
    await waitFor(() => expect(toast()).toBe('Lỗi tải'));
  });
});

describe('the registration procedure at the ward', () => {
  beforeEach(() => {
    mode.live = true;
  });

  const procedure = (over: Record<string, unknown> = {}) => ({
    receiptNumber: '42.1/TNHS',
    submittedAt: '2026-11-02T02:00:00Z',
    resultDueOn: '2026-11-05',
    isOverdue: true,
    fee: null,
    certificateNumber: null,
    certificateIssuedAt: null,
    checks: [
      { key: 'DOCUMENTS', label: 'Thành phần hồ sơ đầy đủ', passed: true, detail: 'Đủ giấy tờ.' },
      {
        key: 'IDENTITY',
        label: 'Đã đối chiếu giấy tờ tùy thân',
        passed: true,
        detail: 'Đã đối chiếu.',
      },
      {
        key: 'NAME',
        label: 'Tên hộ kinh doanh không trùng trong phường',
        passed: true,
        detail: 'Không trùng.',
      },
      {
        key: 'BUSINESS_LINE',
        label: 'Ngành, nghề không thuộc danh mục cấm',
        passed: true,
        detail: 'Không cấm.',
      },
      {
        key: 'FEE',
        label: 'Đã nộp lệ phí đăng ký',
        passed: false,
        detail: 'Chưa ghi nhận lệ phí.',
      },
    ],
    ...over,
  });

  it('shows the receipt, the overdue due day and every check, and records the fee', async () => {
    stubWorkflow();
    vi.spyOn(complianceApi, 'getEnrollment').mockResolvedValue(
      detail({ identityVerified: true, procedure: procedure() }) as never,
    );
    const record = vi.spyOn(complianceApi, 'recordEnrollmentFee').mockResolvedValue(
      detail({
        identityVerified: true,
        procedure: procedure({
          fee: {
            status: 'PAID',
            amount: 100000,
            receiptNumber: 'BL-7',
            recordedAt: '2026-11-03T02:00:00Z',
            recordedByName: 'Cán bộ B',
          },
        }),
      }) as never,
    );
    mount('42');

    expect(await screen.findByText('Thủ tục đăng ký hộ kinh doanh')).toBeInTheDocument();
    expect(screen.getByText(/Số biên nhận 42\.1\/TNHS/)).toBeInTheDocument();
    expect(screen.getByText(/Quá hạn trả kết quả 5\/11\/2026/)).toBeInTheDocument();
    expect(screen.getByText('Tên hộ kinh doanh không trùng trong phường')).toBeInTheDocument();

    // The unmet fee is listed with the other checks; the server refuses approval until it is met.
    expect(screen.getByText('Chưa ghi nhận lệ phí.')).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('Số tiền (đồng)'), { target: { value: '100.000' } });
    fireEvent.change(screen.getByLabelText('Số biên lai'), { target: { value: ' BL-7 ' } });
    fireEvent.click(screen.getByRole('button', { name: 'Ghi nhận lệ phí' }));

    await waitFor(() =>
      expect(record).toHaveBeenCalledWith('42', {
        exempt: false,
        amount: 100000,
        receiptNumber: 'BL-7',
      }),
    );
    expect(await screen.findByText(/100\.000 đ, biên lai BL-7/)).toBeInTheDocument();
  });

  it('receives a filed registration, which gives it its receipt number and due day', async () => {
    stubWorkflow({
      status: 'SUBMITTED',
      assignedTo: null,
      assignedToName: null,
      allowedActions: ['receive'],
    });
    const filed = detail({
      status: 'SUBMITTED',
      procedure: procedure({ receiptNumber: '42.1/TNHS', isOverdue: false, receivedAt: null }),
    });
    const received = detail({
      status: 'RECEIVED',
      procedure: procedure({
        receiptNumber: '00001-261102-0001',
        receivedAt: '2026-11-02T03:00:00Z',
        resultDueOn: '2026-11-05',
        isOverdue: false,
        workingDaysLeft: 1,
      }),
    });
    // The screen reloads the dossier once the workflow panel has received it.
    vi.spyOn(complianceApi, 'getEnrollment')
      .mockResolvedValueOnce(filed as never)
      .mockResolvedValue(received as never);
    const receive = vi
      .spyOn(complianceApi, 'receiveRegistration')
      .mockResolvedValue(flow({ status: 'RECEIVED', allowedActions: ['assign'] }) as never);
    mount('42');

    expect(await screen.findByText(/chưa tiếp nhận/)).toBeInTheDocument();
    // Only the workflow panel receives: one button, held by the RECEPTION function.
    fireEvent.click(await screen.findByRole('button', { name: 'Tiếp nhận hồ sơ' }));

    await waitFor(() =>
      expect(receive).toHaveBeenCalledWith('42', { complete: true, expectedStatus: 'SUBMITTED' }),
    );
    expect(await screen.findByText(/Số biên nhận 00001-261102-0001/)).toBeInTheDocument();
    expect(
      screen.getByText(/Hẹn trả kết quả 5\/11\/2026 · còn 1 ngày làm việc/),
    ).toBeInTheDocument();
    expect(toast()).toBe('Đã tiếp nhận hồ sơ');
  });

  it('records an exemption without an amount', async () => {
    stubWorkflow();
    vi.spyOn(complianceApi, 'getEnrollment').mockResolvedValue(
      detail({ procedure: procedure() }) as never,
    );
    const record = vi
      .spyOn(complianceApi, 'recordEnrollmentFee')
      .mockResolvedValue(detail({ procedure: procedure() }) as never);
    mount('42');

    fireEvent.click(await screen.findByLabelText('Miễn lệ phí'));
    fireEvent.click(screen.getByRole('button', { name: 'Ghi nhận lệ phí' }));

    await waitFor(() =>
      expect(record).toHaveBeenCalledWith('42', {
        exempt: true,
        amount: null,
        receiptNumber: null,
      }),
    );
  });
});
