import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';

import { Button, formatVnd } from '@/components/common';
import { showToast } from '@/components/feedback';
import { TextField } from '@/components/forms';
import { errorMessage } from '@/core/api';
import { SANCTION_LIMITS, vendorSanctionApi, type PenaltyRefund } from '../sanction-api';
import { isAccountNumber } from '../sanction-view';
import { ActionForm, NextStep, Panel, RefundFacts, RefundStatusChip } from './SanctionParts';

function useVendorRefundStep<T>(run: (input: T) => Promise<{ message: string }>) {
  const cache = useQueryClient();
  return useMutation({
    mutationFn: run,
    onSuccess: (result) => {
      showToast(result.message);
      void cache.invalidateQueries({ queryKey: ['vendor', 'penalty-refunds'] });
      void cache.invalidateQueries({ queryKey: ['vendor', 'sanction-complaint'] });
    },
  });
}

/**
 * A fine the household gets back from the State Treasury: the account to refund into (its own,
 * given once), then, once the Treasury paid, "đã nhận" or "chưa nhận được" with what it checked.
 */
export function VendorRefundCard({ refund }: { refund: PenaltyRefund }) {
  return (
    <Panel
      title={`Hoàn ${formatVnd(refund.total)} tiền phạt`}
      description="Kho bạc Nhà nước chuyển thẳng vào tài khoản của bạn theo Lệnh hoàn trả của phường. StreetBiz không giữ tiền phạt."
    >
      <div className="flex flex-wrap items-center gap-xs">
        <RefundStatusChip status={refund.status} />
        <span className="text-body-sm text-muted">{refund.statusLabel}</span>
      </div>
      <NextStep text={refund.nextStep} />
      <RefundFacts refund={refund} />
      {refund.status === 'AWAITING_ACCOUNT' ? <AccountForm refund={refund} /> : null}
      {refund.status === 'REFUNDED' ? <ReceivedForm refund={refund} /> : null}
    </Panel>
  );
}

function AccountForm({ refund }: { refund: PenaltyRefund }) {
  const [holder, setHolder] = useState('');
  const [number, setNumber] = useState('');
  const [bank, setBank] = useState('');
  const step = useVendorRefundStep(() =>
    vendorSanctionApi.submitRefundAccount(refund.refundId, {
      accountHolder: holder.trim(),
      accountNumber: number.trim(),
      bankName: bank.trim(),
    }),
  );
  const numberError = number.trim() && !isAccountNumber(number) ? 'Chỉ gồm chữ số, 6–30 số.' : undefined;
  return (
    <ActionForm
      title="Tài khoản nhận tiền hoàn"
      confirmLabel="Gửi tài khoản"
      disabled={!holder.trim() || !isAccountNumber(number) || !bank.trim()}
      pending={step.isPending}
      error={step.error ? errorMessage(step.error) : null}
      onConfirm={() => step.mutate(undefined)}
    >
      <TextField label="Chủ tài khoản (đứng tên chủ hộ) *" value={holder} onChangeText={setHolder} maxLength={150} />
      <TextField
        label="Số tài khoản *"
        value={number}
        onChangeText={(v) => setNumber(v.replace(/\s/g, ''))}
        keyboardType="numeric"
        maxLength={30}
        error={numberError}
      />
      <TextField label="Ngân hàng *" value={bank} onChangeText={setBank} maxLength={150} />
      <p className="text-body-sm text-muted">
        Chỉ gửi một lần. Phường ghi đúng tài khoản này vào Lệnh hoàn trả; kiểm tra kỹ trước khi gửi.
      </p>
    </ActionForm>
  );
}

function ReceivedForm({ refund }: { refund: PenaltyRefund }) {
  const [disputing, setDisputing] = useState(false);
  const [note, setNote] = useState('');
  const confirm = useVendorRefundStep(() => vendorSanctionApi.confirmRefund(refund.refundId));
  const dispute = useVendorRefundStep(() => vendorSanctionApi.disputeRefund(refund.refundId, note.trim()));
  if (disputing) {
    return (
      <ActionForm
        title="Báo chưa nhận được tiền"
        confirmLabel="Gửi cho phường"
        confirmVariant="civic"
        disabled={!note.trim() || note.trim().length > SANCTION_LIMITS.refundNote}
        pending={dispute.isPending}
        error={dispute.error ? errorMessage(dispute.error) : null}
        onConfirm={() => dispute.mutate(undefined)}
        onCancel={() => setDisputing(false)}
      >
        <TextField
          label="Bạn đã kiểm tra tài khoản ngày nào, thấy gì? *"
          value={note}
          onChangeText={setNote}
          multiline
          maxLength={SANCTION_LIMITS.refundNote}
        />
      </ActionForm>
    );
  }
  return (
    <div className="flex flex-col gap-xs">
      {confirm.error ? (
        <p role="alert" className="text-body-md font-semibold text-error">
          {errorMessage(confirm.error)}
        </p>
      ) : null}
      <div className="flex flex-wrap gap-xs">
        <Button
          label="Tôi đã nhận được tiền"
          variant="approve"
          fullWidth={false}
          loading={confirm.isPending}
          onPress={() => confirm.mutate(undefined)}
        />
        <Button label="Chưa nhận được" variant="outline" fullWidth={false} onPress={() => setDisputing(true)} />
      </div>
    </div>
  );
}
