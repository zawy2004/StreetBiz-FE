import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, configure, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactNode } from 'react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';

import {
  vendorSanctionApi,
  wardSanctionApi,
  type ComplaintTarget,
  type PenaltyRefund,
  type Revocation,
  type RevocationSettlement,
} from '@/features/sanction-complaints/sanction-api';
import {
  at,
  deadlineLine,
  isAccountNumber,
  nowVnLocal,
  todayVn,
  vnLocalToIso,
} from '@/features/sanction-complaints/sanction-view';
import { VendorRefundCard } from '@/features/sanction-complaints/components/VendorRefundCard';
import {
  VendorComplaintFormScreen,
  WardRevocationDetailScreen,
  WardRevocationNoticeScreen,
} from '@/features/sanction-complaints/screens';
import { basisProblem } from '@/features/ward-administration/components/ops/violation/violation-basis';
import { wardApi, type WardProfile } from '@/features/ward-administration/ward-api';

// Complaints, the Treasury refund of a fine and the two-step revocation of a slot permit. The
// screens read live data only, so the env is forced live and every call is stubbed.
vi.mock('@/core/config/env', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/core/config/env')>();
  return { ...actual, isLiveApi: true };
});

configure({ asyncUtilTimeout: 5_000 });

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

function Where() {
  const location = useLocation();
  return <p data-testid="where">{location.pathname}</p>;
}

const mount = (node: ReactNode, path: string, pattern: string) =>
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route path={pattern} element={node} />
          <Route path="*" element={<Where />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );

const officer = (sanctionAuthorityTitle: string | null): WardProfile => ({
  userId: 'u-1',
  wardId: 1,
  name: 'Trần Thị Bình',
  sanctionAuthorityTitle,
  wardName: 'Phường Hải Châu',
});

describe('sanction helpers', () => {
  it('turns a Vietnam "datetime-local" into the UTC instant, across midnight', () => {
    expect(vnLocalToIso('2026-12-12T09:30')).toBe('2026-12-12T02:30:00.000Z');
    expect(vnLocalToIso('2026-12-12T03:00')).toBe('2026-12-11T20:00:00.000Z');
    expect(vnLocalToIso('12/12/2026 09:30')).toBeNull();
  });

  it('reads today and now in Vietnam, not in UTC', () => {
    const lateUtc = new Date('2026-12-11T17:30:00Z');
    expect(todayVn(lateUtc)).toBe('2026-12-12');
    expect(nowVnLocal(lateUtc)).toBe('2026-12-12T00:30');
  });

  it('shows a server instant in Vietnam time, with or without its "Z"', () => {
    expect(at('2026-10-09T01:12:00')).toBe(at('2026-10-09T01:12:00Z'));
    expect(at('2026-10-09T01:12:00Z')).toContain('08:12');
    expect(at('2026-10-09T01:12:00Z')).toContain('09/10/2026');
    expect(at(null)).toBe('');
  });

  it('words the deadline a complaint runs against', () => {
    expect(deadlineLine(3, '2026-12-15', false)).toBe('Còn 3 ngày (hạn 15/12/2026)');
    expect(deadlineLine(0, '2026-12-15', false)).toBe('Hạn hôm nay (15/12/2026)');
    expect(deadlineLine(null, '2026-12-15', true)).toBe('Quá hạn từ 15/12/2026');
    expect(deadlineLine(null, null, false)).toBe('');
  });

  it('takes an account number of 6 to 30 digits only', () => {
    expect(isAccountNumber('0123456789')).toBe(true);
    expect(isAccountNumber('12345')).toBe(false);
    expect(isAccountNumber('0123-456-789')).toBe(false);
  });

  it('treats a citizen report as a lead: a scan or a written verification is the basis', () => {
    expect(basisProblem({ sourceReportId: '10', scanId: undefined, verificationNote: '' })).toMatch(
      /chỉ là nguồn tin/,
    );
    expect(basisProblem({ sourceReportId: '10', scanId: '77', verificationNote: '' })).toBeNull();
    expect(
      basisProblem({ sourceReportId: '10', scanId: undefined, verificationNote: 'Quá ngắn' }),
    ).toBe('Biên bản xác minh từ 30 đến 2000 ký tự.');
    expect(
      basisProblem({
        sourceReportId: '10',
        scanId: undefined,
        verificationNote: 'Đối chiếu hai phản ánh độc lập và lời thừa nhận của hộ kinh doanh.',
      }),
    ).toBeNull();
    expect(basisProblem({ sourceReportId: undefined, scanId: undefined, verificationNote: '' })).toBeNull();
  });
});

const target = (extra: Partial<ComplaintTarget> = {}): ComplaintTarget => ({
  targetType: 'PENALTY',
  targetId: 7,
  title: 'Phạt lấn chiếm lòng đường',
  decisionNumber: '12/QĐ-XPHC',
  decisionDate: '2026-12-01',
  amount: 1_500_000,
  status: 'PAID',
  lastDayToComplain: '2027-03-01',
  canComplain: true,
  blockedReason: null,
  openComplaintId: null,
  ...extra,
});

describe('vendor complaint form', () => {
  const open = (targets: ComplaintTarget[]) => {
    vi.spyOn(vendorSanctionApi, 'targets').mockResolvedValue(targets);
    mount(
      <VendorComplaintFormScreen />,
      '/vendor/finance/complaints/new?type=PENALTY&id=7',
      '/vendor/finance/complaints/new',
    );
  };

  it('sends a signed complaint for a lower fine, with its documents, and opens it', async () => {
    const file = vi.spyOn(vendorSanctionApi, 'file').mockResolvedValue({ message: 'Đã gửi đơn', id: 41 });
    vi.spyOn(vendorSanctionApi, 'uploadAttachment').mockResolvedValue({
      fileUrl: '/api/uploads/evidence/8/hoadon.png',
    });
    const user = userEvent.setup();
    open([target()]);

    expect(await screen.findByText('Phạt lấn chiếm lòng đường')).toBeInTheDocument();
    const send = screen.getByRole('button', { name: 'Gửi đơn khiếu nại' });
    expect(send).toBeDisabled();

    await user.click(screen.getByRole('tab', { name: 'Giảm tiền phạt' }));
    const amount = screen.getByLabelText('Số tiền phạt bạn cho là đúng (không bắt buộc)');
    fireEvent.change(amount, { target: { value: '1500000' } });
    expect(screen.getByText('Phải nhỏ hơn 1.500.000 đ.')).toBeInTheDocument();
    fireEvent.change(amount, { target: { value: '750000' } });

    await user.type(screen.getByLabelText('Lý do và căn cứ khiếu nại *'), '  Tôi dọn hàng trước giờ cấm  ');
    await user.upload(
      screen.getByLabelText('Chọn tệp đính kèm'),
      new File(['x'], 'hoadon.png', { type: 'image/png' }),
    );
    expect(await screen.findByText('hoadon.png')).toBeInTheDocument();
    expect(send).toBeDisabled();

    await user.click(screen.getByRole('checkbox', { name: /Tôi cam đoan nội dung đơn là đúng sự thật/ }));
    await user.click(send);

    await waitFor(() => expect(file).toHaveBeenCalledTimes(1));
    expect(file).toHaveBeenCalledWith({
      targetType: 'PENALTY',
      targetId: 7,
      content: 'Tôi dọn hàng trước giờ cấm',
      requestedOutcome: 'AMEND',
      requestedAmount: 750000,
      attachmentUrls: ['/api/uploads/evidence/8/hoadon.png'],
      declaration: true,
    });
    expect(await screen.findByTestId('where')).toHaveTextContent('/vendor/finance/complaints/41');
  });

  it('says why a decision can no longer be complained about', async () => {
    open([target({ canComplain: false, blockedReason: 'Đã quá 90 ngày kể từ ngày nhận quyết định.' })]);
    expect(await screen.findByText('Đã quá 90 ngày kể từ ngày nhận quyết định.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Gửi đơn khiếu nại' })).not.toBeInTheDocument();
  });
});

const refund = (extra: Partial<PenaltyRefund> = {}): PenaltyRefund => ({
  refundId: 5,
  penaltyId: 7,
  complaintId: 41,
  penaltyDecisionNumber: '12/QĐ-XPHC',
  basisDecisionNumber: '03/QĐ-GQKN',
  basisDecidedAt: '2026-12-10T03:00:00Z',
  fineAmount: 750000,
  lateAmount: 0,
  total: 750000,
  status: 'AWAITING_ACCOUNT',
  statusLabel: 'Chờ hộ kinh doanh gửi tài khoản nhận tiền',
  accountHolder: null,
  accountNumber: null,
  bankName: null,
  accountSubmittedAt: null,
  orderDueOn: null,
  orderNumber: null,
  orderIssuedOn: null,
  treasuryReference: null,
  treasuryRefundedOn: null,
  vendorConfirmedAt: null,
  disputedAt: null,
  disputeNote: null,
  createdAt: '2026-12-10T03:00:00Z',
  vendorName: 'Bánh mì Cô Lan',
  orderOverdue: false,
  nextStep: 'Gửi tài khoản ngân hàng đứng tên chủ hộ.',
  ...extra,
});

describe('vendor refund of a fine', () => {
  const show = (r: PenaltyRefund) =>
    render(
      <QueryClientProvider client={new QueryClient()}>
        <VendorRefundCard refund={r} />
      </QueryClientProvider>,
    );

  it('takes the household account once, digits only', async () => {
    const submit = vi
      .spyOn(vendorSanctionApi, 'submitRefundAccount')
      .mockResolvedValue({ message: 'Đã gửi tài khoản' });
    const user = userEvent.setup();
    show(refund());

    const form = screen.getByRole('group', { name: 'Tài khoản nhận tiền hoàn' });
    const send = within(form).getByRole('button', { name: 'Gửi tài khoản' });
    await user.type(within(form).getByLabelText('Chủ tài khoản (đứng tên chủ hộ) *'), 'Nguyễn Thị Lan');
    await user.type(within(form).getByLabelText('Số tài khoản *'), '0123abc');
    expect(within(form).getByText('Chỉ gồm chữ số, 6–30 số.')).toBeInTheDocument();
    await user.type(within(form).getByLabelText('Ngân hàng *'), 'Vietcombank');
    expect(send).toBeDisabled();

    const number = within(form).getByLabelText('Số tài khoản *');
    await user.clear(number);
    await user.type(number, '0123 4567 89');
    await user.click(send);
    await waitFor(() =>
      expect(submit).toHaveBeenCalledWith(5, {
        accountHolder: 'Nguyễn Thị Lan',
        accountNumber: '0123456789',
        bankName: 'Vietcombank',
      }),
    );
  });

  it('lets the household say it has not received the Treasury transfer, with what it checked', async () => {
    const dispute = vi
      .spyOn(vendorSanctionApi, 'disputeRefund')
      .mockResolvedValue({ message: 'Đã báo phường' });
    const confirm = vi.spyOn(vendorSanctionApi, 'confirmRefund');
    const user = userEvent.setup();
    show(refund({ status: 'REFUNDED', treasuryReference: 'KB-2026-889', treasuryRefundedOn: '2026-12-12' }));

    await user.click(screen.getByRole('button', { name: 'Chưa nhận được' }));
    const form = screen.getByRole('group', { name: 'Báo chưa nhận được tiền' });
    const send = within(form).getByRole('button', { name: 'Gửi cho phường' });
    expect(send).toBeDisabled();
    await user.type(
      within(form).getByLabelText('Bạn đã kiểm tra tài khoản ngày nào, thấy gì? *'),
      'Kiểm tra sao kê ngày 13/12, chưa có khoản nào',
    );
    await user.click(send);
    await waitFor(() =>
      expect(dispute).toHaveBeenCalledWith(5, 'Kiểm tra sao kê ngày 13/12, chưa có khoản nào'),
    );
    expect(confirm).not.toHaveBeenCalled();
  });
});

const settlement = (extra: Partial<RevocationSettlement> = {}): RevocationSettlement => ({
  unusedDays: 0,
  rentRefund: 0,
  depositPaid: 2_000_000,
  outstandingFees: 300_000,
  depositRefundEstimate: 1_700_000,
  depositRefundDueOn: null,
  frozen: false,
  notes: ['Tiền thuê kỳ đang dùng không hoàn khi thu hồi do vi phạm.'],
  ...extra,
});

describe('revocation notice (step 1)', () => {
  it('previews the settlement for the permit carried from patrol and sends the notice', async () => {
    vi.spyOn(wardApi, 'me').mockResolvedValue(officer('Chủ tịch UBND phường'));
    const preview = vi.spyOn(wardSanctionApi, 'preview').mockResolvedValue(settlement());
    const notice = vi
      .spyOn(wardSanctionApi, 'notice')
      .mockResolvedValue({ message: 'Đã gửi thông báo', id: 55 });
    const user = userEvent.setup();
    mount(<WardRevocationNoticeScreen />, '/ward/revocations/new?permitId=128', '/ward/revocations/new');

    expect(await screen.findByText('Nếu quyết định hôm nay')).toBeInTheDocument();
    expect(preview).toHaveBeenCalledWith(128, 'VIOLATION');
    expect(screen.getByText('1.700.000 đ')).toBeInTheDocument();
    expect(screen.getByText('Tiền thuê kỳ đang dùng không hoàn khi thu hồi do vi phạm.')).toBeInTheDocument();

    const send = screen.getByRole('button', { name: 'Gửi thông báo dự kiến thu hồi' });
    expect(send).toBeDisabled();
    await user.type(
      screen.getByLabelText('Hành vi / sự việc dẫn đến thu hồi *'),
      'Tái phạm lấn chiếm lần 3 (BB 21/BB-VPHC)',
    );
    await user.type(
      screen.getByLabelText('Căn cứ (điều khoản hợp đồng, giấy phép, văn bản pháp luật) *'),
      'Điều 8 hợp đồng thuê',
    );
    await user.click(screen.getByRole('tab', { name: 'Trực tiếp (2 ngày làm việc)' }));
    await user.click(screen.getByRole('checkbox', { name: /đạt ngưỡng của phường/ }));
    await user.click(send);

    await waitFor(() =>
      expect(notice).toHaveBeenCalledWith({
        permitId: 128,
        kind: 'VIOLATION',
        grounds: 'Tái phạm lấn chiếm lần 3 (BB 21/BB-VPHC)',
        legalBasis: 'Điều 8 hợp đồng thuê',
        explanationMethod: 'DIRECT',
        basedOnThreshold: true,
      }),
    );
    expect(await screen.findByTestId('where')).toHaveTextContent('/ward/revocations/55');
  });

  it('leaves the notice to an officer with sanction authority', async () => {
    vi.spyOn(wardApi, 'me').mockResolvedValue(officer(null));
    vi.spyOn(wardSanctionApi, 'preview').mockResolvedValue(settlement());
    mount(<WardRevocationNoticeScreen />, '/ward/revocations/new?permitId=128', '/ward/revocations/new');

    expect(await screen.findByText('Cần người có thẩm quyền')).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: 'Gửi thông báo dự kiến thu hồi' }),
    ).not.toBeInTheDocument();
  });
});

const revocation = (extra: Partial<Revocation> = {}): Revocation => ({
  revocationId: 55,
  contractId: 9,
  permitId: 128,
  slotCode: 'A-01',
  vendorName: 'Bánh mì Cô Lan',
  kind: 'VIOLATION',
  kindLabel: 'Do vi phạm điều kiện sử dụng ô',
  grounds: 'Tái phạm lấn chiếm lần 3',
  legalBasis: 'Điều 8 hợp đồng thuê',
  basedOnThreshold: true,
  status: 'NOTICED',
  noticedAt: '2026-12-10T02:00:00Z',
  explanationMethod: 'WRITTEN',
  explanationDueOn: '2099-12-31',
  explanationText: null,
  explainedAt: null,
  decisionNumber: null,
  decidedAt: null,
  signerName: null,
  signerTitle: null,
  decisionReasoning: null,
  effectiveOn: null,
  handoverDueOn: null,
  urgentReason: null,
  settlement: settlement(),
  rentRefundedAt: null,
  rentRefundReference: null,
  closedAt: null,
  closeReason: null,
  restored: null,
  depositRefunded: false,
  decideBlockedReason: null,
  openComplaintId: null,
  nextStep: 'Chờ hộ kinh doanh giải trình.',
  ...extra,
});

describe('revocation decision (step 2)', () => {
  const open = (r: Revocation) => {
    vi.spyOn(wardApi, 'me').mockResolvedValue(officer('Chủ tịch UBND phường'));
    vi.spyOn(wardSanctionApi, 'revocation').mockResolvedValue(r);
    mount(<WardRevocationDetailScreen />, '/ward/revocations/55', '/ward/revocations/:revocationId');
  };

  it('cannot be signed while the household may still explain', async () => {
    const decide = vi.spyOn(wardSanctionApi, 'decide');
    const user = userEvent.setup();
    open(revocation({ decideBlockedReason: 'Hộ kinh doanh còn hạn giải trình đến hết ngày 31/12/2099.' }));

    const form = await screen.findByRole('group', { name: 'Bước 2: Quyết định thu hồi' });
    expect(within(form).getByText('Hộ kinh doanh còn hạn giải trình đến hết ngày 31/12/2099.')).toBeInTheDocument();
    await user.type(within(form).getByLabelText('Số quyết định thu hồi *'), '15/QĐ-TH');
    await user.type(within(form).getByLabelText('Ý kiến về giải trình và lý do quyết định *'), 'Không giải trình');
    expect(within(form).getByRole('button', { name: 'Ra quyết định thu hồi' })).toBeDisabled();
    expect(within(form).queryByLabelText(/Lý do cấp bách/)).not.toBeInTheDocument();
    expect(decide).not.toHaveBeenCalled();
  });

  it('lets an urgent reason override only the 30-day notice of a public-interest revocation', async () => {
    const decide = vi.spyOn(wardSanctionApi, 'decide').mockResolvedValue({ message: 'Đã quyết định' });
    const user = userEvent.setup();
    open(
      revocation({
        kind: 'PUBLIC_INTEREST',
        kindLabel: 'Vì lợi ích công cộng',
        explanationDueOn: '2026-12-11',
        explainedAt: '2026-12-11T02:00:00Z',
        explanationText: 'Đề nghị bố trí ô khác',
        decideBlockedReason: 'Chưa đủ 30 ngày kể từ thông báo.',
      }),
    );

    const form = await screen.findByRole('group', { name: 'Bước 2: Quyết định thu hồi' });
    const sign = within(form).getByRole('button', { name: 'Ra quyết định thu hồi' });
    await user.type(within(form).getByLabelText('Số quyết định thu hồi *'), '16/QĐ-TH');
    await user.type(
      within(form).getByLabelText('Ý kiến về giải trình và lý do quyết định *'),
      'Bố trí ô thay thế tại A-07',
    );
    expect(sign).toBeDisabled();
    await user.type(
      within(form).getByLabelText('Lý do cấp bách (nếu quyết định trước 30 ngày)'),
      'Sửa chữa đường ống nước khẩn cấp',
    );
    expect(sign).toBeEnabled();
    await user.click(sign);
    await waitFor(() =>
      expect(decide).toHaveBeenCalledWith(55, {
        decisionNumber: '16/QĐ-TH',
        reasoning: 'Bố trí ô thay thế tại A-07',
        urgentReason: 'Sửa chữa đường ống nước khẩn cấp',
      }),
    );
  });

  it('records the transfer of the rent a decision owes back', async () => {
    const record = vi
      .spyOn(wardSanctionApi, 'recordRentRefund')
      .mockResolvedValue({ message: 'Đã ghi nhận' });
    const user = userEvent.setup();
    open(
      revocation({
        kind: 'PUBLIC_INTEREST',
        status: 'DECIDED',
        decisionNumber: '16/QĐ-TH',
        decidedAt: '2026-12-12T03:00:00Z',
        settlement: settlement({ unusedDays: 12, rentRefund: 480_000, frozen: true }),
      }),
    );

    const form = await screen.findByRole('group', { name: 'Ghi nhận đã hoàn 480.000 đ tiền thuê' });
    expect(screen.queryByRole('group', { name: 'Bước 2: Quyết định thu hồi' })).not.toBeInTheDocument();
    await user.type(
      within(form).getByLabelText('Mã giao dịch / số chứng từ chuyển khoản *'),
      ' FT26346123 ',
    );
    await user.click(within(form).getByRole('button', { name: 'Ghi nhận đã hoàn' }));
    await waitFor(() => expect(record).toHaveBeenCalledWith(55, 'FT26346123'));
  });
});
