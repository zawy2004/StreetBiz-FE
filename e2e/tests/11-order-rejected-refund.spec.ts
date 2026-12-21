import { expect, test } from '@playwright/test';

import { emptyCart } from '../support/api';
import { ACCOUNTS, NEAR_STOREFRONT_1 } from '../support/env';
import { personAt } from '../support/ui';

/**
 * A cart of several dishes adds up, is paid in the sandbox, and the stall refuses the order (out of
 * ingredients). The customer sees the refusal live and the money goes back: a refund opens for the
 * whole amount, on the stall's refund list too.
 */
test('a paid multi-dish order the stall refuses is refunded in full', async ({
  browser,
  request,
}) => {
  await emptyCart(request, ACCOUNTS.customer);
  const stall = await personAt(browser, ACCOUNTS.vendorCoLan);
  const customer = await personAt(browser, ACCOUNTS.customer, {
    geolocation: NEAR_STOREFRONT_1,
    permissions: ['geolocation'],
  });
  const me = customer.page;
  const orders = stall.page;
  await orders.goto('/vendor/orders');
  await expect(orders.getByRole('status').filter({ hasText: 'Trực tiếp' })).toBeVisible();

  const addToCart = async (dish: RegExp, quantity: number) => {
    await me.goto('/customer/explore/stores/1');
    await me.getByRole('button', { name: dish }).click();
    for (let i = 1; i < quantity; i += 1) {
      await me.getByRole('button', { name: 'Tăng số lượng' }).click();
    }
    const added = me.waitForResponse(
      (r) => r.url().endsWith('/api/cart/items') && r.request().method() === 'POST',
    );
    await me.getByRole('button', { name: /^Thêm vào giỏ/ }).click();
    expect((await added).ok()).toBe(true);
  };

  let orderCode = '';
  await test.step('two grilled-pork bánh mì and a soy milk add up to 60.000 đ', async () => {
    await addToCart(/^Bánh mì thịt nướng/, 2);
    await addToCart(/^Sữa đậu nành/, 1);
    await me.goto('/customer/explore/cart');
    const items = me.getByRole('region', { name: 'Các món trong giỏ' }).getByRole('listitem');
    await expect(items).toHaveCount(2);
    await expect(items.filter({ hasText: 'Bánh mì thịt nướng' })).toContainText('50.000 đ');
    await expect(items.filter({ hasText: 'Sữa đậu nành' })).toContainText('10.000 đ');
    await me.getByRole('button', { name: 'Thanh toán · 60.000 đ' }).click();

    await me.getByRole('radio', { name: /ZaloPay/ }).check();
    await me.getByRole('button', { name: 'Thanh toán và đặt món' }).click();
    await expect(me).toHaveURL(/\/customer\/orders\/\d+\/payment/);
    orderCode = (await me.getByText(/^#DH-/).first().innerText()).replace('#', '');
    await me.getByRole('button', { name: 'Thanh toán thử (thành công)' }).click();
    await expect(me.getByText('Đặt món thành công')).toBeVisible();
    await me.getByRole('button', { name: 'Xem chi tiết đơn hàng' }).click();
    await expect(me.getByText('CHỜ NGƯỜI BÁN', { exact: true })).toBeVisible();
  });

  await test.step('the stall refuses it, giving a reason', async () => {
    const card = orders.getByRole('article', { name: `Đơn ${orderCode}` });
    await expect(card).toContainText('2×');
    await expect(card).toContainText('60.000 đ');
    await card.getByRole('button', { name: 'Từ chối' }).click();

    const dialog = orders.getByRole('dialog');
    await expect(dialog.getByRole('heading', { name: 'Từ chối đơn hàng' })).toBeVisible();
    await expect(dialog.getByRole('button', { name: 'Xác nhận từ chối' })).toBeDisabled();
    await dialog.getByRole('textbox', { name: 'Lý do từ chối' }).fill('Hết nguyên liệu (E2E).');
    await dialog.getByRole('button', { name: 'Xác nhận từ chối' }).click();
    await expect(card).toHaveCount(0);
  });

  await test.step('the customer sees the refusal live and a refund for the whole amount', async () => {
    await expect(me.getByRole('region', { name: 'Lý do từ chối' })).toContainText(
      'Hết nguyên liệu (E2E).',
    );
    const refund = me.getByRole('region', { name: 'Hoàn tiền' });
    await expect(refund).toContainText('ĐANG HOÀN TIỀN');
    await expect(refund).toContainText('60.000 đ');

    await orders.goto('/vendor/orders/refunds');
    await expect(orders.getByText(orderCode).first()).toBeVisible();
  });

  await stall.context.close();
  await customer.context.close();
});
