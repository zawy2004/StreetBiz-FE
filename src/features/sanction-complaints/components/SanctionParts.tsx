import { useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';

import { Button, formatVnd, Icon, type IconName } from '@/components/common';
import { EmptyState, showToast } from '@/components/feedback';
import { VERDICT_TONES } from '@/components/illustrations';
import { StatusChip } from '@/components/status';
import { errorMessage } from '@/core/api';
import { saveFile } from '@/core/utils/save-file';
import type { Complaint, PenaltyRefund, Revocation, RevocationSettlement } from '../sanction-api';
import {
  COMPLAINT_STATUS,
  REFUND_SHORT,
  REFUND_TONE,
  REVOCATION_STATUS,
  at,
  day,
  deadlineLine,
} from '../sanction-view';

/** In demo mode there are no complaints to show: these records live only on the server. */
export function LiveOnlyNotice({ what }: { what: string }) {
  return (
    <div className="rounded-[24px] bg-card shadow-card ring-1 ring-border">
      <EmptyState
        icon="connection-outline"
        title="Cần kết nối máy chủ"
        description={`${what} là hồ sơ pháp lý lưu trên máy chủ StreetBiz, không có ở chế độ demo.`}
      />
    </div>
  );
}

/** Label/value pairs, the dl of every record card. Empty values are skipped. */
export function Facts({ rows }: { rows: [string, ReactNode][] }) {
  const shown = rows.filter(([, value]) => value !== null && value !== undefined && value !== '');
  return (
    <dl className="grid gap-x-md gap-y-sm text-body-md sm:grid-cols-[minmax(0,180px)_minmax(0,1fr)]">
      {shown.map(([label, value]) => (
        <div key={label} className="contents">
          <dt className="text-body-sm text-muted sm:pt-0.5">{label}</dt>
          <dd className="min-w-0 whitespace-pre-line break-words text-text">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

/** A titled card. */
export function Panel({
  title,
  description,
  children,
  tone,
}: {
  title: string;
  description?: ReactNode;
  children: ReactNode;
  tone?: 'pending' | 'danger' | 'ok';
}) {
  const wash = tone ? VERDICT_TONES[tone].wash : 'bg-card';
  return (
    <section
      aria-label={title}
      className={`flex flex-col gap-sm rounded-[20px] p-md shadow-card ring-1 ring-border md:p-lg ${wash}`}
    >
      <div>
        <h2 className="font-heading text-[18px] font-bold text-text">{title}</h2>
        {description ? <p className="mt-0.5 text-body-sm text-muted">{description}</p> : null}
      </div>
      {children}
    </section>
  );
}

/** What has to happen next, as the server words it. */
export function NextStep({ text, overdue = false }: { text: string; overdue?: boolean }) {
  const tone = overdue ? VERDICT_TONES.danger : VERDICT_TONES.pending;
  if (!text) return null;
  return (
    <p className={`flex items-start gap-xs rounded-[14px] px-md py-sm text-body-md font-semibold ${tone.wash} ${tone.ink}`}>
      <Icon name={overdue ? 'alert-circle-outline' : 'arrow-right'} size={18} color="currentColor" className="mt-0.5 shrink-0" />
      <span>{text}</span>
    </p>
  );
}

/** Downloads one .docx the server prints for the record. */
export function DocumentButton({
  label,
  fileName,
  load,
}: {
  label: string;
  fileName: string;
  load: () => Promise<Blob>;
}) {
  const [busy, setBusy] = useState(false);
  return (
    <Button
      label={label}
      variant="outline"
      size="sm"
      fullWidth={false}
      loading={busy}
      icon={<Icon name="download" size={16} color="currentColor" />}
      onPress={async () => {
        setBusy(true);
        try {
          saveFile(await load(), fileName);
        } catch (error) {
          showToast(errorMessage(error));
        } finally {
          setBusy(false);
        }
      }}
    />
  );
}

export function ComplaintStatusChip({ status }: { status: Complaint['status'] }) {
  const label = COMPLAINT_STATUS[status];
  return <StatusChip label={label?.label ?? status} tone={label?.tone ?? 'neutral'} />;
}

export function RefundStatusChip({ status }: { status: PenaltyRefund['status'] }) {
  return <StatusChip label={REFUND_SHORT[status] ?? status} tone={REFUND_TONE[status] ?? 'neutral'} />;
}

export function RevocationStatusChip({ status }: { status: Revocation['status'] }) {
  const label = REVOCATION_STATUS[status];
  return <StatusChip label={label?.label ?? status} tone={label?.tone ?? 'neutral'} />;
}

/** One complaint in a list: what it is against, who filed it, where it stands and by when. */
export function ComplaintRow({ complaint, onOpen }: { complaint: Complaint; onOpen: () => void }) {
  const deadline =
    complaint.status === 'SUBMITTED' || complaint.status === 'ACCEPTED'
      ? deadlineLine(complaint.daysLeft, complaint.currentDueOn, complaint.overdue)
      : '';
  return (
    <button
      type="button"
      onClick={onOpen}
      className={`flex w-full items-center gap-sm rounded-[16px] bg-card p-md text-left shadow-card transition-shadow hover:shadow-card-hover ${complaint.overdue ? 'ring-2 ring-error/50' : 'ring-1 ring-border'}`}
    >
      <span
        aria-hidden="true"
        className="hidden h-11 w-11 shrink-0 items-center justify-center rounded-[10px] bg-tint-primary text-primary sm:flex"
      >
        <Icon name={complaint.targetType === 'PENALTY' ? 'gavel' : 'block-helper'} size={22} color="currentColor" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-body-sm font-semibold text-primary">
          Đơn #{complaint.complaintId} · {complaint.targetType === 'PENALTY' ? 'Quyết định xử phạt' : 'Quyết định thu hồi ô'}
        </span>
        <span className="block truncate text-[16px] font-semibold text-text">
          {complaint.targetTitle}
        </span>
        <span className="mt-0.5 flex flex-wrap gap-x-sm text-body-sm text-muted">
          {complaint.vendorName ? <span>{complaint.vendorName}</span> : null}
          {complaint.slotCode ? <span>Ô {complaint.slotCode}</span> : null}
          <span>Nộp {at(complaint.submittedAt)}</span>
          {deadline ? (
            <span className={complaint.overdue ? 'font-semibold text-error' : 'font-medium text-text/80'}>
              {deadline}
            </span>
          ) : null}
        </span>
      </span>
      <ComplaintStatusChip status={complaint.status} />
      <Icon name="chevron-right" size={20} color="currentColor" className="shrink-0 text-muted" />
    </button>
  );
}

/** The refund's money and its trail, from the decision to the household's confirmation. */
export function RefundFacts({ refund }: { refund: PenaltyRefund }) {
  return (
    <Facts
      rows={[
        ['Căn cứ hoàn', `Quyết định ${refund.basisDecisionNumber} (${at(refund.basisDecidedAt)})`],
        ['Quyết định xử phạt', refund.penaltyDecisionNumber],
        ['Tiền phạt hoàn', formatVnd(refund.fineAmount)],
        ['Tiền chậm nộp hoàn', refund.lateAmount > 0 ? formatVnd(refund.lateAmount) : null],
        ['Tổng hoàn', <strong key="t">{formatVnd(refund.total)}</strong>],
        [
          'Tài khoản nhận',
          refund.accountNumber
            ? `${refund.accountHolder ?? ''} · ${refund.accountNumber} · ${refund.bankName ?? ''}`
            : null,
        ],
        ['Hạn lập lệnh hoàn trả', refund.orderNumber ? null : day(refund.orderDueOn)],
        [
          'Lệnh hoàn trả',
          refund.orderNumber ? `Số ${refund.orderNumber}, ngày ${day(refund.orderIssuedOn)}` : null,
        ],
        [
          'Kho bạc đã hoàn',
          refund.treasuryReference
            ? `Chứng từ ${refund.treasuryReference}, ngày ${day(refund.treasuryRefundedOn)}`
            : null,
        ],
        ['Hộ xác nhận đã nhận', at(refund.vendorConfirmedAt)],
        [
          'Hộ báo chưa nhận',
          refund.disputedAt ? `${at(refund.disputedAt)}: ${refund.disputeNote ?? ''}` : null,
        ],
      ]}
    />
  );
}

/**
 * The money of a revocation: unused days of the current period, the rent that comes back, the
 * deposit and what of it comes back once the fees still owed are set off (never a fine).
 */
export function SettlementCard({
  settlement,
  title = 'Tiền thuê và tiền đặt cọc',
}: {
  settlement: RevocationSettlement;
  title?: string;
}) {
  const rows: { icon: IconName; label: string; value: string; strong?: boolean }[] = [
    { icon: 'calendar-clock-outline', label: 'Số ngày chưa dùng của kỳ hiện tại', value: `${settlement.unusedDays} ngày` },
    { icon: 'cash-multiple', label: 'Tiền thuê hoàn lại', value: formatVnd(settlement.rentRefund), strong: true },
    { icon: 'wallet-outline', label: 'Tiền đặt cọc đã nộp', value: formatVnd(settlement.depositPaid) },
    { icon: 'receipt-text-outline', label: 'Phí thuê còn nợ (trừ vào cọc)', value: formatVnd(settlement.outstandingFees) },
    { icon: 'bank', label: 'Tiền cọc dự kiến hoàn', value: formatVnd(settlement.depositRefundEstimate), strong: true },
  ];
  return (
    <Panel
      title={title}
      description={
        settlement.frozen
          ? 'Đã chốt theo quyết định thu hồi.'
          : 'Tính như thể quyết định hôm nay; con số chốt khi ra quyết định.'
      }
    >
      <ul className="flex flex-col divide-y divide-dotted divide-border">
        {rows.map((row) => (
          <li key={row.label} className="flex items-center justify-between gap-sm py-xs">
            <span className="flex items-center gap-xs text-body-md text-text/85">
              <Icon name={row.icon} size={17} color="currentColor" className="text-muted" />
              {row.label}
            </span>
            <span className={`font-tabular ${row.strong ? 'text-[17px] font-bold text-text' : 'text-text'}`}>
              {row.value}
            </span>
          </li>
        ))}
      </ul>
      {settlement.depositRefundDueOn ? (
        <p className="text-body-sm text-muted">
          Hoàn cọc chậm nhất ngày {day(settlement.depositRefundDueOn)} (15 ngày sau hạn bàn giao ô).
        </p>
      ) : null}
      {settlement.notes.length > 0 ? (
        <ul className="flex list-disc flex-col gap-0.5 pl-md text-body-sm text-text/80">
          {settlement.notes.map((note) => (
            <li key={note}>{note}</li>
          ))}
        </ul>
      ) : null}
    </Panel>
  );
}

/** A small form block: its fields, then one confirm and one cancel button. */
export function ActionForm({
  title,
  children,
  confirmLabel,
  confirmVariant = 'primary',
  disabled,
  pending,
  error,
  onConfirm,
  onCancel,
}: {
  title: string;
  children: ReactNode;
  confirmLabel: string;
  confirmVariant?: 'primary' | 'danger' | 'approve' | 'civic';
  disabled: boolean;
  pending: boolean;
  error?: string | null;
  onConfirm: () => void;
  onCancel?: () => void;
}) {
  return (
    <div
      role="group"
      aria-label={title}
      className="flex flex-col gap-sm rounded-[16px] bg-sunken p-sm ring-1 ring-border md:p-md"
    >
      <p className="text-label font-semibold text-text">{title}</p>
      {children}
      {error ? (
        <p role="alert" className="text-body-md font-semibold text-error">
          {error}
        </p>
      ) : null}
      <div className="flex flex-wrap justify-end gap-xs">
        {onCancel ? <Button label="Đóng" variant="ghost" fullWidth={false} onPress={onCancel} /> : null}
        <Button
          label={confirmLabel}
          variant={confirmVariant}
          fullWidth={false}
          loading={pending}
          disabled={disabled || pending}
          onPress={onConfirm}
        />
      </div>
    </div>
  );
}

const WARD_SANCTION_TABS = [
  { to: '/ward/complaints', label: 'Đơn khiếu nại', icon: 'gavel' as IconName },
  { to: '/ward/penalty-refunds', label: 'Hoàn tiền phạt', icon: 'bank' as IconName },
  { to: '/ward/revocations', label: 'Thu hồi ô', icon: 'block-helper' as IconName },
];

/** The three lists of the ward's side of a sanction, one tap apart. */
export function WardSanctionTabs({ active }: { active: string }) {
  return (
    <nav aria-label="Khiếu nại, hoàn tiền phạt, thu hồi ô" className="no-scrollbar flex gap-xs overflow-x-auto py-0.5">
      {WARD_SANCTION_TABS.map((tab) => {
        const current = tab.to === active;
        return (
          <Link
            key={tab.to}
            to={tab.to}
            aria-current={current ? 'page' : undefined}
            className={`inline-flex h-10 shrink-0 items-center gap-1.5 rounded-full px-md text-label transition-colors ${current ? 'bg-indigo font-semibold text-on-indigo' : 'bg-card text-text shadow-card ring-1 ring-border hover:ring-text/25'}`}
          >
            <Icon name={tab.icon} size={16} color="currentColor" />
            {tab.label}
          </Link>
        );
      })}
    </nav>
  );
}
