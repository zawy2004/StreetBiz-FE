import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useParams } from 'react-router-dom';

import { formatVnd } from '@/components/common';
import { ErrorState, Skeleton, showToast } from '@/components/feedback';
import { TextField } from '@/components/forms';
import { AppHeader, Screen } from '@/components/layout';
import { errorMessage } from '@/core/api';
import { WardGate } from '@/features/ward-administration/components/WardGate';
import {
  ActionForm,
  DocumentButton,
  Facts,
  NextStep,
  Panel,
  RevocationStatusChip,
  SettlementCard,
} from '../components/SanctionParts';
import { SANCTION_LIMITS, wardSanctionApi, type Revocation } from '../sanction-api';
import { at, counter, day, revocationDocName, todayVn } from '../sanction-view';
import { useWardAuthority } from '../useWardAuthority';

/**
 * One revocation as the ward works it: the notice and the household's explanation, then the
 * decision (blocked while the time to explain is open, and for a public-interest revocation until
 * 30 days after the notice unless it is urgent), or withdrawing the notice. Once decided: the money
 * it froze, the rent refund the ward records, and any complaint against it.
 */
export function WardRevocationDetailScreen() {
  const { revocationId } = useParams<{ revocationId: string }>();
  const id = Number(revocationId);
  const revocation = useQuery({
    queryKey: ['ward', 'revocation', id],
    queryFn: () => wardSanctionApi.revocation(id),
    enabled: Number.isInteger(id) && id > 0,
    retry: false,
  });

  return (
    <WardGate>
      <Screen width="wide">
        {revocation.isPending ? (
          <div role="status" aria-label="Đang tải hồ sơ thu hồi" className="flex flex-col gap-md">
            <Skeleton className="h-10 w-2/3" />
            <Skeleton className="h-48 w-full" />
          </div>
        ) : revocation.isError || !revocation.data ? (
          <>
            <AppHeader title="Hồ sơ thu hồi" back />
            <ErrorState
              message={revocation.isError ? errorMessage(revocation.error) : 'Không tìm thấy hồ sơ thu hồi.'}
              onRetry={revocation.isError ? () => void revocation.refetch() : undefined}
            />
          </>
        ) : (
          <RevocationCase revocation={revocation.data} />
        )}
      </Screen>
    </WardGate>
  );
}

function RevocationCase({ revocation: r }: { revocation: Revocation }) {
  const { canDecide } = useWardAuthority();
  const owesRent =
    (r.status === 'DECIDED' || (r.status === 'ANNULLED' && r.restored === false)) &&
    r.settlement.rentRefund > 0 &&
    !r.rentRefundedAt;

  return (
    <>
      <AppHeader
        title={`Thu hồi ô ${r.slotCode ?? ''}`.trim()}
        subtitle={`${r.vendorName ?? 'Hộ kinh doanh'} · Giấy phép #${r.permitId}`}
        back
        right={<RevocationStatusChip status={r.status} />}
      />
      <NextStep text={r.nextStep} />
      <div className="grid items-start gap-md xl:grid-cols-12 xl:gap-lg">
        <div className="flex flex-col gap-md xl:col-span-7">
          <Panel title="Thông báo dự kiến thu hồi">
            <Facts
              rows={[
                ['Loại thu hồi', r.kindLabel],
                ['Hành vi / sự việc', r.grounds],
                ['Căn cứ', r.legalBasis],
                ['Dựa trên ngưỡng vi phạm', r.basedOnThreshold ? 'Có' : null],
                ['Thông báo lúc', at(r.noticedAt)],
                [
                  'Hình thức giải trình',
                  r.explanationMethod === 'DIRECT' ? 'Trực tiếp (2 ngày làm việc)' : 'Bằng văn bản (5 ngày làm việc)',
                ],
                ['Hạn giải trình', day(r.explanationDueOn)],
              ]}
            />
          </Panel>
          <Panel
            title="Giải trình của hộ kinh doanh"
            tone={r.explainedAt ? undefined : r.status === 'NOTICED' ? 'pending' : undefined}
          >
            {r.explainedAt ? (
              <Facts
                rows={[
                  ['Gửi lúc', at(r.explainedAt)],
                  ['Nội dung', r.explanationText],
                ]}
              />
            ) : (
              <p className="text-body-md text-text">
                {r.status === 'NOTICED'
                  ? `Chưa có giải trình. Hộ kinh doanh còn hạn đến hết ngày ${day(r.explanationDueOn)}.`
                  : 'Hộ kinh doanh không gửi giải trình.'}
              </p>
            )}
          </Panel>
          {r.decisionNumber || r.closedAt ? (
            <Panel title="Quyết định">
              <Facts
                rows={[
                  ['Số quyết định', r.decisionNumber],
                  ['Ngày quyết định', at(r.decidedAt)],
                  ['Người ký', r.signerName ? `${r.signerName}${r.signerTitle ? ` (${r.signerTitle})` : ''}` : null],
                  ['Ý kiến về giải trình, lý do', r.decisionReasoning],
                  ['Lý do cấp bách', r.urgentReason],
                  ['Có hiệu lực từ', day(r.effectiveOn)],
                  ['Hạn bàn giao ô', day(r.handoverDueOn)],
                  ['Hoàn tiền thuê', r.rentRefundedAt ? `${at(r.rentRefundedAt)} · chứng từ ${r.rentRefundReference ?? ''}` : null],
                  ['Tiền cọc', r.depositRefunded ? 'Đã hoàn (xem Thu phí → hợp đồng)' : null],
                  ['Đóng hồ sơ', r.closedAt ? `${at(r.closedAt)}${r.closeReason ? `: ${r.closeReason}` : ''}` : null],
                  [
                    'Sau khi huỷ quyết định',
                    r.restored === true ? 'Đã trả lại ô cho hộ' : r.restored === false ? 'Ô đã giao cho hộ khác, hoàn tiền thuê thời gian còn lại' : null,
                  ],
                ]}
              />
              {r.openComplaintId ? (
                <Link className="text-body-md font-semibold text-primary underline" to={`/ward/complaints/${r.openComplaintId}`}>
                  Quyết định đang bị khiếu nại (đơn #{r.openComplaintId})
                </Link>
              ) : null}
            </Panel>
          ) : null}
        </div>
        <div className="flex flex-col gap-md xl:col-span-5">
          <SettlementCard settlement={r.settlement} />
          {r.status === 'NOTICED' && canDecide ? (
            <>
              <DecideForm revocation={r} />
              <WithdrawForm revocation={r} />
            </>
          ) : null}
          {r.status === 'NOTICED' && canDecide === false ? (
            <Panel title="Cần người có thẩm quyền" tone="pending">
              <p className="text-body-md text-text">
                Quyết định hoặc rút thông báo thu hồi do Chủ tịch, Phó Chủ tịch UBND phường hoặc người được giao thực hiện.
              </p>
            </Panel>
          ) : null}
          {owesRent ? <RentRefundForm revocation={r} /> : null}
          <Panel title="Văn bản">
            <div className="flex flex-wrap gap-xs">
              <DocumentButton
                label="Thông báo dự kiến thu hồi"
                fileName={revocationDocName(r.revocationId, 'notice')}
                load={() => wardSanctionApi.revocationDocument(r.revocationId, 'notice')}
              />
              {r.decisionNumber ? (
                <DocumentButton
                  label="Quyết định thu hồi"
                  fileName={revocationDocName(r.revocationId, 'decision')}
                  load={() => wardSanctionApi.revocationDocument(r.revocationId, 'decision')}
                />
              ) : null}
            </div>
          </Panel>
        </div>
      </div>
    </>
  );
}

function useRevocationStep<T>(revocationId: number, run: (input: T) => Promise<{ message: string }>) {
  const cache = useQueryClient();
  return useMutation({
    mutationFn: run,
    onSuccess: (result) => {
      showToast(result.message);
      void cache.invalidateQueries({ queryKey: ['ward', 'revocation', revocationId] });
      void cache.invalidateQueries({ queryKey: ['ward', 'revocations'] });
    },
  });
}

function DecideForm({ revocation: r }: { revocation: Revocation }) {
  const [number, setNumber] = useState('');
  const [reasoning, setReasoning] = useState('');
  const [urgent, setUrgent] = useState('');
  const step = useRevocationStep(r.revocationId, () =>
    wardSanctionApi.decide(r.revocationId, {
      decisionNumber: number.trim(),
      reasoning: reasoning.trim(),
      urgentReason: urgent.trim() || null,
    }),
  );
  // Only the 30-day notice of a public-interest revocation gives way to an urgent reason; an open
  // time to explain never does.
  const urgentHelps = r.kind === 'PUBLIC_INTEREST';
  const explanationOpen = !r.explainedAt && todayVn() <= r.explanationDueOn;
  const blocked = r.decideBlockedReason && !(urgentHelps && urgent.trim() && !explanationOpen);
  return (
    <ActionForm
      title="Bước 2: Quyết định thu hồi"
      confirmLabel="Ra quyết định thu hồi"
      confirmVariant="danger"
      disabled={
        Boolean(blocked) ||
        !number.trim() ||
        !reasoning.trim() ||
        reasoning.trim().length > SANCTION_LIMITS.content
      }
      pending={step.isPending}
      error={step.error ? errorMessage(step.error) : null}
      onConfirm={() => step.mutate(undefined)}
    >
      {r.decideBlockedReason ? (
        <p className="rounded-[12px] bg-card px-sm py-xs text-body-md font-semibold text-text ring-1 ring-border">
          {r.decideBlockedReason}
        </p>
      ) : null}
      <TextField label="Số quyết định thu hồi *" value={number} onChangeText={setNumber} maxLength={SANCTION_LIMITS.number} />
      <TextField
        label="Ý kiến về giải trình và lý do quyết định *"
        value={reasoning}
        onChangeText={setReasoning}
        multiline
        maxLength={SANCTION_LIMITS.content}
        counter={counter(reasoning, SANCTION_LIMITS.content)}
      />
      {urgentHelps ? (
        <TextField
          label="Lý do cấp bách (nếu quyết định trước 30 ngày)"
          value={urgent}
          onChangeText={setUrgent}
          multiline
          maxLength={SANCTION_LIMITS.urgentReason}
        />
      ) : null}
      <p className="text-body-sm text-muted">
        Quyết định chốt số tiền ở bên. Ô trở lại trống, các kỳ phí chưa bắt đầu bị huỷ; hộ bàn giao ô trong
        3 ngày và nhận lại cọc trong 15 ngày sau đó. Hộ có 90 ngày để khiếu nại.
        {r.settlement.rentRefund > 0 ? ` Phường hoàn ${formatVnd(r.settlement.rentRefund)} tiền thuê.` : ''}
      </p>
    </ActionForm>
  );
}

function WithdrawForm({ revocation: r }: { revocation: Revocation }) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState('');
  const step = useRevocationStep(r.revocationId, () => wardSanctionApi.withdraw(r.revocationId, reason.trim()));
  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="self-start text-body-md font-semibold text-primary underline"
      >
        Không thu hồi nữa (rút thông báo)
      </button>
    );
  }
  return (
    <ActionForm
      title="Rút thông báo dự kiến thu hồi"
      confirmLabel="Rút thông báo"
      confirmVariant="civic"
      disabled={!reason.trim() || reason.trim().length > SANCTION_LIMITS.note}
      pending={step.isPending}
      error={step.error ? errorMessage(step.error) : null}
      onConfirm={() => step.mutate(undefined)}
      onCancel={() => setOpen(false)}
    >
      <TextField
        label="Lý do (ví dụ: giải trình được chấp nhận) *"
        value={reason}
        onChangeText={setReason}
        multiline
        maxLength={SANCTION_LIMITS.note}
      />
    </ActionForm>
  );
}

function RentRefundForm({ revocation: r }: { revocation: Revocation }) {
  const [reference, setReference] = useState('');
  const step = useRevocationStep(r.revocationId, () => wardSanctionApi.recordRentRefund(r.revocationId, reference.trim()));
  return (
    <ActionForm
      title={`Ghi nhận đã hoàn ${formatVnd(r.settlement.rentRefund)} tiền thuê`}
      confirmLabel="Ghi nhận đã hoàn"
      confirmVariant="civic"
      disabled={!reference.trim()}
      pending={step.isPending}
      error={step.error ? errorMessage(step.error) : null}
      onConfirm={() => step.mutate(undefined)}
    >
      <TextField
        label="Mã giao dịch / số chứng từ chuyển khoản *"
        value={reference}
        onChangeText={setReference}
        maxLength={100}
      />
      <p className="text-body-sm text-muted">
        Phường chuyển từ tài khoản thu phí của phường sang tài khoản của hộ rồi ghi mã giao dịch ở đây.
      </p>
    </ActionForm>
  );
}
