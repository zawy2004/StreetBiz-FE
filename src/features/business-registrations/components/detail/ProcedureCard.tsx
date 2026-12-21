import { useId, useState } from 'react';

import { Button, Icon } from '@/components/common';
import { showToast } from '@/components/feedback';
import {
  ENTRY_ROUTE,
  errorMessage,
  vendorRegistrationApi,
  WITH_WARD_STATUSES,
  type ApiRegistration,
  type ProcedureDocumentKind,
} from '@/core/api';
import { saveFile } from '@/core/utils/save-file';

const FILE_NAMES: Record<ProcedureDocumentKind, string> = {
  receipt: 'GiayTiepNhan',
  certificate: 'GiayChungNhanHKD',
  notice: 'ThongBao',
};

const dateVi = (iso: string) =>
  new Date(iso.length === 10 ? `${iso}T00:00:00` : iso).toLocaleDateString('vi-VN');

/**
 * Where the file stands at the registration office: received (with its receipt and the day the
 * result is due), checked (the fee), and the result (the certificate, or the written notice).
 */
export function ProcedureCard({ registration }: { registration: ApiRegistration }) {
  const headingId = useId();
  const [busy, setBusy] = useState<ProcedureDocumentKind | null>(null);
  const p = registration.procedure;
  if (!p) return null;

  const status = registration.registrationStatus;
  const approved = status === 'APPROVED' && !!p.certificateNumber;
  // Lối C (khoản 3 Điều 82 Nghị định 168/2025): a street seller who need not register is confirmed
  // by the ward and gets no certificate, so an approved file without one still has its result.
  const exempt = registration.entryRoute === ENTRY_ROUTE.exemptItinerant;
  const confirmed = status === 'APPROVED' && !p.certificateNumber;
  const hasNotice =
    (status === 'MORE_INFORMATION_REQUIRED' || status === 'REJECTED') &&
    !!registration.reviewDecisionReason;
  const waiting = WITH_WARD_STATUSES.includes(status);
  // Bước 4: filed, but the ward's desk has not received it yet (no receipt number or due day).
  const notReceived = status === 'SUBMITTED' && !p.receivedAt;
  const daysLeft =
    p.workingDaysLeft == null
      ? ''
      : p.workingDaysLeft < 0
        ? ` · quá hạn ${-p.workingDaysLeft} ngày làm việc`
        : p.workingDaysLeft === 0
          ? ' · hạn hôm nay'
          : ` · còn ${p.workingDaysLeft} ngày làm việc`;

  const download = async (kind: ProcedureDocumentKind) => {
    if (busy) return;
    setBusy(kind);
    try {
      saveFile(
        await vendorRegistrationApi.downloadProcedureDocument(registration.registrationId, kind),
        `${FILE_NAMES[kind]}_${registration.registrationId}.docx`,
      );
    } catch (err) {
      showToast(errorMessage(err));
    } finally {
      setBusy(null);
    }
  };

  const steps = [
    {
      label: 'Tiếp nhận hồ sơ',
      done: !notReceived,
      text: notReceived
        ? `Đã gửi ${new Date(p.submittedAt).toLocaleString('vi-VN')} · chờ phường tiếp nhận`
        : `Số biên nhận ${p.receiptNumber} · ${new Date(p.receivedAt ?? p.submittedAt).toLocaleString('vi-VN')}`,
    },
    {
      label: 'Kiểm tra hồ sơ',
      done: !waiting,
      text: waiting
        ? notReceived
          ? 'Hạn trả kết quả được tính từ ngày phường tiếp nhận'
          : p.resultDueOn
            ? `Hẹn trả kết quả ngày ${dateVi(p.resultDueOn)}${daysLeft}`
            : 'Đang kiểm tra'
        : 'Đã kiểm tra',
    },
    {
      label: 'Kết quả',
      done: approved || confirmed || hasNotice || status === 'REJECTED',
      text: approved
        ? `Đã cấp Giấy chứng nhận số ${p.certificateNumber}`
        : confirmed
          ? exempt
            ? 'Phường đã xác nhận người bán hàng rong · không phải đăng ký hộ kinh doanh nên không cấp Giấy chứng nhận'
            : 'Phường đã phê duyệt hồ sơ'
          : status === 'MORE_INFORMATION_REQUIRED'
          ? 'Cần sửa đổi, bổ sung hồ sơ (xem thông báo)'
          : status === 'REJECTED'
            ? 'Từ chối cấp giấy chứng nhận (xem thông báo)'
            : 'Chưa có',
    },
  ];

  return (
    <section
      aria-labelledby={headingId}
      className="flex flex-col gap-sm rounded-[24px] bg-card p-md shadow-card ring-1 ring-border md:p-lg"
    >
      <h2 id={headingId} className="font-sign text-[21px] font-extrabold leading-tight text-text">
        Tiến trình đăng ký hộ kinh doanh
      </h2>
      <ol className="flex flex-col gap-xs">
        {steps.map((step) => (
          <li key={step.label} className="flex items-start gap-sm">
            <span
              aria-hidden="true"
              className={`mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full ${
                step.done ? 'bg-tertiary text-white' : 'bg-sunken text-muted ring-1 ring-border'
              }`}
            >
              <Icon name={step.done ? 'check' : 'timer-outline'} size={14} color="currentColor" />
            </span>
            <span className="min-w-0">
              <span className="block text-body-md font-semibold text-text">{step.label}</span>
              <span className="block text-body-sm text-muted">{step.text}</span>
            </span>
          </li>
        ))}
      </ol>
      {p.isOverdue ? (
        <p
          role="status"
          className="rounded-[12px] bg-[#FDEBEA] px-sm py-xs text-body-sm font-semibold text-[#8F1717] dark:bg-[#3A1414] dark:text-[#FF9A90]"
        >
          Đã quá ngày hẹn trả kết quả. Bạn có thể liên hệ bộ phận một cửa của phường.
        </p>
      ) : null}
      {waiting ? (
        <p className="text-body-sm text-muted">
          Lệ phí đăng ký:{' '}
          {p.feeStatus === 'PAID'
            ? `đã nộp ${p.feeAmount?.toLocaleString('vi-VN')} đ${p.feePaidAt ? ' qua payOS' : ''} (biên lai ${p.feeReceiptNumber})`
            : p.feeStatus === 'EXEMPT'
              ? 'được miễn'
              : 'phường sẽ hướng dẫn nộp trước khi cấp giấy chứng nhận'}
          .
        </p>
      ) : null}
      <div className="flex flex-wrap gap-sm">
        <Button
          label="Giấy tiếp nhận hồ sơ"
          variant="outline"
          fullWidth={false}
          loading={busy === 'receipt'}
          icon={<Icon name="download" size={18} color="currentColor" />}
          onPress={() => void download('receipt')}
        />
        {approved ? (
          <Button
            label="Giấy chứng nhận ĐKHKD"
            fullWidth={false}
            loading={busy === 'certificate'}
            icon={<Icon name="download" size={18} color="currentColor" />}
            onPress={() => void download('certificate')}
          />
        ) : null}
        {hasNotice ? (
          <Button
            label="Thông báo của phường"
            variant="outline"
            fullWidth={false}
            loading={busy === 'notice'}
            icon={<Icon name="download" size={18} color="currentColor" />}
            onPress={() => void download('notice')}
          />
        ) : null}
      </div>
      {approved ? (
        <p className="text-body-sm text-muted">
          Tiếp theo: làm việc với cơ quan thuế để kê khai, nộp thuế; treo biển hiệu tại địa điểm
          kinh doanh; xin giấy phép con nếu ngành nghề có điều kiện (ví dụ an toàn thực phẩm).
        </p>
      ) : null}
    </section>
  );
}
