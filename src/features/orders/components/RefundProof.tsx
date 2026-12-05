import { useState } from 'react';

import { Button, Icon, Money } from '@/components/common';
import { ConfirmDialog, showToast } from '@/components/feedback';
import { TextField } from '@/components/forms';
import { StatusChip } from '@/components/status';
import { errorMessage } from '@/core/api';
import { EvidencePreview } from '@/features/business-registrations/components/EvidencePreview';
import { useAnswerRefund, useOrderRefund } from '../hooks/useRefunds';

const when = (value: string) =>
  new Date(value).toLocaleString('vi-VN', { dateStyle: 'short', timeStyle: 'short' });

/**
 * The refund of a payOS order as the customer follows it. The money went straight to the stall,
 * so the stall transfers it back and records the transfer; the customer sees the proof and says
 * whether it arrived. "Chưa nhận được" reopens the refund and gives the stall three days again.
 */
export function RefundProof({
  orderId,
  hasRefund,
}: {
  orderId: number | string;
  hasRefund: boolean;
}) {
  const refund = useOrderRefund(orderId, hasRefund);
  const answer = useAnswerRefund(orderId);
  const [disputing, setDisputing] = useState(false);
  const [note, setNote] = useState('');

  if (!hasRefund || !refund.data || refund.data.provider !== 'PAYOS') return null;
  const data = refund.data;

  const confirmReceived = () =>
    answer.mutate(
      { received: true, note: null },
      { onSuccess: () => showToast('Đã xác nhận nhận lại tiền. Cảm ơn bạn!') },
    );

  const status = data.customerConfirmedAt
    ? { label: 'Bạn đã nhận lại tiền', tone: 'ok' as const }
    : data.status === 'SUCCESS'
      ? { label: 'Quán đã chuyển trả', tone: 'pending' as const }
      : data.disputedAt
        ? { label: 'Đang chờ quán chuyển lại', tone: 'danger' as const }
        : { label: 'Chờ quán chuyển trả', tone: 'pending' as const };

  return (
    <section
      aria-label="Tiền hoàn cho đơn"
      className="flex flex-col gap-sm rounded-[20px] bg-card p-md ring-1 ring-border/80 md:p-lg"
    >
      <div className="flex flex-wrap items-center justify-between gap-xs">
        <h2 className="flex items-center gap-xs font-sign text-[18px] font-bold leading-6 text-text">
          <span className="text-primary">
            <Icon name="undo" size={20} color="currentColor" />
          </span>
          Tiền hoàn
        </h2>
        <StatusChip label={status.label} tone={status.tone} />
      </div>
      <Money amountVnd={data.amount} size="lg" />

      {data.status === 'PENDING' ? (
        <p className="text-body-md text-text/80">
          Đơn được trả thẳng vào tài khoản của quán nên quán sẽ tự chuyển trả cho bạn, hạn trước{' '}
          <b>{when(data.dueAt)}</b>. Quá hạn, quán bị tạm ngừng nhận đơn online cho đến khi hoàn
          xong.
        </p>
      ) : null}

      {data.status === 'SUCCESS' ? (
        <div className="flex items-start gap-md">
          {data.proofUrl ? (
            <EvidencePreview
              evidence={{ fileUrl: data.proofUrl, evidenceType: 'REFUND_PROOF' }}
              label="Chứng từ"
            />
          ) : null}
          <dl className="min-w-0 flex-1 text-body-md">
            <div className="flex justify-between gap-sm py-1">
              <dt className="text-muted">Mã giao dịch</dt>
              <dd className="break-all font-semibold text-text">{data.reference}</dd>
            </div>
            {data.completedAt ? (
              <div className="flex justify-between gap-sm py-1">
                <dt className="text-muted">Quán ghi nhận lúc</dt>
                <dd className="tabular-nums text-text">{when(data.completedAt)}</dd>
              </div>
            ) : null}
          </dl>
        </div>
      ) : null}

      {data.disputedAt && data.status === 'PENDING' ? (
        <p role="status" className="rounded-[12px] bg-sunken px-sm py-xs text-body-sm text-text/80">
          Bạn đã báo chưa nhận được tiền lúc {when(data.disputedAt)}: “{data.disputeNote}”. Quán đã
          được thông báo.
        </p>
      ) : null}

      {data.canAnswer ? (
        <div className="flex flex-col gap-xs sm:flex-row">
          <Button label="Đã nhận lại tiền" onPress={confirmReceived} loading={answer.isPending} />
          <Button label="Chưa nhận được" variant="outline" onPress={() => setDisputing(true)} />
        </div>
      ) : null}
      {data.canAnswer && data.answerDeadline ? (
        <p className="text-body-sm text-muted">
          Kiểm tra tài khoản đã dùng để thanh toán. Bạn có đến {when(data.answerDeadline)} để báo
          nếu chưa nhận được.
        </p>
      ) : null}

      <ConfirmDialog
        visible={disputing}
        title="Báo chưa nhận được tiền hoàn"
        description="Quán sẽ được báo để kiểm tra lại giao dịch và có 3 ngày để chuyển lại. Nếu vẫn không được, bạn có thể gửi khiếu nại đơn hàng."
        confirmLabel="Gửi"
        confirmDisabled={note.trim().length === 0}
        busy={answer.isPending}
        error={answer.isError ? errorMessage(answer.error) : undefined}
        onCancel={() => setDisputing(false)}
        onConfirm={() =>
          answer.mutate(
            { received: false, note: note.trim() },
            {
              onSuccess: () => {
                setDisputing(false);
                setNote('');
                showToast('Đã báo cho quán.');
              },
            },
          )
        }
      >
        <TextField
          label="Bạn đã kiểm tra tài khoản nào?"
          value={note}
          onChangeText={setNote}
          maxLength={500}
          multiline
          placeholder="Ví dụ: tài khoản MB …1234, chưa thấy khoản hoàn nào."
        />
      </ConfirmDialog>
    </section>
  );
}
