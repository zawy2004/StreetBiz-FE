import { useState } from 'react';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { Link, useNavigate } from 'react-router-dom';

import { Button, formatVnd, Icon } from '@/components/common';
import { EmptyState, ErrorState, Skeleton } from '@/components/feedback';
import { SegmentedControl } from '@/components/forms';
import { AppHeader, Screen } from '@/components/layout';
import { StatusChip } from '@/components/status';
import { errorMessage } from '@/core/api';
import type { StatusTone } from '@/theme';
import { useAuthStore } from '@/store/auth-store';
import { WardGate } from '../components/WardGate';
import { formatDateTimeVi } from '../components/review/format';
import { complianceApi, type WardViolationItem } from '../ward-api';

type Stage = 'OPEN' | 'DECIDED' | 'ALL';

/** The `status` filter of GET /ward/violations for each tab, as the app uses it. */
const STAGE_STATUSES: Record<Stage, string | undefined> = {
  OPEN: 'PENDING_SANCTION',
  DECIDED: 'UNPAID,PAID,WARNED,WAIVED,CANCELLED',
  ALL: undefined,
};

const STAGE_OPTIONS: { value: Stage; label: string }[] = [
  { value: 'OPEN', label: 'Chờ xử phạt' },
  { value: 'DECIDED', label: 'Đã quyết định' },
  { value: 'ALL', label: 'Tất cả' },
];

/** The server pages the log by 20, newest first. */
const VIOLATION_PAGE_SIZE = 20;

const STATUS: Record<string, { label: string; tone: StatusTone; edge: string }> = {
  PENDING_SANCTION: { label: 'Chờ xử phạt', tone: 'danger', edge: 'bg-danger' },
  UNPAID: { label: 'Chưa nộp phạt', tone: 'pending', edge: 'bg-[#E0A100]' },
  PAID: { label: 'Đã nộp phạt', tone: 'ok', edge: 'bg-ok' },
  WARNED: { label: 'Đã cảnh cáo', tone: 'neutral', edge: 'bg-border' },
  WAIVED: { label: 'Đã miễn phạt', tone: 'neutral', edge: 'bg-border' },
  CANCELLED: { label: 'Quyết định đã huỷ', tone: 'neutral', edge: 'bg-border' },
};

const statusOf = (status: string) =>
  STATUS[status] ?? { label: status, tone: 'neutral' as StatusTone, edge: 'bg-border' };

/**
 * "Nhật ký vi phạm" (WARD-12/13): every violation record of the ward, newest first, by stage:
 * waiting for a sanction, decided (owed, paid, warned, waived, cancelled) or all. Each row opens the
 * record, where the explanation, handover and sanction are done.
 */
export function ViolationLogScreen() {
  return (
    <WardGate>
      <ViolationLogContent />
    </WardGate>
  );
}

function ViolationLogContent() {
  const navigate = useNavigate();
  const userId = useAuthStore((state) => state.user?.id);
  const [stage, setStage] = useState<Stage>('OPEN');
  const [page, setPage] = useState(1);
  const list = useQuery({
    queryKey: ['ward', userId, 'violations', stage, page],
    queryFn: () => complianceApi.listViolations(STAGE_STATUSES[stage], page),
    placeholderData: keepPreviousData,
  });

  const pickStage = (next: Stage) => {
    setStage(next);
    setPage(1);
  };
  const rows = list.data ?? [];
  const hasNext = rows.length === VIOLATION_PAGE_SIZE;

  return (
    <Screen width="wide">
      <div className="flex flex-col gap-sm md:flex-row md:items-end md:justify-between md:gap-lg">
        <AppHeader
          title="Nhật ký vi phạm"
          subtitle="Biên bản đã lập trong phường, mới nhất trước"
          back
        />
        <div className="shrink-0 md:pb-1">
          <Button
            label="Ghi nhận vi phạm"
            variant="primary"
            fullWidth={false}
            icon={<Icon name="plus" size={18} color="currentColor" />}
            onPress={() => navigate('/ward/patrol/violations/new')}
          />
        </div>
      </div>

      <SegmentedControl value={stage} onChange={pickStage} options={STAGE_OPTIONS} />

      {list.isPending ? (
        <div aria-label="Đang tải nhật ký vi phạm" className="flex flex-col gap-sm">
          <Skeleton className="h-[88px] w-full" />
          <Skeleton className="h-[88px] w-full" />
          <Skeleton className="h-[88px] w-full" />
        </div>
      ) : list.isError ? (
        <div className="rounded-[24px] bg-card shadow-card ring-1 ring-border">
          <ErrorState message={errorMessage(list.error)} onRetry={() => void list.refetch()} />
        </div>
      ) : rows.length === 0 ? (
        <div className="rounded-[24px] bg-card shadow-card ring-1 ring-border">
          <EmptyState
            icon="check-circle-outline"
            title={page > 1 ? 'Không còn biên bản nào' : 'Không có biên bản'}
            description="Biên bản lập khi tuần tra sẽ hiện ở đây."
          />
        </div>
      ) : (
        <ol
          aria-label="Biên bản vi phạm"
          className={`overflow-hidden rounded-[24px] bg-card shadow-card ring-1 ring-border transition-opacity ${
            list.isPlaceholderData ? 'opacity-60' : ''
          }`}
        >
          {rows.map((row) => (
            <ViolationRow key={row.violationId} row={row} />
          ))}
        </ol>
      )}

      {!list.isPending && !list.isError && (page > 1 || hasNext) ? (
        <nav aria-label="Phân trang" className="flex items-center justify-between gap-sm">
          <Button
            label="Trang trước"
            variant="outline"
            fullWidth={false}
            disabled={page === 1 || list.isFetching}
            icon={<Icon name="chevron-left" size={18} color="currentColor" />}
            onPress={() => setPage((p) => Math.max(1, p - 1))}
          />
          <span className="text-body-md font-semibold text-muted">Trang {page}</span>
          <Button
            label="Trang sau"
            variant="outline"
            fullWidth={false}
            disabled={!hasNext || list.isFetching}
            onPress={() => setPage((p) => p + 1)}
          />
        </nav>
      ) : null}
    </Screen>
  );
}

function ViolationRow({ row }: { row: WardViolationItem }) {
  const status = statusOf(row.status);
  const vendor = row.vendorName ?? 'Hộ kinh doanh';
  return (
    <li className="border-b border-border last:border-b-0">
      <Link
        to={`/ward/patrol/violations/${row.violationId}`}
        aria-label={`${vendor}, ${row.violationTypeName}, ${status.label}`}
        className="flex items-stretch transition-colors hover:bg-sunken focus-visible:bg-sunken"
      >
        <span aria-hidden="true" className={`w-[5px] shrink-0 ${status.edge}`} />
        <div className="flex min-w-0 flex-1 flex-col gap-1 px-md py-sm">
          <div className="flex items-center gap-xs">
            {row.slotCode && row.slotCode !== 'N/A' ? (
              <span className="shrink-0 rounded-[6px] bg-sunken px-xs py-0.5 font-sign text-[13px] font-bold text-text">
                {row.slotCode}
              </span>
            ) : null}
            <p className="min-w-0 flex-1 truncate text-headline-sm text-text">{vendor}</p>
            <Icon name="chevron-right" size={16} color="currentColor" className="text-muted" />
          </div>
          <p className="text-body-md font-semibold text-danger">{row.violationTypeName}</p>
          <div className="flex flex-wrap items-center gap-xs">
            <StatusChip label={status.label} tone={status.tone} />
            {row.penaltyAmount != null && row.status !== 'WARNED' ? (
              <span className="font-sign text-[15px] font-bold tabular-nums text-text">
                {formatVnd(row.penaltyAmount)}
              </span>
            ) : null}
          </div>
          <p className="text-body-sm tabular-nums text-muted">
            {formatDateTimeVi(row.recordedAt) ?? row.recordedAt}, {row.recordedByName}
          </p>
        </div>
      </Link>
    </li>
  );
}
