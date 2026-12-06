import type { ReactNode } from 'react';

import { formatVnd, Icon, KerbTag, Money } from '@/components/common';
import type { IconName } from '@/components/common';
import { EmptyState, Skeleton } from '@/components/feedback';
import { StatusChip } from '@/components/status';
import type {
  WardFinanceContractDetail,
  WardFinanceContractItem,
} from '../../ward-finance-api';
import { formatDateVn } from '../../ward-config-api';
import { useCountUp, useGrown } from '../ops/count-up';
import { awaitsRefund, breakdownOf, DUE_SOON_DAYS, type OwedSummary } from './finance-model';

// The money screens use the same pieces as the collection report: one large figure, a sunken
// side card, ledgers with dotted rules, slot plates. Nothing here decides anything; it only draws.

const PENDING_DOT = 'bg-[#C98A04]';
const OVERDUE_DOT = 'bg-[#B42318]';
const FINE_DOT = 'bg-[repeating-linear-gradient(135deg,#8F1717_0_5px,#B4473F_5px_8px)]';
const PAID_DOT = 'bg-tertiary';
const NEUTRAL_DOT = 'bg-muted';

/** The figure the collection report leads with, reused so the two screens read alike. */
function BigFigure({
  value,
  caption,
  icon,
  tone = 'text',
}: {
  value: number;
  caption: string;
  icon: IconName;
  tone?: 'text' | 'danger' | 'ok';
}) {
  const shown = useCountUp(value, 600);
  const big = value >= 1_000_000_000;
  const ink = tone === 'danger' ? 'text-error' : tone === 'ok' ? 'text-tertiary' : 'text-text';
  return (
    <div className="flex flex-col gap-1">
      <p className="flex items-center gap-1.5 text-body-md font-medium text-muted">
        <Icon
          name={icon}
          size={18}
          color="currentColor"
          className={tone === 'danger' ? 'text-error' : tone === 'ok' ? 'text-tertiary' : 'text-primary'}
        />
        {caption}
      </p>
      <p
        className={`whitespace-nowrap font-sign font-extrabold leading-none tracking-[-0.02em] ${ink} [font-stretch:86%] ${big ? 'text-[34px] md:text-[52px]' : 'text-[44px] md:text-[64px]'}`}
      >
        <span aria-hidden="true" className="font-tabular">
          {shown.toLocaleString('vi-VN')}
          <span className="ml-1 text-[0.44em] font-bold text-muted">đ</span>
        </span>
        <span className="sr-only">{formatVnd(value)}</span>
      </p>
    </div>
  );
}

function Stat({ dot, label, children }: { dot: string; label: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-0.5">
      <dt className="flex items-center gap-xs text-body-sm text-muted">
        <span aria-hidden="true" className={`h-2.5 w-2.5 shrink-0 rounded-full ${dot}`} />
        {label}
      </dt>
      <dd>{children}</dd>
    </div>
  );
}

function Count({ value }: { value: number }) {
  return (
    <span className="font-sign text-[28px] font-extrabold leading-none text-text [font-stretch:86%]">
      {value}
    </span>
  );
}

/**
 * Ward-wide, in the order an officer acts: the money already overdue (the one figure to chase),
 * then what falls due soon and what the contracts still hold, then deposits to hand back. Fines
 * are paid into the State Treasury, not to the ward, so they are a separate line, never a sum.
 */
export function WardOwedHero({
  summary,
  onShowOverdue,
  onOpenFines,
}: {
  summary: OwedSummary;
  onShowOverdue?: () => void;
  onOpenFines?: () => void;
}) {
  const late = summary.overdueAmount > 0;
  return (
    <section
      aria-label="Công nợ phí thuê ô"
      className="flex min-w-0 flex-col overflow-hidden rounded-[24px] bg-card shadow-card ring-1 ring-border"
    >
      <div className="grid min-w-0 lg:grid-cols-[minmax(0,1fr)_minmax(0,360px)]">
        <div className="flex min-w-0 flex-col gap-sm p-md md:p-lg">
          <BigFigure
            value={summary.overdueAmount}
            caption={late ? 'Phí quá hạn, cần đôn đốc' : 'Phí quá hạn'}
            icon={late ? 'alert-octagon-outline' : 'check-circle'}
            tone={late ? 'danger' : 'ok'}
          />
          <p className="text-body-md text-text/80">
            {late
              ? `${summary.overdueContracts} hợp đồng có kỳ phí đã qua hạn nộp.`
              : 'Không hợp đồng nào có kỳ phí quá hạn.'}
          </p>
          {late && onShowOverdue ? (
            <div>
              <button
                type="button"
                onClick={onShowOverdue}
                className="inline-flex min-h-10 items-center gap-1 rounded-[10px] px-xs text-label font-semibold text-primary hover:bg-tint-primary"
              >
                Xem các hợp đồng quá hạn
                <Icon name="chevron-right" size={16} color="currentColor" />
              </button>
            </div>
          ) : null}
        </div>

        <dl className="grid content-start gap-md border-t border-border bg-sunken/60 p-md sm:grid-cols-3 lg:grid-cols-1 lg:border-l lg:border-t-0 md:p-lg">
          <Stat dot={PENDING_DOT} label={`Đến hạn trong ${DUE_SOON_DAYS} ngày tới`}>
            <Money amountVnd={summary.dueSoonAmount} size="lg" />
            <span className="block text-body-sm text-muted">{summary.dueSoonContracts} hợp đồng</span>
          </Stat>
          <Stat dot={PAID_DOT} label="Tổng còn phải thu theo hợp đồng">
            <Money amountVnd={summary.outstanding} />
            <span className="block text-body-sm text-muted">{summary.contracts} hợp đồng thuê ô</span>
          </Stat>
          <Stat dot={NEUTRAL_DOT} label="Chờ hoàn cọc">
            <Count value={summary.awaitingRefund} />
          </Stat>
        </dl>
      </div>

      {summary.unpaidPenalties > 0 ? (
        <div className="flex flex-wrap items-center justify-between gap-sm border-t border-border px-md py-sm md:px-lg">
          <p className="flex min-w-0 items-center gap-xs text-body-md text-text">
            <span aria-hidden="true" className={`h-2.5 w-2.5 shrink-0 rounded-full ${FINE_DOT}`} />
            <span>
              Tiền phạt hộ chưa nộp Kho bạc:{' '}
              <span className="font-semibold tabular-nums">{formatVnd(summary.unpaidPenalties)}</span>
              <span className="text-muted"> · không cộng vào phí thuê ô</span>
            </span>
          </p>
          {onOpenFines ? (
            <button
              type="button"
              onClick={onOpenFines}
              className="inline-flex min-h-10 items-center gap-1 rounded-[10px] px-xs text-label font-semibold text-primary hover:bg-tint-primary"
            >
              Tiền phạt & Kho bạc
              <Icon name="chevron-right" size={16} color="currentColor" />
            </button>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}

/** What a contract's line leads with on the right: overdue money, the next instalment, or nothing owed. */
function ContractFigure({ c }: { c: WardFinanceContractItem }) {
  const overdue = c.overdueAmount ?? (c.overdueCount > 0 ? c.outstanding : 0);
  if (c.overdueCount > 0) {
    return (
      <span className="flex flex-col items-end gap-0.5 text-right">
        <span className="text-body-xs font-semibold uppercase tracking-wide text-error">Quá hạn</span>
        <Money amountVnd={overdue} size="lg" className="!text-error" />
        {c.outstanding > overdue ? (
          <span className="text-body-sm text-muted">còn lại {formatVnd(c.outstanding)}</span>
        ) : null}
      </span>
    );
  }
  if (c.outstanding > 0) {
    return (
      <span className="flex flex-col items-end gap-0.5 text-right">
        <span className="text-body-xs font-semibold text-muted">
          {c.nextDueDate ? `Kỳ tới ${formatDateVn(c.nextDueDate)}` : 'Còn phải thu'}
        </span>
        <Money amountVnd={c.nextDueDate && c.nextDueAmount ? c.nextDueAmount : c.outstanding} />
        {c.nextDueDate && c.nextDueAmount && c.outstanding > c.nextDueAmount ? (
          <span className="text-body-sm text-muted">còn lại {formatVnd(c.outstanding)}</span>
        ) : null}
      </span>
    );
  }
  return (
    <span className="text-body-md font-semibold text-muted">
      {c.contractStatus === 'ACTIVE' ? 'Đã thu đủ' : 'Đã kết thúc'}
    </span>
  );
}

/** One contract per line: the slot plate, the household, what is wrong with it, and what is owed. */
export function ContractLedger({
  items,
  onOpen,
}: {
  items: WardFinanceContractItem[];
  onOpen: (contractId: number) => void;
}) {
  return (
    <ol className="overflow-hidden rounded-[24px] bg-card px-md shadow-card ring-1 ring-border md:px-lg">
      {items.map((c) => {
        const settled = c.outstanding === 0 && c.unpaidPenalties === 0 && !awaitsRefund(c);
        return (
          <li
            key={c.contractId}
            className={`border-b border-dotted border-border last:border-b-0 ${c.overdueCount > 0 ? 'relative before:absolute before:inset-y-2 before:-left-md before:w-1 before:rounded-r-full before:bg-[#B42318] md:before:-left-lg' : ''}`}
          >
            <button
              type="button"
              onClick={() => onOpen(c.contractId)}
              className={`grid w-full grid-cols-[minmax(0,1fr)_auto] items-center gap-x-md gap-y-xs rounded-[12px] py-sm text-left transition-colors hover:bg-sunken/60 ${settled ? 'opacity-70' : ''}`}
            >
              <span className="flex min-w-0 flex-col gap-1">
                <span className="flex min-w-0 flex-wrap items-center gap-xs">
                  <KerbTag code={c.slotCode} />
                  <span className="min-w-0 truncate text-headline-sm text-text" title={c.vendorName}>
                    {c.vendorName}
                  </span>
                </span>
                <span className="text-body-sm text-muted">
                  {c.zoneName} · đến {formatDateVn(c.endDate)}
                  {c.vendorPhone ? ` · ${c.vendorPhone}` : ''}
                </span>
                {c.overdueCount > 0 || c.unpaidPenalties > 0 || awaitsRefund(c) ? (
                  <span className="flex flex-wrap items-center gap-xs">
                    {c.overdueCount > 0 ? (
                      <StatusChip label={`${c.overdueCount} kỳ quá hạn`} tone="danger" />
                    ) : null}
                    {c.unpaidPenalties > 0 ? (
                      <StatusChip label={`Phạt chưa nộp ${formatVnd(c.unpaidPenalties)}`} tone="pending" />
                    ) : null}
                    {awaitsRefund(c) ? <StatusChip label="Chờ hoàn cọc" tone="pending" /> : null}
                  </span>
                ) : null}
              </span>
              <span className="flex items-center gap-xs">
                <ContractFigure c={c} />
                <Icon name="chevron-right" size={20} color="currentColor" className="text-muted" />
              </span>
            </button>
          </li>
        );
      })}
    </ol>
  );
}

/** One contract: who, where and until when, what is left, and where the money stands. */
export function ContractHero({ detail }: { detail: WardFinanceContractDetail }) {
  const grown = useGrown();
  const parts = breakdownOf(detail.items, detail.penalties);
  // The bar is this contract's fees only: fines are the household's and go to the State Treasury.
  const segments = [
    { key: 'overdue', value: parts.overdue, cls: OVERDUE_DOT, label: 'Quá hạn' },
    { key: 'pending', value: parts.pending, cls: PENDING_DOT, label: 'Chưa đến hạn' },
    { key: 'paid', value: parts.paid, cls: PAID_DOT, label: 'Đã thu' },
  ];
  const total = segments.reduce((sum, s) => sum + s.value, 0);
  const spoken = segments
    .filter((s) => s.value > 0)
    .map((s) => `${s.label} ${formatVnd(s.value)}`)
    .join(', ');

  return (
    <section
      aria-label="Tình hình thu phí của hợp đồng"
      className="flex min-w-0 flex-col gap-md overflow-hidden rounded-[24px] bg-card p-md shadow-card ring-1 ring-border md:p-lg"
    >
      <div className="flex flex-wrap items-center gap-xs">
        <KerbTag code={detail.slotCode} />
        <h2 className="min-w-0 truncate text-headline-md text-text" title={detail.vendorName}>
          {detail.vendorName}
        </h2>
      </div>
      <p className="-mt-xs text-body-sm text-muted">
        {detail.zoneName} · {formatDateVn(detail.startDate)} – {formatDateVn(detail.endDate)}
        {detail.vendorPhone ? ` · ${detail.vendorPhone}` : ''}
      </p>

      {parts.overdue > 0 ? (
        <BigFigure value={parts.overdue} caption="Phí quá hạn" icon="alert-octagon-outline" tone="danger" />
      ) : (
        <BigFigure value={detail.outstanding} caption="Còn phải thu" icon="cash-multiple" />
      )}

      {total > 0 ? (
        <div
          role="img"
          aria-label={spoken}
          className="flex h-3 w-full gap-[3px] overflow-hidden rounded-full bg-sunken"
        >
          {segments
            .filter((s) => s.value > 0)
            .map((s) => (
              <span
                key={s.key}
                title={`${s.label}: ${formatVnd(s.value)}`}
                className={`h-full rounded-full transition-[flex-grow] duration-700 ease-[cubic-bezier(.2,.8,.2,1)] ${s.cls}`}
                style={{ flexGrow: grown ? s.value : 0, flexBasis: 0 }}
              />
            ))}
        </div>
      ) : (
        <div aria-hidden="true" className="h-3 w-full rounded-full border-2 border-dashed border-border" />
      )}

      <dl className="grid grid-cols-2 gap-sm md:grid-cols-4">
        {segments.map((s) => (
          <Stat key={s.key} dot={s.cls} label={s.label}>
            <Money amountVnd={s.value} />
          </Stat>
        ))}
        <Stat dot={FINE_DOT} label="Phạt của hộ chưa nộp (Kho bạc)">
          <Money amountVnd={parts.fines} />
        </Stat>
      </dl>
    </section>
  );
}

/** A ruled ledger: dotted lines between receipt-like rows, in the report's own card. */
export function Ledger({ children }: { children: ReactNode }) {
  return (
    <ol className="overflow-hidden rounded-[24px] bg-card px-md shadow-card ring-1 ring-border md:px-lg">
      {children}
    </ol>
  );
}

export function LedgerEmpty({ icon, title }: { icon: IconName; title: string }) {
  return (
    <div className="rounded-[24px] bg-card shadow-card ring-1 ring-border">
      <EmptyState icon={icon} title={title} compact />
    </div>
  );
}

/**
 * One instalment or fine: the date on the left, what it is, the amount and state on the right,
 * and, full width underneath, the actions and whichever panel the officer opened.
 */
export function LedgerRow({
  lead,
  title,
  notes,
  amount,
  status,
  children,
}: {
  lead: string;
  title: string;
  notes?: ReactNode;
  amount: number;
  status: ReactNode;
  children?: ReactNode;
}) {
  return (
    <li className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-md gap-y-1 border-b border-dotted border-border py-sm last:border-b-0 sm:grid-cols-[88px_minmax(0,1fr)_auto]">
      <span className="col-span-2 font-sign text-[15px] font-bold text-muted [font-stretch:90%] sm:col-span-1 sm:pt-0.5">
        {lead}
      </span>
      <div className="flex min-w-0 flex-col gap-0.5">
        <p className="text-headline-sm text-text">{title}</p>
        {notes}
      </div>
      <div className="flex flex-col items-end gap-1 text-right">
        <Money amountVnd={amount} />
        {status}
      </div>
      {children ? <div className="col-span-full flex flex-col gap-xs">{children}</div> : null}
    </li>
  );
}

/** Loading, in the shape of what is coming: the figure card and four ledger lines. */
export function FinanceSkeleton() {
  return (
    <div role="status" className="flex flex-col gap-lg">
      <span className="sr-only">Đang tải…</span>
      <div className="flex flex-col gap-md rounded-[24px] bg-card p-md shadow-card ring-1 ring-border md:p-lg">
        <Skeleton className="h-5 w-48" />
        <Skeleton className="h-[52px] w-3/4 md:h-[64px]" />
        <div className="grid gap-sm sm:grid-cols-3">
          <Skeleton className="h-12 w-full" />
          <Skeleton className="h-12 w-full" />
          <Skeleton className="h-12 w-full" />
        </div>
      </div>
      <div className="flex flex-col gap-sm rounded-[24px] bg-card p-md shadow-card ring-1 ring-border">
        {[0, 1, 2, 3].map((i) => (
          <Skeleton key={i} className="h-14 w-full" />
        ))}
      </div>
    </div>
  );
}
