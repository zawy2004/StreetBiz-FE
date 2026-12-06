import type { SidewalkSlot, StreetFeature, ZoneStretch } from '@/core/api/side-api';

/**
 * Shares a zone's slots and features out between the stretches of street the ward drew for it,
 * so each stretch is drawn as its own street plan. Same rule as the ward's slot plan: a point
 * goes to the nearest stretch, if it is within OFF_STREET_METERS of it. Pure math, no React.
 */

const METERS_PER_DEGREE_LAT = 110_540;
const METERS_PER_DEGREE_LNG_AT_EQUATOR = 111_320;
/** Farther than this from every stretch, a point is on no stretch's plan. */
const OFF_STREET_METERS = 30;

type Point = { latitude: number; longitude: number };

export type StretchShare = {
  slots: SidewalkSlot[][];
  features: StreetFeature[][];
  /** Slots and features farther than OFF_STREET_METERS from every stretch: on no plan. */
  offStreet: number;
  /** Of those, the slots. */
  offStreetSlots: number;
};

/** Distance from a point to a stretch: across it, and past either end. */
export function distanceToStretch(stretch: ZoneStretch, point: Point): number {
  const mPerLng =
    METERS_PER_DEGREE_LNG_AT_EQUATOR * Math.cos((stretch.startLatitude * Math.PI) / 180);
  const local = (latitude: number, longitude: number) => ({
    x: (longitude - stretch.startLongitude) * mPerLng,
    y: (latitude - stretch.startLatitude) * METERS_PER_DEGREE_LAT,
  });
  const end = local(stretch.endLatitude, stretch.endLongitude);
  const p = local(point.latitude, point.longitude);
  const length = Math.hypot(end.x, end.y);
  if (length === 0) return Math.hypot(p.x, p.y);
  const along = (p.x * end.x + p.y * end.y) / length;
  const across = (-p.x * end.y + p.y * end.x) / length;
  const past = Math.max(0, -along, along - length);
  return Math.hypot(across, past);
}

export function shareOutByStretch(
  stretches: readonly ZoneStretch[],
  slots: readonly SidewalkSlot[],
  features: readonly StreetFeature[],
): StretchShare {
  const share: StretchShare = {
    slots: stretches.map(() => []),
    features: stretches.map(() => []),
    offStreet: 0,
    offStreetSlots: 0,
  };
  const nearest = (point: Point) => {
    let best = -1;
    let bestDistance = OFF_STREET_METERS;
    stretches.forEach((stretch, i) => {
      const d = distanceToStretch(stretch, point);
      if (d <= bestDistance) {
        best = i;
        bestDistance = d;
      }
    });
    return best;
  };
  for (const slot of slots) {
    const i = nearest(slot);
    if (i < 0) {
      share.offStreet++;
      share.offStreetSlots++;
    } else share.slots[i]!.push(slot);
  }
  for (const feature of features) {
    const i = nearest(feature);
    if (i < 0) share.offStreet++;
    else share.features[i]!.push(feature);
  }
  return share;
}
