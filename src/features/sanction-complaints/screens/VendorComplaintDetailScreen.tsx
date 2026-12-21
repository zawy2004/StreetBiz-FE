import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useParams } from 'react-router-dom';

import { formatVnd } from '@/components/common';
import { ErrorState, Skeleton, showToast } from '@/components/feedback';
import { TextField } from '@/components/forms';
import { AppHeader, Screen } from '@/components/layout';
import { errorMessage } from '@/core/api';
import { isLiveApi } from '@/core/config/env';
import {
  ActionForm,
  ComplaintStatusChip,
  DocumentButton,
  Facts,
  LiveOnlyNotice,
  NextStep,
  Panel,
} from '../components/SanctionParts';
import { VendorRefundCard } from '../components/VendorRefundCard';
import { SANCTION_LIMITS, vendorSanctionApi, type Complaint } from '../sanction-api';
import {
  DECISION_LABEL,
  REQUESTED_OUTCOME_LABEL,
  at,
  complaintDocName,
  day,
  deadlineLine,
  isOpenComplaint,
} from '../sanction-view';

/** The household's own complaint: where it stands, the ward's answers, the documents, and withdrawing it. */
export function VendorComplaintDetailScreen() {
  const { complaintId } = useParams<{ complaintId: string }>();
  const id = Number(complaintId);
  const complaint = useQuery({
    queryKey: ['vendor', 'sanction-complaint', id],
    queryFn: () => vendorSanctionApi.complaint(id),
    enabled: isLiveApi && Number.isInteger(id) && id > 0,
    retry: false,
  });

  if (!isLiveApi) {
    return (
      <Screen>
        <AppHeader title="Đơn khiếu nại" back />
        <LiveOnlyNotice what="Đơn khiếu nại" />
      </Screen>
    );
  }

  return (
    <Screen>
      {complaint.isPending ? (
        <Skeleton className="h-[240px] w-full !rounded-[20px]" />
      ) : complaint.isError || !complaint.data ? (
        <>
          <AppHeader title="Đơn khiếu nại" back />
          <ErrorState
            message={complaint.isError ? errorMessage(complaint.error) : 'Không tìm thấy đơn khiếu nại.'}
            onRetry={complaint.isError ? () => void complaint.refetch() : undefined}
          />
        </>
      ) : (
        <MyComplaint complaint={complaint.data} />
      )}
    </Screen>
  );
}

function MyComplaint({ complaint: c }: { complaint: Complaint }) {
  const open = isOpenComplaint(c.status);
  const deadline = open ? deadlineLine(c.daysLeft, c.currentDueOn, c.overdue) : '';
  return (
    <>
      <AppHeader title={`Đơn khiếu nại #${c.complaintId}`} subtitle={c.targetTitle} back right={<ComplaintStatusChip status={c.status} />} />
      <NextStep text={deadline ? `${c.nextStep} ${deadline}.` : c.nextStep} overdue={c.overdue} />
      <Panel title="Đơn của bạn">
        <Facts
          rows={[
            ['Quyết định bị khiếu nại', `${c.targetTitle}${c.targetDecisionNumber ? ` (số ${c.targetDecisionNumber})` : ''}`],
            ['Ngày quyết định', day(c.decisionDate)],
            ['Số tiền theo quyết định', c.targetAmount != null ? formatVnd(c.targetAmount) : null],
            [
              'Bạn đề nghị',
              `${REQUESTED_OUTCOME_LABEL[c.requestedOutcome]}${c.requestedAmount != null ? ` xuống ${formatVnd(c.requestedAmount)}` : ''}`,
            ],
            ['Nội dung', c.content],
            ['Tài liệu kèm theo', c.attachments.length > 0 ? `${c.attachments.length} tệp` : null],
            ['Gửi lúc', at(c.submittedAt)],
          ]}
        />
      </Panel>
      <Panel title="Phường giải quyết">
        <Facts
          rows={[
            ['Hạn thụ lý', c.acceptedAt || c.status !== 'SUBMITTED' ? null : day(c.acceptanceDueOn)],
            ['Thụ lý', c.acceptedAt ? `${at(c.acceptedAt)}${c.isComplex ? ' · vụ việc phức tạp' : ''}` : null],
            [c.status === 'NOT_ACCEPTED' ? 'Lý do không thụ lý' : 'Ghi chú', c.acceptanceNote],
            ['Hạn giải quyết', day(c.resolutionDueOn)],
            ['Đối thoại', at(c.dialogueAt)],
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
          ]}
        />
        {c.status === 'RESOLVED' && c.outcome !== 'ANNULLED' ? (
          <p className="text-body-sm text-muted">
            Không đồng ý với quyết định giải quyết, bạn khiếu nại lần hai đến Chủ tịch UBND thành phố trong 30
            ngày hoặc khởi kiện ra Toà án (ngoài StreetBiz).
          </p>
        ) : null}
      </Panel>
      {c.refund ? <VendorRefundCard refund={c.refund} /> : null}
      <Panel title="Văn bản">
        <div className="flex flex-wrap gap-xs">
          <DocumentButton
            label="Đơn khiếu nại"
            fileName={complaintDocName(c.complaintId, 'application')}
            load={() => vendorSanctionApi.complaintDocument(c.complaintId, 'application')}
          />
          {c.acceptedAt || c.status === 'NOT_ACCEPTED' || c.status === 'RESOLVED' ? (
            <DocumentButton
              label={c.status === 'NOT_ACCEPTED' ? 'Thông báo không thụ lý' : 'Thông báo thụ lý'}
              fileName={complaintDocName(c.complaintId, 'acceptance')}
              load={() => vendorSanctionApi.complaintDocument(c.complaintId, 'acceptance')}
            />
          ) : null}
          {c.status === 'RESOLVED' ? (
            <DocumentButton
              label="Quyết định giải quyết"
              fileName={complaintDocName(c.complaintId, 'resolution')}
              load={() => vendorSanctionApi.complaintDocument(c.complaintId, 'resolution')}
            />
          ) : null}
        </div>
      </Panel>
      {open ? <WithdrawForm complaintId={c.complaintId} /> : null}
    </>
  );
}

function WithdrawForm({ complaintId }: { complaintId: number }) {
  const cache = useQueryClient();
  const [opened, setOpened] = useState(false);
  const [reason, setReason] = useState('');
  const withdraw = useMutation({
    mutationFn: () => vendorSanctionApi.withdraw(complaintId, reason.trim() || null),
    onSuccess: (result) => {
      showToast(result.message);
      void cache.invalidateQueries({ queryKey: ['vendor', 'sanction-complaint', complaintId] });
      void cache.invalidateQueries({ queryKey: ['vendor', 'sanction-complaints'] });
      void cache.invalidateQueries({ queryKey: ['vendor', 'complaint-targets'] });
    },
  });
  if (!opened) {
    return (
      <button type="button" onClick={() => setOpened(true)} className="self-start text-body-md font-semibold text-primary underline">
        Rút đơn khiếu nại
      </button>
    );
  }
  return (
    <ActionForm
      title="Rút đơn khiếu nại"
      confirmLabel="Rút đơn"
      confirmVariant="civic"
      disabled={reason.trim().length > SANCTION_LIMITS.note}
      pending={withdraw.isPending}
      error={withdraw.error ? errorMessage(withdraw.error) : null}
      onConfirm={() => withdraw.mutate()}
      onCancel={() => setOpened(false)}
    >
      <TextField label="Lý do (không bắt buộc)" value={reason} onChangeText={setReason} multiline maxLength={SANCTION_LIMITS.note} />
      <p className="text-body-sm text-muted">
        Sau khi rút, phường dừng giải quyết. Bạn vẫn có thể khiếu nại lại nếu còn trong thời hạn 90 ngày.
      </p>
    </ActionForm>
  );
}
