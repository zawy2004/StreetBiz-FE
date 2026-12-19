import { expect, test } from '@playwright/test';

import { approvedHousehold, openStall, permitOf, rentSlot } from '../support/api';
import { ACCOUNTS, WARD_HAI_CHAU } from '../support/env';
import { personAt } from '../support/ui';

/**
 * A buyer rates a stall, then reports being overcharged from the stall's QR page: the server
 * prices the claim from the price board history, the ward settles it with a refund, and the buyer
 * reads the outcome. The stall is a new household's, so the seeded buyer has no open report on it
 * (one open report per buyer and stall).
 */
test('a buyer rates a stall and the ward settles an overcharge reported from its QR', async ({
  browser,
  request,
}) => {
  test.slow(); // a household of its own, on a slot with a stall, before the journey starts
  const { vendor, registrationId } = await approvedHousehold(
    request,
    WARD_HAI_CHAU.id,
    'Hộ Phản Ánh E2E',
    (phone) => `Chè cộng đồng E2E ${phone.slice(-4)}`,
  );
  const { contractId, slotCode } = await rentSlot(
    request,
    vendor,
    registrationId,
    WARD_HAI_CHAU.id,
  );
  await openStall(request, vendor, registrationId, contractId, 'Quầy chè cộng đồng', [
    { name: 'Chè đậu đỏ', unitPrice: 15_000, priceUnit: 'ly' },
  ]);
  const boardPostedAt = Date.now();
  const token = (await permitOf(request, vendor, contractId)).qrPayload;
  const buyer = (await personAt(browser, ACCOUNTS.customer)).page;
  const comment = `Chè ngon, giá hợp lý. E2E ${vendor.phone.slice(-4)}`;

  let profileUrl = '';
  await test.step('the buyer checks the stall by its QR and finds its posted prices', async () => {
    await buyer.goto(`/q/${token}`);
    await expect(buyer.getByRole('heading', { name: /^Hợp lệ/ })).toBeVisible();
    const board = buyer.getByRole('region', { name: /^Bảng giá niêm yết/ });
    await expect(board.getByRole('list', { name: 'Các món và giá' })).toContainText(
      /Chè đậu đỏ\s*15\.000 đ \/ ly/,
    );
  });

  await test.step('the buyer rates the stall 4 stars', async () => {
    // The stall's profile, reached through the report link's vendor id.
    await buyer.getByRole('button', { name: /^Phản ánh khác/ }).click();
    await expect(buyer).toHaveURL(/\/customer\/explore\/vendors\/\d+\/reports\/new/);
    profileUrl = new URL(buyer.url()).pathname.replace(/\/reports\/new$/, '');
    await buyer.goto(profileUrl);
    await expect(buyer.getByRole('region', { name: 'Điểm cộng đồng' })).toContainText(
      /Chưa có điểm\s*\(0 đánh giá\)/,
    );
    await buyer.getByRole('button', { name: 'Viết đánh giá' }).click();
    await buyer.getByRole('radio', { name: '4 sao' }).click();
    await buyer.getByRole('textbox', { name: 'Nhận xét' }).fill(comment);
    await buyer.getByRole('button', { name: 'Gửi đánh giá' }).click();
    await expect(buyer).toHaveURL(new RegExp(`${profileUrl}$`));
    await expect(buyer.getByRole('region', { name: 'Điểm cộng đồng' })).toContainText(
      /4[.,]0\s*\(1 đánh giá\)/,
    );
    await expect(buyer.getByRole('region', { name: 'Đánh giá cộng đồng (1)' })).toContainText(
      comment,
    );
  });

  await test.step('the buyer reports 2 cups charged 50.000 đ', async () => {
    // The purchase time is kept to the minute: it must not fall before the board was posted.
    const sameMinute = Math.floor(Date.now() / 60_000) === Math.floor(boardPostedAt / 60_000);
    if (sameMinute) await buyer.waitForTimeout(60_000 - (Date.now() % 60_000) + 1_000);
    await buyer.goto(`/q/${token}`);
    await buyer.getByRole('button', { name: /^Bị tính cao hơn giá niêm yết/ }).click();
    await buyer.getByRole('radio', { name: /^Chè đậu đỏ/ }).click();
    await buyer.getByRole('button', { name: 'Thêm một' }).click();
    await buyer.getByRole('textbox', { name: 'Số tiền bạn bị tính' }).fill('50000');
    const check = buyer.getByRole('region', { name: 'Đối chiếu giá' });
    await expect(check).toContainText(/15\.000 đ × 2 ly\s*= 30\.000 đ/);
    await expect(check).toContainText('+20.000 đ');
    await buyer
      .getByRole('textbox', { name: 'Ghi chú (không bắt buộc)' })
      .fill('Quầy tính 25.000 đ một ly.');
    const sent = buyer.waitForResponse(
      (r) =>
        /\/api\/community\/vendors\/\d+\/reports$/.test(r.url()) && r.request().method() === 'POST',
    );
    await buyer.getByRole('button', { name: 'Gửi phản ánh' }).click();
    expect((await sent).ok()).toBe(true);

    await buyer.goto('/customer/reports');
    const mine = buyer
      .getByRole('article')
      .filter({ hasText: `Ô ${slotCode}` })
      .first();
    await expect(mine).toContainText('ĐANG CHỜ PHƯỜNG');
    await expect(mine.getByRole('region', { name: 'Bằng chứng giá' })).toContainText('+20.000 đ');
  });

  await test.step('the ward settles it: the stall refunds the difference', async () => {
    const ward = (await personAt(browser, ACCOUNTS.wardHaiChau)).page;
    await ward.goto('/ward/inbox/vendor-reports');
    await ward
      .getByRole('listitem')
      .getByRole('button', { name: /^Bán cao hơn giá niêm yết .*Quầy tính 25\.000 đ một ly\./ })
      .first()
      .click();
    await expect(ward.getByRole('region', { name: 'Bằng chứng giá' })).toContainText(
      /15\.000 đ × 2 ly\s*= 30\.000 đ/,
    );
    const close = ward.getByRole('region', { name: 'Đóng phản ánh' });
    await close.getByRole('radio', { name: /^Đã hoà giải/ }).click();
    await close
      .getByRole('textbox', { name: 'Ghi chú hoà giải' })
      .fill('Người bán xác nhận tính nhầm và hoàn lại phần chênh lệch tại quầy.');
    await close
      .getByRole('textbox', { name: 'Số tiền người bán hoàn (không bắt buộc)' })
      .fill('20000');
    await close.getByRole('button', { name: 'Xác nhận đã hoà giải' }).click();
    await expect(ward.getByText('ĐÃ XEM XÉT', { exact: true })).toBeVisible();
  });

  await test.step('the buyer reads the outcome and the refund', async () => {
    await buyer.reload();
    const mine = buyer
      .getByRole('article')
      .filter({ hasText: `Ô ${slotCode}` })
      .first();
    await expect(mine).toContainText('ĐÃ XỬ LÝ');
    await expect(mine).toContainText('Kết quả: Đã hoà giải');
    await expect(mine).toContainText('Người bán hoàn lại: 20.000 đ');
  });
});
