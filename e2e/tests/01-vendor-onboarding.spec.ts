import { expect, test } from '@playwright/test';

import { ACCOUNTS, WARD_HAI_CHAU } from '../support/env';
import { CCCD_JPEG } from '../support/api';
import { freshPhone, latestOtp } from '../support/otp';
import { personAt, toast } from '../support/ui';

/**
 * A household signs up with an OTP and files Mẫu số 1 with both CCCD sides. The ward then takes
 * it through Bước 5 in other browsers -- the one-stop desk receives it, the leader assigns it, the
 * specialist checks the CCCD and proposes, the leader approves -- and the simulated tax code
 * makes it APPROVED.
 */
test('a new household signs up, files its registration and the ward approves it', async ({
  page,
  browser,
}) => {
  // Sign-up, four ward lanes and the simulated tax code (about 20 s): longer than one page's budget.
  test.setTimeout(240_000);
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

  await test.step('file Mẫu số 1 with both CCCD sides', async () => {
    await page.getByRole('button', { name: 'Bắt đầu hồ sơ' }).click();
    await expect(page).toHaveURL(/\/vendor\/registrations\/new\/type/);
    await page.getByRole('button', { name: 'Tiếp tục' }).last().click();

    // Chủ hộ (theo CCCD) and the food-safety commitment.
    await expect(page).toHaveURL(/\/new\/owner/);
    await page.getByRole('textbox', { name: 'Ngày sinh' }).fill('1990-05-12');
    await page.getByRole('radio', { name: 'Nam' }).check();
    await page
      .getByRole('textbox', { name: 'Có giá trị đến (ngày hết hạn căn cước)' })
      .fill('2035-05-12');
    await page
      .getByRole('textbox', { name: 'Nơi thường trú (theo căn cước)' })
      .fill('12 Lê Lợi, Hải Châu, Đà Nẵng');
    await page.getByRole('checkbox', { name: /Tôi cam kết bảo đảm/ }).check();
    await page.getByRole('button', { name: 'Tiếp tục' }).last().click();

    // Hộ kinh doanh: name, ward, a line picked from the catalogue by an everyday word.
    await expect(page).toHaveURL(/\/new\/details/);
    await page.getByRole('textbox', { name: 'Tên riêng của hộ kinh doanh' }).fill(shopName);
    await page.getByRole('combobox', { name: 'Phường/xã quản lý' }).click();
    await page.getByRole('option', { name: WARD_HAI_CHAU.name, exact: true }).click();
    await page.getByRole('combobox', { name: 'Tên ngành 1' }).click();
    await page.keyboard.type('bánh xèo');
    await page.getByRole('option', { name: /^5610 / }).click();
    await page.getByRole('textbox', { name: 'Tổng số vốn (VNĐ)' }).fill('15000000');
    await page
      .getByRole('textbox', { name: '5.2. Ngày bắt đầu hoạt động (nếu có)' })
      .fill('2027-01-15');
    await page.getByRole('textbox', { name: '5.3. Tổng số lao động (dự kiến)' }).fill('1');
    await page.getByRole('button', { name: 'Tiếp tục' }).last().click();

    // Giấy tờ, the Mẫu số 1 commitments, and filing.
    await expect(page).toHaveURL(/\/new\/evidence/);
    for (const side of ['CCCD mặt trước', 'CCCD mặt sau']) {
      const chooser = page.waitForEvent('filechooser');
      await page.getByRole('button', { name: new RegExp(`^${side}, bắt buộc`) }).click();
      await (await chooser).setFiles(CCCD_JPEG);
      await expect(
        page.getByRole('button', { name: new RegExp(`^${side}, đã chọn`) }),
      ).toBeVisible();
    }
    for (const commitment of [
      /^Bản thân đồng ý chia sẻ/,
      /^Bản thân không kinh doanh/,
      /^Chịu trách nhiệm/,
    ]) {
      await page.getByRole('checkbox', { name: commitment }).check();
    }
    await page.getByRole('button', { name: 'Nộp hồ sơ' }).click();

    await expect(page).toHaveURL(/\/vendor\/registrations$/);
    await expect(
      page.getByRole('button', { name: new RegExp(`^${shopName}, Đã nộp`) }),
    ).toBeVisible();
  });

  // Bước 5 (Hình 1): one-stop desk -> leader assigns -> specialist checks the CCCD and proposes
  // -> leader approves -> the simulated tax gateway issues the code.
  let caseUrl = '';
  await test.step('the one-stop desk receives the filing', async () => {
    const desk = await personAt(browser, ACCOUNTS.wardReception);
    await desk.page.goto('/ward/inbox');
    await desk.page.getByRole('row', { name: `Mở hồ sơ ${shopName}` }).click();
    await expect(desk.page.getByRole('heading', { name: shopName, level: 1 })).toBeVisible();
    caseUrl = desk.page.url();
    await desk.page.getByRole('button', { name: 'Tiếp nhận hồ sơ', exact: true }).click();
    await expect(toast(desk.page, 'Đã tiếp nhận hồ sơ')).toBeVisible();
    // Reception only: no assignment and no decision on this desk.
    await expect(desk.page.getByRole('button', { name: 'Phân công', exact: true })).toHaveCount(0);
    await expect(desk.page.getByRole('button', { name: 'Phê duyệt', exact: true })).toHaveCount(0);
    await desk.context.close();
  });

  await test.step('the leader assigns the specialist', async () => {
    const leader = await personAt(browser, ACCOUNTS.wardHaiChau);
    await leader.page.goto(caseUrl);
    const pick = leader.page.getByRole('combobox', { name: 'Phân công chuyên viên thẩm định' });
    const specialist = await pick
      .locator('option', { hasText: 'Phan Văn Đức' })
      .getAttribute('value');
    await pick.selectOption(specialist!);
    await leader.page.getByRole('button', { name: 'Phân công', exact: true }).click();
    await expect(toast(leader.page, 'Đã phân công thẩm định')).toBeVisible();
    await leader.context.close();
  });

  await test.step('the specialist checks the original CCCD and proposes approval', async () => {
    const specialist = await personAt(browser, ACCOUNTS.wardSpecialist);
    await specialist.page.goto(caseUrl);
    // BR-41: the decision needs the original ID card checked first. The household skipped the
    // AI scan, so the officer types the number off the card (the tax gateway needs it).
    await specialist.page
      .getByRole('textbox', { name: 'Số định danh trên CCCD gốc (12 chữ số)' })
      .fill(`0480${String(Date.now()).slice(-8)}`);
    await specialist.page
      .getByRole('textbox', { name: 'Ghi chú đối chiếu CCCD' })
      .fill('Đã đối chiếu CCCD gốc tại UBND phường.');
    await specialist.page.getByRole('button', { name: 'Xác nhận đã đối chiếu CCCD' }).click();
    await specialist.page.getByRole('radio', { name: 'Đồng ý cấp' }).check();
    await specialist.page
      .getByRole('textbox', { name: 'Ý kiến thẩm định (bắt buộc)' })
      .fill('Hồ sơ hợp lệ, đề xuất cấp.');
    await specialist.page.getByRole('button', { name: 'Ghi ý kiến, chuyển lãnh đạo' }).click();
    await expect(toast(specialist.page, 'Đã ghi ý kiến thẩm định')).toBeVisible();
    // The specialist proposes; only the leader decides.
    await expect(
      specialist.page.getByRole('button', { name: 'Phê duyệt', exact: true }),
    ).toHaveCount(0);
    await specialist.context.close();
  });

  await test.step('the leader records the fee and approves', async () => {
    const leader = await personAt(browser, ACCOUNTS.wardHaiChau);
    await leader.page.goto(caseUrl);
    await expect(leader.page.getByText(/Số biên nhận \d{5}-\d{6}-\d{4}/)).toBeVisible();
    await leader.page.getByRole('radio', { name: 'Miễn lệ phí' }).check();
    await leader.page.getByRole('button', { name: 'Ghi nhận lệ phí' }).click();
    await expect(leader.page.getByText(/^Lệ phí: miễn/)).toBeVisible();
    await leader.page.getByRole('radio', { name: 'Đồng ý cấp' }).check();
    await leader.page.getByRole('button', { name: 'Phê duyệt', exact: true }).click();
    await expect(toast(leader.page, 'Đã phê duyệt hồ sơ')).toBeVisible();
    // Decided: nothing more to decide on this file.
    await leader.page.reload();
    await expect(leader.page.getByRole('heading', { name: shopName, level: 1 })).toBeVisible();
    await expect(leader.page.getByRole('button', { name: 'Phê duyệt', exact: true })).toHaveCount(
      0,
    );
    await leader.context.close();
  });

  await test.step('the household sees its registration approved once the tax code arrives', async () => {
    // Bước 6: the simulated tax gateway answers in about 20 seconds.
    await expect(async () => {
      await page.reload();
      await expect(
        page.getByRole('button', { name: new RegExp(`^${shopName}, Đã duyệt`) }),
      ).toBeVisible({ timeout: 3_000 });
    }).toPass({ timeout: 75_000, intervals: [5_000] });
  });
});
