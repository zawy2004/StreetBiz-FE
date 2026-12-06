import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';

import { formatVnd, Icon, Money } from '@/components/common';
import { ErrorState } from '@/components/feedback';
import { SegmentedControl } from '@/components/forms';
import { Section } from '@/components/layout';
import { StatusChip } from '@/components/status';
import { hcmDay } from '@/features/fee-schedules/finance-view';
import { useAuthStore } from '@/store/auth-store';
import { wardFinanceApi } from '../../ward-finance-api';
import { errorMessage, formatDateVn } from '../../ward-config-api';
import { Ledger, LedgerEmpty, LedgerRow } from './FinanceParts';
import { unpaidState, unpaidTotals } from './finance-model';

type View = 'ALL' | 'LATE';

/**
 * Every fine of the ward a household has not paid yet, in one list, so an officer no longer opens
 * each contract to find them. The money goes to the State Treasury, not to the ward: this is who
 * to remind, by when, and where a receipt is waiting.
 */
export function UnpaidPenaltiesPanel() {
  const userId = useAuthStore((s) => s.user?.id);
  const [view, setView] = useState<View>('ALL');
  const list = useQuery({
    queryKey: ['ward', userId, 'finance', 'penalties-unpaid'],
    queryFn: () => wardFinanceApi.unpaidPenalties(),
  });

  if (list.isError) {
    return <ErrorState message={errorMessage(list.error)} onRetry={() => void list.refetch()} />;
  }
  const all = list.data ?? [];
  const totals = unpaidTotals(all);
  const shown = view === 'LATE' ? all.filter((fine) => fine.daysLate > 0) : all;

  return (
    <Section
      title="Tiền phạt chưa nộp"
      description="Mọi khoản phạt của phường mà hộ chưa nộp vào Kho bạc. Ngày bên trái là hạn nộp ghi trên quyết định; khoản quá hạn đứng đầu."
      action={
        all.length > 0 ? (
          <SegmentedControl
            value={view}
            onChange={setView}
            options={[
              { value: 'ALL', label: `Tất cả (${totals.count})` },
              { value: 'LATE', label: `Quá hạn (${totals.lateCount})` },
            ]}
          />
        ) : undefined
      }
    >
      {list.isPending ? (
        <p role="status" className="text-body-md text-muted">
          Đang tải danh sách tiền phạt…
        </p>
      ) : all.length === 0 ? (
        <LedgerEmpty icon="check-circle-outline" title="Không có khoản phạt nào chưa nộp" />
      ) : (
        <>
          <dl
            aria-label="Tổng tiền phạt chưa nộp"
            className="grid gap-md rounded-[24px] bg-card p-md shadow-card ring-1 ring-border sm:grid-cols-3 md:p-lg"
          >
            <div className="flex flex-col gap-0.5">
              <dt className="text-body-sm text-muted">Quá hạn nộp</dt>
              <dd>
                <Money
                  amountVnd={totals.lateAmount}
                  size="lg"
                  className={totals.lateCount > 0 ? '!text-error' : undefined}
                />
                <span className="block text-body-sm text-muted">
                  {totals.lateCount > 0
                    ? `${totals.lateCount} khoản · chậm nộp thêm ${formatVnd(totals.lateFees)}`
                    : 'Không khoản nào quá hạn'}
                </span>
              </dd>
            </div>
            <div className="flex flex-col gap-0.5">
              <dt className="text-body-sm text-muted">Tổng chưa nộp</dt>
              <dd>
                <Money amountVnd={totals.amount} />
                <span className="block text-body-sm text-muted">{totals.count} khoản</span>
              </dd>
            </div>
            <div className="flex flex-col gap-0.5">
              <dt className="text-body-sm text-muted">Biên lai chờ phường kiểm tra</dt>
              <dd className="font-sign text-[28px] font-extrabold leading-none text-text [font-stretch:86%]">
                {totals.receiptsWaiting}
              </dd>
            </div>
          </dl>

          {shown.length === 0 ? (
            <LedgerEmpty icon="check-circle-outline" title="Không có khoản phạt nào quá hạn" />
          ) : (
            <Ledger>
              {shown.map((fine) => {
                const state = unpaidState(fine);
                return (
                  <LedgerRow
                    key={fine.penaltyId}
                    lead={fine.paymentDueDate ? `Hạn ${formatDateVn(fine.paymentDueDate)}` : 'Chưa có hạn'}
                    title={`${fine.payerName ?? 'Hộ kinh doanh'} · ${fine.violationType}`}
                    amount={fine.amount}
                    status={<StatusChip label={state.label} tone={state.tone} />}
                    notes={
                      <div className="text-body-sm text-muted">
                        <p>
                          {fine.decisionNumber ? `QĐ số ${fine.decisionNumber}` : 'Chưa có số quyết định'}
                          {` · ra ngày ${formatDateVn(hcmDay(fine.decidedAt))}`}
                        </p>
                        {fine.slotCode || fine.payerPhone ? (
                          <p>
                            {[fine.slotCode ? `Ô ${fine.slotCode}` : null, fine.payerPhone]
                              .filter(Boolean)
                              .join(' · ')}
                          </p>
                        ) : null}
                        {fine.daysLate > 0 ? (
                          <p className="font-semibold text-error">
                            Tiền chậm nộp đến hôm nay: {formatVnd(fine.lateAmount)} (0,05%/ngày)
                          </p>
                        ) : null}
                        {fine.receiptWaiting ? (
                          <p className="font-semibold text-on-secondary">
                            Hộ đã gửi biên lai, kiểm tra ở mục “Biên lai nộp phạt” bên dưới
                          </p>
                        ) : null}
                      </div>
                    }
                  >
                    {fine.contractId ? (
                      <div>
                        <Link
                          to={`/ward/finance/${fine.contractId}`}
                          className="inline-flex min-h-10 items-center gap-1 rounded-[10px] px-xs text-label font-semibold text-primary hover:bg-tint-primary"
                        >
                          Mở hợp đồng{fine.slotCode ? ` ô ${fine.slotCode}` : ''}
                          <Icon name="chevron-right" size={16} color="currentColor" />
                        </Link>
                      </div>
                    ) : null}
                  </LedgerRow>
                );
              })}
            </Ledger>
          )}
        </>
      )}
    </Section>
  );
}
