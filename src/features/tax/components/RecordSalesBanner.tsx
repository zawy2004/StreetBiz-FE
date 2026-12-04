import { useState } from 'react';
import { useNavigate } from 'react-router-dom';

import { Button, Icon } from '@/components/common';
import { colors } from '@/theme';
import { bannerTitle, formatDay } from '../tax-format';

/** Where the "not selling directly today" choice is kept: the day it was made, per device. */
export const NO_DIRECT_SALES_KEY = 'streetbiz.tax.noDirectSalesOn';

function readDismissedDay(): string | null {
  try {
    return localStorage.getItem(NO_DIRECT_SALES_KEY);
  } catch {
    return null;
  }
}

function writeDismissedDay(day: string) {
  try {
    localStorage.setItem(NO_DIRECT_SALES_KEY, day);
  } catch {
    // Private mode or blocked storage: the banner simply hides until the screen is opened again.
  }
}

type Props = {
  /** The latest day a direct sale was recorded; null when never, undefined when the API did not say. */
  lastRecordedDate: string | null | undefined;
  /** Today in Vietnam, as the API reports it. */
  today: string;
};

/**
 * The nudge on the tax home to record today's direct sales. StreetBiz counts its own orders, but
 * cash at the stall and transfers to the household's account only reach the revenue book (and the
 * threshold warnings built on it) if the household writes them down. Hidden once something is
 * recorded for today, or for the rest of the day after "Hôm nay không bán trực tiếp".
 */
export function RecordSalesBanner({ lastRecordedDate, today }: Props) {
  const navigate = useNavigate();
  const [dismissedOn, setDismissedOn] = useState(readDismissedDay);

  if (lastRecordedDate === undefined || lastRecordedDate === today || dismissedOn === today) return null;

  const dismiss = () => {
    writeDismissedDay(today);
    setDismissedOn(today);
  };

  return (
    <section
      aria-labelledby="record-sales-title"
      className="rounded-[20px] bg-tint-accent p-md ring-1 ring-border/80"
    >
      <div className="flex gap-sm">
        <span aria-hidden="true" className="mt-0.5 shrink-0">
          <Icon name="receipt-text-outline" size={24} color={colors.primary} />
        </span>
        <div className="min-w-0">
          <h2 id="record-sales-title" className="text-headline-sm text-text">
            {bannerTitle(lastRecordedDate, today)}
          </h2>
          <p className="mt-2xs text-body-md text-text">
            Tiền mặt và chuyển khoản khách trả thẳng cho bạn không đi qua StreetBiz. Ghi lại để doanh thu và
            cảnh báo ngưỡng thuế được đúng.
          </p>
          {lastRecordedDate ? (
            <p className="mt-2xs text-body-sm text-muted">Lần ghi gần nhất: {formatDay(lastRecordedDate)}</p>
          ) : null}
        </div>
      </div>
      <div className="mt-sm flex flex-wrap gap-sm">
        <Button
          label="Ghi doanh thu hôm nay"
          fullWidth={false}
          icon={<Icon name="plus" size={18} color={colors.onPrimary} />}
          onPress={() => navigate('/vendor/tax/ledger?add=today')}
        />
        <Button label="Hôm nay không bán trực tiếp" variant="ghost" fullWidth={false} onPress={dismiss} />
      </div>
    </section>
  );
}
