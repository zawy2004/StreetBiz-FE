import type { StatusTone } from '@/theme';
import type {
  ComplaintDecision,
  ComplaintStatus,
  RefundStatus,
  RequestedOutcome,
  RevocationKind,
  RevocationStatus,
} from './sanction-api';

type Label = { label: string; tone: StatusTone };

export const COMPLAINT_STATUS: Record<ComplaintStatus, Label> = {
  SUBMITTED: { label: 'Chờ thụ lý', tone: 'pending' },
  ACCEPTED: { label: 'Đang giải quyết', tone: 'pending' },
  NOT_ACCEPTED: { label: 'Không thụ lý', tone: 'neutral' },
  WITHDRAWN: { label: 'Đã rút đơn', tone: 'neutral' },
  RESOLVED: { label: 'Đã có quyết định', tone: 'ok' },
};

export const REFUND_TONE: Record<RefundStatus, StatusTone> = {
  AWAITING_ACCOUNT: 'pending',
  AWAITING_ORDER: 'pending',
  ORDER_SENT: 'pending',
  REFUNDED: 'ok',
  CONFIRMED: 'ok',
  DISPUTED: 'danger',
};

/** Short labels for a chip; the server's own statusLabel is the long form. */
export const REFUND_SHORT: Record<RefundStatus, string> = {
  AWAITING_ACCOUNT: 'Chờ tài khoản',
  AWAITING_ORDER: 'Chờ lệnh hoàn trả',
  ORDER_SENT: 'Đã gửi Kho bạc',
  REFUNDED: 'Kho bạc đã hoàn',
  CONFIRMED: 'Đã nhận tiền',
  DISPUTED: 'Báo chưa nhận',
};

export const REVOCATION_STATUS: Record<RevocationStatus, Label> = {
  NOTICED: { label: 'Đã thông báo dự kiến', tone: 'pending' },
  DECIDED: { label: 'Đã quyết định thu hồi', tone: 'danger' },
  WITHDRAWN: { label: 'Đã rút thông báo', tone: 'neutral' },
  ANNULLED: { label: 'Quyết định đã bị huỷ', tone: 'ok' },
};

export const REVOCATION_KIND_LABEL: Record<RevocationKind, string> = {
  VIOLATION: 'Do vi phạm điều kiện sử dụng ô',
  PUBLIC_INTEREST: 'Vì lợi ích công cộng (chỉnh trang, thi công, sự kiện...)',
  FORCE_MAJEURE: 'Do sự kiện bất khả kháng',
};

export const REQUESTED_OUTCOME_LABEL: Record<RequestedOutcome, string> = {
  ANNUL: 'Huỷ quyết định',
  AMEND: 'Sửa (giảm) quyết định',
};

export const DECISION_LABEL: Record<ComplaintDecision, string> = {
  UPHELD: 'Giữ nguyên quyết định',
  AMENDED: 'Sửa quyết định',
  ANNULLED: 'Huỷ quyết định',
};

export const isOpenComplaint = (status: ComplaintStatus) =>
  status === 'SUBMITTED' || status === 'ACCEPTED';

/** "25/10/2026" from "2026-10-25" (a calendar day, never shifted by a time zone). */
export function day(isoDate: string | null | undefined): string {
  if (!isoDate) return '';
  const [year, month, dayOfMonth] = isoDate.slice(0, 10).split('-');
  return `${dayOfMonth}/${month}/${year}`;
}

const instant = new Intl.DateTimeFormat('vi-VN', {
  timeZone: 'Asia/Ho_Chi_Minh',
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
});

/** "08:12 09/10/2026" (vi-VN order) in Vietnam time from a server instant (UTC, with or without a "Z"). */
export function at(iso: string | null | undefined): string {
  if (!iso) return '';
  const date = new Date(/[zZ]|[+-]\d\d:?\d\d$/.test(iso) ? iso : `${iso}Z`);
  return Number.isNaN(date.getTime()) ? '' : instant.format(date);
}

/** Today in Vietnam as "yyyy-MM-dd", the default of a date field. */
export function todayVn(now: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Ho_Chi_Minh' }).format(now);
}

/** "datetime-local" value (Vietnam time) to the UTC ISO instant the server stores. */
export function vnLocalToIso(local: string): string | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(local);
  if (!match) return null;
  const [, y, m, d, hh, mm] = match.map(Number) as [number, number, number, number, number, number];
  return new Date(Date.UTC(y, m - 1, d, hh - 7, mm)).toISOString();
}

/** A sentence on the deadline a complaint runs against now. */
export function deadlineLine(daysLeft: number | null, dueOn: string | null, overdue: boolean): string {
  if (!dueOn) return '';
  if (overdue) return `Quá hạn từ ${day(dueOn)}`;
  if (daysLeft == null) return `Hạn ${day(dueOn)}`;
  return daysLeft === 0 ? `Hạn hôm nay (${day(dueOn)})` : `Còn ${daysLeft} ngày (hạn ${day(dueOn)})`;
}

/** Account numbers are digits only, 6 to 30 of them (the server's rule). */
export const isAccountNumber = (value: string) => /^[0-9]{6,30}$/.test(value.trim());

export const complaintDocName = (id: number, kind: string) =>
  `${kind === 'application' ? 'don-khieu-nai' : kind === 'acceptance' ? 'thong-bao-thu-ly' : 'quyet-dinh-giai-quyet'}-${id}.docx`;

export const revocationDocName = (id: number, kind: string) =>
  `${kind === 'notice' ? 'thong-bao-du-kien-thu-hoi' : 'quyet-dinh-thu-hoi'}-${id}.docx`;

/** Now in Vietnam as a "datetime-local" value ("2026-12-12T09:30"). */
export function nowVnLocal(now: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Ho_Chi_Minh',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(now);
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? '00';
  return `${get('year')}-${get('month')}-${get('day')}T${get('hour')}:${get('minute')}`;
}

/** The file name at the end of an upload URL, for the saved copy. */
export const fileNameOf = (url: string) => url.split('/').pop() || 'tep-dinh-kem';

/** "12/2000" under a long text field. */
export const counter = (text: string, max: number) => `${text.trim().length}/${max}`;
