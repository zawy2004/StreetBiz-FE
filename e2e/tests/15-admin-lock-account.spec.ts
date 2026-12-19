import { expect, test } from '@playwright/test';

import { registerVendor } from '../support/api';
import { ACCOUNTS, WARD_HAI_CHAU } from '../support/env';
import { personAt } from '../support/ui';

const REASON = 'Đăng tin quảng cáo sai sự thật nhiều lần (E2E).';

/**
 * The platform administrator locks a household's account: the person is signed out of the device
 * they are using and cannot sign back in, the action is in the audit log, and unlocking lets them
 * in again.
 */
test('an administrator locks and unlocks an account, and the audit log records it', async ({
  browser,
  request,
}) => {
  test.slow(); // three people and a sign-in attempt in between
  const vendor = await registerVendor(request, WARD_HAI_CHAU.id, 'Hộ Khoá E2E');
  const household = (await personAt(browser, vendor.phone, {}, vendor.password)).page;
  const admin = (await personAt(browser, ACCOUNTS.platformAdmin)).page;

  const row = admin.getByRole('row').filter({ hasText: 'Hộ Khoá E2E' });
  await test.step('the administrator finds the account and locks it with a reason', async () => {
    await admin.goto('/platform/accounts');
    await admin
      .getByRole('textbox', { name: 'Tìm theo tên hoặc số điện thoại' })
      .fill(vendor.phone);
    await expect(row).toHaveCount(1);
    await expect(row).toContainText('HOẠT ĐỘNG');
    await row.getByRole('button', { name: 'Khoá tài khoản' }).click();
    const dialog = admin.getByRole('dialog', { name: 'Khoá tài khoản Hộ Khoá E2E?' });
    await dialog.getByRole('textbox', { name: 'Lý do khoá (bắt buộc)' }).fill(REASON);
    await dialog.getByRole('button', { name: 'Khoá tài khoản' }).click();
    await expect(row).toContainText('ĐÃ KHOÁ');
  });

  await test.step('the household is signed out and cannot sign back in', async () => {
    await household.goto('/vendor/home');
    await expect(household).toHaveURL(/\/auth\/sign-in/);
    await household.getByRole('textbox', { name: 'Số điện thoại' }).fill(vendor.phone.slice(1));
    await household.getByRole('textbox', { name: 'Mật khẩu' }).fill(vendor.password);
    await household.getByRole('button', { name: 'Đăng nhập', exact: true }).click();
    await expect(
      household.getByText('Tài khoản đã bị tạm khoá. Vui lòng liên hệ hỗ trợ.'),
    ).toBeVisible();
    await expect(household).toHaveURL(/\/auth\/sign-in/);
  });

  await test.step('the audit log shows who locked the account', async () => {
    await admin.goto('/platform/audit-logs');
    const entries = admin.getByRole('list', { name: 'Nhật ký thao tác' });
    await expect(entries.getByRole('listitem').first()).toContainText(/Khoá tài khoản/i);
    await expect(entries.getByRole('listitem').first()).toContainText('Trần Quản Trị');
  });

  await test.step('unlocked, the household signs in again', async () => {
    await admin.goto('/platform/accounts');
    await admin
      .getByRole('textbox', { name: 'Tìm theo tên hoặc số điện thoại' })
      .fill(vendor.phone);
    await expect(row).toHaveCount(1);
    await row.getByRole('button', { name: /^Mở khoá/ }).click();
    const dialog = admin.getByRole('dialog');
    if (await dialog.isVisible()) await dialog.getByRole('button', { name: /^Mở khoá/ }).click();
    await expect(row).toContainText('HOẠT ĐỘNG');

    await household.getByRole('button', { name: 'Đăng nhập', exact: true }).click();
    await expect(household).not.toHaveURL(/\/auth\//);
  });
});
