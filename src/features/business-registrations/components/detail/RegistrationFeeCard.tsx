import { useId, useRef, useState } from 'react';

import { Button, formatVnd, Icon } from '@/components/common';
import { showToast } from '@/components/feedback';
import { errorMessage, vendorRegistrationApi, type ApiRegistration } from '@/core/api';
import { BankTransferSection } from '@/features/fee-schedules/components/BankTransferSection';
import { useFinanceBankTransfer } from '@/features/fee-schedules/useFinancePaymentReturn';

/**
 * Bước 4: a draft whose ward charges the registration fee online. The household pays it by VietQR
 * into the ward's payOS account; the payment files the registration (the page then reloads).
 */
export function RegistrationFeeCard({
  registration,
  onPaid,
}: {
  registration: ApiRegistration;
  onPaid: () => void;
}) {
  const headingId = useId();
  const [opening, setOpening] = useState(false);
  const idempotencyKey = useRef<string | null>(null);
  const bank = useFinanceBankTransfer(() => {
    showToast('Đã nhận lệ phí. Hồ sơ đã được gửi tới phường.');
    onPaid();
  });
  const due = registration.feeDue;
  if (!due) return null;

  const open = async () => {
    if (opening) return;
    setOpening(true);
    try {
      idempotencyKey.current ??= crypto.randomUUID();
      const checkout = await vendorRegistrationApi.payFee(
        registration.registrationId,
        idempotencyKey.current,
      );
      if (checkout.bankTransfer) {
        bank.start(checkout.transactionId, checkout.bankTransfer);
      } else {
        showToast('Không mở được mã QR thanh toán. Vui lòng thử lại.');
      }
    } catch (err) {
      idempotencyKey.current = null;
      showToast(errorMessage(err));
    } finally {
      setOpening(false);
    }
  };

  const changeMethod = () => {
    bank.cancel();
    idempotencyKey.current = null;
  };

  return (
    <section
      aria-labelledby={headingId}
      className="flex flex-col gap-sm rounded-[24px] bg-card p-md shadow-card ring-1 ring-border md:p-lg"
    >
      <h2 id={headingId} className="font-sign text-[21px] font-extrabold leading-tight text-text">
        Nộp lệ phí đăng ký hộ kinh doanh
      </h2>
      <p className="text-body-md text-text">
        Hồ sơ đã đủ để nộp. Phường thu lệ phí <strong>{formatVnd(due.amount)}</strong>; hồ sơ được
        gửi tới phường ngay khi nhận được tiền.
      </p>
      <p className="text-body-sm text-muted">
        Người nhận: {due.payeeName}
        {due.bankName ? ` · ${due.bankName}` : ''}
        {due.accountName ? ` · ${due.accountName}` : ''}
      </p>
      {due.lastPaymentStatus === 'FAILED' && !bank.transfer ? (
        <p role="status" className="text-body-sm font-semibold text-[#8F1717] dark:text-[#FF9A90]">
          Lần thanh toán trước chưa thành công. Bạn có thể thanh toán lại.
        </p>
      ) : null}
      {bank.closedMessage ? <p className="text-body-sm text-muted">{bank.closedMessage}</p> : null}
      {bank.transfer ? (
        <BankTransferSection bank={bank} onChangeMethod={changeMethod} />
      ) : (
        <Button
          label="Thanh toán lệ phí bằng mã QR"
          loading={opening}
          icon={<Icon name="qrcode" size={18} color="currentColor" />}
          onPress={() => void open()}
        />
      )}
    </section>
  );
}
