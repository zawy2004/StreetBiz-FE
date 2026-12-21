import { expect, test } from '@playwright/test';

import { approvedHousehold } from '../support/api';
import { WARD_HAI_CHAU } from '../support/env';
import { personAt } from '../support/ui';

/**
 * A newly registered household keeps its revenue book: nothing is overdue on day one; a direct sale
 * that takes the year over the 1 billion đ threshold moves it to group 2 and the estimate applies
 * the food-service rates (VAT 3% on all revenue, PIT 1.5% on the part above the threshold); voiding
 * the entry puts it back under the threshold.
 */
test('a household records a sale over the tax threshold, sees the estimate, and voids it', async ({
  browser,
  request,
}) => {
  test.slow(); // a household of its own, approved, before the journey starts
  const { vendor } = await approvedHousehold(
    request,
    WARD_HAI_CHAU.id,
    'Hộ Thuế E2E',
    (phone) => `Bún thuế E2E ${phone.slice(-4)}`,
  );
  const me = (await personAt(browser, vendor.phone, {}, vendor.password)).page;
  /** The year-to-date line: "Doanh thu năm 2026 đến nay · 0 đ · NHÓM 1 · DƯỚI NGƯỠNG". */
  const yearToDate = (amount: string, group: string) =>
    expect(me.getByRole('main')).toContainText(
      new RegExp(`đến nay\\s*${amount.replaceAll('.', '\\.')} đ\\s*${group}`),
    );

  await test.step('a household registered today has nothing overdue', async () => {
    await me.goto('/vendor/tax');
    await expect(me.getByRole('heading', { name: 'Thuế & doanh thu', level: 1 })).toBeVisible();
    await yearToDate('0', 'NHÓM 1\\s*DƯỚI NGƯỠNG');
    await expect(me.getByRole('region', { name: 'Việc thuế đã quá hạn' })).toHaveCount(0);
  });

  await test.step('it records a 1.2 billion đ direct sale in the revenue book', async () => {
    await me.goto('/vendor/tax/ledger');
    await me.getByRole('button', { name: 'Ghi doanh thu', exact: true }).click();
    const form = me.getByRole('dialog', { name: 'Ghi doanh thu bán trực tiếp' });
    await form.getByRole('textbox', { name: 'Số tiền (đồng)' }).fill('1200000000');
    await form.getByRole('radio', { name: 'Chuyển khoản' }).click();
    await form
      .getByRole('textbox', { name: 'Ghi chú (không bắt buộc)' })
      .fill('Hợp đồng suất ăn E2E');
    await form.getByRole('button', { name: 'Ghi vào sổ' }).click();
    await expect(me.getByRole('button', { name: 'Huỷ khoản 1.200.000.000 đ' })).toBeVisible();
  });

  await test.step('the year is now over the threshold, in group 2', async () => {
    await me.goto('/vendor/tax');
    await yearToDate('1.200.000.000', 'NHÓM 2\\s*ĐÃ VƯỢT NGƯỠNG');
    await expect(
      me.getByText('Đã vượt ngưỡng 1.000.000.000 đ khoảng 200.000.000 đ.'),
    ).toBeVisible();
  });

  await test.step('the estimate applies VAT 3% and PIT 1.5% above the threshold', async () => {
    await me.goto('/vendor/tax/estimate');
    const main = me.getByRole('main');
    await expect(main).toContainText(/Doanh thu tính thuế\s*1\.200\.000\.000 đ/);
    await expect(main).toContainText(/Thuế GTGT \(3%\).*36\.000\.000 đ/);
    await expect(main).toContainText(/Thuế TNCN \(1,5%\).*3\.000\.000 đ/);
    await expect(main).toContainText(/Tổng thuế tham khảo.*39\.000\.000 đ/);
  });

  await test.step('voiding the entry puts the household back under the threshold', async () => {
    await me.goto('/vendor/tax/ledger');
    await me.getByRole('button', { name: 'Huỷ khoản 1.200.000.000 đ' }).click();
    await me
      .getByRole('dialog', { name: 'Huỷ khoản doanh thu này?' })
      .getByRole('button', { name: 'Huỷ khoản này' })
      .click();
    await expect(me.getByRole('button', { name: 'Huỷ khoản 1.200.000.000 đ' })).toHaveCount(0);

    await me.goto('/vendor/tax');
    await yearToDate('0', 'NHÓM 1\\s*DƯỚI NGƯỠNG');
  });
});
