import { useEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import {
  DndContext,
  DragOverlay,
  KeyboardSensor,
  MeasuringStrategy,
  PointerSensor,
  pointerWithin,
  rectIntersection,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors,
  type CollisionDetection,
  type DragEndEvent,
  type DragStartEvent,
} from '@dnd-kit/core';

import { Icon } from '@/components/common';
import { Footpath, Roadway } from '@/features/sidewalk-slots/components/CorridorPlan';
import { PAVING, SLOT_TONES } from '@/features/sidewalk-slots/slot-visuals';
import type { SlotDisplayState } from '@/features/sidewalk-slots/slot-stats';
import type { MapPoint } from '../../SlotGridMap';
import {
  featureTypeLabels,
  type StreetFeatureType,
  type WardSlot,
  type WardStreetFeature,
} from '../../../ward-config-api';
import { OFF_STREET_METERS, sideOf, type AxisFrame, type Side } from './street-axis';
import {
  FEATURE_TYPES,
  nearestBay,
  SLOT_TEMPLATES,
  slotAlong,
  slotDepth,
  templateLabel,
  type Bay,
  type DesignerLayout,
  type Placed,
  type RowPlan,
  type SlotTemplate,
} from './street-plan-model';
import { FEATURE_BLOCK_COLOR, FEATURE_OTHER_COLOR, featureIcon } from './tokens';

/**
 * The plan is drawn like the vendor's street plan: each side is a row of evenly spread
 * positions (cards), not a to-scale drawing. The street's length maps onto the plan's width, so
 * a position, a feature and the metre rule all line up with the roadway.
 */
/** Room each position gets on the widest row, in pixels. */
const CELL_PX = 132;
const CARD_MAX_PX = 120;
const CARD_HEIGHT_PX = 100;
const ROW_HEIGHT_PX = 164;
/** Plan padding left and right of the street, so the end cards are not clipped. */
const PAD_PX = 16;

/** What a position can become. */
export type PlaceChoice =
  { kind: 'slot'; template: SlotTemplate } | { kind: 'feature'; type: StreetFeatureType };

/** A ward slot status in the vendor plan's colours. */
const DISPLAY_STATE: Record<WardSlot['status'], SlotDisplayState> = {
  AVAILABLE: 'AVAILABLE',
  PENDING_APPLICATION: 'PENDING',
  ACTIVE: 'ACTIVE',
  SUSPENDED: 'SUSPENDED',
};
const STATUS_TEXT: Record<WardSlot['status'], string> = {
  AVAILABLE: 'CÒN TRỐNG',
  PENDING_APPLICATION: 'ĐANG XỬ LÝ',
  ACTIVE: 'ĐÃ CHO THUÊ',
  SUSPENDED: 'TẠM NGƯNG',
};

const formatMeters = (m: number) => String(Math.round(m * 10) / 10).replace('.', ',');

/** What is being dragged. */
export type DragPayload =
  | { kind: 'new-slot'; template: SlotTemplate }
  | { kind: 'new-feature'; type: StreetFeatureType }
  | { kind: 'slot'; slot: WardSlot }
  | { kind: 'feature'; feature: WardStreetFeature };

/** Where a drop can land: anywhere on the plan (the side is read from which half of the
 * roadway it is on), or on the small map (the coordinate is read under the pointer). */
type DropZone =
  | { kind: 'plan'; alongAt: (xInPlan: number) => number; roadMidY: () => number | null }
  | { kind: 'map' };

export type DropTarget =
  { kind: 'plan'; side: Side; alongMeters: number } | { kind: 'map'; x: number; y: number };

// The pointer decides where a drop lands; a keyboard drag (no pointer) falls back to overlap.
const collision: CollisionDetection = (args) => {
  const hits = pointerWithin(args);
  return hits.length > 0 ? hits : rectIntersection(args);
};

const payloadLabel = (p: DragPayload) =>
  p.kind === 'new-slot'
    ? `Ô ${templateLabel(p.template)}`
    : p.kind === 'new-feature'
      ? featureTypeLabels[p.type]
      : p.kind === 'slot'
        ? p.slot.slotCode
        : p.feature.label;

/**
 * Drag-and-drop for the plan: wraps both the palette (in the side column) and the plan, and
 * reports a drop as the row it landed in and how far along the street the dragged item's centre
 * is, in metres.
 */
export function DesignerDnd({
  children,
  onDrop,
}: {
  children: ReactNode;
  onDrop: (payload: DragPayload, target: DropTarget) => void;
}) {
  const sensors = useSensors(
    // A short travel first, so a plain click on a palette item or a slot still is a click.
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor),
  );
  const [active, setActive] = useState<DragPayload | null>(null);

  const onDragEnd = (event: DragEndEvent) => {
    setActive(null);
    const payload = event.active.data.current as DragPayload | undefined;
    const zone = event.over?.data.current as DropZone | undefined;
    if (!payload || !zone || !event.over) return;
    // Where the pointer was let go; a keyboard drag has none, so it uses the dragged box's centre.
    const start = event.activatorEvent as Partial<PointerEvent> | null;
    const box = event.active.rect.current.translated;
    let px: number;
    let py: number;
    if (typeof start?.clientX === 'number' && typeof start.clientY === 'number') {
      px = start.clientX + event.delta.x;
      py = start.clientY + event.delta.y;
    } else if (box) {
      px = box.left + box.width / 2;
      py = box.top + box.height / 2;
    } else {
      return;
    }
    const over = event.over.rect;
    if (zone.kind === 'map') {
      onDrop(payload, { kind: 'map', x: px - over.left, y: py - over.top });
      return;
    }
    const mid = zone.roadMidY() ?? over.top + over.height / 2;
    onDrop(payload, {
      kind: 'plan',
      side: py < mid ? 'A' : 'B',
      alongMeters: zone.alongAt(px - over.left),
    });
  };

  return (
    <DndContext
      sensors={sensors}
      collisionDetection={collision}
      measuring={{ droppable: { strategy: MeasuringStrategy.Always } }}
      onDragStart={(event: DragStartEvent) =>
        setActive((event.active.data.current as DragPayload | undefined) ?? null)
      }
      onDragCancel={() => setActive(null)}
      onDragEnd={onDragEnd}
    >
      {children}
      <DragOverlay dropAnimation={null}>
        {active ? (
          <span className="inline-flex items-center gap-xs rounded-[10px] bg-card px-sm py-xs text-body-sm font-semibold text-text shadow-sheet ring-2 ring-brand">
            <Icon
              name={
                active.kind === 'new-feature'
                  ? featureIcon(active.type)
                  : active.kind === 'feature'
                    ? featureIcon(active.feature.featureType)
                    : 'view-grid-outline'
              }
              size={18}
              color="currentColor"
            />
            {payloadLabel(active)}
          </span>
        ) : null}
      </DragOverlay>
    </DndContext>
  );
}

/** Tray names short enough for three to a row; the full name stays in the tooltip and label. */
const SHORT_FEATURE_LABELS: Record<StreetFeatureType, string> = {
  TRANSFORMER: 'Biến áp',
  HYDRANT: 'Cứu hoả',
  TREE: 'Cây xanh',
  LIGHT_POLE: 'Trụ đèn',
  BUS_STOP: 'Xe buýt',
  PARKING: 'Để xe',
};

function PaletteItem({
  id,
  payload,
  icon,
  label,
  shortLabel,
  onPress,
}: {
  id: string;
  payload: DragPayload;
  icon: string;
  label: string;
  shortLabel?: string;
  onPress: () => void;
}) {
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({ id, data: payload });
  return (
    <button
      ref={setNodeRef}
      type="button"
      {...attributes}
      {...listeners}
      onClick={onPress}
      aria-label={`${label}: kéo vào sơ đồ, hoặc bấm để thêm vào cuối dãy A`}
      title={label}
      className={`flex min-h-10 touch-none items-center gap-1.5 rounded-[10px] bg-card px-2 py-1 text-left text-body-xs font-semibold text-text shadow-card ring-1 ring-border hover:ring-brand ${
        isDragging ? 'opacity-40' : ''
      } cursor-grab active:cursor-grabbing`}
    >
      <Icon name={icon} size={18} color="currentColor" className="shrink-0" />
      <span className="min-w-0 truncate">{shortLabel ?? label}</span>
    </button>
  );
}

/** The side column's tray: slot sizes and street features to drag onto the plan. */
export function DesignerPalette({
  onAddSlot,
  onAddFeature,
}: {
  onAddSlot: (template: SlotTemplate) => void;
  onAddFeature: (type: StreetFeatureType) => void;
}) {
  return (
    <section
      aria-labelledby="designer-palette"
      className="flex flex-col gap-xs rounded-[16px] bg-card p-sm shadow-card ring-1 ring-border"
    >
      <h2 id="designer-palette" className="text-body-sm font-semibold text-text">
        Kéo vào sơ đồ
      </h2>
      <p className="text-body-xs text-muted">Ô sạp (dọc phố × sâu)</p>
      <div className="grid grid-cols-3 gap-xs">
        {SLOT_TEMPLATES.map((t) => (
          <PaletteItem
            key={templateLabel(t)}
            id={`new-slot-${t.alongMeters}-${t.depthMeters}`}
            payload={{ kind: 'new-slot', template: t }}
            icon="view-grid-outline"
            label={templateLabel(t)}
            onPress={() => onAddSlot(t)}
          />
        ))}
      </div>
      <p className="text-body-xs text-muted">Chướng ngại vật</p>
      <div className="grid grid-cols-3 gap-xs">
        {FEATURE_TYPES.map((type) => (
          <PaletteItem
            key={type}
            id={`new-feature-${type}`}
            payload={{ kind: 'new-feature', type }}
            icon={featureIcon(type)}
            label={featureTypeLabels[type]}
            shortLabel={SHORT_FEATURE_LABELS[type]}
            onPress={() => onAddFeature(type)}
          />
        ))}
      </div>
    </section>
  );
}

export type DesignerDraft = { point: MapPoint; alongSizeMeters: number; label: string };

/**
 * The street from above: row A, its footpath, the roadway, row B. Each row shows its planned
 * positions spread evenly along the street; a slot takes the position nearest to where it
 * stands, a free position is a dashed "+" card. Street furniture stands on its own lane by the
 * kerb, at its place along the street.
 */
export function StreetDesigner({
  frame,
  layout,
  rows,
  roadName,
  selectedSlotId,
  selectedFeatureId = null,
  draft,
  onPlace,
  onSelectSlot,
  onSelectFeature,
  onDeleteSlot,
  onDeleteFeature,
}: {
  frame: AxisFrame;
  layout: DesignerLayout;
  rows: Record<Side, RowPlan>;
  roadName: string;
  selectedSlotId: number | null;
  selectedFeatureId?: number | null;
  draft: DesignerDraft | null;
  /** A free position of `side`, centred `alongMeters` from the start, was told what to become. */
  onPlace: (side: Side, alongMeters: number, choice: PlaceChoice) => void;
  onSelectSlot: (slot: WardSlot) => void;
  onSelectFeature: (feature: WardStreetFeature) => void;
  /** The × on the selected slot or feature. */
  onDeleteSlot?: (slot: WardSlot) => void;
  onDeleteFeature?: (feature: WardStreetFeature) => void;
}) {
  const lengthMeters = Math.max(frame.lengthMeters, 1);
  const streetPx = Math.max(rows.A.bays.length, rows.B.bays.length, 4) * CELL_PX;
  const widthPx = streetPx + PAD_PX * 2;
  const x = (alongMeters: number) => PAD_PX + (alongMeters / lengthMeters) * streetPx;
  const [menu, setMenu] = useState<{ side: Side; along: number; anchor: DOMRect } | null>(null);
  const draftAt = draft ? frame.locate(draft.point) : null;
  const roadRef = useRef<HTMLDivElement>(null);
  const zone: DropZone = {
    kind: 'plan',
    alongAt: (px) => ((px - PAD_PX) / streetPx) * lengthMeters,
    roadMidY: () => {
      const r = roadRef.current?.getBoundingClientRect();
      return r ? r.top + r.height / 2 : null;
    },
  };
  const { setNodeRef, isOver } = useDroppable({ id: 'plan', data: zone });

  // Cards stand on the sidewalk, away from the footpath; every position is one card.
  const cardLane = (side: Side) => (side === 'A' ? 'top-sm' : 'bottom-sm');

  const row = (side: Side) => {
    const plan = rows[side];
    const cellPx = streetPx / Math.max(plan.bays.length, 1);
    const cardPx = Math.min(cellPx - 10, CARD_MAX_PX);
    const cardLeft = (bay: Bay) => x(bay.centerMeters) - cardPx / 2;
    const draftHere = draft && draftAt && sideOf(draftAt.crossMeters) === side;
    const draftBay = draft && draftHere ? nearestBay(plan, draftAt.alongMeters) : null;
    return (
      <Row side={side} widthPx={widthPx}>
        {plan.bays.map((bay) =>
          bay.item?.kind === 'slot' ? (
            <BayCard
              key={`s-${bay.item.placed.item.slotId}`}
              placed={bay.item.placed}
              bay={bay}
              left={cardLeft(bay)}
              width={cardPx}
              lane={cardLane(side)}
              selected={bay.item.placed.item.slotId === selectedSlotId}
              onSelect={onSelectSlot}
              onDelete={onDeleteSlot}
            />
          ) : bay.item?.kind === 'feature' ? (
            <FeatureCard
              key={`f-${bay.item.placed.item.featureId}`}
              placed={bay.item.placed}
              bay={bay}
              left={cardLeft(bay)}
              width={cardPx}
              lane={cardLane(side)}
              selected={bay.item.placed.item.featureId === selectedFeatureId}
              onSelect={onSelectFeature}
              onDelete={onDeleteFeature}
            />
          ) : (
            <button
              key={`free-${side}-${bay.index}`}
              type="button"
              onClick={(event) =>
                setMenu(
                  menu?.side === side && Math.abs(menu.along - bay.centerMeters) < 1e-6
                    ? null
                    : {
                        side,
                        along: bay.centerMeters,
                        anchor: event.currentTarget.getBoundingClientRect(),
                      },
                )
              }
              aria-label={`Thêm vào dãy ${side}, vị trí ${bay.index + 1} (${formatMeters(bay.centerMeters)} m)`}
              aria-haspopup="menu"
              title={`Vị trí ${bay.index + 1} · ${formatMeters(bay.centerMeters)} m`}
              style={{ left: cardLeft(bay), width: cardPx, height: CARD_HEIGHT_PX }}
              className={`absolute ${cardLane(side)} flex flex-col items-center justify-center gap-1 rounded-[12px] border-2 border-dashed text-muted ${
                menu?.side === side && Math.abs(menu.along - bay.centerMeters) < 1e-6
                  ? 'border-brand bg-[rgb(var(--c-brand)/0.12)] text-primary'
                  : 'border-muted/40 bg-card/60 hover:border-brand hover:bg-[rgb(var(--c-brand)/0.08)] hover:text-primary'
              }`}
            >
              <Icon name="plus" size={22} color="currentColor" />
              <span className="text-body-xs font-semibold">Vị trí {bay.index + 1}</span>
            </button>
          ),
        )}
        {draftBay && (
          <span
            aria-hidden="true"
            style={{ left: cardLeft(draftBay), width: cardPx, height: CARD_HEIGHT_PX }}
            className={`sb-slot-beacon pointer-events-none absolute z-20 ${cardLane(side)} flex items-center justify-center rounded-[12px] border-[2.5px] border-dashed border-brand bg-[rgb(var(--c-brand)/0.15)] text-center text-badge font-bold text-primary`}
          >
            {draft?.label}
          </span>
        )}
      </Row>
    );
  };

  const rowLabel = (side: Side) => {
    const plan = rows[side];
    const slots = plan.bays.filter((b) => b.item?.kind === 'slot').length;
    const features = plan.bays.filter((b) => b.item?.kind === 'feature').length;
    const used = slots + features;
    return [
      `DÃY ${side}`,
      `${slots} Ô`,
      features ? `${features} CHƯỚNG NGẠI` : null,
      plan.planned != null ? `${used}/${plan.planned} VỊ TRÍ` : null,
    ]
      .filter(Boolean)
      .join(' · ');
  };

  return (
    <section aria-label={`Sơ đồ vẽ ô tuyến ${roadName}`} className="flex flex-col gap-xs">
      <div className="overflow-hidden rounded-[20px] border border-border bg-card shadow-card">
        <div className="overflow-x-auto overscroll-x-contain">
          <div
            ref={setNodeRef}
            data-testid="designer-plan"
            className={`flex min-w-max flex-col ${isOver ? 'outline outline-[3px] -outline-offset-[3px] outline-brand' : ''}`}
            style={{ width: widthPx }}
          >
            <RowLabel text={rowLabel('A')} />
            {row('A')}
            <Footpath />
            <div ref={roadRef}>
              <div aria-hidden="true" className="sb-kerb sb-kerb-thin" />
              <Roadway roadName={roadName} alongMeters={null} />
              <div aria-hidden="true" className="sb-kerb sb-kerb-thin" />
            </div>
            <Footpath />
            {row('B')}
            <RowLabel text={rowLabel('B')} />
            <Ruler lengthMeters={frame.lengthMeters} x={x} widthPx={widthPx} />
          </div>
        </div>
      </div>
      {(['A', 'B'] as const).map((side) =>
        rows[side].overflow > 0 ? (
          <p key={side} className="text-body-sm text-[#8A5A00] dark:text-[#FFD27A]">
            Dãy {side} đang có {rows[side].overflow} ô nhiều hơn số đã đặt ({rows[side].planned}).
            Tăng số ô của dãy hoặc xoá bớt ô.
          </p>
        ) : null,
      )}
      {layout.offStreet > 0 && (
        <p className="text-body-sm text-muted">
          {layout.offStreet} mục nằm xa mọi đoạn đường của khu hơn {OFF_STREET_METERS} m, không hiện
          trên sơ đồ (vẫn bấm được ở chế độ Bản đồ). Bấm “Thêm đoạn” và vẽ đoạn đường chỗ đó để có
          sơ đồ riêng cho chúng.
        </p>
      )}
      {menu && (
        <PlaceMenu
          anchor={menu.anchor}
          title={`Thêm vào dãy ${menu.side} · ${formatMeters(menu.along)} m`}
          onPick={(choice) => {
            setMenu(null);
            onPlace(menu.side, menu.along, choice);
          }}
          onClose={() => setMenu(null)}
        />
      )}
    </section>
  );
}

/**
 * What a free position can become, opened beside it. It floats over the page (the plan's frame
 * scrolls sideways and would clip it) and closes on a pick, Escape, a click elsewhere or a scroll.
 */
function PlaceMenu({
  anchor,
  title,
  onPick,
  onClose,
}: {
  anchor: DOMRect;
  title: string;
  onPick: (choice: PlaceChoice) => void;
  onClose: () => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const closeRef = useRef(onClose);
  useEffect(() => {
    closeRef.current = onClose;
  }, [onClose]);
  useEffect(() => {
    ref.current?.querySelector<HTMLButtonElement>('button')?.focus({ preventScroll: true });
    const close = () => closeRef.current();
    // The click that opened the menu may still be scrolling the cell into view.
    const openedAt = performance.now();
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && close();
    const onDown = (e: MouseEvent) => {
      if (!ref.current?.contains(e.target as Node)) close();
    };
    const onScroll = (e: Event) => {
      if (performance.now() - openedAt < 250) return;
      if (!ref.current?.contains(e.target as Node)) close();
    };
    document.addEventListener('keydown', onKey);
    document.addEventListener('mousedown', onDown);
    window.addEventListener('scroll', onScroll, true);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('mousedown', onDown);
      window.removeEventListener('scroll', onScroll, true);
    };
  }, []);

  const width = 300;
  const left = Math.min(Math.max(8, anchor.left), window.innerWidth - width - 8);
  // Below the cell when it fits, otherwise above it.
  const below = anchor.bottom + 8 + 330 < window.innerHeight;
  const style = below
    ? { left, top: anchor.bottom + 8, width }
    : { left, bottom: window.innerHeight - anchor.top + 8, width };

  const item = (key: string, icon: string, label: string, choice: PlaceChoice) => (
    <button
      key={key}
      type="button"
      role="menuitem"
      onClick={() => onPick(choice)}
      className={`flex min-h-11 items-center gap-1.5 rounded-[10px] py-1 text-left text-body-sm font-semibold text-text ring-1 ring-border hover:bg-[rgb(var(--c-brand)/0.08)] hover:ring-brand focus-visible:ring-2 focus-visible:ring-brand ${
        choice.kind === 'slot' ? 'justify-center px-1.5' : 'px-sm'
      }`}
    >
      <Icon
        name={icon}
        size={choice.kind === 'slot' ? 16 : 18}
        color="currentColor"
        className="shrink-0"
      />
      <span className={choice.kind === 'slot' ? 'whitespace-nowrap' : 'min-w-0 break-words'}>
        {label}
      </span>
    </button>
  );

  return createPortal(
    <div
      ref={ref}
      role="menu"
      aria-label={title}
      style={{ position: 'fixed', ...style }}
      className="z-50 flex flex-col gap-xs rounded-[16px] bg-card p-sm shadow-sheet ring-1 ring-border"
    >
      <p className="px-1 text-label text-text">{title}</p>
      <p className="px-1 text-body-xs text-muted">Ô sạp</p>
      <div className="grid grid-cols-3 gap-xs">
        {SLOT_TEMPLATES.map((t) =>
          item(`slot-${templateLabel(t)}`, 'view-grid-outline', templateLabel(t), {
            kind: 'slot',
            template: t,
          }),
        )}
      </div>
      <p className="px-1 text-body-xs text-muted">Chướng ngại vật</p>
      <div className="grid grid-cols-2 gap-xs">
        {FEATURE_TYPES.map((type) =>
          item(`feature-${type}`, featureIcon(type), featureTypeLabels[type], {
            kind: 'feature',
            type,
          }),
        )}
      </div>
    </div>,
    document.body,
  );
}

/** The small map as a drop target: what is let go over it lands at that spot on the map. */
export function MapDropZone({ children }: { children: ReactNode }) {
  const { setNodeRef, isOver } = useDroppable({ id: 'map', data: { kind: 'map' } as DropZone });
  return (
    <div
      ref={setNodeRef}
      data-testid="designer-map"
      className={`relative h-[320px] overflow-hidden rounded-[20px] bg-sunken shadow-card ring-1 ${
        isOver ? 'ring-[3px] ring-brand' : 'ring-border'
      }`}
    >
      {children}
    </div>
  );
}

/** The small round × that sits on the corner of the selected slot or feature. */
function DeleteBadge({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <button
      type="button"
      onClick={onPress}
      aria-label={label}
      title={label}
      className="absolute -right-2 -top-2 z-30 flex h-6 w-6 items-center justify-center rounded-full bg-[#B42318] text-white shadow-card ring-2 ring-card hover:bg-[#8F1C13]"
    >
      <Icon name="close" size={14} color="currentColor" />
    </button>
  );
}

/**
 * Street furniture on its position: a card the size of a slot's, so the row reads as one line
 * of positions. Red edge: no trading on it; amber: only kept clear of.
 */
/**
 * The plan is wider than its frame and scrolls sideways, so a card that becomes selected (a slot
 * just added, perhaps at the far end of the street) brings itself into view.
 */
function useScrollIntoViewWhen(selected: boolean) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (selected)
      ref.current?.scrollIntoView?.({ behavior: 'smooth', block: 'nearest', inline: 'center' });
  }, [selected]);
  return ref;
}

function FeatureCard({
  placed,
  bay,
  left,
  width,
  lane,
  selected,
  onSelect,
  onDelete,
}: {
  placed: Placed<WardStreetFeature>;
  bay: Bay;
  left: number;
  width: number;
  lane: string;
  selected: boolean;
  onSelect: (feature: WardStreetFeature) => void;
  onDelete?: (feature: WardStreetFeature) => void;
}) {
  const feature = placed.item;
  const payload: DragPayload = { kind: 'feature', feature };
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({
    id: `feature-${feature.featureId}`,
    data: payload,
  });
  const edge = feature.blocksBusiness ? FEATURE_BLOCK_COLOR : FEATURE_OTHER_COLOR;
  const boxRef = useScrollIntoViewWhen(selected);
  return (
    <div
      ref={boxRef}
      style={{ left, width, height: CARD_HEIGHT_PX }}
      className={`absolute ${lane} ${selected ? 'z-10' : ''}`}
    >
      <button
        ref={setNodeRef}
        type="button"
        {...attributes}
        {...listeners}
        onClick={() => onSelect(feature)}
        aria-label={`${featureTypeLabels[feature.featureType]}: ${feature.label}, vị trí ${bay.index + 1}, ${Math.round(placed.alongMeters)} m, dãy ${placed.side}`}
        title={`${feature.label}${feature.blocksBusiness ? ' · cấm kinh doanh' : ''} · kéo để dời`}
        aria-pressed={selected}
        style={{
          borderColor: selected ? undefined : edge,
          backgroundImage: `repeating-linear-gradient(135deg, ${edge}14 0 6px, transparent 6px 12px)`,
        }}
        className={`absolute inset-0 flex cursor-grab touch-none flex-col justify-between rounded-[12px] border-2 bg-card p-xs text-left text-text ${
          selected ? 'border-brand shadow-[0_0_0_3px_rgb(var(--c-brand)/0.28)]' : 'shadow-card'
        } ${isDragging ? 'opacity-40' : ''}`}
      >
        <span className="flex items-center gap-1.5" style={{ color: edge }}>
          <span
            aria-hidden="true"
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-card ring-2 ring-current"
          >
            <Icon name={featureIcon(feature.featureType)} size={18} color="currentColor" />
          </span>
        </span>
        <span className="line-clamp-2 text-body-xs font-semibold leading-tight">
          {feature.label}
        </span>
        <span className="relative flex items-center justify-between gap-1 pt-1">
          <span
            aria-hidden="true"
            className="absolute inset-x-0 top-0 h-px bg-current opacity-20"
          />
          <span
            className="truncate font-sign text-[12px] font-bold leading-4 [font-stretch:76%]"
            style={{ color: edge }}
          >
            {feature.blocksBusiness ? 'CẤM KINH DOANH' : 'CHƯỚNG NGẠI'}
          </span>
        </span>
      </button>
      {selected && onDelete && (
        <DeleteBadge label={`Xoá ${feature.label}`} onPress={() => onDelete(feature)} />
      )}
    </div>
  );
}

function Row({ side, widthPx, children }: { side: Side; widthPx: number; children: ReactNode }) {
  return (
    <div
      data-testid={`designer-row-${side}`}
      style={{ width: widthPx, height: ROW_HEIGHT_PX }}
      className={`relative ${PAVING}`}
    >
      {children}
    </div>
  );
}

function RowLabel({ text }: { text: string }) {
  return (
    <div className={`${PAVING} px-sm py-1`}>
      <p className="sticky left-sm w-fit rounded-[5px] bg-card/90 px-1.5 py-0.5 text-badge text-muted shadow-card">
        {text}
      </p>
    </div>
  );
}

/** A slot at its position, painted like the vendor plan's bays: the wash says its status. */
function BayCard({
  placed,
  bay,
  left,
  width,
  lane,
  selected,
  onSelect,
  onDelete,
}: {
  placed: Placed<WardSlot>;
  bay: Bay;
  left: number;
  width: number;
  lane: string;
  selected: boolean;
  onSelect: (slot: WardSlot) => void;
  onDelete?: (slot: WardSlot) => void;
}) {
  const slot = placed.item;
  const tone = SLOT_TONES[DISPLAY_STATE[slot.status]];
  const payload: DragPayload = { kind: 'slot', slot };
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({
    id: `slot-${slot.slotId}`,
    data: payload,
    disabled: !slot.canEditGeometry,
  });
  const measured = slot.widthMeters != null && slot.lengthMeters != null;
  const boxRef = useScrollIntoViewWhen(selected);
  return (
    <div
      ref={boxRef}
      style={{ left, width, height: CARD_HEIGHT_PX }}
      className={`absolute ${lane} ${selected ? 'z-10' : ''}`}
    >
      <button
        ref={setNodeRef}
        type="button"
        {...attributes}
        {...listeners}
        onClick={() => onSelect(slot)}
        aria-label={`Ô ${slot.slotCode}, vị trí ${bay.index + 1}, ${Math.round(placed.alongMeters)} m, dãy ${placed.side}`}
        aria-pressed={selected}
        title={`${slot.slotCode} · ${slotAlong(slot)} × ${slotDepth(slot)} m${
          slot.canEditGeometry ? ' · kéo để dời' : ''
        }`}
        className={[
          'absolute inset-0 flex touch-none flex-col justify-between rounded-[12px] border-2 p-xs text-left',
          tone.wash,
          tone.ink,
          selected
            ? 'border-solid border-brand shadow-[0_0_0_3px_rgb(var(--c-brand)/0.28)]'
            : `${tone.edge} shadow-card`,
          isDragging ? 'opacity-40' : '',
          slot.canEditGeometry ? 'cursor-grab' : 'cursor-pointer',
        ].join(' ')}
      >
        <span className="truncate font-sign text-[16px] font-[750] leading-5 tracking-[0.02em] [font-stretch:72%]">
          #{slot.slotCode}
        </span>
        <span className="truncate text-body-xs opacity-90">
          {measured
            ? `${formatMeters(slot.lengthMeters!)} × ${formatMeters(slot.widthMeters!)} m`
            : 'Chưa đo'}
        </span>
        <span className="relative flex items-center justify-between gap-1 pt-1">
          <span
            aria-hidden="true"
            className="absolute inset-x-0 top-0 h-px bg-current opacity-20"
          />
          <span className="truncate font-sign text-[12px] font-bold leading-4 [font-stretch:76%]">
            {STATUS_TEXT[slot.status]}
          </span>
          <Icon name={tone.icon} size={14} color="currentColor" className="shrink-0" />
        </span>
      </button>
      {selected && onDelete && (
        <DeleteBadge label={`Xoá ô ${slot.slotCode}`} onPress={() => onDelete(slot)} />
      )}
    </div>
  );
}

/** Metre marks along the street, every 10 m (every 5 m on a short street). */
function Ruler({
  lengthMeters,
  x,
  widthPx,
}: {
  lengthMeters: number;
  x: (alongMeters: number) => number;
  widthPx: number;
}) {
  const step = lengthMeters <= 30 ? 5 : 10;
  const marks: number[] = [];
  for (let m = 0; m <= lengthMeters + 1e-9; m += step) marks.push(m);
  return (
    <div
      aria-hidden="true"
      className="relative h-7 border-t border-border bg-card"
      style={{ width: widthPx }}
    >
      {marks.map((m) => (
        <span
          key={m}
          className="absolute top-0 flex flex-col items-center text-body-xs font-tabular text-muted"
          style={{ left: x(m), transform: 'translateX(-50%)' }}
        >
          <span className="h-1.5 w-px bg-muted" />
          {m} m
        </span>
      ))}
    </div>
  );
}
