import { expect, test } from '@playwright/test';

import { enrollmentStatus, fileRegistration, registerVendor, signInApi } from '../support/api';
import { ACCOUNTS, WARD_HAI_CHAU } from '../support/env';
import { personAt, toast } from '../support/ui';

/**
 * Two reception officers of the same ward open the same file. One asks for more papers; the
 * other, whose page is now stale, tries to receive it. The server must refuse the second step,
 * and the stale page must then show the file as it really is instead of offering the button again.
 */
test('when two officers decide the same file, the second is refused and sees the outcome', async ({
  browser,
  request,
}) => {
  const vendor = await registerVendor(request, WARD_HAI_CHAU.id, 'Hộ Hai Cán Bộ E2E');
  const shopName = `Gánh chè E2E ${vendor.phone.slice(-4)}`;
  const registrationId = await fileRegistration(request, vendor, WARD_HAI_CHAU.id, shopName);
  const caseUrl = `/ward/inbox/registrations/${registrationId}`;

  // Bước 2: the reception desk checks the file's components; two desk officers open it at once.
  const first = await personAt(browser, ACCOUNTS.wardReception);
  const second = await personAt(browser, ACCOUNTS.wardReception);
  for (const officer of [first, second]) {
    await officer.page.goto(caseUrl);
    await expect(officer.page.getByRole('heading', { name: shopName, level: 1 })).toBeVisible();
    await expect(
      officer.page.getByRole('button', { name: 'Tiếp nhận hồ sơ', exact: true }),
    ).toBeVisible();
  }

  await test.step('the first officer finds the file incomplete and asks for more papers', async () => {
    await first.page.getByRole('button', { name: 'Hồ sơ chưa đủ', exact: true }).click();
    await first.page.getByRole('checkbox', { name: 'Giấy tờ pháp lý của cá nhân' }).check();
    await first.page
      .getByRole('textbox', { name: 'Ghi chú (không bắt buộc)' })
      .fill('Ảnh CCCD mặt sau bị mờ, chụp lại.');
    await first.page.getByRole('button', { name: 'Gửi yêu cầu bổ sung' }).click();
    await expect(toast(first.page, 'Đã yêu cầu bổ sung hồ sơ')).toBeVisible();
    const wardToken = await signInApi(request, ACCOUNTS.wardReception);
    expect(await enrollmentStatus(request, wardToken, registrationId)).toBe(
      'MORE_INFORMATION_REQUIRED',
    );
  });

  await test.step('the second officer, on the stale page, tries to receive it', async () => {
    await second.page.getByRole('button', { name: 'Tiếp nhận hồ sơ', exact: true }).click();

    await expect(
      toast(second.page, /đã được cán bộ khác xử lý hoặc thay đổi trạng thái/),
    ).toBeVisible();
    // The panel reloads the file: no button for a step already taken.
    await expect(
      second.page.getByRole('button', { name: 'Tiếp nhận hồ sơ', exact: true }),
    ).toHaveCount(0);
  });

  await test.step('the household sees the request for more papers, not a rejection', async () => {
    const owner = await personAt(browser, vendor.phone, {}, vendor.password);
    await owner.page.goto('/vendor/registrations');
    await expect(
      owner.page.getByRole('button', { name: new RegExp(`^${shopName}, Cần bổ sung`) }),
    ).toBeVisible();
    await owner.context.close();
  });

  await first.context.close();
  await second.context.close();
});
