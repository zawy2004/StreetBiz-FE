import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { financeApi, vendorRegistrationApi, type ApiRegistration } from '@/core/api';
import { useNewRegistrationStore } from '@/features/business-registrations/new-registration-store';
import { RegistrationDetailScreen } from '@/features/business-registrations/screens/RegistrationDetailScreen';

const saveFile = vi.hoisted(() => vi.fn());
vi.mock('@/core/utils/save-file', () => ({ saveFile }));

// REG-03 detail, REG-04 edit and REG-05 withdraw against the live API.
vi.mock('@/core/config/env', () => ({
  env: { apiBaseUrl: 'https://api.example.test/api', useMockApi: false, appEnv: 'test' },
  isDev: true,
  isLiveApi: true,
}));

function Where() {
  const location = useLocation();
  return <div data-testid="where">{location.pathname}</div>;
}

function mount(id = '5') {
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter initialEntries={[`/vendor/registrations/${id}`]}>
        <Routes>
          <Route path="/vendor/registrations/:id" element={<RegistrationDetailScreen />} />
          <Route path="*" element={<Where />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

const registration = (extra: Partial<ApiRegistration> = {}): ApiRegistration => ({
  registrationId: 5,
  vendorType: 'FIXED_STOREFRONT',
  displayName: 'Quán Bún Chả Cô Ba',
  declaredAddress: '12 Bạch Đằng',
  addressLatitude: null,
  addressLongitude: null,
  wardUnitId: 10,
  registrationStatus: 'SUBMITTED',
  fastTrackFlag: false,
  reviewDecisionReason: null,
  reviewedAt: null,
  createdAt: '2026-11-01T02:00:00Z',
  updatedAt: null,
  ownerDateOfBirth: '1990-01-02',
  ownerGender: 'FEMALE',
  ownerEthnicity: 'Kinh',
  ownerNationality: 'Việt Nam',
  idType: 'CCCD',
  idIssuedDate: '2021-01-01',
  idIssuedPlace: 'Cục CS QLHC',
  permanentAddress: '1 Lê Lợi',
  contactAddress: null,
  businessLine: 'Ăn uống',
  businessLineCode: '5610',
  capitalAmount: 50_000_000,
  laborCount: 2,
  plannedStartDate: '2026-12-01',
  foodSafetyCommitmentAt: '2026-11-01T02:00:00Z',
  identityVerifiedAt: null,
  identityVerificationNote: null,
  householdMembers: [],
  ...extra,
});

function stubDetail(extra: Partial<ApiRegistration> = {}) {
  return vi.spyOn(vendorRegistrationApi, 'get').mockResolvedValue({ registration: registration(extra), evidence: [] } as never);
}

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  useNewRegistrationStore.getState().reset();
});

describe('RegistrationDetailScreen', () => {
  it('shows a submitted file with edit and withdraw, and no documents yet', async () => {
    stubDetail();
    mount();

    expect(await screen.findAllByText('Quán Bún Chả Cô Ba')).not.toHaveLength(0);
    expect(screen.getByText(/Chưa có giấy tờ nào\. Chọn "Chỉnh sửa" để tải lên\./)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Chỉnh sửa' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Rút hồ sơ' })).toBeInTheDocument();
  });

  it('"Chỉnh sửa" loads the file into the wizard and opens its first step', async () => {
    stubDetail({ capitalAmount: null, laborCount: 3 });
    const user = userEvent.setup();
    mount();

    await user.click(await screen.findByRole('button', { name: 'Chỉnh sửa' }));

    expect(screen.getByTestId('where')).toHaveTextContent('/vendor/registrations/new/type');
    expect(useNewRegistrationStore.getState()).toMatchObject({
      registrationId: 5,
      displayName: 'Quán Bún Chả Cô Ba',
      capitalAmount: '',
      laborCount: '3',
      foodSafetyCommitment: true,
    });
  });

  it('a file sent back for more information shows the ward reason and an update button', async () => {
    stubDetail({ registrationStatus: 'MORE_INFORMATION_REQUIRED', reviewDecisionReason: 'Ảnh CCCD bị mờ' });
    const user = userEvent.setup();
    mount();

    expect(await screen.findByText(/Ảnh CCCD bị mờ/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Cập nhật hồ sơ' }));
    expect(screen.getByTestId('where')).toHaveTextContent('/vendor/registrations/new/type');
  });

  it('an approved storefront offers the address update but not editing; a rejected one offers nothing', async () => {
    stubDetail({ registrationStatus: 'APPROVED' });
    mount();

    expect((await screen.findAllByRole('button', { name: /Cập nhật địa chỉ kinh doanh/ })).length).toBeGreaterThan(0);
    expect(screen.queryByRole('button', { name: 'Chỉnh sửa' })).not.toBeInTheDocument();
    // Live mode hides the adjacent-slot shortcut until SIDE-03A has a real picker.
    expect(screen.queryByText('Thuê ô vỉa hè liền kề')).not.toBeInTheDocument();
    cleanup();

    stubDetail({ registrationStatus: 'REJECTED', reviewDecisionReason: 'Sai địa chỉ' });
    mount();
    await screen.findByText(/Sai địa chỉ/);
    expect(screen.queryByRole('button', { name: 'Rút hồ sơ' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Chỉnh sửa' })).not.toBeInTheDocument();
  });

  it('an approved itinerant file points to renting a slot separately (BR-08)', async () => {
    stubDetail({ vendorType: 'ITINERANT', registrationStatus: 'APPROVED' });
    const user = userEvent.setup();
    mount();

    const [rent] = await screen.findAllByRole('button', { name: /Thuê ô vỉa hè/ });
    await user.click(rent!);
    expect(screen.getByTestId('where')).toHaveTextContent('/vendor/slots');
  });

  it('withdraws only after confirmation and goes back to the list', async () => {
    stubDetail();
    const withdraw = vi.spyOn(vendorRegistrationApi, 'withdraw').mockResolvedValue({ message: 'ok' });
    const user = userEvent.setup();
    mount();

    await user.click(await screen.findByRole('button', { name: 'Rút hồ sơ' }));
    expect(withdraw).not.toHaveBeenCalled();
    await user.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Rút hồ sơ' }));

    await waitFor(() => expect(withdraw).toHaveBeenCalledWith(5));
    expect(await screen.findByTestId('where')).toHaveTextContent('/vendor/registrations');
  });

  it('stays on the file when the backend refuses the withdrawal (BR-16)', async () => {
    stubDetail({ registrationStatus: 'APPROVED' });
    vi.spyOn(vendorRegistrationApi, 'withdraw').mockRejectedValue(new Error('Hồ sơ đang gắn với hợp đồng thuê ô.'));
    const user = userEvent.setup();
    mount();

    await user.click(await screen.findByRole('button', { name: 'Rút hồ sơ' }));
    await user.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Rút hồ sơ' }));

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(screen.queryByTestId('where')).not.toBeInTheDocument();
  });

  it('downloads Mẫu số 01 under the registration number', async () => {
    stubDetail({ registrationStatus: 'APPROVED' });
    const download = vi.spyOn(vendorRegistrationApi, 'downloadDocument').mockResolvedValue(new Blob(['pdf']));
    const createObjectURL = vi.fn(() => 'blob:form01');
    const revokeObjectURL = vi.fn();
    Object.assign(URL, { createObjectURL, revokeObjectURL });
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    const user = userEvent.setup();
    mount();

    const [pdf] = await screen.findAllByRole('button', { name: 'Tải .pdf' });
    await user.click(pdf!);

    await waitFor(() => expect(download).toHaveBeenCalledWith(5, 'pdf'));
    expect(click).toHaveBeenCalled();
    expect((click.mock.contexts[0] as HTMLAnchorElement).download).toBe('DangKyHKD_5.pdf');
    expect(revokeObjectURL).toHaveBeenCalledWith('blob:form01');
  });

  it('shows the API error with a retry, and a not-found state with a way back', async () => {
    vi.spyOn(vendorRegistrationApi, 'get').mockRejectedValueOnce(new Error('Lỗi máy chủ'));
    mount();
    expect(await screen.findByText(/Lỗi máy chủ/)).toBeInTheDocument();
    cleanup();

    vi.spyOn(vendorRegistrationApi, 'get').mockResolvedValue({ registration: undefined, evidence: [] } as never);
    mount('6');
    expect(await screen.findByText('Không tìm thấy hồ sơ.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Về danh sách hồ sơ/ })).toHaveAttribute('href', '/vendor/registrations');
  });
});

describe('the registration procedure', () => {
  const procedure = {
    receiptNumber: '00010-261102-0001',
    submittedAt: '2026-11-02T02:00:00Z',
    receivedAt: '2026-11-02T03:00:00Z',
    workingDaysLeft: 2,
    resultDueOn: '2026-11-05',
    isOverdue: false,
    feeStatus: null,
    feeAmount: null,
    feeReceiptNumber: null,
    certificateNumber: null,
    certificateIssuedAt: null,
  } as const;

  it('shows the receipt and the day the result is due, and downloads the receipt', async () => {
    stubDetail({ procedure });
    const file = new Blob(['docx']);
    const download = vi
      .spyOn(vendorRegistrationApi, 'downloadProcedureDocument')
      .mockResolvedValue(file);
    mount();

    expect(await screen.findByText('Tiến trình đăng ký hộ kinh doanh')).toBeInTheDocument();
    expect(screen.getByText(/Số biên nhận 00010-261102-0001/)).toBeInTheDocument();
    expect(screen.getByText(/Hẹn trả kết quả ngày 5\/11\/2026 · còn 2 ngày làm việc/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Giấy chứng nhận/ })).not.toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: /Giấy tiếp nhận hồ sơ/ }));

    await waitFor(() => expect(saveFile).toHaveBeenCalledWith(file, 'GiayTiepNhan_5.docx'));
    expect(download).toHaveBeenCalledWith(5, 'receipt');
  });

  it('offers the certificate once approved and the notice when the ward asks for more', async () => {
    stubDetail({
      registrationStatus: 'APPROVED',
      procedure: {
        ...procedure,
        certificateNumber: 'HKD-10-000005',
        certificateIssuedAt: '2026-11-04T02:00:00Z',
      },
    });
    mount();
    expect(await screen.findByText(/Đã cấp Giấy chứng nhận số HKD-10-000005/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Giấy chứng nhận ĐKHKD/ })).toBeInTheDocument();
    cleanup();

    stubDetail({
      registrationStatus: 'MORE_INFORMATION_REQUIRED',
      reviewDecisionReason: 'Bổ sung ảnh CCCD',
      procedure,
    });
    mount();
    expect(await screen.findByRole('button', { name: /Thông báo của phường/ })).toBeInTheDocument();
  });

  it('waits for the ward to receive a filing before giving a receipt number or due day', async () => {
    stubDetail({ procedure: { ...procedure, receivedAt: null, workingDaysLeft: null } });
    mount();
    expect(await screen.findByText(/chờ phường tiếp nhận/)).toBeInTheDocument();
    expect(screen.getByText(/được tính từ ngày phường tiếp nhận/)).toBeInTheDocument();
  });

  it('says when the result is overdue', async () => {
    stubDetail({ procedure: { ...procedure, isOverdue: true } });
    mount();
    expect(await screen.findByText(/Đã quá ngày hẹn trả kết quả/)).toBeInTheDocument();
  });
});

describe('the registration fee paid online (Bước 4)', () => {
  const feeDue = {
    amount: 100_000,
    payeeName: 'UBND Phường Hải Châu',
    bankName: 'Vietcombank',
    accountName: 'UBND PHUONG HAI CHAU',
    lastTransactionId: null,
    lastPaymentStatus: null,
  };

  it('shows the fee a draft owes and opens the VietQR into the ward account', async () => {
    stubDetail({ registrationStatus: 'DRAFT', feeDue, procedure: null });
    vi.spyOn(financeApi, 'syncPayment').mockResolvedValue({ transactionId: 9, status: 'PENDING' });
    const pay = vi.spyOn(vendorRegistrationApi, 'payFee').mockResolvedValue({
      transactionId: 9,
      purpose: 'REGISTRATION_FEE',
      referenceId: 5,
      provider: 'PAYOS',
      amount: 100_000,
      paymentUrl: 'https://pay.payos.vn/web/abc',
      bankTransfer: {
        bankName: 'Vietcombank',
        accountNumber: '0011001234567',
        accountName: 'UBND PHUONG HAI CHAU',
        amount: 100_000,
        transferContent: 'LPHKD5',
      },
    });
    mount();

    expect(await screen.findByText('Nộp lệ phí đăng ký hộ kinh doanh')).toBeInTheDocument();
    expect(screen.getByText(/UBND Phường Hải Châu · Vietcombank/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Thanh toán lệ phí bằng mã QR' }));

    await waitFor(() => expect(pay).toHaveBeenCalledWith(5, expect.any(String)));
    expect(await screen.findAllByText('LPHKD5')).not.toHaveLength(0);
  });

  it('shows nothing to pay once the fee is no longer due', async () => {
    stubDetail({ feeDue: null });
    mount();
    expect(await screen.findAllByText('Quán Bún Chả Cô Ba')).not.toHaveLength(0);
    expect(screen.queryByText('Nộp lệ phí đăng ký hộ kinh doanh')).not.toBeInTheDocument();
  });
});
