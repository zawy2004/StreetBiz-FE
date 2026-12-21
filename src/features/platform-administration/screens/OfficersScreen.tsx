import { useState } from 'react';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { Button, CopyButton, Icon, Pagination } from '@/components/common';
import { ConfirmDialog, EmptyState, ErrorState, Skeleton, showToast } from '@/components/feedback';
import { FilterChips, TextField } from '@/components/forms';
import { AppHeader, Screen } from '@/components/layout';
import { WardSelect } from '@/features/authentication/components/WardSelect';
import { useDebouncedValue } from '@/hooks/useDebouncedValue';
import { PanelButton } from '../components/AdminParts';
import { formatDateTime } from '../components/admin-format';
import { PlatformConnection } from '../components/PlatformConnection';
import {
  OFFICER_FUNCTIONS,
  platformApi,
  PlatformApiError,
  type OfficerCredential,
  type OfficerFunction,
  type OfficerListParams,
  type PlatformOfficer,
} from '../platform-api';

type StatusFilter = 'ALL' | NonNullable<OfficerListParams['status']>;
type Dialog =
  | { kind: 'create' }
  | { kind: 'status'; officer: PlatformOfficer }
  | { kind: 'title'; officer: PlatformOfficer }
  | { kind: 'functions'; officer: PlatformOfficer }
  | { kind: 'reset'; officer: PlatformOfficer }
  | { kind: 'credential'; credential: OfficerCredential; created: boolean };

const PAGE_SIZE = 20;
const KEY = ['platform', 'officers'] as const;

const officerName = (officer: PlatformOfficer) =>
  officer.fullName?.trim() || `Cán bộ #${officer.userId}`;

const errorText = (error: unknown, fallback: string) =>
  error instanceof PlatformApiError
    ? error.status === 409 && !/điện thoại/i.test(error.message)
      ? 'Dữ liệu đã thay đổi. Đóng hộp thoại, danh sách đã được tải lại.'
      : error.message
    : fallback;

export function OfficersScreen() {
  return (
    <PlatformConnection>
      <OfficersContent />
    </PlatformConnection>
  );
}

function OfficersContent() {
  const queryClient = useQueryClient();
  const [wardUnitId, setWardUnitId] = useState<number>();
  const [status, setStatus] = useState<StatusFilter>('ALL');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [dialog, setDialog] = useState<Dialog>();

  const q = useDebouncedValue(search.trim(), 300);
  const params: OfficerListParams = {
    wardUnitId,
    status: status === 'ALL' ? undefined : status,
    search: q || undefined,
    page,
    pageSize: PAGE_SIZE,
  };
  const officers = useQuery({
    queryKey: [...KEY, params],
    queryFn: () => platformApi.officers(params),
    placeholderData: keepPreviousData,
  });
  const reload = () => void queryClient.invalidateQueries({ queryKey: KEY });
  const done = (message: string) => {
    setDialog(undefined);
    showToast(message);
    reload();
  };

  const data = officers.data;
  const totalPages = data ? Math.max(1, Math.ceil(data.totalCount / data.pageSize)) : 1;
  const filtered = Boolean(q || wardUnitId || status !== 'ALL');

  return (
    <Screen width="wide">
      <AppHeader
        title="Cán bộ phường"
        subtitle="Cấp tài khoản cán bộ cho từng phường, khoá khi nghỉ việc, cấp lại mật khẩu và giao thẩm quyền ký quyết định xử phạt."
        right={
          <Button
            label="Thêm cán bộ"
            fullWidth={false}
            icon={<Icon name="account-plus-outline" size={18} color="currentColor" />}
            onPress={() => setDialog({ kind: 'create' })}
          />
        }
      />

      <div className="overflow-hidden rounded-[20px] bg-card shadow-card ring-1 ring-border/80">
        <div className="flex flex-col gap-sm border-b border-border px-md py-sm lg:flex-row lg:items-end">
          <div className="min-w-0 flex-1 lg:max-w-[360px]">
            <TextField
              value={search}
              onChangeText={(value) => {
                setSearch(value);
                setPage(1);
              }}
              placeholder="Tìm theo tên hoặc số điện thoại"
              maxLength={100}
            />
          </div>
          <div className="min-w-0 lg:w-[260px]">
            <WardSelect
              label="Phường"
              value={wardUnitId}
              onChange={(value) => {
                setWardUnitId(value);
                setPage(1);
              }}
            />
          </div>
          <FilterChips
            value={status}
            onChange={(value) => {
              setStatus(value);
              setPage(1);
            }}
            options={[
              { value: 'ALL', label: 'Mọi trạng thái' },
              { value: 'ACTIVE', label: 'Hoạt động' },
              { value: 'SUSPENDED', label: 'Đã khoá' },
            ]}
          />
        </div>

        {officers.isPending ? (
          <div role="status" aria-label="Đang tải cán bộ" className="flex flex-col gap-sm p-md">
            {[0, 1, 2].map((i) => (
              <Skeleton key={i} className="h-14 w-full" />
            ))}
          </div>
        ) : officers.isError ? (
          <ErrorState
            message={errorText(officers.error, 'Không tải được danh sách cán bộ.')}
            onRetry={() => void officers.refetch()}
          />
        ) : !data || data.items.length === 0 ? (
          <EmptyState
            icon="account-group-outline"
            title={filtered ? 'Không có cán bộ nào khớp' : 'Chưa có tài khoản cán bộ nào'}
            action={
              filtered ? (
                <Button
                  label="Xoá bộ lọc"
                  variant="outline"
                  fullWidth={false}
                  onPress={() => {
                    setSearch('');
                    setWardUnitId(undefined);
                    setStatus('ALL');
                    setPage(1);
                  }}
                />
              ) : undefined
            }
          />
        ) : (
          <ul aria-label="Danh sách cán bộ phường" className="divide-y divide-border">
            {data.items.map((officer) => (
              <OfficerRow key={officer.userId} officer={officer} onAction={setDialog} />
            ))}
          </ul>
        )}
      </div>

      {data && data.totalCount > 0 ? (
        <Pagination
          page={page}
          totalPages={totalPages}
          onChange={setPage}
          busy={officers.isFetching}
          caption={`Cán bộ ${(page - 1) * data.pageSize + 1}–${(page - 1) * data.pageSize + data.items.length} trên ${data.totalCount}`}
        />
      ) : null}

      {dialog?.kind === 'create' ? (
        <CreateOfficerDialog
          onClose={() => setDialog(undefined)}
          onCreated={(credential) => {
            reload();
            setDialog({ kind: 'credential', credential, created: true });
          }}
        />
      ) : null}
      {dialog?.kind === 'status' ? (
        <StatusDialog
          officer={dialog.officer}
          onClose={() => setDialog(undefined)}
          onDone={done}
          onStale={reload}
        />
      ) : null}
      {dialog?.kind === 'title' ? (
        <TitleDialog officer={dialog.officer} onClose={() => setDialog(undefined)} onDone={done} />
      ) : null}
      {dialog?.kind === 'functions' ? (
        <FunctionsDialog
          officer={dialog.officer}
          onClose={() => setDialog(undefined)}
          onDone={done}
        />
      ) : null}
      {dialog?.kind === 'reset' ? (
        <ResetDialog
          officer={dialog.officer}
          onClose={() => setDialog(undefined)}
          onReset={(credential) => {
            reload();
            setDialog({ kind: 'credential', credential, created: false });
          }}
        />
      ) : null}
      {dialog?.kind === 'credential' ? (
        <CredentialDialog
          credential={dialog.credential}
          created={dialog.created}
          onClose={() => setDialog(undefined)}
        />
      ) : null}
    </Screen>
  );
}

function OfficerRow({
  officer,
  onAction,
}: {
  officer: PlatformOfficer;
  onAction: (dialog: Dialog) => void;
}) {
  const active = officer.accountStatus === 'ACTIVE';
  return (
    <li
      className={`flex flex-col gap-sm px-md py-sm lg:flex-row lg:items-center ${active ? '' : 'bg-[#FDEBEA]/50 dark:bg-[#3A1414]/50'}`}
    >
      <div className="min-w-0 flex-1">
        <p className="flex flex-wrap items-center gap-xs text-[15px] font-semibold text-text">
          {officerName(officer)}
          <StatusBadge active={active} />
        </p>
        <p className="mt-0.5 text-body-sm text-muted">
          <span className="font-tabular text-text">{officer.phoneNumber}</span> ·{' '}
          {officer.wardName ?? 'Chưa gắn phường'} · Đăng nhập gần nhất:{' '}
          {formatDateTime(officer.lastLoginAt) ?? 'chưa có'}
        </p>
        <p className="mt-0.5 text-body-sm">
          {officer.sanctionAuthorityTitle ? (
            <span className="text-text">
              <Icon name="shield-check-outline" size={14} color="currentColor" /> Ký quyết định:{' '}
              {officer.sanctionAuthorityTitle}
            </span>
          ) : (
            <span className="text-muted">Không có thẩm quyền ký quyết định xử phạt</span>
          )}
        </p>
        <p className="mt-0.5 text-body-sm text-muted">
          Hồ sơ đăng ký: {functionsText(officer.functions)}
        </p>
      </div>
      <div className="flex flex-wrap items-center gap-xs lg:justify-end">
        <PanelButton
          size="sm"
          label="Thẩm quyền ký"
          onPress={() => onAction({ kind: 'title', officer })}
        />
        <PanelButton
          size="sm"
          label="Chức năng"
          onPress={() => onAction({ kind: 'functions', officer })}
        />
        <PanelButton
          size="sm"
          label="Cấp lại mật khẩu"
          icon={<Icon name="key-outline" size={16} color="currentColor" />}
          onPress={() => onAction({ kind: 'reset', officer })}
        />
        {officer.accountStatus === 'DEACTIVATED' ? null : (
          <PanelButton
            size="sm"
            label={active ? 'Khoá' : 'Mở khoá'}
            variant={active ? 'outline' : 'approve'}
            icon={
              <Icon
                name={active ? 'lock-outline' : 'check-circle-outline'}
                size={16}
                color="currentColor"
              />
            }
            onPress={() => onAction({ kind: 'status', officer })}
          />
        )}
      </div>
    </li>
  );
}

function StatusBadge({ active }: { active: boolean }) {
  return (
    <span
      className={`inline-flex h-6 items-center rounded-[6px] border px-2 text-badge ${
        active
          ? 'border-[#0B5D33]/25 bg-[#E6F6EC] text-[#0B5D33] dark:border-[#8BE3B0]/25 dark:bg-[#10301F] dark:text-[#8BE3B0]'
          : 'border-[#8F1717]/30 bg-[#FDEBEA] text-[#8F1717] dark:border-[#FF9A90]/30 dark:bg-[#3A1414] dark:text-[#FF9A90]'
      }`}
    >
      {active ? 'HOẠT ĐỘNG' : 'ĐÃ KHOÁ'}
    </span>
  );
}

const PHONE = /^(0\d{9}|\+84\d{9})$/;

const functionsText = (functions: OfficerFunction[] | undefined) =>
  functions && functions.length > 0
    ? OFFICER_FUNCTIONS.filter((f) => functions.includes(f.code))
        .map((f) => f.label)
        .join(', ')
    : 'đủ ba bước (chưa phân chức năng)';

/** Bước 5: one checkbox per step of a registration file; at least one stays ticked. */
function FunctionPicker({
  value,
  onChange,
}: {
  value: OfficerFunction[];
  onChange: (next: OfficerFunction[]) => void;
}) {
  return (
    <fieldset className="flex flex-col gap-xs">
      <legend className="mb-xs text-body-md font-semibold text-text">
        Chức năng xử lý hồ sơ đăng ký
      </legend>
      {OFFICER_FUNCTIONS.map((f) => (
        <label key={f.code} className="flex items-center gap-sm text-body-md text-text">
          <input
            type="checkbox"
            className="h-5 w-5 accent-[rgb(var(--c-primary))]"
            checked={value.includes(f.code)}
            onChange={(e) =>
              onChange(
                e.target.checked ? [...value, f.code] : value.filter((code) => code !== f.code),
              )
            }
          />
          {f.label}
        </label>
      ))}
    </fieldset>
  );
}

function CreateOfficerDialog({
  onClose,
  onCreated,
}: {
  onClose: () => void;
  onCreated: (credential: OfficerCredential) => void;
}) {
  const [phone, setPhone] = useState('');
  const [name, setName] = useState('');
  const [wardUnitId, setWardUnitId] = useState<number>();
  const [title, setTitle] = useState('');
  const [functions, setFunctions] = useState<OfficerFunction[]>(['SPECIALIST']);
  const mutation = useMutation({
    mutationFn: () =>
      platformApi.createOfficer({
        functions,
        phoneNumber: phone.trim(),
        fullName: name.trim(),
        wardUnitId: wardUnitId!,
        sanctionAuthorityTitle: title.trim() || null,
      }),
    onSuccess: onCreated,
  });
  const phoneInvalid = phone.trim() !== '' && !PHONE.test(phone.trim());
  const invalid =
    !PHONE.test(phone.trim()) || name.trim().length < 2 || !wardUnitId || functions.length === 0;

  return (
    <ConfirmDialog
      visible
      title="Thêm tài khoản cán bộ phường"
      description="Hệ thống tạo mật khẩu tạm và chỉ hiện một lần. Cán bộ đăng nhập bằng số điện thoại rồi tự đổi mật khẩu."
      confirmLabel="Tạo tài khoản"
      confirmDisabled={invalid}
      busy={mutation.isPending}
      error={mutation.error ? errorText(mutation.error, 'Không tạo được tài khoản.') : undefined}
      onConfirm={() => mutation.mutate()}
      onCancel={onClose}
    >
      <div className="flex flex-col gap-sm">
        <TextField
          label="Số điện thoại đăng nhập"
          value={phone}
          onChangeText={setPhone}
          keyboardType="phone-pad"
          maxLength={12}
          error={phoneInvalid ? 'Dạng 0xxxxxxxxx hoặc +84xxxxxxxxx.' : undefined}
        />
        <TextField label="Họ tên" value={name} onChangeText={setName} maxLength={150} />
        <WardSelect label="Phường phụ trách" value={wardUnitId} onChange={setWardUnitId} required />
        <TextField
          label="Chức danh ký quyết định (không bắt buộc)"
          value={title}
          onChangeText={setTitle}
          maxLength={100}
          helperText="Ví dụ: Chủ tịch UBND Phường Hải Châu. Để trống nếu cán bộ không ký quyết định xử phạt."
        />
        <FunctionPicker value={functions} onChange={setFunctions} />
      </div>
    </ConfirmDialog>
  );
}

function StatusDialog({
  officer,
  onClose,
  onDone,
  onStale,
}: {
  officer: PlatformOfficer;
  onClose: () => void;
  onDone: (message: string) => void;
  onStale: () => void;
}) {
  const suspending = officer.accountStatus === 'ACTIVE';
  const name = officerName(officer);
  const [text, setText] = useState('');
  const mutation = useMutation({
    mutationFn: () =>
      suspending
        ? platformApi.suspendOfficer(officer.userId, text.trim())
        : platformApi.reactivateOfficer(officer.userId, text.trim() || undefined),
    onSuccess: () =>
      onDone(suspending ? `Đã khoá tài khoản ${name}` : `Đã mở khoá tài khoản ${name}`),
    onError: (error) => {
      if (error instanceof PlatformApiError && error.status === 409) onStale();
    },
  });
  const length = text.trim().length;

  return (
    <ConfirmDialog
      visible
      title={suspending ? `Khoá tài khoản ${name}?` : `Mở khoá tài khoản ${name}?`}
      description={
        suspending
          ? 'Cán bộ bị đăng xuất khỏi mọi thiết bị và không đăng nhập lại được. Hồ sơ, quyết định đã ký vẫn giữ nguyên.'
          : 'Cán bộ đăng nhập lại được bằng mật khẩu hiện tại.'
      }
      confirmLabel={suspending ? 'Khoá tài khoản' : 'Mở khoá'}
      confirmVariant={suspending ? 'danger' : 'approve'}
      confirmDisabled={suspending && (length < 3 || length > 500)}
      busy={mutation.isPending}
      error={mutation.error ? errorText(mutation.error, 'Không thể xử lý yêu cầu.') : undefined}
      onConfirm={() => mutation.mutate()}
      onCancel={onClose}
    >
      <TextField
        label={suspending ? 'Lý do khoá (bắt buộc)' : 'Ghi chú (không bắt buộc)'}
        value={text}
        onChangeText={setText}
        multiline
        maxLength={500}
        helperText={suspending ? '3–500 ký tự, lưu vào nhật ký quản trị.' : undefined}
      />
    </ConfirmDialog>
  );
}

function TitleDialog({
  officer,
  onClose,
  onDone,
}: {
  officer: PlatformOfficer;
  onClose: () => void;
  onDone: (message: string) => void;
}) {
  const [title, setTitle] = useState(officer.sanctionAuthorityTitle ?? '');
  const name = officerName(officer);
  const mutation = useMutation({
    mutationFn: () => platformApi.setSanctionAuthority(officer.userId, title.trim() || null),
    onSuccess: (updated) =>
      onDone(
        updated.sanctionAuthorityTitle
          ? `${name} được ký quyết định xử phạt`
          : `Đã thu hồi thẩm quyền ký của ${name}`,
      ),
  });
  const unchanged = title.trim() === (officer.sanctionAuthorityTitle ?? '');

  return (
    <ConfirmDialog
      visible
      title={`Thẩm quyền ký quyết định: ${name}`}
      description="Chức danh này in dưới quyết định xử phạt và cán bộ không tự sửa được. Xoá trống để thu hồi thẩm quyền."
      confirmLabel={title.trim() ? 'Lưu chức danh' : 'Thu hồi thẩm quyền'}
      confirmVariant={title.trim() ? 'primary' : 'danger'}
      confirmDisabled={unchanged}
      busy={mutation.isPending}
      error={mutation.error ? errorText(mutation.error, 'Không lưu được.') : undefined}
      onConfirm={() => mutation.mutate()}
      onCancel={onClose}
    >
      <TextField
        label="Chức danh"
        value={title}
        onChangeText={setTitle}
        maxLength={100}
        placeholder="Chủ tịch UBND Phường …"
      />
    </ConfirmDialog>
  );
}

function FunctionsDialog({
  officer,
  onClose,
  onDone,
}: {
  officer: PlatformOfficer;
  onClose: () => void;
  onDone: (message: string) => void;
}) {
  const held = officer.functions ?? [];
  const initial = held.length > 0 ? held : OFFICER_FUNCTIONS.map((f) => f.code);
  const [functions, setFunctions] = useState<OfficerFunction[]>(initial);
  const name = officerName(officer);
  const mutation = useMutation({
    mutationFn: () => platformApi.setOfficerFunctions(officer.userId, functions),
    onSuccess: () => onDone(`Đã cập nhật chức năng của ${name}`),
  });
  const unchanged =
    held.length > 0 && functions.length === held.length && functions.every((f) => held.includes(f));

  return (
    <ConfirmDialog
      visible
      title={`Chức năng xử lý hồ sơ: ${name}`}
      description="Tiếp nhận, thẩm định và phê duyệt là ba bước của một hồ sơ. Một người không tự phê duyệt hồ sơ mình đã thẩm định khi phường có từ hai cán bộ."
      confirmLabel="Lưu chức năng"
      confirmDisabled={unchanged || functions.length === 0}
      busy={mutation.isPending}
      error={mutation.error ? errorText(mutation.error, 'Không lưu được.') : undefined}
      onConfirm={() => mutation.mutate()}
      onCancel={onClose}
    >
      <FunctionPicker value={functions} onChange={setFunctions} />
    </ConfirmDialog>
  );
}

function ResetDialog({
  officer,
  onClose,
  onReset,
}: {
  officer: PlatformOfficer;
  onClose: () => void;
  onReset: (credential: OfficerCredential) => void;
}) {
  const mutation = useMutation({
    mutationFn: () => platformApi.resetOfficerPassword(officer.userId),
    onSuccess: onReset,
  });
  return (
    <ConfirmDialog
      visible
      title={`Cấp lại mật khẩu cho ${officerName(officer)}?`}
      description="Mật khẩu cũ hết hiệu lực ngay, cán bộ bị đăng xuất khỏi mọi thiết bị và được mở khoá nếu đang bị chặn do nhập sai. Mật khẩu tạm chỉ hiện một lần."
      confirmLabel="Cấp lại mật khẩu"
      busy={mutation.isPending}
      error={mutation.error ? errorText(mutation.error, 'Không cấp lại được mật khẩu.') : undefined}
      onConfirm={() => mutation.mutate()}
      onCancel={onClose}
    />
  );
}

/** The one time the temporary password is visible; closing the dialog drops it from memory. */
function CredentialDialog({
  credential,
  created,
  onClose,
}: {
  credential: OfficerCredential;
  created: boolean;
  onClose: () => void;
}) {
  const { officer, temporaryPassword } = credential;
  return (
    <ConfirmDialog
      visible
      title={created ? 'Đã tạo tài khoản cán bộ' : 'Đã cấp lại mật khẩu'}
      description="Giao mật khẩu tạm cho cán bộ qua kênh riêng. Sau khi đóng hộp thoại sẽ không xem lại được; quên thì cấp lại."
      confirmLabel="Tôi đã lưu, đóng"
      onConfirm={onClose}
      onCancel={onClose}
    >
      <dl className="grid grid-cols-[auto_1fr] items-center gap-x-md gap-y-1.5 text-body-sm">
        <dt className="text-muted">Cán bộ</dt>
        <dd className="text-right text-text">{officerName(officer)}</dd>
        <dt className="text-muted">Phường</dt>
        <dd className="text-right text-text">{officer.wardName ?? '—'}</dd>
        <dt className="text-muted">Đăng nhập bằng</dt>
        <dd className="text-right font-tabular text-text">{officer.phoneNumber}</dd>
        <dt className="text-muted">Mật khẩu tạm</dt>
        <dd className="flex items-center justify-end gap-xs">
          <code className="rounded-[6px] bg-sunken px-2 py-1 font-tabular text-body-md font-semibold text-text">
            {temporaryPassword}
          </code>
          <CopyButton value={temporaryPassword} what="mật khẩu tạm" size="sm" />
        </dd>
      </dl>
    </ConfirmDialog>
  );
}
