import { expect, test } from '@playwright/test';

import { approvedHousehold, permitOf, rentSlot } from '../support/api';
import { ACCOUNTS, WARD_HAI_CHAU } from '../support/env';
import { personAt } from '../support/ui';

/**
 * Revoking a slot takes two steps: the ward notifies the household, which may explain itself, and
 * only then decides. Once revoked, anyone scanning the stall's QR code is told the permit is no
 * longer valid, and the slot is free again.
 */
test('a revoked permit reads as invalid on its public QR page', async ({ browser, request }) => {
  test.slow(); // a household of its own on a slot, before the journey starts
  const { vendor, registrationId } = await approvedHousehold(
    request,
    WARD_HAI_CHAU.id,
    'Hộ Thu Hồi E2E',
    (phone) => `Xôi thu hồi E2E ${phone.slice(-4)}`,
  );
  const { contractId, slotCode } = await rentSlot(
    request,
    vendor,
    registrationId,
    WARD_HAI_CHAU.id,
  );
  const permit = await permitOf(request, vendor, contractId);
  const passerBy = await browser.newPage(); // the QR page needs no account
  const decisionNo = `${vendor.phone.slice(-4)}/QĐ-TH-E2E`;

  await test.step('the QR page shows a valid permit', async () => {
    await passerBy.goto(`/q/${permit.qrPayload}`);
    const result = passerBy.getByRole('region', { name: 'Kết quả kiểm tra giấy phép' });
    await expect(result.getByRole('heading', { name: /^Hợp lệ/ })).toBeVisible();
    await expect(result).toContainText(`giấy phép bán ở ô ${slotCode}.`);
  });

  const ward = (await personAt(browser, ACCOUNTS.wardHaiChau)).page;

  await test.step('the ward notifies the household that it plans to revoke', async () => {
    await ward.goto('/ward/revocations/new');
    await ward
      .getByRole('textbox', { name: 'Mã giấy phép (số trên kết quả quét mã)' })
      .fill(String(permit.permitId));
    await expect(ward.getByRole('region', { name: 'Nếu quyết định hôm nay' })).toBeVisible();
    await ward
      .getByRole('textbox', { name: 'Hành vi / sự việc dẫn đến thu hồi *' })
      .fill('Bày hàng lấn ra lòng đường nhiều lần sau khi đã bị nhắc nhở.');
    await ward
      .getByRole('textbox', { name: /^Căn cứ/ })
      .fill('khoản 3 Điều 6 hợp đồng thuê ô; Điều 21 Nghị định 165/2024/NĐ-CP');
    await ward.getByRole('button', { name: 'Gửi thông báo dự kiến thu hồi' }).click();
    await expect(ward).toHaveURL(/\/ward\/revocations\/\d+$/);
    await expect(ward.getByRole('heading', { name: `Thu hồi ô ${slotCode}` })).toBeVisible();
    await expect(ward.getByText('ĐÃ THÔNG BÁO DỰ KIẾN', { exact: true })).toBeVisible();
    // Until the household explains or the deadline passes, the decision is closed.
    await expect(ward.getByRole('button', { name: 'Ra quyết định thu hồi' })).toBeDisabled();
  });

  await test.step('the permit stays valid while the household may still explain', async () => {
    await passerBy.reload();
    await expect(passerBy.getByRole('heading', { name: /^Hợp lệ/ })).toBeVisible();
  });

  await test.step('the household explains itself', async () => {
    const household = (await personAt(browser, vendor.phone, {}, vendor.password)).page;
    await household.goto('/vendor/slots/revocations');
    const notice = household.getByRole('region', {
      name: `Ô ${slotCode} · Do vi phạm điều kiện sử dụng ô`,
    });
    const explain = notice.getByRole('group', { name: 'Gửi giải trình' });
    await explain
      .getByRole('textbox', { name: 'Ý kiến của bạn về việc thu hồi *' })
      .fill('Tôi đã thu gọn hàng vào trong vạch ô và cam kết không tái phạm.');
    await explain.getByRole('button', { name: 'Gửi giải trình' }).click();
    await expect(notice).toContainText('Tôi đã thu gọn hàng vào trong vạch ô');
  });

  await test.step('the ward reads the explanation and revokes', async () => {
    await ward.reload();
    await expect(ward.getByRole('region', { name: 'Giải trình của hộ kinh doanh' })).toContainText(
      'Tôi đã thu gọn hàng vào trong vạch ô',
    );
    const decide = ward.getByRole('group', { name: 'Bước 2: Quyết định thu hồi' });
    await decide.getByRole('textbox', { name: 'Số quyết định thu hồi *' }).fill(decisionNo);
    await decide
      .getByRole('textbox', { name: 'Ý kiến về giải trình và lý do quyết định *' })
      .fill('Đã tái phạm sau nhắc nhở; giải trình không nêu được căn cứ để giữ ô.');
    await decide.getByRole('button', { name: 'Ra quyết định thu hồi' }).click();
    await expect(ward.getByRole('region', { name: 'Quyết định' })).toContainText(decisionNo);
  });

  await test.step('the QR page now says the permit is no longer valid', async () => {
    await passerBy.reload();
    const result = passerBy.getByRole('region', { name: 'Kết quả kiểm tra giấy phép' });
    await expect(result.getByRole('heading', { name: /^Hợp lệ/ })).toHaveCount(0);
    await expect(result.getByRole('heading', { level: 2 })).toContainText(/thu hồi/i);
  });
});
