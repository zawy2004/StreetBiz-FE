import { expect, test } from '@playwright/test';

import { ACCOUNTS, WARD_HAI_CHAU } from '../support/env';
import { CCCD_JPEG } from '../support/api';
import { freshPhone, latestOtp } from '../support/otp';
import { personAt } from '../support/ui';

/**
 * A household signs up with an OTP, files its business registration with both CCCD sides,
 * and the ward officer -- in another browser -- confirms the ID and approves it.
 */
test('a new household signs up, files its registration and the ward approves it', async ({
  page,
  browser,
}) => {
  const phone = freshPhone();
  const shopName = `Bánh xèo E2E ${phone.slice(-4)}`;

  await test.step('sign up as a household with the SMS code', async () => {
    await page.goto('/auth/register');
    await page.getByRole('radio', { name: /Hộ kinh doanh/ }).check();
    await page.getByRole('textbox', { name: 'Họ và tên' }).fill('Trần Văn Kiểm');
    await page.getByRole('textbox', { name: 'Số điện thoại' }).fill(phone);
    await page.getByRole('combobox', { name: /Phường\/xã/ }).click();
    await page.getByRole('option', { name: WARD_HAI_CHAU.name, exact: true }).click();
    await page.getByRole('textbox', { name: 'Mật khẩu', exact: true }).fill('Str0ng!Pass');
    await page.getByRole('textbox', { name: 'Nhập lại mật khẩu' }).fill('Str0ng!Pass');
    await page.getByRole('checkbox', { name: /đồng ý/ }).check();
    await page.getByRole('button', { name: 'Tiếp tục & Nhận OTP' }).click();

    await page.getByRole('textbox', { name: 'Số thứ 1' }).click();
    await page.keyboard.type(await latestOtp(phone));
    await page.getByRole('button', { name: 'Xác nhận & Tạo tài khoản' }).click();

    await expect(page).toHaveURL(/\/vendor\/onboarding/);
    await expect(page.getByRole('heading', { name: 'Các bước để bắt đầu bán hàng' })).toBeVisible();
  });

  await test.step('file the registration with both CCCD sides', async () => {
    await page.getByRole('button', { name: 'Bắt đầu hồ sơ' }).click();
    await expect(page).toHaveURL(/\/vendor\/registrations\/new\/type/);
    await page.getByRole('button', { name: 'Tiếp tục' }).click();

    await page.getByRole('textbox', { name: 'Tên hộ kinh doanh' }).fill(shopName);
    await page.getByRole('combobox', { name: 'Phường/xã quản lý' }).click();
    await page.getByRole('option', { name: WARD_HAI_CHAU.name, exact: true }).click();
    await page.getByRole('button', { name: 'Tiếp tục' }).click();

    await page.getByRole('textbox', { name: 'Ngày sinh' }).fill('1990-05-12');
    await page.getByRole('radio', { name: 'Nam' }).check();
    await page.getByRole('textbox', { name: 'Dân tộc' }).fill('Kinh');
    await page.getByRole('textbox', { name: 'Ngày cấp' }).fill('2021-06-01');
    await page.getByRole('textbox', { name: 'Nơi cấp' }).fill('Cục Cảnh sát QLHC về TTXH');
    await page
      .getByRole('textbox', { name: 'Địa chỉ thường trú (theo CCCD)' })
      .fill('12 Lê Lợi, Hải Châu, Đà Nẵng');
    await page
      .getByRole('textbox', { name: 'Ngành, nghề kinh doanh' })
      .fill('Bán bánh xèo lưu động');
    await page.getByRole('textbox', { name: 'Vốn kinh doanh (VNĐ)' }).fill('15000000');
    await page.getByRole('textbox', { name: 'Số lao động' }).fill('1');
    await page.getByRole('textbox', { name: 'Ngày dự kiến bắt đầu hoạt động' }).fill('2027-01-15');
    await page.getByRole('checkbox', { name: /Tôi cam kết bảo đảm/ }).check();
    await page.getByRole('button', { name: 'Tiếp tục' }).click();

    for (const side of ['CCCD mặt trước', 'CCCD mặt sau']) {
      const chooser = page.waitForEvent('filechooser');
      await page.getByRole('button', { name: new RegExp(`^${side}, bắt buộc`) }).click();
      await (await chooser).setFiles(CCCD_JPEG);
      await expect(
        page.getByRole('button', { name: new RegExp(`^${side}, đã chọn`) }),
      ).toBeVisible();
    }
    await page.getByRole('button', { name: 'Nộp hồ sơ' }).click();

    await expect(page).toHaveURL(/\/vendor\/registrations$/);
    await expect(
      page.getByRole('button', { name: new RegExp(`^${shopName}, Đã nộp`) }),
    ).toBeVisible();
  });

  await test.step('the ward officer confirms the CCCD and approves', async () => {
    const ward = await personAt(browser, ACCOUNTS.wardHaiChau);
    await ward.page.goto('/ward/inbox');
    await ward.page.getByRole('row', { name: `Mở hồ sơ ${shopName}` }).click();
    await expect(ward.page.getByRole('heading', { name: shopName, level: 1 })).toBeVisible();
    const caseUrl = ward.page.url();

    // BR-41: approval stays locked until an officer has checked the original ID card.
    await expect(
      ward.page.getByRole('button', { name: 'Duyệt (cần xác nhận CCCD trước)' }),
    ).toBeDisabled();
    await ward.page
      .getByRole('textbox', { name: 'Ghi chú đối chiếu CCCD' })
      .fill('Đã đối chiếu CCCD gốc tại UBND phường.');
    await ward.page.getByRole('button', { name: 'Xác nhận đã đối chiếu CCCD' }).click();

    // The procedure: the filing was received with a receipt, and the fee is recorded before
    // the certificate can be issued.
    await expect(ward.page.getByText(/Giấy tiếp nhận số \d+\.1\/TNHS/)).toBeVisible();
    await ward.page.getByLabel('Miễn lệ phí').check();
    await ward.page.getByRole('button', { name: 'Ghi nhận lệ phí' }).click();
    await expect(ward.page.getByText(/^Lệ phí: miễn/)).toBeVisible();
    await ward.page.getByRole('button', { name: 'Duyệt & cấp giấy chứng nhận' }).click();

    await expect(ward.page).toHaveURL(/\/ward\/inbox$/);
    await expect(ward.page.getByRole('row', { name: `Mở hồ sơ ${shopName}` })).toHaveCount(0);

    // Opened again, the decided file offers nothing more to decide.
    await ward.page.goto(caseUrl);
    await expect(ward.page.getByText('Hồ sơ không còn chờ quyết định')).toBeVisible();
    await expect(ward.page.getByRole('button', { name: 'Từ chối' })).toHaveCount(0);
    await ward.context.close();
  });

  await test.step('the household sees its registration approved', async () => {
    await page.reload();
    await expect(
      page.getByRole('button', { name: new RegExp(`^${shopName}, Đã duyệt`) }),
    ).toBeVisible();
  });
});
