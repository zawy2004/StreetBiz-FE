import { expect, test } from '@playwright/test';

import {
  approveRegistration,
  fileRegistration,
  registerVendor,
  signInApi,
  withdrawRegistration,
} from '../support/api';
import { ACCOUNTS, WARD_HAI_CHAU } from '../support/env';
import { latestMail, mailsTo } from '../support/mail';
import { signIn } from '../support/ui';

/**
 * "How does the household learn the outcome?" -- it proves an email address in its account, and
 * the ward's decision on its registration is mailed to it (written to the API log in CI, where
 * Email:Enabled is false and the Development API logs each mail instead of sending it).
 */
test('a household proves its email and receives the ward decision by mail', async ({
  page,
  request,
}) => {
  const vendor = await registerVendor(request, WARD_HAI_CHAU.id, 'Hộ Nhận Email E2E');
  let firstRegistrationId = 0;
  const address = `ho.${vendor.phone}@example.com`;
  await signIn(page, vendor.phone, vendor.password);

  await test.step('add an address and type back the code mailed to it', async () => {
    await page.goto('/vendor/account');
    const section = page.getByRole('region', { name: 'Email thông báo' });
    await section.getByRole('textbox', { name: 'Địa chỉ email' }).fill(address);
    await section.getByRole('button', { name: 'Gửi mã xác thực' }).click();
    await expect(section.getByText(address)).toBeVisible();

    const mail = await latestMail(address, /^Mã xác thực email StreetBiz: \d{6}/);
    const code = mail.subject.match(/(\d{6})$/)![1]!;
    await section.getByRole('textbox', { name: 'Số thứ 1' }).click();
    await page.keyboard.type(code);
    await section.getByRole('button', { name: 'Xác nhận email' }).click();

    await expect(section.getByText('Đã xác thực')).toBeVisible();
    await expect(section.getByRole('switch', { name: 'Nhận thông báo qua email' })).toHaveAttribute(
      'aria-checked',
      'true',
    );
  });

  await test.step('the ward approves the registration; the outcome is mailed', async () => {
    const shopName = `Bánh căn E2E ${vendor.phone.slice(-4)}`;
    firstRegistrationId = await fileRegistration(request, vendor, WARD_HAI_CHAU.id, shopName);
    const registrationId = firstRegistrationId;
    await approveRegistration(
      request,
      await signInApi(request, ACCOUNTS.wardHaiChau),
      registrationId,
    );

    const code = `HKD-${String(registrationId).padStart(4, '0')}`;
    const mail = await latestMail(address, new RegExp(`^Hồ sơ ${code} đã được phường duyệt`));
    expect(mail.line).toContain(shopName);
    expect(mail.line).toContain('/vendor/slots'); // the next step: choose a slot
  });

  await test.step('with email switched off, the next decision is not mailed', async () => {
    const section = page.getByRole('region', { name: 'Email thông báo' });
    const toggle = section.getByRole('switch', { name: 'Nhận thông báo qua email' });
    await toggle.click();
    await expect(toggle).toHaveAttribute('aria-checked', 'false');

    // HKD-03: one live file per account, so the household withdraws the approved one (no rental
    // contract yet) and files again; that second file is approved too.
    const before = mailsTo(address).length;
    await withdrawRegistration(request, vendor, firstRegistrationId);
    const registrationId = await fileRegistration(
      request,
      vendor,
      WARD_HAI_CHAU.id,
      `Xe chè E2E ${vendor.phone.slice(-4)}`,
    );
    await approveRegistration(
      request,
      await signInApi(request, ACCOUNTS.wardHaiChau),
      registrationId,
    );
    // The dispatcher mails within a second of the commit; give it three.
    await page.waitForTimeout(3_000);
    expect(mailsTo(address)).toHaveLength(before);
  });
});
