import { cleanup, configure, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes, useSearchParams } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { useToastStore } from '@/components/feedback';
import { isWarning } from '@/features/fee-schedules/finance-view';
import {
  EMPTY_EXHIBIT,
  exhibitFromDraft,
  exhibitLine,
  extensionLimit,
  holdWarning,
  parseSuspensionMonths,
  suspensionFrame,
} from '@/features/ward-administration/components/ops/violation/sanction-form-utils';
import {
  complianceApi,
  wardApi,
  type PenaltyScheduleItem,
  type ViolationExhibit,
  type WardViolationDetail,
} from '@/features/ward-administration/ward-api';

vi.mock('@/core/config/env', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/core/config/env')>();
  return { ...actual, isLiveApi: true };
});

const { RecordViolationScreen } =
  await import('@/features/ward-administration/screens/RecordViolationScreen');
const { PermitActionScreen } =
  await import('@/features/ward-administration/screens/PermitActionScreen');

configure({ asyncUtilTimeout: 5_000 });

/**
 * The sanction forms of Điều 21 Luật XLVPHC beside the fine: a warning as the main sanction,
 * a permit suspension of 1-24 months (from the permit screen or in the decision), and the
 * exhibits held at the scene that the decision confiscates or returns.
 */
const SCHEDULES: PenaltyScheduleItem[] = [
  {
    scheduleId: 1,
    violationType: 'UNAUTHORIZED_BUSINESS_USE',
    violationTypeName: 'Sử dụng trái phép vỉa hè để kinh doanh',
    penaltyAmount: 2_500_000,
    legalBasis: 'Nghị định 168/2024/NĐ-CP, Điều 12 (khung 2.000.000 - 4.000.000đ)',
    allowsWarning: true,
    permitSuspensionMinMonths: 3,
    permitSuspensionMaxMonths: 9,
    allowsConfiscation: true,
  },
];

/** The same behaviour where the decree provides nothing but the fine. */
const FINE_ONLY: PenaltyScheduleItem[] = [
  {
    ...SCHEDULES[0]!,
    allowsWarning: false,
    permitSuspensionMinMonths: null,
    permitSuspensionMaxMonths: null,
    allowsConfiscation: false,
  },
];

function exhibit(over: Partial<ViolationExhibit> = {}): ViolationExhibit {
  return {
    exhibitId: 5,
    description: 'Bàn nhựa',
    quantity: 2,
    unit: 'cái',
    photoUrl: null,
    status: 'HELD',
    heldAt: '2026-10-10T02:00:00Z',
    resolvedAt: null,
    resolutionNote: null,
    condition: 'Còn nguyên',
    holdGround: 'VERIFY',
    sealed: true,
    unsealedReason: null,
    heldWithRecord: true,
    violatorSigned: null,
    witnessName: null,
    holdUntil: '2026-10-21',
    holdDecisionNumber: '01/QĐ-TGTV',
    holdDecidedAt: '2026-10-10T05:00:00Z',
    holdDecisionOverdue: false,
    holdExpired: false,
    ...over,
  };
}

function violation(over: Partial<WardViolationDetail> = {}): WardViolationDetail {
  return {
    violationId: 77,
    contractId: 31,
    slotId: 4,
    slotCode: 'NVL-08',
    vendorId: 11,
    vendorName: 'Bánh mì Cô Lan',
    violationType: 'UNAUTHORIZED_BUSINESS_USE',
    violationTypeName: 'Sử dụng trái phép vỉa hè để kinh doanh',
    status: 'PENDING_SANCTION',
    penaltyAmount: null,
    recordedAt: '2026-10-10T02:00:00Z',
    recordedByName: 'Cán bộ A',
    description: 'Kê bàn ghế lấn vạch',
    evidenceUrl: null,
    sanctionDecisionNumber: null,
    signerName: null,
    signerTitle: null,
    sanctionedAt: null,
    recentViolationCount90Days: 1,
    aiSuggestion: null,
    bienBanSo: '0815/BB-VPHC-2026',
    preparedLocation: null,
    witnessName: null,
    witnessRole: null,
    witnessOccupation: null,
    witnessAddress: null,
    containmentMeasures: null,
    violatorFullName: null,
    violatorDateOfBirth: null,
    violatorGender: null,
    violatorNationality: null,
    violatorIdNumber: null,
    violatorIdIssuedDate: null,
    violatorIdIssuedPlace: null,
    violatorAddress: null,
    explanationRequired: false,
    explanationMethod: null,
    explanationDeadlineAt: null,
    explanationReceivedAt: null,
    explanationContent: null,
    deliveredAt: null,
    deliveredToName: null,
    deliveryRefused: false,
    deliveryRefusalReason: null,
    complianceFlag: {
      violationThreshold: null,
      sanctionedViolationCount: 0,
      violationThresholdReached: false,
      unpaidPenaltyGraceDays: null,
      hasOverduePenalty: false,
      overduePenaltyDays: null,
    },
    exhibits: [],
    ...over,
  };
}

const toast = () => useToastStore.getState().message;
const ISSUE = 'Ban hành Quyết định (Bước 2)';

function setup(schedules: PenaltyScheduleItem[] = SCHEDULES) {
  vi.spyOn(complianceApi, 'listPenaltySchedules').mockResolvedValue(schedules);
  vi.spyOn(wardApi, 'me').mockResolvedValue({
    sanctionAuthorityTitle: 'Chủ tịch UBND phường',
  } as never);
  return vi.spyOn(complianceApi, 'sanctionViolation').mockResolvedValue(violation() as never);
}

function renderDecision(recorded: WardViolationDetail) {
  return render(
    <MemoryRouter initialEntries={['/ward/patrol', '/ward/patrol/violations/77']} initialIndex={1}>
      <Routes>
        <Route path="/ward/patrol" element={<div>patrol home</div>} />
        <Route
          path="/ward/patrol/violations/77"
          element={<RecordViolationScreen recorded={recorded} />}
        />
      </Routes>
    </MemoryRouter>,
  );
}

async function decisionNumber(user: ReturnType<typeof userEvent.setup>) {
  await screen.findByText('Chủ tịch UBND phường');
  await user.type(screen.getByLabelText('Số Quyết định xử phạt hành chính *'), '12/QĐ-XPHC');
}

describe('sanction form helpers', () => {
  it('takes a suspension of whole months inside the frame only', () => {
    expect(parseSuspensionMonths('1')).toBe(1);
    expect(parseSuspensionMonths('24')).toBe(24);
    expect(parseSuspensionMonths('0')).toBeNull();
    expect(parseSuspensionMonths('25')).toBeNull();
    expect(parseSuspensionMonths('')).toBeNull();
    expect(parseSuspensionMonths('2', { min: 3, max: 9 })).toBeNull();
    expect(parseSuspensionMonths('9', { min: 3, max: 9 })).toBe(9);
  });

  it('reads the frame of a rate row, its middle rounded down', () => {
    expect(suspensionFrame(SCHEDULES[0])).toEqual({ min: 3, max: 9, middle: 6 });
    expect(suspensionFrame({ permitSuspensionMinMonths: 1, permitSuspensionMaxMonths: 2 })).toEqual(
      { min: 1, max: 2, middle: 1 },
    );
    expect(suspensionFrame(FINE_ONLY[0])).toBeNull();
    expect(suspensionFrame(undefined)).toBeNull();
  });

  it('turns a filled exhibit row into what the API takes, or says what is missing', () => {
    const row = { ...EMPTY_EXHIBIT, condition: 'Còn nguyên', holdGround: 'VERIFY' as const };
    expect(exhibitFromDraft({ ...row, description: ' Bàn nhựa ', quantity: '2' })).toEqual({
      description: 'Bàn nhựa',
      quantity: 2,
      unit: 'cái',
      condition: 'Còn nguyên',
      holdGround: 'VERIFY',
      sealed: true,
    });
    expect(
      exhibitFromDraft({ ...row, description: 'Ô', quantity: '1,5', unit: 'm' }),
    ).toMatchObject({
      quantity: 1.5,
    });
    expect(exhibitFromDraft({ ...row, description: '' })).toBe('Nhập tên tang vật.');
    expect(exhibitFromDraft({ ...row, description: 'Bàn', quantity: '0' })).toMatch(/lớn hơn 0/);
    expect(exhibitFromDraft({ ...row, description: 'Bàn', unit: ' ' })).toMatch(/đơn vị/);
    expect(exhibitFromDraft({ ...row, description: 'Bàn', condition: ' ' })).toMatch(/tình trạng/);
    expect(exhibitFromDraft({ ...row, description: 'Bàn', holdGround: '' })).toMatch(/căn cứ/);
    expect(exhibitFromDraft({ ...row, description: 'Bàn', sealed: false })).toMatch(/niêm phong/);
    expect(
      exhibitFromDraft({ ...row, description: 'Bàn', sealed: false, unsealedReason: 'Cồng kềnh' }),
    ).toMatchObject({ sealed: false, unsealedReason: 'Cồng kềnh' });
    // Held after the record: the violator's signature, or a witness's.
    expect(exhibitFromDraft({ ...row, description: 'Bàn', violatorSigned: false }, true)).toMatch(
      /người chứng kiến/,
    );
    expect(
      exhibitFromDraft(
        { ...row, description: 'Bàn', violatorSigned: false, witnessName: 'Bảy' },
        true,
      ),
    ).toMatchObject({ violatorSigned: false, witnessName: 'Bảy' });
    expect(exhibitLine({ description: 'Bàn nhựa', quantity: 2, unit: 'cái' })).toBe(
      '2 cái Bàn nhựa',
    );
  });

  it('warns of a hold with no decision past 24 hours, or past its last day', () => {
    expect(holdWarning(exhibit())).toBeNull();
    expect(holdWarning(exhibit({ holdDecisionNumber: null, holdDecisionOverdue: true }))).toMatch(
      /trả lại ngay/,
    );
    expect(holdWarning(exhibit({ holdExpired: true }))).toMatch(/hết thời hạn/);
    expect(holdWarning(exhibit({ holdDecisionNumber: null }))).toMatch(/24 giờ/);
    expect(holdWarning(exhibit({ status: 'RETURNED', holdExpired: true }))).toBeNull();
  });

  it('caps an extension one or two months from the day held', () => {
    expect(extensionLimit('2026-10-10T02:00:00Z', 1)).toBe('2026-11-10');
    expect(extensionLimit('2026-10-10T02:00:00Z', 2)).toBe('2026-12-10');
    expect(extensionLimit('2027-01-31T02:00:00Z', 1)).toBe('2027-02-28');
  });

  it('knows a warned penalty carries no money', () => {
    expect(isWarning('WARNED')).toBe(true);
    expect(isWarning('UNPAID')).toBe(false);
    expect(isWarning(null)).toBe(false);
  });
});

describe('RecordViolationScreen: sanction forms (live)', { timeout: 20_000 }, () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('issues a warning with its reason, no payment time and no amount', async () => {
    const sanction = setup();
    const user = userEvent.setup();
    renderDecision(violation({ contractId: null }));
    await decisionNumber(user);

    await user.click(screen.getByRole('tab', { name: 'Cảnh cáo' }));
    expect(screen.queryByLabelText('Thời hạn nộp tiền phạt (ngày) *')).not.toBeInTheDocument();
    expect(screen.queryByLabelText('Mức phạt quyết định (không bắt buộc)')).not.toBeInTheDocument();
    // No contract, so no permit to suspend.
    expect(screen.queryByText(/tước quyền sử dụng giấy phép/)).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: ISSUE }));
    expect(toast()).toBe('Nhập lý do áp dụng hình thức cảnh cáo.');
    expect(sanction).not.toHaveBeenCalled();

    await user.type(screen.getByLabelText('Lý do áp dụng cảnh cáo *'), 'Vi phạm lần đầu');
    await user.click(screen.getByRole('button', { name: ISSUE }));
    expect(await screen.findByText('patrol home')).toBeInTheDocument();
    expect(sanction).toHaveBeenCalledWith(
      77,
      1,
      '12/QĐ-XPHC',
      undefined,
      false,
      undefined,
      undefined,
      {
        sanctionForm: 'WARNING',
        warningReason: 'Vi phạm lần đầu',
      },
    );
    expect(toast()).toBe('Đã ban hành Quyết định xử phạt hình thức cảnh cáo');
  });

  it('writes a timed permit suspension and the confiscated exhibits into a fine', async () => {
    const sanction = setup();
    const user = userEvent.setup();
    renderDecision(
      violation({
        exhibits: [
          exhibit(),
          exhibit({ exhibitId: 6, description: 'Ô che nắng', quantity: 1, unit: 'chiếc' }),
        ],
      }),
    );
    await decisionNumber(user);

    await user.click(screen.getByRole('checkbox', { name: /tước quyền sử dụng giấy phép/ }));
    // Điều 25 khoản 2: the term starts at the middle of the 3-9 month frame.
    expect(screen.getByLabelText('Hoặc nhập số tháng')).toHaveValue('6');
    expect(screen.getByRole('radio', { name: '6 tháng (mức trung bình)' })).toBeInTheDocument();

    const typed = screen.getByLabelText('Hoặc nhập số tháng');
    await user.clear(typed);
    await user.type(typed, '12');
    expect(screen.getByText('Thời hạn từ 3 đến 9 tháng.')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: ISSUE }));
    expect(toast()).toBe('Thời hạn tước quyền sử dụng giấy phép từ 3 đến 9 tháng.');

    await user.click(screen.getByRole('radio', { name: '3 tháng' }));
    await user.click(screen.getByRole('button', { name: ISSUE }));
    expect(toast()).toMatch(/mức trung bình \(6 tháng\)/);
    await user.type(screen.getByLabelText('Tình tiết giảm nhẹ/tăng nặng *'), 'Tự nguyện khắc phục');

    await user.click(screen.getByRole('checkbox', { name: /2 cái Bàn nhựa/ }));
    await user.click(screen.getByRole('button', { name: ISSUE }));
    expect(toast()).toBe('Xác nhận vi phạm nghiêm trọng do lỗi cố ý trước khi tịch thu tang vật.');
    expect(sanction).not.toHaveBeenCalled();
    await user.click(screen.getByRole('checkbox', { name: /nghiêm trọng và do lỗi cố ý/ }));

    await user.click(screen.getByRole('button', { name: ISSUE }));
    expect(await screen.findByText('patrol home')).toBeInTheDocument();
    expect(sanction).toHaveBeenCalledWith(77, 1, '12/QĐ-XPHC', undefined, false, undefined, 10, {
      sanctionForm: 'FINE',
      permitSuspensionMonths: 3,
      permitSuspensionReason: 'Tự nguyện khắc phục',
      confiscatedExhibitIds: [5],
      confiscationIntentional: true,
    });
  });

  it('offers only the fine when the decree provides nothing else', async () => {
    setup(FINE_ONLY);
    const user = userEvent.setup();
    renderDecision(violation({ exhibits: [exhibit()] }));
    await decisionNumber(user);

    expect(screen.queryByRole('tab', { name: 'Cảnh cáo' })).not.toBeInTheDocument();
    expect(screen.getByText(/không quy định cảnh cáo/)).toBeInTheDocument();
    expect(
      screen.queryByRole('checkbox', { name: /tước quyền sử dụng giấy phép/ }),
    ).not.toBeInTheDocument();
    expect(screen.queryByRole('checkbox', { name: /2 cái Bàn nhựa/ })).not.toBeInTheDocument();
    expect(screen.getByText(/trả lại toàn bộ tang vật/)).toBeInTheDocument();
  });

  it('opens the warning to a violator aged 14 to under 16', async () => {
    const sanction = setup(FINE_ONLY);
    const user = userEvent.setup();
    renderDecision(violation({ contractId: null, violatorIsMinorForWarning: true }));
    await decisionNumber(user);

    expect(screen.getByText(/từ đủ 14 đến dưới 16 tuổi/)).toBeInTheDocument();
    await user.click(screen.getByRole('tab', { name: 'Cảnh cáo' }));
    await user.type(screen.getByLabelText('Lý do áp dụng cảnh cáo *'), 'Người chưa thành niên');
    await user.click(screen.getByRole('button', { name: ISSUE }));
    await waitFor(() =>
      expect(sanction).toHaveBeenCalledWith(
        77,
        1,
        '12/QĐ-XPHC',
        undefined,
        false,
        undefined,
        undefined,
        expect.objectContaining({ sanctionForm: 'WARNING' }),
      ),
    );
  });

  it('decides a hold, extends it, and keeps an undecided exhibit out of confiscation', async () => {
    setup();
    const undecided = exhibit({
      exhibitId: 6,
      description: 'Ô che nắng',
      quantity: 1,
      unit: 'chiếc',
      holdDecisionNumber: null,
      heldWithRecord: false,
      violatorSigned: false,
      witnessName: 'Bảy',
    });
    const decide = vi
      .spyOn(complianceApi, 'decideExhibitHold')
      .mockResolvedValue(
        violation({ exhibits: [exhibit(), { ...undecided, holdDecisionNumber: '02/QĐ-TGTV' }] }),
      );
    const extend = vi
      .spyOn(complianceApi, 'extendExhibitHold')
      .mockResolvedValue(
        violation({ exhibits: [exhibit({ holdUntil: '2026-11-10' }), undecided] }),
      );
    const download = vi
      .spyOn(complianceApi, 'downloadExhibitHoldDocument')
      .mockResolvedValue(new Blob(['x']));
    URL.createObjectURL = vi.fn(() => 'blob:x');
    URL.revokeObjectURL = vi.fn();
    const user = userEvent.setup();
    renderDecision(violation({ exhibits: [exhibit(), undecided] }));
    await decisionNumber(user);

    expect(screen.getByRole('checkbox', { name: /1 chiếc Ô che nắng/ })).toBeDisabled();
    expect(screen.getByText(/Chờ quyết định tạm giữ/)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Tải biên bản tạm giữ' }));
    await waitFor(() => expect(download).toHaveBeenCalledWith(77, 6));

    await user.click(screen.getByRole('button', { name: 'Ra quyết định tạm giữ' }));
    await user.type(screen.getByLabelText('Số quyết định tạm giữ *'), '02/QĐ-TGTV');
    await user.click(screen.getByRole('button', { name: 'Xác nhận quyết định tạm giữ' }));
    await waitFor(() => expect(decide).toHaveBeenCalledWith(77, '02/QĐ-TGTV', [6]));

    const [first] = screen.getAllByRole('button', { name: 'Kéo dài thời hạn tạm giữ' });
    await user.click(first!);
    await user.type(screen.getByLabelText('Tạm giữ đến hết ngày *'), '2026-11-10');
    await user.type(screen.getByLabelText('Số quyết định kéo dài *'), '03/QĐ-KDTG');
    await user.type(screen.getByLabelText('Lý do kéo dài *'), 'Chờ xác minh nguồn gốc');
    await user.click(screen.getByRole('button', { name: 'Xác nhận kéo dài' }));
    await waitFor(() =>
      expect(extend).toHaveBeenCalledWith(77, {
        exhibitIds: [5],
        ground: 'EXPLANATION_OR_VERIFICATION',
        until: '2026-11-10',
        decisionNumber: '03/QĐ-KDTG',
        reason: 'Chờ xác minh nguồn gốc',
      }),
    );
  });

  it('flags a hold past 24 hours with no decision as one to give back', async () => {
    setup();
    renderDecision(
      violation({ exhibits: [exhibit({ holdDecisionNumber: null, holdDecisionOverdue: true })] }),
    );
    expect(await screen.findByText(/Quá 24 giờ chưa có quyết định tạm giữ/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Ra quyết định tạm giữ' })).not.toBeInTheDocument();
  });

  it('holds one more exhibit and gives one back with its reason before the decision', async () => {
    setup();
    const held = violation({ exhibits: [exhibit()] });
    const add = vi.spyOn(complianceApi, 'addExhibit').mockResolvedValue(
      violation({
        exhibits: [
          exhibit(),
          exhibit({ exhibitId: 6, description: 'Xe đẩy', quantity: 1, unit: 'chiếc' }),
        ],
      }),
    );
    const giveBack = vi.spyOn(complianceApi, 'returnExhibit').mockResolvedValue(
      violation({
        exhibits: [
          exhibit({ status: 'RETURNED', resolutionNote: 'Giữ nhầm' }),
          exhibit({ exhibitId: 6, description: 'Xe đẩy', quantity: 1, unit: 'chiếc' }),
        ],
      }),
    );
    const user = userEvent.setup();
    renderDecision(held);
    await screen.findByText('Chủ tịch UBND phường');

    await user.click(screen.getByRole('button', { name: 'Tạm giữ thêm tang vật' }));
    await user.click(screen.getByRole('button', { name: 'Ghi nhận tạm giữ' }));
    expect(screen.getByRole('alert')).toHaveTextContent('Nhập tên tang vật.');
    expect(add).not.toHaveBeenCalled();

    await user.type(screen.getByLabelText('Tên tang vật, phương tiện'), 'Xe đẩy');
    const unit = screen.getByLabelText('Đơn vị tính');
    await user.clear(unit);
    await user.type(unit, 'chiếc');
    await user.click(screen.getByRole('button', { name: 'Ghi nhận tạm giữ' }));
    expect(screen.getByRole('alert')).toHaveTextContent('Ghi tình trạng');
    await user.type(screen.getByLabelText('Tình trạng khi tạm giữ'), 'Móp góc');
    await user.click(screen.getByRole('radio', { name: /ngăn chặn ngay/ }));
    await user.click(screen.getByRole('checkbox', { name: 'Người vi phạm ký biên bản tạm giữ' }));
    await user.click(screen.getByRole('button', { name: 'Ghi nhận tạm giữ' }));
    expect(screen.getByRole('alert')).toHaveTextContent('người chứng kiến');
    await user.type(screen.getByLabelText('Người chứng kiến ký thay'), 'Trần Văn Bảy');
    await user.click(screen.getByRole('button', { name: 'Ghi nhận tạm giữ' }));
    await waitFor(() =>
      expect(add).toHaveBeenCalledWith(77, {
        description: 'Xe đẩy',
        quantity: 1,
        unit: 'chiếc',
        condition: 'Móp góc',
        holdGround: 'PREVENT',
        sealed: true,
        violatorSigned: false,
        witnessName: 'Trần Văn Bảy',
      }),
    );
    expect(await screen.findByRole('checkbox', { name: /1 chiếc Xe đẩy/ })).toBeInTheDocument();

    const [first] = screen.getAllByRole('button', { name: 'Trả lại trước khi ra quyết định' });
    await user.click(first!);
    await user.type(screen.getByLabelText('Lý do trả lại *'), 'Giữ nhầm');
    await user.click(screen.getByRole('button', { name: 'Xác nhận trả lại' }));
    await waitFor(() => expect(giveBack).toHaveBeenCalledWith(77, 5, 'Giữ nhầm'));
    // A returned exhibit leaves the decision's confiscation choice.
    await waitFor(() =>
      expect(screen.queryByRole('checkbox', { name: /2 cái Bàn nhựa/ })).not.toBeInTheDocument(),
    );
    expect(screen.getByText('ĐÃ TRẢ LẠI')).toBeInTheDocument();
  });

  it('sends the exhibits held at the scene with the record', async () => {
    vi.spyOn(complianceApi, 'listPenaltySchedules').mockResolvedValue(SCHEDULES);
    vi.spyOn(wardApi, 'me').mockResolvedValue({ sanctionAuthorityTitle: null } as never);
    vi.spyOn(complianceApi, 'searchViolationTargets').mockResolvedValue({
      items: [
        {
          vendorId: 11,
          ownerName: 'Trần Thị Lan',
          phone: '0905000101',
          storeNames: ['Bánh mì Cô Lan'],
          slots: [],
        },
      ],
      total: 1,
    });
    const record = vi
      .spyOn(complianceApi, 'recordViolation')
      .mockResolvedValue(violation({ exhibits: [exhibit()] }));
    const user = userEvent.setup();
    render(
      <MemoryRouter>
        <RecordViolationScreen />
      </MemoryRouter>,
    );

    await user.click(await screen.findByRole('radio', { name: 'Bánh mì Cô Lan (Trần Thị Lan)' }));
    const [behaviour] = await screen.findAllByRole('radio', { name: /Sử dụng trái phép vỉa hè/ });
    await user.click(behaviour!);
    await user.type(screen.getByLabelText('Mô tả chi tiết vi phạm tại hiện trường'), 'Lấn vạch');
    await user.click(screen.getByRole('checkbox', { name: /Tạm giữ tang vật, phương tiện/ }));
    const row = screen.getByRole('group', { name: 'Tang vật 1' });
    await user.type(within(row).getByLabelText('Tên tang vật, phương tiện'), 'Bàn nhựa');
    const quantity = within(row).getByLabelText('Số lượng');
    await user.clear(quantity);
    await user.type(quantity, '2');
    await user.type(within(row).getByLabelText('Tình trạng khi tạm giữ'), 'Còn nguyên');
    await user.click(within(row).getByRole('radio', { name: /xác minh tình tiết/ }));

    await user.click(screen.getByRole('button', { name: 'Lập biên bản vi phạm (Bước 1)' }));
    await screen.findByText('Đã lập biên bản vi phạm #77');
    expect(record).toHaveBeenCalledWith(
      expect.objectContaining({
        exhibits: [
          {
            description: 'Bàn nhựa',
            quantity: 2,
            unit: 'cái',
            condition: 'Còn nguyên',
            holdGround: 'VERIFY',
            sealed: true,
          },
        ],
      }),
    );
  });

  it('shows a decided warning, its reason and the suspension it ordered', async () => {
    setup();
    renderDecision(
      violation({
        status: 'WARNED',
        penaltyAmount: 0,
        sanctionDecisionNumber: '12/QĐ-XPHC',
        sanctionForm: 'WARNING',
        warningReason: 'Vi phạm lần đầu',
        permitSuspensionMonths: 3,
        permitSuspendedUntil: '2027-01-09',
        exhibits: [
          exhibit({
            status: 'CONFISCATED',
            resolutionNote: 'Theo Quyết định xử phạt số 12/QĐ-XPHC.',
          }),
        ],
      }),
    );

    expect(await screen.findByText('Vi phạm lần đầu')).toBeInTheDocument();
    expect(screen.getAllByText('Cảnh cáo').length).toBeGreaterThan(0);
    expect(screen.getByText(/3 tháng, đến hết ngày 9\/1\/2027/)).toBeInTheDocument();
    expect(screen.getByText('ĐÃ TỊCH THU')).toBeInTheDocument();
    expect(screen.queryByLabelText('Số Quyết định xử phạt hành chính *')).not.toBeInTheDocument();
  });
});

describe('PermitActionScreen: a suspension with a term (live)', { timeout: 20_000 }, () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  function renderPermit(query = '') {
    return render(
      <MemoryRouter
        initialEntries={['/ward/patrol', `/ward/patrol/permits/128/action${query}`]}
        initialIndex={1}
      >
        <Routes>
          <Route path="/ward/patrol" element={<div>patrol</div>} />
          <Route path="/ward/patrol/permits/:permitId/action" element={<PermitActionScreen />} />
          <Route path="/ward/revocations/new" element={<RevocationTarget />} />
        </Routes>
      </MemoryRouter>,
    );
  }

  function RevocationTarget() {
    const [params] = useSearchParams();
    return <div>revocation-notice {params.get('permitId')}</div>;
  }

  it('suspends for the months picked, and says so', async () => {
    const action = vi.spyOn(complianceApi, 'permitAction').mockResolvedValue(undefined as never);
    const user = userEvent.setup();
    renderPermit();

    await user.click(screen.getByRole('radio', { name: '6 tháng' }));
    await user.type(screen.getByLabelText(/Lý do xử lý/), 'Tái phạm lần 2');
    await user.click(screen.getByRole('button', { name: 'Xác nhận xử lý' }));

    expect(action).toHaveBeenCalledWith(128, 'SUSPEND', 'Tái phạm lần 2', 6);
    expect(await screen.findByText('patrol')).toBeInTheDocument();
    expect(toast()).toBe('Đã tạm đình chỉ giấy phép sử dụng hè phố trong 6 tháng');
  });

  it('keeps an open-ended suspension, and blocks a term past 24 months', async () => {
    const action = vi.spyOn(complianceApi, 'permitAction').mockResolvedValue(undefined as never);
    const user = userEvent.setup();
    renderPermit();

    await user.type(screen.getByLabelText(/Lý do xử lý/), 'Tái phạm lần 2');
    await user.type(screen.getByLabelText('Hoặc nhập số tháng'), '36');
    expect(screen.getByRole('button', { name: 'Xác nhận xử lý' })).toBeDisabled();

    await user.click(screen.getByRole('radio', { name: 'Không ghi thời hạn' }));
    await user.click(screen.getByRole('button', { name: 'Xác nhận xử lý' }));
    expect(action).toHaveBeenCalledWith(128, 'SUSPEND', 'Tái phạm lần 2', undefined);
  });

  it('offers no one-click revocation: it opens the two-step revocation instead', async () => {
    const user = userEvent.setup();
    renderPermit();
    expect(screen.queryByRole('radio', { name: /Thu hồi/ })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Mở thủ tục thu hồi' }));
    expect(await screen.findByText('revocation-notice 128')).toBeInTheDocument();
  });
});
