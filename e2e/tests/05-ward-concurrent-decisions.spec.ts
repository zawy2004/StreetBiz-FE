import { expect, test } from '@playwright/test';

import { enrollmentStatus, fileRegistration, registerVendor, signInApi } from '../support/api';
import { ACCOUNTS, WARD_HAI_CHAU } from '../support/env';
import { personAt, toast } from '../support/ui';

/**
 * Two officers of the same ward open the same file. One decides; the other, whose page is now
 * stale, decides differently. The server must refuse the second decision, and the stale page
 * must then show the file as it really is instead of offering the same buttons again.
 */
test('when two officers decide the same file, the second is refused and sees the outcome', async ({
  browser,
  request,
}) => {
  const vendor = await registerVendor(request, WARD_HAI_CHAU.id, 'Hộ Hai Cán Bộ E2E');
  const shopName = `Gánh chè E2E ${vendor.phone.slice(-4)}`;
  const registrationId = await fileRegistration(request, vendor, WARD_HAI_CHAU.id, shopName);
  const caseUrl = `/ward/inbox/registrations/${registrationId}`;

  const first = await personAt(browser, ACCOUNTS.wardHaiChau);
  const second = await personAt(browser, ACCOUNTS.wardHaiChau);
  for (const officer of [first, second]) {
    await officer.page.goto(caseUrl);
    await expect(officer.page.getByRole('heading', { name: shopName, level: 1 })).toBeVisible();
  }

  await test.step('the first officer asks for more papers', async () => {
    await first.page
      .getByRole('textbox', { name: /Ghi chú phản hồi/ })
      .fill('Ảnh CCCD mặt sau bị mờ, chụp lại.');
    await first.page.getByRole('button', { name: 'Yêu cầu bổ sung' }).click();
    // Decided: the page goes back to where the officer came from, and the server has it.
    await expect(first.page).not.toHaveURL(new RegExp(`${caseUrl}$`));
    const wardToken = await signInApi(request, ACCOUNTS.wardHaiChau);
    expect(await enrollmentStatus(request, wardToken, registrationId)).toBe(
      'MORE_INFORMATION_REQUIRED',
    );
  });

  await test.step('the second officer, on the stale page, tries to reject', async () => {
    await expect(second.page.getByText('ĐÃ NỘP', { exact: true })).toBeVisible(); // still stale
    await second.page
      .getByRole('textbox', { name: /Ghi chú phản hồi/ })
      .fill('Không đủ điều kiện.');
    await second.page.getByRole('button', { name: 'Từ chối' }).click();

    await expect(toast(second.page, /đã được xử lý hoặc thay đổi trạng thái/)).toBeVisible();
    // The page reloads the file: the real status, and no buttons for a decision already made.
    await expect(second.page.getByText('Hồ sơ không còn chờ quyết định')).toBeVisible();
    await expect(second.page.getByText('CẦN BỔ SUNG', { exact: true }).first()).toBeVisible();
    await expect(second.page.getByRole('button', { name: 'Từ chối' })).toHaveCount(0);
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
