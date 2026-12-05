import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { StoreNotOnline, ProviderTiles } from '@/features/cart/components/CheckoutParts';
import { WalletPicker } from '@/features/fee-schedules/components/PaymentParts';

/**
 * Only payOS moves real money to the payee. MoMo and ZaloPay are the platform's test environments,
 * so both pickers label them "Thử nghiệm" and say nothing is charged: nobody should take a test
 * wallet for a way to pay a rental fee or an order.
 */

afterEach(cleanup);

describe.each([
  ['checkout', ProviderTiles],
  ['fee payment', WalletPicker],
])('%s: wallets that run against a test environment', (_name, Picker) => {
  it('labels the test wallets and leaves payOS unlabelled', () => {
    render(<Picker value="PAYOS" onChange={vi.fn()} testProviders={['MOMO', 'ZALOPAY']} />);

    expect(screen.getAllByText('Thử nghiệm')).toHaveLength(2);
    expect(screen.getAllByText('Môi trường thử nghiệm, không trừ tiền thật')).toHaveLength(2);
    const payos = screen.getByRole('radio', { name: /VietQR/ });
    expect(payos).toBeChecked();
    expect(payos.closest('label')).not.toHaveTextContent('Thử nghiệm');
  });

  it('shows no label when every wallet is real', () => {
    render(<Picker value="PAYOS" onChange={vi.fn()} />);

    expect(screen.queryByText('Thử nghiệm')).not.toBeInTheDocument();
  });

  it('names the payee the money goes to', () => {
    render(
      <Picker
        value="PAYOS"
        onChange={vi.fn()}
        providers={['PAYOS']}
        payee={{ type: 'WARD', name: 'UBND phường Hải Châu' } as never}
      />,
    );

    expect(screen.getByText('Trả thẳng cho UBND phường Hải Châu')).toBeInTheDocument();
  });

  it('lets a test wallet still be chosen', async () => {
    const onChange = vi.fn();
    render(<Picker value="PAYOS" onChange={onChange} testProviders={['MOMO']} />);

    await userEvent.click(screen.getByRole('radio', { name: /MoMo/ }));

    expect(onChange).toHaveBeenCalledWith('MOMO');
  });
});

describe('StoreNotOnline', () => {
  it('says the stall has no receiving account and offers to buy at the counter', () => {
    render(<StoreNotOnline />);

    expect(screen.getByRole('region', { name: 'Quán chưa nhận thanh toán online' })).toBeInTheDocument();
    expect(screen.getByText(/mua trực tiếp tại quầy/)).toBeInTheDocument();
  });

  it('says the stall is paused, and why, when it owes a customer a refund past its deadline', () => {
    const message = 'Quán đang chậm hoàn tiền cho khách nên tạm ngừng nhận đơn online.';
    render(<StoreNotOnline message={message} />);

    expect(screen.getByRole('region', { name: 'Quán tạm ngừng nhận đơn online' })).toBeInTheDocument();
    expect(screen.getByText(message)).toBeInTheDocument();
    expect(screen.queryByText(/mua trực tiếp tại quầy/)).not.toBeInTheDocument();
  });

  it('keeps the no-account wording when the server names another reason', () => {
    render(<StoreNotOnline message="Quán chưa mở cửa." />);

    expect(screen.getByRole('region', { name: 'Quán chưa nhận thanh toán online' })).toBeInTheDocument();
    expect(screen.getByText('Quán chưa mở cửa.')).toBeInTheDocument();
  });
});
