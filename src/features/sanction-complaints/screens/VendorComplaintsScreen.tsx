import { useQuery } from '@tanstack/react-query';
import { Link, useNavigate } from 'react-router-dom';

import { Button, formatVnd } from '@/components/common';
import { EmptyState, ErrorState, Skeleton } from '@/components/feedback';
import { AppHeader, Screen, Section } from '@/components/layout';
import { errorMessage } from '@/core/api';
import { isLiveApi } from '@/core/config/env';
import { ComplaintRow, LiveOnlyNotice } from '../components/SanctionParts';
import { VendorRefundCard } from '../components/VendorRefundCard';
import { vendorSanctionApi, type ComplaintTarget } from '../sanction-api';
import { day } from '../sanction-view';

/**
 * The household's side of the ward's decisions: the fines it gets back from the Treasury (with what
 * it has to do), its complaints, and every decision it can still complain about with the last day
 * to do it (90 days from the decision, Điều 9 Luật Khiếu nại).
 */
export function VendorComplaintsScreen() {
  return (
    <Screen>
      <AppHeader
        title="Khiếu nại & hoàn tiền phạt"
        subtitle="Không đồng ý với quyết định xử phạt hoặc quyết định thu hồi ô, bạn khiếu nại lần đầu đến người đã ra quyết định trong 90 ngày."
        back
      />
      {isLiveApi ? <VendorComplaintsBody /> : <LiveOnlyNotice what="Đơn khiếu nại và khoản hoàn tiền phạt" />}
    </Screen>
  );
}

function VendorComplaintsBody() {
  const navigate = useNavigate();
  const refunds = useQuery({ queryKey: ['vendor', 'penalty-refunds'], queryFn: () => vendorSanctionApi.refunds() });
  const complaints = useQuery({
    queryKey: ['vendor', 'sanction-complaints'],
    queryFn: () => vendorSanctionApi.complaints(),
  });
  const targets = useQuery({
    queryKey: ['vendor', 'complaint-targets'],
    queryFn: () => vendorSanctionApi.targets(),
  });
  const openRefunds = (refunds.data ?? []).filter((r) => r.status !== 'CONFIRMED');
  const doneRefunds = (refunds.data ?? []).filter((r) => r.status === 'CONFIRMED');

  return (
    <>
      {refunds.isError ? (
        <ErrorState message={errorMessage(refunds.error)} onRetry={() => void refunds.refetch()} />
      ) : openRefunds.length > 0 ? (
        <Section title="Tiền phạt được hoàn">
          <div className="flex flex-col gap-md">
            {openRefunds.map((refund) => (
              <VendorRefundCard key={refund.refundId} refund={refund} />
            ))}
          </div>
        </Section>
      ) : null}

      <Section title="Đơn khiếu nại của bạn">
        {complaints.isPending ? (
          <Skeleton className="h-[88px] w-full !rounded-[16px]" />
        ) : complaints.isError ? (
          <ErrorState message={errorMessage(complaints.error)} onRetry={() => void complaints.refetch()} />
        ) : complaints.data.length === 0 ? (
          <p className="text-body-md text-muted">Bạn chưa gửi đơn khiếu nại nào.</p>
        ) : (
          <ul className="flex flex-col gap-sm">
            {complaints.data.map((complaint) => (
              <li key={complaint.complaintId}>
                <ComplaintRow
                  complaint={complaint}
                  onOpen={() => navigate(`/vendor/finance/complaints/${complaint.complaintId}`)}
                />
              </li>
            ))}
          </ul>
        )}
      </Section>

      <Section
        title="Quyết định có thể khiếu nại"
        description="Quyết định xử phạt và quyết định thu hồi ô của phường đối với bạn, kèm ngày cuối được khiếu nại."
      >
        {targets.isPending ? (
          <Skeleton className="h-[120px] w-full !rounded-[16px]" />
        ) : targets.isError ? (
          <ErrorState message={errorMessage(targets.error)} onRetry={() => void targets.refetch()} />
        ) : targets.data.length === 0 ? (
          <EmptyState compact icon="shield-check-outline" title="Không có quyết định nào" description="Bạn không có quyết định xử phạt hay thu hồi ô nào." />
        ) : (
          <ul className="flex flex-col gap-sm">
            {targets.data.map((target) => (
              <li key={`${target.targetType}-${target.targetId}`}>
                <TargetRow target={target} />
              </li>
            ))}
          </ul>
        )}
      </Section>

      {doneRefunds.length > 0 ? (
        <Section title="Đã nhận tiền hoàn">
          <div className="flex flex-col gap-md">
            {doneRefunds.map((refund) => (
              <VendorRefundCard key={refund.refundId} refund={refund} />
            ))}
          </div>
        </Section>
      ) : null}
    </>
  );
}

function TargetRow({ target: t }: { target: ComplaintTarget }) {
  const navigate = useNavigate();
  return (
    <div className="flex flex-col gap-xs rounded-[16px] bg-card p-md shadow-card ring-1 ring-border sm:flex-row sm:items-center">
      <div className="min-w-0 flex-1">
        <p className="text-body-sm font-semibold text-primary">
          {t.targetType === 'PENALTY' ? 'Quyết định xử phạt' : 'Quyết định thu hồi ô'}
          {t.decisionNumber ? ` số ${t.decisionNumber}` : ''} · {day(t.decisionDate)}
        </p>
        <p className="text-[16px] font-semibold text-text">{t.title}</p>
        <p className="text-body-sm text-muted">
          {t.amount != null ? `${formatVnd(t.amount)} · ` : ''}Khiếu nại đến hết ngày {day(t.lastDayToComplain)}
        </p>
        {!t.canComplain && t.blockedReason ? <p className="mt-0.5 text-body-sm text-text/80">{t.blockedReason}</p> : null}
      </div>
      {t.openComplaintId ? (
        <Link className="text-body-md font-semibold text-primary underline" to={`/vendor/finance/complaints/${t.openComplaintId}`}>
          Xem đơn đang giải quyết
        </Link>
      ) : t.canComplain ? (
        <Button
          label="Khiếu nại"
          variant="outline"
          fullWidth={false}
          onPress={() => navigate(`/vendor/finance/complaints/new?type=${t.targetType}&id=${t.targetId}`)}
        />
      ) : null}
    </div>
  );
}
