import { expect, test } from '@playwright/test';

import { approveRegistration, fileRegistration, registerVendor, signInApi } from '../support/api';
import { ACCOUNTS, E2E, WARD_HAI_CHAU, MONTHLY_ZONE_ID } from '../support/env';
import { personAt, signIn } from '../support/ui';

/**
 * An approved household rents a free slot, the ward approves the application (contract,
 * permit and fee schedule are issued together), the household pays the first instalment
 * through the sandbox gateway, and anyone can check the permit's QR on the public page.
 */
test('an approved household rents a slot, pays the first fee and gets a valid permit', async ({
  page,
  browser,
  request,
}) => {
  // Set-up: a household of its own with an approved registration (journey 01 covers that UI).
  const vendor = await registerVendor(request, WARD_HAI_CHAU.id, 'Hộ Thuê Ô E2E');
  const shopName = `Xe nước mía E2E ${vendor.phone.slice(-4)}`;
  const registrationId = await fileRegistration(request, vendor, WARD_HAI_CHAU.id, shopName);
  await approveRegistration(
    request,
    await signInApi(request, ACCOUNTS.wardHaiChau),
    registrationId,
  );

  await signIn(page, vendor.phone, vendor.password);
  let slotCode = '';

  await test.step('pick a free slot on the street plan and apply for three months', async () => {
    await page.goto(`/vendor/slots?zone=${MONTHLY_ZONE_ID}`);
    // A free slot shows its monthly price; rented, held or pending ones show their state.
    const freeSlot = page
      .getByRole('region', { name: /^Sơ đồ tuyến/ })
      .getByRole('button', { name: /^#[A-Z0-9-]+ .*\d+k\/tháng$/ })
      .first();
    slotCode =
      (await freeSlot.getAttribute('aria-label'))?.match(/^#(\S+)/)?.[1] ??
      (await freeSlot.innerText()).match(/#(\S+)/)?.[1] ??
      '';
    expect(slotCode, 'a free slot on the monthly street').not.toBe('');
    await freeSlot.click();

    const panel = page.getByRole('complementary', { name: 'Chi tiết ô' });
    await expect(panel.getByRole('heading', { name: `Ô ${slotCode}` })).toBeVisible();
    await expect(panel.getByText('CÒN TRỐNG')).toBeVisible();
    await expect(panel.getByRole('button', { name: 'Nộp đơn thuê ô' })).toBeDisabled();
    await panel.getByRole('checkbox').check(); // the slot rules
    await panel.getByRole('button', { name: 'Nộp đơn thuê ô' }).click();

    await expect(page).toHaveURL(/\/vendor\/slots\/rental-applications/);
    await expect(page.getByRole('tab', { name: 'Đang chờ (1)' })).toBeVisible();
  });

  await test.step('the ward approves; contract, permit and fee schedule are issued', async () => {
    const ward = await personAt(browser, ACCOUNTS.wardHaiChau);
    await ward.page.goto('/ward/inbox');
    await ward.page
      .getByRole('row', { name: `Mở hồ sơ ${shopName} - Xin thuê ô ${slotCode}` })
      .click();
    await expect(ward.page.getByText(`Ô ${slotCode}`).first()).toBeVisible();
    const caseUrl = ward.page.url();

    await ward.page.getByRole('button', { name: 'Duyệt & Cấp phép số' }).click();
    await expect(ward.page).toHaveURL(/\/ward\/inbox$/);

    // The approved application offers no second decision (it used to offer "Từ chối")...
    await ward.page.goto(caseUrl);
    await expect(ward.page.getByText('Hồ sơ không còn chờ quyết định')).toBeVisible();
    await expect(ward.page.getByRole('button', { name: 'Từ chối' })).toHaveCount(0);
    await ward.context.close();

    // ...and the server refuses one even when asked directly with the current status, which
    // used to mark the application rejected while its contract and permit stayed active.
    const applicationId = caseUrl.match(/rental-applications\/(\d+)/)?.[1];
    const second = await request.post(
      `${E2E.apiUrl}/api/ward/rental-applications/${applicationId}/decision`,
      {
        headers: { Authorization: `Bearer ${await signInApi(request, ACCOUNTS.wardHaiChau)}` },
        data: { decision: 'REJECT', reason: 'Đổi ý (E2E)', expectedStatus: 'APPROVED' },
      },
    );
    expect(second.status()).toBe(409);
  });

  await test.step('pay the first instalment through the sandbox gateway', async () => {
    await page.goto('/vendor/finance');
    const firstInstalment = page.getByRole('button', { name: new RegExp(`^Ô ${slotCode} Kỳ 1/`) });
    await expect(firstInstalment).toContainText('CHƯA NỘP');
    await firstInstalment.click();

    await expect(page.getByRole('heading', { name: 'Thanh toán phí thuê ô' })).toBeVisible();
    await page.getByRole('radio', { name: /ZaloPay/ }).check();
    await page.getByRole('button', { name: /^Thanh toán qua/ }).click();

    await expect(page.getByRole('heading', { name: 'Đã thanh toán' })).toBeVisible();
    const receipt = page.getByRole('article', { name: 'Thanh toán thành công' });
    await expect(receipt).toContainText(`Ô ${slotCode}`);
    await expect(receipt.getByText(/^HD-\d{4}-\d+$/)).toBeVisible(); // the invoice number
  });

  await test.step('the digital permit is valid, also on the public check page', async () => {
    await page.goto('/vendor/slots/contracts');
    await page
      .getByRole('article')
      .filter({ hasText: slotCode })
      .getByRole('button', { name: 'Giấy phép số' })
      .click();
    const permit = page.getByRole('article', { name: 'Giấy phép vỉa hè' });
    await expect(permit).toContainText('HỢP LỆ');
    await expect(permit.getByRole('img', { name: 'Mã QR giấy phép số' })).toBeVisible();
    const printed = await permit
      .getByText(/SBP1\./)
      .first()
      .innerText();
    const token = printed.match(/SBP1\.[\w.-]+/)?.[0] ?? '';
    expect(token, 'the permit code printed under the QR').not.toBe('');

    // What a passer-by sees after scanning the QR: no account needed.
    const visitor = await browser.newContext();
    const scan = await visitor.newPage();
    await scan.goto(`/q/${token}`);
    const result = scan.getByRole('region', { name: 'Kết quả kiểm tra giấy phép' });
    await expect(result.getByRole('heading', { name: /Hợp lệ/ })).toBeVisible();
    await expect(result).toContainText(shopName);
    await expect(result).toContainText(slotCode);
    await visitor.close();
  });
});
