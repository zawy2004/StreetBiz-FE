import { expect } from 'vitest';

import {
  areaWidthError,
  dayPriceError,
  deadlineError,
  discountError,
  eventLengthError,
  feeAmountError,
  hoursTooShortError,
  monthPriceError,
} from '@/features/ward-administration/components/ops/schedule/zone-limits';

describe('zone limits (same bounds as the server)', () => {
  it('takes a daily price from 1.000 to 200.000 đ in round thousands', () => {
    expect(dayPriceError(1_000)).toBeUndefined();
    expect(dayPriceError(200_000)).toBeUndefined();
    expect(dayPriceError(30)).toMatch(/từ 1.000 đ đến 200.000 đ/);
    expect(dayPriceError(201_000)).toMatch(/từ 1.000 đ đến 200.000 đ/);
    expect(dayPriceError(30_500)).toMatch(/tròn nghìn/);
    // Empty is the "required" check's business, not this one.
    expect(dayPriceError(null)).toBeUndefined();
  });

  it('takes a monthly price from 30.000 to 6.000.000 đ in round thousands', () => {
    expect(monthPriceError(900_000)).toBeUndefined();
    expect(monthPriceError(6_001_000)).toMatch(/6.000.000/);
    expect(monthPriceError(900_500)).toMatch(/tròn nghìn/);
  });

  it('caps each fee line, and a deposit at a month of the highest price', () => {
    expect(feeAmountError({ calcBasis: 'ONE_TIME', unitAmount: 200_000 })).toBeUndefined();
    expect(feeAmountError({ calcBasis: 'PER_DAY', unitAmount: 200_001 })).toMatch(/200.000/);
    expect(feeAmountError({ calcBasis: 'DEPOSIT', unitAmount: 6_000_000 })).toBeUndefined();
    expect(feeAmountError({ calcBasis: 'DEPOSIT', unitAmount: 6_000_001 })).toMatch(/6.000.000/);
  });

  it("keeps a zone's area 5 to 40 m either side of its centre lines", () => {
    expect(areaWidthError(15)).toBeUndefined();
    expect(areaWidthError(5)).toBeUndefined();
    expect(areaWidthError(40)).toBeUndefined();
    expect(areaWidthError(4.9)).toMatch(/từ 5 m đến 40 m/);
    expect(areaWidthError(40.5)).toMatch(/từ 5 m đến 40 m/);
    expect(areaWidthError(null)).toBe('Nhập bề rộng vùng khu.');
  });

  it('allows a quarterly discount of at most half', () => {
    expect(discountError(50)).toBeUndefined();
    expect(discountError(51)).toMatch(/50%/);
  });

  it('keeps dates sensible for today', () => {
    expect(deadlineError('2026-12-05', '2026-12-05')).toBeUndefined();
    expect(deadlineError('2026-12-04', '2026-12-05')).toMatch(/quá khứ/);
  });

  it('runs an event for at most 90 days, both ends counted', () => {
    expect(eventLengthError('2026-12-10', '2027-03-09')).toBeUndefined(); // 90 days
    expect(eventLengthError('2026-12-10', '2027-03-10')).toMatch(/90 ngày/); // 91 days
  });

  it('keeps the selling window open at least an hour, overnight included', () => {
    expect(hoursTooShortError('08:00', '09:00')).toBeUndefined();
    expect(hoursTooShortError('08:00', '08:30')).toMatch(/1 tiếng/);
    expect(hoursTooShortError('23:30', '00:30')).toBeUndefined();
    expect(hoursTooShortError('23:30', '00:15')).toMatch(/1 tiếng/);
  });
});
