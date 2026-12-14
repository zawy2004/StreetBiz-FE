import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useParams } from 'react-router-dom';

import { formatVnd } from '@/components/common';
import { ErrorState, Skeleton, showToast } from '@/components/feedback';
import { SegmentedControl, SelectField, TextField } from '@/components/forms';
import { AppHeader, Screen } from '@/components/layout';
import { errorMessage, vendorRegistrationApi } from '@/core/api';
import { WardGate } from '@/features/ward-administration/components/WardGate';
import { Checkbox, MoneyInput } from '@/features/ward-administration/components/ConfigFields';
import {
  ActionForm,
  ComplaintStatusChip,
  DocumentButton,
  Facts,
  NextStep,
  Panel,
  RefundFacts,
  RefundStatusChip,
} from '../components/SanctionParts';
import {
  SANCTION_LIMITS,
  wardSanctionApi,
  type Complaint,
  type ComplaintDecision,
  type SanctionActionResult,
} from '../sanction-api';
import {
  DECISION_LABEL,
  REQUESTED_OUTCOME_LABEL,
  at,
  complaintDocName,
  counter,
  day,
  deadlineLine,
  fileNameOf,
  nowVnLocal,
  vnLocalToIso,
} from '../sanction-view';
import { useWardAuthority } from '../useWardAuthority';

/**
 * One complaint, as the ward works it: the complaint as filed with its attachments, then the steps
 * the law sets in order — accept or refuse it with the reason (Điều 27, 11), hold the dialogue
 * (Điều 30), suspend the fine while it is resolved if needed (Điều 35), and the resolution decision
 * (Điều 31). A fine annulled or lowered after it was paid opens a Treasury refund.
 */
export function WardComplaintDetailScreen() {
  const { complaintId } = useParams<{ complaintId: string }>();
  const id = Number(complaintId);
  const complaint = useQuery({
    queryKey: ['ward', 'sanction-complaint', id],
    queryFn: () => wardSanctionApi.complaint(id),
    enabled: Number.isInteger(id) && id > 0,
    retry: false,
  });

  return (
    <WardGate>
      <Screen width="wide">
        {complaint.isPending ? (
          <div role="status" aria-label="Đang tải đơn khiếu nại" className="flex flex-col gap-md">
            <Skeleton className="h-10 w-2/3" />
            <Skeleton className="h-48 w-full" />
          </div>
        ) : complaint.isError || !complaint.data ? (
          <>
            <AppHeader title="Đơn khiếu nại" back />
            <ErrorState
              message={complaint.isError ? errorMessage(complaint.error) : 'Không tìm thấy đơn khiếu nại.'}
              onRetry={complaint.isError ? () => void complaint.refetch() : undefined}
            />
          </>
        ) : (
          <ComplaintCase complaint={complaint.data} />
        )}
      </Screen>
    </WardGate>
  );
}

function ComplaintCase({ complaint: c }: { complaint: Complaint }) {
  const { canDecide } = useWardAuthority();
  const open = c.status === 'SUBMITTED' || c.status === 'ACCEPTED';
  const deadline = open ? deadlineLine(c.daysLeft, c.currentDueOn, c.overdue) : '';

  return (
    <>
      <AppHeader
        title={`Đơn khiếu nại #${c.complaintId}`}
        subtitle={[c.vendorName, c.slotCode ? `Ô ${c.slotCode}` : null].filter(Boolean).join(' · ')}
        back
        right={<ComplaintStatusChip status={c.status} />}
      />
      <NextStep text={deadline ? `${c.nextStep} ${deadline}.` : c.nextStep} overdue={c.overdue} />
      <div className="grid items-start gap-md xl:grid-cols-12 xl:gap-lg">
        <div className="flex flex-col gap-md xl:col-span-7">
          <ComplaintAsFiled complaint={c} />
          <ComplaintProgress complaint={c} />
          {c.refund ? (
            <Panel
              title="Hoàn tiền phạt qua Kho bạc"
              description="Phường lập Lệnh hoàn trả gửi Kho bạc; Kho bạc chuyển vào tài khoản của hộ. StreetBiz không giữ tiền phạt."
            >
              <div className="flex flex-wrap items-center gap-xs">
                <RefundStatusChip status={c.refund.status} />
                <span className="text-body-sm text-muted">{c.refund.statusLabel}</span>
              </div>
              <RefundFacts refund={c.refund} />
              <Link className="text-body-md font-semibold text-primary underline" to="/ward/penalty-refunds">
                Ghi lệnh hoàn trả, chứng từ Kho bạc ở mục Hoàn tiền phạt
              </Link>
            </Panel>
          ) : null}
        </div>
        <div className="flex flex-col gap-md xl:col-span-5">
          {open && canDecide === false ? (
            <Panel title="Cần người có thẩm quyền" tone="pending">
              <p className="text-body-md text-text">
                Thụ lý, tạm đình chỉ thi hành và ra quyết định giải quyết do Chủ tịch, Phó Chủ tịch UBND
                phường hoặc người được giao thực hiện. Cán bộ vẫn ghi biên bản đối thoại được.
              </p>
            </Panel>
          ) : null}
          {c.status === 'SUBMITTED' && canDecide ? <AcceptanceForm complaint={c} /> : null}
          {c.status === 'ACCEPTED' ? <DialogueForm complaint={c} /> : null}
          {c.status === 'ACCEPTED' && canDecide && c.targetType === 'PENALTY' && !c.executionSuspendedAt ? (
            <SuspendForm complaint={c} />
          ) : null}
          {c.status === 'ACCEPTED' && canDecide ? <ResolveForm complaint={c} /> : null}
          <Panel title="Văn bản">
            <div className="flex flex-wrap gap-xs">
              <DocumentButton
                label="Đơn khiếu nại"
                fileName={complaintDocName(c.complaintId, 'application')}
                load={() => wardSanctionApi.complaintDocument(c.complaintId, 'application')}
              />
              {c.acceptedAt || c.status === 'NOT_ACCEPTED' || c.status === 'RESOLVED' ? (
                <DocumentButton
                  label={c.status === 'NOT_ACCEPTED' ? 'Thông báo không thụ lý' : 'Thông báo thụ lý'}
                  fileName={complaintDocName(c.complaintId, 'acceptance')}
                  load={() => wardSanctionApi.complaintDocument(c.complaintId, 'acceptance')}
                />
              ) : null}
              {c.status === 'RESOLVED' ? (
                <DocumentButton
                  label="Quyết định giải quyết"
                  fileName={complaintDocName(c.complaintId, 'resolution')}
                  load={() => wardSanctionApi.complaintDocument(c.complaintId, 'resolution')}
                />
              ) : null}
            </div>
          </Panel>
        </div>
      </div>
    </>
  );
}

function ComplaintAsFiled({ complaint: c }: { complaint: Complaint }) {
  return (
    <Panel title="Nội dung đơn">
      <Facts
        rows={[
          ['Quyết định bị khiếu nại', c.targetTitle],
          ['Số quyết định', c.targetDecisionNumber],
          ['Ngày quyết định', day(c.decisionDate)],
          ['Số tiền theo quyết định', c.targetAmount != null ? formatVnd(c.targetAmount) : null],
          [
            'Yêu cầu',
            `${REQUESTED_OUTCOME_LABEL[c.requestedOutcome]}${c.requestedAmount != null ? ` xuống ${formatVnd(c.requestedAmount)}` : ''}`,
          ],
          ['Nội dung, lý do', c.content],
          ['Nộp lúc', at(c.submittedAt)],
          ['Hạn thụ lý', day(c.acceptanceDueOn)],
        ]}
      />
      {c.attachments.length > 0 ? (
        <div className="flex flex-col gap-xs">
          <p className="text-body-sm text-muted">Tài liệu kèm theo ({c.attachments.length})</p>
          <div className="flex flex-wrap gap-xs">
            {c.attachments.map((url, index) => (
              <DocumentButton
                key={url}
                label={`Tệp ${index + 1}`}
                fileName={fileNameOf(url)}
                load={() => vendorRegistrationApi.downloadEvidenceFile(url)}
              />
            ))}
          </div>
        </div>
      ) : null}
    </Panel>
  );
}

function ComplaintProgress({ complaint: c }: { complaint: Complaint }) {
  const rows: [string, string | null][] = [
    ['Thụ lý', c.acceptedAt ? `${at(c.acceptedAt)}${c.isComplex ? ' · vụ việc phức tạp' : ''}` : null],
    [c.status === 'NOT_ACCEPTED' ? 'Lý do không thụ lý' : 'Ghi chú thụ lý', c.acceptanceNote],
    ['Hạn giải quyết', day(c.resolutionDueOn)],
    ['Đối thoại', c.dialogueAt ? at(c.dialogueAt) : null],
    ['Biên bản đối thoại', c.dialogueMinutes],
    [
      'Tạm đình chỉ thi hành',
      c.executionSuspendedAt ? `Quyết định ${c.suspensionDecisionNumber ?? ''}, ${at(c.executionSuspendedAt)}` : null,
    ],
    [
      'Kết quả',
      c.outcome
        ? `${DECISION_LABEL[c.outcome]}${c.amendedAmount != null ? `: còn ${formatVnd(c.amendedAmount)}` : ''}`
        : null,
    ],
    ['Quyết định giải quyết', c.resolutionDecisionNumber ? `Số ${c.resolutionDecisionNumber}, ${at(c.resolvedAt)}` : null],
    ['Người ký', c.resolverName ? `${c.resolverName}${c.resolverTitle ? ` (${c.resolverTitle})` : ''}` : null],
    ['Nội dung giải quyết', c.resolutionSummary],
    ['Rút đơn', at(c.withdrawnAt)],
  ];
  if (!rows.some(([, value]) => value)) return null;
  return (
    <Panel title="Quá trình giải quyết">
      <Facts rows={rows} />
    </Panel>
  );
}

/** Refreshes everything a complaint step can change, then says what happened. */
function useComplaintStep<T>(complaintId: number, run: (input: T) => Promise<SanctionActionResult>, after?: () => void) {
  const cache = useQueryClient();
  return useMutation({
    mutationFn: run,
    onSuccess: (result) => {
      showToast(result.message);
      void cache.invalidateQueries({ queryKey: ['ward', 'sanction-complaint', complaintId] });
      void cache.invalidateQueries({ queryKey: ['ward', 'sanction-complaints'] });
      void cache.invalidateQueries({ queryKey: ['ward', 'penalty-refunds'] });
      void cache.invalidateQueries({ queryKey: ['ward', 'revocations'] });
      after?.();
    },
  });
}

function AcceptanceForm({ complaint }: { complaint: Complaint }) {
  const [accept, setAccept] = useState<'ACCEPT' | 'REFUSE'>('ACCEPT');
  const [complex, setComplex] = useState(false);
  const [note, setNote] = useState('');
  const step = useComplaintStep(complaint.complaintId, () =>
    wardSanctionApi.decideAcceptance(complaint.complaintId, {
      accept: accept === 'ACCEPT',
      isComplex: accept === 'ACCEPT' && complex,
      note: note.trim() || null,
    }),
  );
  const refuseWithoutReason = accept === 'REFUSE' && !note.trim();
  return (
    <ActionForm
      title="Thụ lý đơn"
      confirmLabel={accept === 'ACCEPT' ? 'Thụ lý' : 'Không thụ lý'}
      confirmVariant={accept === 'ACCEPT' ? 'approve' : 'civic'}
      disabled={refuseWithoutReason || note.trim().length > SANCTION_LIMITS.note}
      pending={step.isPending}
      error={step.error ? errorMessage(step.error) : null}
      onConfirm={() => step.mutate(undefined)}
    >
      <SegmentedControl
        value={accept}
        onChange={setAccept}
        options={[
          { value: 'ACCEPT', label: 'Thụ lý' },
          { value: 'REFUSE', label: 'Không thụ lý' },
        ]}
      />
      {accept === 'ACCEPT' ? (
        <Checkbox
          label="Vụ việc phức tạp (thời hạn giải quyết 45 ngày thay vì 30 ngày)"
          checked={complex}
          onChange={setComplex}
        />
      ) : null}
      <TextField
        label={accept === 'ACCEPT' ? 'Ghi chú (không bắt buộc)' : 'Lý do không thụ lý (Điều 11 Luật Khiếu nại) *'}
        value={note}
        onChangeText={setNote}
        multiline
        maxLength={SANCTION_LIMITS.note}
        counter={counter(note, SANCTION_LIMITS.note)}
      />
      <p className="text-body-sm text-muted">
        Hộ kinh doanh nhận thông báo thụ lý hoặc không thụ lý (có lý do) ngay trên StreetBiz.
      </p>
    </ActionForm>
  );
}

function DialogueForm({ complaint }: { complaint: Complaint }) {
  const [heldAt, setHeldAt] = useState(() => nowVnLocal());
  const [minutes, setMinutes] = useState('');
  const step = useComplaintStep(
    complaint.complaintId,
    () => wardSanctionApi.recordDialogue(complaint.complaintId, { heldAt: vnLocalToIso(heldAt) ?? '', minutes: minutes.trim() }),
    () => setMinutes(''),
  );
  return (
    <ActionForm
      title={complaint.dialogueAt ? 'Ghi lại biên bản đối thoại' : 'Đối thoại với người khiếu nại'}
      confirmLabel="Lưu biên bản đối thoại"
      confirmVariant="civic"
      disabled={!minutes.trim() || !vnLocalToIso(heldAt) || minutes.trim().length > SANCTION_LIMITS.content}
      pending={step.isPending}
      error={step.error ? errorMessage(step.error) : null}
      onConfirm={() => step.mutate(undefined)}
    >
      <label className="flex flex-col gap-1 text-label text-text">
        Thời điểm đối thoại
        <input
          type="datetime-local"
          value={heldAt}
          max={nowVnLocal()}
          onChange={(e) => setHeldAt(e.target.value)}
          className="h-12 rounded-sm border border-border bg-card px-sm text-body-lg text-text"
        />
      </label>
      <TextField
        label="Biên bản: thành phần, ý kiến các bên, kết quả *"
        value={minutes}
        onChangeText={setMinutes}
        multiline
        maxLength={SANCTION_LIMITS.content}
        counter={counter(minutes, SANCTION_LIMITS.content)}
      />
    </ActionForm>
  );
}

function SuspendForm({ complaint }: { complaint: Complaint }) {
  const [number, setNumber] = useState('');
  const step = useComplaintStep(complaint.complaintId, () =>
    wardSanctionApi.suspendExecution(complaint.complaintId, number.trim()),
  );
  return (
    <ActionForm
      title="Tạm đình chỉ thi hành quyết định xử phạt"
      confirmLabel="Tạm đình chỉ thi hành"
      confirmVariant="civic"
      disabled={!number.trim()}
      pending={step.isPending}
      error={step.error ? errorMessage(step.error) : null}
      onConfirm={() => step.mutate(undefined)}
    >
      <TextField
        label="Số quyết định tạm đình chỉ *"
        value={number}
        onChangeText={setNumber}
        maxLength={SANCTION_LIMITS.number}
      />
      <p className="text-body-sm text-muted">
        Khi xét thấy việc thi hành gây hậu quả khó khắc phục (Điều 35 Luật Khiếu nại). Trong thời gian
        tạm đình chỉ, tiền chậm nộp không tính thêm và hạn nộp phạt được tính lại từ khi có quyết định
        giải quyết.
      </p>
    </ActionForm>
  );
}

function ResolveForm({ complaint }: { complaint: Complaint }) {
  const [outcome, setOutcome] = useState<ComplaintDecision>('UPHELD');
  const [number, setNumber] = useState('');
  const [summary, setSummary] = useState('');
  const [amount, setAmount] = useState<number | null>(null);
  const step = useComplaintStep(complaint.complaintId, () =>
    wardSanctionApi.resolve(complaint.complaintId, {
      outcome,
      decisionNumber: number.trim(),
      summary: summary.trim(),
      amendedAmount: outcome === 'AMENDED' ? amount : null,
    }),
  );
  const current = complaint.targetAmount ?? 0;
  const amountError =
    outcome === 'AMENDED' && amount != null && (amount <= 0 || amount >= current)
      ? `Phải lớn hơn 0 và nhỏ hơn ${formatVnd(current)}.`
      : undefined;
  const options: { value: ComplaintDecision; label: string; description: string }[] = [
    { value: 'UPHELD', label: DECISION_LABEL.UPHELD, description: 'Khiếu nại không có căn cứ; quyết định được thi hành tiếp.' },
    ...(complaint.targetType === 'PENALTY'
      ? [{ value: 'AMENDED' as const, label: 'Sửa (giảm) tiền phạt', description: 'Giảm số tiền phạt. Phần đã nộp thừa được Kho bạc hoàn.' }]
      : []),
    {
      value: 'ANNULLED',
      label: DECISION_LABEL.ANNULLED,
      description:
        complaint.targetType === 'PENALTY'
          ? 'Huỷ quyết định xử phạt. Tiền đã nộp được Kho bạc hoàn; vi phạm không còn tính vào ngưỡng thu hồi.'
          : 'Huỷ quyết định thu hồi: trả lại ô nếu ô còn trống, nếu không thì hoàn tiền thuê của thời gian còn lại.',
    },
  ];
  return (
    <ActionForm
      title="Quyết định giải quyết khiếu nại"
      confirmLabel="Ban hành quyết định"
      confirmVariant="civic"
      disabled={
        !number.trim() ||
        !summary.trim() ||
        summary.trim().length > SANCTION_LIMITS.content ||
        (outcome === 'AMENDED' && (amount == null || Boolean(amountError)))
      }
      pending={step.isPending}
      error={step.error ? errorMessage(step.error) : null}
      onConfirm={() => step.mutate(undefined)}
    >
      <SelectField<ComplaintDecision> label="Kết quả" value={outcome} onChange={setOutcome} options={options} />
      {outcome === 'AMENDED' ? (
        <MoneyInput
          label="Số tiền phạt sau khi sửa *"
          value={amount}
          onChange={setAmount}
          error={amountError}
          helperText={`Theo quyết định hiện tại: ${formatVnd(current)}.`}
        />
      ) : null}
      <TextField
        label="Số quyết định giải quyết *"
        value={number}
        onChangeText={setNumber}
        maxLength={SANCTION_LIMITS.number}
      />
      <TextField
        label="Kết quả xác minh, đối thoại và kết luận (Điều 31) *"
        value={summary}
        onChangeText={setSummary}
        multiline
        maxLength={SANCTION_LIMITS.content}
        counter={counter(summary, SANCTION_LIMITS.content)}
      />
      <p className="text-body-sm text-muted">
        Quyết định được gửi cho hộ kinh doanh. Nếu không đồng ý, hộ khiếu nại lần hai đến Chủ tịch UBND
        cấp tỉnh trong 30 ngày hoặc khởi kiện ra Toà án.
      </p>
    </ActionForm>
  );
}
