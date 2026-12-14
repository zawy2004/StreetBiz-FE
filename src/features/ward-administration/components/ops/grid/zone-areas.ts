import type { MapPoint, ZoneAreaShape } from '../../SlotGridMap';
import {
  distanceMeters,
  type WardSlot,
  type WardZone,
  type ZoneStreetAxis,
} from '../../../ward-config-api';
import { ZONE_LIMITS } from '../schedule/zone-limits';
import { axisFrame, zoneAreaPolygon } from './street-axis';
import { shareOut, slotAlong, slotDepth, stretchDistance } from './street-plan-model';

/** The zone's rectangle around each of its stretches, and where its name goes on the map. */
export function zoneAreaShapes(zones: readonly WardZone[]): ZoneAreaShape[] {
  return zones.flatMap((zone) => {
    const segments = zone.streetSegments ?? [];
    if (segments.length === 0) return [];
    const halfWidth = zone.areaHalfWidthMeters ?? ZONE_LIMITS.defaultAreaHalfWidth;
    const first = axisFrame(segments[0]!.axis);
    return [
      {
        zoneId: zone.zoneId,
        zoneName: zone.zoneName,
        rectangles: segments.map((seg) => zoneAreaPolygon(seg.axis, halfWidth)),
        labelAt: first.toPoint(first.lengthMeters / 2, 0),
      },
    ];
  });
}

/** The zone whose stretches lie nearest to a picked line, or null while no zone has a stretch. */
export function nearestZoneId(
  zones: readonly WardZone[],
  path: readonly MapPoint[],
): number | null {
  let best: number | null = null;
  let bestMeters = Infinity;
  for (const zone of zones)
    for (const seg of zone.streetSegments ?? []) {
      const frame = axisFrame(seg.axis);
      const meters = path.reduce((sum, p) => sum + stretchDistance(frame, p), 0) / path.length;
      if (meters < bestMeters) {
        best = zone.zoneId;
        bestMeters = meters;
      }
    }
  return best;
}

/** Spacing of the points checked along a new stretch (the server's InsideStepMeters). */
const INSIDE_STEP_METERS = 5;

const halfWidthOf = (zone: WardZone) =>
  zone.areaHalfWidthMeters ?? ZONE_LIMITS.defaultAreaHalfWidth;

/** Said when a move was pulled back onto the slot's stretch. */
export const OWN_STRETCH_ONLY = 'Ô chỉ dời trong đoạn của nó.';

/**
 * Where a move of `slot` to `point` may end: on the stretch the slot stands on, the whole slot
 * between its two ends and inside the zone's half width. A slot on no stretch moves freely.
 */
export function keepOnOwnStretch(
  zone: WardZone | undefined,
  slot: WardSlot,
  point: MapPoint,
): { point: MapPoint; clamped: boolean } {
  const frames = (zone?.streetSegments ?? []).map((seg) => axisFrame(seg.axis));
  const frame = frames[shareOut(frames, [slot], []).slots.findIndex((list) => list.length > 0)];
  if (!zone || !frame) return { point, clamped: false };
  const clamp = (value: number, min: number, max: number) =>
    min > max ? (min + max) / 2 : Math.min(Math.max(value, min), max);
  const { alongMeters, crossMeters } = frame.locate(point);
  const halfAlong = slotAlong(slot) / 2;
  const reach = halfWidthOf(zone) - slotDepth(slot) / 2;
  const along = clamp(alongMeters, halfAlong, frame.lengthMeters - halfAlong);
  const cross = clamp(crossMeters, -reach, reach);
  return along === alongMeters && cross === crossMeters
    ? { point, clamped: false }
    : { point: frame.toPoint(along, cross), clamped: true };
}

/** Why a stretch was refused, for the toast and the hint under the button. */
export function outsideAreaHint(zone: WardZone): string {
  return `cả đoạn phải nằm trong vùng của khu (hình chữ nhật trên bản đồ, cách tim đường tối đa ${halfWidthOf(zone)} m).`;
}

/** Whether a point lies in the rectangle of one of `axes` (the server's StretchOffset.Within). */
export function insideAreas(
  axes: readonly ZoneStreetAxis[],
  halfWidthMeters: number,
  point: MapPoint,
): boolean {
  return axes.some((axis) => {
    const frame = axisFrame(axis);
    const { alongMeters, crossMeters } = frame.locate(point);
    return (
      alongMeters >= -0.5 &&
      alongMeters <= frame.lengthMeters + 0.5 &&
      Math.abs(crossMeters) <= halfWidthMeters + 0.5
    );
  });
}

/**
 * The zone's area a new stretch must keep to: the rectangles of all its stretches (one being
 * redrawn counts with its old line), or null while it has no other stretch, so no area yet (its
 * first stretch, or a redraw of its only one, goes anywhere in the ward).
 */
function areaOf(zone: WardZone, redrawnSegmentId: number | null) {
  const segments = zone.streetSegments ?? [];
  if (segments.every((s) => s.segmentId === redrawnSegmentId)) return null;
  return { axes: segments.map((s) => s.axis), halfWidth: halfWidthOf(zone) };
}

/** Whether a point picked for a stretch of the zone is inside its area (always, while it has none). */
export function pointInsideZone(
  zone: WardZone,
  point: MapPoint,
  redrawnSegmentId: number | null = null,
): boolean {
  const area = areaOf(zone, redrawnSegmentId);
  return !area || insideAreas(area.axes, area.halfWidth, point);
}

/**
 * Whether a stretch from `a` to `b` may be a stretch of the zone: all of it inside the zone's
 * area, checked every few metres so a line that cuts a corner between two rectangles is refused
 * too (the same rule the server holds it to).
 */
export function stretchInsideZone(
  zone: WardZone,
  a: MapPoint,
  b: MapPoint,
  redrawnSegmentId: number | null = null,
): boolean {
  const area = areaOf(zone, redrawnSegmentId);
  if (!area) return true;
  const steps = Math.max(1, Math.ceil(distanceMeters(a, b) / INSIDE_STEP_METERS));
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const point = {
      latitude: a.latitude + (b.latitude - a.latitude) * t,
      longitude: a.longitude + (b.longitude - a.longitude) * t,
    };
    if (!insideAreas(area.axes, area.halfWidth, point)) return false;
  }
  return true;
}
