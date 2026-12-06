import { useState } from 'react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { expect, vi } from 'vitest';

import {
  DateInput,
  MetersInput,
  MoneyInput,
  PercentInput,
  SuggestInput,
} from '@/features/ward-administration/components/ConfigFields';
import { endLabel } from '@/features/ward-administration/components/ops/schedule/segment-ends';
import { ZonePicker } from '@/features/ward-administration/components/ops/grid/fields';
import type { WardZone } from '@/features/ward-administration/ward-config-api';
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

  it("takes a zone area's width in metres with one decimal at most, up to 40", () => {
    function Meters() {
      const [value, setValue] = useState<number | null>(15);
      return (
        <>
          <MetersInput label="Bề rộng" value={value} onChange={setValue} max={40} />
          <output aria-label="value">{String(value)}</output>
        </>
      );
    }
    render(<Meters />);
    const input = screen.getByLabelText('Bề rộng');
    fireEvent.change(input, { target: { value: '22.5' } });
    expect(input).toHaveValue('22,5');
    expect(screen.getByLabelText('value')).toHaveTextContent('22.5');
    // A second decimal and a width past 40 are not taken.
    fireEvent.change(input, { target: { value: '22,55' } });
    expect(input).toHaveValue('22,5');
    fireEvent.change(input, { target: { value: '45' } });
    expect(input).toHaveValue('22,5');
    expect(screen.getByText('m')).toBeInTheDocument();
  });

  it('lets an event run to its 90th day', () => {
    expect(lastEventDay('2026-12-10')).toBe('2027-03-09');
    expect(lastEventDay('')).toBeUndefined();
  });
});

describe('names for the ends of a street', () => {
  it('words an intersection, an address and a landmark the way a zone names its ends', () => {
    expect(endLabel('intersection', 'Đường Bạch Đằng & Đường Lê Duẩn')).toBe(
      'Nút giao Bạch Đằng – Lê Duẩn',
    );
    expect(endLabel('address', '12 Đường Nguyễn Thái Học')).toBe('Số 12 Nguyễn Thái Học');
    expect(endLabel('landmark', ' Cầu Rồng ')).toBe('Cầu Rồng');
    expect(endLabel('landmark', 'x'.repeat(200))).toHaveLength(150);
  });

  it('is a plain text field while it has no suggestion, and picks one when it has', () => {
    function Ends({ names }: { names: string[] }) {
      const [value, setValue] = useState('');
      return <SuggestInput label="Đoạn từ" value={value} onChange={setValue} suggestions={names} />;
    }
    const plain = render(<Ends names={[]} />);
    expect(screen.queryByRole('button', { name: /^Gợi ý/ })).not.toBeInTheDocument();
    plain.unmount();

    render(<Ends names={['Cầu Rồng', 'Số 12 Bạch Đằng']} />);
    const input = screen.getByRole('combobox', { name: 'Đoạn từ' }) as HTMLInputElement;
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
    fireEvent.focus(input);
    fireEvent.mouseDown(screen.getByRole('option', { name: 'Số 12 Bạch Đằng' }));
    expect(input.value).toBe('Số 12 Bạch Đằng');
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
    fireEvent.change(input, { target: { value: 'Chợ Hàn' } });
    expect(input.value).toBe('Chợ Hàn');
  });
});

describe('choosing a zone when a ward has many', () => {
  const zone = (id: number, name: string, code: string) =>
    ({
      zoneId: id,
      zoneName: name,
      zoneCode: code,
      pricePerDay: 25_000,
      availableFrom: '06:00:00',
      availableTo: '21:00:00',
      isOvernight: false,
      priceDisplayUnit: 'DAY',
      pricePerMonth: null,
    }) as unknown as WardZone;
  const many = [
    zone(1, 'Đường Bạch Đằng', 'HC1-BD'),
    zone(2, 'Đường Hoàng Diệu', 'HC1-HD'),
    zone(3, 'Đường Trần Phú', 'HC1-TP'),
    zone(4, 'Đường Lê Duẩn', 'HC1-LD'),
    zone(5, 'Đường Nguyễn Văn Linh', 'HC1-NVL'),
    zone(6, 'Đường Phan Châu Trinh', 'HC1-PCT'),
    zone(7, 'Đường Quang Trung', 'HC1-QT'),
  ];

  /** Press the zone card: the list drops under it, with its search box focused. */
  const openList = () => {
    fireEvent.click(screen.getByRole('button', { name: /^Khu vực: / }));
    const box = screen.getByRole('combobox', { name: 'Tìm khu vực' });
    expect(box).toHaveFocus();
    return box;
  };

  it('shows the zone chosen as a card, and its whole list as soon as the card is pressed', () => {
    render(<ZonePicker label="Khu vực" zones={many.slice(0, 2)} value={1} onChange={() => undefined} />);
    expect(screen.queryByRole('radio')).not.toBeInTheDocument();
    const card = screen.getByRole('button', { name: 'Khu vực: Đường Bạch Đằng' });
    expect(card).toHaveTextContent('HC1-BD');
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
    openList();
    expect(screen.getAllByRole('option')).toHaveLength(2);
    expect(screen.getByRole('option', { selected: true })).toHaveTextContent('Đường Bạch Đằng');
  });

  it('narrows the list as a name or code is typed, ignoring diacritics, and picks one', () => {
    const onChange = vi.fn();
    render(
      <ZonePicker
        label="Khu vực"
        allLabel="Tất cả"
        zones={many}
        value={null}
        onChange={onChange}
      />,
    );
    const box = openList();
    expect(screen.getAllByRole('option')).toHaveLength(8);

    fireEvent.change(box, { target: { value: 'hoang dieu' } });
    expect(screen.getAllByRole('option').map((o) => o.textContent)).toEqual([
      expect.stringContaining('Đường Hoàng Diệu'),
    ]);
    fireEvent.change(box, { target: { value: 'hc1-nvl' } });
    expect(screen.getByRole('option')).toHaveTextContent('Đường Nguyễn Văn Linh');
    fireEvent.change(box, { target: { value: 'khong co' } });
    expect(screen.queryByRole('option')).not.toBeInTheDocument();
    expect(screen.getByText('Không có khu vực nào khớp.')).toBeInTheDocument();

    fireEvent.change(box, { target: { value: 'tran' } });
    fireEvent.keyDown(box, { key: 'Enter' });
    expect(onChange).toHaveBeenCalledWith(3);
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
  });

  it('picks "Tất cả" with the arrow keys, and Esc closes the list without a change', () => {
    const onChange = vi.fn();
    render(
      <ZonePicker label="Khu vực" allLabel="Tất cả" zones={many} value={2} onChange={onChange} />,
    );
    let box = openList();
    fireEvent.keyDown(box, { key: 'Escape' });
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
    expect(onChange).not.toHaveBeenCalled();

    box = openList();
    // Opens on the zone shown (2nd after "Tất cả"); two steps up is "Tất cả".
    fireEvent.keyDown(box, { key: 'ArrowUp' });
    fireEvent.keyDown(box, { key: 'ArrowUp' });
    fireEvent.keyDown(box, { key: 'Enter' });
    expect(onChange).toHaveBeenCalledWith(null);
  });

  it('picks a zone with the mouse', () => {
    const onChange = vi.fn();
    render(<ZonePicker label="Khu vực" zones={many} value={1} onChange={onChange} />);
    openList();
    fireEvent.mouseDown(screen.getByRole('option', { name: /Đường Quang Trung/ }));
    expect(onChange).toHaveBeenCalledWith(7);
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
  });
});
