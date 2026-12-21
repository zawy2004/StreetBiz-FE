import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router-dom';

import { EmptyState, ErrorState, Skeleton, showToast } from '@/components/feedback';
import { TextField } from '@/components/forms';
import { AppHeader, Screen } from '@/components/layout';
import { errorMessage } from '@/core/api';
import { isLiveApi } from '@/core/config/env';
import {
  ActionForm,
  DocumentButton,
  Facts,
  LiveOnlyNotice,
  NextStep,
  Panel,
  RevocationStatusChip,
  SettlementCard,
} from '../components/SanctionParts';
import { SANCTION_LIMITS, vendorSanctionApi, type Revocation } from '../sanction-api';
import { at, counter, day, revocationDocName } from '../sanction-view';

/**
 * Notices and decisions to take a slot back from the household. While a notice is open it explains
 * (in person or in writing, by the day shown); once decided it sees the money settled — the rent of
 * days it will not use when it was not at fault, its deposit less fees still owed — and can complain.
 */
export function VendorRevocationsScreen() {
  return (
    <Screen>
      <AppHeader
        title="Thông báo thu hồi ô"
        subtitle="Phường phải thông báo trước và nghe bạn giải trình rồi mới được quyết định thu hồi."
        back
      />
      {isLiveApi ? <RevocationList /> : <LiveOnlyNotice what="Thông báo và quyết định thu hồi ô" />}
    </Screen>
  );
}

function RevocationList() {
  const list = useQuery({ queryKey: ['vendor', 'revocations'], queryFn: () => vendorSanctionApi.revocations() });
  if (list.isPending) return <Skeleton className="h-[240px] w-full !rounded-[20px]" />;
  if (list.isError) return <ErrorState message={errorMessage(list.error)} onRetry={() => void list.refetch()} />;
  if (list.data.length === 0) {
    return (
      <EmptyState
        icon="shield-check-outline"
        title="Không có thông báo thu hồi nào"
        description="Ô của bạn không có thông báo hay quyết định thu hồi."
      />
    );
  }
  return (
    <ul className="flex flex-col gap-lg">
      {list.data.map((revocation) => (
        <li key={revocation.revocationId} className="flex flex-col gap-md">
          <RevocationCard revocation={revocation} />
        </li>
      ))}
    </ul>
  );
}

function RevocationCard({ revocation: r }: { revocation: Revocation }) {
  const canExplain = r.status === 'NOTICED' && !r.explainedAt;
  return (
    <>
      <Panel
        title={`Ô ${r.slotCode ?? ''} · ${r.kindLabel}`}
        description={`Thông báo lúc ${at(r.noticedAt)}`}
        tone={r.status === 'NOTICED' ? 'pending' : undefined}
      >
        <div className="flex flex-wrap items-center gap-xs">
          <RevocationStatusChip status={r.status} />
        </div>
        <NextStep text={r.nextStep} />
        <Facts
          rows={[
            ['Hành vi / sự việc', r.grounds],
            ['Căn cứ', r.legalBasis],
            [
              'Giải trình',
              r.explainedAt
                ? `Đã gửi ${at(r.explainedAt)}`
                : r.status === 'NOTICED'
                  ? `${r.explanationMethod === 'DIRECT' ? 'Trực tiếp tại UBND phường hoặc trên StreetBiz' : 'Bằng văn bản trên StreetBiz'}, đến hết ngày ${day(r.explanationDueOn)}`
                  : 'Không có',
            ],
            ['Nội dung giải trình', r.explanationText],
            ['Quyết định thu hồi', r.decisionNumber ? `Số ${r.decisionNumber}, ${at(r.decidedAt)}` : null],
            ['Ý kiến của phường', r.decisionReasoning],
            ['Có hiệu lực từ', day(r.effectiveOn)],
            ['Bàn giao ô chậm nhất', day(r.handoverDueOn)],
            ['Tiền thuê đã hoàn', r.rentRefundedAt ? `${at(r.rentRefundedAt)} · chứng từ ${r.rentRefundReference ?? ''}` : null],
            ['Đóng', r.closedAt ? `${at(r.closedAt)}${r.closeReason ? `: ${r.closeReason}` : ''}` : null],
          ]}
        />
        {canExplain ? <ExplanationForm revocationId={r.revocationId} /> : null}
        <div className="flex flex-wrap items-center gap-xs">
          <DocumentButton
            label="Thông báo dự kiến thu hồi"
            fileName={revocationDocName(r.revocationId, 'notice')}
            load={() => vendorSanctionApi.revocationDocument(r.revocationId, 'notice')}
          />
          {r.decisionNumber ? (
            <DocumentButton
              label="Quyết định thu hồi"
              fileName={revocationDocName(r.revocationId, 'decision')}
              load={() => vendorSanctionApi.revocationDocument(r.revocationId, 'decision')}
            />
          ) : null}
        </div>
        {r.status === 'DECIDED' ? (
          r.openComplaintId ? (
            <Link className="text-body-md font-semibold text-primary underline" to={`/vendor/finance/complaints/${r.openComplaintId}`}>
              Xem đơn khiếu nại đang giải quyết
            </Link>
          ) : (
            <Link
              className="text-body-md font-semibold text-primary underline"
              to={`/vendor/finance/complaints/new?type=REVOCATION&id=${r.revocationId}`}
            >
              Không đồng ý? Khiếu nại quyết định thu hồi (trong 90 ngày)
            </Link>
          )
        ) : null}
      </Panel>
      {r.status !== 'WITHDRAWN' ? <SettlementCard settlement={r.settlement} /> : null}
    </>
  );
}

function ExplanationForm({ revocationId }: { revocationId: number }) {
  const cache = useQueryClient();
  const [text, setText] = useState('');
  const explain = useMutation({
    mutationFn: () => vendorSanctionApi.explain(revocationId, text.trim()),
    onSuccess: (result) => {
      showToast(result.message);
      void cache.invalidateQueries({ queryKey: ['vendor', 'revocations'] });
    },
  });
  return (
    <ActionForm
      title="Gửi giải trình"
      confirmLabel="Gửi giải trình"
      disabled={!text.trim() || text.trim().length > SANCTION_LIMITS.content}
      pending={explain.isPending}
      error={explain.error ? errorMessage(explain.error) : null}
      onConfirm={() => explain.mutate()}
    >
      <TextField
        label="Ý kiến của bạn về việc thu hồi *"
        value={text}
        onChangeText={setText}
        multiline
        maxLength={SANCTION_LIMITS.content}
        counter={counter(text, SANCTION_LIMITS.content)}
        helperText="Nêu điều không đúng, việc bạn đã khắc phục, hoàn cảnh cần phường xem xét. Chỉ gửi được một lần."
      />
    </ActionForm>
  );
}
