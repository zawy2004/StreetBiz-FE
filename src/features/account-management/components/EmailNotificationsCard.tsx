import { useId, useState, type FormEvent, type ReactNode } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { Button, Icon } from '@/components/common';
import { showToast } from '@/components/feedback';
import { HelpTip, OtpInput, TextField } from '@/components/forms';
import { errorMessageWithWait } from '@/core/api';
import {
  ACCOUNT_EMAIL_KEY,
  accountEmailApi,
  type AccountEmail,
} from '@/core/api/account-email-api';

const EMAIL_SHAPE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

function timeOf(iso: string | null): string {
  if (!iso) return '';
  return new Date(iso).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' });
}

/**
 * Transactional email: registration results, fee/fine receipts and permit-expiry reminders.
 * Sign-in stays phone-based; an address is kept only once the 6-digit code mailed to it comes back.
 */
export function EmailNotificationsCard() {
  const cache = useQueryClient();
  const query = useQuery({ queryKey: ACCOUNT_EMAIL_KEY, queryFn: accountEmailApi.get });
  const [draft, setDraft] = useState('');
  const [code, setCode] = useState('');
  // Typing a new address while one is verified (or a code is pending).
  const [editing, setEditing] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const switchId = useId();

  const settle = (next: AccountEmail) => {
    cache.setQueryData(ACCOUNT_EMAIL_KEY, next);
    setProblem(null);
  };
  const fail = (error: unknown) => setProblem(errorMessageWithWait(error));

  const requestCode = useMutation({
    mutationFn: (email: string) => accountEmailApi.requestCode(email),
    onSuccess: (next) => {
      settle(next);
      setCode('');
      setEditing(false);
      showToast(`Đã gửi mã xác thực tới ${next.pendingEmail ?? 'email của bạn'}`);
    },
    onError: fail,
  });
  const verify = useMutation({
    mutationFn: (value: string) => accountEmailApi.verify(value),
    onSuccess: (next) => {
      settle(next);
      setCode('');
      showToast('Đã xác thực email. Bạn sẽ nhận thông báo quan trọng qua email.');
    },
    onError: fail,
  });
  const toggle = useMutation({
    mutationFn: (enabled: boolean) => accountEmailApi.setNotifications(enabled),
    onSuccess: settle,
    onError: fail,
  });
  const remove = useMutation({
    mutationFn: () => accountEmailApi.remove(),
    onSuccess: (next) => {
      settle(next);
      setDraft('');
      showToast('Đã gỡ email khỏi tài khoản');
    },
    onError: fail,
  });

  const data = query.data;
  const busy = requestCode.isPending || verify.isPending || toggle.isPending || remove.isPending;

  const submitEmail = (event: FormEvent) => {
    event.preventDefault();
    const email = draft.trim().toLowerCase();
    if (!EMAIL_SHAPE.test(email)) {
      setProblem('Email không hợp lệ.');
      return;
    }
    requestCode.mutate(email);
  };

  const submitCode = (event: FormEvent) => {
    event.preventDefault();
    if (!/^\d{6}$/.test(code)) {
      setProblem('Nhập đủ 6 chữ số của mã xác thực.');
      return;
    }
    verify.mutate(code);
  };

  let body: ReactNode;
  if (query.isLoading) {
    body = <p className="text-body-sm text-muted">Đang tải…</p>;
  } else if (query.isError || !data) {
    body = (
      <div className="flex flex-col gap-sm">
        <p role="alert" className="text-body-sm text-error">
          Không tải được thông tin email.
        </p>
        <Button
          label="Thử lại"
          variant="outline"
          fullWidth={false}
          onPress={() => query.refetch()}
        />
      </div>
    );
  } else if (data.pendingEmail && !editing) {
    body = (
      <form className="flex flex-col gap-sm" onSubmit={submitCode} noValidate>
        <p className="text-body-md text-text">
          Đã gửi mã 6 số tới <strong className="break-all">{data.pendingEmail}</strong>
          {data.codeExpiresAtUtc ? `, hiệu lực tới ${timeOf(data.codeExpiresAtUtc)}` : ''}. Kiểm tra
          cả mục Spam nếu chưa thấy.
        </p>
        {/* Six 48px boxes overflow this card on a phone: narrower boxes here only. */}
        <div className="[&>div]:justify-start [&>div]:gap-1.5 [&_input]:h-12 [&_input]:w-10">
          <OtpInput value={code} onChangeText={setCode} />
        </div>
        <div className="flex flex-wrap gap-sm">
          <Button
            label="Xác nhận email"
            type="submit"
            fullWidth={false}
            loading={verify.isPending}
            disabled={busy}
          />
          <Button
            label="Gửi lại mã"
            variant="outline"
            fullWidth={false}
            disabled={busy}
            onPress={() => requestCode.mutate(data.pendingEmail!)}
          />
          <Button
            label="Đổi địa chỉ"
            variant="ghost"
            fullWidth={false}
            disabled={busy}
            onPress={() => {
              setDraft(data.pendingEmail ?? '');
              setEditing(true);
              setProblem(null);
            }}
          />
        </div>
      </form>
    );
  } else if (data.verified && !editing) {
    body = (
      <div className="flex flex-col gap-md">
        <div className="flex flex-wrap items-center gap-xs">
          <span className="break-all text-body-lg font-semibold text-text">{data.email}</span>
          <span className="inline-flex items-center gap-1 rounded-full bg-[#E6F6EC] px-2 py-0.5 text-[12px] font-bold text-[#0B5D33] dark:bg-[#10301F] dark:text-[#8BE3B0]">
            <Icon name="check-circle" size={14} color="currentColor" />
            Đã xác thực
          </span>
        </div>
        <div className="flex items-start gap-sm">
          <button
            type="button"
            role="switch"
            aria-checked={data.notificationsEnabled}
            aria-labelledby={`${switchId}-label`}
            disabled={busy}
            onClick={() => toggle.mutate(!data.notificationsEnabled)}
            className={[
              'relative mt-0.5 inline-flex h-7 w-12 shrink-0 items-center rounded-full border transition-colors disabled:opacity-60',
              data.notificationsEnabled ? 'border-tertiary bg-tertiary' : 'border-border bg-sunken',
            ].join(' ')}
          >
            <span
              aria-hidden="true"
              className={[
                'inline-block h-5 w-5 rounded-full bg-card shadow-card transition-transform',
                data.notificationsEnabled ? 'translate-x-[24px]' : 'translate-x-[3px]',
              ].join(' ')}
            />
          </button>
          <span className="flex flex-col">
            <span id={`${switchId}-label`} className="text-body-md font-semibold text-text">
              Nhận thông báo qua email
            </span>
            <span className="text-body-sm text-muted">
              Kết quả duyệt hồ sơ, biên lai thanh toán, nhắc giấy phép sắp hết hạn.
            </span>
          </span>
        </div>
        <div className="flex flex-wrap gap-sm">
          <Button
            label="Đổi email"
            variant="outline"
            fullWidth={false}
            disabled={busy}
            onPress={() => {
              setDraft('');
              setEditing(true);
              setProblem(null);
            }}
          />
          <Button
            label="Gỡ email"
            variant="ghost"
            fullWidth={false}
            loading={remove.isPending}
            disabled={busy}
            onPress={() => remove.mutate()}
          />
        </div>
      </div>
    );
  } else {
    body = (
      <form className="flex flex-col gap-sm" onSubmit={submitEmail} noValidate>
        {data.verified && data.email ? (
          <p className="text-body-sm text-muted">
            Email hiện tại <strong className="break-all text-text">{data.email}</strong> vẫn nhận
            thông báo cho tới khi địa chỉ mới được xác thực.
          </p>
        ) : null}
        <TextField
          label="Địa chỉ email"
          keyboardType="email-address"
          value={draft}
          onChangeText={setDraft}
          placeholder="ten@gmail.com"
          maxLength={254}
        />
        <div className="flex flex-wrap gap-sm">
          <Button
            label="Gửi mã xác thực"
            type="submit"
            fullWidth={false}
            loading={requestCode.isPending}
            disabled={busy || !draft.trim()}
          />
          {editing ? (
            <Button
              label="Huỷ"
              variant="ghost"
              fullWidth={false}
              disabled={busy}
              onPress={() => {
                setEditing(false);
                setProblem(null);
              }}
            />
          ) : null}
        </div>
      </form>
    );
  }

  return (
    <div className="flex flex-col gap-sm rounded-[18px] bg-card p-md shadow-card ring-1 ring-border">
      <div className="relative flex items-start gap-sm">
        <span
          aria-hidden="true"
          className="flex h-12 w-12 shrink-0 items-center justify-center rounded-[14px] bg-[#FFF3E8] text-primary dark:bg-primary/15"
        >
          <Icon name="email-outline" size={28} color="currentColor" weight="duotone" />
        </span>
        <p className="flex items-center gap-1 self-center text-body-sm text-muted">
          Nhận thông báo qua email
          <HelpTip text="Nhận kết quả duyệt hồ sơ, biên lai phí và tiền phạt, nhắc giấy phép sắp hết hạn qua email. Đăng nhập vẫn bằng số điện thoại." />
        </p>
      </div>
      {body}
      {problem ? (
        <p role="alert" className="text-body-sm font-semibold text-error">
          {problem}
        </p>
      ) : null}
    </div>
  );
}
