import { useState } from 'react';
import { Link } from 'react-router-dom';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { formatVnd, Pagination } from '@/components/common';
import { ConfirmDialog, EmptyState, ErrorState, Skeleton, showToast } from '@/components/feedback';
import { FilterChips, TextField } from '@/components/forms';
import { AppHeader, Screen } from '@/components/layout';
import { PanelButton } from '../components/AdminParts';
import { formatDateTime, waitText } from '../components/admin-format';
import { PlatformConnection } from '../components/PlatformConnection';
import {
  platformApi,
  PlatformApiError,
  type PlatformRefund,
  type RefundStatus,
} from '../platform-api';

const PAGE_SIZE = 20;
const KEY = ['platform', 'refunds'] as const;

const REASON_LABEL: Record<PlatformRefund['refundReason'], string> = {
  ORDER_REJECTED: 'Hộ kinh doanh từ chối đơn',
  ORDER_CANCELLED: 'Đơn bị huỷ sau khi thanh toán',
  COMPLAINT_RESOLVED: 'Khiếu nại được chấp thuận',
};

const STATUS_LABEL: Record<RefundStatus, string> = {
  PENDING: 'Chờ hoàn',
  SUCCESS: 'Đã hoàn',
  FAILED: 'Thất bại',
};

export function RefundsScreen() {
  return (
    <PlatformConnection>
      <RefundsContent />
    </PlatformConnection>
  );
}

function RefundsContent() {
  const queryClient = useQueryClient();
  const [status, setStatus] = useState<RefundStatus | 'ALL'>('PENDING');
  const [page, setPage] = useState(1);
  const [marking, setMarking] = useState<PlatformRefund>();

  const params = { status: status === 'ALL' ? undefined : status, page, pageSize: PAGE_SIZE };
  const refunds = useQuery({
    queryKey: [...KEY, params],
    queryFn: () => platformApi.refunds(params),
    placeholderData: keepPreviousData,
  });
  const reload = () => {
    void queryClient.invalidateQueries({ queryKey: KEY });
    // The dashboard counts pending refunds.
    void queryClient.invalidateQueries({ queryKey: ['platform', 'dashboard'] });
  };

  const data = refunds.data;
  const totalPages = data ? Math.max(1, Math.ceil(data.totalCount / data.pageSize)) : 1;

  return (
    <Screen width="wide">
      <AppHeader
        title="Hoàn tiền đơn hàng"
        subtitle="Các khoản phải trả lại người mua khi đơn bị từ chối, bị huỷ sau khi thanh toán hoặc khiếu nại được chấp thuận. Đơn payOS do hộ kinh doanh tự chuyển trả (quản trị viên theo dõi hạn và xác nhận của người mua); khoản qua ví MoMo/ZaloPay thì quản trị viên ghi nhận kèm mã giao dịch."
      />

      <div className="overflow-hidden rounded-[20px] bg-card shadow-card ring-1 ring-border/80">
        <div className="border-b border-border px-md py-sm">
          <FilterChips
            value={status}
            onChange={(value) => {
              setStatus(value);
              setPage(1);
            }}
            options={[
              { value: 'PENDING', label: 'Chờ hoàn' },
              { value: 'SUCCESS', label: 'Đã hoàn' },
              { value: 'FAILED', label: 'Thất bại' },
              { value: 'ALL', label: 'Tất cả' },
            ]}
          />
        </div>

        {refunds.isPending ? (
          <div
            role="status"
            aria-label="Đang tải khoản hoàn tiền"
            className="flex flex-col gap-sm p-md"
          >
            {[0, 1, 2].map((i) => (
              <Skeleton key={i} className="h-14 w-full" />
            ))}
          </div>
        ) : refunds.isError ? (
          <ErrorState
            message={
              refunds.error instanceof PlatformApiError
                ? refunds.error.message
                : 'Không tải được danh sách hoàn tiền.'
            }
            onRetry={() => void refunds.refetch()}
          />
        ) : !data || data.items.length === 0 ? (
          <EmptyState
            icon="cash-multiple"
            title={
              status === 'PENDING' ? 'Không còn khoản nào chờ hoàn' : 'Không có khoản hoàn tiền nào'
            }
          />
        ) : (
          <ul aria-label="Danh sách hoàn tiền" className="divide-y divide-border">
            {data.items.map((refund) => (
              <RefundRow key={refund.refundId} refund={refund} onMark={() => setMarking(refund)} />
            ))}
          </ul>
        )}
      </div>

      {data && data.totalCount > 0 ? (
        <Pagination
          page={page}
          totalPages={totalPages}
          onChange={setPage}
          busy={refunds.isFetching}
          caption={`Khoản ${(page - 1) * data.pageSize + 1}–${(page - 1) * data.pageSize + data.items.length} trên ${data.totalCount}`}
        />
      ) : null}

      {marking ? (
        <MarkRefundedDialog
          refund={marking}
          onClose={() => setMarking(undefined)}
          onDone={() => {
            setMarking(undefined);
            showToast(`Đã ghi nhận hoàn tiền đơn ${marking.orderCode}`);
            reload();
          }}
          onStale={reload}
        />
      ) : null}
    </Screen>
  );
}

function RefundRow({ refund, onMark }: { refund: PlatformRefund; onMark: () => void }) {
  const pending = refund.status === 'PENDING';
  return (
    <li
      className={`flex flex-col gap-sm px-md py-sm lg:flex-row lg:items-center ${refund.overdue ? 'bg-[#FDEBEA]/50 dark:bg-[#3A1414]/50' : ''}`}
    >
      <div className="min-w-0 flex-1">
        <p className="flex flex-wrap items-center gap-xs text-[15px] font-semibold text-text">
          <span className="font-tabular">{formatVnd(refund.amount)}</span>
          <span className="text-muted">·</span>
          <span>Đơn {refund.orderCode}</span>
          <StatusBadge status={refund.status} />
          {refund.overdue ? <OverdueBadge /> : null}
        </p>
        <p className="mt-0.5 text-body-sm text-muted">
          {refund.customerName ?? 'Người mua'} · {refund.storefrontName} ·{' '}
          {REASON_LABEL[refund.refundReason]}
          {refund.complaintId ? (
            <>
              {' '}
              ·{' '}
              <Link
                to={`/platform/moderation/complaints/${refund.complaintId}`}
                className="text-primary underline-offset-2 hover:underline"
              >
                Xem khiếu nại
              </Link>
            </>
          ) : null}
        </p>
        <p className="mt-0.5 text-body-sm text-muted">
          Thanh toán qua {refund.provider} · Yêu cầu {formatDateTime(refund.requestedAt)}
          {pending ? ` (${waitText(refund.requestedAt) ?? ''})` : ''}
          {refund.reference ? (
            <>
              {' '}
              · Mã giao dịch <span className="font-tabular text-text">
                {refund.reference}
              </span>, {formatDateTime(refund.completedAt)}
            </>
          ) : null}
        </p>
        <FollowUp refund={refund} />
      </div>
      {pending && !refund.refundedByHousehold ? (
        <div className="flex lg:justify-end">
          <PanelButton size="sm" variant="approve" label="Đã hoàn tiền" onPress={onMark} />
        </div>
      ) : null}
    </li>
  );
}

/**
 * payOS orders are paid into the household's own account, so the household refunds them and the
 * customer confirms; the administrator follows the deadline and the customer's answer here.
 */
function FollowUp({ refund }: { refund: PlatformRefund }) {
  if (!refund.refundedByHousehold) return null;
  const lines: string[] = [];
  if (refund.status === 'PENDING') {
    lines.push(
      refund.overdue
        ? `Hộ kinh doanh quá hạn hoàn tiền (hạn ${formatDateTime(refund.dueAt)}): điểm bán đang tạm ngừng nhận đơn online.`
        : `Hộ kinh doanh tự chuyển trả, hạn ${formatDateTime(refund.dueAt) ?? '—'}.`,
    );
  }
  if (refund.disputedAt) {
    lines.push(
      `Người mua báo chưa nhận được tiền lúc ${formatDateTime(refund.disputedAt)}${refund.disputeNote ? `: “${refund.disputeNote}”` : ''}.`,
    );
  }
  if (refund.status === 'SUCCESS') {
    lines.push(
      refund.customerConfirmedAt
        ? `Người mua đã xác nhận nhận lại tiền lúc ${formatDateTime(refund.customerConfirmedAt)}.`
        : 'Hộ kinh doanh đã ghi nhận chuyển trả, chờ người mua xác nhận.',
    );
  }
  return (
    <ul className="mt-0.5 text-body-sm text-text">
      {lines.map((line) => (
        <li key={line}>{line}</li>
      ))}
    </ul>
  );
}

function OverdueBadge() {
  return (
    <span className="inline-flex h-6 items-center rounded-[6px] border border-[#8F1717]/30 bg-[#FDEBEA] px-2 text-badge text-[#8F1717] dark:border-[#FF9A90]/30 dark:bg-[#3A1414] dark:text-[#FF9A90]">
      QUÁ HẠN
    </span>
  );
}

function StatusBadge({ status }: { status: RefundStatus }) {
  const tone =
    status === 'SUCCESS'
      ? 'border-[#0B5D33]/25 bg-[#E6F6EC] text-[#0B5D33] dark:border-[#8BE3B0]/25 dark:bg-[#10301F] dark:text-[#8BE3B0]'
      : status === 'FAILED'
        ? 'border-[#8F1717]/30 bg-[#FDEBEA] text-[#8F1717] dark:border-[#FF9A90]/30 dark:bg-[#3A1414] dark:text-[#FF9A90]'
        : 'border-[#8A5A00]/30 bg-[#FFF4D6] text-[#8A5A00] dark:border-[#F5C76B]/30 dark:bg-[#33270A] dark:text-[#F5C76B]';
  return (
    <span className={`inline-flex h-6 items-center rounded-[6px] border px-2 text-badge ${tone}`}>
      {STATUS_LABEL[status].toUpperCase()}
    </span>
  );
}

function MarkRefundedDialog({
  refund,
  onClose,
  onDone,
  onStale,
}: {
  refund: PlatformRefund;
  onClose: () => void;
  onDone: () => void;
  onStale: () => void;
}) {
  const [reference, setReference] = useState('');
  const mutation = useMutation({
    mutationFn: () => platformApi.markRefunded(refund.refundId, reference.trim()),
    onSuccess: onDone,
    onError: (error) => {
      if (error instanceof PlatformApiError && error.status === 409) onStale();
    },
  });
  const length = reference.trim().length;

  return (
    <ConfirmDialog
      visible
      title={`Ghi nhận đã hoàn ${formatVnd(refund.amount)} cho đơn ${refund.orderCode}?`}
      description="Chỉ ghi nhận sau khi tiền đã thực sự chuyển về cho người mua. Người mua và hộ kinh doanh sẽ nhận thông báo; không hoàn tác được."
      confirmLabel="Đã hoàn tiền"
      confirmVariant="approve"
      confirmDisabled={length < 3 || length > 100}
      busy={mutation.isPending}
      error={
        mutation.error
          ? mutation.error instanceof PlatformApiError
            ? mutation.error.message
            : 'Không ghi nhận được.'
          : undefined
      }
      onConfirm={() => mutation.mutate()}
      onCancel={onClose}
    >
      <TextField
        label="Mã giao dịch hoàn tiền"
        value={reference}
        onChangeText={setReference}
        maxLength={100}
        placeholder="VD: FT26339123456"
        helperText="Mã chuyển khoản ngân hàng hoặc mã hoàn tiền của cổng thanh toán (3–100 ký tự)."
      />
    </ConfirmDialog>
  );
}
