import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';

import type { TaxMonthRevenueDto } from '@/core/api';
import { MonthBars } from '@/features/tax/components/TaxParts';

/** The tax home's revenue by month: the bars stand against a money axis, not on their own. */

const months: TaxMonthRevenueDto[] = Array.from({ length: 12 }, (_, i) => ({
  month: i + 1,
  online: i === 2 ? 6_000_000 : 0,
  recorded: i === 2 ? 3_500_000 : i === 3 ? 4_000_000 : 0,
  total: i === 2 ? 9_500_000 : i === 3 ? 4_000_000 : 0,
}));

afterEach(cleanup);

describe('MonthBars', () => {
  it('draws round money ticks from zero to just above the best month', () => {
    const { container } = render(<MonthBars months={months} />);

    // 9 500 000 at most: ticks every 5 million up to 10 million.
    for (const tick of ['0', '5 tr', '10 tr']) {
      expect(screen.getByText(tick)).toBeInTheDocument();
    }
    // A bar is as tall as its share of the top tick: 6 of 10 million.
    const march = container.querySelector('[title^="Tháng 3:"]') as HTMLElement;
    expect(march.lastElementChild).toHaveStyle({ height: '60%' });
    expect(march).toHaveAttribute(
      'title',
      'Tháng 3: 9.500.000 đ (đơn StreetBiz 6.000.000 đ, hộ tự ghi 3.500.000 đ)',
    );
  });

  it('still reads aloud as figures, and shows a bare zero axis with no revenue', () => {
    render(<MonthBars months={months.map((m) => ({ ...m, online: 0, recorded: 0, total: 0 }))} />);

    expect(screen.getByRole('img', { name: 'Doanh thu theo tháng. Chưa có doanh thu.' })).toBeInTheDocument();
    expect(screen.getByText('0')).toBeInTheDocument();
    expect(screen.queryByText(/tr$/)).not.toBeInTheDocument();
  });
});
