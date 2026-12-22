import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { SlotFilterBar } from '@/features/sidewalk-slots/components/SlotFilterBar';
import { NO_FILTERS } from '@/features/sidewalk-slots/slot-stats';

describe('SlotFilterBar: "Ô của tôi"', () => {
  it('turns the own-slots filter on and off', async () => {
    const onChange = vi.fn();
    const { rerender } = render(
      <SlotFilterBar filters={NO_FILTERS} onChange={onChange} matchCount={0} />,
    );

    const chip = screen.getByRole('button', { name: 'Ô của tôi' });
    expect(chip).toHaveAttribute('aria-pressed', 'false');
    await userEvent.click(chip);
    expect(onChange).toHaveBeenCalledWith({ ...NO_FILTERS, mine: true });

    rerender(
      <SlotFilterBar filters={{ ...NO_FILTERS, mine: true }} onChange={onChange} matchCount={2} />,
    );
    expect(screen.getByRole('button', { name: 'Ô của tôi' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(screen.getByText('2 ô khớp')).toBeInTheDocument();
  });
});
