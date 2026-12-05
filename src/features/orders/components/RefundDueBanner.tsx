import { Link } from 'react-router-dom';

import { Icon } from '@/components/common';
import { isLiveApi } from '@/core/config/env';
import { useVendorRefunds } from '../hooks/useRefunds';

/**
 * On the household's home: refunds it still owes customers (orders paid straight into its own
 * account). Quiet when there are none, and when the server cannot be asked; red once one is past
 * its deadline, because a stall with an overdue refund takes no new online order.
 */
export function RefundDueBanner() {
  const refunds = useVendorRefunds(isLiveApi);
  const data = refunds.data;
  if (!data || data.pendingCount === 0) return null;
  const overdue = data.overdueCount > 0;
  return (
    <Link
      to="/vendor/orders/refunds"
      role="status"
      className={`flex items-center gap-sm rounded-[20px] p-md ring-1 transition-colors ${
        overdue
          ? 'bg-[#FDEBEA] text-[#8F1717] ring-[#F0B4AE] hover:bg-[#FBDCD9] dark:bg-[#3A1414] dark:text-[#FF9A90] dark:ring-[#7A2A24]'
          : 'bg-[#FFF4DB] text-[#7A4D00] ring-[#E6C77A] hover:bg-[#FFEDC2] dark:bg-[#3A2A0A] dark:text-[#FFD27A] dark:ring-[#7A5B16]'
      }`}
    >
      <Icon name={overdue ? 'alert-circle-outline' : 'undo'} size={26} color="currentColor" />
      <span className="min-w-0 flex-1">
        <span className="block font-sign text-[17px] font-bold leading-6">
          {overdue
            ? `${data.overdueCount} khoản hoàn tiền quá hạn: quán đang tạm ngừng nhận đơn online`
            : `Có ${data.pendingCount} khoản cần hoàn tiền cho khách`}
        </span>
        <span className="block text-body-sm opacity-90">
          Khách trả vào tài khoản của bạn nên bạn tự chuyển trả, hạn 3 ngày. Bấm để xử lý.
        </span>
      </span>
      <Icon name="chevron-right" size={20} color="currentColor" />
    </Link>
  );
}
