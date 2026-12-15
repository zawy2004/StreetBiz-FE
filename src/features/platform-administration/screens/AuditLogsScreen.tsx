import { useId, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { keepPreviousData, useQuery } from '@tanstack/react-query';

import { Button, Pagination } from '@/components/common';
import { EmptyState, ErrorState, Skeleton } from '@/components/feedback';
import { Dropdown, dropdownFieldClass, FilterChips, TextField } from '@/components/forms';
import { AppHeader, Screen } from '@/components/layout';
import { ROLE_LABELS } from '@/core/types/role';
import { useDebouncedValue } from '@/hooks/useDebouncedValue';
import { auditActionLabel, auditEntityLabel, formatAuditDetails } from '../components/audit-labels';
import { formatDateTime } from '../components/admin-format';
import { PlatformConnection } from '../components/PlatformConnection';
import {
  platformApi,
  PlatformApiError,
  type AuditLogEntry,
  type AuditLogParams,
} from '../platform-api';

type RoleFilter = 'ALL' | AuditLogEntry['actorRole'];

const PAGE_SIZE = 50;

const positive = (value: string | null) => {
  const n = Number(value);
  return Number.isInteger(n) && n > 0 ? n : undefined;
};

const dateClass = 'h-12 rounded-sm border border-border bg-card px-sm text-body-md text-text';

export function AuditLogsScreen() {
  return (
    <PlatformConnection>
      <AuditLogsContent />
    </PlatformConnection>
  );
}

function AuditLogsContent() {
  // A link from an account or a record can open the page already narrowed to it.
  const [searchParams] = useSearchParams();
  const [actorUserId, setActorUserId] = useState(positive(searchParams.get('actorUserId')));
  const [entityId, setEntityId] = useState(positive(searchParams.get('entityId')));
  const [entityType, setEntityType] = useState(searchParams.get('entityType') ?? '');
  const [action, setAction] = useState(searchParams.get('action') ?? '');
  const [role, setRole] = useState<RoleFilter>('ALL');
  const [actor, setActor] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [signIns, setSignIns] = useState(false);
  const [page, setPage] = useState(1);
  const ids = { action: useId(), entity: useId(), from: useId(), to: useId() };

  const q = useDebouncedValue(actor.trim(), 300);
  const rangeInvalid = Boolean(from && to && from > to);
  const params: AuditLogParams = {
    actorUserId,
    actorRole: role === 'ALL' ? undefined : role,
    actor: q || undefined,
    action: action || undefined,
    entityType: entityType || undefined,
    entityId,
    from: from || undefined,
    to: to || undefined,
    includeSignIns: signIns ? 'true' : undefined,
    page,
    pageSize: PAGE_SIZE,
  };
  const logs = useQuery({
    queryKey: ['platform', 'audit-logs', params],
    queryFn: () => platformApi.auditLogs(params),
    placeholderData: keepPreviousData,
    enabled: !rangeInvalid,
  });
  const facets = useQuery({
    queryKey: ['platform', 'audit-logs', 'facets', signIns],
    queryFn: () => platformApi.auditLogFacets(signIns),
    staleTime: 60_000,
  });

  const change =
    <T,>(set: (value: T) => void) =>
    (value: T) => {
      set(value);
      setPage(1);
    };
  const filtered = Boolean(
    actorUserId || entityId || entityType || action || role !== 'ALL' || q || from || to || signIns,
  );
  const clear = () => {
    setActorUserId(undefined);
    setEntityId(undefined);
    setEntityType('');
    setAction('');
    setRole('ALL');
    setActor('');
    setFrom('');
    setTo('');
    setSignIns(false);
    setPage(1);
  };

  const data = logs.data;
  const totalPages = data ? Math.max(1, Math.ceil(data.totalCount / data.pageSize)) : 1;

  return (
    <Screen width="wide">
      <AppHeader
        title="Nhật ký hệ thống"
        subtitle="Ai đã làm gì, với hồ sơ nào, lúc nào: duyệt hồ sơ, xử phạt, thu phí, khoá tài khoản, xuất báo cáo… Mọi thao tác đều được ghi lại và không sửa được."
      />

      <div className="overflow-hidden rounded-[20px] bg-card shadow-card ring-1 ring-border/80">
        <div className="flex flex-col gap-sm border-b border-border px-md py-sm">
          <div className="grid gap-sm md:grid-cols-2 xl:grid-cols-4">
            <TextField
              label="Người thực hiện"
              value={actor}
              onChangeText={change(setActor)}
              placeholder="Tên hoặc số điện thoại"
              maxLength={100}
            />
            <div className="flex flex-col gap-2xs">
              <label htmlFor={ids.action} className="text-label text-text">
                Hành động
              </label>
              <Dropdown
                id={ids.action}
                ariaLabel="Hành động"
                value={action}
                options={[
                  { value: '', label: 'Mọi hành động' },
                  ...(facets.data?.actions ?? []).map((facet) => ({
                    value: facet.value,
                    label: `${auditActionLabel(facet.value)} · ${facet.value} (${facet.count})`,
                  })),
                  ...(action && !facets.data?.actions.some((f) => f.value === action)
                    ? [{ value: action, label: auditActionLabel(action) }]
                    : []),
                ]}
                onChange={change(setAction)}
                searchPlaceholder="Tìm hành động, không cần dấu…"
                menuMinWidth={320}
                triggerClassName={dropdownFieldClass()}
                chevronClassName="text-muted"
              />
            </div>
            <div className="flex flex-col gap-2xs">
              <label htmlFor={ids.entity} className="text-label text-text">
                Loại hồ sơ
              </label>
              <Dropdown
                id={ids.entity}
                ariaLabel="Loại hồ sơ"
                value={entityType}
                options={[
                  { value: '', label: 'Mọi loại' },
                  ...(facets.data?.entityTypes ?? []).map((facet) => ({
                    value: facet.value,
                    label: `${auditEntityLabel(facet.value)} (${facet.count})`,
                  })),
                  ...(entityType && !facets.data?.entityTypes.some((f) => f.value === entityType)
                    ? [{ value: entityType, label: auditEntityLabel(entityType) }]
                    : []),
                ]}
                onChange={(v) => {
                  change(setEntityType)(v);
                  setEntityId(undefined);
                }}
                searchPlaceholder="Tìm loại hồ sơ, không cần dấu…"
                menuMinWidth={280}
                triggerClassName={dropdownFieldClass()}
                chevronClassName="text-muted"
              />
            </div>
            <div className="flex items-end gap-xs">
              <div className="flex min-w-0 flex-1 flex-col gap-2xs">
                <label htmlFor={ids.from} className="text-label text-text">
                  Từ ngày
                </label>
                <input
                  id={ids.from}
                  type="date"
                  value={from}
                  max={to || undefined}
                  onChange={(e) => change(setFrom)(e.target.value)}
                  className={dateClass}
                />
              </div>
              <div className="flex min-w-0 flex-1 flex-col gap-2xs">
                <label htmlFor={ids.to} className="text-label text-text">
                  Đến ngày
                </label>
                <input
                  id={ids.to}
                  type="date"
                  value={to}
                  min={from || undefined}
                  onChange={(e) => change(setTo)(e.target.value)}
                  className={dateClass}
                />
              </div>
            </div>
          </div>
          <div className="flex flex-col gap-xs lg:flex-row lg:items-center lg:justify-between">
            <FilterChips
              value={role}
              onChange={change(setRole)}
              options={[
                { value: 'ALL', label: 'Mọi vai trò' },
                { value: 'PLATFORM_ADMIN', label: ROLE_LABELS.PLATFORM_ADMIN },
                { value: 'WARD_AUTHORITY', label: ROLE_LABELS.WARD_AUTHORITY },
                { value: 'VENDOR', label: ROLE_LABELS.VENDOR },
                { value: 'CUSTOMER', label: ROLE_LABELS.CUSTOMER },
              ]}
            />
            <div className="flex flex-wrap items-center gap-sm">
              <label className="flex items-center gap-xs text-body-sm text-text">
                <input
                  type="checkbox"
                  checked={signIns}
                  onChange={(e) => change(setSignIns)(e.target.checked)}
                  className="h-4 w-4 accent-[rgb(var(--c-primary))]"
                />
                Gồm cả đăng nhập
              </label>
              {filtered ? (
                <Button
                  label="Xoá bộ lọc"
                  variant="outline"
                  size="sm"
                  fullWidth={false}
                  onPress={clear}
                />
              ) : null}
            </div>
          </div>
          {actorUserId || entityId ? (
            <p className="text-body-sm text-muted">
              Đang xem{actorUserId ? ` thao tác của người dùng #${actorUserId}` : ''}
              {entityId ? ` trên ${auditEntityLabel(entityType)} #${entityId}` : ''}.
            </p>
          ) : null}
          {rangeInvalid ? (
            <p role="alert" className="text-body-sm text-error">
              Ngày kết thúc phải sau ngày bắt đầu.
            </p>
          ) : null}
        </div>

        {logs.isPending && !rangeInvalid ? (
          <div role="status" aria-label="Đang tải nhật ký" className="flex flex-col gap-sm p-md">
            {[0, 1, 2, 3].map((i) => (
              <Skeleton key={i} className="h-12 w-full" />
            ))}
          </div>
        ) : logs.isError ? (
          <ErrorState
            message={
              logs.error instanceof PlatformApiError
                ? logs.error.message
                : 'Không tải được nhật ký.'
            }
            onRetry={() => void logs.refetch()}
          />
        ) : !data || data.items.length === 0 ? (
          <EmptyState
            icon="receipt-text-outline"
            title={filtered ? 'Không có thao tác nào khớp bộ lọc' : 'Chưa có thao tác nào được ghi'}
            action={
              filtered ? (
                <Button label="Xoá bộ lọc" variant="outline" fullWidth={false} onPress={clear} />
              ) : undefined
            }
          />
        ) : (
          <ol aria-label="Nhật ký thao tác" className="divide-y divide-border">
            {data.items.map((entry) => (
              <AuditRow
                key={entry.auditId}
                entry={entry}
                onActor={() => {
                  setActorUserId(entry.actorUserId);
                  setPage(1);
                }}
                onRecord={() => {
                  setEntityType(entry.entityType);
                  setEntityId(entry.entityId);
                  setPage(1);
                }}
              />
            ))}
          </ol>
        )}
      </div>

      {data && data.totalCount > 0 ? (
        <Pagination
          page={page}
          totalPages={totalPages}
          onChange={setPage}
          busy={logs.isFetching}
          caption={`Thao tác ${(page - 1) * data.pageSize + 1}–${(page - 1) * data.pageSize + data.items.length} trên ${data.totalCount}`}
        />
      ) : null}
    </Screen>
  );
}

function AuditRow({
  entry,
  onActor,
  onRecord,
}: {
  entry: AuditLogEntry;
  onActor: () => void;
  onRecord: () => void;
}) {
  const details = formatAuditDetails(entry.details);
  const actorName = entry.actorName?.trim() || `Người dùng #${entry.actorUserId}`;
  return (
    <li className="flex flex-col gap-xs px-md py-sm lg:flex-row lg:gap-md">
      <time
        dateTime={entry.createdAt}
        className="shrink-0 font-tabular text-body-sm text-muted lg:w-[150px] lg:pt-0.5"
      >
        {formatDateTime(entry.createdAt)}
      </time>
      <div className="min-w-0 flex-1">
        <p className="text-[15px] font-semibold text-text">
          {auditActionLabel(entry.action)}{' '}
          <code className="ml-1 rounded-[4px] bg-sunken px-1 text-[12px] font-normal text-muted">
            {entry.action}
          </code>
        </p>
        <p className="mt-0.5 text-body-sm text-muted">
          <button
            type="button"
            onClick={onActor}
            title="Chỉ xem thao tác của người này"
            className="font-medium text-text underline-offset-2 hover:underline"
          >
            {actorName}
          </button>{' '}
          · {ROLE_LABELS[entry.actorRole] ?? entry.actorRole}
          {entry.actorWardName ? ` · ${entry.actorWardName}` : ''} ·{' '}
          <span className="font-tabular">{entry.actorMaskedPhone}</span> ·{' '}
          <button
            type="button"
            onClick={onRecord}
            title="Xem mọi thao tác trên hồ sơ này"
            className="text-primary underline-offset-2 hover:underline"
          >
            {auditEntityLabel(entry.entityType)} #{entry.entityId}
          </button>
        </p>
        {details ? (
          <details className="mt-xs">
            <summary className="cursor-pointer text-body-sm text-muted hover:text-text">
              Chi tiết
            </summary>
            <pre className="mt-xs max-h-[240px] overflow-auto whitespace-pre-wrap break-words rounded-[10px] bg-sunken p-sm text-[12px] leading-5 text-text">
              {details}
            </pre>
          </details>
        ) : null}
      </div>
    </li>
  );
}
