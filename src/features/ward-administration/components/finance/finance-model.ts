import type {
  WardFeeItem,
  WardFinanceContractItem,
  WardPenaltyItem,
  WardUnpaidPenalty,
} from '../../ward-finance-api';

// Pure figures for the ward's money screen: what the totals are, which contracts a filter keeps,
// and how one contract's instalments split. Kept apart from the markup so they can be tested.

export type ContractFilter = 'ALL' | 'OVERDUE' | 'PENALTY' | 'REFUND';

/** A deposit was paid, the contract is over, and it has not been handed back yet. */
export function awaitsRefund(c: WardFinanceContractItem): boolean {
  return c.depositPaid > 0 && !c.depositRefunded && c.contractStatus !== 'ACTIVE';
}

export type OwedSummary = {
  contracts: number;
  /** Every instalment not paid yet, including those due months from now. */
  outstanding: number;
  /** Instalments already past their due date: what the ward has to chase. */
  overdueAmount: number;
  overdueContracts: number;
  /** The next instalment of each contract when it falls due within `DUE_SOON_DAYS`. */
  dueSoonAmount: number;
  dueSoonContracts: number;
  /** Fines are paid into the State Treasury, not to the ward: shown apart, never added to fees. */
  unpaidPenalties: number;
  awaitingRefund: number;
};

/** "Sắp đến hạn" on the ward's money screen: the next 30 days. */
export const DUE_SOON_DAYS = 30;

const DAY_MS = 86_400_000;

/** Whole days from `from` to `to`, both "YYYY-MM-DD". */
function daysFrom(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / DAY_MS);
}

/** Whether a contract's next instalment falls due within `DUE_SOON_DAYS` of `today`. */
export function dueSoon(c: WardFinanceContractItem, today: string): boolean {
  if (!c.nextDueDate || !(c.nextDueAmount ?? 0)) return false;
  return daysFrom(today, c.nextDueDate.slice(0, 10)) <= DUE_SOON_DAYS;
}

export function summariseContracts(list: WardFinanceContractItem[], today: string): OwedSummary {
  const soon = list.filter((c) => dueSoon(c, today));
  return {
    contracts: list.length,
    outstanding: list.reduce((sum, c) => sum + c.outstanding, 0),
    overdueAmount: list.reduce((sum, c) => sum + (c.overdueAmount ?? 0), 0),
    overdueContracts: list.filter((c) => c.overdueCount > 0).length,
    dueSoonAmount: soon.reduce((sum, c) => sum + (c.nextDueAmount ?? 0), 0),
    dueSoonContracts: soon.length,
    unpaidPenalties: list.reduce((sum, c) => sum + c.unpaidPenalties, 0),
    awaitingRefund: list.filter(awaitsRefund).length,
  };
}

/** Lower case, no accents or punctuation, so "le duan" finds "Lê Duẩn". */
export function fold(text: string): string {
  return text
    .toLowerCase()
    .replace(/đ/g, 'd')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function matches(c: WardFinanceContractItem, filter: ContractFilter): boolean {
  switch (filter) {
    case 'OVERDUE':
      return c.overdueCount > 0;
    case 'PENALTY':
      return c.unpaidPenalties > 0;
    case 'REFUND':
      return awaitsRefund(c);
    default:
      return true;
  }
}

/**
 * Those worth acting on come first: the most overdue money, then the nearest instalment to come,
 * then the largest amount still owed, then by slot code.
 */
export function filterContracts(
  list: WardFinanceContractItem[],
  filter: ContractFilter,
  query: string,
): WardFinanceContractItem[] {
  const needle = fold(query);
  return list
    .filter((c) => matches(c, filter))
    .filter(
      (c) =>
        needle === '' ||
        fold(`${c.slotCode} ${c.vendorName} ${c.vendorPhone ?? ''} ${c.zoneName}`).includes(needle),
    )
    .sort(
      (a, b) =>
        Number(b.overdueCount > 0) - Number(a.overdueCount > 0) ||
        (b.overdueAmount ?? 0) - (a.overdueAmount ?? 0) ||
        (a.nextDueDate ?? '9999').localeCompare(b.nextDueDate ?? '9999') ||
        b.outstanding - a.outstanding ||
        a.slotCode.localeCompare(b.slotCode),
    );
}

export function countByFilter(list: WardFinanceContractItem[]): Record<ContractFilter, number> {
  return {
    ALL: list.length,
    OVERDUE: list.filter((c) => matches(c, 'OVERDUE')).length,
    PENALTY: list.filter((c) => matches(c, 'PENALTY')).length,
    REFUND: list.filter((c) => matches(c, 'REFUND')).length,
  };
}

export type ContractBreakdown = {
  /** Instalments already collected. */
  paid: number;
  /** Not yet due. */
  pending: number;
  overdue: number;
  /** Fines still unpaid. */
  fines: number;
};

/** The bar under a contract's figure: collected, coming, overdue, and unpaid fines. */
export function breakdownOf(items: WardFeeItem[], penalties: WardPenaltyItem[]): ContractBreakdown {
  const sum = (status: WardFeeItem['status']) =>
    items.filter((i) => i.status === status).reduce((total, i) => total + i.amount, 0);
  return {
    paid: sum('PAID'),
    pending: sum('PENDING'),
    overdue: sum('OVERDUE'),
    fines: penalties.filter((p) => p.status === 'UNPAID').reduce((total, p) => total + p.amount, 0),
  };
}

/** The state an officer reads first on an unpaid fine: past its date, a receipt to check, or still within time. */
export function unpaidState(fine: WardUnpaidPenalty) {
  if (fine.daysLate > 0) return { label: `Quá hạn ${fine.daysLate} ngày`, tone: 'danger' } as const;
  if (fine.receiptWaiting) return { label: 'Có biên lai chờ kiểm tra', tone: 'pending' } as const;
  if (!fine.paymentDueDate) return { label: 'Chưa ghi hạn nộp', tone: 'neutral' } as const;
  return { label: 'Còn hạn', tone: 'neutral' } as const;
}

/** Totals over the ward's unpaid fines: all of them, the part past its date, receipts to check. */
export function unpaidTotals(list: WardUnpaidPenalty[]) {
  const late = list.filter((fine) => fine.daysLate > 0);
  return {
    count: list.length,
    amount: list.reduce((sum, fine) => sum + fine.amount, 0),
    lateCount: late.length,
    lateAmount: late.reduce((sum, fine) => sum + fine.amount, 0),
    lateFees: late.reduce((sum, fine) => sum + fine.lateAmount, 0),
    receiptsWaiting: list.filter((fine) => fine.receiptWaiting).length,
  };
}
