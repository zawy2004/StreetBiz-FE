import type { MapPoint } from '../../SlotGridMap';
import {
  featureTypeLabels,
  type StreetFeatureType,
  type WardSlot,
  type WardStreetFeature,
  type ZoneStreetAxis,
} from '../../../ward-config-api';
import {
  MIN_STRETCH_METERS,
  OFF_STREET_METERS,
  sideOf,
  type AxisFrame,
  type Side,
} from './street-axis';

/** The slot plan's model: where things sit along the street, and the sizes it offers. No React. */

/** Room left before 0 m and after the street's end, so the first and last items are not clipped. */
export const MARGIN_METERS = 2;

/** A feature takes this much street on the plan. */
export const FEATURE_ALONG_METERS = 1.2;
/** A slot with no recorded size is drawn (and offered) at this size. */
export const DEFAULT_SLOT_METERS = 2;

/** Sizes offered on the palette: along the street x depth from the kerb, in metres. */
export type SlotTemplate = { alongMeters: number; depthMeters: number };
export const SLOT_TEMPLATES: SlotTemplate[] = [
  { alongMeters: 2, depthMeters: 2 },
  { alongMeters: 3, depthMeters: 2 },
  { alongMeters: 3, depthMeters: 3 },
];
export const FEATURE_TYPES = Object.keys(featureTypeLabels) as StreetFeatureType[];

export const templateLabel = (t: SlotTemplate) =>
  `${String(t.alongMeters).replace('.', ',')} × ${String(t.depthMeters).replace('.', ',')} m`;

/**
 * SidewalkSlots' bearing is the compass bearing of the slot's *length* side, the side along the
 * street; width is then the depth from the kerb.
 */
export const slotAlong = (s: Pick<WardSlot, 'lengthMeters'>) =>
  s.lengthMeters ?? DEFAULT_SLOT_METERS;
export const slotDepth = (s: Pick<WardSlot, 'widthMeters'>) => s.widthMeters ?? DEFAULT_SLOT_METERS;

export type Placed<T> = { item: T; alongMeters: number; crossMeters: number; side: Side };

export type DesignerLayout = {
  slots: Placed<WardSlot>[];
  features: Placed<WardStreetFeature>[];
  offStreet: number;
  startMeters: number;
  endMeters: number;
};

/** Where every slot and feature sits on the plan, read from its coordinates. */
export function layoutOnAxis(
  frame: AxisFrame,
  slots: readonly WardSlot[],
  features: readonly WardStreetFeature[],
): DesignerLayout {
  let offStreet = 0;
  const place = <T extends MapPoint>(item: T): Placed<T> | null => {
    const { alongMeters, crossMeters } = frame.locate(item);
    if (Math.abs(crossMeters) > OFF_STREET_METERS) {
      offStreet++;
      return null;
    }
    return { item, alongMeters, crossMeters, side: sideOf(crossMeters) };
  };
  const placedSlots = slots.map(place).filter((p): p is Placed<WardSlot> => p !== null);
  const placedFeatures = features
    .map(place)
    .filter((p): p is Placed<WardStreetFeature> => p !== null);
  const ends = [
    0,
    frame.lengthMeters,
    ...placedSlots.flatMap((p) => [
      p.alongMeters - slotAlong(p.item) / 2,
      p.alongMeters + slotAlong(p.item) / 2,
    ]),
    ...placedFeatures.map((p) => p.alongMeters),
  ];
  return {
    slots: placedSlots.sort((a, b) => a.alongMeters - b.alongMeters),
    features: placedFeatures.sort((a, b) => a.alongMeters - b.alongMeters),
    offStreet,
    startMeters: Math.min(...ends) - MARGIN_METERS,
    endMeters: Math.max(...ends) + MARGIN_METERS,
  };
}

/**
 * How far from the centre line a side's slots start (their road-side edge): the median over the
 * slots standing on that side, so one stray slot does not move the row. Null when none stands
 * there. Street furniture does not count.
 */
export function rowKerbMeters(layout: DesignerLayout, side: Side): number | null {
  const edges = layout.slots
    .filter((p) => p.side === side)
    .map((p) => Math.abs(p.crossMeters) - slotDepth(p.item) / 2)
    .sort((a, b) => a - b);
  if (edges.length === 0) return null;
  const mid = Math.floor(edges.length / 2);
  return edges.length % 2 ? edges[mid]! : (edges[mid - 1]! + edges[mid]!) / 2;
}

/**
 * How far a point is from a stretch: across it, and past either end. A point level with the
 * stretch is as far as it stands from the centre line.
 */
export function stretchDistance(frame: AxisFrame, point: MapPoint): number {
  const { alongMeters, crossMeters } = frame.locate(point);
  const past = Math.max(0, -alongMeters, alongMeters - frame.lengthMeters);
  return Math.hypot(crossMeters, past);
}

/** Which stretch each slot and feature is drawn on. */
export type StretchShare = {
  slots: WardSlot[][];
  features: WardStreetFeature[][];
  /** Farther than OFF_STREET_METERS from every stretch: on no plan. */
  offStreet: number;
};

/**
 * Shares a zone's slots and features out between its stretches: each goes to the nearest one, if
 * it is within OFF_STREET_METERS of it.
 */
export function shareOut(
  frames: readonly AxisFrame[],
  slots: readonly WardSlot[],
  features: readonly WardStreetFeature[],
): StretchShare {
  const share: StretchShare = {
    slots: frames.map(() => []),
    features: frames.map(() => []),
    offStreet: 0,
  };
  const nearest = (point: MapPoint) => {
    let best = -1;
    let bestDistance = OFF_STREET_METERS;
    frames.forEach((frame, i) => {
      const d = stretchDistance(frame, point);
      if (d <= bestDistance) {
        best = i;
        bestDistance = d;
      }
    });
    return best;
  };
  for (const slot of slots) {
    const i = nearest(slot);
    if (i < 0) share.offStreet++;
    else share.slots[i]!.push(slot);
  }
  for (const feature of features) {
    const i = nearest(feature);
    if (i < 0) share.offStreet++;
    else share.features[i]!.push(feature);
  }
  return share;
}

/** What stands on a position: a slot or a piece of street furniture. */
export type BayItem =
  | { kind: 'slot'; placed: Placed<WardSlot> }
  | { kind: 'feature'; placed: Placed<WardStreetFeature> };

/**
 * One position of a row and what stands there (null = still free). `centerMeters` is where along
 * the street it is: the item's own spot, or for a free position the spot a new item would take.
 */
export type Bay = { index: number; centerMeters: number; item: BayItem | null };

export type RowPlan = {
  side: Side;
  /** The count the ward set for this side, or null while it has not set one. */
  planned: number | null;
  /** Items standing on this side beyond the planned count (they still get a position). */
  overflow: number;
  bays: Bay[];
};

/** The most clear room kept between a new item and the one before it, in metres. */
export const NEW_ITEM_GAP_METERS = 1;
/** The longest size offered: the room a new item needs past the last one. */
const LONGEST_TEMPLATE_METERS = Math.max(...SLOT_TEMPLATES.map((t) => t.alongMeters));

/** The stretch of street an item takes, start and end in metres. */
function extent(it: BayItem): [number, number] {
  const half = (it.kind === 'slot' ? slotAlong(it.placed.item) : FEATURE_ALONG_METERS) / 2;
  return [it.placed.alongMeters - half, it.placed.alongMeters + half];
}

/**
 * The clear room a new item keeps from the one before it: what the row's slots keep between each
 * other (the median), so it sits flush on a row whose slots touch. NEW_ITEM_GAP_METERS at most,
 * and that much when there are not two slots to read it from.
 */
export function rowGapMeters(items: readonly BayItem[]): number {
  const taken = items
    .filter((it) => it.kind === 'slot')
    .map(extent)
    .sort((a, b) => a[0] - b[0]);
  const gaps = taken
    .slice(1)
    .map(([start], i) => start - taken[i]![1])
    .sort((a, b) => a - b);
  if (gaps.length === 0) return NEW_ITEM_GAP_METERS;
  return Math.min(Math.max(gaps[Math.floor(gaps.length / 2)]!, 0), NEW_ITEM_GAP_METERS);
}

/** How far a new item may run into its neighbour or past the end: the server's overlap tolerance. */
const FIT_TOLERANCE_METERS = 0.2;

/**
 * The free spot nearest the anchor slot: right after it, else right before it, else next to
 * whichever neighbour is closest. Null when the street has no room beside any item.
 */
function besideSpot(
  items: readonly BayItem[],
  lengthMeters: number,
  alongMeters: number,
  anchorSlotId: number,
): number | null {
  const anchor = items.find((it) => it.kind === 'slot' && it.placed.item.slotId === anchorSlotId);
  if (!anchor) return null;
  const gap = rowGapMeters(items);
  const [anchorStart, anchorEnd] = extent(anchor);
  const others = items.filter((it) => it !== anchor).map(extent);
  const taken = items.map(extent);
  const fits = (start: number) =>
    start >= -FIT_TOLERANCE_METERS &&
    start + alongMeters <= lengthMeters + FIT_TOLERANCE_METERS &&
    taken.every(
      ([s, e]) =>
        start + alongMeters <= s + FIT_TOLERANCE_METERS || start >= e - FIT_TOLERANCE_METERS,
    );
  const away = (start: number) =>
    start >= anchorEnd - FIT_TOLERANCE_METERS
      ? start - anchorEnd
      : anchorStart - (start + alongMeters);
  // The anchor's own two sides come first, so they win a tie (the sort keeps the order).
  const start = [
    anchorEnd + gap,
    anchorStart - gap - alongMeters,
    ...others.flatMap(([s, e]) => [e + gap, s - gap - alongMeters]),
  ]
    .filter(fits)
    .sort((a, b) => away(a) - away(b))[0];
  return start === undefined ? null : start + alongMeters / 2;
}

/** The stretch of street the slots on the other side of the street take: what a new slot faces. */
export function facingExtents(layout: DesignerLayout, side: Side): [number, number][] {
  return layout.slots
    .filter((p) => p.side !== side)
    .map((placed) => extent({ kind: 'slot', placed }));
}

/**
 * The first slot of a side is moved off a slot facing it across the street, by half its length, so
 * the two sides do not stand in mirrored pairs. A spot facing none stays as it is, and so does one
 * with no room to move.
 */
function offsetFromFacing(
  at: number,
  alongMeters: number,
  lengthMeters: number,
  facing: readonly [number, number][],
): number {
  const half = alongMeters / 2;
  const faces = (centre: number) =>
    facing.some(
      ([s, e]) =>
        centre - half < e - FIT_TOLERANCE_METERS && centre + half > s + FIT_TOLERANCE_METERS,
    );
  if (!faces(at)) return at;
  const lowest = half;
  const highest = Math.max(lengthMeters - half, lowest);
  const centres = facing.map(([s, e]) => (s + e) / 2);
  return (
    centres
      .flatMap((c) => [c + half, c - half])
      .filter((c) => c >= lowest - FIT_TOLERANCE_METERS && c <= highest + FIT_TOLERANCE_METERS)
      // Not squarely facing another slot of the other side either.
      .filter((c) => centres.every((o) => Math.abs(c - o) >= half - FIT_TOLERANCE_METERS))
      .sort((a, b) => Math.abs(a - at) - Math.abs(b - at))[0] ?? at
  );
}

/**
 * Where a new item `alongMeters` long goes on a side: as close as it fits to the anchor slot (the
 * one last added or moved) when that is on this side. Otherwise just after the last one when the
 * street has room for it there, or in the middle of the widest gap between the items (or before
 * the first). The first item of a side is kept off the slots facing it (`facing`).
 */
export function freeSpot(
  items: readonly BayItem[],
  lengthMeters: number,
  alongMeters = LONGEST_TEMPLATE_METERS,
  anchorSlotId: number | null = null,
  facing: readonly [number, number][] = [],
): number {
  if (anchorSlotId != null) {
    const beside = besideSpot(items, lengthMeters, alongMeters, anchorSlotId);
    if (beside != null) return beside;
  }
  const taken = items.map(extent).sort((a, b) => a[0] - b[0]);
  const lastEnd = Math.max(0, ...taken.map(([, e]) => e));
  const gap = rowGapMeters(items);
  if (taken.length === 0 || lengthMeters - lastEnd >= gap + alongMeters) {
    const at = (taken.length ? lastEnd + gap : 0) + alongMeters / 2;
    const spot = Math.min(at, Math.max(lengthMeters - alongMeters / 2, 0));
    return taken.length === 0 ? offsetFromFacing(spot, alongMeters, lengthMeters, facing) : spot;
  }
  let best: [number, number] = [lastEnd, Math.max(lastEnd, lengthMeters)];
  let from = 0;
  for (const [s, e] of taken) {
    if (s - from > best[1] - best[0]) best = [from, s];
    from = Math.max(from, e);
  }
  return (best[0] + best[1]) / 2;
}

/**
 * One side of the street as `planned` positions (as many as there are items if more stand there;
 * one past the last item while nothing is planned). The slots and street furniture come first,
 * packed in their order along the street; the free positions follow, each standing for the spot a
 * new item would take on the street (see freeSpot).
 */
export function planRow(
  layout: DesignerLayout,
  side: Side,
  lengthMeters: number,
  planned: number | null,
  anchorSlotId: number | null = null,
): RowPlan {
  const items: BayItem[] = [
    ...layout.slots
      .filter((p) => p.side === side)
      .map((placed) => ({ kind: 'slot' as const, placed })),
    ...layout.features
      .filter((p) => p.side === side)
      .map((placed) => ({ kind: 'feature' as const, placed })),
  ].sort((a, b) => a.placed.alongMeters - b.placed.alongMeters);
  const m = items.length;
  const count = Math.max(planned ?? m + 1, m);
  const spot = freeSpot(
    items,
    Math.max(lengthMeters, 0),
    undefined,
    anchorSlotId,
    facingExtents(layout, side),
  );
  const bays: Bay[] = Array.from({ length: count }, (_, index) => {
    const item = items[index] ?? null;
    return { index, centerMeters: item ? item.placed.alongMeters : spot, item };
  });
  return {
    side,
    planned,
    overflow: planned != null && m > planned ? m - planned : 0,
    bays,
  };
}

/** The position nearest to `alongMeters` on a row. */
export function nearestBay(row: RowPlan, alongMeters: number): Bay | null {
  let best: Bay | null = null;
  for (const bay of row.bays) {
    if (
      !best ||
      Math.abs(bay.centerMeters - alongMeters) < Math.abs(best.centerMeters - alongMeters)
    )
      best = bay;
  }
  return best;
}

/** The first free position of a row (where a tray item pressed rather than dragged goes). */
export function firstFreeBay(row: RowPlan): Bay | null {
  return row.bays.find((b) => !b.item) ?? null;
}

/** A stretch is offered for splitting where nothing stands for more than this many metres. */
export const SPLIT_GAP_METERS = 10;

/**
 * Where along a stretch to cut it so that each piece holds one cluster of slots: the middle of
 * every gap wider than SPLIT_GAP_METERS between the slots standing on either side of the street.
 * Street furniture does not count, or a lone hydrant would make a stretch of its own; it goes with
 * the nearest piece. A cut that would leave a piece shorter than the shortest stretch the server
 * saves is dropped.
 */
export function stretchCuts(layout: DesignerLayout, lengthMeters: number): number[] {
  const taken = layout.slots
    .map((placed) => extent({ kind: 'slot', placed }))
    .sort((a, b) => a[0] - b[0]);
  const cuts: number[] = [];
  let reach = -Infinity;
  for (const [start, end] of taken) {
    if (reach !== -Infinity && start - reach > SPLIT_GAP_METERS) cuts.push((reach + start) / 2);
    reach = Math.max(reach, end);
  }
  const kept: number[] = [];
  let from = 0;
  for (const cut of cuts) {
    if (cut - from < MIN_STRETCH_METERS || lengthMeters - cut < MIN_STRETCH_METERS) continue;
    kept.push(cut);
    from = cut;
  }
  return kept;
}

/** One piece of a stretch that is being split, as the server takes it. */
export type StretchPiece = {
  axis: ZoneStreetAxis;
  plannedSlotsA: number | null;
  plannedSlotsB: number | null;
};

/**
 * The pieces a stretch is cut into at `cuts` (metres along it). The pieces share their cut points
 * and keep the stretch's own two ends, so together they run exactly where it ran.
 *
 * A side with no planned count stays unplanned. A planned side gives each piece the items it holds
 * and shares the positions still free out by length, the last piece taking the remainder, so the
 * total stays what the ward set.
 */
export function splitPieces(
  frame: AxisFrame,
  layout: DesignerLayout,
  cuts: readonly number[],
  planned: { a: number | null; b: number | null },
): StretchPiece[] {
  const bounds = [0, ...cuts, frame.lengthMeters];
  const point = (i: number) =>
    i === 0 ? frame.start : i === bounds.length - 1 ? frame.end : frame.toPoint(bounds[i]!, 0);
  // An item belongs to the piece after the last cut it has passed (items past an end stay on it).
  const holds = (i: number, side: Side) =>
    [...layout.slots, ...layout.features].filter(
      (p) => p.side === side && cuts.filter((c) => p.alongMeters >= c).length === i,
    ).length;
  const spread = (side: Side, total: number | null) => {
    const filled = bounds.slice(0, -1).map((_, i) => holds(i, side));
    if (total == null) return filled.map(() => null);
    const free = Math.max(0, total - filled.reduce((sum, n) => sum + n, 0));
    let given = 0;
    return filled.map((n, i) => {
      const last = i === filled.length - 1;
      const share = last
        ? free - given
        : Math.floor((free * (bounds[i + 1]! - bounds[i]!)) / frame.lengthMeters);
      given += share;
      return n + share;
    });
  };
  const a = spread('A', planned.a);
  const b = spread('B', planned.b);
  return a.map((plannedSlotsA, i) => {
    const start = point(i);
    const end = point(i + 1);
    return {
      axis: {
        startLatitude: start.latitude,
        startLongitude: start.longitude,
        endLatitude: end.latitude,
        endLongitude: end.longitude,
      },
      plannedSlotsA,
      plannedSlotsB: b[i]!,
    };
  });
}
