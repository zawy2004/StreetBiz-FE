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

  // A paste over the whole value, as when the field is selected first.
  const paste = (input: HTMLInputElement, text: string) => {
    input.setSelectionRange(0, input.value.length);
    fireEvent.paste(input, { clipboardData: { getData: () => text } });
  };

  it('takes a pasted amount without running its decimals into the digits', () => {
    render(<Money />);
    const input = screen.getByLabelText('Giá') as HTMLInputElement;
    paste(input, '50.000,00');
    expect(input.value).toBe('50.000');
    paste(input, '120.000');
    expect(input.value).toBe('120.000');
    // Past the cap, as a keystroke would be.
    paste(input, '250.000,00');
    expect(input.value).toBe('120.000');
  });

  it('takes a percentage with up to two decimals, typed with a comma or a dot', () => {
    const changes: (number | null)[] = [];
    function Discount() {
      const [value, setValue] = useState<number | null>(null);
      return (
        <PercentInput
          label="Giảm"
          value={value}
          onChange={(v) => {
            changes.push(v);
            setValue(v);
          }}
          max={50}
        />
      );
    }
    render(<Discount />);
    const input = screen.getByLabelText('Giảm') as HTMLInputElement;
    for (const typed of ['4', '4,', '4,5']) fireEvent.change(input, { target: { value: typed } });
    expect(input.value).toBe('4,5');
    expect(changes).toEqual([4, 4, 4.5]);

    fireEvent.change(input, { target: { value: '12.25' } });
    expect(input.value).toBe('12,25');
    // A third decimal, or past the cap, is not taken.
    fireEvent.change(input, { target: { value: '12,255' } });
    fireEvent.change(input, { target: { value: '50,5' } });
    expect(input.value).toBe('12,25');
    expect(changes.at(-1)).toBe(12.25);
  });

  it('lets an event run to its 90th day', () => {
    expect(lastEventDay('2026-12-10')).toBe('2027-03-09');
    expect(lastEventDay('')).toBeUndefined();
  });
});
