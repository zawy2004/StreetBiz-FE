import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { useMutation } from '@tanstack/react-query';

import { Button, Icon } from '@/components/common';
import { ConfirmDialog, LoadingState, showToast } from '@/components/feedback';
import { zoneStreetBearings } from '@/features/sidewalk-slots/slot-3d';
import type { MapFocus, MapPoint } from '../../SlotGridMap';
import {
  errorMessage,
  featureTypeLabels,
  wardConfigApi,
  type StreetFeatureType,
  type WardSlot,
  type WardStreetFeature,
  type WardZone,
  type ZoneStreetAxis,
  type ZoneStreetSegment,
} from '../../../ward-config-api';
import { FeaturePanel } from './FeaturePanel';
import { GridWorkbench, MapLoading } from './GridWorkbench';
import { NewSlotForm } from './NewSlotForm';
import { hasBlock } from './placement';
import { SlotPanel } from './SlotPanel';
import {
  keepOnOwnStretch,
  overlapHint,
  overlapOf,
  OWN_STRETCH_ONLY,
  outsideAreaHint,
  pointInsideZone,
  stretchInsideZone,
  zoneAreaShapes,
} from './zone-areas';
import {
  axisFrame,
  axisFromPins,
  CURB_OFFSET_METERS,
  featureCross,
  MIN_STRETCH_METERS,
  sideOf,
  slotCross,
  suggestAxis,
  type Side,
} from './street-axis';
import {
  DesignerDnd,
  DesignerPalette,
  MapDropZone,
  StreetDesigner,
  type DesignerDraft,
  type DragPayload,
  type DropTarget,
} from './StreetDesigner';
import {
  firstFreeBay,
  facingExtents,
  freeSpot,
  layoutOnAxis,
  shareOut,
  nearestBay,
  planRow,
  rowKerbMeters,
  SLOT_TEMPLATES,
  SPLIT_GAP_METERS,
  splitPieces,
  stretchCuts,
  type SlotTemplate,
} from './street-plan-model';
import { HelpLine } from '@/components/forms';

const SlotGridMap = lazy(() =>
  import('../../SlotGridMap').then((m) => ({ default: m.SlotGridMap })),
);

/** What a tap on the small map adds, and what "+" cells add: the last thing picked on the tray. */
type Tool = { kind: 'slot'; template: SlotTemplate } | { kind: 'feature'; type: StreetFeatureType };

type Action =
  | { kind: 'slot'; point: MapPoint; template: SlotTemplate }
  | { kind: 'feature'; point: MapPoint; type: StreetFeatureType }
  | { kind: 'edit-feature'; feature: WardStreetFeature; point: MapPoint | null };

const FEATURE_ALONG_METERS = 1.2;

/** Bring the side column's form into view: on a laptop it sits below the fold. */
function scrollToForm() {
  requestAnimationFrame(() =>
    document
      .getElementById('grid-inspector')
      ?.scrollIntoView?.({ behavior: 'smooth', block: 'start' }),
  );
}

/**
 * WARD-01, the plan view: one zone's street drawn from above, to scale, with the small map
 * under it. Both read the same coordinates, so a slot dotted on the map shows on the plan and
 * a slot added on the plan shows on the map. Saving still goes through the slot-grid and
 * street-feature endpoints (placement checks included); the plan only turns "dãy A, 12 m" into
 * a coordinate along the zone's street axis.
 */
export function SlotPlanView({
  zones,
  zoneId,
  slots,
  features,
  initialSlotId = null,
  onRefresh,
  onDrawArea,
}: {
  zones: WardZone[];
  zoneId: number | null;
  slots: WardSlot[];
  features: WardStreetFeature[];
  /** Open with this slot selected (the one just added on the map), if it is in this zone. */
  initialSlotId?: number | null;
  onRefresh: () => void;
  /** Back to the map to draw the zone's area (a zone without one gets no new stretch). */
  onDrawArea?: () => void;
}) {
  const zone = zones.find((z) => z.zoneId === zoneId);
  // Every zone's area, as on the map screen: the one shown stands out, the rest are faint.
  const zoneAreas = useMemo(() => zoneAreaShapes(zones), [zones]);
  const zoneSlots = useMemo(() => slots.filter((s) => s.zoneId === zoneId), [slots, zoneId]);
  const streetBearings = useMemo(() => zoneStreetBearings(slots), [slots]);
  const zoneFeatures = useMemo(
    () => features.filter((f) => f.zoneId === zoneId),
    [features, zoneId],
  );
  const suggested = useMemo(() => suggestAxis(zoneSlots), [zoneSlots]);
  const savedSegments = zone?.streetSegments;
  const segments = useMemo(() => savedSegments ?? [], [savedSegments]);
  // Which stretch's plan is shown.
  // The stretch a slot is drawn on: the plan opens on the one holding the slot just added.
  const stretchOf = (slot: WardSlot | undefined) => {
    if (!slot) return -1;
    const frames = segments.map((seg) => axisFrame(seg.axis));
    return shareOut(frames, [slot], []).slots.findIndex((list) => list.length > 0);
  };
  const [segIndex, setSegIndex] = useState(() =>
    Math.max(0, stretchOf(zoneSlots.find((s) => s.slotId === initialSlotId))),
  );
  // Drawing a stretch: redrawing the one shown, or a new one; the start/end taps made so far.
  const [drawing, setDrawing] = useState<{ mode: 'redraw' | 'new'; pins: MapPoint[] } | null>(null);
  const axisPins = drawing?.pins ?? null;
  const index = Math.min(segIndex, Math.max(segments.length - 1, 0));
  const current: ZoneStreetSegment | null =
    drawing?.mode === 'new' ? null : (segments[index] ?? null);
  const saved = current?.axis ?? null;
  const [tool, setTool] = useState<Tool>({ kind: 'slot', template: SLOT_TEMPLATES[0]! });
  const [action, setAction] = useState<Action | null>(null);
  const [selected, setSelected] = useState<WardSlot | null>(
    () => zoneSlots.find((s) => s.slotId === initialSlotId) ?? null,
  );
  const [movePoint, setMovePoint] = useState<MapPoint | null>(null);
  // The slot last added or moved: the next new one goes beside it.
  const [anchorSlotId, setAnchorSlotId] = useState<number | null>(initialSlotId ?? null);
  // The turn being tried on a slot: the panel's field and the map's turn handle move together.
  const [turn, setTurn] = useState<{ slotId: number; bearing: number } | null>(null);
  const draftBearing = turn && turn.slotId === selected?.slotId ? turn.bearing : null;
  // Bumped on every new action, so its form starts over with what was dropped.
  const [actionKey, setActionKey] = useState(0);
  const [focus, setFocus] = useState<MapFocus | null>(null);
  // What is being saved right now, drawn on the plan until the server answers.
  const [pending, setPending] = useState<DesignerDraft | null>(null);
  const unprojectRef = useRef<((x: number, y: number) => MapPoint | null) | null>(null);
  const lastClickRef = useRef<{ point: MapPoint; at: number } | null>(null);
  const [toDelete, setToDelete] = useState<
    | { kind: 'slot'; slot: WardSlot }
    | { kind: 'feature'; feature: WardStreetFeature }
    | { kind: 'all' }
    | { kind: 'segment' }
    | null
  >(null);
  const [clearing, setClearing] = useState(false);
  // A delete being saved: no other change starts on the same version of the zone meanwhile.
  const deletingRef = useRef(false);
  /*
   * The zone as the last save here returned it. Each stretch save changes the zone's version
   * token; until the refreshed zone reaches the props, the next save must carry the new one, or
   * the server takes it for another officer's change.
   */
  const latestRef = useRef<WardZone | null>(null);
  useEffect(() => {
    if (latestRef.current && latestRef.current.versionToken === zone?.versionToken)
      latestRef.current = null;
  }, [zone?.versionToken]);

  const picking = drawing !== null || (segments.length === 0 && !suggested);
  // Stretches are drawn inside the zone's area: a zone without one (made before areas, or never
  // drawn) has its area drawn on the map first. Redrawing a stretch it already has stays open.
  const needsArea = !!zone && !zone.areaAxis && drawing?.mode !== 'redraw';
  // Every new stretch lies inside the zone's area (checked per tap below).
  const drawnPins = axisPins && axisPins.length === 2 ? axisPins : null;
  // Two taps on (nearly) the same spot are not a street: wait for a real second end.
  const pickedAxis =
    drawnPins && axisFrame(axisFromPins(drawnPins[0]!, drawnPins[1]!)).lengthMeters >= 1
      ? axisFromPins(drawnPins[0]!, drawnPins[1]!)
      : null;
  // The stretch it would lie along, if any: the line stays unsaved until it does not.
  const overlap =
    pickedAxis && drawing
      ? overlapOf(
          [
            { latitude: pickedAxis.startLatitude, longitude: pickedAxis.startLongitude },
            { latitude: pickedAxis.endLatitude, longitude: pickedAxis.endLongitude },
          ],
          zones,
          drawing.mode === 'redraw' ? (current?.segmentId ?? null) : null,
        )
      : null;
  // Drawn, but shorter than the server saves.
  const pickedTooShort =
    pickedAxis != null && axisFrame(pickedAxis).lengthMeters < MIN_STRETCH_METERS;
  // Until a stretch is saved, the plan reads one from where the slots stand.
  const axis: ZoneStreetAxis | null =
    pickedAxis ?? saved ?? (segments.length === 0 && !drawing ? suggested : null);
  const frame = useMemo(() => (axis ? axisFrame(axis) : null), [axis]);
  const savedFrames = useMemo(() => segments.map((seg) => axisFrame(seg.axis)), [segments]);
  // The stretches the zone's items are shared out between: the saved ones, with the one being
  // drawn in place of the one it redraws, or after them when it is new.
  const viewIndex = drawing?.mode === 'new' ? savedFrames.length : index;
  const stretches = useMemo(() => {
    if (!frame) return savedFrames;
    if (savedFrames.length === 0) return [frame];
    if (drawing?.mode === 'new') return [...savedFrames, frame];
    return savedFrames.map((f, i) => (i === index ? frame : f));
  }, [frame, savedFrames, drawing?.mode, index]);
  const share = useMemo(
    () => shareOut(stretches, zoneSlots, zoneFeatures),
    [stretches, zoneSlots, zoneFeatures],
  );
  const layout = useMemo(
    () =>
      frame
        ? {
            ...layoutOnAxis(frame, share.slots[viewIndex] ?? [], share.features[viewIndex] ?? []),
            offStreet: share.offStreet,
          }
        : null,
    [frame, share, viewIndex],
  );
  const plannedA = current?.plannedSlotsA ?? null;
  const plannedB = current?.plannedSlotsB ?? null;
  const rows = useMemo(
    () =>
      frame && layout
        ? {
            A: planRow(layout, 'A', frame.lengthMeters, plannedA, anchorSlotId),
            B: planRow(layout, 'B', frame.lengthMeters, plannedB, anchorSlotId),
          }
        : null,
    [frame, layout, plannedA, plannedB, anchorSlotId],
  );

  // Where the saved stretch could be cut so each cluster of slots has its own plan.
  const cuts = useMemo(
    () => (frame && layout && saved && !drawing ? stretchCuts(layout, frame.lengthMeters) : []),
    [frame, layout, saved, drawing],
  );
  const [splitting, setSplitting] = useState(false);

  const saveAxis = useMutation({
    mutationFn: (next: ZoneStreetAxis) => {
      const token = (latestRef.current ?? zone!).versionToken;
      return drawing?.mode === 'redraw' && current
        ? wardConfigApi.updateStreetSegment(zone!.zoneId, { ...current, axis: next }, token)
        : wardConfigApi.addStreetSegment(zone!.zoneId, next, token);
    },
    onSuccess: (saved) => {
      latestRef.current = saved;
      showToast('Đã lưu đoạn đường');
      // A new stretch is shown at once.
      if (drawing?.mode !== 'redraw') setSegIndex((saved.streetSegments?.length ?? 1) - 1);
      setDrawing(null);
      onRefresh();
    },
    onError: (error) => showToast(errorMessage(error)),
  });

  if (!zone) {
    return (
      <p className="flex items-center gap-sm rounded-[16px] bg-sunken p-md text-body-md text-text">
        <Icon name="information-outline" size={20} color="currentColor" className="shrink-0" />
        Chọn một khu vực ở trên để vẽ sơ đồ ô của tuyến đó.
      </p>
    );
  }

  const focusOn = (point: MapPoint) => setFocus((f) => ({ point, key: (f?.key ?? 0) + 1 }));
  const clearWork = () => {
    setAction(null);
    setSelected(null);
    setMovePoint(null);
    setTurn(null);
  };
  const begin = (next: Action) => {
    clearWork();
    setAction(next);
    setActionKey((k) => k + 1);
    if (next.point) focusOn(next.point);
  };
  const openForm = (next: Action) => {
    begin(next);
    scrollToForm();
  };

  /*
   * A drop, a "+" cell or a tray press saves at once: an item let go on the plan is placed.
   * Only a spot the placement check has something to say about opens the form instead, so the
   * officer reads the warning and confirms it there.
   */
  /*
   * An axis read from the slots moves whenever a slot is added, moved or removed, and with it
   * which side some slots fall on. So the first change to the street pins the axis the officer
   * is looking at, and the plan stays put from then on.
   */
  const pinAxis = async (): Promise<{ token: string; segment: ZoneStreetSegment } | null> => {
    const live = latestRef.current ?? zone;
    const liveSegments = live.streetSegments ?? [];
    // The stretch shown, as last saved; or the suggested one an earlier change already pinned.
    const segment = current
      ? (liveSegments.find((s) => s.segmentId === current.segmentId) ?? current)
      : segments.length === 0 && !drawing
        ? (liveSegments.at(-1) ?? null)
        : null;
    if (segment) return { token: live.versionToken, segment };
    if (!axis) return null;
    const pinned = await wardConfigApi.addStreetSegment(zone.zoneId, axis, live.versionToken);
    latestRef.current = pinned;
    const added = pinned.streetSegments?.at(-1);
    return added ? { token: pinned.versionToken, segment: added } : null;
  };
  /*
   * Likewise, a side with no planned count shows one position past its last item, so adding or
   * removing an item would respread the whole row. The first change pins the positions shown.
   */
  /** True when it saved something, so the zone needs reloading whatever happens next. */
  const pinPlan = async (): Promise<boolean> => {
    const before = latestRef.current;
    const pinned = await pinAxis();
    const wroteAxis = latestRef.current !== before;
    if (!pinned || !rows) return wroteAxis;
    const { plannedSlotsA, plannedSlotsB } = pinned.segment;
    if (plannedSlotsA != null && plannedSlotsB != null) return wroteAxis;
    latestRef.current = await wardConfigApi.updateStreetSegment(
      zone.zoneId,
      {
        ...pinned.segment,
        plannedSlotsA: plannedSlotsA ?? rows.A.bays.length,
        plannedSlotsB: plannedSlotsB ?? rows.B.bays.length,
      },
      pinned.token,
    );
    return true;
  };
  // While a stretch is being drawn the plan shows that unsaved line: nothing is placed on it.
  const blockedWhileDrawing = () => {
    if (!drawing) return false;
    showToast('Lưu hoặc huỷ đoạn đang vẽ trước đã.');
    return true;
  };

  const savePlanned = async (a: number | null, b: number | null) => {
    try {
      const pinned = await pinAxis();
      if (!pinned) return;
      latestRef.current = await wardConfigApi.updateStreetSegment(
        zone.zoneId,
        { ...pinned.segment, plannedSlotsA: a, plannedSlotsB: b },
        pinned.token,
      );
      showToast('Đã lưu số vị trí mỗi dãy');
      onRefresh();
    } catch (error) {
      latestRef.current = null;
      showToast(errorMessage(error));
      onRefresh();
    }
  };

  /** Cuts the shown stretch at the gaps between its clusters: one stretch, and one plan, each. */
  const splitStretch = async () => {
    if (!current || !frame || !layout || splitting || busy() || blockedWhileDrawing()) return;
    const pieces = splitPieces(frame, layout, cuts, { a: plannedA, b: plannedB });
    setSplitting(true);
    try {
      const live = latestRef.current ?? zone;
      const liveSegment =
        (live.streetSegments ?? []).find((s) => s.segmentId === current.segmentId) ?? current;
      latestRef.current = await wardConfigApi.splitStreetSegment(
        zone.zoneId,
        liveSegment.segmentId,
        pieces,
        live.versionToken,
      );
      showToast(`Đã tách đoạn ${index + 1} thành ${pieces.length} đoạn`);
      clearWork();
    } catch (error) {
      latestRef.current = null;
      showToast(errorMessage(error));
    } finally {
      setSplitting(false);
      onRefresh();
    }
  };

  const busy = () => {
    if (!pending && !clearing && !deletingRef.current) return false;
    showToast('Đang lưu mục trước, đợi một chút.');
    return true;
  };
  const run = async (draftNow: DesignerDraft, work: () => Promise<void>) => {
    if (busy() || blockedWhileDrawing()) return;
    clearWork();
    setPending(draftNow);
    focusOn(draftNow.point);
    let pinned = false;
    try {
      pinned = await pinPlan();
      await work();
    } catch (error) {
      latestRef.current = null;
      pinned = true;
      showToast(errorMessage(error));
    } finally {
      setPending(null);
      // A pinned stretch is reloaded even when the item itself stopped at a warning.
      if (pinned) onRefresh();
    }
  };

  const placeSlot = (point: MapPoint, template: SlotTemplate) =>
    run({ point, alongSizeMeters: template.alongMeters, label: 'Đang lưu' }, async () => {
      const size = { widthMeters: template.depthMeters, lengthMeters: template.alongMeters };
      const check = await wardConfigApi.checkPlacement({ zoneId: zone.zoneId, ...point, ...size });
      if (check.issues.length > 0) {
        showToast(
          hasBlock(check.issues)
            ? 'Không đặt được ô ở đây, xem lý do ở khung bên phải.'
            : 'Vị trí có cảnh báo, xem và xác nhận ở khung bên phải.',
        );
        openForm({ kind: 'slot', point, template });
        return;
      }
      const result = await wardConfigApi.createSlot({
        zoneId: zone.zoneId,
        ...point,
        ...size,
        slotCode: null,
        hasPower: false,
        hasWater: false,
        hasTrashBin: false,
        businessCategory: null,
        imageUrls: [],
        acknowledgeWarnings: false,
        warningReason: null,
      });
      showToast(`Đã thêm ô ${result.slot.slotCode}`);
      setSelected(result.slot);
      setAnchorSlotId(result.slot.slotId);
      onRefresh();
    });

  const placeFeature = (point: MapPoint, type: StreetFeatureType) =>
    run({ point, alongSizeMeters: FEATURE_ALONG_METERS, label: '…' }, async () => {
      const result = await wardConfigApi.createFeature({
        zoneId: zone.zoneId,
        featureType: type,
        label: featureTypeLabels[type],
        ...point,
        blocksBusiness: true,
        note: null,
      });
      const near = result.affectedSlots.length;
      showToast(
        near
          ? `Đã thêm ${featureTypeLabels[type].toLowerCase()}. ${near} ô đang ở quá gần, xem lại các ô đó.`
          : `Đã thêm ${featureTypeLabels[type].toLowerCase()}`,
      );
      onRefresh();
    });

  const moveSlot = (slot: WardSlot, point: MapPoint) => {
    if (!slot.canEditGeometry) {
      showToast(`Ô ${slot.slotCode} đang có người thuê hoặc chờ duyệt, không dời được.`);
      return;
    }
    if (slot.widthMeters == null || slot.lengthMeters == null) {
      // No recorded size to check the new spot with: let the officer enter it.
      clearWork();
      setSelected(slot);
      setMovePoint(point);
      scrollToForm();
      return;
    }
    const size = { widthMeters: slot.widthMeters, lengthMeters: slot.lengthMeters };
    return run({ point, alongSizeMeters: slot.lengthMeters, label: '…' }, async () => {
      const check = await wardConfigApi.checkPlacement(
        { zoneId: slot.zoneId, ...point, ...size },
        slot.slotId,
      );
      if (check.issues.length > 0) {
        showToast('Vị trí mới có cảnh báo, xem và xác nhận ở khung bên phải.');
        setSelected(slot);
        setMovePoint(point);
        scrollToForm();
        return;
      }
      const result = await wardConfigApi.updateSlot(slot, {
        zoneId: slot.zoneId,
        ...point,
        ...size,
        slotCode: slot.slotCode,
        hasPower: slot.hasPower,
        hasWater: slot.hasWater,
        hasTrashBin: slot.hasTrashBin,
        businessCategory: slot.businessCategory,
        acknowledgeWarnings: false,
        warningReason: null,
      });
      showToast(`Đã dời ô ${slot.slotCode}`);
      setSelected(result.slot);
      setAnchorSlotId(result.slot.slotId);
      onRefresh();
    });
  };

  const moveFeature = (feature: WardStreetFeature, point: MapPoint) =>
    run({ point, alongSizeMeters: FEATURE_ALONG_METERS, label: '…' }, async () => {
      const result = await wardConfigApi.updateFeature(feature, {
        zoneId: feature.zoneId,
        featureType: feature.featureType,
        label: feature.label,
        ...point,
        blocksBusiness: feature.blocksBusiness,
        note: feature.note,
      });
      const near = result.affectedSlots.length;
      showToast(
        near
          ? `Đã dời ${feature.label}. ${near} ô đang ở quá gần, xem lại các ô đó.`
          : `Đã dời ${feature.label}`,
      );
      onRefresh();
    });

  // What the plan adds or moves lines up with the slots already standing on that side.
  const kerbOf = (side: Side) =>
    (layout ? rowKerbMeters(layout, side) : null) ?? CURB_OFFSET_METERS;
  // A free position stands for the longest size; what is put there is placed for its own length.
  const spotFor = (side: Side, alongSizeMeters: number, ignoreSlotId?: number) => {
    const items = (rows?.[side].bays ?? [])
      .flatMap((b) => b.item ?? [])
      .filter((it) => it.kind !== 'slot' || it.placed.item.slotId !== ignoreSlotId);
    return freeSpot(
      items,
      frame?.lengthMeters ?? 0,
      alongSizeMeters,
      anchorSlotId,
      layout ? facingExtents(layout, side) : [],
    );
  };
  const addSlot = (side: Side, along: number, template: SlotTemplate) => {
    if (!frame || blockedWhileDrawing()) return;
    const free = rows ? firstFreeBay(rows[side])?.centerMeters : undefined;
    const meters = along === free ? spotFor(side, template.alongMeters) : along;
    const cross = slotCross(side, template.depthMeters, kerbOf(side));
    void placeSlot(frame.toPoint(meters, cross), template);
  };
  const addFeature = (side: Side, along: number, type: StreetFeatureType) => {
    if (!frame || blockedWhileDrawing()) return;
    void placeFeature(frame.toPoint(along, featureCross(side, kerbOf(side))), type);
  };
  // A tray item pressed instead of dragged goes where the "+" cell of the anchor's row is (row A
  // without one); a full row says so rather than stacking items at the end of the street.
  const nextInRow = () => {
    const side: Side = layout?.slots.find((p) => p.item.slotId === anchorSlotId)?.side ?? 'A';
    const free = rows ? firstFreeBay(rows[side]) : null;
    if (!free) {
      showToast(
        `Dãy ${side} đã kín vị trí: tăng số vị trí ở thẻ "Số vị trí mỗi dãy", hoặc kéo vào chỗ muốn đặt.`,
      );
      return null;
    }
    return { side, along: free.centerMeters };
  };

  const askDeleteSlot = (slot: WardSlot) => {
    if (blockedWhileDrawing()) return;
    if (!slot.canHardDelete) {
      showToast(
        `Ô ${slot.slotCode} đã có lịch sử (đơn, hợp đồng, vi phạm…) nên không xoá được; dùng Tạm ngưng ở khung bên phải.`,
      );
      return;
    }
    setToDelete({ kind: 'slot', slot });
  };
  // "Xoá tất cả": every slot that may be deleted and every feature of the zone. Slots with a
  // history (applications, contracts, violations) stay, as the server would refuse them anyway.
  const deletableSlots = zoneSlots.filter((s) => s.canHardDelete);
  const keptSlots = zoneSlots.length - deletableSlots.length;
  const clearAll = async () => {
    setClearing(true);
    let done = 0;
    let failed = 0;
    try {
      await pinPlan();
      for (const feature of zoneFeatures) {
        try {
          await wardConfigApi.deleteFeature(feature);
          done++;
        } catch {
          failed++;
        }
      }
      for (const s of deletableSlots) {
        try {
          await wardConfigApi.deleteSlot(s);
          done++;
        } catch {
          failed++;
        }
      }
      showToast(
        `Đã xoá ${done} mục${failed ? `, ${failed} mục không xoá được` : ''}${
          keptSlots ? `. Giữ lại ${keptSlots} ô đã có lịch sử (chỉ tạm ngưng được).` : '.'
        }`,
      );
    } catch (error) {
      latestRef.current = null;
      showToast(errorMessage(error));
    } finally {
      setClearing(false);
      clearWork();
      onRefresh();
    }
  };

  const confirmDelete = async () => {
    const target = toDelete;
    setToDelete(null);
    if (!target || busy()) return;
    if (target.kind === 'all') {
      await clearAll();
      return;
    }
    if (target.kind === 'segment') {
      if (!current) return;
      try {
        latestRef.current = await wardConfigApi.deleteStreetSegment(
          zone.zoneId,
          current.segmentId,
          (latestRef.current ?? zone).versionToken,
        );
        showToast(`Đã xoá đoạn ${index + 1}`);
        // The stretch before it, or the new first one.
        setSegIndex(Math.max(0, index - 1));
        clearWork();
      } catch (error) {
        latestRef.current = null;
        showToast(errorMessage(error));
      }
      onRefresh();
      return;
    }
    try {
      deletingRef.current = true;
      await pinPlan();
      if (target.kind === 'slot') {
        await wardConfigApi.deleteSlot(target.slot);
        showToast(`Đã xoá ô ${target.slot.slotCode}`);
      } else {
        await wardConfigApi.deleteFeature(target.feature);
        showToast(`Đã xoá ${target.feature.label}`);
      }
      clearWork();
    } catch (error) {
      latestRef.current = null;
      showToast(errorMessage(error));
    } finally {
      deletingRef.current = false;
      onRefresh();
    }
  };

  const keptOnStretch = (slot: WardSlot, point: MapPoint) => {
    const kept = keepOnOwnStretch(zone, slot, point);
    if (kept.clamped) showToast(OWN_STRETCH_ONLY);
    return kept.point;
  };

  const onDrop = (payload: DragPayload, target: DropTarget) => {
    if (!frame || blockedWhileDrawing()) return;
    // On the plan the row decides how far from the kerb it stands; on the map, the exact spot.
    const at = (
      cross: (side: Side) => number,
      slotSize?: { alongMeters: number; slotId?: number },
    ): MapPoint | null => {
      if (target.kind === 'map') return unprojectRef.current?.(target.x, target.y) ?? null;
      // An item let go on the plan takes the position nearest to where it was dropped.
      const bay = rows ? nearestBay(rows[target.side], target.alongMeters) : null;
      const meters =
        bay && !bay.item && slotSize
          ? spotFor(target.side, slotSize.alongMeters, slotSize.slotId)
          : bay?.centerMeters;
      return frame.toPoint(meters ?? target.alongMeters, cross(target.side));
    };
    const slotAt = (depth: number, alongMeters: number, slotId?: number) =>
      at((side) => slotCross(side, depth, kerbOf(side)), { alongMeters, slotId });
    const featureAt = () => at((side) => featureCross(side, kerbOf(side)));
    let point: MapPoint | null;
    switch (payload.kind) {
      case 'new-slot':
        setTool({ kind: 'slot', template: payload.template });
        point = slotAt(payload.template.depthMeters, payload.template.alongMeters);
        if (point) void placeSlot(point, payload.template);
        break;
      case 'new-feature':
        setTool({ kind: 'feature', type: payload.type });
        point = featureAt();
        if (point) void placeFeature(point, payload.type);
        break;
      case 'slot':
        point = slotAt(
          payload.slot.widthMeters ?? 2,
          payload.slot.lengthMeters ?? 2,
          payload.slot.slotId,
        );
        if (point) {
          // Dropped on the plan it is already on the stretch; on the map it may not be.
          void moveSlot(
            payload.slot,
            target.kind === 'map' ? keptOnStretch(payload.slot, point) : point,
          );
        }
        break;
      case 'feature':
        point = featureAt();
        if (point) void moveFeature(payload.feature, point);
        break;
    }
  };

  const onMapClick = (point: MapPoint) => {
    // @goongmaps/goong-map-react fires onClick twice per tap (see SlotGridEditorScreen): drop
    // the same-point repeat, or one tap would set both ends of the axis.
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
    if (picking) {
      if (needsArea) {
        showToast(
          `Khu ${zone!.zoneName} chưa có vùng khu: vẽ vùng ở Bản đồ trước rồi mới thêm đoạn.`,
        );
        return;
      }
      const pins = drawing?.pins ?? [];
      const mode = drawing?.mode ?? 'new';
      // A stretch of a zone that has others must lie inside the zone's area: a tap outside it is
      // refused at once, and so is a second point whose line leaves the area.
      const redrawn = mode === 'redraw' ? (segments[index]?.segmentId ?? null) : null;
      const startOver = pins.length !== 1;
      if (zone && !pointInsideZone(zone, point, redrawn)) {
        showToast(`Điểm này nằm ngoài vùng của khu ${zone.zoneName}: ${outsideAreaHint(zone)}`);
        return;
      }
      if (!startOver && zone && !stretchInsideZone(zone, pins[0]!, point, redrawn)) {
        showToast(
          `Đoạn này ra ngoài vùng của khu ${zone.zoneName}: ${outsideAreaHint(zone)} Chạm lại điểm thứ hai.`,
        );
        return;
      }
      setDrawing({ mode, pins: pins.length >= 2 ? [point] : [...pins, point] });
      return;
    }
    // A dot on the map is an item at exactly that spot; the plan places it by its coordinates.
    if (selected?.canEditGeometry) {
      setMovePoint(keptOnStretch(selected, point));
      scrollToForm();
      return;
    }
    if (action?.kind === 'edit-feature') {
      setAction({ ...action, point });
      scrollToForm();
      return;
    }
    // A tap may be a slip while panning, so it opens the form rather than saving at once.
    openForm(
      tool.kind === 'slot'
        ? { kind: 'slot', point, template: tool.template }
        : { kind: 'feature', point, type: tool.type },
    );
  };

  const draft: DesignerDraft | null = pending
    ? pending
    : selected && movePoint
      ? {
          point: movePoint,
          alongSizeMeters: selected.lengthMeters ?? 2,
          label: '→ đây',
        }
      : action?.kind === 'slot'
        ? { point: action.point, alongSizeMeters: action.template.alongMeters, label: 'Ô mới' }
        : action?.kind === 'feature'
          ? { point: action.point, alongSizeMeters: FEATURE_ALONG_METERS, label: 'Mới' }
          : action?.kind === 'edit-feature' && action.point
            ? { point: action.point, alongSizeMeters: FEATURE_ALONG_METERS, label: 'Dời' }
            : null;

  const mapPins: MapPoint[] = picking
    ? (axisPins ?? [])
    : action?.kind === 'edit-feature'
      ? action.point
        ? [action.point]
        : []
      : action
        ? [action.point]
        : movePoint && !selected
          ? [movePoint]
          : [];

  const axisCard = (
    <section className="flex flex-col gap-sm rounded-[20px] bg-card p-md shadow-card ring-1 ring-border">
      <h2 className="flex items-center gap-xs text-label text-text">
        <Icon name="ruler-square" size={20} color="currentColor" />
        {drawing?.mode === 'new' && segments.length > 0
          ? `Đoạn ${segments.length + 1} (mới)`
          : 'Đoạn đường'}
      </h2>
      {picking && needsArea ? (
        <>
          <p className="text-body-md text-text">
            Khu {zone!.zoneName} chưa có vùng khu. Đoạn đường chỉ vẽ được bên trong vùng: vẽ vùng
            (hoặc mở rộng khu) ở Bản đồ trước.
          </p>
          <div className="flex flex-wrap gap-xs">
            {onDrawArea && (
              <Button
                label="Vẽ vùng ở Bản đồ"
                variant="outline"
                fullWidth={false}
                onPress={onDrawArea}
              />
            )}
            {(segments.length > 0 || suggested) && (
              <Button
                label="Huỷ"
                variant="ghost"
                fullWidth={false}
                onPress={() => setDrawing(null)}
              />
            )}
          </div>
        </>
      ) : picking ? (
        <>
          <p className="text-body-md text-text">
            Chạm bản đồ nhỏ tại <strong>đầu đoạn</strong> rồi tại <strong>cuối đoạn</strong>, theo
            tim đường. Dãy A là bên trái khi đi từ đầu đến cuối đoạn.
          </p>
          <p className="font-tabular text-body-sm text-muted">
            {axisPins?.length === 2
              ? `Đã chọn 2 điểm · dài ${Math.round(frame?.lengthMeters ?? 0)} m${
                  pickedTooShort ? ` · đoạn phải dài ít nhất ${MIN_STRETCH_METERS} m` : ''
                }`
              : axisPins?.length === 1
                ? 'Đã có điểm đầu, chạm điểm cuối.'
                : 'Chưa chọn điểm nào.'}
          </p>
          {overlap && <p className="text-body-sm text-danger">{overlapHint(overlap)}</p>}
          <div className="flex flex-wrap gap-xs">
            <Button
              label="Lưu đoạn"
              variant="approve"
              fullWidth={false}
              disabled={!pickedAxis || pickedTooShort || !!overlap}
              loading={saveAxis.isPending}
              onPress={() => pickedAxis && !overlap && saveAxis.mutate(pickedAxis)}
            />
            {(segments.length > 0 || suggested) && (
              <Button
                label="Huỷ"
                variant="ghost"
                fullWidth={false}
                onPress={() => setDrawing(null)}
              />
            )}
          </div>
        </>
      ) : saved ? (
        <div className="flex flex-wrap items-center justify-between gap-xs">
          <p className="text-body-md text-text">
            Đã lưu · dài {Math.round(frame?.lengthMeters ?? 0)} m
          </p>
          <Button
            label="Vẽ lại đoạn"
            variant="ghost"
            fullWidth={false}
            onPress={() => {
              clearWork();
              setDrawing({ mode: 'redraw', pins: [] });
            }}
          />
        </div>
      ) : (
        <>
          <p className="text-body-md text-text">
            Đoạn đường đang được suy ra từ vị trí các ô hiện có, và sẽ tự lưu ở lần thêm, dời hay
            xoá đầu tiên để sơ đồ không xê dịch. Vẽ lại nếu chưa đúng tim đường.
          </p>
          <div className="flex flex-wrap gap-xs">
            <Button
              label="Lưu đoạn này"
              variant="approve"
              fullWidth={false}
              loading={saveAxis.isPending}
              onPress={() => suggested && saveAxis.mutate(suggested)}
            />
            <Button
              label="Vẽ lại đoạn"
              variant="ghost"
              fullWidth={false}
              onPress={() => {
                clearWork();
                setDrawing({ mode: 'new', pins: [] });
              }}
            />
          </div>
        </>
      )}
    </section>
  );

  const work = (() => {
    if (picking) return null;
    if (selected) {
      return (
        <SlotPanel
          key={`${selected.versionToken}-${actionKey}`}
          slot={selected}
          zones={zones}
          newPosition={selected.canEditGeometry ? movePoint : null}
          streetBearing={streetBearings.get(selected.zoneId) ?? null}
          draftBearing={draftBearing}
          onDraftBearing={(bearing) =>
            setTurn(bearing == null ? null : { slotId: selected.slotId, bearing })
          }
          onClose={clearWork}
          onChanged={(slot) => {
            if (slot.latitude !== selected.latitude || slot.longitude !== selected.longitude)
              setAnchorSlotId(slot.slotId);
            setSelected(slot);
            setMovePoint(null);
            setTurn(null);
            onRefresh();
          }}
        />
      );
    }
    if (action?.kind === 'slot') {
      return (
        <NewSlotForm
          key={actionKey}
          point={action.point}
          zones={zones}
          defaultZoneId={zone.zoneId}
          defaultSize={{
            widthMeters: action.template.depthMeters,
            lengthMeters: action.template.alongMeters,
          }}
          onCreated={(slot) => {
            clearWork();
            setAnchorSlotId(slot.slotId);
            onRefresh();
          }}
        />
      );
    }
    if (action) {
      return (
        <FeaturePanel
          key={actionKey}
          point={action.point}
          zones={zones}
          defaultZoneId={zone.zoneId}
          features={zoneFeatures}
          defaultType={action.kind === 'feature' ? action.type : undefined}
          initialEditing={action.kind === 'edit-feature' ? action.feature : null}
          onFocus={focusOn}
          onClearPoint={() => setAction(null)}
          onChanged={() => {
            clearWork();
            onRefresh();
          }}
        />
      );
    }
    return (
      <HelpLine
        label="Cách thêm và sửa"
        text="Bấm “+” hoặc kéo từ khay vào sơ đồ, bản đồ. Bấm một mục để sửa, × để xoá."
      />
    );
  })();

  return (
    <DesignerDnd onDrop={onDrop}>
      <GridWorkbench
        palette={
          <div className="flex flex-col gap-md">
            {(picking || !saved) && axisCard}
            {frame && !picking && rows && (
              <PlannedSlotsCard
                key={`${zone.zoneId}-${current?.segmentId}-${plannedA}-${plannedB}`}
                title={segments.length > 1 ? `Đoạn ${index + 1}` : 'Tuyến'}
                plannedA={plannedA}
                plannedB={plannedB}
                filledA={rows.A.bays.filter((b) => b.item).length}
                filledB={rows.B.bays.filter((b) => b.item).length}
                lengthMeters={frame.lengthMeters}
                onRedrawAxis={
                  saved
                    ? () => {
                        clearWork();
                        setDrawing({ mode: 'redraw', pins: [] });
                      }
                    : undefined
                }
                onDelete={current ? () => setToDelete({ kind: 'segment' }) : undefined}
                onSave={savePlanned}
              />
            )}
            {frame && !picking && (
              <DesignerPalette
                onAddSlot={(template) => {
                  setTool({ kind: 'slot', template });
                  const next = nextInRow();
                  if (next) addSlot(next.side, next.along, template);
                }}
                onAddFeature={(type) => {
                  setTool({ kind: 'feature', type });
                  const next = nextInRow();
                  if (next) addFeature(next.side, next.along, type);
                }}
              />
            )}
          </div>
        }
        map={
          <div className="flex flex-col gap-md">
            {frame && layout && (deletableSlots.length > 0 || zoneFeatures.length > 0) && (
              <div className="-mb-xs flex justify-end">
                <Button
                  label="Xoá tất cả"
                  variant="ghost"
                  fullWidth={false}
                  loading={clearing}
                  disabled={!!pending}
                  icon={<Icon name="trash-can-outline" size={18} color="currentColor" />}
                  onPress={() => setToDelete({ kind: 'all' })}
                />
              </div>
            )}
            {frame &&
              layout &&
              deletableSlots.length === 0 &&
              zoneFeatures.length === 0 &&
              keptSlots > 0 && (
                <p className="flex items-start gap-xs rounded-[14px] bg-sunken px-sm py-xs text-body-sm text-text">
                  <Icon
                    name="lock-outline"
                    size={18}
                    color="currentColor"
                    className="mt-0.5 shrink-0"
                  />
                  <span>
                    Còn {keptSlots} ô không xoá được vì đã có lịch sử thuê (đơn, hợp đồng, phí):{' '}
                    {zoneSlots.map((s) => s.slotCode).join(', ')}. Muốn ngừng cho thuê, bấm vào ô
                    rồi chọn Tạm ngưng.
                  </span>
                </p>
              )}
            {(segments.length > 0 || drawing?.mode === 'new') && (
              <div role="tablist" aria-label="Đoạn đường" className="flex flex-wrap gap-xs">
                {segments.map((seg, i) => {
                  const active = drawing?.mode !== 'new' && i === index;
                  return (
                    <button
                      key={seg.segmentId}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      onClick={() => {
                        clearWork();
                        setDrawing(null);
                        setSegIndex(i);
                      }}
                      className={tabClass(active)}
                    >
                      Đoạn {i + 1} · {share.slots[i]?.length ?? 0} ô
                    </button>
                  );
                })}
                {drawing?.mode === 'new' ? (
                  <span role="tab" aria-selected className={tabClass(true)}>
                    Đoạn {segments.length + 1} (đang vẽ)
                  </span>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      clearWork();
                      setDrawing({ mode: 'new', pins: [] });
                    }}
                    className="flex h-9 items-center gap-1 rounded-full px-sm text-body-sm font-semibold text-primary ring-1 ring-dashed ring-primary/50 hover:bg-[rgb(var(--c-brand)/0.08)]"
                  >
                    <Icon name="plus" size={16} color="currentColor" />
                    Thêm đoạn
                  </button>
                )}
              </div>
            )}
            {cuts.length > 0 && (
              <div className="flex flex-wrap items-center justify-between gap-xs rounded-[14px] bg-sunken px-sm py-xs text-body-sm text-text">
                <span>
                  Giữa các ô có {cuts.length} khoảng trống trên {SPLIT_GAP_METERS} m, nên dãy hiện
                  liền nhau.
                </span>
                <Button
                  label={`Tách thành ${cuts.length + 1} đoạn`}
                  variant="ghost"
                  fullWidth={false}
                  loading={splitting}
                  disabled={!!pending || clearing}
                  onPress={() => void splitStretch()}
                />
              </div>
            )}
            {frame && layout ? (
              <StreetDesigner
                frame={frame}
                layout={layout}
                rows={rows!}
                roadName={zone.zoneName}
                selectedSlotId={selected?.slotId ?? null}
                selectedFeatureId={
                  action?.kind === 'edit-feature' ? action.feature.featureId : null
                }
                draft={draft}
                onPlace={(side, along, choice) => {
                  setTool(choice);
                  if (choice.kind === 'slot') addSlot(side, along, choice.template);
                  else addFeature(side, along, choice.type);
                }}
                onDeleteSlot={askDeleteSlot}
                onDeleteFeature={(feature) => {
                  if (!blockedWhileDrawing()) setToDelete({ kind: 'feature', feature });
                }}
                onSelectSlot={(slot) => {
                  clearWork();
                  setSelected(slot);
                  focusOn(slot);
                }}
                onSelectFeature={(feature) => begin({ kind: 'edit-feature', feature, point: null })}
              />
            ) : (
              <p className="flex items-center gap-sm rounded-[20px] bg-sunken p-lg text-body-md text-text">
                <Icon name="ruler-square" size={22} color="currentColor" className="shrink-0" />
                {drawing?.mode === 'new' && segments.length > 0
                  ? 'Chạm đầu và cuối đoạn mới trên bản đồ bên dưới, sơ đồ của đoạn sẽ hiện ra ở đây.'
                  : 'Khu này chưa có đoạn đường nào. Chạm 2 điểm trên bản đồ bên dưới để vẽ, sơ đồ sẽ hiện ra ở đây.'}
              </p>
            )}
            <MapDropZone>
              <Suspense fallback={<MapLoading label={<LoadingState label="Đang tải bản đồ" />} />}>
                <SlotGridMap
                  slots={zoneSlots}
                  features={zoneFeatures}
                  selectedSlotId={selected?.slotId ?? null}
                  pins={mapPins}
                  candidates={[]}
                  focus={focus}
                  axisLine={frame ? [frame.start, frame.end] : null}
                  zoneAreas={zoneAreas}
                  activeZoneId={zoneId}
                  unprojectRef={unprojectRef}
                  streetBearings={streetBearings}
                  draft={
                    selected?.canEditGeometry
                      ? { slotId: selected.slotId, position: movePoint, bearing: draftBearing }
                      : null
                  }
                  onMoveSlot={
                    selected?.canEditGeometry
                      ? (slot, point) => setMovePoint(keptOnStretch(slot, point))
                      : undefined
                  }
                  onTurnSlot={
                    selected?.canEditGeometry
                      ? (slot, bearing) => setTurn({ slotId: slot.slotId, bearing })
                      : undefined
                  }
                  onMapClick={onMapClick}
                  onSelectSlot={(slot) => {
                    clearWork();
                    setSelected(slot);
                    // A dot on another stretch brings up that stretch's plan.
                    const i = drawing ? -1 : stretchOf(slot);
                    if (i >= 0) setSegIndex(i);
                  }}
                />
              </Suspense>
            </MapDropZone>
            {frame && (
              <p className="text-body-sm text-muted">
                {layout
                  ? `${layout.slots.length} ô, ${layout.features.length} chướng ngại vật trên sơ đồ`
                  : ''}
                {tool.kind === 'slot'
                  ? ` · Chạm bản đồ để chấm ô ${tool.template.alongMeters} × ${tool.template.depthMeters} m`
                  : ` · Chạm bản đồ để chấm ${featureTypeLabels[tool.type].toLowerCase()}`}
                {sideHint(action?.point ? frame.locate(action.point).crossMeters : null)}
              </p>
            )}
          </div>
        }
        inspector={work}
      />
      <ConfirmDialog
        visible={!!toDelete}
        title={
          toDelete?.kind === 'all'
            ? `Xoá tất cả trên sơ đồ ${zone.zoneName}?`
            : toDelete?.kind === 'segment'
              ? `Xoá đoạn ${index + 1} của ${zone.zoneName}?`
              : toDelete?.kind === 'slot'
                ? `Xoá ô ${toDelete.slot.slotCode}?`
                : `Xoá ${toDelete?.kind === 'feature' ? toDelete.feature.label : ''}?`
        }
        description={
          toDelete?.kind === 'all'
            ? `Xoá ${deletableSlots.length} ô và ${zoneFeatures.length} chướng ngại vật. Không hoàn tác được.${
                keptSlots
                  ? ` ${keptSlots} ô đã có lịch sử (đơn, hợp đồng, vi phạm…) sẽ được giữ lại.`
                  : ''
              } Các đoạn đường vẫn giữ để vẽ lại.`
            : toDelete?.kind === 'segment'
              ? 'Chỉ xoá đường kẻ và số vị trí của đoạn này. Các ô và chướng ngại vật vẫn giữ nguyên, chuyển sang đoạn gần nhất hoặc chỉ còn trên bản đồ.'
              : toDelete?.kind === 'slot'
                ? 'Chỉ xoá ô vẽ nhầm, chưa từng phát sinh giao dịch.'
                : 'Các ô gần vị trí này sẽ không còn bị cảnh báo va chạm với nó nữa.'
        }
        confirmLabel="Xoá"
        confirmVariant="danger"
        onConfirm={() => void confirmDelete()}
        onCancel={() => setToDelete(null)}
      />
    </DesignerDnd>
  );
}

/**
 * How many slot positions each side of the street gets. The plan spreads them evenly along the
 * street, so a slot removed between two others leaves a "+" where it was.
 */
function PlannedSlotsCard({
  title,
  plannedA,
  plannedB,
  filledA,
  filledB,
  lengthMeters,
  onRedrawAxis,
  onDelete,
  onSave,
}: {
  title: string;
  plannedA: number | null;
  plannedB: number | null;
  filledA: number;
  filledB: number;
  lengthMeters: number;
  /** Shown once the stretch is saved: the stretch card is folded into this one then. */
  onRedrawAxis?: () => void;
  onDelete?: () => void;
  onSave: (a: number | null, b: number | null) => Promise<void>;
}) {
  const [a, setA] = useState(String(plannedA ?? Math.max(filledA, 1)));
  const [b, setB] = useState(String(plannedB ?? Math.max(filledB, 1)));
  const [saving, setSaving] = useState(false);
  const parse = (text: string) => {
    const n = Number(text.trim());
    return Number.isInteger(n) && n >= 0 && n <= 200 ? n : null;
  };
  const na = parse(a);
  const nb = parse(b);
  const changed = na !== plannedA || nb !== plannedB;
  const fmt = (m: number) => String(Math.round(m * 10) / 10).replace('.', ',');
  const field = (
    side: 'A' | 'B',
    value: string,
    set: (v: string) => void,
    n: number | null,
    filled: number,
  ) => (
    <label className="flex items-center gap-1.5">
      <span className="text-body-sm font-semibold text-text">{side}</span>
      <input
        type="number"
        aria-label={`Số vị trí dãy ${side.toLowerCase()}`}
        inputMode="numeric"
        min={0}
        max={200}
        value={value}
        onChange={(e) => set(e.target.value)}
        className={`h-9 w-[64px] rounded-[10px] bg-card px-2 font-tabular text-body-md text-text ring-1 ${
          n == null || n < filled ? 'ring-error' : 'ring-border'
        } focus:outline-none focus:ring-2 focus:ring-brand`}
      />
    </label>
  );
  // One short line per side: what is used, and how far apart the positions are.
  const note = (side: 'A' | 'B', n: number | null, filled: number) =>
    n == null
      ? `${side}: từ 0 đến 200`
      : n < filled
        ? `${side}: đang dùng ${filled}, nhiều hơn ${n}`
        : `${side}: dùng ${filled}/${n}${n ? ` · ${fmt(lengthMeters / n)} m/vị trí` : ''}`;
  const tooFew = (na != null && na < filledA) || (nb != null && nb < filledB);
  const save = async () => {
    setSaving(true);
    await onSave(na, nb);
    setSaving(false);
  };
  return (
    <section className="flex flex-col gap-xs rounded-[16px] bg-card p-sm shadow-card ring-1 ring-border">
      <div className="flex items-center justify-between gap-xs">
        <h2 className="flex items-center gap-1.5 text-body-sm font-semibold text-text">
          <Icon name="ruler-square" size={16} color="currentColor" />
          {title} {fmt(lengthMeters)} m · số vị trí mỗi dãy
        </h2>
        <span className="flex shrink-0 gap-sm">
          {onRedrawAxis && (
            <button
              type="button"
              onClick={onRedrawAxis}
              className="text-body-xs font-semibold text-primary hover:underline"
            >
              Vẽ lại đoạn
            </button>
          )}
          {onDelete && (
            <button
              type="button"
              onClick={onDelete}
              className="text-body-xs font-semibold text-error hover:underline"
            >
              Xoá đoạn
            </button>
          )}
        </span>
      </div>
      <div className="flex flex-wrap items-center gap-sm">
        {field('A', a, setA, na, filledA)}
        {field('B', b, setB, nb, filledB)}
        <button
          type="button"
          onClick={() => void save()}
          disabled={na == null || nb == null || !changed || saving}
          className="ml-auto h-9 rounded-[10px] bg-primary px-md text-body-sm font-semibold text-on-primary disabled:cursor-not-allowed disabled:opacity-40"
        >
          {saving ? 'Đang lưu…' : 'Lưu'}
        </button>
      </div>
      <p className={`text-body-xs ${tooFew ? 'text-error' : 'text-muted'}`}>
        {note('A', na, filledA)} · {note('B', nb, filledB)}
      </p>
      {(plannedA == null || plannedB == null) && (
        <HelpLine
          label="Về vị trí trên dãy"
          text={
            'Mỗi vị trí là một ô sạp hoặc chướng ngại vật. Chưa đặt thì mỗi dãy chỉ có một “+” ở cuối.'
          }
          className="text-body-xs text-muted"
        />
      )}
    </section>
  );
}

const tabClass = (active: boolean) =>
  [
    'flex h-9 items-center rounded-full px-sm text-body-sm font-semibold ring-1',
    active
      ? 'bg-primary text-on-primary ring-primary'
      : 'bg-card text-text ring-border hover:bg-sunken',
  ].join(' ');

const sideHint = (cross: number | null) =>
  cross == null ? '' : ` · điểm đang chọn thuộc dãy ${sideOf(cross)}`;
