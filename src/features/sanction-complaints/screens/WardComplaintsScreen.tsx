import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';

import { EmptyState, ErrorState, Skeleton } from '@/components/feedback';
import { FilterChips } from '@/components/forms';
import { AppHeader, Screen } from '@/components/layout';
import { errorMessage } from '@/core/api';
import { WardGate } from '@/features/ward-administration/components/WardGate';
import { ComplaintRow, WardSanctionTabs } from '../components/SanctionParts';
import { wardSanctionApi, type Complaint } from '../sanction-api';
import { isOpenComplaint } from '../sanction-view';

type View = 'OPEN' | 'SUBMITTED' | 'ACCEPTED' | 'CLOSED' | 'ALL';

const matches = (view: View, complaint: Complaint) =>
  view === 'ALL' ||
  (view === 'OPEN' && isOpenComplaint(complaint.status)) ||
  (view === 'CLOSED' && !isOpenComplaint(complaint.status)) ||
  complaint.status === view;

/**
 * The complaints households filed against this ward's sanction and revocation decisions (Luật Khiếu
 * nại: 7 working days to accept, 30 days to resolve, 45 for a complex case). The open ones come
 * first, the nearest deadline on top; a deadline already passed is marked.
 */
export function WardComplaintsScreen() {
  const navigate = useNavigate();
  const [view, setView] = useState<View>('OPEN');
  const list = useQuery({
    queryKey: ['ward', 'sanction-complaints'],
    queryFn: () => wardSanctionApi.complaints(),
  });
  const all = list.data ?? [];
  const count = (v: View) => all.filter((c) => matches(v, c)).length;
  const shown = all
    .filter((c) => matches(view, c))
    .sort(
      (a, b) =>
        Number(isOpenComplaint(b.status)) - Number(isOpenComplaint(a.status)) ||
        Number(b.overdue) - Number(a.overdue) ||
        (a.currentDueOn ?? '9999').localeCompare(b.currentDueOn ?? '9999') ||
        b.submittedAt.localeCompare(a.submittedAt),
    );

  return (
    <WardGate>
      <Screen width="wide">
        <AppHeader
          title="Khiếu nại quyết định"
          subtitle="Đơn khiếu nại lần đầu về quyết định xử phạt và quyết định thu hồi ô của phường. Thụ lý trong 7 ngày làm việc, giải quyết trong 30 ngày (vụ việc phức tạp 45 ngày)."
        />
        <WardSanctionTabs active="/ward/complaints" />
        <FilterChips
          value={view}
          onChange={setView}
          options={[
            { value: 'OPEN', label: 'Đang mở', count: count('OPEN') },
            { value: 'SUBMITTED', label: 'Chờ thụ lý', count: count('SUBMITTED') },
            { value: 'ACCEPTED', label: 'Đang giải quyết', count: count('ACCEPTED') },
            { value: 'CLOSED', label: 'Đã đóng', count: count('CLOSED') },
            { value: 'ALL', label: 'Tất cả', count: all.length },
          ]}
        />
        {list.isPending ? (
          <div role="status" aria-label="Đang tải đơn khiếu nại" className="flex flex-col gap-sm">
            {[0, 1, 2].map((i) => (
              <Skeleton key={i} className="h-[88px] w-full !rounded-[16px]" />
            ))}
          </div>
        ) : list.isError ? (
          <ErrorState message={errorMessage(list.error)} onRetry={() => void list.refetch()} />
        ) : shown.length === 0 ? (
          <EmptyState
            icon="check-circle-outline"
            title="Không có đơn nào"
            description={view === 'OPEN' ? 'Không có đơn khiếu nại nào đang chờ phường.' : 'Không có đơn ở mục này.'}
          />
        ) : (
          <ul className="flex flex-col gap-sm">
            {shown.map((complaint) => (
              <li key={complaint.complaintId}>
                <ComplaintRow
                  complaint={complaint}
                  onOpen={() => navigate(`/ward/complaints/${complaint.complaintId}`)}
                />
              </li>
            ))}
          </ul>
        )}
      </Screen>
    </WardGate>
  );
}
