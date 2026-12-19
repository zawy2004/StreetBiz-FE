import { expect, test, type Page } from '@playwright/test';

import { registerVendor } from '../support/api';
import { WARD_HAI_CHAU } from '../support/env';
import { latestOtp, otpsSentTo } from '../support/otp';

/**
 * AUTH-05/06 and SEC-05: five wrong passwords lock an account for 15 minutes, even against the
 * right one; the holder then resets the password with an SMS code and signs straight back in
 * with the new one, while the old one no longer works.
 */
test('a locked-out household resets its password by SMS and signs in again', async ({
  page,
  request,
}) => {
  test.slow();
  const vendor = await registerVendor(request, WARD_HAI_CHAU.id, 'Hộ Quên Mật Khẩu E2E');
  const newPassword = `N3w!${vendor.phone.slice(-4)}pass`;

  const tryPassword = async (p: Page, password: string) => {
    await p.goto('/auth/sign-in');
    await p.getByRole('textbox', { name: 'Số điện thoại' }).fill(vendor.phone);
    await p.getByRole('textbox', { name: 'Mật khẩu' }).fill(password);
    await p.getByRole('button', { name: 'Đăng nhập', exact: true }).click();
  };

  await test.step('five wrong passwords lock the account, even against the right one', async () => {
    for (let attempt = 1; attempt <= 5; attempt++) {
      await tryPassword(page, `Wrong!${attempt}pass`);
      await expect(page.getByText('Số điện thoại hoặc mật khẩu không đúng.')).toBeVisible();
    }
    await tryPassword(page, vendor.password);
    await expect(
      page.getByText(
        /Tài khoản tạm thời bị khoá do nhập sai mật khẩu nhiều lần\. Vui lòng thử lại sau \d+ phút/,
      ),
    ).toBeVisible();
    await expect(page).toHaveURL(/\/auth\/sign-in/);
  });

  await test.step('reset the password with the SMS code', async () => {
    await page.goto('/auth/sign-in');
    await page.getByRole('link', { name: 'Quên mật khẩu?' }).click();
    await expect(page).toHaveURL(/\/auth\/password\/reset-request/);
    const sent = otpsSentTo(vendor.phone).length;
    await page.getByRole('textbox', { name: 'Số điện thoại' }).fill(vendor.phone);
    await page.getByRole('button', { name: 'Gửi mã OTP' }).click();

    await expect(page).toHaveURL(/\/auth\/verify-phone/);
    await page.getByRole('textbox', { name: 'Số thứ 1' }).click();
    await page.keyboard.type(await latestOtp(vendor.phone, 10_000, sent));
    await page.getByRole('button', { name: 'Xác nhận', exact: true }).click();

    await expect(page).toHaveURL(/\/auth\/password\/reset$/);
    await page.getByRole('textbox', { name: 'Mật khẩu mới' }).fill(newPassword);
    await page.getByRole('textbox', { name: 'Nhập lại mật khẩu' }).fill(newPassword);
    await page.getByRole('button', { name: 'Xác nhận', exact: true }).click();
    await expect(page).toHaveURL(/\/auth\/sign-in/);
  });

  await test.step('the old password no longer works', async () => {
    await tryPassword(page, vendor.password);
    await expect(page.getByText('Số điện thoại hoặc mật khẩu không đúng.')).toBeVisible();
  });

  await test.step('the new password signs in at once, the lock lifted by the reset', async () => {
    await tryPassword(page, newPassword);
    await expect(page).toHaveURL(/\/vendor\//);
  });
});
