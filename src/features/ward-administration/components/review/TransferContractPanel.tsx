import { useState, type ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';

import { Button, Icon, Money } from '@/components/common';
import { showToast } from '@/components/feedback';
import { StatusChip } from '@/components/status';
import type { StatusTone } from '@/theme';
import { errorMessage } from '@/core/api';
import { saveFile } from '@/core/utils/save-file';
import { formatAreaSqm, formatHours, formatSize } from '@/features/sidewalk-slots/slot-format';
import { BUSINESS_CATEGORY_LABELS } from '@/features/sidewalk-slots/slot-stats';
import { useAuthStore } from '@/store/auth-store';
import { SlotLocationMap } from '../ops/grid/SlotLocationMap';
import { wardApi, type WardTransferDetail, type WardTransferParty } from '../../ward-api';
import { wardConfigApi } from '../../ward-config-api';

const formatDate = (iso: string | null) =>
  iso ? new Date(iso.length === 10 ? `${iso}T00:00:00` : iso).toLocaleDateString('vi-VN') : '—';

const VENDOR_TYPES: Record<string, string> = {
  ITINERANT: 'Bán hàng lưu động',
  FIXED_STOREFRONT: 'Cửa hàng cố định',
};

/**
 * WARD-12: everything beside a transfer request the officer reads before deciding it -- where
 * the slot is, the contract being handed over (with its file), both households, and what has
 * been billed, paid and is still owed on it.
 */
export function TransferContractPanel({
  transferId,
  detail,
}: {
  transferId: string;
  detail: WardTransferDetail;
}) {
  return (
    <div className="flex flex-col gap-md">
      <TransferSlotMap detail={detail} />
      <ContractCard transferId={transferId} detail={detail} />
      <PartiesCard from={detail.from} to={detail.to} />
      <MoneyCard detail={detail} />
    </div>
  );
}

/** The slot on its street among the zone's other slots, from the ward's own grid. */
function TransferSlotMap({ detail }: { detail: WardTransferDetail }) {
  const navigate = useNavigate();
  const userId = useAuthStore((state) => state.user?.id);
  const [shown, setShown] = useState(true);
  // Same key as the occupancy board and the slot page, so it opens warm when they were visited.
  const grid = useQuery({
    queryKey: ['ward', userId, 'slot-grid', null],
    queryFn: () => wardConfigApi.slotGrid(),
    enabled: shown,
  });
  const slot = grid.data?.slots.find((s) => s.slotId === detail.slot.slotId);
  const { latitude, longitude } = detail.slot;
  const googleMaps = `https://www.google.com/maps?q=${latitude},${longitude}`;

  if (shown && slot && grid.data)
    return (
      <SlotLocationMap
        slot={slot}
        slots={grid.data.slots}
        features={grid.data.features}
        onPickSlot={(picked) => navigate(`/ward/slots/${picked.slotId}`)}
        onClose={() => setShown(false)}
      />
    );

  return (
    <section
      aria-label={`Vị trí ô ${detail.slot.slotCode}`}
      className="flex flex-wrap items-center justify-between gap-sm rounded-[20px] bg-card px-md py-sm shadow-card ring-1 ring-border"
    >
      <div className="min-w-0">
        <p className="text-body-xs font-semibold uppercase tracking-[0.06em] text-muted">
          Vị trí ô
        </p>
        <p className="font-sign text-[18px] font-bold text-text">
          {detail.slot.slotCode} · {detail.slot.zoneName}
        </p>
        <p className="text-body-sm text-muted">
          {latitude.toFixed(6)}, {longitude.toFixed(6)} ·{' '}
          <a
            href={googleMaps}
            target="_blank"
            rel="noreferrer"
            className="font-semibold text-primary hover:underline"
          >
            Mở Google Maps
          </a>
          {shown && grid.isPending ? ' · Đang tải bản đồ…' : null}
          {shown && (grid.isError || (grid.data && !slot))
            ? ' · Không tải được bản đồ lưới ô của phường.'
            : null}
        </p>
      </div>
      {!shown ? (
        <Button
          label="Xem trên bản đồ"
          variant="outline"
          fullWidth={false}
          icon={<Icon name="map-marker-outline" size={18} color="currentColor" />}
          onPress={() => setShown(true)}
        />
      ) : null}
    </section>
  );
}

function Card({
  title,
  action,
  children,
}: {
  title: string;
  action?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className="flex flex-col gap-sm rounded-[20px] bg-card p-md shadow-card ring-1 ring-border md:p-lg">
      <div className="flex flex-wrap items-center justify-between gap-sm">
        <h2 className="font-sign text-[18px] font-bold text-text">{title}</h2>
        {action}
      </div>
      {children}
    </section>
  );
}

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-0.5 rounded-[12px] bg-bg px-sm py-xs ring-1 ring-inset ring-border">
      <dt className="text-body-xs text-muted">{label}</dt>
      <dd className="text-[15px] font-semibold leading-snug text-text">{children}</dd>
    </div>
  );
}

/** The contract being handed over: its term, price and slot, and the contract file itself. */
function ContractCard({ transferId, detail }: { transferId: string; detail: WardTransferDetail }) {
  const navigate = useNavigate();
  const [downloading, setDownloading] = useState(false);
  const s = detail.slot;
  const size = [
    formatSize(s.widthMeters, s.lengthMeters),
    formatAreaSqm(s.widthMeters, s.lengthMeters),
  ]
    .filter(Boolean)
    .join(' · ');
  const monthly = s.rentalMode === 'STANDARD';

  const download = async () => {
    if (downloading) return;
    setDownloading(true);
    try {
      saveFile(
        await wardApi.transferContractDocument(transferId),
        `HopDongThueO_${detail.contractId}.docx`,
      );
    } catch (err) {
      showToast(errorMessage(err));
    } finally {
      setDownloading(false);
    }
  };

  return (
    <Card
      title={`Hợp đồng thuê ô #${detail.contractId}`}
      action={<StatusChip code={detail.contractStatus} />}
    >
      <dl className="grid grid-cols-1 gap-xs sm:grid-cols-2 xl:grid-cols-3">
        <Row label="Thời hạn">
          <span className="font-tabular">
            {formatDate(detail.startDate)} – {formatDate(detail.endDate)}
          </span>
          <span className="block text-body-sm font-normal text-muted">{detail.termDays} ngày</span>
        </Row>
        <Row label="Ngày lập hợp đồng">
          <span className="font-tabular">{formatDate(detail.contractCreatedAt)}</span>
        </Row>
        <Row label={monthly ? 'Giá thuê / tháng' : 'Giá thuê / ngày'}>
          <Money
            amountVnd={monthly ? s.monthlyPrice : s.pricePerDay}
            className="font-sign font-bold"
          />
          {s.priceSetForSlot ? (
            <span className="block text-body-sm font-normal text-muted">Giá riêng của ô</span>
          ) : null}
        </Row>
        <Row label="Khu / tuyến">
          {s.zoneName}
          {s.zoneCode ? ` (${s.zoneCode})` : ''}
        </Row>
        <Row label="Kích thước">{size || '—'}</Row>
        <Row label="Giờ bán">{formatHours(s.openFrom, s.openTo)}</Row>
        {s.businessCategory ? (
          <Row label="Ngành hàng">
            {BUSINESS_CATEGORY_LABELS[
              s.businessCategory as keyof typeof BUSINESS_CATEGORY_LABELS
            ] ?? s.businessCategory}
          </Row>
        ) : null}
        <Row label="Bên nhận đồng ý lúc">
          {detail.acceptedAt ? new Date(detail.acceptedAt).toLocaleString('vi-VN') : 'Chưa đồng ý'}
        </Row>
      </dl>
      <div className="flex flex-wrap gap-sm">
        <Button
          label="Tải hợp đồng (.docx)"
          variant="outline"
          fullWidth={false}
          loading={downloading}
          icon={<Icon name="download" size={18} color="currentColor" />}
          onPress={() => void download()}
        />
        <Button
          label="Mở trang ô"
          variant="ghost"
          fullWidth={false}
          icon={<Icon name="arrow-right" size={18} color="currentColor" />}
          onPress={() => navigate(`/ward/slots/${s.slotId}`)}
        />
      </div>
    </Card>
  );
}

function PartiesCard({ from, to }: { from: WardTransferParty; to: WardTransferParty }) {
  return (
    <Card title="Hai bên chuyển nhượng">
      <div className="grid gap-sm md:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] md:items-stretch">
        <Party role="Bên chuyển (đang giữ hợp đồng)" party={from} />
        <span aria-hidden="true" className="flex items-center justify-center text-muted md:px-xs">
          <Icon
            name="arrow-right"
            size={22}
            color="currentColor"
            className="rotate-90 md:rotate-0"
          />
        </span>
        <Party role="Bên nhận" party={to} />
      </div>
    </Card>
  );
}

function Party({ role, party }: { role: string; party: WardTransferParty }) {
  return (
    <div className="flex flex-col gap-1 rounded-[14px] bg-bg p-sm ring-1 ring-inset ring-border">
      <p className="text-body-xs font-semibold uppercase tracking-[0.04em] text-muted">{role}</p>
      <p className="text-[16px] font-semibold text-text">
        {party.businessName ?? party.fullName ?? `Hộ #${party.vendorId}`}
      </p>
      {party.businessName && party.fullName ? (
        <p className="text-body-sm text-text">Chủ hộ: {party.fullName}</p>
      ) : null}
      {party.phone ? (
        <a
          href={`tel:${party.phone}`}
          className="inline-flex w-fit items-center gap-1 text-body-sm font-semibold text-primary hover:underline"
        >
          <Icon name="phone-outline" size={15} color="currentColor" />
          {party.phone}
        </a>
      ) : null}
      {party.businessAddress ? (
        <p className="text-body-sm text-muted">{party.businessAddress}</p>
      ) : null}
      <div className="mt-1 flex flex-wrap items-center gap-xs">
        {party.vendorType ? (
          <span className="rounded-full bg-card px-sm py-0.5 text-body-xs text-text ring-1 ring-border">
            {VENDOR_TYPES[party.vendorType] ?? party.vendorType}
          </span>
        ) : null}
        {party.registrationStatus ? (
          <StatusChip code={party.registrationStatus} />
        ) : (
          <span className="text-body-xs text-muted">Chưa có hồ sơ kinh doanh trong phường</span>
        )}
      </div>
    </div>
  );
}

/** A fee instalment's state in a payer's words (the shared labels read "Chờ duyệt" for PENDING). */
function feeStatus(status: string): { label: string; tone: StatusTone } {
  switch (status) {
    case 'PAID':
      return { label: 'Đã nộp', tone: 'ok' };
    case 'OVERDUE':
      return { label: 'Quá hạn', tone: 'danger' };
    case 'CANCELLED':
      return { label: 'Đã huỷ', tone: 'neutral' };
    default:
      return { label: 'Chờ nộp', tone: 'pending' };
  }
}

/** What the contract has billed, what came in, what is still owed (fees and fines). */
function MoneyCard({ detail }: { detail: WardTransferDetail }) {
  const m = detail.money;
  const owed = m.feesOutstanding + m.penaltiesUnpaid;
  return (
    <Card title="Phí, tiền cọc và tiền phạt">
      <dl className="grid grid-cols-2 gap-xs md:grid-cols-3">
        <Row label="Tổng phí theo lịch">
          <Money amountVnd={m.feesBilled} />
        </Row>
        <Row label="Đã nộp">
          <Money amountVnd={m.feesPaid} />
        </Row>
        <Row label="Phí chưa nộp">
          <span className={m.feesOutstanding > 0 ? 'text-[#8F1717] dark:text-[#FF9A90]' : ''}>
            <Money amountVnd={m.feesOutstanding} />
          </span>
          {m.overdueInstalments > 0 ? (
            <span className="block text-body-sm font-normal text-[#8F1717] dark:text-[#FF9A90]">
              {m.overdueInstalments} kỳ quá hạn
            </span>
          ) : null}
        </Row>
        <Row label="Tiền đặt cọc">
          <Money amountVnd={m.deposit} />
        </Row>
        <Row label="Tiền phạt chưa nộp">
          <span className={m.penaltiesUnpaid > 0 ? 'text-[#8F1717] dark:text-[#FF9A90]' : ''}>
            <Money amountVnd={m.penaltiesUnpaid} />
          </span>
        </Row>
        <Row label="Vi phạm trong hợp đồng">{detail.violationCount}</Row>
      </dl>
      <p
        className={`rounded-[12px] px-sm py-xs text-body-sm font-semibold ${
          owed > 0
            ? 'bg-[#FDEBEA] text-[#8F1717] dark:bg-[#3A1414] dark:text-[#FF9A90]'
            : 'bg-[#E6F6EC] text-[#0B5D33] dark:bg-[#10301F] dark:text-[#8BE3B0]'
        }`}
      >
        {owed > 0
          ? 'Ô còn phí hoặc tiền phạt chưa nộp: chưa được duyệt chuyển nhượng.'
          : 'Ô không còn nợ phí hay tiền phạt.'}
      </p>
      {detail.instalments.length > 0 ? (
        <div className="overflow-x-auto rounded-[14px] ring-1 ring-border">
          <table className="w-full min-w-[420px] border-collapse text-left text-body-sm">
            <caption className="sr-only">Lịch nộp phí của hợp đồng</caption>
            <thead>
              <tr className="border-b border-border bg-bg text-body-xs font-semibold text-muted">
                <th scope="col" className="px-sm py-xs">
                  Kỳ
                </th>
                <th scope="col" className="px-sm py-xs">
                  Hạn nộp
                </th>
                <th scope="col" className="px-sm py-xs text-right">
                  Số tiền
                </th>
                <th scope="col" className="px-sm py-xs">
                  Trạng thái
                </th>
              </tr>
            </thead>
            <tbody>
              {detail.instalments.map((item, i) => (
                <tr key={`${item.dueDate}-${i}`} className="border-t border-border">
                  <td className="px-sm py-xs font-tabular">{i + 1}</td>
                  <td className="px-sm py-xs font-tabular">{formatDate(item.dueDate)}</td>
                  <td className="px-sm py-xs text-right font-tabular">
                    <Money amountVnd={item.amount} />
                    {item.depositAmount > 0 ? (
                      <span className="block text-body-xs text-muted">
                        gồm cọc {item.depositAmount.toLocaleString('vi-VN')} đ
                      </span>
                    ) : null}
                  </td>
                  <td className="px-sm py-xs">
                    <StatusChip {...feeStatus(item.status)} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <p className="text-body-sm text-muted">Hợp đồng chưa có lịch nộp phí.</p>
      )}
    </Card>
  );
}
