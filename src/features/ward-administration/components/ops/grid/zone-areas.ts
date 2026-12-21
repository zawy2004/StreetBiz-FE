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

/**
 * The zone's square on the map, and where its name goes. A zone made with a centre line of its own
 * has one square, from the day it exists, stretches or not; an older zone has a rectangle around
 * each of its stretches.
 */
export function zoneAreaShapes(zones: readonly WardZone[]): ZoneAreaShape[] {
  return zones.flatMap((zone) => {
    const halfWidth = zone.areaHalfWidthMeters ?? ZONE_LIMITS.defaultAreaHalfWidth;
    // A short line across the street at each end of every stretch, so where a stretch stops reads.
    // In a zone with an area of its own the line runs straight across that area, edge to edge, at
    // the stretch's end: it never reaches outside the zone, however the stretch lies in it.
    const ownAxis = zone.areaAxis ?? null;
    const own = ownAxis ? axisFrame(ownAxis) : null;
    const limits = (zone.streetSegments ?? []).flatMap((seg) => {
      const frame = axisFrame(seg.axis);
      return [0, frame.lengthMeters].map((along) => {
        if (!own) return [frame.toPoint(along, -halfWidth), frame.toPoint(along, halfWidth)];
        const at = own.locate(frame.toPoint(along, 0)).alongMeters;
        const across = Math.min(Math.max(at, 0), own.lengthMeters);
        return [own.toPoint(across, -halfWidth), own.toPoint(across, halfWidth)];
      });
    });
    if (own && ownAxis) {
      return [
        {
          zoneId: zone.zoneId,
          zoneName: zone.zoneName,
          rectangles: [zoneAreaPolygon(ownAxis, halfWidth)],
          limits,
          ...labelBeside(own, halfWidth),
        },
      ];
    }
    const segments = zone.streetSegments ?? [];
    if (segments.length === 0) return [];
    const first = axisFrame(segments[0]!.axis);
    return [
      {
        zoneId: zone.zoneId,
        zoneName: zone.zoneName,
        rectangles: segments.map((seg) => zoneAreaPolygon(seg.axis, halfWidth)),
        limits,
        ...labelBeside(first, halfWidth),
      },
    ];
  });
}

/**
 * The name sits just outside the zone's area, beside the middle of its line: above a street that
 * runs across the screen, right of one that runs up it. Not on the line, where the slots are, and
 * not past an end, where the next zone along the street may begin.
 */
function labelBeside(
  frame: ReturnType<typeof axisFrame>,
  halfWidth: number,
): Pick<ZoneAreaShape, 'labelAt' | 'labelSide'> {
  const mid = frame.lengthMeters / 2;
  const a = frame.toPoint(0, 0);
  const b = frame.toPoint(frame.lengthMeters, 0);
  const east = (b.longitude - a.longitude) * Math.cos((a.latitude * Math.PI) / 180);
  const across = Math.abs(east) >= Math.abs(b.latitude - a.latitude);
  const one = frame.toPoint(mid, halfWidth);
  const other = frame.toPoint(mid, -halfWidth);
  if (across) return { labelAt: one.latitude >= other.latitude ? one : other, labelSide: 'above' };
  return { labelAt: one.longitude >= other.longitude ? one : other, labelSide: 'right' };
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

/** A stretch ends this far from a zone's end and still counts as running on from it. */
const JOIN_METERS = 1;
/** A piece runs along a stretch when it leaves it by under this much per metre (about 30 degrees). */
const ALONG_SLOPE = Math.tan((30 * Math.PI) / 180);

/** The zone's free ends: where its first stretch starts and where its last one ends. */
export function zoneEnds(zone: WardZone): { head: MapPoint; tail: MapPoint } | null {
  const segments = zone.streetSegments ?? [];
  if (segments.length === 0) return null;
  const first = segments[0]!.axis;
  const last = segments[segments.length - 1]!.axis;
  return {
    head: { latitude: first.startLatitude, longitude: first.startLongitude },
    tail: { latitude: last.endLatitude, longitude: last.endLongitude },
  };
}

/**
 * How close a tap must be to a zone's end to be set on it. A few metres, the slip of a finger: the
 * area's half width (15 m and more) pulled a tap well off the street and left the line askew.
 */
export const JOIN_REACH_METERS = 5;

/** The end of the zone a tap is close enough to run on from (within JOIN_REACH_METERS). */
export function nearestEnd(
  zone: WardZone,
  point: MapPoint,
): { side: 'head' | 'tail'; point: MapPoint } | null {
  const ends = zoneEnds(zone);
  if (!ends) return null;
  const toHead = distanceMeters(point, ends.head);
  const toTail = distanceMeters(point, ends.tail);
  const side = toHead < toTail ? 'head' : 'tail';
  return Math.min(toHead, toTail) <= JOIN_REACH_METERS ? { side, point: ends[side] } : null;
}

/**
 * A picked line joined to the zone where it can be: its first or last point, whichever is nearer
 * a free end of the zone (within reach), is set exactly on that end, and the line is turned so it
 * starts at the zone's tail or finishes at its head. A line that is near neither end stays as it
 * is: a stretch of its own, elsewhere on the street.
 */
export function joinToZone(zone: WardZone, path: readonly MapPoint[]): MapPoint[] {
  if (!zoneEnds(zone)) return [...path];
  const first = path[0]!;
  const last = path[path.length - 1]!;
  const atFirst = nearestEnd(zone, first);
  const atLast = nearestEnd(zone, last);
  if (!atFirst && !atLast) return [...path];
  const useFirst =
    atFirst != null &&
    (!atLast || distanceMeters(first, atFirst.point) <= distanceMeters(last, atLast.point));
  if (useFirst)
    return atFirst.side === 'tail'
      ? [atFirst.point, ...path.slice(1)]
      : [...path.slice(1).reverse(), atFirst.point];
  return atLast!.side === 'head'
    ? [...path.slice(0, -1), atLast!.point]
    : [atLast!.point, ...path.slice(0, -1).reverse()];
}

/** A stretch a picked line would lie on: its number in the zone, and the zone's name. */
export type StretchOverlap = { zoneName: string; segmentNumber: number };

/**
 * The stretch a picked line lies along, if any: some point of a piece (every few metres) falls
 * between the two ends of a stretch, within its zone's half width, while the piece runs the same
 * way. A piece that crosses a stretch, or runs on from its end, does not count. `skipSegmentId`
 * leaves out only the stretch being redrawn: the zone's other stretches still count, so a redraw
 * cannot lay one stretch over another of the same zone.
 */
export function overlapOf(
  path: readonly MapPoint[],
  zones: readonly WardZone[],
  skipSegmentId: number | null = null,
): StretchOverlap | null {
  for (const [a, b] of path.slice(1).map((end, i) => [path[i]!, end] as const)) {
    const steps = Math.max(1, Math.ceil(distanceMeters(a, b) / INSIDE_STEP_METERS));
    for (const zone of zones) {
      const halfWidth = halfWidthOf(zone);
      const segments = zone.streetSegments ?? [];
      for (const [i, segment] of segments.entries()) {
        if (segment.segmentId === skipSegmentId) continue;
        const frame = axisFrame(segment.axis);
        const from = frame.locate(a);
        const to = frame.locate(b);
        // Leaving the stretch fast: a cross street, not a line along it.
        if (
          Math.abs(to.crossMeters - from.crossMeters) >=
          ALONG_SLOPE * Math.abs(to.alongMeters - from.alongMeters)
        )
          continue;
        for (let step = 0; step <= steps; step++) {
          const t = step / steps;
          const { alongMeters, crossMeters } = frame.locate({
            latitude: a.latitude + (b.latitude - a.latitude) * t,
            longitude: a.longitude + (b.longitude - a.longitude) * t,
          });
          if (
            alongMeters > JOIN_METERS &&
            alongMeters < frame.lengthMeters - JOIN_METERS &&
            Math.abs(crossMeters) <= halfWidth
          )
            return { zoneName: zone.zoneName, segmentNumber: i + 1 };
        }
      }
    }
  }
  return null;
}

export const overlapHint = (o: StretchOverlap) =>
  `Đoạn này đè lên đoạn ${o.segmentNumber} của khu ${o.zoneName}. Chọn đoạn đường khác.`;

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
  // A zone with a centre line of its own keeps every stretch inside that one square.
  if (zone.areaAxis) return { axes: [zone.areaAxis], halfWidth: halfWidthOf(zone) };
  const segments = zone.streetSegments ?? [];
  if (segments.every((s) => s.segmentId === redrawnSegmentId)) return null;
  return { axes: segments.map((s) => s.axis), halfWidth: halfWidthOf(zone) };
}

/** Said when a line is not inside the square of the zone it would be added to. */
export const outsideSquareHint = (zone: WardZone) =>
  `Đoạn phải nằm trọn trong hình chữ nhật của khu ${zone.zoneName}.`;

/** Whether a picked line lies inside the zone's own square (always true for a zone without one). */
export function insideOwnSquare(zone: WardZone, path: readonly MapPoint[]): boolean {
  if (!zone.areaAxis) return true;
  return path.slice(1).every((end, i) => stretchInsideZone(zone, path[i]!, end));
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
