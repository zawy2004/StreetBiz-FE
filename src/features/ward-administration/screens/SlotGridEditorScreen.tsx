import { lazy, Suspense, useEffect, useId, useMemo, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useSearchParams } from 'react-router-dom';

import { Button, Icon } from '@/components/common';
import { ConfirmDialog, LoadingState, showToast } from '@/components/feedback';
import { SegmentedControl, TextField } from '@/components/forms';
import { AppHeader, Screen } from '@/components/layout';
import { AddressSearch } from '@/features/sidewalk-slots/components/AddressSearch';
import { zoneStreetBearings } from '@/features/sidewalk-slots/slot-3d';
import { useAuthStore } from '@/store/auth-store';
import type { MapFocus, MapPoint, SlotDraft } from '../components/SlotGridMap';
import { WardGate } from '../components/WardGate';
import { BatchPanel } from '../components/ops/grid/BatchPanel';
import { mapPlacing } from '../components/ops/grid/map-placing';
import { BulkStatusPanel } from '../components/ops/grid/BulkStatusPanel';
import { FeaturePanel } from '../components/ops/grid/FeaturePanel';
import { ZoneCombobox } from '../components/ops/grid/ZoneCombobox';
import { zoneChoices } from '../components/ops/grid/zone-search';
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
import {
  FirstPointCard,
  SegmentCard,
  type SegmentAction,
} from '../components/ops/grid/SegmentCard';
import { MIN_STRETCH_METERS, pathPieces } from '../components/ops/grid/street-axis';
import { ZONE_LIMITS } from '../components/ops/schedule/zone-limits';
import { AreaCard, FirstAreaPointCard } from '../components/ops/grid/AreaCard';
import { axisOfEnds } from '../components/ops/grid/area-redraw';
import {
  snapToPath,
  type GpsFix,
  type GridMode,
  type RulerInfo,
} from '../components/ops/grid/placement';
import { SlotPanel } from '../components/ops/grid/SlotPanel';
import {
  nearestZoneId,
  keepOnOwnStretch,
  OWN_STRETCH_ONLY,
  zoneAreaShapes,
} from '../components/ops/grid/zone-areas';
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
import { wardApi } from '../ward-api';
import { ZoneEditor } from './PricingScheduleScreen';

// The Goong/mapbox bundle (~885 kB) loads with this screen only, not with every
// ward screen (the dashboard is the ward's home page).
const SlotGridMap = lazy(() =>
  import('../components/SlotGridMap').then((m) => ({ default: m.SlotGridMap })),
);

type Mode = GridMode;

const SLOTS_PER_PAGE = 20;

/** The most straight pieces one pick may have. */
const MAX_PIECES = 20;

/** The zone id the area being drawn is shown under on the map, until it is saved. */
const DRAFT_ZONE_ID = -1;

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
  // First the stretch of sidewalk (two taps, or more along a street that bends), then what to do on it.
  const [segment, setSegment] = useState<MapPoint[]>([]);
  const [segmentAction, setSegmentAction] = useState<SegmentAction | null>(null);
  // The map draws zones (Bản đồ), the plan draws a zone's stretches inside its area (Sơ đồ). On
  // the map two taps are a zone's centre line: a new zone, or the new area of one that exists.
  const [area, setArea] = useState<MapPoint[]>([]);
  // The zone form open for a new zone. "Tạo khu vực" elsewhere (Giá & khung giờ) opens it here
  // (?newZone=1): a zone is made on the map, its two taps being its centre line.
  const [openParams] = useSearchParams();
  const [newZone, setNewZone] = useState(() => openParams.get('newZone') === '1');
  // The zone whose area is being redrawn ("Mở rộng khu có sẵn"): its form is open on the new line.
  const [extendZoneId, setExtendZoneId] = useState<number | null>(null);
  // While a zone form is open, the taps are its centre line (and name its two ends).
  const [zoneEnds, setZoneEnds] = useState<MapPoint[]>([]);
  const [confirmDeleteZone, setConfirmDeleteZone] = useState(false);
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
  // The zone last placed into from "Tất cả": the next spot offers it again.
  const [lastPlaceZoneId, setLastPlaceZoneId] = useState<number | null>(null);
  // The turn being tried on one slot (map handle and the panel's field share it); dropped on save.
  const [turn, setTurn] = useState<{ slotId: number; bearing: number } | null>(null);
  // Each zone's street, read from where its slots stand: what an unturned slot lies along.
  const gridSlots = grid.data?.slots;
  const streetBearings = useMemo(() => zoneStreetBearings(gridSlots ?? []), [gridSlots]);
  const refresh = () => client.invalidateQueries({ queryKey: ['ward', userId] });
  // Every zone's area, drawn on the map so the officer sees where each zone lies.
  const zoneAreas = useMemo(() => zoneAreaShapes(zones.data ?? []), [zones.data]);
  // A zone picked that has no centre line yet: framed on its slots once they have loaded.
  const [frameZoneId, setFrameZoneId] = useState<number | null>(null);
  useEffect(() => {
    if (frameZoneId == null || frameZoneId !== zoneFilter || !gridSlots) return;
    setFrameZoneId(null);
    const points = gridSlots.filter((s) => s.zoneId === frameZoneId);
    if (points.length > 0) setFocus((f) => ({ area: points, key: (f?.key ?? 0) + 1 }));
  }, [frameZoneId, zoneFilter, gridSlots]);

  // "Cấu hình lại" on a slot's page opens it here (?slot=<id>): on the map, picked, its sheet
  // open. Once only: the link is dropped, so a later pick or a reload is not pulled back to it.
  const [searchParams, setSearchParams] = useSearchParams();
  const linkedSlotId = searchParams.get('slot');
  // The editor opens on "Tất cả" showing the whole ward: every zone's area and every slot, once.
  // Not when it was opened on one slot, which is framed below instead.
  const [openedOnSlot] = useState(linkedSlotId != null);
  const wardFramed = useRef(false);
  useEffect(() => {
    if (wardFramed.current || openedOnSlot || !gridSlots || !zones.data) return;
    wardFramed.current = true;
    const area = [...zoneAreas.flatMap((z) => z.rectangles.flat()), ...gridSlots];
    if (area.length > 0) setFocus((f) => ({ area, key: (f?.key ?? 0) + 1 }));
  }, [openedOnSlot, gridSlots, zones.data, zoneAreas]);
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
  // The ?newZone link is used once: dropped, so a reload is not pulled back into a new zone.
  useEffect(() => {
    if (searchParams.get('newZone') == null) return;
    setSearchParams(
      (params) => {
        params.delete('newZone');
        return params;
      },
      { replace: true },
    );
  }, [searchParams, setSearchParams]);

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
  // With no zone yet, the map is still shown while the first one is being made.
  if (zones.data.length === 0 && !newZone)
    return (
      <NoZones
        onCreate={() => {
          setZoneEnds([]);
          setNewZone(true);
        }}
      />
    );

  const data = grid.data;
  const defaultZone = zoneFilter ?? zones.data[0]?.zoneId ?? 0;

  const moveSelected = (point: MapPoint) => {
    if (!selected) return;
    const zone = zones.data?.find((z) => z.zoneId === selected.zoneId);
    const kept = keepOnOwnStretch(zone, selected, point);
    if (kept.clamped) showToast(OWN_STRETCH_ONLY);
    setPins([kept.point]);
  };

  /** A map tap and a GPS fix both land here, so "đứng tại chỗ bấm GPS" behaves exactly like a tap. */
  const placePin = (point: MapPoint) => {
    // A zone form is open: a tap marks an end of its centre line (first "Đoạn từ", then "Đoạn
    // đến"); a third tap starts over.
    if (newZone || extendZoneId != null) {
      setZoneEnds((ends) => (ends.length >= 2 ? [point] : [...ends, point]));
      return;
    }
    setSlotDetails(null);
    // A selected slot moves only along its own stretch.
    if (selected) {
      moveSelected(point);
      return;
    }
    // The map draws zones: the tap is an end of a zone's centre line.
    if (!mapPlacing.enabled) {
      if (data.boundaryConfigured) {
        wardApi.verify(point).then(
          (result) =>
            result.inside
              ? addAreaPoint(point)
              : showToast('Điểm này nằm ngoài phường của bạn: chỉ vẽ khu vực trong phường.'),
          () => addAreaPoint(point),
        );
        return;
      }
      addAreaPoint(point);
      return;
    }
    // A street feature: the tap is that one point.
    if (mode === 'feature') {
      setPins([point]);
      return;
    }
    if (segment.length >= 2 && segmentAction === 'single') {
      setPins([snapToPath(point, segment)]);
      return;
    }
    // Picking a stretch: anywhere in the officer's own ward. Which zone it can join, or whether it
    // makes a new one, is told once the line is picked (the card).
    if (data.boundaryConfigured) {
      // The server refuses a stretch outside the ward on save; say so at the tap instead. Should the
      // check itself fail, the point is taken and the save has the last word.
      wardApi.verify(point).then(
        (result) =>
          result.inside
            ? addPoint(point)
            : showToast('Điểm này nằm ngoài phường của bạn: chỉ chọn đoạn đường trong phường.'),
        () => addPoint(point),
      );
      return;
    }
    addPoint(point);
  };
  /** An end of the zone's centre line being drawn; a third tap starts a new one. */
  const addAreaPoint = (point: MapPoint) => {
    if (area.length === 1 && distanceMeters(area[0]!, point) < MIN_STRETCH_METERS) {
      showToast(`Hai đầu khu phải cách nhau ít nhất ${MIN_STRETCH_METERS} m.`);
      return;
    }
    setArea(area.length >= 2 ? [point] : [...area, point]);
  };
  /** A point taken for the line being picked (or the start of a new one after a batch). */
  const addPoint = (point: MapPoint) => {
    setPreview(null);
    setPins([]);
    // Spreading a batch: a tap starts a new stretch.
    if (segmentAction === 'batch') {
      setSegmentAction(null);
      setSegment([point]);
      return;
    }
    // Picking the stretch: each tap adds a point, so a street that bends is followed piece by piece.
    const last = segment.at(-1);
    if (last && distanceMeters(last, point) < MIN_STRETCH_METERS) {
      showToast(`Hai điểm liền nhau phải cách ít nhất ${MIN_STRETCH_METERS} m.`);
      return;
    }
    if (segment.length > MAX_PIECES) {
      showToast(`Mỗi lần chọn tối đa ${MAX_PIECES} khúc.`);
      return;
    }
    setSegment((s) => [...s, point]);
  };
  /** Drop the last point picked (and whatever was being done on the line). */
  const undoPoint = () => {
    setSegment((s) => s.slice(0, -1));
    setSegmentAction(null);
    setPins([]);
    setPreview(null);
    setSlotDetails(null);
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
  /** A zone form on the map: blank (two taps make its centre line), or on the area just drawn. */
  const openZoneForm = (zoneId: number | null, ends: readonly MapPoint[] = []) => {
    setView('MAP');
    exitBulk();
    setSelected(null);
    resetSegment();
    setArea([]);
    setZoneEnds([...ends]);
    setNewZone(zoneId == null);
    setExtendZoneId(zoneId);
  };
  const openNewZone = () => openZoneForm(null);
  const closeNewZone = () => {
    setNewZone(false);
    setExtendZoneId(null);
    setZoneEnds([]);
  };
  const shownZone = zones.data.find((z) => z.zoneId === zoneFilter) ?? null;
  const askDeleteZone = () => {
    if (!shownZone) return;
    if (shownZone.slotCount > 0 || shownZone.featureCount > 0)
      showToast(
        `Khu ${shownZone.zoneName} còn ${shownZone.slotCount} ô, ${shownZone.featureCount} chướng ngại vật: xoá chúng ở Sơ đồ trước rồi mới xoá khu.`,
      );
    else setConfirmDeleteZone(true);
  };
  const deleteShownZone = async () => {
    setConfirmDeleteZone(false);
    if (!shownZone) return;
    try {
      await wardConfigApi.deleteZone(shownZone);
      showToast('Đã xoá khu vực');
      setZoneFilter(null);
      setSelected(null);
      resetSegment();
    } catch (error) {
      showToast(errorMessage(error));
    }
    await refresh();
  };
  /** Pick a zone (chip or its name on the map): on the map, fly to its area. */
  const pickZone = (zoneId: number | null) => {
    // The area being drawn is labelled on the map too, but it is no zone yet.
    if (zoneId != null && zoneId < 0) return;
    setZoneFilter(zoneId);
    setSelected(null);
    setBulkIds(new Set());
    setSlotPage(1);
    if (view !== 'MAP') return;
    const area = zoneAreas
      .filter((z) => zoneId == null || z.zoneId === zoneId)
      .flatMap((z) => z.rectangles.flat());
    if (area.length > 0) setFocus((f) => ({ area, key: (f?.key ?? 0) + 1 }));
    else if (zoneId != null) setFrameZoneId(zoneId);
  };
  /** A zone just made, or its area redrawn: shown, and framed on its area. */
  const onZoneSaved = async (zone: WardZone) => {
    closeNewZone();
    setZoneFilter(zone.zoneId);
    setSlotPage(1);
    await refresh();
    const shape = zoneAreaShapes([zone])[0];
    if (shape) setFocus((f) => ({ area: shape.rectangles.flat(), key: (f?.key ?? 0) + 1 }));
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
    : !mapPlacing.enabled
      ? area.length === 0
        ? 'Chạm hai điểm dọc tim đường để vẽ vùng khu: tạo khu vực mới hoặc mở rộng khu có sẵn. Chạm một ô để sửa. Đoạn đường và ô thêm ở tab Sơ đồ.'
        : area.length === 1
          ? 'Đã có đầu khu. Chạm điểm cuối khu dọc tim đường.'
          : 'Đã vẽ vùng khu. Tạo khu vực mới hoặc mở rộng khu có sẵn ở khung bên phải; chạm lần nữa để vẽ lại.'
      : mode === 'feature'
        ? 'Chạm lên bản đồ để đặt vị trí.'
        : segment.length === 0
          ? 'Chọn đoạn vỉa hè: chạm (hoặc bấm Vị trí của tôi) tại ĐIỂM ĐẦU.'
          : segment.length === 1
            ? 'Đã có điểm đầu. Chạm điểm tiếp theo dọc đường; đường cong thì chạm nhiều điểm theo đường.'
            : segmentAction === 'single'
              ? 'Chạm vào chỗ cần đặt trên đoạn, rồi chọn đặt gì vào: ô sạp hay chướng ngại vật.'
              : segmentAction === 'batch'
                ? 'Đã chọn đoạn vỉa hè. Chạm lần nữa để chọn lại từ đầu.'
                : 'Đã chọn đoạn vỉa hè. Chạm tiếp để nối thêm điểm, hoặc chọn việc cần làm ở khung bên phải.';
  // The picked line, once it has two points or more.
  const segmentPath = segment.length >= 2 ? segment : null;
  // The zone form open, and the centre line drawn so far: shown on the map as the area it makes.
  const formOpen = newZone || extendZoneId != null;
  const extendZone = zones.data.find((z) => z.zoneId === extendZoneId) ?? null;
  const drawnEnds = formOpen ? zoneEnds : mapPlacing.enabled ? [] : area;
  const drawnAxis = drawnEnds.length === 2 ? axisOfEnds(drawnEnds) : null;
  const shownAreas = !drawnAxis
    ? zoneAreas
    : extendZone
      ? zoneAreaShapes(
          zones.data.map((z) =>
            z.zoneId === extendZone.zoneId ? { ...z, areaAxis: drawnAxis } : z,
          ),
        )
      : [
          ...zoneAreas,
          ...zoneAreaShapes([
            {
              zoneId: DRAFT_ZONE_ID,
              zoneName: 'Vùng đang vẽ',
              areaAxis: drawnAxis,
              areaHalfWidthMeters: ZONE_LIMITS.defaultAreaHalfWidth,
              streetSegments: [],
            } as unknown as WardZone,
          ]),
        ];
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
      {/* One toolbar: map or plan on the left, the zone in the middle, a new zone on the right. */}
      <div className="mb-sm grid items-center gap-sm md:grid-cols-[1fr_minmax(320px,480px)_1fr]">
        <div className="w-full sm:w-auto md:justify-self-start">
          <SegmentedControl
            value={view}
            onChange={(next) => {
              setView(next);
              switchMode('segment');
              exitBulk();
              setArea([]);
              // The plan is one street: open it on a zone rather than on "Tất cả".
              if (next === 'PLAN' && zoneFilter == null && zones.data[0])
                setZoneFilter(zones.data[0].zoneId);
            }}
            options={[
              { value: 'MAP', label: 'Bản đồ' },
              { value: 'PLAN', label: 'Sơ đồ' },
            ]}
          />
        </div>
        <div className="min-w-0">
          <ZoneCombobox
            label="Khu vực"
            eyebrow="Khu vực"
            choices={zoneChoices(zones.data, 'Tất cả')}
            value={zoneFilter}
            onChange={pickZone}
          />
        </div>
        <div className="flex flex-wrap gap-sm md:justify-end md:justify-self-end">
          {shownZone && (
            <Button
              label="Xoá khu vực"
              variant="danger"
              icon={<Icon name="trash-can-outline" size={18} color="currentColor" />}
              fullWidth={false}
              onPress={askDeleteZone}
            />
          )}
          <Button
            label="Thêm khu vực"
            variant="outline"
            icon={<Icon name="plus" size={18} color="currentColor" />}
            fullWidth={false}
            onPress={() => openNewZone()}
          />
        </div>
      </div>
      {!data.boundaryConfigured && <BoundaryStrip />}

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
          onDrawArea={() => {
            setView('MAP');
            setArea([]);
          }}
        />
      ) : (
        <GridWorkbench
          palette={
            bulkMode ? (
              <p className="flex min-h-14 items-center gap-sm rounded-[16px] bg-tint-primary px-md text-body-md font-semibold text-primary ring-1 ring-primary/25">
                <Icon name="check-circle" size={22} color="currentColor" />
                Đang chọn nhiều ô: {bulkIds.size} ô đã chọn
              </p>
            ) : mapPlacing.enabled ? (
              <ModePalette value={mode} onChange={switchMode} />
            ) : null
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
                {emptyGrid && area.length === 0 && (
                  <EmptyMapHint
                    text={
                      mapPlacing.enabled
                        ? 'Chạm điểm đầu của đoạn vỉa hè cần đặt ô.'
                        : 'Chạm đầu khu vực cần vẽ.'
                    }
                  />
                )}
                <Suspense
                  fallback={<MapLoading label={<LoadingState label="Đang tải bản đồ" />} />}
                >
                  <SlotGridMap
                    slots={data.slots}
                    features={data.features}
                    selectedSlotId={selected?.slotId ?? null}
                    highlightedSlotIds={bulkMode ? bulkIds : undefined}
                    pins={
                      formOpen
                        ? zoneEnds
                        : !mapPlacing.enabled
                          ? [...area, ...pins]
                          : mode === 'segment'
                            ? [...segment, ...pins]
                            : pins
                    }
                    segment={
                      formOpen
                        ? undefined
                        : !mapPlacing.enabled
                          ? drawnAxis
                            ? area
                            : undefined
                          : mode === 'segment'
                            ? segmentPath
                            : undefined
                    }
                    zoneAreas={shownAreas}
                    activeZoneId={drawnAxis ? (extendZoneId ?? DRAFT_ZONE_ID) : zoneFilter}
                    onPickZone={pickZone}
                    candidates={preview?.candidates ?? []}
                    focus={focus}
                    myLocation={myLocation}
                    ruler={!bulkMode && segmentAction === 'batch' ? ruler : null}
                    streetBearings={streetBearings}
                    draft={draft}
                    onMoveSlot={editingSlot ? (_slot, point) => moveSelected(point) : undefined}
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
                      // Picking the stretch: a dot there is its next point, not a slot to edit.
                      if (!selected && segment.length >= 1 && segmentAction == null) {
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
            formOpen ? (
              <ZoneEditor
                key={extendZone ? `extend-${extendZone.zoneId}` : 'new-zone'}
                zone={extendZone}
                ends={zoneEnds}
                headingId={zoneHeadingId}
                onClose={closeNewZone}
                onSaved={(_id, zone) => void onZoneSaved(zone)}
                onConflict={() => undefined}
              />
            ) : (
              <>
                <GuidanceCard mode={mode} bulk={bulkMode} text={guidance} />
                {mapPlacing.enabled && <SurveyTips />}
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
                {!bulkMode && !mapPlacing.enabled && !selected && area.length === 1 && (
                  <FirstAreaPointCard onUndo={() => setArea([])} />
                )}
                {!bulkMode && !mapPlacing.enabled && !selected && area.length === 2 && (
                  <AreaCard
                    // A new line: the zone offered first is worked out again.
                    key={area.map((p) => `${p.latitude},${p.longitude}`).join('|')}
                    ends={[area[0]!, area[1]!]}
                    zones={zones.data}
                    slots={data.slots}
                    defaultZoneId={zoneFilter ?? nearestZoneId(zones.data, area)}
                    onNewZone={() => openZoneForm(null, area)}
                    onExtend={(zoneId) => openZoneForm(zoneId, area)}
                    onReset={() => setArea([])}
                  />
                )}
                {!bulkMode &&
                  mapPlacing.enabled &&
                  mode === 'segment' &&
                  !selected &&
                  segmentPath && (
                    <SegmentCard
                      canPlace
                      // A point added or dropped: the card starts over.
                      key={segmentPath.length}
                      pieceMeters={pathPieces(segmentPath).map(([a, b]) => distanceMeters(a, b))}
                      action={segmentAction}
                      onChoose={(next) => {
                        setSegmentAction(next);
                        setPins([]);
                        setPreview(null);
                        setSlotDetails(null);
                      }}
                      onReset={resetSegment}
                      onUndo={undoPoint}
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
                {!bulkMode &&
                  mode === 'segment' &&
                  !selected &&
                  segment.length === 0 &&
                  area.length === 0 && <IdleInspector />}
                {!bulkMode && mode === 'segment' && !selected && segment.length === 1 && (
                  <FirstPointCard onUndo={undoPoint} />
                )}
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

      <ConfirmDialog
        visible={confirmDeleteZone}
        title={`Xoá khu ${shownZone?.zoneName ?? ''}?`}
        description="Chỉ xoá được khu vực chưa có ô sạp và chướng ngại vật."
        confirmLabel="Xoá"
        confirmVariant="danger"
        onConfirm={() => void deleteShownZone()}
        onCancel={() => setConfirmDeleteZone(false)}
      />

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
        {mapPlacing.enabled && data.slots.length <= 2 && !bulkMode && <FewDataGuide />}
      </section>
    </Screen>
  );
}
