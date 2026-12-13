import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router-dom';

import { formatVnd } from '@/components/common';
import { EmptyState, ErrorState, Skeleton, showToast } from '@/components/feedback';
import { FilterChips, TextField } from '@/components/forms';
import { AppHeader, Screen } from '@/components/layout';
import { errorMessage } from '@/core/api';
import { WardGate } from '@/features/ward-administration/components/WardGate';
import { DateInput } from '@/features/ward-administration/components/ConfigFields';
import {
  ActionForm,
  NextStep,
  Panel,
  RefundFacts,
  RefundStatusChip,
  WardSanctionTabs,
} from '../components/SanctionParts';
import { SANCTION_LIMITS, wardSanctionApi, type PenaltyRefund } from '../sanction-api';
import { todayVn } from '../sanction-view';
import { useWardAuthority } from '../useWardAuthority';

type View = 'TODO' | 'WAITING' | 'DONE' | 'ALL';

/** The ward acts on AWAITING_ORDER (the order), ORDER_SENT and DISPUTED (the Treasury's reference). */
const forWard = (r: PenaltyRefund) =>
  r.status === 'AWAITING_ORDER' || r.status === 'ORDER_SENT' || r.status === 'DISPUTED';

const matches = (view: View, r: PenaltyRefund) =>
  view === 'ALL' ||
  (view === 'TODO' && forWard(r)) ||
  (view === 'WAITING' && (r.status === 'AWAITING_ACCOUNT' || r.status === 'REFUNDED')) ||
  (view === 'DONE' && r.status === 'CONFIRMED');

/**
 * Fines a changed decision no longer owes (a complaint resolved, or the decider's own correction):
 * the money sits with the State Treasury, so the ward issues the refund order (Lệnh hoàn trả khoản
 * thu NSNN) once the household gave its account, then records the Treasury's reference. The
 * household confirms it got the money, or says it did not.
 */
export function WardPenaltyRefundsScreen() {
  const [view, setView] = useState<View>('TODO');
  const list = useQuery({ queryKey: ['ward', 'penalty-refunds'], queryFn: () => wardSanctionApi.refunds() });
  const all = list.data ?? [];
  const count = (v: View) => all.filter((r) => matches(v, r)).length;
  const shown = all
    .filter((r) => matches(view, r))
    .sort((a, b) => Number(b.orderOverdue) - Number(a.orderOverdue) || b.createdAt.localeCompare(a.createdAt));

  return (
    <WardGate>
      <Screen width="wide">
        <AppHeader
          title="Hoàn tiền phạt"
          subtitle="Tiền phạt đã nộp vào Kho bạc mà quyết định bị huỷ hoặc sửa giảm. Phường lập Lệnh hoàn trả gửi Kho bạc; Kho bạc chuyển thẳng vào tài khoản của hộ."
        />
        <WardSanctionTabs active="/ward/penalty-refunds" />
        <FilterChips
          value={view}
          onChange={setView}
          options={[
            { value: 'TODO', label: 'Phường cần làm', count: count('TODO') },
            { value: 'WAITING', label: 'Chờ hộ kinh doanh', count: count('WAITING') },
            { value: 'DONE', label: 'Đã xong', count: count('DONE') },
            { value: 'ALL', label: 'Tất cả', count: all.length },
          ]}
        />
        {list.isPending ? (
          <div role="status" aria-label="Đang tải khoản hoàn" className="flex flex-col gap-sm">
            <Skeleton className="h-[160px] w-full !rounded-[20px]" />
          </div>
        ) : list.isError ? (
          <ErrorState message={errorMessage(list.error)} onRetry={() => void list.refetch()} />
        ) : shown.length === 0 ? (
          <EmptyState icon="check-circle-outline" title="Không có khoản nào" description="Không có khoản hoàn tiền phạt ở mục này." />
        ) : (
          <ul className="flex flex-col gap-md">
            {shown.map((refund) => (
              <li key={refund.refundId}>
                <RefundCard refund={refund} />
              </li>
            ))}
          </ul>
        )}
      </Screen>
    </WardGate>
  );
}

function RefundCard({ refund }: { refund: PenaltyRefund }) {
  const { canDecide } = useWardAuthority();
  return (
    <Panel
      title={`${refund.vendorName ?? 'Hộ kinh doanh'} · ${formatVnd(refund.total)}`}
      description={
        <>
          Khoản hoàn #{refund.refundId}
          {refund.complaintId ? (
            <>
              {' '}· theo{' '}
              <Link className="font-semibold text-primary underline" to={`/ward/complaints/${refund.complaintId}`}>
                đơn khiếu nại #{refund.complaintId}
              </Link>
            </>
          ) : ' · phường tự huỷ / sửa quyết định'}
        </>
      }
    >
      <div className="flex flex-wrap items-center gap-xs">
        <RefundStatusChip status={refund.status} />
        <span className="text-body-sm text-muted">{refund.statusLabel}</span>
      </div>
      <NextStep text={refund.nextStep} overdue={refund.orderOverdue} />
      <RefundFacts refund={refund} />
      {refund.status === 'AWAITING_ORDER' ? (
        canDecide ? (
          <OrderForm refund={refund} />
        ) : canDecide === false ? (
          <p className="text-body-sm text-muted">
            Lệnh hoàn trả do người đã ra quyết định (Chủ tịch, Phó Chủ tịch UBND phường hoặc người được giao) ký.
          </p>
        ) : null
      ) : null}
      {refund.status === 'ORDER_SENT' || refund.status === 'DISPUTED' ? <TreasuryForm refund={refund} /> : null}
    </Panel>
  );
}

function useRefundStep<T>(run: (input: T) => Promise<{ message: string }>) {
  const cache = useQueryClient();
  return useMutation({
    mutationFn: run,
    onSuccess: (result) => {
      showToast(result.message);
      void cache.invalidateQueries({ queryKey: ['ward', 'penalty-refunds'] });
      void cache.invalidateQueries({ queryKey: ['ward', 'sanction-complaint'] });
    },
  });
}

function OrderForm({ refund }: { refund: PenaltyRefund }) {
  const [number, setNumber] = useState('');
  const [issuedOn, setIssuedOn] = useState(todayVn());
  const step = useRefundStep(() =>
    wardSanctionApi.recordOrder(refund.refundId, { orderNumber: number.trim(), issuedOn }),
  );
  return (
    <ActionForm
      title="Ghi Lệnh hoàn trả đã gửi Kho bạc"
      confirmLabel="Ghi nhận lệnh hoàn trả"
      confirmVariant="civic"
      disabled={!number.trim() || !issuedOn}
      pending={step.isPending}
      error={step.error ? errorMessage(step.error) : null}
      onConfirm={() => step.mutate(undefined)}
    >
      <TextField
        label="Số Lệnh hoàn trả khoản thu NSNN *"
        value={number}
        onChangeText={setNumber}
        maxLength={SANCTION_LIMITS.number}
      />
      <DateInput label="Ngày lập lệnh" value={issuedOn} onChange={setIssuedOn} max={todayVn()} />
      <p className="text-body-sm text-muted">
        Lệnh ghi tài khoản hộ đã nhập: {refund.accountHolder} · {refund.accountNumber} · {refund.bankName}.
      </p>
    </ActionForm>
  );
}

function TreasuryForm({ refund }: { refund: PenaltyRefund }) {
  const [reference, setReference] = useState('');
  const [refundedOn, setRefundedOn] = useState(todayVn());
  const step = useRefundStep(() =>
    wardSanctionApi.recordTreasuryRefund(refund.refundId, { reference: reference.trim(), refundedOn }),
  );
  return (
    <ActionForm
      title={refund.status === 'DISPUTED' ? 'Kho bạc đã hoàn lại (sau khi hộ báo chưa nhận)' : 'Kho bạc đã hoàn tiền'}
      confirmLabel="Ghi nhận chứng từ Kho bạc"
      confirmVariant="civic"
      disabled={!reference.trim() || !refundedOn}
      pending={step.isPending}
      error={step.error ? errorMessage(step.error) : null}
      onConfirm={() => step.mutate(undefined)}
    >
      <TextField label="Số chứng từ hoàn trả của Kho bạc *" value={reference} onChangeText={setReference} maxLength={100} />
      <DateInput label="Ngày Kho bạc hoàn" value={refundedOn} onChange={setRefundedOn} max={todayVn()} />
      <p className="text-body-sm text-muted">Hộ kinh doanh được báo để kiểm tra tài khoản và xác nhận đã nhận tiền.</p>
    </ActionForm>
  );
}
