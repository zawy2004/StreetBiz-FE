import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { QueueBoard, type BoardItem } from '@/features/ward-administration/components/review/InboxParts';
import { workingDaysLabel } from '@/features/ward-administration/components/review/format';

// The board shows every column on a wide screen.
vi.mock('@/hooks/useBreakpoint', () => ({ useMediaQuery: () => true }));

const row = (key: string, workingDaysLeft: number | null): BoardItem => ({
  key,
  category: 'REG',
  title: `Hồ sơ ${key}`,
  subtitle: 'Đăng ký kinh doanh',
  status: 'RECEIVED',
  riskScore: 0,
  reasons: '',
  slaDueAt: '2026-12-16T23:59:59+07:00',
  isOverdue: workingDaysLeft != null && workingDaysLeft < 0,
  workingDaysLeft,
  receiptNumber: `00001-261211-000${key}`,
  onPress: () => {},
});

describe('Hạn xử lý (Bước 4)', () => {
  it('words the working days left', () => {
    expect(workingDaysLabel(3)).toBe('Còn 3 ngày làm việc');
    expect(workingDaysLabel(0)).toBe('Hạn hôm nay');
    expect(workingDaysLabel(-2)).toBe('Quá hạn 2 ngày làm việc');
  });

  it('shows the days left with the receipt, amber at one day, red once overdue', () => {
    render(<QueueBoard items={[row('1', -1), row('2', 1), row('3', 4)]} emptyTitle="Trống" />);

    expect(screen.getByRole('columnheader', { name: 'Hạn xử lý' })).toBeInTheDocument();
    expect(screen.getAllByText('Quá hạn 1 ngày làm việc')[0]!.className).toMatch(/8F1717/);
    expect(screen.getAllByText('Còn 1 ngày làm việc')[0]!.className).toMatch(/6B4100/);
    expect(screen.getAllByText('Còn 4 ngày làm việc')[0]!.className).toMatch(/2B3640/);
    expect(screen.getByText('00001-261211-0001')).toBeInTheDocument();
  });
});
