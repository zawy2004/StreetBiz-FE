import { useEffect } from 'react';

import { Icon, Spinner } from '@/components/common';
import { Dropdown } from '@/components/forms';
import { colors } from '@/theme';
import { formatDistance } from '../discovery-format';
import { useDiscoveryStore } from '../discovery-store';
import { LOCATE_MESSAGES } from '../geolocation';
import { useServiceAreas } from '../useDiscovery';

type Props = {
  showArea?: boolean;
  /** `onPrimary` when the bar sits on the orange discovery header. */
  tone?: 'default' | 'onPrimary';
};

/** Where the customer is (DISC-01) and which area they want to eat in (DISC-02). */
export function LocationBar({ showArea = true, tone = 'default' }: Props) {
  const onPrimary = tone === 'onPrimary';
  const position = useDiscoveryStore((s) => s.position);
  const locateStatus = useDiscoveryStore((s) => s.locateStatus);
  const wardId = useDiscoveryStore((s) => s.filters.wardId);
  const locate = useDiscoveryStore((s) => s.locate);
  const clearPosition = useDiscoveryStore((s) => s.clearPosition);
  const setFilters = useDiscoveryStore((s) => s.setFilters);
  const areas = useServiceAreas();
  const areaList = areas.data ?? [];
  const nearest = position ? areaList[0] : undefined;

  // A remembered area can stop having storefronts; drop it rather than filter on nothing.
  useEffect(() => {
    if (areas.data && wardId != null && !areas.data.some((a) => a.wardId === wardId)) {
      setFilters({ wardId: null });
    }
  }, [areas.data, wardId, setFilters]);

  const failure =
    locateStatus === 'UNAVAILABLE' || locateStatus === 'DENIED' || locateStatus === 'FAILED'
      ? LOCATE_MESSAGES[locateStatus]
      : null;

  return (
    <div className="flex flex-col gap-xs">
      <div className="flex flex-wrap items-center gap-xs">
        {/* Hold the area picker's place while the areas load, so the bar does not jump. On phones
            the picker always takes its own line: ward names vary in length, so sharing the line
            with the locate button would wrap or not depending on the data. */}
        {showArea && areas.isPending ? (
          <span
            aria-hidden="true"
            className="sb-shimmer h-11 basis-full rounded-full sm:basis-auto sm:w-[210px]"
          />
        ) : null}
        {showArea && areaList.length > 0 ? (
          <Dropdown
            ariaLabel="Khu vực"
            value={wardId == null ? '' : String(wardId)}
            options={[
              { value: '', label: 'Tất cả khu vực' },
              ...areaList.map((area) => ({
                value: String(area.wardId),
                label: `${area.wardName} (${area.storefrontCount})`,
              })),
            ]}
            onChange={(v) => setFilters({ wardId: v ? Number(v) : null })}
            searchPlaceholder="Tìm khu vực, không cần dấu…"
            menuMinWidth={240}
            leading={
              <Icon
                name="map-marker"
                size={18}
                color={onPrimary ? colors.white : colors.primary}
                weight="fill"
              />
            }
            triggerClassName={[
              'flex h-11 min-w-0 max-w-full basis-full items-center gap-1.5 rounded-full px-md text-label font-semibold outline-none transition-colors focus-visible:ring-2 focus-visible:ring-primary sm:basis-auto sm:max-w-[320px]',
              onPrimary
                ? 'bg-white/15 text-white hover:bg-white/20 focus-visible:ring-white'
                : 'border border-border bg-card text-text hover:border-text/25',
            ].join(' ')}
          />
        ) : null}
        <button
          type="button"
          onClick={() => void locate()}
          disabled={locateStatus === 'LOCATING'}
          aria-busy={locateStatus === 'LOCATING' || undefined}
          className={[
            'flex h-11 items-center gap-1.5 rounded-full px-md text-label font-semibold transition-colors disabled:opacity-60',
            onPrimary
              ? 'bg-white text-primary hover:bg-white/90'
              : 'border border-border bg-card text-text hover:border-text/25 hover:bg-sunken',
          ].join(' ')}
        >
          {locateStatus === 'LOCATING' ? (
            <Spinner size={16} />
          ) : (
            <Icon
              name="crosshairs-gps"
              size={17}
              color={onPrimary ? colors.primary : colors.indigo}
            />
          )}
          {position ? 'Cập nhật vị trí' : 'Tìm quanh tôi'}
        </button>
        {position ? (
          <button
            type="button"
            onClick={clearPosition}
            className={`h-11 rounded-full px-sm text-label font-semibold ${onPrimary ? 'text-white/90 hover:bg-white/10' : 'text-primary hover:bg-tint-primary'}`}
          >
            Xoá vị trí
          </button>
        ) : null}
      </div>
      {failure ? (
        <p className={`text-body-sm ${onPrimary ? 'font-medium text-white' : 'text-error'}`}>
          {failure}
        </p>
      ) : null}
      {showArea && nearest && wardId == null ? (
        <button
          type="button"
          onClick={() => setFilters({ wardId: nearest.wardId })}
          className={`w-fit text-left text-body-sm font-medium underline decoration-1 underline-offset-[3px] hover:decoration-2 ${onPrimary ? 'text-white' : 'text-primary'}`}
        >
          Gần bạn nhất: {nearest.wardName}
          {nearest.distanceMeters != null ? ` · ${formatDistance(nearest.distanceMeters)}` : ''} —
          chọn khu vực này
        </button>
      ) : null}
    </div>
  );
}
