import { useId, useState } from 'react';

import { Button, Icon } from '@/components/common';
import { TextField } from '@/components/forms';
import { showToast } from '@/components/feedback';
import { errorMessage } from '@/core/api';
import { saveFile } from '@/core/utils/save-file';
import { workingDaysLabel } from './format';
import {
  complianceApi,
  type EnrollmentDocumentKind,
  type WardEnrollmentDetail,
  type WardEnrollmentProcedure,
} from '../../ward-api';

const FILE_NAMES: Record<EnrollmentDocumentKind, string> = {
  receipt: 'GiayTiepNhan',
  certificate: 'GiayChungNhanHKD',
  notice: 'ThongBao',
};

const dateVi = (iso: string) =>
  new Date(iso.length === 10 ? `${iso}T00:00:00` : iso).toLocaleDateString('vi-VN');

/**
 * The registration procedure at the ward (cơ quan đăng ký kinh doanh cấp xã): the receipt and
 * the day the result is due, every condition checked before the certificate is issued, the fee,
 * and the procedure documents.
 */
export function EnrollmentProcedurePanel({
  id,
  status,
  procedure,
  onUpdated,
}: {
  id: string;
  status: string;
  procedure: WardEnrollmentProcedure;
  onUpdated: (detail: WardEnrollmentDetail) => void;
}) {
  const headingId = useId();
  const [busy, setBusy] = useState<EnrollmentDocumentKind | null>(null);
  const [receiving, setReceiving] = useState(false);
  const waiting = status === 'SUBMITTED' || status === 'RECEIVED' || status === 'UNDER_REVIEW';
  // Bước 4: a filing the desk has not received yet has no receipt number or due day of its own.
  const awaitingReception = status === 'SUBMITTED' && !procedure.receivedAt;

  const receive = async () => {
    if (receiving) return;
    setReceiving(true);
    try {
      const detail = await complianceApi.receiveEnrollment(id);
      onUpdated(detail);
      showToast(`Đã tiếp nhận hồ sơ, số biên nhận ${detail.procedure?.receiptNumber ?? ''}.`);
    } catch (err) {
      showToast(errorMessage(err));
    } finally {
      setReceiving(false);
    }
  };
  const approved = status === 'APPROVED' && !!procedure.certificateNumber;
  const hasNotice = status === 'MORE_INFORMATION_REQUIRED' || status === 'REJECTED';

  const download = async (kind: EnrollmentDocumentKind) => {
    if (busy) return;
    setBusy(kind);
    try {
      saveFile(
        await complianceApi.enrollmentProcedureDocument(id, kind),
        `${FILE_NAMES[kind]}_${id}.docx`,
      );
    } catch (err) {
      showToast(errorMessage(err));
    } finally {
      setBusy(null);
    }
  };

  return (
    <section
      id="procedure"
      aria-labelledby={headingId}
      className="flex scroll-mt-md flex-col gap-md rounded-[20px] bg-card p-md shadow-card ring-1 ring-border md:p-lg"
    >
      <div className="flex flex-wrap items-start justify-between gap-sm">
        <div className="min-w-0">
          <h2 id={headingId} className="font-sign text-[19px] font-bold text-text">
            Thủ tục đăng ký hộ kinh doanh
          </h2>
          {awaitingReception ? (
            <p className="text-body-sm text-muted">
              Hồ sơ đã nộp{' '}
              {procedure.submittedAt ? new Date(procedure.submittedAt).toLocaleString('vi-VN') : ''}
              , chưa tiếp nhận. Tiếp nhận để cấp số biên nhận và tính hạn xử lý.
            </p>
          ) : procedure.receiptNumber && (procedure.receivedAt ?? procedure.submittedAt) ? (
            <p className="text-body-sm text-muted">
              Số biên nhận {procedure.receiptNumber} · tiếp nhận{' '}
              {new Date((procedure.receivedAt ?? procedure.submittedAt)!).toLocaleString('vi-VN')}
            </p>
          ) : null}
        </div>
        {awaitingReception ? (
          <Button
            label="Tiếp nhận hồ sơ"
            fullWidth={false}
            size="sm"
            loading={receiving}
            icon={<Icon name="check" size={16} color="currentColor" />}
            onPress={() => void receive()}
          />
        ) : null}
        {procedure.resultDueOn && waiting && !awaitingReception ? (
          <span
            className={`inline-flex items-center gap-1 rounded-full px-sm py-1 text-body-sm font-semibold ${
              procedure.isOverdue
                ? 'bg-[#FDEBEA] text-[#8F1717] dark:bg-[#3A1414] dark:text-[#FF9A90]'
                : 'bg-[#FFF3D1] text-[#6B4100] dark:bg-[#3A2A08] dark:text-[#FFD27A]'
            }`}
          >
            <Icon name="timer-outline" size={15} color="currentColor" />
            {procedure.isOverdue ? 'Quá hạn trả kết quả' : 'Hẹn trả kết quả'}{' '}
            {dateVi(procedure.resultDueOn)}
            {procedure.workingDaysLeft != null
              ? ` · ${workingDaysLabel(procedure.workingDaysLeft).toLowerCase()}`
              : ''}
          </span>
        ) : null}
        {approved ? (
          <span className="inline-flex items-center gap-1 rounded-full bg-[#E6F6EC] px-sm py-1 text-body-sm font-semibold text-[#0B5D33] dark:bg-[#10301F] dark:text-[#8BE3B0]">
            <Icon name="check-circle-outline" size={15} color="currentColor" />
            Đã cấp GCN số {procedure.certificateNumber}
          </span>
        ) : null}
      </div>

      <ul aria-label="Điều kiện cấp giấy chứng nhận" className="flex flex-col gap-xs">
        {procedure.checks.map((check) => (
          <li
            key={check.key}
            className="flex items-start gap-sm rounded-[12px] bg-bg px-sm py-xs ring-1 ring-inset ring-border"
          >
            <span
              className={`mt-0.5 shrink-0 ${check.passed ? 'text-tertiary' : 'text-[#B42318] dark:text-[#FF9A90]'}`}
            >
              <Icon
                name={check.passed ? 'check-circle' : 'alert-circle-outline'}
                size={18}
                color="currentColor"
              />
            </span>
            <span className="min-w-0">
              <span className="block text-body-md font-semibold text-text">{check.label}</span>
              <span className="block text-body-sm text-muted">{check.detail}</span>
            </span>
          </li>
        ))}
      </ul>

      {waiting && !procedure.fee ? <FeeForm id={id} onUpdated={onUpdated} /> : null}
      {procedure.fee ? (
        <p className="text-body-sm text-muted">
          Lệ phí:{' '}
          {procedure.fee.status === 'EXEMPT'
            ? 'miễn'
            : `${procedure.fee.amount?.toLocaleString('vi-VN')} đ, biên lai ${procedure.fee.receiptNumber}`}{' '}
          · ghi nhận {new Date(procedure.fee.recordedAt).toLocaleString('vi-VN')}
          {procedure.fee.recordedByName ? ` bởi ${procedure.fee.recordedByName}` : ''}
        </p>
      ) : null}
      {approved ? (
        <p className="text-body-sm text-muted">
          Hộ kinh doanh mới được cấp giấy chứng nhận nằm trong danh sách chuyển cơ quan thuế của
          phường (mục Thuế) cho tới khi hộ khai mã số thuế.
        </p>
      ) : null}

      <div className="flex flex-wrap gap-sm">
        {procedure.receiptNumber ? (
          <Button
            label="Giấy tiếp nhận hồ sơ"
            variant="outline"
            fullWidth={false}
            size="sm"
            loading={busy === 'receipt'}
            icon={<Icon name="download" size={16} color="currentColor" />}
            onPress={() => void download('receipt')}
          />
        ) : null}
        {approved ? (
          <Button
            label="Giấy chứng nhận ĐKHKD"
            fullWidth={false}
            size="sm"
            loading={busy === 'certificate'}
            icon={<Icon name="download" size={16} color="currentColor" />}
            onPress={() => void download('certificate')}
          />
        ) : null}
        {hasNotice ? (
          <Button
            label={status === 'REJECTED' ? 'Thông báo từ chối' : 'Thông báo bổ sung hồ sơ'}
            variant="outline"
            fullWidth={false}
            size="sm"
            loading={busy === 'notice'}
            icon={<Icon name="download" size={16} color="currentColor" />}
            onPress={() => void download('notice')}
          />
        ) : null}
      </div>
    </section>
  );
}

/** Records the registration fee: paid (with the amount and receipt number) or exempt. */
function FeeForm({
  id,
  onUpdated,
}: {
  id: string;
  onUpdated: (detail: WardEnrollmentDetail) => void;
}) {
  const [exempt, setExempt] = useState(false);
  const [amount, setAmount] = useState('');
  const [receipt, setReceipt] = useState('');
  const [saving, setSaving] = useState(false);
  const amountValue = Number(amount.replace(/[^\d]/g, ''));

  const save = async () => {
    if (!exempt && (!amountValue || !receipt.trim())) {
      showToast('Nhập số tiền lệ phí và số biên lai, hoặc chọn miễn lệ phí.');
      return;
    }
    setSaving(true);
    try {
      onUpdated(
        await complianceApi.recordEnrollmentFee(id, {
          exempt,
          amount: exempt ? null : amountValue,
          receiptNumber: exempt ? null : receipt.trim(),
        }),
      );
      showToast('Đã ghi nhận lệ phí.');
    } catch (err) {
      showToast(errorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <fieldset className="flex flex-col gap-sm rounded-[14px] bg-bg p-sm ring-1 ring-inset ring-border">
      <legend className="px-1 text-body-sm font-semibold text-text">Ghi nhận lệ phí đăng ký</legend>
      <div className="flex flex-wrap gap-md text-body-md text-text">
        <label className="inline-flex min-h-11 cursor-pointer items-center gap-xs">
          <input
            type="radio"
            name={`fee-${id}`}
            checked={!exempt}
            onChange={() => setExempt(false)}
          />
          Đã nộp lệ phí
        </label>
        <label className="inline-flex min-h-11 cursor-pointer items-center gap-xs">
          <input
            type="radio"
            name={`fee-${id}`}
            checked={exempt}
            onChange={() => setExempt(true)}
          />
          Miễn lệ phí
        </label>
      </div>
      {!exempt ? (
        <div className="flex max-w-md flex-col gap-sm">
          <TextField
            label="Số tiền (đồng)"
            value={amount}
            onChangeText={setAmount}
            keyboardType="number-pad"
          />
          <TextField label="Số biên lai" value={receipt} onChangeText={setReceipt} />
        </div>
      ) : null}
      <div>
        <Button
          label="Ghi nhận lệ phí"
          fullWidth={false}
          size="sm"
          loading={saving}
          onPress={() => void save()}
        />
      </div>
    </fieldset>
  );
}
