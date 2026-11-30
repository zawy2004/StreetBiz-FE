import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { FeeItemStatusChip } from '@/features/fee-schedules/components/ScheduleComponents';

describe('fee instalment status', () => {
  it('calls an unpaid instalment unpaid, not "awaiting approval"', () => {
    render(<FeeItemStatusChip status="PENDING" />);
    expect(screen.getByText('CHƯA NỘP')).toBeInTheDocument();
    expect(screen.queryByText(/Chờ duyệt/i)).not.toBeInTheDocument();
  });

  it('keeps the shared labels for every other status', () => {
    render(<FeeItemStatusChip status="OVERDUE" />);
    expect(screen.getByText(/Quá hạn/i)).toBeInTheDocument();
  });
});
