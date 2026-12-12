import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useId, useState } from 'react';

import { Button } from '@/components/common';
import { ConfirmDialog, showToast } from '@/components/feedback';
import { Field, inputShellClass, TextField } from '@/components/forms';
import {
  errorMessage,
  OPEN_CHANGE_STATUSES,
  registrationChangeApi,
  WITH_WARD_STATUSES,
  type ApiChangeRequest,
  type ApiRegistration,
  type ChangeKind,
  type FileChangeBody,
} from '@/core/api';
import { saveFile } from '@/core/utils/save-file';

const cardClass =
  'flex flex-col gap-sm rounded-[24px] bg-card p-md shadow-card ring-1 ring-border md:p-lg';

function formatDate(value: string | null) {
  return value ? new Date(value).toLocaleDateString('vi-VN') : '';
}

function today() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function DateInput({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
}) {
  const id = useId();
  return (
    <Field htmlFor={id} label={label}>
      <input
        id={id}
        type="date"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className={`${inputShellClass()} h-12 w-full px-sm text-body-lg text-text`}
      />
    </Field>
  );
}

type Dialog = Exclude<ChangeKind, 'WITHDRAW_PROCEDURE'> | 'STOP_FILE' | { stop: ApiChangeRequest };

const TITLES: Record<Exclude<ChangeKind, 'WITHDRAW_PROCEDURE'>, string> = {
  CHANGE: 'Thay đổi thông tin (Mẫu số 2)',
  SUSPEND: 'Tạm ngừng kinh doanh (Mẫu số 3)',
  RESUME: 'Tiếp tục kinh doanh trước thời hạn (Mẫu số 3)',
  TERMINATE: 'Chấm dứt hoạt động (Mẫu số 4)',
  REISSUE: 'Cấp lại Giấy chứng nhận (Mẫu số 5)',
};

/**
 * Bước 9: what a household can do after its certificate -- change, suspend, resume, terminate,
 * re-issue -- and "Dừng thủ tục" (Mẫu số 6) for anything the ward has not decided yet.
 */
export function ChangeProceduresCard({
  registration,
  onChanged,
}: {
  registration: ApiRegistration;
  onChanged: () => void;
}) {
  const client = useQueryClient();
  const registrationId = registration.registrationId;
  const status = registration.registrationStatus;
  const key = ['vendor-registrations', registrationId, 'change-requests'];
  const requests = useQuery({
    queryKey: key,
    queryFn: () => registrationChangeApi.list(registrationId),
  });
  const history = useQuery({
    queryKey: ['vendor-registrations', registrationId, 'history'],
    queryFn: () => registrationChangeApi.history(registrationId),
    enabled: status === 'APPROVED' || status === 'SUSPENDED' || status === 'TERMINATED',
  });

  const [dialog, setDialog] = useState<Dialog | null>(null);
  const [reason, setReason] = useState('');
  const [fromDate, setFromDate] = useState(today());
  const [toDate, setToDate] = useState('');
  const [name, setName] = useState('');
  const [address, setAddress] = useState('');
  const [businessLine, setBusinessLine] = useState('');
  const [capital, setCapital] = useState('');
  const [error, setError] = useState<string | undefined>();

  const close = () => {
    setDialog(null);
    setError(undefined);
    setReason('');
  };

  const file = useMutation({
    mutationFn: (body: FileChangeBody) => registrationChangeApi.file(registrationId, body),
    onSuccess: (data) => {
      void client.invalidateQueries({ queryKey: key });
      onChanged();
      close();
      showToast(
        data.status === 'RECORDED'
          ? `Đã ghi nhận: ${data.kindLabel}.`
          : `Đã gửi phường: ${data.kindLabel}.`,
      );
    },
    onError: (err) => setError(errorMessage(err)),
  });

  const download = async (request: ApiChangeRequest) => {
    try {
      saveFile(
        await registrationChangeApi.downloadForm(registrationId, request.id),
        `${request.form.replace(/\s+/g, '-')}-${request.id}.pdf`,
      );
    } catch (err) {
      showToast(errorMessage(err));
    }
  };

  const active = status === 'APPROVED' || status === 'SUSPENDED';
  const fileUndecided =
    WITH_WARD_STATUSES.includes(status) || status === 'MORE_INFORMATION_REQUIRED';
  const list = requests.data ?? [];
  const suspension = list.find((r) => r.kind === 'SUSPEND' && r.status === 'RECORDED');
  if (!active && !fileUndecided && list.length === 0) return null;

  const body = (): FileChangeBody | null => {
    if (dialog === null) return null;
    const why = reason.trim() || undefined;
    if (dialog === 'STOP_FILE') return { kind: 'WITHDRAW_PROCEDURE', reason: why };
    if (typeof dialog === 'object') {
      return { kind: 'WITHDRAW_PROCEDURE', targetChangeRequestId: dialog.stop.id, reason: why };
    }
    switch (dialog) {
      case 'CHANGE':
        return {
          kind: 'CHANGE',
          reason: why,
          change: {
            name: name.trim() || undefined,
            address: address.trim() || undefined,
            businessLine: businessLine.trim() || undefined,
            capitalAmount: capital.trim() ? Number(capital.replace(/\D/g, '')) : undefined,
          },
        };
      case 'SUSPEND':
        return { kind: 'SUSPEND', fromDate, toDate, reason: why };
      case 'RESUME':
        return { kind: 'RESUME', fromDate: today(), reason: why };
      default:
        return { kind: dialog, reason: why };
    }
  };

  const title =
    dialog === null
      ? ''
      : dialog === 'STOP_FILE' || typeof dialog === 'object'
        ? 'Dừng thủ tục (Mẫu số 6)'
        : TITLES[dialog];
  const description =
    dialog === 'TERMINATE'
      ? 'Quầy sẽ bị ẩn khỏi bản đồ và không nhận đơn mới. Không thực hiện được khi còn hợp đồng thuê ô hoặc nợ phí thuê ô (HKD-14).'
      : dialog === 'SUSPEND'
        ? 'Trong thời gian tạm ngừng, quầy bị ẩn khỏi bản đồ và không nhận đơn mới; hết hạn sẽ tự động hoạt động lại.'
        : dialog === 'CHANGE'
          ? 'Chỉ điền nội dung muốn thay đổi. Đổi chủ hộ hoặc thành viên cần biên bản họp/văn bản ủy quyền mới.'
          : dialog === 'STOP_FILE' || typeof dialog === 'object'
            ? 'Chỉ dừng được thủ tục chưa có kết quả giải quyết.'
            : undefined;

  return (
    <section aria-labelledby="change-procedures" className={cardClass}>
      <h2
        id="change-procedures"
        className="font-sign text-[21px] font-extrabold leading-tight text-text"
      >
        Thủ tục sau đăng ký
      </h2>
      {status === 'SUSPENDED' && suspension?.toDate ? (
        <p role="note" className="rounded-[14px] bg-tint-accent p-sm text-body-md text-text">
          Đang tạm ngừng kinh doanh đến hết ngày {formatDate(suspension.toDate)}.
        </p>
      ) : null}

      {active ? (
        <div className="flex flex-wrap gap-xs">
          {status === 'APPROVED' ? (
            <>
              <Button
                label="Thay đổi thông tin"
                size="sm"
                variant="outline"
                onPress={() => setDialog('CHANGE')}
              />
              <Button
                label="Tạm ngừng"
                size="sm"
                variant="outline"
                onPress={() => setDialog('SUSPEND')}
              />
            </>
          ) : (
            <Button
              label="Tiếp tục kinh doanh"
              size="sm"
              variant="outline"
              onPress={() => setDialog('RESUME')}
            />
          )}
          <Button
            label="Cấp lại Giấy chứng nhận"
            size="sm"
            variant="outline"
            onPress={() => setDialog('REISSUE')}
          />
          <Button
            label="Chấm dứt"
            size="sm"
            variant="danger"
            onPress={() => setDialog('TERMINATE')}
          />
        </div>
      ) : null}
      {fileUndecided ? (
        <div className="flex flex-wrap items-center justify-between gap-sm">
          <span className="text-body-md text-text">Hồ sơ đang được phường xử lý.</span>
          <Button
            label="Dừng thủ tục"
            size="sm"
            variant="outline"
            onPress={() => setDialog('STOP_FILE')}
          />
        </div>
      ) : null}

      {list.length > 0 ? (
        <ul className="flex flex-col gap-xs">
          {list.map((r) => (
            <li
              key={r.id}
              className="flex flex-col gap-1 rounded-[14px] bg-surface p-sm ring-1 ring-border"
            >
              <div className="flex flex-wrap items-center justify-between gap-xs">
                <strong className="text-body-md text-text">
                  {r.kindLabel} <span className="font-normal text-muted">({r.form})</span>
                </strong>
                <span className="text-body-sm font-semibold text-primary">{r.statusLabel}</span>
              </div>
              <span className="text-body-sm text-muted">
                Nộp ngày {formatDate(r.createdAt)}
                {r.receiptNumber ? ` · Số tiếp nhận ${r.receiptNumber}` : ''}
                {r.dueDate ? ` · Hẹn trả ${formatDate(r.dueDate)}` : ''}
              </span>
              {r.changes.map((c) => (
                <span key={c.field} className="text-body-sm text-text">
                  {c.label}: {c.oldValue || '(trống)'} → {c.newValue}
                </span>
              ))}
              {r.decisionReason ? (
                <span className="text-body-sm text-text">Phường: {r.decisionReason}</span>
              ) : null}
              <div className="flex flex-wrap gap-xs">
                <Button
                  label="Tải mẫu (PDF)"
                  size="sm"
                  variant="ghost"
                  onPress={() => void download(r)}
                />
                {OPEN_CHANGE_STATUSES.includes(r.status) && r.kind !== 'WITHDRAW_PROCEDURE' ? (
                  <Button
                    label="Dừng thủ tục"
                    size="sm"
                    variant="ghost"
                    onPress={() => setDialog({ stop: r })}
                  />
                ) : null}
              </div>
            </li>
          ))}
        </ul>
      ) : null}

      {(history.data ?? []).length > 0 ? (
        <p className="text-body-sm text-muted">
          Đã đăng ký thay đổi {history.data!.length} lần; phường lưu lại nội dung trước mỗi lần thay
          đổi.
        </p>
      ) : null}

      <ConfirmDialog
        visible={dialog !== null}
        title={title}
        description={description}
        confirmLabel="Gửi"
        confirmVariant={dialog === 'TERMINATE' ? 'danger' : 'primary'}
        busy={file.isPending}
        error={error}
        onCancel={close}
        onConfirm={() => {
          const b = body();
          if (b) file.mutate(b);
        }}
      >
        <div className="flex flex-col gap-sm">
          {dialog === 'CHANGE' ? (
            <>
              <TextField
                label="Tên hộ kinh doanh mới"
                value={name}
                onChangeText={setName}
                maxLength={150}
              />
              <TextField
                label="Địa chỉ trụ sở mới"
                value={address}
                onChangeText={setAddress}
                maxLength={300}
              />
              <TextField
                label="Ngành, nghề kinh doanh"
                value={businessLine}
                onChangeText={setBusinessLine}
                maxLength={300}
              />
              <TextField
                label="Vốn kinh doanh (đồng)"
                value={capital}
                onChangeText={setCapital}
                keyboardType="number-pad"
              />
            </>
          ) : null}
          {dialog === 'SUSPEND' ? (
            <>
              <DateInput label="Tạm ngừng từ ngày" value={fromDate} onChange={setFromDate} />
              <DateInput label="Đến hết ngày" value={toDate} onChange={setToDate} />
            </>
          ) : null}
          <TextField
            label="Lý do"
            value={reason}
            onChangeText={setReason}
            maxLength={500}
            multiline
          />
        </div>
      </ConfirmDialog>
    </section>
  );
}
