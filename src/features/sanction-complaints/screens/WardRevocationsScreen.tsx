import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';

import { Button, Icon } from '@/components/common';
import { EmptyState, ErrorState, Skeleton } from '@/components/feedback';
import { FilterChips } from '@/components/forms';
import { AppHeader, Screen } from '@/components/layout';
import { errorMessage } from '@/core/api';
import { WardGate } from '@/features/ward-administration/components/WardGate';
import { RevocationStatusChip, WardSanctionTabs } from '../components/SanctionParts';
import { wardSanctionApi, type Revocation, type RevocationStatus } from '../sanction-api';
import { at, day } from '../sanction-view';

type View = RevocationStatus | 'ALL';

/**
 * Slot permits the ward is taking back, in two steps: the notice of the intended revocation opens
 * the household's time to explain, then the sanction authority decides. Open notices come first.
 * A new notice starts from the permit (Tuần tra → quét mã → Thu hồi) or by its number here.
 */
export function WardRevocationsScreen() {
  const navigate = useNavigate();
  const [view, setView] = useState<View>('NOTICED');
  const list = useQuery({ queryKey: ['ward', 'revocations'], queryFn: () => wardSanctionApi.revocations() });
  const all = list.data ?? [];
  const count = (v: View) => (v === 'ALL' ? all.length : all.filter((r) => r.status === v).length);
  const shown = all
    .filter((r) => view === 'ALL' || r.status === view)
    .sort((a, b) => b.noticedAt.localeCompare(a.noticedAt));

  return (
    <WardGate>
      <Screen width="wide">
        <AppHeader
          title="Thu hồi ô"
          subtitle="Thông báo dự kiến thu hồi, giải trình của hộ kinh doanh, rồi mới ra quyết định. Kỳ thuê đã trả trước mà chưa bắt đầu được hoàn đủ; tiền cọc hoàn trong 15 ngày."
          right={
            <Button
              label="Thông báo mới"
              variant="outline"
              size="sm"
              fullWidth={false}
              icon={<Icon name="plus" size={16} color="currentColor" />}
              onPress={() => navigate('/ward/revocations/new')}
            />
          }
        />
        <WardSanctionTabs active="/ward/revocations" />
        <FilterChips
          value={view}
          onChange={setView}
          options={[
            { value: 'NOTICED', label: 'Đang chờ quyết định', count: count('NOTICED') },
            { value: 'DECIDED', label: 'Đã thu hồi', count: count('DECIDED') },
            { value: 'WITHDRAWN', label: 'Đã rút', count: count('WITHDRAWN') },
            { value: 'ANNULLED', label: 'Bị huỷ', count: count('ANNULLED') },
            { value: 'ALL', label: 'Tất cả', count: all.length },
          ]}
        />
        {list.isPending ? (
          <Skeleton className="h-[120px] w-full !rounded-[16px]" />
        ) : list.isError ? (
          <ErrorState message={errorMessage(list.error)} onRetry={() => void list.refetch()} />
        ) : shown.length === 0 ? (
          <EmptyState icon="check-circle-outline" title="Không có hồ sơ nào" description="Không có hồ sơ thu hồi ở mục này." />
        ) : (
          <ul className="flex flex-col gap-sm">
            {shown.map((revocation) => (
              <li key={revocation.revocationId}>
                <RevocationRow
                  revocation={revocation}
                  onOpen={() => navigate(`/ward/revocations/${revocation.revocationId}`)}
                />
              </li>
            ))}
          </ul>
        )}
      </Screen>
    </WardGate>
  );
}

function RevocationRow({ revocation: r, onOpen }: { revocation: Revocation; onOpen: () => void }) {
  const waiting = r.status === 'NOTICED';
  return (
    <button
      type="button"
      onClick={onOpen}
      className="flex w-full items-center gap-sm rounded-[16px] bg-card p-md text-left shadow-card ring-1 ring-border transition-shadow hover:shadow-card-hover"
    >
      <span className="min-w-0 flex-1">
        <span className="block text-body-sm font-semibold text-primary">
          Ô {r.slotCode ?? '—'} · {r.kindLabel}
        </span>
        <span className="block truncate text-[16px] font-semibold text-text">{r.vendorName ?? 'Hộ kinh doanh'}</span>
        <span className="mt-0.5 flex flex-wrap gap-x-sm text-body-sm text-muted">
          <span>Thông báo {at(r.noticedAt)}</span>
          {waiting ? (
            <span className="font-medium text-text/80">
              {r.explainedAt ? 'Đã giải trình' : `Hạn giải trình ${day(r.explanationDueOn)}`}
            </span>
          ) : null}
          {r.decisionNumber ? <span>Quyết định {r.decisionNumber}</span> : null}
          {r.openComplaintId ? <span className="font-semibold text-error">Đang bị khiếu nại</span> : null}
        </span>
      </span>
      <RevocationStatusChip status={r.status} />
      <Icon name="chevron-right" size={20} color="currentColor" className="shrink-0 text-muted" />
    </button>
  );
}
