import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type RefObject,
} from 'react';
import { createPortal } from 'react-dom';
import { useLocation, useNavigate } from 'react-router-dom';
import { useQueries } from '@tanstack/react-query';

import { Avatar, Icon } from '@/components/common';
import { Dropdown } from '@/components/forms';
import { sideApi, type SidewalkSlot, type SlotHold } from '@/core/api/side-api';
import { NotificationBell } from '@/features/notifications/NotificationBell';
import { formatCountdown, hkdCode, secondsUntil } from '@/features/sidewalk-slots/slot-format';
import { slotMatchesSearch } from '@/features/sidewalk-slots/slot-stats';
import { useHolds } from '@/features/sidewalk-slots/useHolds';
import { useNow } from '@/features/sidewalk-slots/useNow';
import { useWorkspaceStore } from '@/features/sidewalk-slots/workspace-store';
import { useIsDesktop } from '@/hooks/useBreakpoint';
import { useAuthStore } from '@/store/auth-store';
import { colors } from '@/theme';

const WORKSPACE_PATH = '/vendor/slots';
const MAX_SEARCH_RESULTS = 8;

/**
 * Top bar for the Hộ kinh doanh role only. Route select, search and the
 * amenity-layer toggle appear while the slot workspace is mounted (it
 * registers its zones and slots in the workspace store); the hold basket,
 * notifications and the user block are always there.
 */
export function VendorTopBar() {
  const isDesktop = useIsDesktop();
  const user = useAuthStore((s) => s.user);
  const { registration } = useHolds();
  const zones = useWorkspaceStore((s) => s.zones);
  const onWorkspace = zones.length > 0;

  // relative z-30: the blur makes the bar its own layer, and without a z-index the page
  // (painted after it) covered its slot-search results. Overlays stay above: z-50 and up.
  return (
    <header className="relative z-30 flex shrink-0 flex-col border-b border-border bg-card/95 backdrop-blur">
      <div className="flex h-16 items-center gap-sm px-md lg:px-lg">
        {onWorkspace && <RouteSelect />}
        {onWorkspace && isDesktop && <SlotSearch />}
        <div className="ml-auto flex items-center gap-xs">
          {onWorkspace && isDesktop && <LayersToggle />}
          <HoldBasket compact={!isDesktop} />
          <NotificationBell />
          <div className="ml-xs flex items-center gap-xs border-l border-border pl-sm">
            {isDesktop && (
              <div className="text-right">
                <p
                  title={user?.fullName ?? 'Hộ kinh doanh'}
                  className="max-w-[180px] truncate text-label font-semibold text-text"
                >
                  {user?.fullName ?? 'Hộ kinh doanh'}
                </p>
                {registration && (
                  <p className="mt-0.5 font-sign text-[13px] font-bold tracking-[0.02em] text-primary-pressed [font-stretch:88%]">
                    {hkdCode(registration.registrationId)}
                  </p>
                )}
              </div>
            )}
            <Avatar name={user?.fullName ?? '?'} size={36} />
          </div>
        </div>
      </div>
      {onWorkspace && !isDesktop && (
        <div className="flex items-center gap-xs border-t border-border px-md py-xs">
          <SlotSearch />
          <LayersToggle />
        </div>
      )}
    </header>
  );
}

function RouteSelect() {
  const zones = useWorkspaceStore((s) => s.zones);
  const zoneId = useWorkspaceStore((s) => s.zoneId);
  const selectZone = useWorkspaceStore((s) => s.selectZone);

  return (
    <Dropdown
      ariaLabel="Tuyến"
      value={zoneId == null ? '' : String(zoneId)}
      options={zones.map((z) => ({ value: String(z.zoneId), label: z.zoneName }))}
      onChange={(v) => selectZone(Number(v))}
      placeholder="Chọn tuyến"
      searchPlaceholder="Tìm tuyến, không cần dấu…"
      menuMinWidth={260}
      leading={<Icon name="map-marker" size={18} color={colors.primary} weight="fill" />}
      triggerClassName="flex h-11 min-w-0 flex-1 items-center gap-xs rounded-full bg-card px-sm text-label font-semibold text-text shadow-card outline-none ring-1 ring-border transition-colors hover:ring-text/25 focus-visible:ring-2 focus-visible:ring-primary lg:max-w-[280px] lg:flex-none"
      chevronClassName="text-muted"
    />
  );
}

function SlotSearch() {
  const navigate = useNavigate();
  const location = useLocation();
  const searchIndex = useWorkspaceStore((s) => s.searchIndex);
  const focusSlot = useWorkspaceStore((s) => s.focusSlot);
  const [query, setQuery] = useState('');

  const matches = query.trim()
    ? searchIndex.filter((s) => slotMatchesSearch(s, query)).slice(0, MAX_SEARCH_RESULTS)
    : [];

  return (
    <div className="relative min-w-0 flex-1 md:max-w-md">
      <div className="flex h-11 items-center gap-xs rounded-full bg-sunken px-sm ring-1 ring-transparent transition-shadow focus-within:bg-card focus-within:ring-primary/50">
        <Icon name="magnify" size={18} color={colors.muted} />
        <input
          className="min-w-0 flex-1 self-stretch bg-transparent text-body-sm text-text outline-none"
          placeholder="Tìm ô số, tuyến đường…"
          aria-label="Tìm ô"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
      </div>
      {query.trim() !== '' && (
        <ul className="sb-pop absolute inset-x-0 top-12 z-50 max-h-64 overflow-y-auto rounded-[16px] bg-card p-1 shadow-sheet ring-1 ring-border">
          {matches.length === 0 ? (
            <li className="px-sm py-sm text-body-sm text-muted">Không tìm thấy ô nào.</li>
          ) : (
            matches.map((s) => (
              <li key={s.slotId}>
                <button
                  type="button"
                  className="flex w-full items-center gap-sm rounded-[12px] px-sm py-xs text-left transition-colors hover:bg-tint-primary"
                  onClick={() => {
                    focusSlot(s.zoneId, s.slotId);
                    if (location.pathname !== WORKSPACE_PATH) navigate(WORKSPACE_PATH);
                    setQuery('');
                  }}
                >
                  <span className="kerb-tag">{s.slotCode}</span>
                  <span className="min-w-0 truncate text-body-sm text-muted">{s.zoneName}</span>
                </button>
              </li>
            ))
          )}
        </ul>
      )}
    </div>
  );
}

function LayersToggle() {
  const showFeatures = useWorkspaceStore((s) => s.showFeatures);
  const toggle = useWorkspaceStore((s) => s.toggleFeatures);
  return (
    <button
      type="button"
      aria-label="Lớp điện, nước, chướng ngại vật"
      aria-pressed={showFeatures}
      title="Hiện/ẩn điện, nước và chướng ngại vật"
      onClick={toggle}
      className={[
        'flex h-11 shrink-0 items-center gap-1.5 rounded-full px-sm text-label font-semibold ring-1 transition-colors',
        showFeatures
          ? 'bg-tint-primary text-primary-pressed ring-primary/40'
          : 'bg-card text-text ring-border hover:bg-sunken',
      ].join(' ')}
    >
      <Icon
        name="layers-outline"
        size={20}
        color={showFeatures ? colors.primaryPressed : colors.muted}
        weight={showFeatures ? 'fill' : 'regular'}
      />
      <span aria-hidden="true">Tiện ích</span>
    </button>
  );
}

/**
 * "Giỏ giữ chỗ": the slots this vendor holds while finishing an application. The bookmark icon
 * alone did not say that, so the desktop button carries the words; on a phone, where the bar is
 * tight, the button only appears while something is held.
 */
function HoldBasket({ compact = false }: { compact?: boolean }) {
  const navigate = useNavigate();
  const location = useLocation();
  const userId = useAuthStore((s) => s.user?.id);
  const nowMs = useNow();
  const focusSlot = useWorkspaceStore((s) => s.focusSlot);
  const { holds, release } = useHolds();
  const [open, setOpen] = useState(false);
  const anchorRef = useRef<HTMLButtonElement>(null);
  const placement = useTrayPlacement(anchorRef, open);

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      setOpen(false);
      anchorRef.current?.focus();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);

  // Holds carry only ids; the slot code and zone come from the slot itself
  // (same cache key as the detail screen, so an open detail shares the fetch).
  const slots = useQueries({
    queries: holds.map((h) => ({
      queryKey: ['side', userId, 'slot', h.slotId],
      queryFn: () => sideApi.getSlot(h.slotId),
    })),
  });
  const slotById = new Map<number, SidewalkSlot>();
  slots.forEach((q) => {
    if (q.data) slotById.set(q.data.slotId, q.data);
  });

  if (compact && holds.length === 0 && !open) return null;

  const openHold = (hold: SlotHold) => {
    const slot = slotById.get(hold.slotId);
    if (!slot) return;
    focusSlot(slot.zoneId, slot.slotId);
    if (location.pathname !== WORKSPACE_PATH) navigate(WORKSPACE_PATH);
    setOpen(false);
  };

  return (
    <div className="relative">
      <button
        ref={anchorRef}
        type="button"
        aria-label={`Giỏ giữ chỗ (${holds.length})`}
        title="Giỏ giữ chỗ: các ô bạn đang giữ trong lúc hoàn tất đơn thuê"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        className={`relative flex h-12 items-center justify-center gap-1.5 rounded-full bg-card ring-1 ring-border transition-colors hover:bg-sunken lg:h-11 ${compact ? 'w-12' : 'px-sm'}`}
      >
        <Icon
          name="bookmark-outline"
          size={22}
          color={colors.text}
          weight={holds.length > 0 ? 'fill' : 'regular'}
        />
        {compact ? null : (
          <span aria-hidden="true" className="text-label font-semibold text-text">
            Giữ chỗ
          </span>
        )}
        {holds.length > 0 && (
          <span className="absolute -right-1 -top-1 flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-accent px-1 text-badge font-tabular text-on-accent ring-2 ring-card">
            {holds.length}
          </span>
        )}
      </button>

      {open &&
        createPortal(
          <>
            <button
              type="button"
              tabIndex={-1}
              aria-label="Đóng giỏ giữ chỗ"
              className="fixed inset-0 z-[59] cursor-default"
              onClick={() => setOpen(false)}
            />
            <div
              role="dialog"
              aria-label="Giỏ giữ chỗ"
              style={placement}
              className="sb-pop fixed z-[60] max-h-[min(78vh,560px)] overflow-y-auto rounded-[20px] bg-card shadow-sheet ring-1 ring-border"
            >
              <div aria-hidden="true" className="sb-kerb sb-kerb-thin" />
              <div className="p-sm">
                <p className="mb-sm font-sign text-[17px] font-bold text-text [font-stretch:92%]">
                  Giỏ giữ chỗ
                </p>
                {holds.length === 0 ? (
                  <p className="rounded-[14px] border-2 border-dashed border-brand/40 bg-tint-primary/40 px-sm py-md text-center text-body-sm text-muted">
                    Bạn chưa giữ chỗ ô nào.
                  </p>
                ) : (
                  <ul className="flex flex-col gap-xs">
                    {holds.map((hold) => {
                      const slot = slotById.get(hold.slotId);
                      return (
                        <li
                          key={hold.slotId}
                          className="flex items-center justify-between gap-xs rounded-[14px] bg-bg p-xs pl-sm ring-1 ring-border"
                        >
                          <div className="min-w-0">
                            <p className="truncate">
                              <span className="kerb-tag">
                                {slot?.slotCode ?? `Ô #${hold.slotId}`}
                              </span>
                            </p>
                            <p className="mt-1 truncate text-body-sm font-medium text-text/80">
                              Còn {formatCountdown(secondsUntil(hold.expiresAt, nowMs))}
                              {slot ? ` · ${slot.zoneName}` : ''}
                            </p>
                          </div>
                          <div className="flex shrink-0 gap-1">
                            <button
                              type="button"
                              disabled={!slot}
                              className="h-9 rounded-full bg-primary px-sm text-label font-semibold text-on-primary transition-colors hover:bg-primary-pressed disabled:opacity-50"
                              onClick={() => openHold(hold)}
                            >
                              Nộp hồ sơ
                            </button>
                            <button
                              type="button"
                              className="h-9 rounded-full px-sm text-label font-semibold text-error ring-1 ring-error/30 transition-colors hover:bg-tint-error"
                              onClick={() => release.mutate(hold.slotId)}
                            >
                              Bỏ giữ
                            </button>
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>
            </div>
          </>,
          document.body,
        )}
    </div>
  );
}

/**
 * Where the tray sits: under the button, right edges aligned, inside the screen. It is
 * portalled to <body> (like the notification panel) so nothing on the page -- the slot
 * plan, the map, the rental guide -- can paint over it whatever their own layers.
 */
function useTrayPlacement(
  anchorRef: RefObject<HTMLButtonElement | null>,
  open: boolean,
): CSSProperties {
  const [style, setStyle] = useState<CSSProperties>({ visibility: 'hidden' });
  useLayoutEffect(() => {
    if (!open) return;
    const place = () => {
      const rect = anchorRef.current?.getBoundingClientRect();
      if (!rect) return;
      const width = Math.min(352, window.innerWidth - 16);
      const right = Math.min(
        Math.max(8, window.innerWidth - rect.right),
        window.innerWidth - 8 - width,
      );
      setStyle({ top: rect.bottom + 8, right, width });
    };
    place();
    window.addEventListener('resize', place);
    return () => window.removeEventListener('resize', place);
  }, [anchorRef, open]);
  return style;
}
