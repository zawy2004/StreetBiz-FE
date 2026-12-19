import { expect, test } from '@playwright/test';

import { registerVendor, signInApi } from '../support/api';
import { ACCOUNTS, E2E, WARD_HAI_CHAU } from '../support/env';
import { signIn } from '../support/ui';

/**
 * Role boundaries (role-permission-matrix.md). The web app sends a visitor to sign in and a
 * signed-in person back to their own home from another role's screens; the API, which is the
 * real gate, answers 401 without a token and 403 for the wrong role; and one household cannot
 * read another household's contract by its id.
 */

const HOME = {
  customer: /\/customer\/explore$/,
  vendor: /\/vendor\/home$/,
  ward: /\/ward\/dashboard$/,
  admin: /\/platform\/dashboard$/,
} as const;
type Role = keyof typeof HOME;
const PHONE: Record<Role, string> = {
  customer: ACCOUNTS.customer,
  vendor: ACCOUNTS.vendorCoLan,
  ward: ACCOUNTS.wardHaiChau,
  admin: ACCOUNTS.platformAdmin,
};

/** One screen of each role's area. */
const SCREEN: Record<Role, string> = {
  customer: '/customer/orders',
  vendor: '/vendor/finance',
  ward: '/ward/inbox',
  admin: '/platform/accounts',
};

test('a visitor is sent to sign in from every signed-in area', async ({ page }) => {
  for (const path of [
    ...Object.values(SCREEN).filter((p) => p !== SCREEN.customer),
    '/orders',
    '/account',
  ]) {
    await test.step(path, async () => {
      await page.goto(path);
      await expect(page).toHaveURL(/\/auth\/sign-in$/);
    });
  }
  // The marketplace stays open to browse.
  await page.goto('/customer/explore');
  await expect(page).toHaveURL(HOME.customer);
});

for (const role of Object.keys(HOME) as Role[]) {
  test(`the ${role} is sent home from the other roles' screens`, async ({ page }) => {
    await signIn(page, PHONE[role]);
    for (const other of (Object.keys(SCREEN) as Role[]).filter((r) => r !== role)) {
      await test.step(SCREEN[other], async () => {
        await page.goto(SCREEN[other]);
        await expect(page).toHaveURL(HOME[role]);
      });
    }
    await page.goto(SCREEN[role]);
    await expect(page).toHaveURL(new RegExp(`${SCREEN[role]}$`));
  });
}

test('the API refuses a request from the wrong role', async ({ request }) => {
  const tokens = Object.fromEntries(
    await Promise.all(
      (Object.keys(PHONE) as Role[]).map(
        async (r) => [r, await signInApi(request, PHONE[r])] as const,
      ),
    ),
  ) as Record<Role, string>;
  /** An endpoint each role reads on its home screen. */
  const OWN: Record<Role, string> = {
    customer: '/orders',
    vendor: '/vendor/tax/overview',
    ward: '/ward/tax/dashboard',
    admin: '/platform/accounts',
  };
  for (const [owner, path] of Object.entries(OWN) as Array<[Role, string]>) {
    await test.step(path, async () => {
      const url = `${E2E.apiUrl}/api${path}`;
      expect((await request.get(url)).status(), 'without a token').toBe(401);
      for (const role of Object.keys(tokens) as Role[]) {
        const status = (
          await request.get(url, { headers: { Authorization: `Bearer ${tokens[role]}` } })
        ).status();
        expect(status, `${role}`).toBe(role === owner ? 200 : 403);
      }
    });
  }
});

test("a household cannot read another household's contract", async ({ request }) => {
  const coLan = await signInApi(request, ACCOUNTS.vendorCoLan);
  const contracts = (await (
    await request.get(`${E2E.apiUrl}/api/vendor/rental-contracts`, {
      headers: { Authorization: `Bearer ${coLan}` },
    })
  ).json()) as Array<{ contractId: number }>;
  expect(contracts.length, "Cô Lan's contracts").toBeGreaterThan(0);
  const contractId = contracts[0]!.contractId;

  const other = await registerVendor(request, WARD_HAI_CHAU.id, 'Hộ Tò Mò E2E');
  for (const path of [
    `/vendor/rental-contracts/${contractId}`,
    `/vendor/rental-contracts/${contractId}/permit`,
  ]) {
    const status = (
      await request.get(`${E2E.apiUrl}/api${path}`, {
        headers: { Authorization: `Bearer ${other.token}` },
      })
    ).status();
    expect([403, 404], path).toContain(status);
  }
});
