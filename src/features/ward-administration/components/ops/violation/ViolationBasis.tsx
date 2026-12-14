import { Button, Icon } from '@/components/common';
import { TextField } from '@/components/forms';
import { VERDICT_TONES } from '@/components/illustrations';
import { StatusChip } from '@/components/status';
import { formatDay } from '@/features/fee-schedules/schedule-progress';
import { formatDateTimeVi } from '../../review/format';
import type { ViolationEvidence } from '../../../ward-api';
import { VERIFICATION_NOTE } from './violation-basis';

/**
 * The basis of the record and when the violation happened. Shown under the scene description:
 * the scan it was raised from, or, for a record from a report without one, the two ways to make
 * it lawful (scan now, or verify in writing). The time of the violation is optional: by default
 * it is the time of the record, and the one-year limitation runs from it.
 */
export function ViolationBasisFields({
  sourceReportId,
  scanId,
  occurredAt,
  onOccurredAt,
  maxOccurredAt,
  verificationNote,
  onVerificationNote,
  onScanNow,
}: {
  sourceReportId: string | undefined;
  scanId: string | undefined;
  occurredAt: string;
  onOccurredAt: (value: string) => void;
  /** "datetime-local" now, in Vietnam time. */
  maxOccurredAt: string;
  verificationNote: string;
  onVerificationNote: (value: string) => void;
  onScanNow: (() => void) | null;
}) {
  const ok = VERDICT_TONES.ok;
  const pending = VERDICT_TONES.pending;
  return (
    <div className="flex flex-col gap-sm">
      {scanId ? (
        <p className={`flex items-start gap-xs rounded-[14px] px-md py-sm text-body-md ${ok.wash} ${ok.ink}`}>
          <Icon name="qrcode-scan" size={18} color="currentColor" className="mt-0.5 shrink-0" />
          <span>
            Căn cứ: lượt quét mã QR #{scanId} của bạn tại ô (có vị trí GPS). Biên bản ghi lại thời điểm
            và khoảng cách của lượt quét này.
          </span>
        </p>
      ) : sourceReportId ? (
        <div className={`flex flex-col gap-sm rounded-[14px] px-md py-sm ${pending.wash}`}>
          <p className={`text-body-md font-semibold ${pending.ink}`}>
            Phản ánh của người dân chỉ là nguồn tin, chưa đủ để lập biên bản.
          </p>
          <p className="text-body-md text-text">
            Đến ô quét mã QR giấy phép (bật định vị) rồi lập biên bản từ kết quả quét, hoặc ghi biên bản
            xác minh nêu rõ từng nguồn đối chứng.
          </p>
          {onScanNow ? (
            <Button
              label="Quét mã QR tại ô"
              variant="outline"
              size="sm"
              fullWidth={false}
              icon={<Icon name="qrcode-scan" size={16} color="currentColor" />}
              onPress={onScanNow}
            />
          ) : null}
        </div>
      ) : null}
      {!scanId ? (
        <TextField
          label={
            sourceReportId
              ? 'Biên bản xác minh (Điều 59 Luật XLVPHC) — nếu không quét mã tại ô'
              : 'Biên bản xác minh (Điều 59), nếu vi phạm không được phát hiện trực tiếp'
          }
          value={verificationNote}
          onChangeText={onVerificationNote}
          multiline
          maxLength={VERIFICATION_NOTE.max}
          counter={`${verificationNote.trim().length}/${VERIFICATION_NOTE.max}`}
          helperText="Nêu từng nguồn đã đối chứng: hai phản ánh độc lập, lời thừa nhận của hộ kinh doanh, hình ảnh camera công cộng... (tối thiểu 30 ký tự)."
        />
      ) : null}
      <label className="flex flex-col gap-1 text-label text-text">
        Thời điểm xảy ra vi phạm (để trống nếu là lúc lập biên bản)
        <input
          type="datetime-local"
          value={occurredAt}
          max={maxOccurredAt}
          onChange={(e) => onOccurredAt(e.target.value)}
          className="h-12 rounded-sm border border-border bg-card px-sm text-body-lg text-text"
        />
        <span className="text-body-sm font-normal text-muted">
          Thời hiệu xử phạt 1 năm tính từ thời điểm này.
        </span>
      </label>
    </div>
  );
}

const ORIGIN_LABEL: Record<string, string> = {
  OFFICER: 'Cán bộ phường',
  CITIZEN: 'Người dân (nguồn tin)',
  VENDOR: 'Hộ kinh doanh',
};

/**
 * The evidence chain of a record, as the decider reads it before signing: when it happened, the
 * limitation and the time to decide, then each link with who it came from and what the server can
 * vouch for (its time, the position declared and the distance from the slot, the reference printed
 * on the record). Anything the ward did not capture itself is marked as a lead only.
 */
export function EvidenceChain({
  evidence,
  onOpenFile,
}: {
  evidence: ViolationEvidence;
  onOpenFile: (fileUrl: string) => void;
}) {
  const danger = VERDICT_TONES.danger;
  return (
    <div className="flex flex-col gap-sm">
      {evidence.warnings.length > 0 ? (
        <ul role="alert" className={`flex flex-col gap-1 rounded-[14px] px-md py-sm text-body-md font-semibold ${danger.wash} ${danger.ink}`}>
          {evidence.warnings.map((w) => (
            <li key={w}>{w}</li>
          ))}
        </ul>
      ) : null}
      <dl className="grid gap-x-md gap-y-1 text-body-md sm:grid-cols-[minmax(0,200px)_minmax(0,1fr)]">
        <dt className="text-body-sm text-muted">Thời điểm vi phạm</dt>
        <dd className="text-text">
          {formatDateTimeVi(evidence.occurredAt)}
          {evidence.occurredAtDeclared ? ' (cán bộ ghi)' : ' (lúc lập biên bản)'}
        </dd>
        <dt className="text-body-sm text-muted">Thời hiệu xử phạt đến hết</dt>
        <dd className="text-text">{formatDay(evidence.limitationEndsOn)}</dd>
        <dt className="text-body-sm text-muted">Hạn ra quyết định</dt>
        <dd className="text-text">{formatDay(evidence.decisionDueOn)}</dd>
        {evidence.verificationNote ? (
          <>
            <dt className="text-body-sm text-muted">Biên bản xác minh</dt>
            <dd className="whitespace-pre-line text-text">{evidence.verificationNote}</dd>
          </>
        ) : null}
      </dl>
      <ol className="flex flex-col gap-xs">
        {evidence.items.map((item, index) => (
          <li
            key={`${item.kind}-${index}`}
            className="flex flex-col gap-0.5 rounded-[14px] bg-card px-md py-sm ring-1 ring-border"
          >
            <div className="flex flex-wrap items-center gap-xs">
              <span className="text-body-md font-semibold text-text">{item.label}</span>
              <StatusChip
                label={item.verified ? 'Cán bộ ghi nhận' : 'Chưa xác thực'}
                tone={item.verified ? 'ok' : 'pending'}
              />
            </div>
            <p className="text-body-sm text-muted">
              {ORIGIN_LABEL[item.origin] ?? item.origin}
              {item.byName ? ` · ${item.byName}` : ''} · {formatDateTimeVi(item.at)}
              {item.distanceMeters != null ? ` · cách ô ${Math.round(item.distanceMeters)} m` : ''}
            </p>
            {item.capture ? (
              <p className="text-body-sm text-muted">
                {item.capture.captureMethodLabel} · máy chủ nhận {formatDateTimeVi(item.capture.receivedAt)}
                {item.capture.accuracyMeters != null ? ` · sai số GPS ${Math.round(item.capture.accuracyMeters)} m` : ''}
                {' · mã đối chiếu '}
                <span className="font-tabular font-semibold text-text">{item.capture.shortHash}</span>
              </p>
            ) : null}
            {item.note ? <p className="text-body-sm text-text/80">{item.note}</p> : null}
            {item.fileUrl ? (
              <button
                type="button"
                className="self-start text-body-sm font-semibold text-primary underline"
                onClick={() => onOpenFile(item.fileUrl!)}
              >
                Mở tệp
              </button>
            ) : null}
          </li>
        ))}
      </ol>
    </div>
  );
}
