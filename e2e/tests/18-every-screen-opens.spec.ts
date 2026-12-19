import { expect, test, type Page } from '@playwright/test';

import { ACCOUNTS, E2E } from '../support/env';
import { signIn } from '../support/ui';

/**
 * Smoke: every screen a role reaches from its menus (the routes without an id in them; screens
 * behind an id are opened by the journeys) loads for that role without crashing, without a
 * "not found", without a failed section, without an uncaught script error and without the API
 * answering 5xx. A screen that sends its role elsewhere fails too, unless listed as a redirect.
 * Forms opened for one record (a complaint against a given decision) are left to the journeys.
 */

/** Text the app shows only when a screen or a section of it failed. */
const BROKEN = [
  'Đã xảy ra lỗi',
  'Không tìm thấy trang.',
  'Phần này gặp sự cố khi hiển thị',
  'Không tải được dữ liệu',
];

type Route = string | { path: string; landsOn: RegExp };

async function opensCleanly(page: Page, route: Route) {
  const path = typeof route === 'string' ? route : route.path;
  const landsOn =
    typeof route === 'string'
      ? new RegExp(`${path.replace(/[.?]/g, '\\$&')}(\\?|$)`)
      : route.landsOn;
  const problems: string[] = [];
  const onError = (error: Error) => problems.push(`script error: ${error.message}`);
  const onResponse = (response: { url(): string; status(): number }) => {
    if (response.url().startsWith(E2E.apiUrl) && response.status() >= 500)
      problems.push(`HTTP ${response.status()} ${response.url().replace(E2E.apiUrl, '')}`);
  };
  page.on('pageerror', onError);
  page.on('response', onResponse);
  try {
    await page.goto(path);
    await page.waitForLoadState('networkidle', { timeout: 8_000 }).catch(() => undefined);
    await expect.soft(page, `${path} stays put`).toHaveURL(landsOn);
    for (const text of BROKEN) {
      await expect.soft(page.getByText(text).first(), `${path}: "${text}"`).toBeHidden();
    }
    expect.soft(problems, path).toEqual([]);
  } finally {
    page.off('pageerror', onError);
    page.off('response', onResponse);
  }
}

async function openAll(page: Page, routes: Route[]) {
  for (const route of routes) {
    await test.step(typeof route === 'string' ? route : route.path, () =>
      opensCleanly(page, route),
    );
  }
}

const ACCOUNT_PAGES = [
  '/account',
  '/account/password',
  '/account/sessions',
  '/account/login-history',
];

test('every public page opens for a visitor', async ({ page }) => {
  test.slow();
  await openAll(page, [
    '/',
    '/auth/sign-in',
    '/auth/sign-in/otp',
    '/auth/register',
    '/auth/password/reset-request',
    '/legal/terms',
    '/legal/privacy',
    '/legal/data-policy',
    '/legal/slot-rules',
    '/legal/basis',
    '/customer/explore',
    '/customer/explore/search',
  ]);
});

test('every customer screen opens', async ({ page }) => {
  test.slow();
  await signIn(page, ACCOUNTS.customer);
  await openAll(page, [
    '/customer/explore',
    '/customer/explore/search',
    '/customer/explore/cart',
    '/customer/explore/report-content',
    '/customer/scan',
    '/customer/reports',
    '/customer/chat',
    '/customer/checkout',
    '/customer/account',
    '/customer/orders',
    '/orders',
    ...ACCOUNT_PAGES,
  ]);
});

test('every household screen opens', async ({ page }) => {
  test.setTimeout(400_000);
  await signIn(page, ACCOUNTS.vendorCoLan);
  await openAll(page, [
    '/vendor/home',
    '/vendor/onboarding',
    '/vendor/account',
    // An old bookmark: the assistant is shared by every role now.
    { path: '/vendor/assistant', landsOn: /\/assistant$/ },
    '/vendor/registrations',
    // BR-06: Cô Lan already holds a live registration, so the new-file wizard sends her back.
    { path: '/vendor/registrations/new/type', landsOn: /\/vendor\/registrations$/ },
    '/vendor/slots',
    '/vendor/slots/mine',
    '/vendor/slots/rental-applications',
    '/vendor/slots/slot-proposals/new',
    '/vendor/slots/contracts',
    '/vendor/slots/transfers',
    '/vendor/slots/revocations',
    '/vendor/finance',
    '/vendor/finance/invoices',
    '/vendor/finance/payments',
    '/vendor/finance/violations',
    '/vendor/finance/complaints',
    '/vendor/finance/payout-account',
    '/vendor/tax',
    '/vendor/tax/ledger',
    '/vendor/tax/filings',
    '/vendor/tax/estimate',
    '/vendor/tax/settings',
    '/vendor/tax/guide',
    '/vendor/chat',
    '/vendor/store',
    '/vendor/store/menu',
    '/vendor/store/food-safety',
    '/vendor/store/food-safety/new',
    '/vendor/store/orders',
    '/vendor/store/sales',
    '/vendor/store/counter',
    '/vendor/orders',
    '/vendor/orders/sales-summary',
    '/vendor/orders/scan',
    '/vendor/orders/refunds',
    ...ACCOUNT_PAGES,
  ]);
});

test('every ward screen opens', async ({ page }) => {
  test.setTimeout(400_000);
  await signIn(page, ACCOUNTS.wardHaiChau);
  await openAll(page, [
    '/ward/dashboard',
    '/ward/reports',
    '/ward/reports/debtors',
    '/ward/finance',
    '/ward/finance/payout-account',
    '/ward/finance/receipts',
    '/ward/penalties',
    '/ward/penalty-refunds',
    '/ward/complaints',
    '/ward/revocations',
    '/ward/revocations/new',
    '/ward/tax',
    '/ward/inbox',
    '/ward/inbox/reviews',
    '/ward/inbox/food-safety',
    '/ward/inbox/vendor-levels',
    '/ward/inbox/change-requests',
    '/ward/inbox/quality',
    '/ward/inbox/vendor-reports',
    '/ward/slots',
    '/ward/slots/editor',
    '/ward/patrol',
    '/ward/patrol/violations',
    '/ward/patrol/violations/new',
    '/ward/settings/pricing',
    '/ward/settings/penalties',
    ...ACCOUNT_PAGES,
  ]);
});

test('every platform screen opens', async ({ page }) => {
  test.slow();
  await signIn(page, ACCOUNTS.platformAdmin);
  await openAll(page, [
    '/platform/dashboard',
    '/platform/accounts',
    '/platform/officers',
    '/platform/refunds',
    '/platform/audit-logs',
    '/platform/categories',
    '/platform/moderation',
    '/platform/tax-policies',
    ...ACCOUNT_PAGES,
  ]);
});
