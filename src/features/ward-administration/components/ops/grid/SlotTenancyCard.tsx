import { useQuery } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';

import { Button, Icon, type IconName } from '@/components/common';
import { StatusChip } from '@/components/status';
import { formatPhone } from '@/core/utils/phone';
import { useAuthStore } from '@/store/auth-store';
import {
  errorMessage,
  wardConfigApi,
  type WardSlot,
  type WardSlotContract,
  type WardSlotTenancy,
} from '../../../ward-config-api';
import { InspectorCard, SheetRule } from './fields';
import {
  contractStatusOf,
  dayText,
  daysBetween,
  remaining,
  sentDay,
  termText,
  todayInVietnam,
} from './tenancy-format';

function Fact({ icon, label, children }: { icon: IconName; label: string; children: ReactNode }) {
  return (
    <div className="flex min-w-0 items-start gap-xs">
      <Icon name={icon} size={18} color="currentColor" className="mt-0.5 shrink-0 text-muted" />
      <div className="min-w-0">
        <dt className="text-body-sm text-muted">{label}</dt>
        <dd className="break-words text-body-md font-semibold text-text">{children}</dd>
      </div>
    </div>
  );
}

function Callout({ tone, children }: { tone: 'pending' | 'neutral'; children: ReactNode }) {
  return (
    <div
      className={`flex flex-col gap-xs rounded-[14px] px-sm py-sm text-body-md text-text ${
        tone === 'pending' ? 'bg-[#FFF6E0] dark:bg-[#3A2E10]' : 'bg-sunken'
      }`}
    >
      {children}
    </div>
  );
}

function Tenant({ contract }: { contract: WardSlotContract }) {
  const status = contractStatusOf(contract.contractStatus);
  return (
    <div className="flex flex-col gap-1">
      <div className="flex flex-wrap items-center gap-xs">
        <p className="text-title-sm font-bold text-text">{contract.vendorName}</p>
        <StatusChip label={status.label} tone={status.tone} />
      </div>
      {contract.storefrontName && (
        <p className="flex items-center gap-1 text-body-md text-muted">
          <Icon name="storefront-outline" size={16} color="currentColor" />
          {contract.storefrontName}
        </p>
      )}
      {contract.vendorPhone && (
        <a
          href={`tel:${contract.vendorPhone}`}
          className="flex w-fit items-center gap-1 text-body-md font-semibold text-primary hover:underline"
        >
          <Icon name="phone-outline" size={16} color="currentColor" />
          {formatPhone(contract.vendorPhone)}
        </a>
      )}
    </div>
  );
}

function CurrentContract({ tenancy, today }: { tenancy: WardSlotTenancy; today: string }) {
  const contract = tenancy.current!;
  const term = daysBetween(contract.startDate, contract.endDate);
  const left = remaining(contract.endDate, today);
  const renewal = tenancy.openRenewal;
  return (
    <>
      <Tenant contract={contract} />
      <dl className="grid grid-cols-1 gap-sm sm:grid-cols-2">
        <Fact icon="calendar-clock-outline" label="Thời hạn thuê">
          {dayText(contract.startDate)} – {dayText(contract.endDate)}
        </Fact>
        <Fact icon="file-document-outline" label="Thuê trong">
          {termText(term)}
        </Fact>
        <Fact icon="calendar-clock-outline" label="Hết hạn">
          <span className="flex flex-wrap items-center gap-xs">
            {dayText(contract.endDate)}
            <StatusChip label={left.text} tone={left.tone} />
          </span>
        </Fact>
        <Fact icon="history" label="Gia hạn">
          {contract.renewalCount > 0 ? `Đã gia hạn ${contract.renewalCount} lần` : 'Chưa gia hạn'}
        </Fact>
      </dl>
      {renewal && (
        <Callout tone="pending">
          <p className="font-semibold">
            Đang xin gia hạn thêm {termText(renewal.requestedTermDays)}
          </p>
          <p>
            Hết hạn mới nếu được duyệt: <b>{dayText(renewal.proposedEndDate)}</b> (gửi ngày{' '}
            {sentDay(renewal.createdAt)}).
          </p>
          <Link
            to={`/ward/inbox/renewals/${renewal.renewalId}`}
            className="flex w-fit items-center gap-1 font-semibold text-primary hover:underline"
          >
            Xem hồ sơ gia hạn
            <Icon name="chevron-right" size={16} color="currentColor" />
          </Link>
        </Callout>
      )}
      <Link
        to={`/ward/finance/${contract.contractId}`}
        className="flex w-fit items-center gap-1 text-body-md font-semibold text-primary hover:underline"
      >
        Xem hợp đồng và các khoản thu
        <Icon name="chevron-right" size={16} color="currentColor" />
      </Link>
    </>
  );
}

function NoContract({ slot, tenancy }: { slot: WardSlot; tenancy: WardSlotTenancy }) {
  const application = tenancy.openApplication;
  if (application)
    return (
      <Callout tone="pending">
        <p className="font-semibold">Đơn thuê đang chờ duyệt: {application.vendorName}</p>
        <p>
          Xin thuê {termText(application.requestedTermDays)}, gửi ngày{' '}
          {sentDay(application.createdAt)}.
        </p>
        <Link
          to={`/ward/inbox/rental-applications/${application.applicationId}`}
          className="flex w-fit items-center gap-1 font-semibold text-primary hover:underline"
        >
          Xem đơn thuê
          <Icon name="chevron-right" size={16} color="currentColor" />
        </Link>
      </Callout>
    );
  return (
    <Callout tone="neutral">
      <p>
        {slot.status === 'SUSPENDED'
          ? 'Ô đang tạm ngưng, không có ai thuê.'
          : 'Ô chưa có ai thuê. Hộ kinh doanh có thể xin thuê ô này trên bản đồ ô.'}
      </p>
    </Callout>
  );
}

function PastTenants({ past }: { past: WardSlotContract[] }) {
  if (past.length === 0) return null;
  return (
    <>
      <SheetRule>Người thuê trước</SheetRule>
      <ul className="flex flex-col divide-y divide-border">
        {past.map((c) => {
          const status = contractStatusOf(c.contractStatus);
          return (
            <li key={c.contractId} className="flex flex-wrap items-center gap-x-sm gap-y-1 py-xs">
              <Link
                to={`/ward/finance/${c.contractId}`}
                className="font-semibold text-text hover:text-primary hover:underline"
              >
                {c.vendorName}
              </Link>
              <span className="text-body-sm text-muted">
                {dayText(c.startDate)} – {dayText(c.endDate)}
                {c.renewalCount > 0 ? ` · gia hạn ${c.renewalCount} lần` : ''}
              </span>
              <StatusChip label={status.label} tone={status.tone} />
            </li>
          );
        })}
      </ul>
    </>
  );
}

/** Who rents the slot, for how long, until when, and any renewal or application waiting. */
export function SlotTenancyCard({ slot, now }: { slot: WardSlot; now?: Date }) {
  const userId = useAuthStore((state) => state.user?.id);
  const tenancy = useQuery({
    // Under the ward's key, so a saved change to the slot reloads it too.
    queryKey: ['ward', userId, 'slot-tenancy', slot.slotId],
    queryFn: () => wardConfigApi.slotTenancy(slot.slotId),
  });
  const today = todayInVietnam(now);

  return (
    <InspectorCard eyebrow="Thuê ô" title="Người thuê">
      {tenancy.isPending && (
        <div className="flex flex-col gap-xs" aria-label="Đang tải người thuê">
          <div className="sb-shimmer h-5 w-1/2 rounded-full bg-sunken" />
          <div className="sb-shimmer h-4 w-2/3 rounded-full bg-sunken" />
          <div className="sb-shimmer h-4 w-1/3 rounded-full bg-sunken" />
        </div>
      )}
      {tenancy.error && (
        <div className="flex flex-col gap-xs">
          <p role="alert" className="text-body-md text-text">
            Không tải được thông tin thuê: {errorMessage(tenancy.error)}
          </p>
          <Button
            label="Thử lại"
            variant="outline"
            fullWidth={false}
            onPress={() => void tenancy.refetch()}
          />
        </div>
      )}
      {tenancy.data &&
        (tenancy.data.current ? (
          <CurrentContract tenancy={tenancy.data} today={today} />
        ) : (
          <NoContract slot={slot} tenancy={tenancy.data} />
        ))}
      {tenancy.data && <PastTenants past={tenancy.data.past} />}
    </InspectorCard>
  );
}
