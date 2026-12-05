import { useState } from 'react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { expect } from 'vitest';

import {
  DateInput,
  MoneyInput,
  PercentInput,
} from '@/features/ward-administration/components/ConfigFields';
import { lastEventDay } from '@/features/ward-administration/components/ops/schedule/zone-limits';

afterEach(cleanup);

function Money() {
  const [value, setValue] = useState<number | null>(150_000);
  return <MoneyInput label="Giá" value={value} onChange={setValue} max={200_000} />;
}
function Percent() {
  const [value, setValue] = useState<number | null>(5);
  return <PercentInput label="Giảm" value={value} onChange={setValue} max={50} />;
}
function Day() {
  const [value, setValue] = useState('2026-12-01');
  return <DateInput label="Ngày" value={value} onChange={setValue} max="2026-12-05" />;
}

describe('a capped field does not take what goes past its cap', () => {
  it('keeps the amount when a keystroke would go past the highest one', () => {
    render(<Money />);
    const input = screen.getByLabelText('Giá') as HTMLInputElement;
    fireEvent.change(input, { target: { value: '1.500.000' } });
    expect(input.value).toBe('150.000');
    fireEvent.change(input, { target: { value: '200.000' } });
    expect(input.value).toBe('200.000');
  });

  it('keeps the percentage when a keystroke would go past the highest one', () => {
    render(<Percent />);
    const input = screen.getByLabelText('Giảm') as HTMLInputElement;
    fireEvent.change(input, { target: { value: '55' } });
    expect(input.value).toBe('5');
    fireEvent.change(input, { target: { value: '50' } });
    expect(input.value).toBe('50');
  });

  it('does not take a day after the latest one', () => {
    render(<Day />);
    const input = screen.getByLabelText('Ngày') as HTMLInputElement;
    expect(input.max).toBe('2026-12-05');
    fireEvent.change(input, { target: { value: '2026-12-06' } });
    expect(input.value).toBe('2026-12-01');
    fireEvent.change(input, { target: { value: '2026-12-05' } });
    expect(input.value).toBe('2026-12-05');
  });

  it('lets an event run to its 90th day', () => {
    expect(lastEventDay('2026-12-10')).toBe('2027-03-09');
    expect(lastEventDay('')).toBeUndefined();
  });
});
