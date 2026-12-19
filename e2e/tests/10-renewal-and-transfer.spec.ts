import { expect, test } from '@playwright/test';

import { approvedHousehold, rentSlot } from '../support/api';
import { ACCOUNTS, WARD_HAI_CHAU } from '../support/env';
import { personAt } from '../support/ui';

/**
 * What happens to a running contract: the household asks to extend it and the ward approves (the
 * end date moves and new instalments appear), or the household hands the slot to another household,
 * which accepts, and the ward approves the handover.
 */

test('a household extends its contract by 90 days and the ward approves', async ({
  browser,
  request,
}) => {
  test.slow(); // a household of its own, approved and on a slot, before the journey starts
  const { vendor, registrationId, shopName } = await approvedHousehold(
    request,
    WARD_HAI_CHAU.id,
    'Hộ Gia Hạn E2E',
    (phone) => `Bánh cuốn E2E ${phone.slice(-4)}`,
  );
  const { slotCode, contractId } = await rentSlot(
    request,
    vendor,
    registrationId,
    WARD_HAI_CHAU.id,
  );
  const household = await personAt(browser, vendor.phone, {}, vendor.password);
  const me = household.page;

  let newEnd = '';
  await test.step('the household asks for 90 more days', async () => {
    await me.goto(`/vendor/slots/contracts/${contractId}`);
    await me.getByRole('button', { name: /^Gia hạn/ }).click();
    await expect(me.getByRole('heading', { name: 'Gia hạn hợp đồng' })).toBeVisible();
    await expect(me.getByRole('tab', { name: '90 ngày' })).toHaveAttribute('aria-selected', 'true');
    newEnd = (
      await me
        .getByText(/^Nếu được duyệt đủ 90 ngày/)
        .getByRole('strong')
        .innerText()
    ).trim(); // e.g. 16/6/2027
    await me.getByRole('button', { name: 'Gửi yêu cầu gia hạn' }).click();
    await expect(me).not.toHaveURL(/\/renewal$/);
  });

  await test.step('the ward approves the renewal', async () => {
    const ward = await personAt(browser, ACCOUNTS.wardHaiChau);
    await ward.page.goto('/ward/inbox');
    await ward.page
      .getByRole('row', { name: `Mở hồ sơ ${shopName} - Gia hạn ô ${slotCode}` })
      .click();
    await expect(ward.page.getByRole('heading', { name: `Gia hạn · Ô ${slotCode}` })).toBeVisible();
    const proposed = ward.page.getByRole('region', { name: 'Thời hạn gia hạn đề nghị' });
    await expect(proposed).toContainText('+90 ngày');
    await ward.page
      .getByRole('region', { name: 'Quyết định gia hạn' })
      .getByRole('button', { name: 'Duyệt gia hạn' })
      .click();
    await expect(ward.page).toHaveURL(/\/ward\/inbox$/);
    await ward.context.close();
  });

  await test.step('the contract runs 90 days longer, with the new instalments', async () => {
    const [d, m, y] = newEnd.split('/');
    await me.goto(`/vendor/slots/contracts/${contractId}`);
    await expect(me.getByText(new RegExp(`– ${d}/${m}/${y}`)).first()).toBeVisible();
    await me.goto(`/vendor/finance/contracts/${contractId}`);
    // Three months of rent, then three more.
    await expect(me.getByRole('heading', { name: '6 kỳ phí' })).toBeVisible();
  });

  await household.context.close();
});

test('a household hands its slot to another, which accepts, and the ward approves', async ({
  browser,
  request,
}) => {
  test.slow(); // two households
  const from = await approvedHousehold(
    request,
    WARD_HAI_CHAU.id,
    'Hộ Chuyển Ô E2E',
    (phone) => `Bánh tráng E2E ${phone.slice(-4)}`,
  );
  const { slotCode, contractId } = await rentSlot(
    request,
    from.vendor,
    from.registrationId,
    WARD_HAI_CHAU.id,
  );
  const to = await approvedHousehold(
    request,
    WARD_HAI_CHAU.id,
    'Hộ Nhận Ô E2E',
    (phone) => `Chè E2E ${phone.slice(-4)}`,
  );

  const sender = await personAt(browser, from.vendor.phone, {}, from.vendor.password);
  const receiver = await personAt(browser, to.vendor.phone, {}, to.vendor.password);

  await test.step('the sender names the receiver by the 9 digits after +84', async () => {
    await sender.page.goto(`/vendor/slots/contracts/${contractId}`);
    await sender.page.getByRole('button', { name: /^Chuyển nhượng/ }).click();
    await expect(sender.page.getByRole('heading', { name: 'Chuyển nhượng ô' })).toBeVisible();
    // As the field's +84 prefix and placeholder invite; this used to find no account.
    await sender.page
      .getByRole('textbox', { name: 'Số điện thoại người nhận' })
      .fill(to.vendor.phone.slice(1));
    await sender.page.getByRole('button', { name: 'Gửi yêu cầu' }).click();
    await expect(sender.page).not.toHaveURL(/\/transfer$/);
  });

  await test.step('the receiver accepts the slot', async () => {
    await receiver.page.goto('/vendor/slots/transfers');
    await receiver.page.getByRole('button', { name: 'Xem & chấp nhận' }).click();
    await expect(receiver.page.getByText(slotCode).first()).toBeVisible();
    await receiver.page.getByRole('button', { name: 'Chấp nhận chuyển nhượng' }).click();
    await expect(
      receiver.page.getByRole('button', { name: 'Chấp nhận chuyển nhượng' }),
    ).toHaveCount(0);
  });

  await test.step('the ward approves; instalments not yet due go with the contract', async () => {
    // BR-27: only an overdue instalment or an unpaid fine blocks, on both sides. The first
    // instalment is due today, so not overdue: the sender need not pay ahead.
    const ward = await personAt(browser, ACCOUNTS.wardHaiChau);
    await ward.page.goto('/ward/inbox');
    await ward.page.getByRole('button', { name: /^Hồ sơ vị trí/ }).click();
    await ward.page.getByRole('button', { name: /^Chuyển nhượng ô/ }).click();
    // The queue names the households by their owners.
    await ward.page
      .getByRole('link', { name: new RegExp(`^${slotCode}, Hộ Chuyển Ô E2E, `) })
      .click();
    await expect(ward.page.getByRole('heading', { name: 'Chuyển nhượng ô' })).toBeVisible();
    await expect(ward.page.getByText('BÊN NHẬN ĐÃ ĐỒNG Ý').first()).toBeVisible();
    await ward.page
      .getByRole('textbox', { name: /^Lý do quyết định/ })
      .fill('Hai bên đủ điều kiện (E2E).');
    await expect(ward.page.getByText(/^Không còn phí quá hạn hay phạt chưa nộp\./)).toBeVisible();
    await ward.page.getByRole('button', { name: 'Phê duyệt' }).click();
    await ward.page.getByRole('dialog').getByRole('button', { name: 'Xác nhận' }).click();
    await expect(ward.page.getByRole('button', { name: 'Phê duyệt' })).toHaveCount(0);
    await ward.context.close();
  });

  await test.step('the slot is now the receiver’s', async () => {
    await receiver.page.goto('/vendor/slots/contracts');
    await expect(receiver.page.getByText(slotCode).first()).toBeVisible();
    // ...and so are its instalments, starting with the one due today.
    await receiver.page.goto('/vendor/finance');
    await expect(
      receiver.page.getByRole('button', { name: new RegExp(`^Ô ${slotCode} Kỳ 1/3`) }),
    ).toContainText('CHƯA NỘP');
  });

  await sender.context.close();
  await receiver.context.close();
});
