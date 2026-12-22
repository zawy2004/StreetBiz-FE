import { useEffect, useId, useState, type CSSProperties } from 'react';
import { useNavigate } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { Button, formatVnd, Icon } from '@/components/common';
import { ConfirmDialog, showToast } from '@/components/feedback';
import { SegmentedControl, SelectField, TextField } from '@/components/forms';
import { AppHeader, Screen, Section } from '@/components/layout';
import { StatusChip } from '@/components/status';
import { env } from '@/core/config/env';
import { useAuthStore } from '@/store/auth-store';
import { AiSuggestionCard } from '../components/AiSuggestionCard';
import {
  DateInput,
  MetersInput,
  MoneyInput,
  PercentInput,
  SuggestInput,
  TimeInput,
} from '../components/ConfigFields';
import type { MapPoint } from '../components/SlotGridMap';
import { MIN_STRETCH_METERS } from '../components/ops/grid/street-axis';
import { namesNear } from '../components/ops/schedule/segment-ends';
import { WardGate } from '../components/WardGate';
import {
  ConflictBand,
  EditorGroup,
  ImpactReceipt,
  IntroNote,
  PricingSummaryLine,
  SaveDock,
  SelectPrompt,
  ZoningGuide,
} from '../components/ops/schedule/PricingParts';
import {
  fullDateVn,
  prefersReducedMotion,
  shortDateVn,
  vndInline,
} from '../components/ops/schedule/schedule-format';
import {
  EmptySignArt,
  SignSkeleton,
  SignTag,
  ZoneTariffSign,
} from '../components/ops/schedule/TariffSign';
import {
  distanceMeters,
  errorMessage,
  hhmm,
  isConflict,
  toApiTime,
  todayVn,
  wardConfigApi,
  type UpsertZoneRequest,
  type WardZone,
  type ZoneFeeComponentInput,
  type ZoneImpactPreview,
} from '../ward-config-api';
import {
  areaWidthError,
  dayPriceError,
  deadlineError,
  discountError,
  eventLengthError,
  feeAmountError,
  feeAmountMax,
  lastEventDay,
  hoursTooShortError,
  monthPriceError,
  ZONE_LIMITS,
} from '../components/ops/schedule/zone-limits';
import { formatPercent } from '@/features/sidewalk-slots/slot-format';

const INTRO =
  'Giá thuê tính theo khu vực. Muốn định giá khác nhau theo vị trí (ví dụ đoạn gần ngã tư và đoạn trong hẻm), hãy chia thành nhiều khu vực nhỏ theo đoạn đường.';

const ENDS_TIP =
  'Gợi ý lấy từ nút giao, số nhà hoặc địa danh gần hai đầu đoạn trên bản đồ. Bấm mũi tên để chọn tên khác, hoặc tự nhập.';

// A new zone with no end tapped yet: where to tap.
const TAP_FROM_TIP = 'Chạm điểm đầu của đường trên bản đồ để gợi ý tên, hoặc tự nhập.';
const TAP_TO_TIP = 'Chạm điểm cuối của đường trên bản đồ để gợi ý tên, hoặc tự nhập.';

/** WARD-02: price per day, trading hours and reference fees of each zone. */
export function PricingScheduleScreen() {
  return (
    <WardGate>
      <PricingContent />
    </WardGate>
  );
}

/**
 * The ward's posted tariff board: one sign per zone (price, hours as a 24-hour
 * strip, how full, which document allows it) on the left, the chosen zone's
 * editor on the right from 1280px, below the signs on smaller screens.
 */
function PricingContent() {
  const userId = useAuthStore((state) => state.user?.id);
  const queryKey = ['ward', userId, 'zones'];
  const zones = useQuery({ queryKey, queryFn: wardConfigApi.listZones });
  const [selected, setSelected] = useState<number | null>(null);
  const navigate = useNavigate();
  // A zone is made on the map: its two taps are its centre line, and its area the rectangle along
  // it. This screen has no map, so "Tạo khu vực" opens the slot grid with the new-zone form.
  const createOnMap = () => navigate('/ward/slots/editor?newZone=1');
  // Display only: the zone whose save just hit a 409, so its reloaded editor can say why.
  const [conflictZone, setConflictZone] = useState<number | null>(null);
  const headingId = useId();

  // Opening an editor moves focus to its title; below 1280px the editor sits under
  // the signs, so it is also scrolled into view.
  useEffect(() => {
    if (selected == null) return;
    const heading = document.getElementById(headingId);
    if (!heading) return;
    heading.focus({ preventScroll: true });
    const wide =
      typeof window.matchMedia === 'function' && window.matchMedia('(min-width: 1280px)').matches;
    if (!wide)
      heading.scrollIntoView?.({
        block: 'start',
        behavior: prefersReducedMotion() ? 'auto' : 'smooth',
      });
  }, [selected, headingId]);

  if (zones.isPending)
    return (
      <Screen width="wide">
        <p role="status" className="text-body-md text-muted">
          Đang tải khu vực…
        </p>
        <div aria-hidden="true" className="flex flex-wrap gap-md">
          <div className="sb-shimmer h-7 w-24 rounded-sm" />
          <div className="sb-shimmer h-7 w-28 rounded-sm" />
          <div className="sb-shimmer h-7 w-56 rounded-sm" />
        </div>
        <div className="grid gap-md sm:grid-cols-2 xl:w-[420px] xl:grid-cols-1">
          <SignSkeleton />
          <SignSkeleton />
          <SignSkeleton />
        </div>
      </Screen>
    );
  if (zones.error)
    return (
      <Screen width="wide">
        <AppHeader title="Giá & khung giờ" />
        <div className="flex flex-col items-start gap-md rounded-[20px] bg-[#FDEBEA] p-md md:p-lg dark:bg-[#3A1414]">
          <p
            role="alert"
            className="flex items-start gap-xs text-body-lg font-semibold text-[#8F1717] dark:text-[#FF9A90]"
          >
            <Icon
              name="alert-circle-outline"
              size={22}
              color="currentColor"
              className="mt-0.5 shrink-0"
            />
            {errorMessage(zones.error)}
          </p>
          <Button label="Thử lại" fullWidth={false} onPress={() => void zones.refetch()} />
        </div>
      </Screen>
    );

  const zone =
    typeof selected === 'number' ? zones.data.find((z) => z.zoneId === selected) : undefined;
  const choose = (next: number | null) => {
    setConflictZone(null);
    setSelected(next);
  };
  const slotCount = zones.data.reduce((sum, z) => sum + z.slotCount, 0);
  const activeSlots = zones.data.reduce((sum, z) => sum + z.activeSlotCount, 0);
  const count = zones.data.length;

  const editor = zone ? (
    <ZoneEditor
      key={`${zone.zoneId}-${zone.versionToken}`}
      zone={zone}
      headingId={headingId}
      conflictNotice={conflictZone === zone.zoneId}
      onClose={() => choose(null)}
      onSaved={() => {
        setConflictZone(null);
        void zones.refetch();
      }}
      onConflict={() => setConflictZone(zone.zoneId)}
    />
  ) : null;

  return (
    <Screen width="wide">
      <AppHeader title="Giá & khung giờ" subtitle="Giá thuê và giờ bán theo từng khu vực" />
      <PricingSummaryLine zoneCount={count} slotCount={slotCount} activeSlots={activeSlots} />
      {count !== 1 && <IntroNote>{INTRO}</IntroNote>}

      <div className="grid items-start gap-lg xl:grid-cols-[420px_minmax(0,1fr)] xl:gap-xl">
        <div className="flex min-w-0 flex-col xl:sticky xl:top-0 xl:-m-1 xl:max-h-[calc(100dvh-120px)] xl:overflow-y-auto xl:p-1">
          <Section
            title={`Khu vực (${count})`}
            action={
              <Button
                label="Tạo khu vực"
                fullWidth={false}
                variant="outline"
                icon={<Icon name="plus" size={18} color="currentColor" />}
                onPress={createOnMap}
              />
            }
          >
            {count === 0 ? (
              <div className="flex flex-col items-center gap-sm rounded-[20px] bg-card px-md py-xl text-center shadow-card ring-1 ring-border">
                <EmptySignArt />
                <p className="font-sign text-[20px] font-bold text-text">Chưa có khu vực nào</p>
                <p className="max-w-[40ch] text-body-md text-muted">
                  Tạo khu vực đầu tiên để niêm yết giá thuê và khung giờ kinh doanh.
                </p>
                <Button label="Tạo khu vực" fullWidth={false} onPress={createOnMap} />
              </div>
            ) : (
              <ul className="grid gap-md sm:grid-cols-2 xl:grid-cols-1">
                {zones.data.map((z, i) => (
                  <li
                    key={z.zoneId}
                    className="sb-rise min-w-0"
                    style={{ '--delay': `${Math.min(i, 8) * 50}ms` } as CSSProperties}
                  >
                    <ZoneTariffSign
                      name={z.zoneName}
                      code={z.zoneCode}
                      price={z.pricePerDay}
                      from={z.availableFrom}
                      to={z.availableTo}
                      overnight={z.isOvernight}
                      occupancy={{ active: z.activeSlotCount, total: z.slotCount }}
                      selected={selected === z.zoneId}
                      onPress={() => choose(z.zoneId)}
                      tags={<ZoneTags zone={z} />}
                    />
                  </li>
                ))}
                {count === 1 && (
                  <li className="min-w-0">
                    <ZoningGuide>{INTRO}</ZoningGuide>
                  </li>
                )}
              </ul>
            )}
          </Section>
        </div>

        <div className="min-w-0">{editor ?? <SelectPrompt />}</div>
      </div>
    </Screen>
  );
}

/** Facts already loaded with the zone that the old list never showed. */
function ZoneTags({ zone }: { zone: WardZone }) {
  return (
    <>
      {zone.isOvernight && <StatusChip label="Qua đêm" tone="pending" />}
      {zone.rentalMode === 'EVENT' && (
        <SignTag tone="mango">
          {zone.eventStartDate && zone.eventEndDate
            ? `Sự kiện ${shortDateVn(zone.eventStartDate)} – ${shortDateVn(zone.eventEndDate)}`
            : 'Sự kiện'}
        </SignTag>
      )}
      {zone.priceDisplayUnit === 'MONTH' && zone.pricePerMonth ? (
        <SignTag>Theo tháng {formatVnd(zone.pricePerMonth)}</SignTag>
      ) : null}
      {zone.quarterDiscountPercent ? (
        <SignTag tone="mango">-{formatPercent(zone.quarterDiscountPercent)}% theo quý</SignTag>
      ) : null}
      {zone.feeComponents.length > 0 && (
        <SignTag tone="warm">+{zone.feeComponents.length} phụ phí</SignTag>
      )}
      {zone.applicationDeadline && (
        <SignTag>Hạn nhận đơn {fullDateVn(zone.applicationDeadline)}</SignTag>
      )}
    </>
  );
}

type Draft = {
  zoneName: string;
  zoneCode: string;
  pricePerDay: number | null;
  priceDisplayUnit: 'DAY' | 'MONTH';
  pricePerMonth: number | null;
  quarterDiscountPercent: number | null;
  rentalMode: 'STANDARD' | 'EVENT';
  eventStartDate: string;
  eventEndDate: string;
  from: string;
  to: string;
  segmentFrom: string;
  segmentTo: string;
  applicationDeadline: string;
  feeLegalBasis: string;
  feeComponents: ZoneFeeComponentInput[];
  areaHalfWidthMeters: number | null;
};

function draftOf(zone: WardZone | null): Draft {
  return {
    zoneName: zone?.zoneName ?? '',
    zoneCode: zone?.zoneCode ?? '',
    pricePerDay: zone?.pricePerDay ?? null,
    priceDisplayUnit: zone?.priceDisplayUnit ?? 'DAY',
    pricePerMonth: zone?.pricePerMonth ?? null,
    quarterDiscountPercent: zone?.quarterDiscountPercent ?? null,
    rentalMode: zone?.rentalMode ?? 'STANDARD',
    eventStartDate: zone?.eventStartDate ?? '',
    eventEndDate: zone?.eventEndDate ?? '',
    from: hhmm(zone?.availableFrom ?? null),
    to: hhmm(zone?.availableTo ?? null),
    segmentFrom: zone?.segmentFrom ?? '',
    segmentTo: zone?.segmentTo ?? '',
    applicationDeadline: zone?.applicationDeadline ?? '',
    feeLegalBasis: zone?.feeLegalBasis ?? '',
    areaHalfWidthMeters: zone?.areaHalfWidthMeters ?? ZONE_LIMITS.defaultAreaHalfWidth,
    feeComponents:
      zone?.feeComponents.map(({ componentName, calcBasis, unitAmount, legalBasis }) => ({
        componentName,
        calcBasis,
        unitAmount,
        legalBasis: legalBasis ?? '',
      })) ?? [],
  };
}

/** The two ends of a zone's street: those of its stretches. */
function streetEnds(zone: WardZone | null): readonly [MapPoint, MapPoint] | null {
  const stretches = zone?.streetSegments ?? [];
  const first = stretches[0]?.axis;
  const last = stretches.at(-1)?.axis;
  return first && last
    ? [
        { latitude: first.startLatitude, longitude: first.startLongitude },
        { latitude: last.endLatitude, longitude: last.endLongitude },
      ]
    : null;
}

/** Names found near one end of the street (none while there is no end to look at). */
function useEndNames(point: MapPoint | undefined) {
  return useQuery({
    queryKey: ['ward', 'segment-end-names', point?.latitude, point?.longitude],
    queryFn: ({ signal }) => namesNear(point!, signal),
    enabled: !!point,
    staleTime: Infinity,
    retry: false,
  });
}

export function ZoneEditor({
  zone,
  ends = null,
  headingId,
  conflictNotice,
  onClose,
  onSaved,
  onConflict,
}: {
  zone: WardZone | null;
  /** The points tapped on the map for the zone's centre line: a new zone's, or the new area of
   * the zone being edited ("Mở rộng khu có sẵn"). Null keeps an existing zone's area. */
  ends?: readonly MapPoint[] | null;
  headingId: string;
  conflictNotice?: boolean;
  onClose: () => void;
  onSaved: (zoneId: number, zone: WardZone) => void;
  onConflict: () => void;
}) {
  const isNew = zone === null;
  // An existing zone opened on a line drawn on the map: its area is redrawn on save.
  const redrawsArea = !isNew && ends != null;
  const [draft, setDraft] = useState<Draft>(() => draftOf(zone));
  const [reason, setReason] = useState('');
  const [preview, setPreview] = useState<{ key: string; data: ZoneImpactPreview } | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [showHistory, setShowHistory] = useState(false);
  const client = useQueryClient();
  const userId = useAuthStore((state) => state.user?.id);
  const set = <K extends keyof Draft>(key: K, value: Draft[K]) =>
    setDraft((d) => ({ ...d, [key]: value }));
  const endPoints: readonly MapPoint[] | null = ends ?? streetEnds(zone);
  // A zone made (or redrawn) on the map is its two taps: they are its centre line, so its square is
  // drawn from the first moment.
  const areaAxis =
    ends?.length === 2
      ? {
          startLatitude: ends[0]!.latitude,
          startLongitude: ends[0]!.longitude,
          endLatitude: ends[1]!.latitude,
          endLongitude: ends[1]!.longitude,
        }
      : null;
  // A new zone needs its two ends on the map: without them it would have no area of its own.
  const areaEndsError =
    !isNew && !redrawsArea
      ? undefined
      : !ends || ends.length < 2
        ? 'Chạm hai điểm trên bản đồ: đầu và cuối khu. Hai điểm này là tim khu, vùng khu là hình chữ nhật dọc theo đó.'
        : distanceMeters(ends[0]!, ends[1]!) < MIN_STRETCH_METERS
          ? `Hai đầu khu phải cách nhau ít nhất ${MIN_STRETCH_METERS} m.`
          : undefined;
  const fromNames = useEndNames(endPoints?.[0]);
  const toNames = useEndNames(endPoints?.[1]);
  const fromTip = endPoints?.[0] ? ENDS_TIP : ends ? TAP_FROM_TIP : undefined;
  const toTip = endPoints?.[1] ? ENDS_TIP : ends ? TAP_TO_TIP : undefined;
  // A new zone from a line on the map: each end is named after what is found there, unless typed.
  const firstFrom = fromNames.data?.[0];
  const firstTo = toNames.data?.[0];
  useEffect(() => {
    if (isNew && firstFrom) setDraft((d) => (d.segmentFrom ? d : { ...d, segmentFrom: firstFrom }));
  }, [isNew, firstFrom]);
  useEffect(() => {
    if (isNew && firstTo) setDraft((d) => (d.segmentTo ? d : { ...d, segmentTo: firstTo }));
  }, [isNew, firstTo]);

  const hoursError =
    (draft.from === '') !== (draft.to === '')
      ? 'Nhập đủ giờ bắt đầu và kết thúc, hoặc để trống cả hai.'
      : draft.from && draft.from === draft.to
        ? 'Giờ bắt đầu và kết thúc không được trùng nhau.'
        : hoursTooShortError(draft.from, draft.to);
  // The same bounds the server holds a zone to (zone-limits.ts), shown under each field.
  const today = todayVn();
  const priceError =
    draft.priceDisplayUnit === 'MONTH'
      ? monthPriceError(draft.pricePerMonth)
      : dayPriceError(draft.pricePerDay);
  const discountProblem =
    draft.rentalMode === 'STANDARD' ? discountError(draft.quarterDiscountPercent) : undefined;
  const eventError =
    draft.rentalMode === 'EVENT'
      ? eventLengthError(draft.eventStartDate, draft.eventEndDate)
      : undefined;
  const areaProblem = areaWidthError(draft.areaHalfWidthMeters);
  const deadlineProblem = isNew ? deadlineError(draft.applicationDeadline, today) : undefined;
  const feesWithinLimits = draft.feeComponents.every((c) => !feeAmountError(c));
  const overnight = !!draft.from && !!draft.to && draft.from > draft.to;
  const priceReady =
    draft.priceDisplayUnit === 'MONTH'
      ? (draft.pricePerMonth ?? 0) > 0
      : (draft.pricePerDay ?? 0) > 0;
  const eventReady =
    draft.rentalMode === 'STANDARD' ||
    (!!draft.eventStartDate && !!draft.eventEndDate && draft.eventStartDate < draft.eventEndDate);
  const valid =
    draft.zoneName.trim() &&
    /^[A-Z0-9-]+$/.test(draft.zoneCode) &&
    priceReady &&
    eventReady &&
    !hoursError &&
    !priceError &&
    !discountProblem &&
    !areaProblem &&
    !eventError &&
    !deadlineProblem &&
    feesWithinLimits &&
    !areaEndsError &&
    draft.feeComponents.every((c) => c.componentName.trim());
  const feeComponentsKey = JSON.stringify(
    draft.feeComponents.map((c) => ({
      componentName: c.componentName.trim(),
      calcBasis: c.calcBasis,
      unitAmount: c.unitAmount,
    })),
  );
  const discount = draft.rentalMode === 'STANDARD' ? draft.quarterDiscountPercent : null;
  const monthPrice = draft.priceDisplayUnit === 'MONTH' ? (draft.pricePerMonth ?? 0) : null;
  // When a monthly price is entered, the server derives the day rate the same way.
  const dayPrice = monthPrice != null ? Math.round(monthPrice / 30) : (draft.pricePerDay ?? 0);
  const previewKey = `${dayPrice}|${monthPrice}|${discount}|${draft.from}|${draft.to}|${feeComponentsKey}`;
  const previewCurrent = preview?.key === previewKey;
  // Only price, discount, hours or fee components change what a pending application/renewal
  // is billed (the real fee schedule includes fee components, not just the rent) -- a pure
  // metadata edit (name, segment, permitting document, area) needs no impact review. Every
  // change of a zone still needs a reason: the server keeps one in the audit log for each.
  const amountOrHoursChanged =
    !isNew &&
    (zone!.pricePerDay !== dayPrice ||
      (zone!.priceDisplayUnit === 'MONTH' ? zone!.pricePerMonth : null) !== monthPrice ||
      (zone!.quarterDiscountPercent ?? null) !== discount ||
      toApiTime(draft.from) !== zone!.availableFrom ||
      toApiTime(draft.to) !== zone!.availableTo ||
      feeComponentsKey !==
        JSON.stringify(
          zone!.feeComponents.map(({ componentName, calcBasis, unitAmount }) => ({
            componentName,
            calcBasis,
            unitAmount,
          })),
        ));

  const request = (): UpsertZoneRequest => ({
    zoneName: draft.zoneName.trim(),
    zoneCode: draft.zoneCode.trim(),
    // price_per_day is ignored server-side when priceDisplayUnit is MONTH (it's derived from
    // pricePerMonth instead) -- see WardConfigurationService.ApplyZoneFields.
    pricePerDay: draft.pricePerDay ?? 0,
    priceDisplayUnit: draft.priceDisplayUnit,
    pricePerMonth: monthPrice,
    quarterDiscountPercent: discount,
    rentalMode: draft.rentalMode,
    eventStartDate: draft.rentalMode === 'EVENT' ? draft.eventStartDate || null : null,
    eventEndDate: draft.rentalMode === 'EVENT' ? draft.eventEndDate || null : null,
    availableFrom: toApiTime(draft.from),
    availableTo: toApiTime(draft.to),
    // No permitting document is asked for for now: null keeps whatever a zone already has.
    regulationNumber: null,
    regulationIssuedOn: null,
    regulationIssuer: null,
    segmentFrom: draft.segmentFrom.trim() || null,
    segmentTo: draft.segmentTo.trim() || null,
    applicationDeadline: draft.applicationDeadline || null,
    feeComponents: draft.feeComponents.map((c) => ({
      ...c,
      componentName: c.componentName.trim(),
      legalBasis: c.legalBasis?.trim() || null,
    })),
    feeLegalBasis: draft.feeLegalBasis.trim(),
    areaHalfWidthMeters: draft.areaHalfWidthMeters,
    areaAxis,
    changeReason: reason.trim() || null,
    versionToken: zone?.versionToken ?? null,
  });

  const impact = useMutation({
    mutationFn: () =>
      wardConfigApi.previewZoneImpact(
        zone!.zoneId,
        dayPrice,
        toApiTime(draft.from),
        toApiTime(draft.to),
        draft.feeComponents.map((c) => ({ ...c, componentName: c.componentName.trim() })),
        {
          priceDisplayUnit: draft.priceDisplayUnit,
          pricePerMonth: monthPrice,
          quarterDiscountPercent: discount,
        },
      ),
    onSuccess: (data) => setPreview({ key: previewKey, data }),
    onError: (error) => showToast(errorMessage(error)),
  });

  const save = useMutation({
    mutationFn: () =>
      isNew
        ? wardConfigApi.createZone(request())
        : wardConfigApi.updateZone(zone.zoneId, request()),
    onSuccess: (saved) => {
      showToast(
        isNew ? 'Đã tạo khu vực' : redrawsArea ? 'Đã đổi vùng khu vực' : 'Đã lưu thay đổi khu vực',
      );
      void client.invalidateQueries({ queryKey: ['ward', userId] });
      onSaved(saved.zoneId, saved);
    },
    onError: (error) => {
      showToast(errorMessage(error));
      if (isConflict(error)) {
        void client.invalidateQueries({ queryKey: ['ward', userId, 'zones'] });
        onConflict();
      }
    },
  });

  const remove = useMutation({
    mutationFn: () => wardConfigApi.deleteZone(zone!),
    onSuccess: () => {
      showToast('Đã xoá khu vực');
      void client.invalidateQueries({ queryKey: ['ward', userId, 'zones'] });
      onClose();
    },
    onError: (error) => showToast(errorMessage(error)),
  });

  const monthly = draft.priceDisplayUnit === 'MONTH' && draft.rentalMode === 'STANDARD';

  return (
    <section
      aria-labelledby={headingId}
      className="flex flex-col rounded-[28px] bg-card shadow-sheet ring-1 ring-border"
    >
      <div aria-hidden="true" className="sb-kerb sb-kerb-thin rounded-t-[28px]" />
      <div className="flex flex-col gap-lg p-md md:p-lg">
        <div className="flex items-start justify-between gap-sm">
          <div className="min-w-0">
            <p className="text-body-sm font-medium text-muted">
              {isNew ? 'Niêm yết khu vực mới' : 'Đang sửa biển giá'}
            </p>
            <h2
              id={headingId}
              tabIndex={-1}
              className="break-words font-sign text-[24px] font-bold leading-tight tracking-[-0.01em] text-text md:text-[26px]"
            >
              {isNew
                ? 'Tạo khu vực mới'
                : redrawsArea
                  ? `Mở rộng khu vực ${zone.zoneName}`
                  : `Sửa khu vực ${zone.zoneName}`}
            </h2>
            {redrawsArea && (
              <p className="mt-1 text-body-sm text-muted">
                Vùng khu đổi theo hai điểm vừa vẽ trên bản đồ (chạm lại để vẽ lại). Mọi đoạn và ô
                của khu phải còn nằm trong vùng mới.
              </p>
            )}
          </div>
          <Button label="Đóng" variant="ghost" fullWidth={false} onPress={onClose} />
        </div>

        {conflictNotice && <ConflictBand />}

        <div className="rounded-[24px] bg-[#FFF3E8] p-sm sm:p-md dark:bg-[#2A2420]">
          <p className="mb-xs text-body-xs font-semibold text-[#8A3206] dark:text-[#FFB98F]">
            Xem trước biển giá
          </p>
          <div className="max-w-[420px]">
            <ZoneTariffSign
              name={draft.zoneName.trim()}
              code={draft.zoneCode || null}
              price={monthly ? draft.pricePerMonth : draft.pricePerDay}
              unit={monthly ? 'tháng' : 'ngày'}
              from={draft.from || null}
              to={draft.to || null}
              overnight={overnight}
              tags={
                <>
                  {overnight && <SignTag tone="mango">QUA ĐÊM</SignTag>}
                  {draft.rentalMode === 'EVENT' && <SignTag tone="mango">Sự kiện</SignTag>}
                  {discount ? (
                    <SignTag tone="mango">-{formatPercent(discount)}% theo quý</SignTag>
                  ) : null}
                  {draft.feeComponents.length > 0 && (
                    <SignTag tone="warm">+{draft.feeComponents.length} phụ phí</SignTag>
                  )}
                </>
              }
            />
          </div>
        </div>

        <div className="cq flex flex-col gap-lg">
          <EditorGroup title="Nhận diện" icon="tag-outline">
            <TextField
              label="Tên khu vực"
              value={draft.zoneName}
              onChangeText={(v) => set('zoneName', v)}
              maxLength={150}
            />
            <TextField
              label="Mã khu vực"
              value={draft.zoneCode}
              maxLength={20}
              onChangeText={(v) => set('zoneCode', v.toUpperCase())}
              helperText="Chữ in hoa, số, dấu gạch ngang. Dùng làm tiền tố mã ô."
            />
          </EditorGroup>

          <EditorGroup title="Hình thức và giá" icon="cash-multiple">
            <div className="flex flex-col gap-xs">
              <p className="text-label text-text">Hình thức thuê</p>
              <SegmentedControl
                value={draft.rentalMode}
                onChange={(v) => {
                  set('rentalMode', v);
                  // An event's day-by-day pricing has no monthly equivalent worth entering.
                  // ...and an event has no quarter to discount.
                  if (v === 'EVENT') {
                    set('priceDisplayUnit', 'DAY');
                    set('quarterDiscountPercent', null);
                  }
                }}
                options={[
                  { value: 'STANDARD', label: 'Dài hạn (tháng/quý/năm)' },
                  { value: 'EVENT', label: 'Sự kiện (ngắn hạn, theo ngày)' },
                ]}
              />
            </div>
            {draft.rentalMode === 'EVENT' && (
              <div className="form-grid grid grid-cols-1 gap-sm sm:grid-cols-2">
                <DateInput
                  label="Ngày bắt đầu sự kiện"
                  value={draft.eventStartDate}
                  onChange={(v) => set('eventStartDate', v)}
                />
                <DateInput
                  label="Ngày kết thúc sự kiện"
                  value={draft.eventEndDate}
                  onChange={(v) => set('eventEndDate', v)}
                  max={lastEventDay(draft.eventStartDate)}
                  error={eventError}
                />
              </div>
            )}

            {draft.rentalMode === 'STANDARD' && (
              <SegmentedControl
                value={draft.priceDisplayUnit}
                onChange={(v) => set('priceDisplayUnit', v)}
                options={[
                  { value: 'DAY', label: 'Giá theo ngày' },
                  { value: 'MONTH', label: 'Giá theo tháng' },
                ]}
              />
            )}
            {monthly ? (
              <MoneyInput
                label="Giá thuê mỗi tháng"
                value={draft.pricePerMonth}
                onChange={(v) => set('pricePerMonth', v)}
                max={ZONE_LIMITS.maxPricePerMonth}
                error={priceError}
                helperText={
                  draft.pricePerMonth
                    ? `≈ ${Math.round(draft.pricePerMonth / 30).toLocaleString('vi-VN')}đ/ngày`
                    : undefined
                }
              />
            ) : (
              <MoneyInput
                label="Giá thuê mỗi ngày"
                value={draft.pricePerDay}
                onChange={(v) => set('pricePerDay', v)}
                max={ZONE_LIMITS.maxPricePerDay}
                error={priceError}
                helperText="Từ 1.000 đ đến 200.000 đ, số tròn nghìn."
              />
            )}
            {!isNew && env.enableAiCompliance && (
              <PriceSuggestionBox
                zoneId={zone.zoneId}
                monthly={monthly}
                onApply={(dayPrice) =>
                  monthly ? set('pricePerMonth', dayPrice * 30) : set('pricePerDay', dayPrice)
                }
              />
            )}
            {draft.rentalMode === 'STANDARD' && (
              <PercentInput
                label="Giảm giá khi thuê theo quý (không bắt buộc)"
                value={draft.quarterDiscountPercent}
                onChange={(v) => set('quarterDiscountPercent', v)}
                max={ZONE_LIMITS.maxQuarterDiscountPercent}
                error={discountProblem}
                helperText="Trừ vào tiền thuê ô (không trừ phụ phí) khi thuê 3, 6 hoặc 12 tháng. Để trống nếu không giảm."
              />
            )}
          </EditorGroup>

          <EditorGroup title="Khung giờ và đoạn đường" icon="clock-outline">
            <div className="form-grid grid grid-cols-2 gap-sm">
              <TimeInput
                label="Giờ bắt đầu"
                value={draft.from}
                onChange={(v) => set('from', v)}
                error={hoursError}
              />
              <TimeInput label="Giờ kết thúc" value={draft.to} onChange={(v) => set('to', v)} />
            </div>
            {overnight && (
              <StatusChip label="Ca qua đêm: kết thúc vào sáng hôm sau" tone="pending" />
            )}
            <div className="form-grid grid grid-cols-1 gap-sm sm:grid-cols-2">
              <SuggestInput
                label="Đoạn từ"
                value={draft.segmentFrom}
                onChange={(v) => set('segmentFrom', v)}
                suggestions={fromNames.data ?? []}
                loading={fromNames.isFetching}
                maxLength={150}
                helperText={fromTip}
                placeholder="Ví dụ: Nút giao Nguyễn Văn Linh"
              />
              <SuggestInput
                label="Đoạn đến"
                value={draft.segmentTo}
                onChange={(v) => set('segmentTo', v)}
                suggestions={toNames.data ?? []}
                loading={toNames.isFetching}
                maxLength={150}
                helperText={toTip}
                placeholder="Ví dụ: Chợ Hàn"
              />
            </div>
            {areaEndsError && <p className="text-body-sm text-danger">{areaEndsError}</p>}
            <MetersInput
              label="Bề rộng vùng khu, mỗi bên tim đường"
              value={draft.areaHalfWidthMeters}
              onChange={(v) => set('areaHalfWidthMeters', v)}
              max={ZONE_LIMITS.maxAreaHalfWidth}
              error={areaProblem}
              helperText="Chỉ đặt được ô trong vùng này (hình chữ nhật của khu trên bản đồ). Phố thường 15 m; đại lộ rộng thì tăng lên, tối đa 40 m."
            />
            <DateInput
              label="Hạn nhận đơn (không bắt buộc)"
              value={draft.applicationDeadline}
              onChange={(v) => set('applicationDeadline', v)}
              min={isNew ? today : undefined}
              error={deadlineProblem}
            />
          </EditorGroup>

          <FeeComponentsEditor
            value={draft.feeComponents}
            onChange={(v) => set('feeComponents', v)}
            feeLegalBasis={draft.feeLegalBasis}
            onFeeLegalBasis={(v) => set('feeLegalBasis', v)}
          />
        </div>

        {!isNew && (
          <section className="cq flex flex-col gap-md rounded-[20px] bg-sunken/70 p-md md:p-lg">
            <h3 className="flex items-center gap-xs font-sign text-[15px] font-bold text-text">
              <span className="flex h-7 w-7 items-center justify-center rounded-[8px] bg-card text-primary">
                <Icon name="receipt-text-outline" size={17} color="currentColor" />
              </span>
              Tác động và lý do
            </h3>
            {amountOrHoursChanged && (
              <div className="flex flex-col">
                <Button
                  label="Xem tác động trước khi lưu"
                  variant="outline"
                  disabled={!valid}
                  loading={impact.isPending}
                  icon={<Icon name="receipt-text-outline" size={18} color="currentColor" />}
                  onPress={() => impact.mutate()}
                />
                {previewCurrent && preview && <ImpactReceipt preview={preview.data} />}
              </div>
            )}
            <TextField
              label="Lý do thay đổi"
              helperText={
                redrawsArea ? 'Ví dụ: Mở rộng khu đến hết dãy phố theo quyết định mới.' : undefined
              }
              value={reason}
              onChangeText={setReason}
              multiline
              maxLength={500}
            />
          </section>
        )}

        <SaveDock
          hint={
            !isNew && !reason.trim() ? (
              <p className="text-body-sm font-medium text-muted">Nhập lý do thay đổi để lưu.</p>
            ) : !isNew && amountOrHoursChanged && !previewCurrent ? (
              <p className="flex items-center gap-xs text-body-sm font-medium text-[#6B4100] dark:text-[#FFD27A]">
                <Icon
                  name="alert-circle-outline"
                  size={16}
                  color="currentColor"
                  className="shrink-0"
                />
                Đổi giá, giờ hoặc phụ phí cố định cần xem tác động trước khi lưu.
              </p>
            ) : null
          }
        >
          <Button
            label={isNew ? 'Tạo khu vực' : 'Lưu thay đổi'}
            variant="approve"
            disabled={
              !valid || (!isNew && (!reason.trim() || (amountOrHoursChanged && !previewCurrent)))
            }
            loading={save.isPending}
            onPress={() => save.mutate()}
          />
        </SaveDock>

        {!isNew && (
          <div className="flex flex-wrap items-center justify-between gap-sm">
            <Button
              label={showHistory ? 'Ẩn lịch sử' : 'Lịch sử thay đổi'}
              variant="ghost"
              fullWidth={false}
              icon={<Icon name="clock-outline" size={18} color="currentColor" />}
              onPress={() => setShowHistory(!showHistory)}
            />
            {zone.slotCount === 0 && zone.featureCount === 0 && (
              <Button
                label="Xoá khu vực"
                variant="danger"
                fullWidth={false}
                icon={<Icon name="trash-can-outline" size={18} color="currentColor" />}
                onPress={() => setConfirmDelete(true)}
              />
            )}
          </div>
        )}
        {!isNew && showHistory && <ZoneHistory zoneId={zone.zoneId} />}
      </div>
      <ConfirmDialog
        visible={confirmDelete}
        title="Xoá khu vực?"
        description="Chỉ xoá được khu vực chưa có ô sạp và chướng ngại vật."
        confirmLabel="Xoá"
        confirmVariant="danger"
        onConfirm={() => {
          setConfirmDelete(false);
          remove.mutate();
        }}
        onCancel={() => setConfirmDelete(false)}
      />
    </section>
  );
}

/** AIC-07: a price suggestion from 90 days of occupancy, within +-20% of the current price.
 * "Áp dụng" only fills the price field above -- saving still requires the usual impact preview
 * and change reason, exactly like typing a price in by hand. The suggestion is a day rate; a
 * monthly zone is filled with the same rate x 30, the inverse of how the server derives it. */
function PriceSuggestionBox({
  zoneId,
  monthly,
  onApply,
}: {
  zoneId: number;
  monthly: boolean;
  onApply: (pricePerDay: number) => void;
}) {
  const userId = useAuthStore((state) => state.user?.id);
  const suggestion = useQuery({
    queryKey: ['ward', userId, 'zone-price-suggestion', zoneId],
    queryFn: () => wardConfigApi.priceSuggestion(zoneId),
  });

  if (suggestion.isPending) return <p className="text-body-sm text-muted">Đang tải gợi ý giá…</p>;
  if (suggestion.error || !suggestion.data) return null;
  const data = suggestion.data;
  if (data.direction === 'INSUFFICIENT_DATA') {
    return <p className="text-body-sm text-muted">{data.explanation}</p>;
  }

  return (
    <AiSuggestionCard
      title={
        data.isAiGenerated ? 'Gợi ý giá thuê [AI]' : 'Gợi ý giá thuê [Hệ thống, không dùng AI]'
      }
      aiLogId={data.aiLogId}
    >
      <p>
        Tỉ lệ lấp đầy 90 ngày qua: {data.occupancyPercent}% ({data.occupiedSlotDays}/
        {data.availableSlotDays} ô-ngày, {data.slotCount} ô)
      </p>
      <p>
        Hồ sơ trong kỳ: {data.applicationsInWindow} (từ chối {data.rejectedApplications}, đang chờ{' '}
        {data.pendingApplications}) · đang giữ chỗ: {data.activeHolds}
      </p>
      <p className="mt-1">{data.explanation}</p>
      <div className="mt-sm flex flex-wrap items-center justify-between gap-sm border-t border-border pt-sm">
        <span className="font-bold text-text">
          Giá gợi ý: {data.suggestedPricePerDay.toLocaleString('vi-VN')} đ/ngày
          {monthly
            ? ` (≈ ${(data.suggestedPricePerDay * 30).toLocaleString('vi-VN')} đ/tháng)`
            : ''}{' '}
          · biên {data.minAllowedPricePerDay.toLocaleString('vi-VN')}–
          {data.maxAllowedPricePerDay.toLocaleString('vi-VN')} đ/ngày
        </span>
        <Button
          label="Áp dụng giá gợi ý"
          variant="outline"
          size="sm"
          fullWidth={false}
          onPress={() => {
            onApply(data.suggestedPricePerDay);
            showToast('Đã điền giá gợi ý. Vẫn cần xem trước tác động và lưu để áp dụng.');
          }}
        />
      </div>
    </AiSuggestionCard>
  );
}

function FeeComponentsEditor({
  value,
  onChange,
  feeLegalBasis,
  onFeeLegalBasis,
}: {
  value: ZoneFeeComponentInput[];
  onChange: (v: ZoneFeeComponentInput[]) => void;
  feeLegalBasis: string;
  onFeeLegalBasis: (v: string) => void;
}) {
  const update = (i: number, patch: Partial<ZoneFeeComponentInput>) =>
    onChange(value.map((c, idx) => (idx === i ? { ...c, ...patch } : c)));
  return (
    <EditorGroup
      title="Phụ phí cố định"
      icon="receipt-text-outline"
      description="Cộng vào hoá đơn của hộ khi hợp đồng được duyệt."
    >
      <TextField
        label="Căn cứ mức thu (nghị quyết HĐND)"
        value={feeLegalBasis}
        maxLength={500}
        onChangeText={onFeeLegalBasis}
        placeholder="Ví dụ: Nghị quyết số …/NQ-HĐND"
      />
      {value.map((c, i) => (
        <div
          key={i}
          className="flex flex-col gap-sm rounded-[16px] border border-border bg-bg/60 p-sm md:p-md"
        >
          <TextField
            label="Tên khoản phí"
            value={c.componentName}
            maxLength={150}
            onChangeText={(v) => update(i, { componentName: v })}
          />
          <SelectField
            label="Cách tính"
            layout="inline"
            value={c.calcBasis}
            onChange={(v) => update(i, { calcBasis: v })}
            options={[
              { value: 'PER_DAY', label: 'Theo ngày' },
              { value: 'PER_TERM', label: 'Mỗi kỳ hợp đồng (thu lại khi gia hạn)' },
              { value: 'ONE_TIME', label: 'Một lần (chỉ hợp đồng đầu)' },
              { value: 'DEPOSIT', label: 'Tiền cọc (hoàn lại)' },
            ]}
          />
          <MoneyInput
            label="Số tiền"
            value={c.unitAmount}
            onChange={(v) => update(i, { unitAmount: v ?? 0 })}
            max={feeAmountMax(c.calcBasis)}
            error={feeAmountError(c)}
          />
          <TextField
            label="Căn cứ của khoản này"
            value={c.legalBasis ?? ''}
            maxLength={300}
            onChangeText={(v) => update(i, { legalBasis: v })}
            placeholder={
              c.calcBasis === 'DEPOSIT'
                ? 'Quyết định của UBND phường về tiền cọc'
                : 'Nghị quyết, quyết định cho phép thu'
            }
          />
          <div className="flex justify-end">
            <Button
              label="Bỏ khoản này"
              variant="ghost"
              fullWidth={false}
              icon={<Icon name="trash-can-outline" size={17} color="currentColor" />}
              onPress={() => onChange(value.filter((_, idx) => idx !== i))}
            />
          </div>
        </div>
      ))}
      {value.length < 20 && (
        <div>
          <Button
            label="Thêm khoản phí"
            variant="outline"
            fullWidth={false}
            icon={<Icon name="plus-circle-outline" size={18} color="currentColor" />}
            onPress={() =>
              onChange([...value, { componentName: '', calcBasis: 'PER_DAY', unitAmount: 0 }])
            }
          />
        </div>
      )}
    </EditorGroup>
  );
}

const historyLabels: Record<string, string> = {
  ZONE_CREATED: 'Tạo khu vực',
  ZONE_UPDATED: 'Cập nhật khu vực',
  SLOT_BATCH_CREATED: 'Rải ô hàng loạt',
};

function ZoneHistory({ zoneId }: { zoneId: number }) {
  const userId = useAuthStore((state) => state.user?.id);
  const history = useQuery({
    queryKey: ['ward', userId, 'zone-history', zoneId],
    queryFn: () => wardConfigApi.zoneHistory(zoneId),
  });
  if (history.isPending)
    return (
      <p role="status" className="text-body-md text-muted">
        Đang tải lịch sử…
      </p>
    );
  if (history.error)
    return (
      <p role="alert" className="text-body-md text-error">
        {errorMessage(history.error)}
      </p>
    );
  if (history.data.length === 0)
    return <p className="text-body-md text-muted">Chưa có thay đổi nào được ghi nhận.</p>;
  return (
    <ol className="sb-pop ml-xs flex flex-col gap-md border-l-2 border-border pl-md">
      {history.data.map((entry) => {
        const details = parseDetails(entry.details);
        const priceChanged =
          details?.before?.pricePerDay != null &&
          details.after?.pricePerDay != null &&
          details.before.pricePerDay !== details.after.pricePerDay;
        return (
          <li key={entry.auditId} className="relative flex flex-col gap-1 text-body-md">
            <span
              aria-hidden="true"
              className="absolute -left-[23px] top-1.5 h-3 w-3 rounded-full bg-card ring-[3px] ring-brand"
            />
            <p className="text-text">
              <strong>{historyLabels[entry.action] ?? entry.action}</strong>
              <span className="text-muted">
                {' '}
                · {entry.actorName} ·{' '}
                {new Date(entry.createdAt).toLocaleString('vi-VN', {
                  timeZone: 'Asia/Ho_Chi_Minh',
                })}
              </span>
            </p>
            {priceChanged && (
              <p className="w-fit rounded-[6px] bg-[#FFF3E8] px-2 py-0.5 text-body-sm font-semibold text-[#8A3206] font-tabular dark:bg-[#2A2420] dark:text-[#FFB98F]">
                Giá {vndInline(details.before!.pricePerDay!)} →{' '}
                {vndInline(details.after!.pricePerDay!)}
              </p>
            )}
            {details?.reason && <p className="text-body-sm text-muted">Lý do: {details.reason}</p>}
          </li>
        );
      })}
    </ol>
  );
}

type ZoneAuditDetails = {
  before?: { pricePerDay?: number } | null;
  after?: { pricePerDay?: number } | null;
  reason?: string | null;
};

function parseDetails(raw: string | null): ZoneAuditDetails | null {
  if (!raw) return null;
  try {
    return JSON.parse(raw) as ZoneAuditDetails;
  } catch {
    return null;
  }
}
