import { useState } from 'react';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { Dropdown, type DropdownOption } from '@/components/forms';

const SHIFTS: DropdownOption<string>[] = [
  { value: 'ALL', label: 'Mọi ca' },
  { value: 'MORNING', label: 'Sáng' },
  { value: 'AFTERNOON', label: 'Chiều' },
  { value: 'EVENING', label: 'Tối' },
];

const WARDS: DropdownOption<string>[] = [
  { value: '', label: '— Chọn phường/xã —' },
  ...['Hải Châu', 'Hòa Cường', 'Thanh Khê', 'An Khê', 'Hòa Khánh', 'Liên Chiểu', 'Cẩm Lệ', 'Hòa Xuân', 'Sơn Trà', 'An Hải', 'Ngũ Hành Sơn', 'Hòa Vang', 'Đà Nẵng'].map(
    (name, i) => ({ value: String(i + 1), label: `Phường ${name}` }),
  ),
];

function Harness({
  options = SHIFTS,
  initial = 'ALL',
  onChange,
  searchable,
  onOuterEscape,
}: {
  options?: DropdownOption<string>[];
  initial?: string;
  onChange?: (value: string) => void;
  searchable?: boolean;
  onOuterEscape?: () => void;
}) {
  const [value, setValue] = useState(initial);
  return (
    // Stands for a panel that closes on Escape, like the assistant.
    <div onKeyDown={(e) => e.key === 'Escape' && onOuterEscape?.()}>
      <Dropdown
        ariaLabel="Ca"
        value={value}
        options={options}
        searchable={searchable}
        onChange={(v) => {
          setValue(v);
          onChange?.(v);
        }}
        triggerClassName="trigger"
      />
      <button type="button">Khác</button>
    </div>
  );
}

describe('Dropdown', () => {
  it('opens a themed list on click, marks the chosen option and picks another', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<Harness onChange={onChange} />);

    const trigger = screen.getByRole('combobox', { name: 'Ca' });
    expect(trigger).toHaveTextContent('Mọi ca');
    expect(trigger).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();

    await user.click(trigger);
    expect(trigger).toHaveAttribute('aria-expanded', 'true');
    const list = screen.getByRole('listbox', { name: 'Ca' });
    // Portalled out of the trigger's parent, so a scrolling chip row cannot clip it.
    expect(list.closest('.trigger')).toBeNull();
    expect(within(list).getByRole('option', { name: 'Mọi ca' })).toHaveAttribute('aria-selected', 'true');

    await user.click(within(list).getByRole('option', { name: 'Tối' }));
    expect(onChange).toHaveBeenCalledWith('EVENING');
    expect(trigger).toHaveTextContent('Tối');
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
    expect(trigger).toHaveFocus();
  });

  it('works from the keyboard: arrows move, Enter picks, focus stays on the trigger', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<Harness onChange={onChange} />);
    const trigger = screen.getByRole('combobox', { name: 'Ca' });

    trigger.focus();
    await user.keyboard('{ArrowDown}');
    expect(screen.getByRole('listbox')).toBeInTheDocument();
    expect(trigger).toHaveAttribute('aria-activedescendant', screen.getByRole('option', { name: 'Mọi ca' }).id);

    await user.keyboard('{ArrowDown}{ArrowDown}');
    expect(trigger).toHaveAttribute('aria-activedescendant', screen.getByRole('option', { name: 'Chiều' }).id);
    await user.keyboard('{End}');
    expect(trigger).toHaveAttribute('aria-activedescendant', screen.getByRole('option', { name: 'Tối' }).id);
    await user.keyboard('{Home}{Enter}');
    expect(onChange).not.toHaveBeenCalled(); // same value: nothing to change
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();

    await user.keyboard(' ');
    await user.keyboard('{ArrowDown} ');
    expect(onChange).toHaveBeenCalledWith('MORNING');
    expect(trigger).toHaveFocus();
  });

  it('Escape closes only the list, not the panel around it', async () => {
    const user = userEvent.setup();
    const onOuterEscape = vi.fn();
    render(<Harness onOuterEscape={onOuterEscape} />);
    const trigger = screen.getByRole('combobox', { name: 'Ca' });

    await user.click(trigger);
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
    expect(onOuterEscape).not.toHaveBeenCalled();
    expect(trigger).toHaveFocus();

    // Closed, Escape is the panel's again.
    await user.keyboard('{Escape}');
    expect(onOuterEscape).toHaveBeenCalledTimes(1);
  });

  it('closes on a press outside and on Tab, without choosing', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<Harness onChange={onChange} />);
    const trigger = screen.getByRole('combobox', { name: 'Ca' });

    await user.click(trigger);
    await user.click(screen.getByRole('button', { name: 'Khác' }));
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();

    await user.click(trigger);
    await user.keyboard('{ArrowDown}{Tab}');
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
    expect(onChange).not.toHaveBeenCalled();
  });

  it('typing jumps to a label without diacritics, and a repeated letter cycles', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<Harness onChange={onChange} />);
    const trigger = screen.getByRole('combobox', { name: 'Ca' });

    trigger.focus();
    await user.keyboard('t');
    expect(trigger).toHaveAttribute('aria-activedescendant', screen.getByRole('option', { name: 'Tối' }).id);
    await user.keyboard('{Enter}');
    expect(onChange).toHaveBeenLastCalledWith('EVENING');

    await user.keyboard('s{Enter}');
    expect(onChange).toHaveBeenLastCalledWith('MORNING');
  });

  it('a long list opens with a search box that ignores diacritics', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<Harness options={WARDS} initial="" onChange={onChange} />);
    const trigger = screen.getByRole('combobox', { name: 'Ca' });
    expect(trigger).toHaveTextContent('— Chọn phường/xã —');

    await user.click(trigger);
    const search = screen.getByRole('searchbox');
    expect(search).toHaveFocus();

    await user.type(search, 'hoa');
    expect(screen.getAllByRole('option').map((o) => o.textContent)).toEqual([
      'Phường Hòa Cường',
      'Phường Hòa Khánh',
      'Phường Hòa Xuân',
      'Phường Hòa Vang',
    ]);
    await user.keyboard('{ArrowDown}{Enter}');
    expect(onChange).toHaveBeenCalledWith('5');
    expect(trigger).toHaveTextContent('Phường Hòa Khánh');
    expect(trigger).toHaveFocus();

    await user.click(trigger);
    await user.type(screen.getByRole('searchbox'), 'da nang');
    await user.click(screen.getByRole('option', { name: 'Phường Đà Nẵng' }));
    expect(onChange).toHaveBeenLastCalledWith('13');

    await user.click(trigger);
    await user.type(screen.getByRole('searchbox'), 'zzz');
    expect(screen.getByText('Không có kết quả phù hợp.')).toBeInTheDocument();
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
  });

  it('a short list has no search box unless asked for one', async () => {
    const user = userEvent.setup();
    const { unmount } = render(<Harness />);
    await user.click(screen.getByRole('combobox', { name: 'Ca' }));
    expect(screen.queryByRole('searchbox')).not.toBeInTheDocument();
    unmount();

    render(<Harness searchable />);
    await user.click(screen.getByRole('combobox', { name: 'Ca' }));
    expect(screen.getByRole('searchbox')).toBeInTheDocument();
  });
});
