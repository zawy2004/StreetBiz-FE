import { render, screen } from '@testing-library/react';
import { vi } from 'vitest';

import { BottomSheet } from '@/components/layout/BottomSheet';

describe('BottomSheet', () => {
  it('is a dialog named by its heading, so a screen reader announces what it is for', () => {
    render(
      <BottomSheet visible onClose={vi.fn()}>
        <h2>Huỷ khoản doanh thu này?</h2>
        <button type="button">Huỷ khoản này</button>
      </BottomSheet>,
    );

    expect(screen.getByRole('dialog', { name: 'Huỷ khoản doanh thu này?' })).toBeInTheDocument();
  });

  it('keeps an id the heading already has', () => {
    render(
      <BottomSheet visible onClose={vi.fn()}>
        <h2 id="reject-title">Từ chối đơn hàng</h2>
      </BottomSheet>,
    );

    expect(screen.getByRole('dialog')).toHaveAttribute('aria-labelledby', 'reject-title');
  });

  it('stays unnamed rather than misnamed when it has no heading', () => {
    render(
      <BottomSheet visible onClose={vi.fn()}>
        <p>Không có tiêu đề</p>
      </BottomSheet>,
    );

    expect(screen.getByRole('dialog')).not.toHaveAttribute('aria-labelledby');
  });
});
