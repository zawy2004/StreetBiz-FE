import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { HelpLine, TextField } from '@/components/forms';
import { Section } from '@/components/layout';

describe('a field explained by an info tip', () => {
  it('keeps the explanation out of sight until the "i" is hovered, then hides it again', () => {
    render(
      <TextField
        label="Mã khu vực"
        value=""
        onChangeText={() => {}}
        helperText="Chữ in hoa và số."
      />,
    );
    const tip = screen.getByRole('tooltip');
    expect(tip).toHaveClass('invisible');

    const info = screen.getByRole('button', { name: 'Xem giải thích' });
    fireEvent.mouseEnter(info.parentElement!);
    expect(tip).not.toHaveClass('invisible');
    fireEvent.mouseLeave(info.parentElement!);
    expect(tip).toHaveClass('invisible');
  });

  it('shows on keyboard focus, closes on Escape, and still describes the input for a screen reader', () => {
    render(
      <TextField
        label="Mã khu vực"
        value=""
        onChangeText={() => {}}
        helperText="Chữ in hoa và số."
      />,
    );
    const tip = screen.getByRole('tooltip');
    expect(screen.getByLabelText('Mã khu vực')).toHaveAccessibleDescription('Chữ in hoa và số.');

    const info = screen.getByRole('button', { name: 'Xem giải thích' });
    fireEvent.focus(info);
    expect(tip).not.toHaveClass('invisible');
    fireEvent.keyDown(info, { key: 'Escape' });
    expect(tip).toHaveClass('invisible');
  });

  it('opens on a tap even after hovering, and closes on a tap elsewhere', () => {
    render(<TextField label="Mã" value="" onChangeText={() => {}} helperText="Giải thích." />);
    const info = screen.getByRole('button', { name: 'Xem giải thích' });
    // A mouse or a touch hovers first, then clicks: the click must not close what the hover opened.
    fireEvent.mouseEnter(info.parentElement!);
    fireEvent.click(info);
    expect(screen.getByRole('tooltip')).not.toHaveClass('invisible');
    fireEvent.mouseLeave(info.parentElement!);
    fireEvent.pointerDown(document.body);
    expect(screen.getByRole('tooltip')).toHaveClass('invisible');
  });

  it('keeps an error in view and a counter in view, with the tip beside the label', () => {
    render(
      <>
        <TextField
          label="A"
          value=""
          onChangeText={() => {}}
          helperText="Giải thích A."
          error="Sai rồi"
        />
        <TextField label="B" value="" onChangeText={() => {}} counter="3/50" />
      </>,
    );
    expect(screen.getByText('Sai rồi')).toBeVisible();
    expect(screen.getByLabelText('A')).toHaveAccessibleDescription('Sai rồi');
    expect(screen.getByText('3/50')).toBeInTheDocument();
    // Only the field that has an explanation gets an "i".
    expect(screen.getAllByRole('button', { name: 'Xem giải thích' })).toHaveLength(1);
  });
});

describe('a section explained by an info tip', () => {
  it('shows the title with an "i", and reads the description only when asked', () => {
    render(
      <Section title="Phân nhóm" description="Chỉ là số tổng hợp, không nêu tên hộ.">
        <p>nội dung</p>
      </Section>,
    );
    expect(screen.getByRole('heading', { name: 'Phân nhóm' })).toBeInTheDocument();
    const tip = screen.getByRole('tooltip');
    expect(tip).toHaveClass('invisible');
    fireEvent.focus(screen.getByRole('button', { name: 'Xem giải thích' }));
    expect(tip).not.toHaveClass('invisible');
    expect(tip).toHaveTextContent('Chỉ là số tổng hợp, không nêu tên hộ.');
  });

  it('lets a plain line carry its explanation in an "i"', () => {
    render(<HelpLine label="Cách đọc" text="Giải thích dài." />);
    expect(screen.getByText('Cách đọc')).toBeVisible();
    expect(screen.getByRole('tooltip')).toHaveClass('invisible');
  });
});
