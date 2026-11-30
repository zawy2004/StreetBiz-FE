import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { ApiError } from '@/core/api/problem';
import { accountEmailApi, type AccountEmail } from '@/core/api/account-email-api';
import { EmailNotificationsCard } from '@/features/account-management/components/EmailNotificationsCard';

const state = (over: Partial<AccountEmail> = {}): AccountEmail => ({
  email: null,
  verified: false,
  pendingEmail: null,
  codeExpiresAtUtc: null,
  notificationsEnabled: false,
  ...over,
});

function mount() {
  render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <EmailNotificationsCard />
    </QueryClientProvider>,
  );
}

function typeCode(code: string) {
  const boxes = within(screen.getByRole('group', { name: 'Mã xác thực 6 số' })).getAllByRole(
    'textbox',
  );
  code.split('').forEach((digit, i) => fireEvent.change(boxes[i]!, { target: { value: digit } }));
}

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('email for notifications', () => {
  it('sends a code to the typed address, then keeps it once the code comes back', async () => {
    vi.spyOn(accountEmailApi, 'get').mockResolvedValue(state());
    const request = vi
      .spyOn(accountEmailApi, 'requestCode')
      .mockResolvedValue(
        state({ pendingEmail: 'chuho@gmail.com', codeExpiresAtUtc: '2026-11-30T04:10:00Z' }),
      );
    const verify = vi
      .spyOn(accountEmailApi, 'verify')
      .mockResolvedValue(
        state({ email: 'chuho@gmail.com', verified: true, notificationsEnabled: true }),
      );
    mount();

    fireEvent.change(await screen.findByLabelText('Địa chỉ email'), {
      target: { value: '  ChuHo@Gmail.com ' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Gửi mã xác thực' }));

    expect(await screen.findByText('chuho@gmail.com')).toBeInTheDocument();
    expect(request).toHaveBeenCalledWith('chuho@gmail.com');

    typeCode('482913');
    fireEvent.click(screen.getByRole('button', { name: 'Xác nhận email' }));

    expect(await screen.findByText('Đã xác thực')).toBeInTheDocument();
    expect(verify).toHaveBeenCalledWith('482913');
    expect(screen.getByRole('switch', { name: 'Nhận thông báo qua email' })).toHaveAttribute(
      'aria-checked',
      'true',
    );
  });

  it('refuses an address that cannot be one, without calling the server', async () => {
    vi.spyOn(accountEmailApi, 'get').mockResolvedValue(state());
    const request = vi.spyOn(accountEmailApi, 'requestCode');
    mount();

    fireEvent.change(await screen.findByLabelText('Địa chỉ email'), {
      target: { value: 'chuho@gmail' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Gửi mã xác thực' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Email không hợp lệ.');
    expect(request).not.toHaveBeenCalled();
  });

  it('says how long to wait when a new code is asked for too soon', async () => {
    vi.spyOn(accountEmailApi, 'get').mockResolvedValue(
      state({ pendingEmail: 'chuho@gmail.com', codeExpiresAtUtc: '2026-11-30T04:10:00Z' }),
    );
    vi.spyOn(accountEmailApi, 'requestCode').mockRejectedValue(
      new ApiError('otp_cooldown', 429, 'Vui lòng chờ trước khi yêu cầu gửi mã mới.', {}, 45),
    );
    mount();

    fireEvent.click(await screen.findByRole('button', { name: 'Gửi lại mã' }));

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Vui lòng chờ');
    expect(alert).toHaveTextContent('45 giây');
  });

  it('turns the mails off and removes the address', async () => {
    vi.spyOn(accountEmailApi, 'get').mockResolvedValue(
      state({ email: 'chuho@gmail.com', verified: true, notificationsEnabled: true }),
    );
    const toggle = vi
      .spyOn(accountEmailApi, 'setNotifications')
      .mockResolvedValue(
        state({ email: 'chuho@gmail.com', verified: true, notificationsEnabled: false }),
      );
    const remove = vi.spyOn(accountEmailApi, 'remove').mockResolvedValue(state());
    mount();

    const toggleSwitch = await screen.findByRole('switch', { name: 'Nhận thông báo qua email' });
    fireEvent.click(toggleSwitch);
    await waitFor(() => expect(toggleSwitch).toHaveAttribute('aria-checked', 'false'));
    expect(toggle).toHaveBeenCalledWith(false);

    fireEvent.click(screen.getByRole('button', { name: 'Gỡ email' }));
    expect(await screen.findByLabelText('Địa chỉ email')).toBeInTheDocument();
    expect(remove).toHaveBeenCalled();
  });

  it('changing a verified address keeps the old one until the new one is proven', async () => {
    vi.spyOn(accountEmailApi, 'get').mockResolvedValue(
      state({ email: 'cu@gmail.com', verified: true, notificationsEnabled: true }),
    );
    mount();

    fireEvent.click(await screen.findByRole('button', { name: 'Đổi email' }));

    expect(screen.getByLabelText('Địa chỉ email')).toHaveValue('');
    expect(
      screen.getByText(/vẫn nhận thông báo cho tới khi địa chỉ mới được xác thực/),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Huỷ' }));
    expect(screen.getByText('Đã xác thực')).toBeInTheDocument();
  });
});
