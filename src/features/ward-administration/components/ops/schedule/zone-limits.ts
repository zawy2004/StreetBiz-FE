import type { ZoneFeeComponentInput } from '../../../ward-config-api';

/**
 * The bounds a zone's prices, fees, dates and hours must stay within; the server checks the same
 * ones (ZoneLimits in WardConfigurationUseCases.cs). Each check returns the sentence to show under
 * its field, or undefined when the value is fine (an empty value is left to the "required" checks).
 */
export const ZONE_LIMITS = {
  priceStep: 1_000,
  minPricePerDay: 1_000,
  maxPricePerDay: 200_000,
  minPricePerMonth: 30_000,
  maxPricePerMonth: 6_000_000,
  maxFeeComponent: 200_000,
  maxDeposit: 6_000_000,
  maxQuarterDiscountPercent: 50,
  maxEventDays: 90,
  minOpenMinutes: 60,
  /** A zone's area either side of its centre lines; a slot may only stand inside it. */
  defaultAreaHalfWidth: 15,
  minAreaHalfWidth: 5,
  maxAreaHalfWidth: 40,
} as const;

const L = ZONE_LIMITS;

/** The highest a fee line may be: a deposit a month at the highest price, any other a day. */
export const feeAmountMax = (calcBasis: string) =>
  calcBasis === 'DEPOSIT' ? L.maxDeposit : L.maxFeeComponent;

/** The last day an event starting on `start` may run to (90 days, both ends counted). */
export function lastEventDay(start: string): string | undefined {
  if (!start) return undefined;
  const d = new Date(`${start}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + L.maxEventDays - 1);
  return d.toISOString().slice(0, 10);
}

export function dayPriceError(price: number | null): string | undefined {
  if (price == null || price === 0) return undefined;
  if (price < L.minPricePerDay || price > L.maxPricePerDay)
    return 'Giá thuê/ngày phải từ 1.000 đ đến 200.000 đ.';
  if (price % L.priceStep !== 0) return 'Giá thuê/ngày phải là số tròn nghìn.';
  return undefined;
}

export function monthPriceError(price: number | null): string | undefined {
  if (price == null || price === 0) return undefined;
  if (price < L.minPricePerMonth || price > L.maxPricePerMonth)
    return 'Giá thuê/tháng phải từ 30.000 đ đến 6.000.000 đ.';
  if (price % L.priceStep !== 0) return 'Giá thuê/tháng phải là số tròn nghìn.';
  return undefined;
}

export function feeAmountError(fee: Pick<ZoneFeeComponentInput, 'calcBasis' | 'unitAmount'>) {
  if (fee.calcBasis === 'DEPOSIT')
    return fee.unitAmount > L.maxDeposit ? 'Tiền đặt cọc không quá 6.000.000 đ.' : undefined;
  return fee.unitAmount > L.maxFeeComponent ? 'Mỗi khoản phụ phí không quá 200.000 đ.' : undefined;
}

export function areaWidthError(meters: number | null): string | undefined {
  if (meters == null) return 'Nhập bề rộng vùng khu.';
  return meters < L.minAreaHalfWidth || meters > L.maxAreaHalfWidth
    ? 'Bề rộng vùng khu phải từ 5 m đến 40 m mỗi bên tim đường.'
    : undefined;
}

export function discountError(percent: number | null): string | undefined {
  return percent != null && percent > L.maxQuarterDiscountPercent
    ? 'Mức giảm khi thuê theo quý không quá 50%.'
    : undefined;
}

const dayNumber = (isoDate: string) => Date.parse(`${isoDate}T00:00:00Z`) / 86_400_000;

/** First to last day, both counted. */
export function eventLengthError(start: string, end: string): string | undefined {
  if (!start || !end || end <= start) return undefined;
  return dayNumber(end) - dayNumber(start) + 1 > L.maxEventDays
    ? 'Khu vực sự kiện kéo dài tối đa 90 ngày.'
    : undefined;
}

/** Only for a new zone: an existing one may keep a deadline that has since passed. */
export function deadlineError(date: string, today: string): string | undefined {
  return date && date < today ? 'Hạn nhận đơn không được ở quá khứ.' : undefined;
}

/** "HH:mm" both; overnight windows count across midnight. */
export function hoursTooShortError(from: string, to: string): string | undefined {
  if (!from || !to || from === to) return undefined;
  const minutes = (s: string) => Number(s.slice(0, 2)) * 60 + Number(s.slice(3, 5));
  const open = (minutes(to) - minutes(from) + 1440) % 1440;
  return open < L.minOpenMinutes ? 'Khung giờ bán phải dài ít nhất 1 tiếng.' : undefined;
}
