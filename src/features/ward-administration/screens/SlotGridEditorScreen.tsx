import { lazy, Suspense, useEffect, useId, useMemo, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useSearchParams } from 'react-router-dom';

import { Button, Icon } from '@/components/common';
import { LoadingState, showToast } from '@/components/feedback';
import { SegmentedControl, TextField } from '@/components/forms';
import { AppHeader, Screen } from '@/components/layout';
import { AddressSearch } from '@/features/sidewalk-slots/components/AddressSearch';
import { zoneStreetBearings } from '@/features/sidewalk-slots/slot-3d';
import { useAuthStore } from '@/store/auth-store';
import type { MapFocus, MapPoint, SlotDraft } from '../components/SlotGridMap';
import { WardGate } from '../components/WardGate';
import { BatchPanel } from '../components/ops/grid/BatchPanel';
import { BulkStatusPanel } from '../components/ops/grid/BulkStatusPanel';
import { FeaturePanel } from '../components/ops/grid/FeaturePanel';
import { ZonePicker } from '../components/ops/grid/fields';
import { GpsControl } from '../components/ops/grid/GpsControl';
import {
  EmptyMapHint,
  GridWorkbench,
  MapFrame,
  MapLoading,
  NewSlotJump,
} from '../components/ops/grid/GridWorkbench';
import { GridError, GridLoading, NoZones } from '../components/ops/grid/GridStates';
import {
  BoundaryStrip,
  GuidanceCard,
  IdleInspector,
  SurveyTips,
} from '../components/ops/grid/Guidance';
import { MapLegend } from '../components/ops/grid/MapLegend';
import { ModePalette } from '../components/ops/grid/ModePalette';
import { NewSlotForm } from '../components/ops/grid/NewSlotForm';
import { PlacePicker } from '../components/ops/grid/PlacePicker';
import { SegmentCard, type SegmentAction } from '../components/ops/grid/SegmentCard';
import { axisFromPins } from '../components/ops/grid/street-axis';
import {
  snapToSegment,
  type GpsFix,
  type GridMode,
  type RulerInfo,
} from '../components/ops/grid/placement';
import { SlotPanel } from '../components/ops/grid/SlotPanel';
import { SlotPlanView } from '../components/ops/grid/SlotPlanView';
import {
  EmptyKerb,
  FewDataGuide,
  SlotRow,
  StatusFilterChips,
} from '../components/ops/grid/SlotRegister';
import {
  distanceMeters,
  errorMessage,
  wardConfigApi,
  type BatchPreview,
  type WardSlot,
  type WardZone,
} from '../ward-config-api';
import { ZoneEditor } from './PricingScheduleScreen';

// The Goong/mapbox bundle (~885 kB) loads with this screen only, not with every
// ward screen (the dashboard is the ward's home page).
const SlotGridMap = lazy(() =>
  import('../components/SlotGridMap').then((m) => ({ default: m.SlotGridMap })),
);

type Mode = GridMode;

const SLOTS_PER_PAGE = 20;

/** WARD-01: the ward's slot grid on the map, plus the street features slots must keep clear of. */
export function SlotGridEditorScreen() {
  return (
    <WardGate>
      <SlotGridContent />
    </WardGate>
  );
}

function SlotGridContent() {
  const userId = useAuthStore((state) => state.user?.id);
  const client = useQueryClient();
  const zones = useQuery({ queryKey: ['ward', userId, 'zones'], queryFn: wardConfigApi.listZones });
  const [zoneFilter, setZoneFilter] = useState<number | null>(null);
  const gridKey = ['ward', userId, 'slot-grid', zoneFilter];
  const grid = useQuery({
    queryKey: gridKey,
    queryFn: () => wardConfigApi.slotGrid(zoneFilter ?? undefined),
  });
  const [view, setView] = useState<'MAP' | 'PLAN'>('MAP');
  const [mode, setMode] = useState<Mode>('segment');
  // First the stretch of sidewalk (two taps), then what to do on it.
  const [segment, setSegment] = useState<MapPoint[]>([]);
  const [segmentAction, setSegmentAction] = useState<SegmentAction | null>(null);
  // The zone form open for a new zone, with the stretch it is made from (its street axis), if any.
  const [newZone, setNewZone] = useState<{ stretch: readonly [MapPoint, MapPoint] | null } | null>(
    null,
  );
  const zoneHeadingId = useId();
  // One point: the spot being placed on the stretch, a feature's spot, or a selected slot's move.
  const [pins, setPins] = useState<MapPoint[]>([]);
  // The slot last added on the map: the plan opens on it, since it may sit off the visible part.
  const [addedSlotId, setAddedSlotId] = useState<number | null>(null);
  // A tapped spot first asks what goes in it; "cỡ khác" or a placement warning opens the full form.
  const [slotDetails, setSlotDetails] = useState<{
    zoneId: number;
    size?: { widthMeters: number; lengthMeters: number };
  } | null>(null);
  const [selected, setSelected] = useState<WardSlot | null>(null);
  const [preview, setPreview] = useState<BatchPreview | null>(null);
  const [focus, setFocus] = useState<MapFocus | null>(null);
  const [myLocation, setMyLocation] = useState<GpsFix | null>(null);
  const [bulkMode, setBulkMode] = useState(false);
  const [bulkIds, setBulkIds] = useState<Set<number>>(new Set());
  const [slotQuery, setSlotQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<WardSlot['status'] | 'ALL'>('ALL');
  const [slotPage, setSlotPage] = useState(1);
  // Display only: the batch panel's measurement of its two pins, for the tape label on the map.
  const [ruler, setRuler] = useState<RulerInfo | null>(null);
  // @goongmaps/goong-map-react fires its onClick prop twice per physical tap (once for
  // its internal 'anyclick' handling, once for 'click'), so every call to onMapClick
  // below would otherwise be immediately followed by a same-point duplicate -- in batch
  // mode that silently collapses the two picked pins into one point twice in a row.
  const lastClickRef = useRef<{ point: MapPoint; at: number } | null>(null);
  // A stretch being added to a zone: a second press would add it twice.
  const [addingStretch, setAddingStretch] = useState(false);
  // The zone last placed into from "Tất cả": the next spot offers it again.
  const [lastPlaceZoneId, setLastPlaceZoneId] = useState<number | null>(null);
  // The turn being tried on one slot (map handle and the panel's field share it); dropped on save.
  const [turn, setTurn] = useState<{ slotId: number; bearing: number } | null>(null);
  // Each zone's street, read from where its slots stand: what an unturned slot lies along.
  const gridSlots = grid.data?.slots;
  const streetBearings = useMemo(() => zoneStreetBearings(gridSlots ?? []), [gridSlots]);
  const refresh = () => client.invalidateQueries({ queryKey: ['ward', userId] });

  // "Cấu hình lại" on a slot's page opens it here (?slot=<id>): on the map, picked, its sheet
  // open. Once only: the link is dropped, so a later pick or a reload is not pulled back to it.
  const [searchParams, setSearchParams] = useSearchParams();
  const linkedSlotId = searchParams.get('slot');
  useEffect(() => {
    if (!linkedSlotId || !gridSlots) return;
    setSearchParams(
      (params) => {
        params.delete('slot');
        return params;
      },
      { replace: true },
    );
    const linked = gridSlots.find((s) => String(s.slotId) === linkedSlotId);
    if (!linked) {
      showToast('Không tìm thấy ô này trên lưới ô, có thể ô đã bị xoá.');
      return;
    }
    setView('MAP');
    setMode('segment');
    setSelected(linked);
    setFocus((f) => ({
      point: { latitude: linked.latitude, longitude: linked.longitude },
      key: (f?.key ?? 0) + 1,
    }));
  }, [linkedSlotId, gridSlots, setSearchParams]);

  if (zones.isPending || grid.isPending) return <GridLoading />;
  if (zones.error || grid.error)
    return (
      <GridError
        message={errorMessage(zones.error ?? grid.error)}
        onRetry={() => {
          void zones.refetch();
          void grid.refetch();
        }}
      />
    );
  if (zones.data.length === 0) return <NoZones />;

  const data = grid.data;
  const defaultZone = zoneFilter ?? zones.data[0]!.zoneId;

  /** A map tap and a GPS fix both land here, so "đứng tại chỗ bấm GPS" behaves exactly like a tap. */
  const placePin = (point: MapPoint) => {
    setSlotDetails(null);
    // A selected slot, or a street feature: the tap is that one point.
    if (mode === 'feature' || selected) {
      setPins([point]);
      return;
    }
    if (segment.length === 2 && segmentAction === 'single') {
      setPins([snapToSegment(point, segment[0]!, segment[1]!)]);
      return;
    }
    // Picking the stretch: a third tap starts it over.
    setPreview(null);
    setPins([]);
    setSegmentAction(null);
    setSegment((s) => (s.length >= 2 ? [point] : [...s, point]));
  };
  const resetSegment = () => {
    setSegment([]);
    setSegmentAction(null);
    setPins([]);
    setPreview(null);
    setSlotDetails(null);
  };
  // Drop a second call for (near enough) the same point within a short window.
  const onMapClick = (point: MapPoint) => {
    const last = lastClickRef.current;
    const now = Date.now();
    lastClickRef.current = { point, at: now };
    if (
      last &&
      now - last.at < 300 &&
      Math.abs(last.point.latitude - point.latitude) < 1e-5 &&
      Math.abs(last.point.longitude - point.longitude) < 1e-5
    ) {
      return;
    }
    if (bulkMode) return;
    placePin(point);
  };
  const switchMode = (next: Mode) => {
    setMode(next);
    resetSegment();
    setSelected(null);
  };
  const toggleBulk = (slotId: number) =>
    setBulkIds((ids) => {
      const next = new Set(ids);
      if (next.has(slotId)) next.delete(slotId);
      else next.add(slotId);
      return next;
    });
  const exitBulk = () => {
    setBulkMode(false);
    setBulkIds(new Set());
  };
  const focusOn = (point: MapPoint) => setFocus((f) => ({ point, key: (f?.key ?? 0) + 1 }));
  const openNewZone = (stretch: readonly [MapPoint, MapPoint] | null) => {
    setView('MAP');
    exitBulk();
    setSelected(null);
    setNewZone({ stretch });
  };
  const filterZone = zones.data.find((z) => z.zoneId === zoneFilter) ?? null;
  /** One more stretch for the zone shown: its own plan in Sơ đồ. */
  const addStretchToZone = async (zone: WardZone, stretch: readonly [MapPoint, MapPoint]) => {
    if (addingStretch) return;
    setAddingStretch(true);
    try {
      const saved = await wardConfigApi.addStreetSegment(
        zone.zoneId,
        axisFromPins(stretch[0], stretch[1]),
        zone.versionToken,
      );
      showToast(
        `Đã thêm đoạn ${saved.streetSegments?.length ?? 1} cho ${zone.zoneName}, xem ở Sơ đồ.`,
      );
      resetSegment();
      await refresh();
    } catch (error) {
      showToast(errorMessage(error));
    } finally {
      setAddingStretch(false);
    }
  };
  /** A zone just made: show it, with the stretch it came from as its street, ready to place on. */
  const onZoneCreated = async (zone: WardZone) => {
    const stretch = newZone?.stretch ?? null;
    setNewZone(null);
    setZoneFilter(zone.zoneId);
    setSlotPage(1);
    if (stretch) {
      try {
        await wardConfigApi.addStreetSegment(
          zone.zoneId,
          axisFromPins(stretch[0], stretch[1]),
          zone.versionToken,
        );
      } catch (error) {
        showToast(`Đã tạo khu vực, nhưng chưa lưu được đoạn đường: ${errorMessage(error)}`);
      }
    }
    await refresh();
    // The new zone has no slots for the map to frame: bring the stretch back into view.
    if (stretch)
      focusOn({
        latitude: (stretch[0].latitude + stretch[1].latitude) / 2,
        longitude: (stretch[0].longitude + stretch[1].longitude) / 2,
      });
  };

  const query = slotQuery.trim().toLowerCase();
  const filteredSlots = data.slots.filter(
    (s) =>
      (statusFilter === 'ALL' || s.status === statusFilter) &&
      (!query || s.slotCode.toLowerCase().includes(query)),
  );
  const totalPages = Math.max(1, Math.ceil(filteredSlots.length / SLOTS_PER_PAGE));
  const page = Math.min(slotPage, totalPages);
  const visibleSlots = filteredSlots.slice((page - 1) * SLOTS_PER_PAGE, page * SLOTS_PER_PAGE);
  const bulkSlots = data.slots.filter((s) => bulkIds.has(s.slotId));

  const guidance = bulkMode
    ? 'Chạm các ô trên bản đồ hoặc trong danh sách để chọn/bỏ chọn.'
    : mode === 'feature'
      ? 'Chạm lên bản đồ để đặt vị trí.'
      : segment.length === 0
        ? 'Chọn đoạn vỉa hè: chạm (hoặc bấm Vị trí của tôi) tại ĐIỂM ĐẦU.'
        : segment.length === 1
          ? 'Đã có điểm đầu. Chạm (hoặc bấm Vị trí của tôi) tại ĐIỂM CUỐI của đoạn.'
          : segmentAction === 'single'
            ? 'Chạm vào chỗ cần đặt trên đoạn, rồi chọn đặt gì vào: ô sạp hay chướng ngại vật.'
            : segmentAction === 'batch'
              ? 'Đã chọn đoạn vỉa hè. Chạm lần nữa để chọn lại từ đầu.'
              : 'Đã chọn đoạn vỉa hè. Chọn cách đặt ô ở khung bên phải.';
  const segmentLine = segment.length === 2 ? ([segment[0]!, segment[1]!] as const) : null;
  const placing = !bulkMode && mode === 'segment' && segmentAction === 'single' && !selected;
  const emptyGrid =
    data.slots.length === 0 && data.features.length === 0 && segment.length === 0 && !bulkMode;
  const showNewSlot = placing && !!pins[0];
  const editingSlot =
    !bulkMode && mode === 'segment' && selected?.canEditGeometry ? selected : null;
  const draftBearing = turn && turn.slotId === selected?.slotId ? turn.bearing : null;
  const draft: SlotDraft | null = editingSlot
    ? { slotId: editingSlot.slotId, position: pins[0] ?? null, bearing: draftBearing }
    : null;

  return (
    <Screen width="wide">
      <AppHeader title="Lưới ô sạp" back subtitle="Vẽ và quản lý ô trên bản đồ" />
      <ZonePicker
        label="Khu vực"
        allLabel="Tất cả"
        zones={zones.data}
        value={zoneFilter}
        onChange={(v) => {
          setZoneFilter(v);
          setSelected(null);
          setBulkIds(new Set());
          setSlotPage(1);
        }}
      />
      {!data.boundaryConfigured && <BoundaryStrip />}

      <div className="my-sm flex flex-wrap items-center justify-between gap-sm">
        <div className="w-full max-w-[260px]">
          <SegmentedControl
            value={view}
            onChange={(next) => {
              setView(next);
              switchMode('segment');
              exitBulk();
              // The plan is one street: open it on a zone rather than on "Tất cả".
              if (next === 'PLAN' && zoneFilter == null) setZoneFilter(zones.data[0]!.zoneId);
            }}
            options={[
              { value: 'MAP', label: 'Bản đồ' },
              { value: 'PLAN', label: 'Sơ đồ' },
            ]}
          />
        </div>
        <Button
          label="Thêm khu vực"
          variant="outline"
          icon={<Icon name="plus" size={18} color="currentColor" />}
          fullWidth={false}
          onPress={() => openNewZone(mode === 'segment' ? segmentLine : null)}
        />
      </div>

      {view === 'PLAN' ? (
        <SlotPlanView
          // A zone of its own: what was being drawn or picked in another one does not carry over.
          key={zoneFilter ?? 'none'}
          zones={zones.data}
          zoneId={zoneFilter}
          slots={data.slots}
          features={data.features}
          initialSlotId={addedSlotId}
          onRefresh={() => void refresh()}
        />
      ) : (
        <GridWorkbench
          palette={
            bulkMode ? (
              <p className="flex min-h-14 items-center gap-sm rounded-[16px] bg-tint-primary px-md text-body-md font-semibold text-primary ring-1 ring-primary/25">
                <Icon name="check-circle" size={22} color="currentColor" />
                Đang chọn nhiều ô: {bulkIds.size} ô đã chọn
              </p>
            ) : (
              <ModePalette value={mode} onChange={switchMode} />
            )
          }
          map={
            <>
              <MapFrame>
                {/* Overlays come first in the DOM so Tab reaches search and GPS before the map's dots. */}
                {/* Search across the top; the right edge is the map's tool rail (MapRail). */}
                <div className="pointer-events-none absolute inset-x-0 top-0 z-10 flex flex-col items-start gap-xs p-sm md:pr-[68px]">
                  <div
                    role="search"
                    aria-label="Tìm địa chỉ"
                    className="pointer-events-auto w-full max-w-[440px] rounded-[16px] bg-card/95 p-xs shadow-sheet ring-1 ring-border backdrop-blur-md"
                  >
                    <AddressSearch onPick={(match) => focusOn(match)} />
                  </div>
                </div>
                <GpsControl
                  disabled={bulkMode}
                  myLocation={myLocation}
                  onGps={(fix) => {
                    setMyLocation(fix);
                    focusOn(fix);
                    placePin({ latitude: fix.latitude, longitude: fix.longitude });
                  }}
                />
                {emptyGrid && <EmptyMapHint text="Chạm điểm đầu của đoạn vỉa hè cần đặt ô." />}
                <Suspense
                  fallback={<MapLoading label={<LoadingState label="Đang tải bản đồ" />} />}
                >
                  <SlotGridMap
                    slots={data.slots}
                    features={data.features}
                    selectedSlotId={selected?.slotId ?? null}
                    highlightedSlotIds={bulkMode ? bulkIds : undefined}
                    pins={mode === 'segment' ? [...segment, ...pins] : pins}
                    segment={mode === 'segment' ? segmentLine : undefined}
                    candidates={preview?.candidates ?? []}
                    focus={focus}
                    myLocation={myLocation}
                    ruler={!bulkMode && segmentAction === 'batch' ? ruler : null}
                    streetBearings={streetBearings}
                    draft={draft}
                    onMoveSlot={editingSlot ? (_slot, point) => setPins([point]) : undefined}
                    onTurnSlot={
                      editingSlot
                        ? (slot, bearing) => setTurn({ slotId: slot.slotId, bearing })
                        : undefined
                    }
                    onMapClick={onMapClick}
                    onSelectSlot={(slot) => {
                      if (bulkMode) {
                        toggleBulk(slot.slotId);
                        return;
                      }
                      if (mode !== 'segment') return;
                      // Picking the stretch's end: a dot there is the end, not a slot to edit.
                      if (!selected && segment.length === 1) {
                        placePin({ latitude: slot.latitude, longitude: slot.longitude });
                        return;
                      }
                      setSelected(slot);
                      setPins([]);
                    }}
                  />
                </Suspense>
              </MapFrame>
              {/* The key sits under the map, not on it, so it never covers a slot or a control. */}
              <MapLegend slots={data.slots} features={data.features} />
              {showNewSlot && (
                <NewSlotJump latitude={pins[0]!.latitude} longitude={pins[0]!.longitude} />
              )}
            </>
          }
          inspector={
            newZone ? (
              <ZoneEditor
                key="new-zone"
                zone={null}
                headingId={zoneHeadingId}
                onClose={() => setNewZone(null)}
                onSaved={(_id, zone) => void onZoneCreated(zone)}
                onConflict={() => undefined}
              />
            ) : (
              <>
                <GuidanceCard mode={mode} bulk={bulkMode} text={guidance} />
                <SurveyTips />
                {bulkMode && (
                  <BulkStatusPanel
                    slots={bulkSlots}
                    onDone={() => {
                      exitBulk();
                      void refresh();
                    }}
                    onCancel={exitBulk}
                  />
                )}
                {!bulkMode && mode === 'segment' && selected && (
                  <SlotPanel
                    key={selected.versionToken}
                    slot={selected}
                    zones={zones.data}
                    newPosition={selected.canEditGeometry ? (pins[0] ?? null) : null}
                    streetBearing={streetBearings.get(selected.zoneId) ?? null}
                    draftBearing={draftBearing}
                    onDraftBearing={(bearing) =>
                      setTurn(bearing == null ? null : { slotId: selected.slotId, bearing })
                    }
                    onClose={() => setSelected(null)}
                    onChanged={(slot) => {
                      setSelected(slot);
                      setPins([]);
                      setTurn(null);
                      void refresh();
                    }}
                  />
                )}
                {!bulkMode && mode === 'segment' && !selected && segmentLine && (
                  <SegmentCard
                    meters={distanceMeters(segmentLine[0], segmentLine[1])}
                    action={segmentAction}
                    onChoose={(next) => {
                      setSegmentAction(next);
                      setPins([]);
                      setPreview(null);
                      setSlotDetails(null);
                    }}
                    onReset={resetSegment}
                    onNewZone={() => openNewZone(segmentLine)}
                    addToZone={
                      filterZone
                        ? {
                            zoneName: filterZone.zoneName,
                            onAdd: () => void addStretchToZone(filterZone, segmentLine),
                            busy: addingStretch,
                          }
                        : undefined
                    }
                  />
                )}
                {placing && pins[0] && slotDetails && (
                  <NewSlotForm
                    key={`${pins[0].latitude},${pins[0].longitude}`}
                    point={pins[0]}
                    zones={zones.data}
                    defaultZoneId={slotDetails.zoneId}
                    defaultSize={slotDetails.size}
                    onCreated={(slot) => {
                      setPins([]);
                      setSlotDetails(null);
                      setAddedSlotId(slot.slotId);
                      void refresh();
                    }}
                  />
                )}
                {placing && pins[0] && !slotDetails && (
                  <PlacePicker
                    key={`${pins[0].latitude},${pins[0].longitude}`}
                    point={pins[0]}
                    zones={zones.data}
                    defaultZoneId={
                      zoneFilter ??
                      (zones.data.some((z) => z.zoneId === lastPlaceZoneId)
                        ? lastPlaceZoneId!
                        : defaultZone)
                    }
                    onPlaced={(slot) => {
                      setPins([]);
                      if (slot) {
                        setAddedSlotId(slot.slotId);
                        setLastPlaceZoneId(slot.zoneId);
                      }
                      void refresh();
                    }}
                    onDetails={(zoneId, size) => setSlotDetails({ zoneId, size })}
                    onCancel={() => setPins([])}
                  />
                )}
                {!bulkMode && mode === 'segment' && !selected && !segmentLine && <IdleInspector />}
                {!bulkMode && mode === 'segment' && !selected && segmentAction === 'batch' && (
                  <BatchPanel
                    pins={segment}
                    onResetPins={resetSegment}
                    zones={zones.data}
                    defaultZoneId={defaultZone}
                    preview={preview}
                    onPreview={setPreview}
                    onRuler={setRuler}
                    onCreated={() => {
                      resetSegment();
                      void refresh();
                    }}
                  />
                )}
                {!bulkMode && mode === 'feature' && (
                  <FeaturePanel
                    point={pins[0] ?? null}
                    zones={zones.data}
                    defaultZoneId={defaultZone}
                    features={data.features}
                    onFocus={focusOn}
                    onClearPoint={() => setPins([])}
                    onChanged={() => {
                      setPins([]);
                      void refresh();
                    }}
                  />
                )}
              </>
            )
          }
        />
      )}

      <section aria-labelledby="grid-register" className="mt-md flex flex-col gap-md">
        <div className="flex flex-wrap items-end justify-between gap-sm">
          <h2
            id="grid-register"
            className="font-heading text-[24px] font-bold leading-[1.2] tracking-[-0.015em] text-text"
          >
            {filteredSlots.length === data.slots.length
              ? `Ô trên lưới (${data.slots.length})`
              : `Ô trên lưới (${filteredSlots.length}/${data.slots.length} khớp bộ lọc)`}
          </h2>
          <Button
            label={bulkMode ? 'Thoát chọn nhiều' : 'Chọn nhiều ô'}
            variant={bulkMode ? 'ghost' : 'outline'}
            fullWidth={false}
            icon={
              <Icon
                name={bulkMode ? 'close' : 'check-circle-outline'}
                size={18}
                color="currentColor"
              />
            }
            onPress={() => {
              if (bulkMode) exitBulk();
              else {
                setBulkMode(true);
                setSelected(null);
                setPins([]);
                setPreview(null);
              }
            }}
          />
        </div>
        <div className="grid gap-sm lg:grid-cols-[minmax(0,300px)_minmax(0,1fr)] lg:items-end lg:gap-lg">
          <div className="cq min-w-0">
            <TextField
              label="Tìm theo mã ô"
              value={slotQuery}
              onChangeText={(v) => {
                setSlotQuery(v);
                setSlotPage(1);
              }}
              placeholder="VD: NVL-05"
              maxLength={30}
            />
          </div>
          <StatusFilterChips
            slots={data.slots}
            value={statusFilter}
            onChange={(v) => {
              setStatusFilter(v);
              setSlotPage(1);
            }}
          />
        </div>
        {bulkMode && filteredSlots.length > 0 && (
          <div className="flex flex-wrap gap-sm">
            <Button
              label={`Chọn tất cả ${filteredSlots.length} ô khớp bộ lọc`}
              variant="ghost"
              fullWidth={false}
              onPress={() => setBulkIds(new Set(filteredSlots.map((s) => s.slotId)))}
            />
            <Button
              label="Bỏ chọn tất cả"
              variant="ghost"
              fullWidth={false}
              disabled={bulkIds.size === 0}
              onPress={() => setBulkIds(new Set())}
            />
          </div>
        )}
        {visibleSlots.length === 0 && <EmptyKerb text="Không có ô nào khớp bộ lọc." />}
        {visibleSlots.length > 0 && (
          <ul className="grid gap-xs lg:grid-cols-2">
            {visibleSlots.map((slot) => (
              <li key={slot.slotId} className="min-w-0">
                <SlotRow
                  slot={slot}
                  bulkMode={bulkMode}
                  checked={bulkIds.has(slot.slotId)}
                  selected={!bulkMode && selected?.slotId === slot.slotId}
                  onPress={() => {
                    focusOn(slot);
                    if (bulkMode) {
                      toggleBulk(slot.slotId);
                      return;
                    }
                    switchMode('segment');
                    setSelected(slot);
                  }}
                />
              </li>
            ))}
          </ul>
        )}
        {totalPages > 1 && (
          <div className="flex items-center justify-between gap-sm">
            <Button
              label="Trang trước"
              variant="outline"
              fullWidth={false}
              icon={<Icon name="chevron-left" size={18} color="currentColor" />}
              disabled={page <= 1}
              onPress={() => setSlotPage(page - 1)}
            />
            <span className="whitespace-nowrap font-tabular text-body-md font-semibold text-text">
              Trang {page}/{totalPages}
            </span>
            <Button
              label="Trang sau"
              variant="outline"
              fullWidth={false}
              disabled={page >= totalPages}
              onPress={() => setSlotPage(page + 1)}
            />
          </div>
        )}
        {data.slots.length <= 2 && !bulkMode && <FewDataGuide />}
      </section>
    </Screen>
  );
}
