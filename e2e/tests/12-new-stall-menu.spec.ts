import { expect, test } from '@playwright/test';

import { approvedHousehold, CCCD_JPEG, rentSlot } from '../support/api';
import { ACCOUNTS, WARD_HAI_CHAU } from '../support/env';
import { personAt } from '../support/ui';

const PHOTO = { ...CCCD_JPEG, name: 'mon.jpg' };
/** A long name: it must reach the buyer whole, not cut to fit a card. */
const XOI = 'Xôi gấc đậu xanh nước cốt dừa dẻo thơm ăn kèm muối mè rang';
const CHE = 'Chè bưởi nước cốt dừa';

/**
 * A household on a freshly rented slot opens its stall and adds two dishes. The dessert sells at
 * once; the sticky rice is a high-risk dish, hidden from buyers until the ward forwards its
 * food-safety (ATTP) file and records the inspection result. Buyers then see it, see it sold out
 * when the stall says so, and stop seeing it once the stall removes it.
 */
test('a new stall sells a high-risk dish only after its food-safety file passes', async ({
  browser,
  request,
}) => {
  test.slow(); // a household of its own on a slot, then three people
  const { vendor, registrationId } = await approvedHousehold(
    request,
    WARD_HAI_CHAU.id,
    'Hộ Mở Quầy E2E',
    (phone) => `Chè E2E ${phone.slice(-4)}`,
  );
  const { slotCode } = await rentSlot(request, vendor, registrationId, WARD_HAI_CHAU.id);
  const stallName = `Quầy chè E2E ${vendor.phone.slice(-4)}`;
  const stall = (await personAt(browser, vendor.phone, {}, vendor.password)).page;
  const buyer = (await personAt(browser, ACCOUNTS.customer)).page;

  await test.step('the household opens a stall on its slot', async () => {
    await stall.goto('/vendor/store');
    const open = stall.getByRole('region', { name: 'Mở thêm gian hàng' });
    await expect(open).toContainText(`Ô ${slotCode} đang trống`);
    await open.getByRole('button', { name: 'Tạo gian hàng' }).click();
    const form = stall.getByRole('region', { name: 'Tạo gian hàng' });
    await expect(form.getByRole('radio', { name: new RegExp(`^${slotCode} `) })).toBeChecked();
    await form.getByRole('textbox', { name: 'Tên gian hàng' }).fill(stallName);
    await form.getByRole('textbox', { name: 'Mô tả' }).fill('Chè và xôi nấu trong ngày.');
    await form.getByRole('button', { name: 'Lưu gian hàng' }).click();
    await expect(stall.getByRole('heading', { name: stallName, level: 2 })).toBeVisible();
  });

  await test.step('it adds a dessert and a high-risk dish', async () => {
    await stall.goto('/vendor/store/menu');
    const form = stall.getByRole('region', { name: 'Thêm món mới' });
    for (const [name, category] of [
      [CHE, 'Chè - Tráng miệng'],
      [XOI, 'Bánh mì - Xôi · cần ATTP'],
    ] as const) {
      await form.locator('input[type=file]').setInputFiles(PHOTO);
      await form.getByRole('textbox', { name: 'Tên món' }).fill(name);
      await form.getByRole('textbox', { name: 'Giá (đ)' }).fill('20000');
      await form.getByRole('button', { name: 'ly', exact: true }).click();
      await form.getByRole('radio', { name: category }).click();
      await form.getByRole('button', { name: 'Thêm món' }).click();
      await expect(stall.getByRole('heading', { name, level: 2 })).toBeVisible();
    }
    const xoi = stall
      .getByRole('listitem')
      .filter({ has: stall.getByRole('heading', { name: XOI, level: 2 }) });
    await expect(xoi).toContainText('CẦN GIẤY ATTP');
    await expect(xoi).toContainText('Khách chưa thấy món này cho tới khi có giấy ATTP được duyệt.');
  });

  let storefrontId = '';
  await test.step("it files the dish's food-safety papers; buyers see only the dessert", async () => {
    await stall.goto('/vendor/store/food-safety/new');
    await stall.getByRole('checkbox', { name: new RegExp(`^${XOI}`) }).click();
    const attached = stall.getByRole('list', { name: 'Giấy tờ đã đính kèm' });
    for (let i = 1; i <= 5; i++) {
      // The form picks the next missing document type by itself.
      const uploaded = stall.waitForResponse((r) => r.url().endsWith('/api/uploads/evidence'));
      await attached.locator('input[type=file]').setInputFiles({ ...PHOTO, name: `giay-${i}.jpg` });
      expect((await uploaded).ok()).toBe(true);
    }
    const summary = stall.getByRole('region', { name: 'Hồ sơ của bạn' });
    await expect(summary).toContainText('Đủ 5 giấy tờ bắt buộc: đạt');
    await stall.getByRole('button', { name: 'Gửi hồ sơ cho phường' }).click();
    await expect(stall).toHaveURL(/\/vendor\/store\/food-safety\?storefrontId=\d+/);
    storefrontId = new URL(stall.url()).searchParams.get('storefrontId')!;
    await expect(stall.getByRole('region', { name: 'Đang xét' })).toContainText(XOI);

    await buyer.goto(`/customer/explore/stores/${storefrontId}`);
    const menu = buyer.getByRole('region', { name: 'Thực đơn' });
    await expect(menu.getByRole('button', { name: new RegExp(`^${CHE}`) })).toBeVisible();
    await expect(menu.getByRole('button', { name: new RegExp(`^${XOI}`) })).toHaveCount(0);
  });

  await test.step('the ward forwards the file and records a pass', async () => {
    const ward = (await personAt(browser, ACCOUNTS.wardHaiChau)).page;
    await ward.goto('/ward/inbox/food-safety');
    await ward.getByRole('button', { name: new RegExp(`^Hồ sơ #\\d+, ${stallName},`) }).click();
    await ward
      .getByRole('textbox', { name: 'Ghi chú / lý do *' })
      .fill('Hồ sơ đầy đủ, đề nghị kiểm tra thực tế.');
    await ward.getByRole('button', { name: 'Chuyển cơ quan ATTP kiểm tra' }).click();

    const result = ward.getByRole('region', { name: 'Nhập kết quả kiểm tra ATTP' });
    await result.getByRole('textbox', { name: 'Số giấy chứng nhận' }).fill('ATTP-DN-E2E-0001');
    await result.getByRole('textbox', { name: 'Ngày cấp' }).fill('2026-12-01');
    await result.getByRole('textbox', { name: 'Ngày hết hạn' }).fill('2029-12-01');
    await result
      .getByRole('textbox', { name: 'Kết luận của cơ quan ATTP *' })
      .fill('Cơ sở đạt điều kiện ATTP.');
    await result.getByRole('button', { name: 'Ghi nhận: Đạt ATTP' }).click();
    await expect(ward.getByText('ĐÃ DUYỆT', { exact: true })).toBeVisible();
  });

  const xoiForBuyer = buyer
    .getByRole('region', { name: 'Thực đơn' })
    .getByRole('button', { name: new RegExp(`^${XOI}`) });

  await test.step('buyers now see the dish under its full name, and can order it', async () => {
    await buyer.reload();
    await expect(xoiForBuyer).toContainText('Đạt ATTP');
    await xoiForBuyer.click();
    await expect(buyer.getByRole('heading', { name: XOI, level: 1 })).toBeVisible();
    await expect(buyer.getByRole('button', { name: 'Thêm vào giỏ · 20.000 đ' })).toBeEnabled();
  });

  const xoiAtStall = stall
    .getByRole('listitem')
    .filter({ has: stall.getByRole('heading', { name: XOI, level: 2 }) });

  await test.step('sold out at the stall: buyers see it and cannot add it', async () => {
    await stall.goto('/vendor/store/menu');
    await expect(xoiAtStall).toContainText('ĐẠT ATTP ĐẾN 01/12/2029');
    await xoiAtStall.getByRole('button', { name: 'Đánh dấu hết món' }).click();
    await expect(xoiAtStall).toContainText('HẾT MÓN');

    await buyer.reload();
    await expect(buyer.getByText('HẾT MÓN', { exact: true })).toBeVisible();
    await expect(buyer.getByRole('button', { name: 'Thêm vào giỏ · 20.000 đ' })).toBeDisabled();
  });

  await test.step('removed from the menu: buyers no longer see it', async () => {
    await xoiAtStall.getByRole('button', { name: 'Gỡ món' }).click();
    await stall
      .getByRole('dialog', { name: 'Gỡ món khỏi thực đơn?' })
      .getByRole('button', { name: 'Gỡ món' })
      .click();
    await expect(stall.getByRole('heading', { name: XOI, level: 2 })).toHaveCount(0);

    await buyer.goto(`/customer/explore/stores/${storefrontId}`);
    await expect(
      buyer
        .getByRole('region', { name: 'Thực đơn' })
        .getByRole('button', { name: new RegExp(`^${CHE}`) }),
    ).toBeVisible();
    await expect(xoiForBuyer).toHaveCount(0);
  });
});
