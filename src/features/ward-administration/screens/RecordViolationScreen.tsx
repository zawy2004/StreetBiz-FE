import { useEffect, useId, useMemo, useRef, useState, type ReactNode } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';

import { Button, Icon } from '@/components/common';
import { FormGrid, HelpTip, SegmentedControl, SelectField, TextField } from '@/components/forms';
import { AppHeader, Screen, StickyActions } from '@/components/layout';
import { showToast } from '@/components/feedback';
import { VERDICT_TONES } from '@/components/illustrations';
import { wardVendorReportsApi } from '@/core/api/ai-api';
import { vendorRegistrationApi } from '@/core/api/vendor-registration-api';
import { errorMessage } from '@/core/api';
import { EvidencePreview } from '@/features/business-registrations/components/EvidencePreview';
import { isLiveApi } from '@/core/config/env';
import { useMockDb } from '@/mocks/db';
import { AiSuggestionCard } from '../components/AiSuggestionCard';
import {
  complianceApi,
  violationTypeLabels,
  wardApi,
  type PenaltyScheduleItem,
  type SanctionForm,
  type ViolationExhibit,
  type ViolationExhibitInput,
  type WardViolationDetail,
} from '../ward-api';
import { hhmm, vnDateOf, wardConfigApi } from '../ward-config-api';
import { MoneyInput } from '../components/ConfigFields';
import {
  CaseFact,
  CaseRail,
  CaseStrip,
  PenaltyPlacard,
  RecordChecklist,
  SlotPlate,
  StepSpine,
  ThresholdGauge,
  type ChecklistItem,
} from '../components/ops/violation/CaseRail';
import type { Choice } from '../components/ops/violation/ChoiceList';
import { EvidenceFrame, type EvidenceStatus } from '../components/ops/violation/EvidenceFrame';
import {
  DeliveryPanel,
  EarlySanctionBlock,
  ExplanationPanel,
  Outcome,
  RevocationAdvisory,
  SanctionAmount,
  SignerBlock,
} from '../components/ops/violation/FollowUpPanels';
import {
  ConfiscationChoice,
  ExhibitDraftList,
  ExhibitList,
  HeldExhibitsPanel,
  SuspensionTermField,
  Tick,
  type ExtendHoldInput,
} from '../components/ops/violation/SanctionFormParts';
import {
  EMPTY_EXHIBIT,
  exhibitFromDraft,
  parseSuspensionMonths,
  suspensionFrame,
  type ExhibitDraft,
} from '../components/ops/violation/sanction-form-utils';
import { VendorPicker } from '../components/ops/violation/VendorPicker';
import {
  ViolationTargetPicker,
  type PickedTarget,
} from '../components/ops/violation/ViolationTargetPicker';
import { SheetSection, ViolationSheet } from '../components/ops/violation/ViolationSheet';
import { EvidenceChain, ViolationBasisFields } from '../components/ops/violation/ViolationBasis';
import { basisProblem } from '../components/ops/violation/violation-basis';
import { saveFile } from '@/core/utils/save-file';
import { nowVnLocal, vnLocalToIso } from '@/features/sanction-complaints/sanction-view';
import { ViolationTypePicker } from '../components/ops/violation/ViolationTypePicker';
import { daysUntil, parseFineBracket } from '../components/ops/violation/violation-utils';
import { violationDescriptionFromReport } from '../vendor-report-view';

/** Where a record stands once a decision exists (the penalty's own status). */
const DECIDED_LABELS: Record<string, string> = {
  UNPAID: 'Đã ra quyết định, chưa nộp phạt',
  PAID: 'Đã nộp phạt',
  WARNED: 'Đã cảnh cáo, không phạt tiền',
  WAIVED: 'Đã miễn phạt',
  CANCELLED: 'Quyết định đã huỷ',
};

const PENDING = VERDICT_TONES.pending;
const NEUTRAL = VERDICT_TONES.neutral;

/**
 * WARD-12 two-step violation handling, drawn as a numbered paper record (Mẫu 01)
 * with the case file beside it. Step 1 records the violation (PENDING_SANCTION);
 * step 2 is the sanction decision, signed only by an account with sanction
 * authority. AI text is advisory and labelled; nothing here fines on its own.
 */
export function RecordViolationScreen({
  recorded,
}: {
  /** A record made earlier and opened again (from a notification): the screen starts at step 2. */
  recorded?: WardViolationDetail;
}) {
  const [searchParams] = useSearchParams();
  const paramContractId = searchParams.get('contractId') ?? undefined;
  const paramSlotId = searchParams.get('slotId') ?? undefined;
  const paramVendorId = searchParams.get('vendorId') ?? undefined;
  // WARD-19: raised from a citizen report. The server closes that report as VIOLATION_RECORDED in
  // the same transaction as this record; the officer still decides every field below.
  const sourceReportId = searchParams.get('sourceReportId') ?? undefined;
  // The officer's own QR scan at the slot this record is raised from (Điều 58): the patrol result
  // passes it; a record from a report needs it or a written verification (Điều 59).
  const scanId = searchParams.get('scanId') ?? undefined;
  const [occurredAt, setOccurredAt] = useState('');
  const [verificationNote, setVerificationNote] = useState('');

  const navigate = useNavigate();
  const vendors = useMockDb((s) => s.vendors);
  const recordViolationMock = useMockDb((s) => s.recordViolation);
  const mockSourceReport = useMockDb((s) =>
    sourceReportId ? s.reports.find((r) => r.id === sourceReportId) : undefined,
  );
  const resolveMockReport = useMockDb((s) => s.resolveReport);
  // Demo mode only: the slot plate for the case file, read from the mock store already in memory.
  const mockSlots = useMockDb((s) => s.slots);

  // Live mode: who the record is against comes from the server-side search
  // (ViolationTargetPicker), so it always carries a real vendor_id -- and, when the officer picks
  // the slot, that slot's contract. Nothing is chosen for them: an empty pick blocks the record.
  const [picked, setPicked] = useState<PickedTarget | null>(null);
  const pickedHousehold = picked?.kind === 'household' ? picked : null;
  // Demo mode only: the mock store's vendors, picked from a plain list.
  const [mockVendorId, setMockVendorId] = useState('');

  // Form State. A permit check or a citizen report fixes the vendor (and slot) in the URL; a
  // picked slot names its own contract and slot, which the server checks against each other.
  const vendorId =
    paramVendorId ??
    (isLiveApi ? (pickedHousehold ? String(pickedHousehold.vendorId) : '') : mockVendorId);
  const slotId = pickedHousehold?.slot ? String(pickedHousehold.slot.slotId) : (paramSlotId ?? '');
  const contractId = pickedHousehold?.slot
    ? String(pickedHousehold.slot.contractId)
    : (paramContractId ?? '');
  // Live: nothing is chosen until the officer picks a behaviour. Pre-selecting the first schedule
  // row (often one without a legal basis) showed a red "Thiếu căn cứ pháp lý" before any choice.
  const [typeCode, setTypeCode] = useState(isLiveApi ? '' : 'UNAUTHORIZED_BUSINESS_USE');
  const [description, setDescription] = useState('');
  const [photoUri, setPhotoUri] = useState<string>();
  const [photoFileUrl, setPhotoFileUrl] = useState<string>();
  const [photoUploading, setPhotoUploading] = useState(false);
  const [loading, setLoading] = useState(false);
  // The violation type the report suggests (rule-based from its type, not AI); applied once.
  const [preferredType, setPreferredType] = useState<string | null>(null);
  const preferenceApplied = useRef(false);

  // Fill the record from the report once: its words and price evidence as the description, its
  // photo as the evidence (already a server file), its suggested violation type.
  useEffect(() => {
    if (!sourceReportId) return;
    if (!isLiveApi) {
      if (!mockSourceReport) return;
      setDescription(
        (current) =>
          current ||
          violationDescriptionFromReport({
            reportId: mockSourceReport.id,
            reason: mockSourceReport.reason,
          }),
      );
      if (mockSourceReport.photoUri) setPhotoUri((current) => current ?? mockSourceReport.photoUri);
      return;
    }
    const id = Number(sourceReportId);
    if (!Number.isSafeInteger(id) || id <= 0) return;
    let cancelled = false;
    let preview: string | undefined;
    wardVendorReportsApi
      .get(id)
      .then(async (report) => {
        if (cancelled) return;
        setDescription((current) => current || violationDescriptionFromReport(report));
        if (report.suggestedViolationType) setPreferredType(report.suggestedViolationType);
        if (report.evidenceUrl) {
          setPhotoFileUrl((current) => current ?? report.evidenceUrl!);
          const blob = await vendorRegistrationApi.downloadEvidenceFile(report.evidenceUrl);
          if (cancelled) return;
          preview = URL.createObjectURL(blob);
          setPhotoUri((current) => current ?? preview);
        }
      })
      .catch(() => {
        if (!cancelled) showToast('Không tải được phản ánh để điền sẵn biên bản.');
      });
    return () => {
      cancelled = true;
      if (preview) URL.revokeObjectURL(preview);
    };
  }, [sourceReportId, mockSourceReport]);

  // Mẫu số 01 (Nghị định 118/2021/NĐ-CP): witness / ward-representative block, required only
  // when the violator cannot or will not sign -- both fields stay empty in the normal case.
  const [witnessName, setWitnessName] = useState('');
  const [witnessRole, setWitnessRole] = useState<'WITNESS' | 'WARD_REPRESENTATIVE'>('WITNESS');
  const [witnessOccupation, setWitnessOccupation] = useState('');
  const [witnessAddress, setWitnessAddress] = useState('');
  const [containmentMeasures, setContainmentMeasures] = useState('');
  // Mục 4 and 5 are needed only in some cases, so each opens from one line instead of always
  // showing empty fields; switching one off clears what was typed, so nothing hidden is sent.
  const [witnessNeeded, setWitnessNeeded] = useState(false);
  const [containmentNeeded, setContainmentNeeded] = useState(false);
  // Tang vật, phương tiện held at the scene (mục 9 of Mẫu 01); switched off = none sent.
  const [exhibitsHeld, setExhibitsHeld] = useState(false);
  const [exhibitDrafts, setExhibitDrafts] = useState<ExhibitDraft[]>([]);
  // Điều 61 Luật XLVPHC: the violator's right to giải trình before a sanction may issue.
  const [explanationRequired, setExplanationRequired] = useState(false);
  const [explanationMethod, setExplanationMethod] = useState<'DIRECT' | 'WRITTEN'>('WRITTEN');

  // Live penalty schedules from DB
  const [schedules, setSchedules] = useState<PenaltyScheduleItem[]>([]);
  const [createdViolation, setCreatedViolation] = useState<WardViolationDetail | null>(
    recorded ?? null,
  );
  const decided = createdViolation !== null && createdViolation.status !== 'PENDING_SANCTION';

  // BR-41: decision support only -- a reference note shown when the officer picks "Ngoài giờ".
  // The system never reads the clock itself and never blocks recording the violation; the officer
  // still decides based on what they saw on site.
  const [zoneHoursText, setZoneHoursText] = useState<string | null>(null);
  // Display only: the slot's code and zone from the same slot-grid answer, for the slot plate.
  const [slotPlate, setSlotPlate] = useState<{ slotCode: string; zoneName: string } | null>(null);
  useEffect(() => {
    setSlotPlate(null);
    setZoneHoursText(null);
    if (!isLiveApi || !slotId) return;
    // The officer may switch slots before the answer arrives: keep only the latest one.
    let cancelled = false;
    Promise.all([wardConfigApi.slotGrid(), wardConfigApi.listZones()])
      .then(([grid, zones]) => {
        if (cancelled) return;
        const slot = grid.slots.find((s) => s.slotId === Number(slotId));
        if (slot) setSlotPlate({ slotCode: slot.slotCode, zoneName: slot.zoneName });
        const zone = slot && zones.find((z) => z.zoneId === slot.zoneId);
        if (!zone) return;
        setZoneHoursText(
          zone.availableFrom
            ? `${hhmm(zone.availableFrom)} – ${hhmm(zone.availableTo)}${zone.isOvernight ? ' (qua đêm)' : ''}`
            : 'không giới hạn khung giờ',
        );
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [slotId]);

  // Step 2: Sanction Form State (WARD-13 authority split: the patrolling officer above does
  // not have sanction authority -- only the Chairman/Vice-Chairman or a written delegate does).
  // The signer is never typed here: the server takes it from the logged-in officer's own
  // account (UserAccounts.sanction_authority_title). This just shows what that account has.
  const [decisionNumber, setDecisionNumber] = useState('');
  const [sanctionScheduleId, setSanctionScheduleId] = useState<number | null>(null);
  const [sanctionAuthorityTitle, setSanctionAuthorityTitle] = useState<string | null | undefined>(
    undefined,
  );
  const [sanctionNotes, setSanctionNotes] = useState('');
  // Điều 73 Luật XLVPHC: the decision is carried out within 10 days, or the longer time it gives.
  const [paymentDays, setPaymentDays] = useState('10');
  // The officer may move the fine inside the legal bracket of the chosen rate (Điều 23 khoản 4
  // Luật XLVPHC) -- the amount is the configured rate unless they do, and then with a reason.
  const [fineOverride, setFineOverride] = useState<number | null>(null);
  const [fineReason, setFineReason] = useState('');
  // Điều 21 Luật XLVPHC: the main sanction is a warning or a fine; the extra ones are tước
  // quyền sử dụng giấy phép (Điều 25) and confiscating held exhibits (Điều 26) -- each only where
  // the chosen rate row says the decree provides it.
  const [sanctionForm, setSanctionForm] = useState<SanctionForm>('FINE');
  const [warningReason, setWarningReason] = useState('');
  const [suspendPermit, setSuspendPermit] = useState(false);
  const [suspensionMonths, setSuspensionMonths] = useState('');
  const [suspensionReason, setSuspensionReason] = useState('');
  const [confiscatedIds, setConfiscatedIds] = useState<number[]>([]);
  const [confiscationIntentional, setConfiscationIntentional] = useState(false);
  const isWarning = sanctionForm === 'WARNING';

  useEffect(() => {
    if (!isLiveApi) return;
    wardApi
      .me()
      .then((profile) => setSanctionAuthorityTitle(profile.sanctionAuthorityTitle))
      .catch(() => setSanctionAuthorityTitle(null));
  }, []);
  const [sanctioning, setSanctioning] = useState(false);
  // Set from the backend's "explanation_window_open" refusal -- Điều 61 Luật XLVPHC gives the
  // violator that window before a decision may issue; the officer can explicitly override it.
  const [explanationBlockedMessage, setExplanationBlockedMessage] = useState<string | null>(null);
  const [acknowledgeEarlySanction, setAcknowledgeEarlySanction] = useState(false);

  // Post-record giải trình / handover actions (WARD-12).
  const [explanationContent, setExplanationContent] = useState('');
  const [submittingExplanation, setSubmittingExplanation] = useState(false);
  const [deliveredToName, setDeliveredToName] = useState('');
  const [deliveryRefusalReason, setDeliveryRefusalReason] = useState('');
  const [submittingDelivery, setSubmittingDelivery] = useState(false);
  const [downloadingDocument, setDownloadingDocument] = useState(false);
  const [downloadingDecision, setDownloadingDecision] = useState(false);

  // Display only: "Áp dụng khung này" briefly rings the frame it filled in (nothing is sent).
  const [flashSanction, setFlashSanction] = useState(false);
  useEffect(() => {
    if (!flashSanction) return;
    const timer = window.setTimeout(() => setFlashSanction(false), 900);
    return () => window.clearTimeout(timer);
  }, [flashSanction]);

  const downloadDocument = async () => {
    if (!createdViolation) return;
    setDownloadingDocument(true);
    try {
      const blob = await complianceApi.downloadViolationDocument(createdViolation.violationId);
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `BienBan_${(createdViolation.bienBanSo ?? createdViolation.violationId).toString().replace('/', '-')}.docx`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Lỗi tải biên bản');
    } finally {
      setDownloadingDocument(false);
    }
  };

  const downloadDecision = async () => {
    if (!createdViolation) return;
    setDownloadingDecision(true);
    try {
      const blob = await complianceApi.downloadPenaltyDecisionDocument(
        createdViolation.violationId,
      );
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `QD_XuPhat_${createdViolation.violationId}.docx`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Lỗi tải quyết định xử phạt');
    } finally {
      setDownloadingDecision(false);
    }
  };

  useEffect(() => {
    if (!isLiveApi) return;
    // A record opened again is decided on the rates of its own day, not today's.
    complianceApi
      .listPenaltySchedules(recorded ? vnDateOf(recorded.recordedAt) : undefined)
      .then((data) => {
        setSchedules(data);
        if (!recorded) return;
        const own = data.find((s) => s.violationType === recorded.violationType && s.legalBasis);
        setSanctionScheduleId((current) => current ?? own?.scheduleId ?? null);
      })
      .catch((err) => console.warn('Could not load penalty schedules:', err));
  }, [recorded]);

  useEffect(() => {
    if (!preferredType || preferenceApplied.current) return;
    if (!schedules.some((s) => s.violationType === preferredType)) return;
    preferenceApplied.current = true;
    setTypeCode(preferredType);
  }, [preferredType, schedules]);

  const selectedSchedule = schedules.find((s) => s.violationType === typeCode);
  const sanctionOptions = createdViolation
    ? schedules.filter((s) => s.violationType === createdViolation.violationType)
    : [];

  // Step 1: Record Violation (PENDING_SANCTION)
  const submitRecord = async () => {
    if (!typeCode) {
      showToast('Vui lòng chọn hành vi vi phạm');
      return;
    }
    if (!description.trim()) {
      showToast('Vui lòng nhập mô tả hành vi vi phạm hiện trường');
      return;
    }
    const basis = isLiveApi ? basisProblem({ sourceReportId, scanId, verificationNote }) : null;
    if (basis) {
      showToast(basis);
      return;
    }
    const exhibitInputs: ViolationExhibitInput[] = [];
    if (exhibitsHeld) {
      for (const [index, draft] of exhibitDrafts.entries()) {
        const input = exhibitFromDraft(draft);
        if (typeof input === 'string') {
          showToast(`Tang vật ${index + 1}: ${input}`);
          return;
        }
        exhibitInputs.push(input);
      }
    }

    if (isLiveApi) {
      if (photoUri && !photoFileUrl) {
        showToast('Ảnh hiện trường đang tải lên, vui lòng đợi rồi thử lại.');
        return;
      }
      setLoading(true);
      try {
        const res = await complianceApi.recordViolation({
          contractId: contractId ? Number(contractId) : undefined,
          slotId: slotId ? Number(slotId) : undefined,
          vendorId: vendorId ? Number(vendorId) : undefined,
          violationType: typeCode,
          description: description.trim(),
          // evidenceUrl must be a server file URL the backend/AI can fetch -- never the
          // browser-local blob: URL from PhotoPicker's preview (photoUri).
          evidenceUrl: photoFileUrl,
          witnessName: witnessName.trim() || undefined,
          witnessRole: witnessName.trim() ? witnessRole : undefined,
          witnessOccupation: witnessOccupation.trim() || undefined,
          witnessAddress: witnessAddress.trim() || undefined,
          containmentMeasures: containmentMeasures.trim() || undefined,
          explanationRequired,
          explanationMethod: explanationRequired ? explanationMethod : undefined,
          sourceReportId: sourceReportId ? Number(sourceReportId) : undefined,
          exhibits: exhibitInputs.length > 0 ? exhibitInputs : undefined,
          occurredAt: occurredAt ? (vnLocalToIso(occurredAt) ?? undefined) : undefined,
          inspectionScanId: scanId ? Number(scanId) : undefined,
          verificationNote:
            !scanId && verificationNote.trim() ? verificationNote.trim() : undefined,
        });
        setCreatedViolation(res);
        // The rate that applies is the one in force on the violation date, for this violation's own type.
        const inForce = await complianceApi.listPenaltySchedules(vnDateOf(res.recordedAt));
        setSchedules(inForce);
        const own = inForce.find((s) => s.violationType === res.violationType && s.legalBasis);
        setSanctionScheduleId(own?.scheduleId ?? null);
        showToast(
          'Đã lập biên bản vi phạm (Bước 1/2). Tiếp tục ra Quyết định xử phạt nếu có thẩm quyền.',
        );
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Lỗi lập biên bản vi phạm');
      } finally {
        setLoading(false);
      }
      return;
    }

    // Mock fallback -- clearly labelled [Mô phỏng], not [AI], and never invents a specific
    // Điều/Khoản beyond the decree name already seeded in PenaltyFeeSchedules.legal_basis.
    const mockViolId = Date.now();
    const mockAiSuggestion = {
      violationType: typeCode,
      penaltyScheduleId: selectedSchedule?.scheduleId ?? null,
      legalBasis: selectedSchedule?.legalBasis ?? 'Nghị định 168/2024/NĐ-CP',
      suggestedPenaltyAmount: selectedSchedule?.penaltyAmount ?? 2500000,
      hanhViViPham: `Hành vi: ${violationTypeLabels[typeCode] || typeCode}.`,
      bienPhapKhacPhuc:
        'Buộc khôi phục lại tình trạng ban đầu, thu dọn vật dụng lấn chiếm trong thời hạn cán bộ ấn định.',
      isAiGenerated: false,
    };

    setCreatedViolation({
      violationId: mockViolId,
      contractId: contractId ? Number(contractId) : null,
      slotId: slotId ? Number(slotId) : null,
      slotCode: 'NVL-022',
      vendorId: vendorId ? Number(vendorId) : null,
      vendorName: vendors.find((v) => v.id === vendorId)?.business_name ?? 'Hộ kinh doanh Bà Năm',
      violationType: typeCode,
      violationTypeName: violationTypeLabels[typeCode] || typeCode,
      status: 'PENDING_SANCTION',
      penaltyAmount: null,
      recordedAt: new Date().toISOString(),
      recordedByName: 'Cán bộ Phạm Văn Sơn',
      description: description.trim(),
      evidenceUrl: photoUri ?? null,
      sanctionDecisionNumber: null,
      signerName: null,
      signerTitle: null,
      sanctionedAt: null,
      recentViolationCount90Days: 1,
      aiSuggestion: mockAiSuggestion,
      bienBanSo: `${String(mockViolId).slice(-4)}/BB-VPHC-${new Date().getFullYear()}`,
      preparedLocation: 'NVL-022 - Khu A',
      witnessName: witnessName.trim() || null,
      witnessRole: witnessName.trim() ? witnessRole : null,
      witnessOccupation: witnessOccupation.trim() || null,
      witnessAddress: witnessAddress.trim() || null,
      containmentMeasures: containmentMeasures.trim() || null,
      violatorFullName: vendors.find((v) => v.id === vendorId)?.business_name ?? null,
      violatorDateOfBirth: null,
      violatorGender: null,
      violatorNationality: null,
      violatorIdNumber: null,
      violatorIdIssuedDate: null,
      violatorIdIssuedPlace: null,
      violatorAddress: null,
      explanationRequired,
      explanationMethod: explanationRequired ? explanationMethod : null,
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
      exhibits: exhibitInputs.map((input, index) =>
        mockExhibit(mockViolId + index + 1, input, true),
      ),
    });

    if (mockAiSuggestion.penaltyScheduleId) {
      setSanctionScheduleId(mockAiSuggestion.penaltyScheduleId);
    }
    if (mockSourceReport) {
      resolveMockReport(mockSourceReport.id, {
        resolution: 'VIOLATION_RECORDED',
        note: `Đã lập biên bản số ${String(mockViolId).slice(-4)}/BB-VPHC-${new Date().getFullYear()}.`,
      });
    }
    setDecisionNumber(`01/QĐ-XPHC-${new Date().getFullYear()}`);
    showToast('Đã lập biên bản vi phạm (Bước 1/2). Tiếp tục ra Quyết định xử phạt.');
  };

  // Step 2: Sanction Decision (SANCTIONED)
  const submitSanction = async () => {
    if (!createdViolation) return;
    if (!decisionNumber.trim()) {
      showToast('Vui lòng nhập số Quyết định xử phạt hành chính');
      return;
    }
    // Never fall back to another schedule: a fine must use this violation type's own rate with a legal basis.
    const schedId = sanctionOptions.find(
      (s) => s.scheduleId === sanctionScheduleId && s.legalBasis,
    )?.scheduleId;
    if (isLiveApi && !schedId) {
      showToast(
        'Vi phạm này chưa có căn cứ pháp lý hoặc mức phạt hiệu lực. Vui lòng cấu hình Bảng phạt trước.',
      );
      return;
    }

    if (isLiveApi && !sanctionAuthorityTitle) {
      showToast(
        'Tài khoản của bạn chưa được giao thẩm quyền ký quyết định xử phạt. Chỉ Chủ tịch, Phó Chủ tịch UBND phường hoặc người được uỷ quyền bằng văn bản mới được ký.',
      );
      return;
    }

    if (isWarning && !warningAllowed) {
      showToast('Điều khoản đã dẫn không quy định hình thức cảnh cáo cho hành vi này.');
      return;
    }
    if (isWarning && !warningReason.trim()) {
      showToast('Nhập lý do áp dụng hình thức cảnh cáo.');
      return;
    }
    const suspending = suspendPermit && frame != null;
    const months = suspending ? parseSuspensionMonths(suspensionMonths, frame) : null;
    if (suspending && months === null) {
      showToast(`Thời hạn tước quyền sử dụng giấy phép từ ${frame.min} đến ${frame.max} tháng.`);
      return;
    }
    if (suspending && months !== frame.middle && !suspensionReason.trim()) {
      showToast(
        `Thời hạn khác mức trung bình (${frame.middle} tháng) phải ghi tình tiết giảm nhẹ hoặc tăng nặng.`,
      );
      return;
    }
    const confiscating = confiscationAllowed ? confiscatedIds : [];
    if (confiscating.length > 0 && !confiscationIntentional) {
      showToast('Xác nhận vi phạm nghiêm trọng do lỗi cố ý trước khi tịch thu tang vật.');
      return;
    }

    // A warning has no money in it, so neither a payment time nor a moved amount applies.
    const dueDays = Number(paymentDays);
    if (!isWarning && (!Number.isInteger(dueDays) || dueDays < 10 || dueDays > 180)) {
      showToast('Thời hạn nộp phạt từ 10 đến 180 ngày.');
      return;
    }

    const moved =
      !isWarning && fineOverride != null && fineOverride !== chosenSanction?.penaltyAmount
        ? fineOverride
        : null;
    if (moved != null) {
      if (fineBracket && (moved < fineBracket.min || moved > fineBracket.max)) {
        showToast(
          `Mức phạt phải nằm trong khung ${fineBracket.min.toLocaleString('vi-VN')} - ${fineBracket.max.toLocaleString('vi-VN')} đ.`,
        );
        return;
      }
      if (!fineReason.trim()) {
        showToast('Nhập lý do khi quyết định mức phạt khác mức đã cấu hình.');
        return;
      }
    }

    setSanctioning(true);
    try {
      if (isLiveApi) {
        // The amount override exists only when the officer moved the fine off the configured rate.
        await complianceApi.sanctionViolation(
          createdViolation.violationId,
          schedId!,
          decisionNumber.trim(),
          sanctionNotes.trim() || undefined,
          acknowledgeEarlySanction,
          moved != null ? { amount: moved, reason: fineReason.trim() } : undefined,
          isWarning ? undefined : dueDays,
          {
            sanctionForm,
            warningReason: isWarning ? warningReason.trim() : undefined,
            permitSuspensionMonths: months ?? undefined,
            permitSuspensionReason:
              months != null && months !== frame?.middle ? suspensionReason.trim() : undefined,
            confiscatedExhibitIds: heldExhibits.length > 0 ? confiscating : undefined,
            confiscationIntentional: confiscating.length > 0 ? true : undefined,
          },
        );
        setExplanationBlockedMessage(null);
      } else {
        // Mock demo
        recordViolationMock(
          {
            vendorId,
            slotId,
            violation_type: typeCode,
            note: description.trim(),
            photoUris: photoUri ? [photoUri] : [],
            reportedBy: 'WARD',
          },
          // The demo store makes no penalty for a zero amount: a warning owes nothing.
          isWarning ? 0 : (selectedSchedule?.penaltyAmount ?? 2500000),
        );
      }
      showToast(
        isWarning
          ? 'Đã ban hành Quyết định xử phạt hình thức cảnh cáo'
          : 'Đã ban hành Quyết định xử phạt hành chính thành công',
      );
      navigate(-1);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Lỗi ban hành quyết định xử phạt';
      // The backend has no separate error code the client can rely on for this case (see
      // GlobalExceptionHandler -- only known generic codes survive to ApiError.code), so this
      // specific wording is how "still within Điều 61's giải trình window" is recognized here.
      if (message.includes('quyền giải trình')) {
        setExplanationBlockedMessage(message);
      } else {
        showToast(message);
      }
    } finally {
      setSanctioning(false);
    }
  };

  const submitExplanation = async () => {
    if (!createdViolation || !explanationContent.trim()) return;
    setSubmittingExplanation(true);
    try {
      const updated = await complianceApi.recordExplanation(
        createdViolation.violationId,
        explanationContent.trim(),
      );
      setCreatedViolation(updated);
      setExplanationBlockedMessage(null);
      showToast('Đã ghi nhận giải trình của người vi phạm');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Lỗi ghi nhận giải trình');
    } finally {
      setSubmittingExplanation(false);
    }
  };

  const submitDelivery = async (refused: boolean) => {
    if (!createdViolation) return;
    if (refused && !deliveryRefusalReason.trim()) {
      showToast('Vui lòng nhập lý do người vi phạm từ chối nhận biên bản');
      return;
    }
    if (!refused && !deliveredToName.trim()) {
      showToast('Vui lòng nhập tên người nhận biên bản');
      return;
    }
    setSubmittingDelivery(true);
    try {
      const updated = await complianceApi.deliverViolation(
        createdViolation.violationId,
        refused ? null : deliveredToName.trim(),
        refused,
        refused ? deliveryRefusalReason.trim() : null,
      );
      setCreatedViolation(updated);
      showToast(refused ? 'Đã ghi nhận việc từ chối nhận biên bản' : 'Đã ghi nhận giao biên bản');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Lỗi ghi nhận giao biên bản');
    } finally {
      setSubmittingDelivery(false);
    }
  };

  // Exhibits held after the record, or given back before the decision (live: the server's answer
  // replaces the record; demo: the record in memory changes).
  const heldExhibits = (createdViolation?.exhibits ?? []).filter((e) => e.status === 'HELD');
  const addExhibit = async (input: ViolationExhibitInput) => {
    if (!createdViolation) return false;
    try {
      if (isLiveApi) {
        setCreatedViolation(await complianceApi.addExhibit(createdViolation.violationId, input));
      } else {
        setCreatedViolation({
          ...createdViolation,
          exhibits: [...(createdViolation.exhibits ?? []), mockExhibit(Date.now(), input)],
        });
      }
      showToast('Đã ghi nhận tạm giữ tang vật');
      return true;
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Lỗi ghi nhận tạm giữ tang vật');
      return false;
    }
  };
  const returnExhibit = async (exhibitId: number, note: string) => {
    if (!createdViolation) return false;
    try {
      if (isLiveApi) {
        setCreatedViolation(
          await complianceApi.returnExhibit(createdViolation.violationId, exhibitId, note),
        );
      } else {
        setCreatedViolation({
          ...createdViolation,
          exhibits: (createdViolation.exhibits ?? []).map((e) =>
            e.exhibitId === exhibitId
              ? {
                  ...e,
                  status: 'RETURNED',
                  resolvedAt: new Date().toISOString(),
                  resolutionNote: note,
                }
              : e,
          ),
        });
      }
      setConfiscatedIds((ids) => ids.filter((id) => id !== exhibitId));
      showToast('Đã trả lại tang vật');
      return true;
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Lỗi trả lại tang vật');
      return false;
    }
  };
  // Điều 125 khoản 2 and 8: the hold decision and its extension, by a sanction authority.
  const decideHold = async (exhibitId: number, number: string) => {
    if (!createdViolation) return false;
    try {
      if (isLiveApi) {
        setCreatedViolation(
          await complianceApi.decideExhibitHold(createdViolation.violationId, number, [exhibitId]),
        );
      } else {
        setCreatedViolation({
          ...createdViolation,
          exhibits: (createdViolation.exhibits ?? []).map((e) =>
            e.exhibitId === exhibitId
              ? { ...e, holdDecisionNumber: number, holdDecidedAt: new Date().toISOString() }
              : e,
          ),
        });
      }
      showToast('Đã ra quyết định tạm giữ');
      return true;
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Lỗi ra quyết định tạm giữ');
      return false;
    }
  };
  const extendHold = async (exhibitId: number, input: ExtendHoldInput) => {
    if (!createdViolation) return false;
    try {
      if (isLiveApi) {
        setCreatedViolation(
          await complianceApi.extendExhibitHold(createdViolation.violationId, {
            exhibitIds: [exhibitId],
            ...input,
          }),
        );
      } else {
        setCreatedViolation({
          ...createdViolation,
          exhibits: (createdViolation.exhibits ?? []).map((e) =>
            e.exhibitId === exhibitId
              ? {
                  ...e,
                  holdUntil: input.until,
                  holdExtensionGround: input.ground,
                  holdExtensionDecisionNumber: input.decisionNumber,
                  holdExtensionReason: input.reason,
                }
              : e,
          ),
        });
      }
      showToast('Đã kéo dài thời hạn tạm giữ');
      return true;
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Lỗi kéo dài thời hạn tạm giữ');
      return false;
    }
  };
  const downloadHoldRecord = async (exhibitId: number) => {
    if (!createdViolation || !isLiveApi) return;
    try {
      const blob = await complianceApi.downloadExhibitHoldDocument(
        createdViolation.violationId,
        exhibitId,
      );
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `BienBanTamGiu_${exhibitId}.docx`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Lỗi tải biên bản tạm giữ');
    }
  };

  /* ------------------------------------------------------------------------
   * Presentation only from here: everything below is derived from state the
   * screen already holds; nothing is fetched, sent or decided.
   * --------------------------------------------------------------------- */
  const ids = {
    vendor: useId(),
    type: useId(),
    scene: useId(),
    witness: useId(),
    containment: useId(),
    explanation: useId(),
    delivery: useId(),
    explanation2: useId(),
    decision: useId(),
    exhibits: useId(),
    evidence: useId(),
  };

  const mockVendorChoices = useMemo<Choice[]>(
    () => vendors.map((v) => ({ value: v.id, label: v.business_name, aside: `(${v.phone})` })),
    [vendors],
  );
  const vendorName = isLiveApi
    ? picked?.kind === 'unregistered'
      ? 'Người vi phạm chưa đăng ký'
      : pickedHousehold?.name
    : mockVendorChoices.find((c) => c.value === vendorId)?.label;

  const mockSlot = !isLiveApi && slotId ? mockSlots.find((s) => s.id === slotId) : undefined;
  const plate = createdViolation?.slotCode
    ? {
        slotCode: createdViolation.slotCode,
        place: slotPlate?.zoneName ?? mockSlot?.street ?? null,
      }
    : pickedHousehold?.slot
      ? { slotCode: pickedHousehold.slot.slotCode, place: pickedHousehold.slot.zoneName }
      : slotPlate
        ? { slotCode: slotPlate.slotCode, place: slotPlate.zoneName }
        : mockSlot
          ? { slotCode: mockSlot.slot_code, place: mockSlot.street }
          : null;

  const photoStatus: EvidenceStatus = !photoUri
    ? 'idle'
    : photoUploading
      ? 'uploading'
      : !isLiveApi
        ? 'local'
        : photoFileUrl
          ? 'saved'
          : 'failed';

  const checklist: ChecklistItem[] = [
    {
      label: 'Hộ kinh doanh vi phạm',
      state: vendorId || picked ? 'done' : 'todo',
      note: vendorName ?? (paramVendorId ? `Mã hộ ${paramVendorId}` : undefined),
    },
    {
      label: 'Hành vi và căn cứ pháp lý',
      state: !typeCode
        ? 'todo'
        : selectedSchedule && !selectedSchedule.legalBasis
          ? 'fail'
          : 'done',
      note:
        selectedSchedule && !selectedSchedule.legalBasis
          ? 'Thiếu căn cứ: chỉ lập được biên bản'
          : undefined,
    },
    {
      label: 'Mô tả hành vi tại hiện trường',
      state: description.trim() ? 'done' : 'todo',
      note: description.trim() ? undefined : 'Cần có trước khi lập biên bản',
    },
    {
      label: 'Ảnh hiện trường',
      state:
        photoStatus === 'idle'
          ? 'todo'
          : photoStatus === 'uploading'
            ? 'busy'
            : photoStatus === 'failed'
              ? 'fail'
              : 'done',
      note:
        photoStatus === 'idle'
          ? 'Nên có ảnh tang vật'
          : photoStatus === 'uploading'
            ? 'Đang tải ảnh lên...'
            : photoStatus === 'failed'
              ? 'Tải lên thất bại. Xoá ảnh rồi chọn lại.'
              : undefined,
    },
    {
      label: 'Người chứng kiến',
      state: witnessName.trim() ? 'done' : 'optional',
      note: witnessName.trim() || 'Chỉ cần khi người vi phạm vắng mặt hoặc không ký',
    },
    {
      label: 'Quyền giải trình',
      state: explanationRequired ? 'done' : 'optional',
      note: explanationRequired
        ? explanationMethod === 'DIRECT'
          ? 'Trực tiếp (2 ngày làm việc)'
          : 'Bằng văn bản (5 ngày làm việc)'
        : 'Không thuộc trường hợp giải trình',
    },
  ];
  const checklistDone = checklist.filter((c) => c.state === 'done').length;

  const step1Placard = selectedSchedule
    ? selectedSchedule.legalBasis
      ? {
          state: 'amount' as const,
          amount: selectedSchedule.penaltyAmount,
          legalBasis: selectedSchedule.legalBasis,
          caption: 'Mức trung bình khung, không nhập tay.',
        }
      : {
          state: 'missing' as const,
          amount: null,
          legalBasis: null,
          caption: 'Lập được biên bản nhưng chưa thể ra quyết định xử phạt tiền.',
        }
    : !typeCode && schedules.length > 0
      ? {
          state: 'unknown' as const,
          amount: null,
          legalBasis: null,
          caption: 'Chọn hành vi vi phạm ở Mục 2 để xem mức phạt và căn cứ.',
        }
      : {
          state: 'unknown' as const,
          amount: null,
          legalBasis: null,
          caption: 'Biểu mức phạt của phường chưa tải được.',
        };

  const chosenSanction = sanctionOptions.find(
    (s) => s.scheduleId === sanctionScheduleId && s.legalBasis,
  );
  // What the decree provides for this behaviour, as the rate row records it (Điều 22, 25, 26).
  // Demo mode has no rate rows with these facts, so everything stays open there.
  const warningAllowed =
    !isLiveApi ||
    Boolean(chosenSanction?.allowsWarning) ||
    Boolean(createdViolation?.violatorIsMinorForWarning);
  const frame = isLiveApi ? suspensionFrame(chosenSanction) : { min: 1, max: 24, middle: 12 };
  const confiscationAllowed = !isLiveApi || Boolean(chosenSanction?.allowsConfiscation);
  const fineBracket = parseFineBracket(chosenSanction?.legalBasis);
  const step2Placard: {
    state: 'amount' | 'missing' | 'unknown' | 'warning';
    amount: number | null;
    legalBasis: string | null;
    caption: string;
  } = decided
    ? {
        state: createdViolation.status === 'WARNED' ? 'warning' : 'amount',
        amount: createdViolation.penaltyAmount,
        legalBasis: null,
        caption: DECIDED_LABELS[createdViolation.status] ?? 'Đã ra quyết định.',
      }
    : isWarning && chosenSanction
      ? {
          state: 'warning',
          amount: null,
          legalBasis: chosenSanction.legalBasis,
          caption: 'Hình thức cảnh cáo: người vi phạm không phải nộp tiền phạt.',
        }
      : chosenSanction
        ? {
            state: 'amount' as const,
            amount: chosenSanction.penaltyAmount,
            legalBasis: chosenSanction.legalBasis,
            caption: 'Mức áp dụng khi không có tình tiết giảm nhẹ/tăng nặng.',
          }
        : isLiveApi && !sanctionOptions.some((s) => s.legalBasis)
          ? {
              state: 'missing' as const,
              amount: null,
              legalBasis: null,
              caption: 'Cấu hình Biểu mức phạt trước khi ra quyết định.',
            }
          : {
              state: 'unknown' as const,
              amount: null,
              legalBasis: null,
              caption: 'Chọn khung xử phạt trong phần Quyết định.',
            };
  const placard = createdViolation ? step2Placard : step1Placard;
  // Said next to the disabled button, so it is clear why it cannot be pressed yet.
  const missingForRecord = [
    // Someone must be named: a household (with or without its slot), a slot from the URL, or
    // an explicit "chưa đăng ký" -- never the first name in a list by default.
    !vendorId && !slotId && !picked ? 'hộ kinh doanh' : null,
    !typeCode ? 'hành vi vi phạm' : null,
    !description.trim() ? 'mô tả hiện trường' : null,
  ].filter((m): m is string => m !== null);
  const placardTitle = decided
    ? createdViolation.status === 'WARNED'
      ? 'Hình thức đã quyết định'
      : 'Mức phạt đã quyết định'
    : createdViolation
      ? 'Khung xử phạt đang chọn'
      : 'Mức phạt (trung bình khung)';

  const noAuthority = isLiveApi && sanctionAuthorityTitle === null;
  const explanationDaysLeft =
    createdViolation?.explanationRequired &&
    createdViolation.explanationDeadlineAt &&
    !createdViolation.explanationReceivedAt
      ? daysUntil(createdViolation.explanationDeadlineAt)
      : null;

  const placardNode = (
    <PenaltyPlacard
      title={placardTitle}
      amount={placard.amount}
      legalBasis={placard.legalBasis}
      state={placard.state}
      caption={placard.caption}
      fadeKey={`${placard.state}-${placard.amount ?? ''}-${createdViolation ? 'd' : typeCode}`}
    />
  );

  const factsNode = (
    <div className="flex flex-col gap-sm">
      {plate ? (
        <CaseFact label="Ô vỉa hè">
          <SlotPlate slotCode={plate.slotCode} place={plate.place} />
        </CaseFact>
      ) : null}
      <CaseFact label="Hộ kinh doanh">
        {createdViolation
          ? (createdViolation.vendorName ?? 'Chưa xác định')
          : (vendorName ?? (paramVendorId ? `Mã hộ ${paramVendorId}` : 'Chưa chọn'))}
      </CaseFact>
      {createdViolation ? (
        <CaseFact label="Hành vi">{createdViolation.violationTypeName}</CaseFact>
      ) : null}
    </div>
  );

  const historyNode = createdViolation ? (
    <div className="flex flex-col gap-sm rounded-[18px] bg-sunken/60 p-sm">
      <p className="text-[16px] leading-snug text-text">
        <span className="font-sign text-[24px] font-extrabold [font-stretch:86%]">
          {createdViolation.recentViolationCount90Days}
        </span>{' '}
        lần vi phạm trong 90 ngày
      </p>
      {createdViolation.complianceFlag.violationThreshold !== null ? (
        <ThresholdGauge
          count={createdViolation.complianceFlag.sanctionedViolationCount}
          threshold={createdViolation.complianceFlag.violationThreshold}
        />
      ) : null}
      {explanationDaysLeft !== null ? (
        <p
          className={`flex items-center gap-1.5 rounded-full px-sm py-1 text-label ${PENDING.wash} ${PENDING.ink}`}
        >
          <Icon name="timer-outline" size={16} color="currentColor" />
          Hạn giải trình:{' '}
          {explanationDaysLeft > 0 ? `còn ${explanationDaysLeft} ngày` : 'đã hết hạn'}
        </p>
      ) : null}
    </div>
  ) : null;

  const amountSummary =
    placard.state === 'warning'
      ? 'Cảnh cáo'
      : placard.state === 'amount' && placard.amount !== null
        ? `${placard.amount.toLocaleString('vi-VN')} đ`
        : placard.state === 'missing'
          ? 'Thiếu căn cứ'
          : 'Chưa có mức';

  return (
    <Screen
      width="wide"
      footer={
        <StickyActions>
          {!createdViolation ? (
            <div className="flex w-full flex-col gap-1 lg:w-auto lg:items-end">
              {missingForRecord.length > 0 && !loading && !photoUploading ? (
                <p id="record-missing" className="text-body-sm text-muted">
                  Còn thiếu: {missingForRecord.join(', ')}
                </p>
              ) : null}
              <Button
                label={
                  photoUploading
                    ? 'Đang tải ảnh lên...'
                    : loading
                      ? 'Đang lập biên bản...'
                      : 'Lập biên bản vi phạm (Bước 1)'
                }
                variant="danger"
                disabled={loading || photoUploading || missingForRecord.length > 0}
                onPress={submitRecord}
              />
            </div>
          ) : decided ? (
            <Button label="Quay lại" variant="outline" onPress={() => navigate(-1)} />
          ) : (
            <div className="flex w-full gap-sm">
              <div className="flex-1">
                <Button
                  label={recorded ? 'Ra quyết định sau' : 'Xong bước 1, ra quyết định sau'}
                  variant="outline"
                  onPress={() => navigate(-1)}
                />
              </div>
              <div className="flex-1">
                <Button
                  label={sanctioning ? 'Đang ban hành...' : 'Ban hành Quyết định (Bước 2)'}
                  variant="approve"
                  disabled={
                    sanctioning || !decisionNumber.trim() || (isLiveApi && !sanctionAuthorityTitle)
                  }
                  onPress={submitSanction}
                />
              </div>
            </div>
          )}
        </StickyActions>
      }
    >
      <AppHeader
        title={
          decided
            ? 'Biên bản vi phạm'
            : createdViolation
              ? 'Ra Quyết định xử phạt'
              : 'Lập biên bản vi phạm'
        }
        subtitle="Xử lý vi phạm trật tự hè phố"
        back
      />
      {sourceReportId ? (
        <p
          role="note"
          className={`flex items-start gap-xs rounded-[14px] px-md py-sm text-body-md ${NEUTRAL.wash} ${NEUTRAL.ink}`}
        >
          <Icon name="flag-outline" size={18} color="currentColor" className="mt-0.5 shrink-0" />
          <span>
            Lập từ phản ánh #{sourceReportId} của người dân: đã điền sẵn người bán, ô, mô tả và ảnh.
            Khi biên bản được lập, phản ánh đóng với kết quả &quot;Đã lập biên bản&quot; và người
            phản ánh nhận thông báo.
          </span>
        </p>
      ) : null}

      <div className="grid items-start gap-md xl:grid-cols-[minmax(0,1fr)_336px] xl:gap-xl">
        {/* <1280: the steps in one line and the case file folded into a strip over the sheet. */}
        <CaseStrip
          spine={<StepSpine step={createdViolation ? 2 : 1} compact />}
          summary={
            <>
              {plate ? <SlotPlate slotCode={plate.slotCode} size="sm" /> : null}
              <span className="text-body-md text-muted">
                Mức phạt{' '}
                <span
                  className={`font-tabular font-sign text-[18px] font-extrabold [font-stretch:86%] ${
                    // Red only for a fine or a missing legal basis, not while nothing is chosen yet.
                    placard.state === 'unknown'
                      ? 'text-muted'
                      : 'text-[#8F1717] dark:text-[#FF9A90]'
                  }`}
                >
                  {amountSummary}
                </span>
              </span>
              {createdViolation ? (
                explanationDaysLeft !== null ? (
                  <span className={`text-label ${PENDING.ink}`}>
                    Giải trình:{' '}
                    {explanationDaysLeft > 0 ? `còn ${explanationDaysLeft} ngày` : 'đã hết hạn'}
                  </span>
                ) : null
              ) : (
                <span className="text-label text-text">
                  Bảng kiểm {checklistDone}/{checklist.length} mục
                </span>
              )}
            </>
          }
        >
          <StepSpine step={createdViolation ? 2 : 1} noAuthority={noAuthority} />
          <div className="flex flex-col gap-md">
            {factsNode}
            {historyNode}
          </div>
        </CaseStrip>

        <ViolationSheet
          recordNumber={
            createdViolation
              ? (createdViolation.bienBanSo ?? `#${createdViolation.violationId}`)
              : null
          }
          decided={decided}
          busy={loading || sanctioning}
          headDetails={
            createdViolation ? (
              <div className="flex flex-col gap-sm md:flex-row md:items-end md:justify-between">
                <div className="flex min-w-0 flex-col gap-xs">
                  <p className="flex items-center gap-1.5 text-[16px] font-semibold text-[#0B5D33] dark:text-[#8BE3B0]">
                    <Icon name="check-circle" size={20} color="currentColor" weight="fill" />
                    Đã lập biên bản vi phạm #{createdViolation.violationId}
                  </p>
                  <p className="flex flex-wrap items-center gap-x-xs gap-y-1 text-body-md text-text">
                    Trạng thái hiện tại:{' '}
                    <strong
                      className={`rounded-[6px] px-xs py-0.5 font-semibold ${PENDING.wash} ${PENDING.ink}`}
                    >
                      {decided
                        ? (DECIDED_LABELS[createdViolation.status] ?? createdViolation.status)
                        : 'Chờ ra quyết định xử phạt'}
                    </strong>
                  </p>
                  {createdViolation.bienBanSo ? (
                    <p className="text-body-md text-muted">
                      Số biên bản:{' '}
                      <strong className="font-sign font-semibold tracking-[0.02em] text-text">
                        {createdViolation.bienBanSo}
                      </strong>
                      {createdViolation.preparedLocation
                        ? ` · Nơi lập: ${createdViolation.preparedLocation}`
                        : ''}
                    </p>
                  ) : null}
                </div>
                <div className="flex flex-wrap gap-xs">
                  {isLiveApi && (
                    <Button
                      label={downloadingDocument ? 'Đang tải...' : 'Tải biên bản (.docx)'}
                      variant="outline"
                      fullWidth={false}
                      icon={<Icon name="file-document-outline" size={18} color="currentColor" />}
                      disabled={downloadingDocument}
                      onPress={downloadDocument}
                    />
                  )}
                  {isLiveApi && decided && (
                    <Button
                      label={downloadingDecision ? 'Đang tải...' : 'Tải quyết định xử phạt (.docx)'}
                      variant="outline"
                      fullWidth={false}
                      icon={<Icon name="file-document-outline" size={18} color="currentColor" />}
                      disabled={downloadingDecision}
                      onPress={downloadDecision}
                    />
                  )}
                </div>
              </div>
            ) : null
          }
        >
          {/* STEP 1: RECORD VIOLATION */}
          {!createdViolation ? (
            <>
              <SheetSection index={1} id={ids.vendor} title="Hộ kinh doanh vi phạm">
                {!paramVendorId ? (
                  isLiveApi ? (
                    <ViolationTargetPicker
                      value={picked}
                      onChange={setPicked}
                      labelledBy={ids.vendor}
                    />
                  ) : (
                    <VendorPicker
                      value={mockVendorId}
                      onChange={setMockVendorId}
                      choices={mockVendorChoices}
                      loading={false}
                      labelledBy={ids.vendor}
                    />
                  )
                ) : (
                  <div
                    className={`flex flex-wrap items-center gap-sm rounded-[14px] px-sm py-sm ${NEUTRAL.wash}`}
                  >
                    <Icon
                      name="storefront-outline"
                      size={22}
                      color="currentColor"
                      className={`shrink-0 ${NEUTRAL.ink}`}
                    />
                    <div className="min-w-0 flex-1">
                      <p className="text-[16px] font-semibold text-text">Mã hộ {paramVendorId}</p>
                      <p className="text-body-sm text-muted">
                        {sourceReportId
                          ? `Đã xác định từ phản ánh #${sourceReportId}.`
                          : 'Đã xác định từ kết quả kiểm tra giấy phép tại quầy.'}
                      </p>
                    </div>
                    {plate ? <SlotPlate slotCode={plate.slotCode} place={plate.place} /> : null}
                  </div>
                )}
              </SheetSection>

              <SheetSection
                index={2}
                id={ids.type}
                title="Hành vi vi phạm"
                description="Căn cứ pháp lý đang có hiệu lực"
              >
                <ViolationTypePicker
                  value={typeCode}
                  onChange={setTypeCode}
                  schedules={schedules}
                  fallbackLabels={violationTypeLabels}
                  labelledBy={ids.type}
                />

                {typeCode === 'OUTSIDE_HOURS' && zoneHoursText && (
                  <div className={`flex gap-sm rounded-[16px] p-md ${NEUTRAL.wash}`}>
                    <Icon
                      name="clock-outline"
                      size={22}
                      color="currentColor"
                      className={`mt-0.5 shrink-0 ${NEUTRAL.ink}`}
                    />
                    <div className="min-w-0">
                      <p className={`text-body-sm font-semibold ${NEUTRAL.ink}`}>
                        Khung giờ hoạt động đã cấu hình cho khu vực này:
                      </p>
                      <p className="mt-0.5 font-tabular font-sign text-[22px] font-extrabold text-text [font-stretch:86%]">
                        {zoneHoursText}
                      </p>
                      <p className="relative mt-0.5 flex items-center gap-1 text-body-sm text-muted">
                        Chỉ để tham khảo
                        <HelpTip text="Hệ thống không tự kiểm tra giờ, cán bộ vẫn quyết định dựa trên hiện trường." />
                      </p>
                    </div>
                  </div>
                )}

                {/* <1280 the fine sits right under the chosen violation; ≥1280 it is on the rail. */}
                <div className="xl:hidden">{placardNode}</div>
              </SheetSection>

              <SheetSection
                index={3}
                id={ids.scene}
                title="Mô tả hiện trường & Bằng chứng"
                action={
                  <button
                    type="button"
                    className="min-h-12 rounded-sm px-xs text-body-sm font-semibold text-primary hover:underline"
                    onClick={() => {
                      setTypeCode('UNAUTHORIZED_BUSINESS_USE');
                      setDescription(
                        'Hộ kinh doanh kê 3 bộ bàn ghế nhựa và 1 biển hiệu đứng lấn ra ngoài vạch sơn 45 cm trên vỉa hè đường Nguyễn Văn Linh, cản trở lối đi của người đi bộ.',
                      );
                    }}
                  >
                    + Điền mô tả mẫu để thử trợ lý AI
                  </button>
                }
              >
                <TextField
                  label="Mô tả chi tiết vi phạm tại hiện trường"
                  value={description}
                  onChangeText={setDescription}
                  multiline
                  placeholder="Ví dụ: Bày bán hàng hoá, kê bàn ghế lấn chiếm 0,5 m vỉa hè ngoài vạch kẻ cho phép, cản trở lối đi bộ..."
                />

                <EvidenceFrame
                  label={
                    photoUploading
                      ? 'Đang tải ảnh lên...'
                      : 'Ảnh chụp hiện trường / Tang vật vi phạm'
                  }
                  uri={photoUri}
                  status={photoStatus}
                  onChange={(uri, file) => {
                    // uri is a browser-local blob: URL for preview only -- the server can never
                    // fetch it. Upload the real File and keep the returned server URL separately;
                    // submitRecord sends photoFileUrl, never photoUri, as evidenceUrl.
                    setPhotoUri(uri);
                    setPhotoFileUrl(undefined);
                    if (isLiveApi) {
                      setPhotoUploading(true);
                      complianceApi
                        .uploadEvidence(file)
                        .then((res) => setPhotoFileUrl(res.fileUrl))
                        .catch((err: unknown) =>
                          showToast(err instanceof Error ? err.message : 'Tải ảnh lên thất bại'),
                        )
                        .finally(() => setPhotoUploading(false));
                    }
                  }}
                  onRemove={() => {
                    setPhotoUri(undefined);
                    setPhotoFileUrl(undefined);
                  }}
                />
                {isLiveApi ? (
                  <ViolationBasisFields
                    sourceReportId={sourceReportId}
                    scanId={scanId}
                    occurredAt={occurredAt}
                    onOccurredAt={setOccurredAt}
                    maxOccurredAt={nowVnLocal()}
                    verificationNote={verificationNote}
                    onVerificationNote={setVerificationNote}
                    onScanNow={
                      sourceReportId
                        ? () =>
                            navigate(
                              `/ward/patrol?sourceReportId=${encodeURIComponent(sourceReportId)}`,
                            )
                        : null
                    }
                  />
                ) : null}
              </SheetSection>

              <SheetSection
                index={4}
                id={ids.witness}
                title="Người chứng kiến / Đại diện chính quyền"
                description="Chỉ cần khi người vi phạm vắng mặt hoặc không ký"
              >
                <OptionToggle
                  checked={witnessNeeded}
                  onChange={(on) => {
                    setWitnessNeeded(on);
                    if (!on) {
                      setWitnessName('');
                      setWitnessOccupation('');
                      setWitnessAddress('');
                    }
                  }}
                >
                  Người vi phạm vắng mặt hoặc không ký biên bản
                </OptionToggle>
                {witnessNeeded ? (
                  <>
                    <TextField
                      label="Họ và tên"
                      value={witnessName}
                      onChangeText={setWitnessName}
                      placeholder="Họ tên người chứng kiến hoặc đại diện chính quyền"
                    />
                    <SelectField
                      label="Tư cách"
                      value={witnessRole}
                      onChange={(v) => setWitnessRole(v as 'WITNESS' | 'WARD_REPRESENTATIVE')}
                      options={[
                        { value: 'WITNESS', label: 'Người chứng kiến' },
                        { value: 'WARD_REPRESENTATIVE', label: 'Đại diện chính quyền địa phương' },
                      ]}
                    />
                    <FormGrid>
                      <TextField
                        label="Nghề nghiệp"
                        value={witnessOccupation}
                        onChangeText={setWitnessOccupation}
                      />
                      <TextField
                        label="Địa chỉ"
                        value={witnessAddress}
                        onChangeText={setWitnessAddress}
                      />
                    </FormGrid>
                  </>
                ) : null}
              </SheetSection>

              <SheetSection index={5} id={ids.containment} title="Biện pháp ngăn chặn (nếu có)">
                <OptionToggle
                  checked={containmentNeeded}
                  onChange={(on) => {
                    setContainmentNeeded(on);
                    if (!on) setContainmentMeasures('');
                  }}
                >
                  Đã áp dụng biện pháp ngăn chặn tại hiện trường
                </OptionToggle>
                {containmentNeeded ? (
                  <TextField
                    label="Biện pháp đã áp dụng tại hiện trường"
                    value={containmentMeasures}
                    onChangeText={setContainmentMeasures}
                    multiline
                    placeholder="Ví dụ: Tạm giữ tang vật, yêu cầu chấm dứt ngay hành vi vi phạm..."
                  />
                ) : null}
                <OptionToggle
                  checked={exhibitsHeld}
                  onChange={(on) => {
                    setExhibitsHeld(on);
                    setExhibitDrafts(on ? [{ ...EMPTY_EXHIBIT }] : []);
                  }}
                >
                  Tạm giữ tang vật, phương tiện vi phạm (ghi vào mục 9 của biên bản)
                </OptionToggle>
                {exhibitsHeld ? (
                  <ExhibitDraftList items={exhibitDrafts} onChange={setExhibitDrafts} />
                ) : null}
              </SheetSection>

              <SheetSection index={6} id={ids.explanation} title="Quyền giải trình">
                <OptionToggle checked={explanationRequired} onChange={setExplanationRequired}>
                  Hành vi này thuộc trường hợp người vi phạm có quyền giải trình trước khi ra quyết
                  định xử phạt.
                </OptionToggle>
                {explanationRequired ? (
                  <SegmentedControl
                    value={explanationMethod}
                    onChange={setExplanationMethod}
                    options={[
                      { value: 'DIRECT', label: 'Trực tiếp (2 ngày làm việc)' },
                      { value: 'WRITTEN', label: 'Bằng văn bản (5 ngày làm việc)' },
                    ]}
                  />
                ) : null}
              </SheetSection>

              {/* <1280: "check your answers" right above the submit bar; ≥1280 it is on the rail. */}
              <section aria-label="Bảng kiểm biên bản" className="px-md py-lg md:px-lg xl:hidden">
                <div className="flex flex-col gap-sm rounded-[18px] bg-sunken/60 p-md">
                  <p className="text-[16px] font-semibold text-text">
                    Biên bản đã đủ chưa?{' '}
                    <span className="font-normal text-muted">
                      {checklistDone}/{checklist.length} mục · chỉ để kiểm tra lại
                    </span>
                  </p>
                  <RecordChecklist items={checklist} />
                </div>
              </section>
            </>
          ) : (
            /* STEP 2: what the patrol officer does on the spot first, then the decision. */
            <>
              {recorded ? (
                <SheetSection icon="file-document-outline" id={ids.scene} title="Nội dung biên bản">
                  <p className="text-body-lg text-text">{createdViolation.description}</p>
                  <p className="text-body-md text-muted">
                    {createdViolation.recordedByName} lập lúc{' '}
                    {new Date(createdViolation.recordedAt).toLocaleString('vi-VN')}
                  </p>
                  {createdViolation.evidenceUrl ? (
                    <EvidencePreview
                      evidence={{ fileUrl: createdViolation.evidenceUrl, evidenceType: 'OTHER' }}
                      label="Ảnh hiện trường"
                    />
                  ) : null}
                </SheetSection>
              ) : null}

              {createdViolation.evidence ? (
                <SheetSection
                  icon="shield-check-outline"
                  id={ids.evidence}
                  title="Căn cứ và chứng cứ"
                >
                  <EvidenceChain
                    evidence={createdViolation.evidence}
                    onOpenFile={(fileUrl) => {
                      vendorRegistrationApi
                        .downloadEvidenceFile(fileUrl)
                        .then((blob) => saveFile(blob, fileUrl.split('/').pop() || 'chung-cu'))
                        .catch((err: unknown) => showToast(errorMessage(err)));
                    }}
                  />
                </SheetSection>
              ) : null}

              <SheetSection icon="send-outline" id={ids.delivery} title="Giao biên bản">
                <DeliveryPanel
                  violation={createdViolation}
                  deliveredToName={deliveredToName}
                  onDeliveredToName={setDeliveredToName}
                  refusalReason={deliveryRefusalReason}
                  onRefusalReason={setDeliveryRefusalReason}
                  submitting={submittingDelivery}
                  onDelivered={() => submitDelivery(false)}
                  onRefused={() => submitDelivery(true)}
                />
              </SheetSection>

              {createdViolation.explanationRequired ? (
                <SheetSection icon="chat-outline" id={ids.explanation2} title="Quyền giải trình">
                  <ExplanationPanel
                    violation={createdViolation}
                    content={explanationContent}
                    onContent={setExplanationContent}
                    submitting={submittingExplanation}
                    onSubmit={submitExplanation}
                  />
                </SheetSection>
              ) : null}

              {decided ? (
                (createdViolation.exhibits?.length ?? 0) > 0 ? (
                  <SheetSection icon="package-variant" id={ids.exhibits} title="Tang vật tạm giữ">
                    <ExhibitList exhibits={createdViolation.exhibits ?? []} />
                  </SheetSection>
                ) : null
              ) : (
                <SheetSection
                  icon="package-variant"
                  id={ids.exhibits}
                  title="Tang vật tạm giữ"
                  description="Quyết định xử phạt sẽ tịch thu hoặc trả lại từng tang vật đang tạm giữ."
                >
                  <HeldExhibitsPanel
                    exhibits={createdViolation.exhibits ?? []}
                    onAdd={addExhibit}
                    onReturn={returnExhibit}
                    canDecide={!isLiveApi || Boolean(sanctionAuthorityTitle)}
                    onDecide={decideHold}
                    onExtend={extendHold}
                    onDownload={isLiveApi ? downloadHoldRecord : undefined}
                  />
                </SheetSection>
              )}

              {decided ? (
                <SheetSection icon="gavel" id={ids.decision} title="Quyết định xử phạt">
                  <CaseFact label="Số quyết định">
                    {createdViolation.sanctionDecisionNumber ?? 'Chưa ghi'}
                  </CaseFact>
                  <CaseFact label="Người ký">
                    {[createdViolation.signerTitle, createdViolation.signerName]
                      .filter(Boolean)
                      .join(' ') || 'Chưa ghi'}
                  </CaseFact>
                  {createdViolation.sanctionedAt ? (
                    <CaseFact label="Ngày ký">
                      {new Date(createdViolation.sanctionedAt).toLocaleString('vi-VN')}
                    </CaseFact>
                  ) : null}
                  {createdViolation.status === 'WARNED' ? (
                    <>
                      <CaseFact label="Hình thức xử phạt">Cảnh cáo</CaseFact>
                      {createdViolation.warningReason ? (
                        <CaseFact label="Lý do cảnh cáo">{createdViolation.warningReason}</CaseFact>
                      ) : null}
                    </>
                  ) : (
                    <SanctionAmount amount={createdViolation.penaltyAmount} />
                  )}
                  {createdViolation.permitSuspensionMonths ? (
                    <CaseFact label="Tước quyền sử dụng giấy phép">
                      {createdViolation.permitSuspensionMonths} tháng
                      {createdViolation.permitSuspendedUntil
                        ? `, đến hết ngày ${new Date(createdViolation.permitSuspendedUntil).toLocaleDateString('vi-VN')}`
                        : ''}
                    </CaseFact>
                  ) : null}
                </SheetSection>
              ) : (
                <SheetSection
                  icon="gavel"
                  id={ids.decision}
                  title="Thông tin Quyết định xử phạt hành chính"
                  description="Do người có thẩm quyền ký; mức phạt chọn từ biểu khung của phường, không nhập tay."
                >
                  <TextField
                    label="Số Quyết định xử phạt hành chính *"
                    value={decisionNumber}
                    onChangeText={setDecisionNumber}
                    placeholder="Ví dụ: 01/QĐ-XPHC-HC1"
                  />

                  {warningAllowed ? (
                    <SegmentedControl
                      value={sanctionForm}
                      onChange={setSanctionForm}
                      options={[
                        { value: 'FINE', label: 'Phạt tiền' },
                        { value: 'WARNING', label: 'Cảnh cáo' },
                      ]}
                    />
                  ) : (
                    <p className="text-body-sm text-muted">
                      Hình thức xử phạt chính: phạt tiền. Điều khoản đã dẫn không quy định cảnh cáo
                      cho hành vi này.
                    </p>
                  )}
                  {createdViolation.violatorIsMinorForWarning ? (
                    <p className="text-body-sm text-muted">
                      Người vi phạm từ đủ 14 đến dưới 16 tuổi vào ngày vi phạm: được áp dụng cảnh
                      cáo (Điều 22 Luật XLVPHC).
                    </p>
                  ) : null}
                  {isWarning ? (
                    <TextField
                      label="Lý do áp dụng cảnh cáo *"
                      value={warningReason}
                      onChangeText={setWarningReason}
                      multiline
                      maxLength={500}
                      helperText="Điều 22 Luật XLVPHC: vi phạm nhỏ, lần đầu, có tình tiết giảm nhẹ hoặc thuộc trường hợp chỉ bị cảnh cáo."
                      placeholder="Ví dụ: Vi phạm lần đầu, đã tự khắc phục ngay tại chỗ..."
                    />
                  ) : null}

                  <div
                    className={`-m-xs rounded-[20px] p-xs transition-shadow duration-500 ${
                      flashSanction
                        ? 'shadow-[0_0_0_3px_rgb(var(--c-brand)),0_0_0_9px_rgb(var(--c-brand)/0.16)]'
                        : 'shadow-none'
                    }`}
                  >
                    <SelectField
                      label="Khung xử phạt áp dụng"
                      value={String(sanctionScheduleId || '')}
                      onChange={(val) => setSanctionScheduleId(Number(val))}
                      options={sanctionOptions
                        .filter((s) => s.legalBasis)
                        .map((s) => ({
                          value: String(s.scheduleId),
                          label: `${s.violationTypeName} (${s.penaltyAmount.toLocaleString('vi-VN')} đ)`,
                          description: s.legalBasis ?? '',
                        }))}
                    />
                  </div>
                  {isWarning ? null : (
                    <SanctionAmount amount={chosenSanction?.penaltyAmount ?? null} />
                  )}
                  {!isWarning && chosenSanction && fineBracket ? (
                    <>
                      <MoneyInput
                        label="Mức phạt quyết định (không bắt buộc)"
                        value={fineOverride}
                        onChange={setFineOverride}
                        helperText={`Để trống = áp dụng ${chosenSanction.penaltyAmount.toLocaleString('vi-VN')} đ. Khung cho phép: ${fineBracket.min.toLocaleString('vi-VN')} - ${fineBracket.max.toLocaleString('vi-VN')} đ.`}
                      />
                      {fineOverride != null && fineOverride !== chosenSanction.penaltyAmount ? (
                        <TextField
                          label="Lý do tăng/giảm mức phạt *"
                          value={fineReason}
                          onChangeText={setFineReason}
                          multiline
                          placeholder="Tình tiết giảm nhẹ hoặc tăng nặng..."
                        />
                      ) : null}
                    </>
                  ) : null}
                  {isLiveApi && !sanctionOptions.some((s) => s.legalBasis) && (
                    <Outcome tone="danger" icon="alert-octagon-outline" role="alert">
                      Hành vi này chưa có căn cứ pháp lý hoặc mức phạt hiệu lực vào ngày vi phạm.
                      Cấu hình Biểu mức phạt trước khi ra quyết định.
                    </Outcome>
                  )}
                  <p className="relative flex items-center gap-1 text-body-sm text-muted">
                    Mức áp dụng chuẩn
                    <HelpTip text="Mức áp dụng khi không có tình tiết giảm nhẹ hoặc tăng nặng." />
                  </p>

                  <SignerBlock title={sanctionAuthorityTitle} />

                  {isWarning ? null : (
                    <TextField
                      label="Thời hạn nộp tiền phạt (ngày) *"
                      value={paymentDays}
                      onChangeText={(value) => setPaymentDays(value.replace(/[^0-9]/g, ''))}
                      keyboardType="number-pad"
                      maxLength={3}
                      helperText="Tối thiểu 10 ngày kể từ ngày nhận quyết định. Nộp chậm bị tính 0,05% mỗi ngày. Tài khoản Kho bạc của phường tự ghi trên quyết định."
                    />
                  )}

                  {createdViolation.contractId && frame ? (
                    <>
                      <OptionToggle
                        checked={suspendPermit}
                        onChange={(on) => {
                          setSuspendPermit(on);
                          // Điều 25 khoản 2: the term starts at the middle of the frame.
                          setSuspensionMonths(on ? String(frame.middle) : '');
                          setSuspensionReason('');
                        }}
                      >
                        Hình thức bổ sung: tước quyền sử dụng giấy phép sử dụng hè phố có thời hạn
                      </OptionToggle>
                      {suspendPermit ? (
                        <>
                          <SuspensionTermField
                            label={`Thời hạn tước quyền (khung ${frame.min} - ${frame.max} tháng)`}
                            value={suspensionMonths}
                            onChange={setSuspensionMonths}
                            frame={frame}
                          />
                          {suspensionMonths.trim() !== '' &&
                          Number(suspensionMonths) !== frame.middle ? (
                            <TextField
                              label="Tình tiết giảm nhẹ/tăng nặng *"
                              value={suspensionReason}
                              onChangeText={setSuspensionReason}
                              multiline
                              maxLength={500}
                              helperText={`Mức trung bình của khung là ${frame.middle} tháng; thời hạn khác phải nêu lý do.`}
                            />
                          ) : null}
                        </>
                      ) : null}
                    </>
                  ) : null}

                  {heldExhibits.length > 0 && confiscationAllowed ? (
                    <>
                      <ConfiscationChoice
                        exhibits={heldExhibits}
                        confiscated={confiscatedIds}
                        onChange={setConfiscatedIds}
                      />
                      {confiscatedIds.length > 0 ? (
                        <Tick
                          checked={confiscationIntentional}
                          onChange={setConfiscationIntentional}
                        >
                          Xác nhận vi phạm là nghiêm trọng và do lỗi cố ý (Điều 26 Luật XLVPHC)
                        </Tick>
                      ) : null}
                    </>
                  ) : heldExhibits.length > 0 ? (
                    <p className="text-body-sm text-muted">
                      Điều khoản đã dẫn không quy định tịch thu tang vật: quyết định trả lại toàn bộ
                      tang vật đang tạm giữ.
                    </p>
                  ) : null}

                  <TextField
                    label="Ghi chú thi hành quyết định"
                    value={sanctionNotes}
                    onChangeText={setSanctionNotes}
                    multiline
                    placeholder="Thời hạn chấp hành nộp phạt vào Kho bạc Nhà nước..."
                  />

                  {/* AI Legal Co-pilot -- Mau MBB01 (Nghị định 118/2021/NĐ-CP) structure.
                    LegalBasis and SuggestedPenaltyAmount always come from the ward's own
                    PenaltyFeeSchedules row on the backend, never AI-authored text. */}
                  {createdViolation.aiSuggestion ? (
                    <AiSuggestionCard
                      title={
                        createdViolation.aiSuggestion.isAiGenerated
                          ? 'Trợ lý Pháp lý [AI]'
                          : 'Trợ lý Pháp lý [Hệ thống, không dùng AI]'
                      }
                      aiLogId={createdViolation.aiSuggestion.aiLogId}
                    >
                      <p className="font-medium text-text">
                        {createdViolation.aiSuggestion.hanhViViPham}
                      </p>
                      <p className="mt-1 text-body-md text-text">
                        Biện pháp khắc phục: {createdViolation.aiSuggestion.bienPhapKhacPhuc}
                      </p>
                      <p className="mt-1 text-body-sm font-semibold text-text">
                        Căn cứ pháp lý (từ biểu khung phường):{' '}
                        {createdViolation.aiSuggestion.legalBasis}
                      </p>
                      {createdViolation.aiSuggestion.suggestedPenaltyAmount ? (
                        <div className="mt-sm flex flex-wrap items-center justify-between gap-sm border-t border-secondary/40 pt-sm">
                          <span className="font-tabular text-[17px] font-bold text-[#8F1717] dark:text-[#FF9A90]">
                            Mức phạt:{' '}
                            {createdViolation.aiSuggestion.suggestedPenaltyAmount.toLocaleString(
                              'vi-VN',
                            )}{' '}
                            đ
                          </span>
                          <Button
                            label="Áp dụng khung này"
                            variant="outline"
                            fullWidth={false}
                            onPress={() => {
                              if (createdViolation.aiSuggestion?.penaltyScheduleId) {
                                setSanctionScheduleId(
                                  createdViolation.aiSuggestion.penaltyScheduleId,
                                );
                              }
                              showToast('Đã áp dụng khung xử phạt vào quyết định');
                              setFlashSanction(true);
                            }}
                          />
                        </div>
                      ) : null}
                    </AiSuggestionCard>
                  ) : null}

                  {(createdViolation.complianceFlag.violationThresholdReached ||
                    createdViolation.complianceFlag.hasOverduePenalty) && (
                    <RevocationAdvisory flag={createdViolation.complianceFlag} />
                  )}

                  {explanationBlockedMessage ? (
                    <EarlySanctionBlock
                      message={explanationBlockedMessage}
                      checked={acknowledgeEarlySanction}
                      onChecked={setAcknowledgeEarlySanction}
                    />
                  ) : null}
                </SheetSection>
              )}
            </>
          )}
        </ViolationSheet>

        {/* ≥1280: the case file, sticky beside the sheet. */}
        <CaseRail>
          <StepSpine step={createdViolation ? 2 : 1} noAuthority={noAuthority} />
          <div className="h-px bg-border" aria-hidden="true" />
          {factsNode}
          {placardNode}
          {createdViolation ? (
            historyNode
          ) : (
            <div className="flex flex-col gap-sm">
              <p className="text-[16px] font-semibold text-text">
                Biên bản đã đủ chưa?{' '}
                <span className="font-normal text-muted">
                  {checklistDone}/{checklist.length}
                </span>
              </p>
              <RecordChecklist items={checklist} />
              <p className="text-body-sm text-muted">Chỉ để kiểm tra lại, không chặn việc lập.</p>
            </div>
          )}
        </CaseRail>
      </div>
    </Screen>
  );
}

/** Demo mode: an exhibit as the server would return it right after it is held. */
function mockExhibit(
  exhibitId: number,
  input: ViolationExhibitInput,
  heldWithRecord = false,
): ViolationExhibit {
  const holdUntil = new Date();
  holdUntil.setDate(holdUntil.getDate() + 9); // about 7 working days
  return {
    exhibitId,
    description: input.description,
    quantity: input.quantity,
    unit: input.unit,
    photoUrl: input.photoUrl ?? null,
    status: 'HELD',
    heldAt: new Date().toISOString(),
    resolvedAt: null,
    resolutionNote: null,
    condition: input.condition,
    holdGround: input.holdGround,
    sealed: input.sealed,
    unsealedReason: input.unsealedReason ?? null,
    heldWithRecord,
    violatorSigned: heldWithRecord ? null : (input.violatorSigned ?? null),
    witnessName: input.witnessName ?? null,
    holdUntil: holdUntil.toISOString().slice(0, 10),
    holdDecisionNumber: null,
    holdDecisionOverdue: false,
    holdExpired: false,
  };
}

/** One optional part of the record, opened by ticking the line that says when it applies. */
function OptionToggle({
  checked,
  onChange,
  children,
}: {
  checked: boolean;
  onChange: (checked: boolean) => void;
  children: ReactNode;
}) {
  return (
    <label className="flex min-h-12 cursor-pointer items-center gap-sm rounded-[14px] border-[1.5px] border-border bg-card px-sm py-sm hover:border-text/30 has-[:checked]:border-primary has-[:checked]:bg-tint-primary has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-primary">
      <input
        type="checkbox"
        className="h-5 w-5 shrink-0 accent-[rgb(var(--c-primary))]"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
      />
      <span className="text-body-lg text-text">{children}</span>
    </label>
  );
}
