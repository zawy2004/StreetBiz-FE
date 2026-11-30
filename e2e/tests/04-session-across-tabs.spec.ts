import { expect, test } from '@playwright/test';

import { ACCOUNTS } from '../support/env';
import { signIn } from '../support/ui';

/**
 * Tabs of one browser share one session. Signing out in one tab must not leave another tab
 * looking signed in (its next action would fail with a confusing error), and the sign-in
 * page must say who is signed in instead of silently signing a second account over the first.
 */
test('signing out in one tab signs out the others, and the sign-in page names the account', async ({
  context,
}) => {
  const first = await context.newPage();
  await signIn(first, ACCOUNTS.vendorCoLan);
  await first.goto('/vendor/orders');

  const second = await context.newPage();
  await second.goto('/vendor/home');
  await expect(second).toHaveURL(/\/vendor\/home/);

  await test.step('the sign-in page says who is signed in', async () => {
    await second.goto('/auth/sign-in');
    await expect(second.getByText(/Trình duyệt này đang đăng nhập là Phạm Thị Lan/)).toBeVisible();
    await second.getByRole('button', { name: /^Vào trang/ }).click();
    await expect(second).toHaveURL(/\/vendor\//);
  });

  await test.step('sign out in the first tab; the second follows and says why', async () => {
    await first.goto('/vendor/account');
    await first.getByRole('button', { name: 'Đăng xuất' }).click();
    await first.getByRole('dialog').getByRole('button', { name: 'Đăng xuất' }).click();
    await expect(first).toHaveURL(/\/auth\/sign-in/);

    await expect(second).toHaveURL(/\/auth\/sign-in/);
    await expect(second.getByText('Bạn đã đăng xuất ở một tab khác.')).toBeVisible();
  });
});
