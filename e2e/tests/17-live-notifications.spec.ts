import { expect, test, type Page } from '@playwright/test';

import { approvedHousehold, rentSlot } from '../support/api';
import { WARD_HAI_CHAU } from '../support/env';
import { personAt } from '../support/ui';

/** The unread count the header bell announces ("Thông báo, 6 chưa đọc"). */
async function unread(page: Page) {
  const name = (await page
    .getByRole('button', { name: /^Thông báo, \d+ chưa đọc$/ })
    .getAttribute('aria-label'))!;
  return Number(/(\d+) chưa đọc/.exec(name)![1]);
}

/**
 * A household keeps its home page open while the ward approves its slot application elsewhere:
 * the bell counts the news without a reload (its badge polls every 30 s), the newest notice names
 * the slot, and opening it marks it read.
 */
test('the ward’s decision reaches an open page through the bell without a reload', async ({
  browser,
  request,
}) => {
  test.slow(); // a household of its own before the journey starts
  const { vendor, registrationId } = await approvedHousehold(
    request,
    WARD_HAI_CHAU.id,
    'Hộ Thông Báo E2E',
    (phone) => `Chè báo E2E ${phone.slice(-4)}`,
  );
  const me = (await personAt(browser, vendor.phone, {}, vendor.password)).page;
  await me.goto('/vendor/home');
  const bell = me.getByRole('button', { name: /^Thông báo, \d+ chưa đọc$/ });
  await expect(bell).toBeVisible();
  const before = await unread(me);

  let slotCode = '';
  await test.step('the ward approves its application while the page stays open', async () => {
    // The application and the ward's decision both go through the API: what is under test is
    // that the open page hears about it.
    ({ slotCode } = await rentSlot(request, vendor, registrationId, WARD_HAI_CHAU.id));
    // The badge asks the server every 30 s (useNotificationUnreadCount): no reload needed.
    await expect.poll(() => unread(me), { timeout: 45_000 }).toBeGreaterThan(before);
  });

  await test.step('the newest notice names the slot, and opening it marks it read', async () => {
    const count = await unread(me);
    await bell.click();
    const panel = me.getByRole('dialog', { name: 'Thông báo' });
    const newest = panel
      .getByRole('region', { name: 'Mới' })
      .getByRole('button', { name: new RegExp(`^Chưa đọc\\..*${slotCode}`) })
      .first();
    await expect(newest).toBeVisible();
    await newest.click();
    await expect.poll(() => unread(me)).toBe(count - 1);
  });
});
