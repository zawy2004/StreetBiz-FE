import { expect, test } from '@playwright/test';

import { ACCOUNTS, NEAR_STOREFRONT_1 } from '../support/env';
import { personAt } from '../support/ui';

/**
 * A customer standing near a stall orders and pays through the sandbox gateway; the stall,
 * with its orders page open in another browser, sees the paid order arrive without
 * reloading, takes it through preparing and ready, and hands it over by the pickup code.
 * Every step the stall takes reaches the customer's open order page live.
 */
test('a paid order reaches the stall live and is handed over by its pickup code', async ({
  browser,
}) => {
  const stall = await personAt(browser, ACCOUNTS.vendorCoLan);
  const customer = await personAt(browser, ACCOUNTS.customer, {
    geolocation: NEAR_STOREFRONT_1,
    permissions: ['geolocation'],
  });
  const orders = stall.page;
  const me = customer.page;

  await orders.goto('/vendor/orders');
  await expect(orders.getByRole('status').filter({ hasText: 'Trực tiếp' })).toBeVisible();

  let orderCode = '';
  await test.step('order one dish for pickup and pay in the sandbox', async () => {
    await me.goto('/customer/explore/stores/1');
    await expect(me.getByText('ĐANG MỞ').or(me.getByText('ĐANG MỞ CỬA')).first()).toBeVisible();
    await me.getByRole('button', { name: /^Bánh mì thịt nướng/ }).click();
    const added = me.waitForResponse(
      (r) => r.url().endsWith('/api/cart/items') && r.request().method() === 'POST',
    );
    await me.getByRole('button', { name: /^Thêm vào giỏ/ }).click();
    expect((await added).ok()).toBe(true); // saved before the page is left
    await me.goto('/customer/explore/cart');
    await me.getByRole('button', { name: /^Thanh toán ·/ }).click();

    await expect(me.getByText(/Bạn cách quán .+ trong phạm vi nhận món/)).toBeVisible();
    await me.getByRole('radio', { name: /ZaloPay/ }).check();
    await me.getByRole('button', { name: 'Thanh toán và đặt món' }).click();

    await expect(me).toHaveURL(/\/customer\/orders\/\d+\/payment/);
    orderCode = (await me.getByText(/^#DH-/).first().innerText()).replace('#', '');
    await expect(me.getByText('CHỜ THANH TOÁN', { exact: true })).toBeVisible();

    // Not paid yet: the stall must not see it.
    await expect(orders.getByRole('article', { name: `Đơn ${orderCode}` })).toHaveCount(0);

    await me.getByRole('button', { name: 'Thanh toán thử (thành công)' }).click();
    await expect(me.getByText('Đặt món thành công')).toBeVisible();
  });

  const card = orders.getByRole('article', { name: `Đơn ${orderCode}` });

  await test.step('the stall sees the paid order without reloading, and accepts it', async () => {
    await expect(card).toBeVisible();
    await expect(card).toContainText('Đã trả qua ZaloPay');

    await me.getByRole('button', { name: 'Xem chi tiết đơn hàng' }).click();
    await expect(me.getByText('CHỜ NGƯỜI BÁN', { exact: true })).toBeVisible();

    await card.getByRole('button', { name: 'Nhận đơn' }).click();
    await expect(me.getByText('Quán đã nhận đơn và sắp bắt đầu làm món.')).toBeVisible();
    await expect(me.getByText('ĐÃ CHẤP NHẬN', { exact: true })).toBeVisible();
  });

  await test.step('preparing, then ready for pickup', async () => {
    await orders.getByRole('tab', { name: /Đã nhận$/ }).click();
    await card.getByRole('button', { name: 'Bắt đầu chuẩn bị' }).click();
    await orders.getByRole('tab', { name: /Đang làm$/ }).click();
    await card.getByRole('button', { name: 'Sẵn sàng lấy món' }).click();
    await orders.getByRole('tab', { name: /Chờ lấy$/ }).click();
    await expect(card.getByRole('button', { name: 'Quét mã để giao' })).toBeVisible();
  });

  await test.step('hand over by the pickup code the customer shows', async () => {
    const ticket = me.getByRole('region', { name: 'Phiếu nhận hàng' });
    await expect(ticket.getByRole('img', { name: 'Mã QR nhận hàng' }).first()).toBeVisible();
    const pickupCode = (await ticket.getByText(/^[A-Z0-9]{8}$/).innerText()).trim();

    await orders.getByRole('button', { name: 'Quét mã nhận hàng' }).click();
    await orders.getByRole('textbox', { name: 'Mã nhận hàng' }).fill(pickupCode);
    await orders.getByRole('button', { name: 'Xác nhận giao đơn' }).click();

    const handed = orders.getByRole('region', { name: 'Đã giao đơn cho khách' });
    await expect(handed).toContainText(orderCode);
    await expect(handed).toContainText('HOÀN TẤT');
    await expect(me.getByText('Đơn đã giao. Chúc bạn ngon miệng!')).toBeVisible();
  });

  await stall.context.close();
  await customer.context.close();
});
