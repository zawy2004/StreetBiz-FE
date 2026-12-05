import { useRef, useState } from 'react';
import { Link } from 'react-router-dom';

import { Button, CopyButton, Icon, Money } from '@/components/common';
import { ConfirmDialog, EmptyState, ErrorState, Skeleton, showToast } from '@/components/feedback';
import { PhotoPicker, TextField } from '@/components/forms';
import { AppHeader, Screen } from '@/components/layout';
import { StatusChip } from '@/components/status';
import { errorMessage, vendorRegistrationApi } from '@/core/api';
import { EvidencePreview } from '@/features/business-registrations/components/EvidencePreview';
import { REFUND_REASON_LABEL, type OrderRefund } from '../api/refundApi';
import { useCompleteRefund, useVendorRefunds } from '../hooks/useRefunds';

const MAX_FILE_BYTES = 5 * 1024 * 1024;
const when = (value: string) =>
  new Date(value).toLocaleString('vi-VN', { dateStyle: 'short', timeStyle: 'short' });

/**
 * "Hoàn tiền cho khách": the refunds this household owes. Orders paid by VietQR landed in the
 * household's own account, so StreetBiz cannot send the money back: the household transfers it
 * and records the transfer here. A refund left past its deadline pauses online orders.
 */
export function VendorRefundsScreen() {
  const refunds = useVendorRefunds();
  const [recording, setRecording] = useState<OrderRefund | null>(null);

  return (
    <Screen>
      <AppHeader title="Hoàn tiền cho khách" back />
      <div className="mx-auto flex w-full max-w-[880px] flex-col gap-md">
        <section className="flex items-start gap-sm rounded-[20px] bg-tint-primary p-md text-body-md text-text">
          <span className="mt-0.5 text-primary">
            <Icon name="information-outline" size={22} color="currentColor" />
          </span>
          <p>
            Khách trả đơn qua VietQR vào thẳng tài khoản của bạn, nên khi đơn bị huỷ hoặc bị từ
            chối, <b>bạn tự chuyển trả</b> cho khách rồi ghi nhận ở đây kèm mã giao dịch. Bạn có
            <b> 3 ngày</b>; quá hạn, quán tạm ngừng nhận đơn online cho đến khi hoàn xong.
          </p>
        </section>

        {refunds.isPending ? (
          <div className="flex flex-col gap-sm">
            <Skeleton className="h-28 w-full !rounded-[20px]" />
            <Skeleton className="h-28 w-full !rounded-[20px]" />
          </div>
        ) : refunds.isError ? (
          <ErrorState
            message={errorMessage(refunds.error)}
            onRetry={() => void refunds.refetch()}
          />
        ) : refunds.data.items.length === 0 ? (
          <EmptyState
            icon="check-circle-outline"
            title="Không có khoản nào phải hoàn"
            description="Khi một đơn đã trả bị huỷ hoặc bị từ chối, khoản hoàn sẽ hiện ở đây."
          />
        ) : (
          <>
            {refunds.data.overdueCount > 0 ? (
              <p
                role="alert"
                className="flex items-start gap-xs rounded-[14px] bg-[#FDEBEA] px-md py-sm text-body-md font-semibold text-[#B42318] dark:bg-[#3A1414] dark:text-[#FF9A90]"
              >
                <Icon
                  name="alert-circle-outline"
                  size={20}
                  color="currentColor"
                  className="mt-0.5 shrink-0"
                />
                {refunds.data.overdueCount} khoản đã quá hạn: quán đang tạm ngừng nhận đơn online.
              </p>
            ) : null}
            <ul className="flex flex-col gap-sm">
              {refunds.data.items.map((item) => (
                <li key={item.refundId}>
                  <RefundCard refund={item} onRecord={() => setRecording(item)} />
                </li>
              ))}
            </ul>
          </>
        )}
      </div>
      {recording ? (
        <RecordRefundDialog refund={recording} onClose={() => setRecording(null)} />
      ) : null}
    </Screen>
  );
}

function RefundCard({ refund, onRecord }: { refund: OrderRefund; onRecord: () => void }) {
  const state = refund.customerConfirmedAt
    ? { label: 'Khách đã nhận', tone: 'ok' as const }
    : refund.status === 'SUCCESS'
      ? { label: 'Đã chuyển, chờ khách xác nhận', tone: 'pending' as const }
      : refund.overdue
        ? { label: 'Quá hạn', tone: 'danger' as const }
        : refund.provider !== 'PAYOS'
          ? { label: 'Ví nền tảng (thử nghiệm)', tone: 'neutral' as const }
          : { label: 'Cần chuyển trả', tone: 'pending' as const };

  return (
    <article className="flex flex-col gap-sm rounded-[20px] bg-card p-md shadow-card ring-1 ring-border/80 md:p-lg">
      <div className="flex flex-wrap items-start justify-between gap-xs">
        <div className="min-w-0">
          <Link
            to={`/vendor/orders/${refund.orderId}`}
            className="font-sign text-[18px] font-bold leading-6 text-text underline-offset-4 hover:underline"
          >
            Đơn {refund.orderCode}
          </Link>
          <p className="text-body-sm text-muted">
            {refund.customerName} · {REFUND_REASON_LABEL[refund.reason] ?? refund.reason}
          </p>
        </div>
        <StatusChip label={state.label} tone={state.tone} />
      </div>
      <Money amountVnd={refund.amount} size="lg" />

      {refund.canComplete ? (
        <>
          <dl className="grid gap-x-md gap-y-1 rounded-[14px] bg-sunken/60 p-sm text-body-md sm:grid-cols-2">
            <div>
              <dt className="text-body-sm text-muted">Chuyển trả vào tài khoản đã thanh toán</dt>
              <dd className="flex items-center gap-1 font-semibold text-text">
                {refund.payer?.accountNumber ? (
                  <>
                    <span className="break-all tabular-nums">{refund.payer.accountNumber}</span>
                    <CopyButton value={refund.payer.accountNumber} what="số tài khoản" size="sm" />
                  </>
                ) : (
                  <span className="font-normal text-text/80">
                    Xem trong sao kê ngân hàng: khoản nhận có nội dung {refund.paymentCode}
                  </span>
                )}
              </dd>
              {refund.payer?.accountName || refund.payer?.bankName ? (
                <dd className="text-body-sm text-muted">
                  {[refund.payer.accountName, refund.payer.bankName].filter(Boolean).join(' · ')}
                </dd>
              ) : null}
            </div>
            <div>
              <dt className="text-body-sm text-muted">Hạn chuyển trả</dt>
              <dd
                className={`font-semibold tabular-nums ${refund.overdue ? 'text-error' : 'text-text'}`}
              >
                {when(refund.dueAt)}
              </dd>
            </div>
          </dl>
          {refund.disputedAt ? (
            <p
              role="status"
              className="rounded-[12px] bg-[#FFF4DB] px-sm py-xs text-body-sm text-[#7A4D00] dark:bg-[#3A2A0A] dark:text-[#FFD27A]"
            >
              Khách báo chưa nhận được ({when(refund.disputedAt)}): “{refund.disputeNote}”. Kiểm tra
              lại giao dịch trước khi ghi nhận lại.
            </p>
          ) : null}
          <div>
            <Button label="Ghi nhận đã chuyển trả" fullWidth={false} onPress={onRecord} />
          </div>
        </>
      ) : null}

      {refund.status === 'SUCCESS' ? (
        <div className="flex items-start gap-md">
          {refund.proofUrl ? (
            <EvidencePreview
              evidence={{ fileUrl: refund.proofUrl, evidenceType: 'REFUND_PROOF' }}
              label="Chứng từ"
            />
          ) : null}
          <dl className="min-w-0 flex-1 text-body-md">
            <div className="flex justify-between gap-sm py-1">
              <dt className="text-muted">Mã giao dịch</dt>
              <dd className="break-all font-semibold text-text">{refund.reference}</dd>
            </div>
            {refund.completedAt ? (
              <div className="flex justify-between gap-sm py-1">
                <dt className="text-muted">Ghi nhận lúc</dt>
                <dd className="tabular-nums text-text">{when(refund.completedAt)}</dd>
              </div>
            ) : null}
          </dl>
        </div>
      ) : null}
    </article>
  );
}

function RecordRefundDialog({ refund, onClose }: { refund: OrderRefund; onClose: () => void }) {
  const complete = useCompleteRefund();
  const [reference, setReference] = useState('');
  const [note, setNote] = useState('');
  const [file, setFile] = useState<{ file: File; preview: string } | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const uploaded = useRef<{ file: File; url: string } | null>(null);

  const send = async () => {
    if (!reference.trim() || sending) return;
    setSending(true);
    setProblem(null);
    try {
      let proofUrl: string | null = null;
      if (file) {
        if (uploaded.current?.file !== file.file) {
          const stored = await vendorRegistrationApi.uploadEvidenceFile(file.file);
          uploaded.current = { file: file.file, url: stored.fileUrl };
        }
        proofUrl = uploaded.current.url;
      }
      await complete.mutateAsync({
        refundId: refund.refundId,
        body: { reference: reference.trim(), proofUrl, note: note.trim() || null },
      });
      showToast('Đã ghi nhận. Khách sẽ được báo để kiểm tra tài khoản.');
      onClose();
    } catch (error) {
      setProblem(errorMessage(error));
    } finally {
      setSending(false);
    }
  };

  return (
    <ConfirmDialog
      visible
      title={`Ghi nhận đã hoàn ${refund.amount.toLocaleString('vi-VN')}đ`}
      description={`Đơn ${refund.orderCode}. Chỉ ghi nhận sau khi bạn đã chuyển khoản trả khách.`}
      confirmLabel="Ghi nhận"
      confirmDisabled={!reference.trim()}
      busy={sending}
      error={problem ?? undefined}
      onCancel={onClose}
      onConfirm={() => void send()}
    >
      <div className="flex flex-col gap-sm">
        <TextField
          label="Mã giao dịch chuyển khoản (trên biên lai ngân hàng)"
          value={reference}
          onChangeText={setReference}
          maxLength={100}
          disabled={sending}
        />
        <PhotoPicker
          label="Ảnh chụp biên lai chuyển khoản (nên có)"
          accept="image/*,application/pdf"
          uri={file?.preview}
          validate={(picked) => (picked.size > MAX_FILE_BYTES ? 'Tệp tối đa 5 MB.' : undefined)}
          onInvalid={setProblem}
          onChange={(preview, picked) => setFile({ file: picked, preview })}
          onRemove={() => setFile(null)}
        />
        <TextField
          label="Ghi chú (nếu có)"
          value={note}
          onChangeText={setNote}
          maxLength={500}
          disabled={sending}
        />
      </div>
    </ConfirmDialog>
  );
}
