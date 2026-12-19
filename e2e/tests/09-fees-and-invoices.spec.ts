import { expect, test, type Page } from '@playwright/test';

import { approvedHousehold, rentSlot } from '../support/api';
import { ACCOUNTS, WARD_HAI_CHAU } from '../support/env';
import { personAt } from '../support/ui';

/**
 * The fee schedule of a three-month contract, end to end: the household pays the first instalment
 * and, early, the second through the sandbox wallet; each payment issues an invoice (listed, with
 * a PDF). The ward's contract page shows both collected, and the ward records the third paid in
 * cash at the desk, after which the household's schedule reads 3/3 with three invoices.
 */
test('a household pays its instalments online, the ward records the last in cash', async ({
  browser,
  request,
}) => {
  test.slow(); // a household of its own, approved and on a slot, before the journey starts
  const { vendor, registrationId, shopName } = await approvedHousehold(
    request,
    WARD_HAI_CHAU.id,
    'Hộ Nộp Phí E2E',
    (phone) => `Cơm gà E2E ${phone.slice(-4)}`,
  );
  const { slotCode, contractId } = await rentSlot(
    request,
    vendor,
    registrationId,
    WARD_HAI_CHAU.id,
  );

  const household = await personAt(browser, vendor.phone, {}, vendor.password);
  const me = household.page;
  const invoices: string[] = [];

  const payInstalment = async (page: Page, n: number) => {
    await page.goto('/vendor/finance');
    await page.getByRole('button', { name: new RegExp(`^Ô ${slotCode} Kỳ ${n}/3`) }).click();
    await expect(page.getByRole('heading', { name: 'Thanh toán phí thuê ô' })).toBeVisible();
    await expect(page.getByRole('region', { name: 'Khoản phí cần thanh toán' })).toContainText(
      `Kỳ ${n}/3`,
    );
    // ZaloPay: the sandbox answers in-app (a MoMo test key, if configured, leaves for MoMo's page).
    await page.getByRole('radio', { name: /ZaloPay/ }).check();
    await page.getByRole('button', { name: /^Thanh toán qua/ }).click();
    await expect(page.getByRole('heading', { name: 'Đã thanh toán' })).toBeVisible();
    const receipt = page.getByRole('article', { name: 'Thanh toán thành công' });
    await expect(receipt).toContainText(`Kỳ ${n}/3`);
    const invoiceNo = (await receipt.getByText(/^HD-\d{4}-\d+$/).innerText()).trim();
    invoices.push(invoiceNo);
  };

  await test.step('pay the first instalment, then the second ahead of its due date', async () => {
    await payInstalment(me, 1);
    await payInstalment(me, 2);
    expect(new Set(invoices).size, 'one invoice number per payment').toBe(2);
  });

  await test.step('both invoices are listed and the PDF downloads', async () => {
    await me.goto('/vendor/finance/invoices');
    for (const invoiceNo of invoices) {
      await expect(me.getByRole('button', { name: new RegExp(`^${invoiceNo} `) })).toBeVisible();
    }
    await me.getByRole('button', { name: new RegExp(`^${invoices[0]} `) }).click();
    await expect(me.getByText(invoices[0]!).first()).toBeVisible();
    const download = me.waitForEvent('download');
    await me
      .getByRole('button', { name: /Tải PDF|Tải hoá đơn/ })
      .first()
      .click();
    expect((await download).suggestedFilename()).toMatch(/\.pdf$/i);
  });

  await test.step('the schedule reads 2/3 paid, the third still to pay', async () => {
    await me.goto(`/vendor/finance/contracts/${contractId}`);
    await expect(me.getByText('Đã nộp 2/3 kỳ')).toBeVisible();
    const third = me.getByRole('list', { name: 'Các kỳ phí' }).getByRole('listitem').nth(2);
    await expect(third).toContainText('Kỳ 3/3');
    await expect(third.getByRole('button', { name: 'Thanh toán' })).toBeVisible();
  });

  await test.step('the ward sees both collected and records the third paid in cash', async () => {
    const ward = await personAt(browser, ACCOUNTS.wardHaiChau);
    await ward.page.goto(`/ward/finance/${contractId}`);
    const summary = ward.page.getByRole('region', { name: 'Tình hình thu phí của hợp đồng' });
    await expect(summary.getByRole('heading', { name: shopName })).toBeVisible();
    await expect(summary).toContainText('Quá hạn0 đ');

    const rows = ward.page.getByRole('listitem').filter({ hasText: /^.*Kỳ \d/ });
    await expect(rows.filter({ hasText: 'Kỳ 1' })).toContainText('ĐÃ NỘP');
    await expect(rows.filter({ hasText: 'Kỳ 2' })).toContainText('ĐÃ NỘP');
    const third = rows.filter({ hasText: 'Kỳ 3' });
    await third.getByRole('button', { name: 'Ghi nhận đã thu' }).click();
    const cash = third.getByRole('group', { name: 'Ghi nhận khoản đã thu ngoài hệ thống' });
    const confirm = cash.getByRole('button', { name: 'Ghi nhận & phát hành hoá đơn' });
    await expect(confirm).toBeDisabled(); // not without the desk receipt number
    await cash
      .getByRole('textbox', { name: 'Số biên lai / mã giao dịch *' })
      .fill(`BL-E2E-${String(Date.now()).slice(-6)}`);
    await confirm.click();
    await expect(third).toContainText('ĐÃ NỘP');
    await expect(summary).toContainText('Chưa đến hạn0 đ');
    await ward.context.close();
  });

  await test.step('the household sees all three paid, with a third invoice', async () => {
    await me.goto(`/vendor/finance/contracts/${contractId}`);
    await expect(me.getByText('Đã nộp 3/3 kỳ')).toBeVisible();
    await me.goto('/vendor/finance/invoices');
    await expect(me.getByRole('button', { name: /^HD-\d{4}-\d+ .*Kỳ 3\/3/ })).toBeVisible();
  });

  await household.context.close();
});
