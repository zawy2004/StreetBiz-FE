import type { MapPoint } from '../../SlotGridMap';
import {
  featureTypeLabels,
  type StreetFeatureType,
  type WardSlot,
  type WardStreetFeature,
} from '../../../ward-config-api';
import { OFF_STREET_METERS, sideOf, type AxisFrame, type Side } from './street-axis';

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

/** One position of a row and what stands there (null = still free). */
export type Bay = { index: number; centerMeters: number; item: BayItem | null };

export type RowPlan = {
  side: Side;
  /** The count the ward set for this side, or null while it has not set one. */
  planned: number | null;
  /** Items standing on this side beyond the planned count (they still get a position). */
  overflow: number;
  /** Metres from one position to the next. */
  pitchMeters: number;
  bays: Bay[];
};

/**
 * One side of the street as `planned` positions spread evenly along the axis (as many as there
 * are items if more stand there; one past the last item while nothing is planned). Each slot and
 * each piece of street furniture takes the position nearest to where it stands, keeping their
 * order along the street, so an item removed between two others leaves a free position.
 */
export function planRow(
  layout: DesignerLayout,
  side: Side,
  lengthMeters: number,
  planned: number | null,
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
  const pitch = count > 0 && lengthMeters > 0 ? lengthMeters / count : 0;
  // With no usable street length (or a stray coordinate) an item simply keeps its turn in line.
  const ideal = items.map((it, k) => {
    const raw = pitch > 0 ? Math.floor(it.placed.alongMeters / pitch) : k;
    return Math.min(count - 1, Math.max(0, Number.isFinite(raw) ? raw : k));
  });
  // Forward: never before the previous item. Backward: leave room for the items still to come.
  const at = [...ideal];
  for (let k = 0; k < m; k++) at[k] = Math.max(at[k]!, k === 0 ? 0 : at[k - 1]! + 1);
  for (let k = m - 1; k >= 0; k--) {
    at[k] = Math.min(at[k]!, count - (m - k), k === m - 1 ? count - 1 : at[k + 1]! - 1);
  }
  const bays: Bay[] = Array.from({ length: count }, (_, index) => ({
    index,
    centerMeters: (index + 0.5) * pitch,
    item: null,
  }));
  items.forEach((it, k) => {
    bays[at[k]!]!.item = it;
  });
  return {
    side,
    planned,
    overflow: planned != null && m > planned ? m - planned : 0,
    pitchMeters: pitch,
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
