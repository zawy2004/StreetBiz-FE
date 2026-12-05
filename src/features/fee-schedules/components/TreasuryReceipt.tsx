import { useRef, useState } from 'react';

import { Button, CopyButton, Icon } from '@/components/common';
import { PhotoPicker, TextField } from '@/components/forms';
import { StatusChip } from '@/components/status';
import {
  errorMessage,
  vendorRegistrationApi,
  type PenaltyReceiptDto,
  type PenaltyTreasuryDto,
  type SubmitPenaltyReceiptBody,
} from '@/core/api';
import { EvidencePreview } from '@/features/business-registrations/components/EvidencePreview';
import { hcmDay } from '../finance-view';
import { useSubmitPenaltyReceipt } from '../useFinance';

/** Evidence uploads are capped by the server at 5 MB (JPG, PNG, WEBP, PDF). */
const MAX_FILE_BYTES = 5 * 1024 * 1024;

const dateOnly = (value: string) => new Date(`${value.slice(0, 10)}T00:00:00`).toLocaleDateString('vi-VN');
const dateTime = (value: string) =>
  new Date(value).toLocaleString('vi-VN', { dateStyle: 'short', timeStyle: 'short' });

const RECEIPT_STATE = {
  SUBMITTED: { label: 'Chờ phường kiểm tra', tone: 'pending' },
  ACCEPTED: { label: 'Phường đã ghi nhận', tone: 'ok' },
  REJECTED: { label: 'Chưa được chấp nhận', tone: 'danger' },
} as const;

const vnd = (amount: number) => `${amount.toLocaleString('vi-VN')} đ`;

/**
 * "Thông tin nộp": what the household writes on the Treasury's form or its bank transfer: the
 * account the decision names, the amount (with the late-payment amount once past the due date)
 * and the transfer description that tells the Treasury which decision the money is for.
 */
export function TreasuryPaymentFacts({ fine }: { fine: PenaltyTreasuryDto }) {
  const account = fine.treasuryAccount;
  const late = (fine.daysLate ?? 0) > 0;
  const total = fine.amount + (fine.lateAmount ?? 0);
  return (
    <section aria-label="Thông tin nộp tiền phạt" className="rounded-[20px] bg-card p-md shadow-card ring-1 ring-border/80">
      <h2 className="mb-sm flex items-center gap-xs text-[16px] font-bold leading-6 text-text">
        <span className="text-tertiary">
          <Icon name="bank" size={20} color="currentColor" />
        </span>
        Thông tin nộp vào Kho bạc
      </h2>
      <dl className="flex flex-col divide-y divide-border text-body-md">
        <div className="flex items-center justify-between gap-sm py-1.5">
          <dt className="text-muted">Tài khoản thu</dt>
          <dd className="flex min-w-0 items-center gap-1 text-right font-semibold text-text">
            {account?.accountNumber ? (
              <>
                <span className="break-all tabular-nums">{account.accountNumber}</span>
                <CopyButton value={account.accountNumber} what="số tài khoản Kho bạc" size="sm" />
              </>
            ) : (
              <span className="font-normal text-text/80">Ghi trong quyết định xử phạt</span>
            )}
          </dd>
        </div>
        {account?.accountName || account?.bankName ? (
          <div className="flex justify-between gap-sm py-1.5">
            <dt className="text-muted">Đơn vị</dt>
            <dd className="text-right text-text">
              {[account.accountName, account.bankName].filter(Boolean).join(' · ')}
            </dd>
          </div>
        ) : null}
        <div className="flex items-center justify-between gap-sm py-1.5">
          <dt className="text-muted">Nội dung chuyển khoản</dt>
          <dd className="flex min-w-0 items-center gap-1 text-right font-semibold text-text">
            <span className="break-all">{fine.transferContent}</span>
            {fine.transferContent ? (
              <CopyButton value={fine.transferContent} what="nội dung chuyển khoản" size="sm" />
            ) : null}
          </dd>
        </div>
        {fine.dueDate ? (
          <div className="flex justify-between gap-sm py-1.5">
            <dt className="text-muted">Hạn nộp</dt>
            <dd className={`text-right font-semibold tabular-nums ${late ? 'text-error' : 'text-text'}`}>
              {dateOnly(fine.dueDate)}
              {late ? ` · trễ ${fine.daysLate} ngày` : ''}
            </dd>
          </div>
        ) : null}
        <div className="flex justify-between gap-sm py-1.5">
          <dt className="text-muted">Tiền phạt</dt>
          <dd className="text-right font-semibold tabular-nums text-text">{vnd(fine.amount)}</dd>
        </div>
        {late ? (
          <>
            <div className="flex justify-between gap-sm py-1.5">
              <dt className="text-muted">Tiền chậm nộp (0,05%/ngày)</dt>
              <dd className="text-right font-semibold tabular-nums text-error">{vnd(fine.lateAmount ?? 0)}</dd>
            </div>
            <div className="flex justify-between gap-sm py-1.5">
              <dt className="font-semibold text-text">Tổng nếu nộp hôm nay</dt>
              <dd className="text-right font-sign text-[18px] font-bold tabular-nums text-text">{vnd(total)}</dd>
            </div>
          </>
        ) : null}
      </dl>
      {fine.amountBeforeRelief ? (
        <p className="mt-xs rounded-[12px] bg-sunken px-sm py-xs text-body-sm text-text">
          Đã được giảm từ {vnd(fine.amountBeforeRelief)} theo quyết định số {fine.reliefDecisionNumber}.
        </p>
      ) : null}
    </section>
  );
}

/** "Cách nộp": the Treasury instructions from the server, in order. */
export function TreasuryGuide({ instructions }: { instructions: string[] }) {
  return (
    <section aria-label="Cách nộp phạt" className="rounded-[20px] bg-card p-md ring-1 ring-border/80">
      <h2 className="mb-sm flex items-center gap-xs text-[16px] font-bold leading-6 text-text">
        <span className="text-tertiary">
          <Icon name="format-list-bulleted" size={20} color="currentColor" />
        </span>
        Các bước nộp phạt
      </h2>
      <ol className="flex flex-col gap-sm">
        {instructions.map((text, index) => (
          <li key={text} className="flex items-start gap-sm">
            <span
              aria-hidden="true"
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-tint-primary font-sign text-[15px] font-bold text-primary"
            >
              {index + 1}
            </span>
            <span className="pt-1 text-body-md text-text">{text}</span>
          </li>
        ))}
      </ol>
      <details className="mt-sm rounded-[14px] bg-sunken/70 px-sm py-xs text-body-sm text-text">
        <summary className="cursor-pointer font-semibold">Nộp ở đâu? (quầy, ngân hàng, trực tuyến)</summary>
        <ul className="mt-xs flex list-disc flex-col gap-1 pl-md">
          <li>Tại quầy Kho bạc Nhà nước hoặc ngân hàng nơi Kho bạc mở tài khoản: mang theo quyết định xử phạt.</li>
          <li>Chuyển khoản từ tài khoản của bạn vào đúng tài khoản Kho bạc ở trên, ghi đúng nội dung chuyển khoản.</li>
          <li>Trực tuyến trên Cổng Dịch vụ công quốc gia (dichvucong.gov.vn), mục thanh toán trực tuyến, nộp phạt vi phạm hành chính, nếu quyết định của phường đã có trên Cổng.</li>
        </ul>
      </details>
    </section>
  );
}

/** What the household may ask for under Luật Xử lý vi phạm hành chính, in plain words. */
export function PenaltyRights() {
  return (
    <section aria-label="Quyền của bạn" className="rounded-[20px] bg-card p-md ring-1 ring-border/80">
      <h2 className="mb-xs flex items-center gap-xs text-[16px] font-bold leading-6 text-text">
        <span className="text-primary">
          <Icon name="shield-check-outline" size={20} color="currentColor" />
        </span>
        Quyền của bạn
      </h2>
      <ul className="flex list-disc flex-col gap-1 pl-md text-body-sm text-text">
        <li>Hoàn cảnh khó khăn: làm đơn đề nghị hoãn thi hành, giảm hoặc miễn tiền phạt, hoặc nộp nhiều lần (Điều 76, 77, 79) gửi người đã ra quyết định.</li>
        <li>Không đồng ý với quyết định: khiếu nại hoặc khởi kiện theo quy định. Vẫn nộp phạt trong thời gian chờ giải quyết, trừ khi được hoãn.</li>
        <li>Quyết định bị huỷ sau khi đã nộp: Kho bạc Nhà nước hoàn lại tiền, phường ghi nhận trên StreetBiz.</li>
      </ul>
    </section>
  );
}

/** The household's latest receipt: where it stands with the ward, and the ward's reason if it was turned down. */
export function ReceiptStatus({ receipt }: { receipt: PenaltyReceiptDto }) {
  const state = RECEIPT_STATE[receipt.status];
  return (
    <section
      aria-label="Biên lai đã gửi"
      className="flex flex-col gap-sm rounded-[20px] bg-card p-md ring-1 ring-border/80"
    >
      <div className="flex flex-wrap items-center justify-between gap-xs">
        <h2 className="font-sign text-[18px] font-bold leading-6 text-text">Biên lai đã gửi</h2>
        <StatusChip label={state.label} tone={state.tone} />
      </div>
      <div className="flex items-start gap-md">
        <EvidencePreview
          evidence={{ fileUrl: receipt.receiptUrl, evidenceType: 'PENALTY_RECEIPT' }}
          label="Biên lai"
        />
        <dl className="min-w-0 flex-1 text-body-md">
          <div className="flex justify-between gap-sm py-1">
            <dt className="text-muted">Ngày nộp</dt>
            <dd className="font-semibold tabular-nums text-text">{dateOnly(receipt.paidOn)}</dd>
          </div>
          {receipt.reference ? (
            <div className="flex justify-between gap-sm py-1">
              <dt className="text-muted">Số chứng từ</dt>
              <dd className="break-all font-semibold text-text">{receipt.reference}</dd>
            </div>
          ) : null}
          <div className="flex justify-between gap-sm py-1">
            <dt className="text-muted">Gửi lúc</dt>
            <dd className="tabular-nums text-text">{dateTime(receipt.submittedAt)}</dd>
          </div>
        </dl>
      </div>
      {receipt.status === "SUBMITTED" ? (
        <p role="status" className="text-body-md text-text/80">
          Phường sẽ đối chiếu biên lai với bảng kê của Kho bạc rồi ghi nhận khoản phạt là đã nộp. Bạn
          sẽ nhận thông báo khi có kết quả.
        </p>
      ) : null}
      {receipt.status === "ACCEPTED" ? (
        <p role="status" className="flex items-center gap-xs text-body-md text-text/80">
          <Icon
            name={receipt.treasuryCheckedAt ? "shield-check-outline" : "check-circle-outline"}
            size={18}
            color="currentColor"
            className="shrink-0 text-tertiary"
          />
          {receipt.treasuryCheckedAt
            ? "Đã khớp với bảng kê của Kho bạc."
            : "Phường đã ghi nhận theo biên lai; sẽ đối chiếu với bảng kê của Kho bạc."}
        </p>
      ) : null}
      {receipt.status === 'REJECTED' ? (
        <p
          role="alert"
          className="flex items-start gap-xs rounded-[12px] bg-[#FDEBEA] px-sm py-xs text-body-md text-[#B42318] dark:bg-[#3A1414] dark:text-[#FF9A90]"
        >
          <Icon name="alert-circle-outline" size={20} color="currentColor" className="mt-0.5 shrink-0" />
          <span>
            Phường chưa chấp nhận biên lai này
            {receipt.reviewNote ? `: ${receipt.reviewNote}` : '.'} Bạn có thể gửi lại biên lai khác.
          </span>
        </p>
      ) : null}
    </section>
  );
}

/**
 * Sends the Treasury receipt: the file (uploaded first, once), the date paid and an optional
 * voucher number. The ward checks it against the Treasury; nothing here marks the fine as paid.
 */
export function ReceiptForm({ penaltyId, issuedAt }: { penaltyId: number; issuedAt: string }) {
  const submit = useSubmitPenaltyReceipt(penaltyId);
  const today = hcmDay(new Date());
  const earliest = hcmDay(issuedAt);
  const [file, setFile] = useState<{ file: File; preview: string } | null>(null);
  const [paidOn, setPaidOn] = useState(today);
  const [reference, setReference] = useState('');
  const [note, setNote] = useState('');
  const [problem, setProblem] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  // The upload survives a failed submit, so retrying does not store the same file twice.
  const uploaded = useRef<{ file: File; url: string } | null>(null);

  const dateError =
    paidOn < earliest || paidOn > today
      ? 'Ngày nộp phải từ ngày lập biên bản đến hôm nay.'
      : undefined;
  const fileError = problem ?? undefined;
  const [triedSend, setTriedSend] = useState(false);
  const referenceError = triedSend && !reference.trim() ? "Nhập số chứng từ trên biên lai." : undefined;

  const send = async () => {
    setTriedSend(true);
    if (!file) {
      setProblem("Chọn ảnh hoặc PDF biên lai nộp Kho bạc.");
      return;
    }
    if (!reference.trim() || dateError || sending) return;
    setSending(true);
    setProblem(null);
    try {
      if (uploaded.current?.file !== file.file) {
        const stored = await vendorRegistrationApi.uploadEvidenceFile(file.file);
        uploaded.current = { file: file.file, url: stored.fileUrl };
      }
      const body: SubmitPenaltyReceiptBody = {
        receiptUrl: uploaded.current.url,
        reference: reference.trim(),
        paidOn,
        note: note.trim() || null,
      };
      await submit.mutateAsync(body);
    } catch (error) {
      setProblem(errorMessage(error));
    } finally {
      setSending(false);
    }
  };

  return (
    <form
      aria-label="Gửi biên lai nộp phạt"
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        void send();
      }}
      className="flex flex-col gap-md rounded-[20px] bg-card p-md shadow-card ring-1 ring-border/80 md:p-lg"
    >
      <h2 className="flex items-center gap-xs font-sign text-[18px] font-bold leading-6 text-text">
        <span className="text-primary">
          <Icon name="upload-outline" size={22} color="currentColor" />
        </span>
        Gửi biên lai
      </h2>
      <div className="flex flex-col gap-xs">
        <PhotoPicker
          label="Tải ảnh hoặc PDF biên lai"
          accept="image/*,application/pdf"
          uri={file?.preview}
          error={Boolean(fileError)}
          validate={(picked) => (picked.size > MAX_FILE_BYTES ? 'Tệp tối đa 5 MB.' : undefined)}
          onInvalid={setProblem}
          onChange={(preview, picked) => {
            setProblem(null);
            setFile({ file: picked, preview });
          }}
          onRemove={() => setFile(null)}
        />
        {fileError ? (
          <p role="alert" className="text-body-sm text-error">
            {fileError}
          </p>
        ) : null}
      </div>
      <label className="flex flex-col gap-1 text-label text-text">
        Ngày nộp
        <input
          type="date"
          value={paidOn}
          min={earliest}
          max={today}
          onChange={(event) => setPaidOn(event.target.value)}
          aria-invalid={dateError ? true : undefined}
          className="h-12 rounded-sm border border-border bg-card px-sm text-body-lg text-text"
        />
        {dateError ? <span className="text-body-sm text-error">{dateError}</span> : null}
      </label>
      <TextField
        label="Số chứng từ / mã giao dịch (in trên biên lai Kho bạc)"
        value={reference}
        onChangeText={setReference}
        error={referenceError}
        helperText="Phường đối chiếu số này với bảng kê của Kho bạc. Mỗi lần nộp có một số riêng."
        maxLength={100}
        disabled={sending}
      />
      <TextField
        label="Ghi chú cho phường (nếu có)"
        value={note}
        onChangeText={setNote}
        maxLength={500}
        multiline
        disabled={sending}
      />
      <Button
        label={sending ? 'Đang gửi biên lai…' : 'Gửi biên lai cho phường'}
        loading={sending}
        disabled={sending}
        onPress={() => void send()}
      />
    </form>
  );
}
