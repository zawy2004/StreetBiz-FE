import { expect, test, type Page } from '@playwright/test';

import { ACCOUNTS } from '../support/env';
import { signIn } from '../support/ui';

/**
 * The app shell never slides. Its wrappers clip their overflow (the screens scroll inside), so
 * scrollIntoView or focus on anything in a screen cannot scroll them: before, the slot proposal
 * page opened ~100 px to the left with the sidebar cut off, because the zone chips' screen-reader
 * labels made the shell 2 149 px wide and the slot tabs then centred "Đề xuất ô mới" in it.
 */
const shellShift = (page: Page) =>
  page.evaluate(() => {
    const shell = document.querySelector<HTMLElement>('[data-surface]')!;
    const boxes = [shell, shell.querySelector<HTMLElement>(':scope > div.flex-col'), document.getElementById('main-content')]
      .filter((box): box is HTMLElement => box != null);
    // Bring every control into view, as the screens' own scroll and focus calls do.
    let worst = 0;
    for (const el of document.querySelectorAll<HTMLElement>('#main-content button, #main-content a, #main-content h1, #main-content h2')) {
      el.scrollIntoView({ block: 'center', inline: 'center' });
      worst = Math.max(worst, window.scrollX, window.scrollY, ...boxes.map((b) => Math.max(b.scrollLeft, b.scrollTop)));
    }
    return worst;
  });

test('switching slot tabs and bringing controls into view never slides the shell', async ({ page }) => {
  test.slow();
  await page.setViewportSize({ width: 1915, height: 919 });
  await signIn(page, ACCOUNTS.vendorCoLan);

  await page.goto('/vendor/slots/contracts');
  for (const tab of ['Đề xuất ô mới', 'Chuyển nhượng ô', 'Đề xuất ô mới']) {
    await page.getByRole('link', { name: tab }).first().click();
    await expect(page.getByRole('link', { name: tab }).first()).toHaveAttribute('aria-current', 'page');
  }
  await expect(page.getByText('Đang tải danh sách khu vực…')).toHaveCount(0);
  expect(await shellShift(page)).toBe(0);

  await page.goto('/vendor/store');
  await expect(page.getByRole('main')).toBeVisible();
  await page.waitForLoadState('networkidle');
  expect(await shellShift(page)).toBe(0);
});
