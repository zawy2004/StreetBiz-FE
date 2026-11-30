import { expect, type Browser, type BrowserContext, type Page } from '@playwright/test';

import { E2E } from './env';

/** Signs in through the sign-in page, as a person would. */
export async function signIn(page: Page, phone: string, password: string = E2E.demoPassword) {
  await page.goto('/auth/sign-in');
  await page.getByRole('textbox', { name: 'Số điện thoại' }).fill(phone);
  await page.getByRole('textbox', { name: 'Mật khẩu' }).fill(password);
  await page.getByRole('button', { name: 'Đăng nhập', exact: true }).click();
  await expect(page).not.toHaveURL(/\/auth\//);
}

/**
 * A separate browser (its own cookies and storage) signed in as someone: one per person in
 * a journey, so a vendor, an officer and a customer can act on the same record side by side.
 */
export async function personAt(
  browser: Browser,
  phone: string,
  options: Parameters<Browser['newContext']>[0] = {},
  password?: string,
): Promise<{ context: BrowserContext; page: Page }> {
  const context = await browser.newContext(options);
  const page = await context.newPage();
  await signIn(page, phone, password);
  return { context, page };
}

/** The toast/status line the app shows after an action. */
export const toast = (page: Page, text: string | RegExp) =>
  page.getByRole('status').filter({ hasText: text });
