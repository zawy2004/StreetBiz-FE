import { expect, test } from '@playwright/test';

import { approvedHousehold, CCCD_JPEG, rentSlot } from '../support/api';
import { ACCOUNTS, WARD_HAI_CHAU } from '../support/env';
import { personAt } from '../support/ui';

/**
 * A patrol officer writes up a violation at a rented slot (step 1), hands the record over and the
 * ward chairman issues the sanction decision (step 2). The household sees the fine, pays it at the
 * State Treasury and sends the receipt, which the ward checks off. The household then complains;
 * the ward accepts the complaint and cancels the decision.
 */
test('a violation is sanctioned, the fine is paid and a complaint cancels the decision', async ({
  browser,
  request,
}) => {
  test.slow(); // a household of its own, approved and on a slot, before the journey starts
  const { vendor, registrationId, shopName } = await approvedHousehold(
    request,
    WARD_HAI_CHAU.id,
    'Hộ Vi Phạm E2E',
    (phone) => `Bún chả E2E ${phone.slice(-4)}`,
  );
  const { slotCode } = await rentSlot(request, vendor, registrationId, WARD_HAI_CHAU.id);
  const decisionNo = `${Date.now() % 100000}/QĐ-XPHC-E2E`;

  // The ward leader both patrols and signs (sanction_authority_title in the seed).
  const ward = await personAt(browser, ACCOUNTS.wardHaiChau);
  const household = await personAt(browser, vendor.phone, {}, vendor.password);
  const officer = ward.page;
  const me = household.page;

  await test.step('the officer writes up the violation at the slot (step 1)', async () => {
    await officer.goto('/ward/patrol/violations/new');
    await officer.getByRole('textbox', { name: 'Tìm hộ kinh doanh' }).fill(shopName);
    // Picking folds the list into one card, so the radio is clicked, not checked.
    await officer.getByRole('radio', { name: new RegExp(`^Ô ${slotCode} `) }).click();
    await officer.getByRole('radio', { name: /^Bán hàng rong tại tuyến phố cấm/ }).check();
    await officer
      .getByRole('textbox', { name: 'Mô tả chi tiết vi phạm tại hiện trường' })
      .fill('Bày bán hàng rong trên tuyến phố cấm, lấn ra lối đi bộ (E2E).');
    await officer.getByRole('button', { name: 'Lập biên bản vi phạm (Bước 1)' }).click();

    await expect(officer.getByRole('heading', { name: 'Ra Quyết định xử phạt' })).toBeVisible();
    await expect(officer.getByText(/^Đã lập biên bản số \d+\/BB-VPHC-/)).toBeVisible();
  });

  await test.step('the record is handed over and the chairman issues the decision', async () => {
    // No decision before the record is delivered.
    await expect(
      officer.getByRole('button', { name: 'Ban hành Quyết định (Bước 2)' }),
    ).toBeDisabled();
    await officer.getByRole('textbox', { name: 'Người nhận biên bản' }).fill('Hộ Vi Phạm E2E');
    await officer.getByRole('button', { name: 'Đã giao biên bản' }).click();

    await officer
      .getByRole('textbox', { name: 'Số Quyết định xử phạt hành chính *' })
      .fill(decisionNo);
    await expect(officer.getByRole('radio', { name: /225\.000 đ/ })).toBeChecked();
    await officer.getByRole('button', { name: 'Ban hành Quyết định (Bước 2)' }).click();
    await expect(officer).toHaveURL(/\/ward\/dashboard/);
  });

  await test.step('the household sees the fine and sends its Treasury receipt', async () => {
    await me.goto('/vendor/finance/violations');
    const fines = me.getByRole('region', { name: 'Tiền phạt cần nộp' });
    await expect(fines).toContainText('225.000 đ');
    const fine = fines.getByRole('listitem').filter({ hasText: `Ô ${slotCode}` });
    await expect(fine).toContainText('Bán hàng rong tại tuyến phố cấm');
    await fine.getByRole('button', { name: 'Nộp phạt' }).click();

    await expect(me.getByRole('heading', { name: 'Nộp phạt vào Kho bạc' })).toBeVisible();
    // The transfer note names the decision, so the Treasury can match the payment to it.
    await expect(me.getByRole('region', { name: 'Thông tin nộp tiền phạt' })).toContainText(
      `NOP PHAT QD ${decisionNo.replace('Đ', 'D')}`,
    );
    await me.locator('input[type=file]').first().setInputFiles({
      name: 'bien-lai.jpg',
      mimeType: 'image/jpeg',
      buffer: CCCD_JPEG.buffer,
    });
    await me
      .getByRole('textbox', { name: /^Số chứng từ/ })
      .fill(`KB${String(Date.now()).slice(-6)}`);
    await me.getByRole('button', { name: 'Gửi biên lai cho phường' }).click();
    await expect(me.getByRole('region', { name: 'Biên lai đã gửi' })).toContainText(
      'CHỜ PHƯỜNG KIỂM TRA',
    );
  });

  await test.step('the ward checks the receipt and the fine counts as paid', async () => {
    await officer.goto('/ward/penalties');
    // The receipt row (not the unpaid fine above it) carries the slip's reference number.
    const receipt = officer
      .getByRole('listitem')
      .filter({ hasText: `QĐ số ${decisionNo}` })
      .filter({ hasText: 'Số chứng từ' });
    await expect(receipt).toContainText('CHỜ KIỂM TRA');
    await receipt.getByRole('button', { name: 'Đã đối chiếu, ghi nhận đã nộp' }).click();
    const confirm = receipt.getByRole('group', { name: 'Ghi nhận đã nộp Kho bạc' });
    await confirm.getByRole('button', { name: 'Ghi nhận đã nộp' }).click();
    // It leaves the waiting tab.
    await expect(receipt).toHaveCount(0);

    await me.goto('/vendor/finance/violations');
    await expect(
      me.getByRole('article', { name: 'Bán hàng rong tại tuyến phố cấm' }),
    ).toContainText('ĐÃ THANH TOÁN');
  });

  await test.step('the household complains against the decision', async () => {
    await me.goto('/vendor/finance/complaints');
    await me
      .getByRole('listitem')
      .filter({ hasText: decisionNo })
      .getByRole('button', { name: 'Khiếu nại', exact: true })
      .click();
    await expect(me.getByRole('region', { name: 'Quyết định bị khiếu nại' })).toContainText(
      decisionNo,
    );
    const send = me.getByRole('button', { name: 'Gửi đơn khiếu nại' });
    await me
      .getByRole('textbox', { name: 'Lý do và căn cứ khiếu nại *' })
      .fill('Tôi bán trong ô được thuê, không phải bán hàng rong trên tuyến phố cấm (E2E).');
    await expect(send).toBeDisabled(); // not before the declaration
    await me.getByRole('checkbox', { name: /^Tôi cam đoan/ }).check();
    await send.click();

    await expect(me.getByRole('heading', { name: /^Đơn khiếu nại #\d+$/ })).toBeVisible();
    await expect(me.getByText('CHỜ THỤ LÝ', { exact: true })).toBeVisible();
  });

  await test.step('the ward accepts the complaint and cancels the decision', async () => {
    await officer.goto('/ward/complaints');
    await officer
      .getByRole('button', { name: new RegExp(`Bán hàng rong tại tuyến phố cấm.*Ô ${slotCode}`) })
      .click();
    await expect(officer.getByRole('region', { name: 'Nội dung đơn' })).toContainText(decisionNo);
    await officer.getByRole('button', { name: 'Thụ lý', exact: true }).click();

    const resolve = officer.getByRole('group', { name: 'Quyết định giải quyết khiếu nại' });
    await resolve.getByRole('radio', { name: /^Huỷ quyết định/ }).check();
    await resolve
      .getByRole('textbox', { name: 'Số quyết định giải quyết *' })
      .fill(`${Date.now() % 100000}/QĐ-GQKN-E2E`);
    await resolve
      .getByRole('textbox', { name: /^Kết quả xác minh/ })
      .fill('Xác minh: hộ bán trong ô được thuê, tuyến không thuộc phố cấm. Huỷ quyết định (E2E).');
    await resolve.getByRole('button', { name: 'Ban hành quyết định' }).click();
    await expect(officer.getByText('ĐÃ CÓ QUYẾT ĐỊNH', { exact: true })).toBeVisible();
    // The fine was already paid: cancelling it opens a refund, which needs the household's account.
    await expect(
      officer.getByText('Hộ kinh doanh nhập tài khoản ngân hàng đứng tên chủ hộ để nhận hoàn.'),
    ).toBeVisible();
  });

  await test.step('the household sees the decision cancelled and a refund due', async () => {
    await me.reload();
    await expect(me.getByText('ĐÃ CÓ QUYẾT ĐỊNH', { exact: true })).toBeVisible();
    await expect(me.getByRole('region', { name: 'Phường giải quyết' })).toContainText(
      'Huỷ quyết định',
    );
    await me.goto('/vendor/finance/complaints');
    await expect(me.getByText('Hoàn 225.000 đ tiền phạt').first()).toBeVisible();
  });

  await ward.context.close();
  await household.context.close();
});
