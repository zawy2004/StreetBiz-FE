import type { MapPoint } from '../../SlotGridMap';
import type { ZoneStreetAxis } from '../../../ward-config-api';

/**
 * The slot plan's frame: a zone's street centre line, start to end. Slots and features are
 * stored as plain coordinates; this turns them into "metres along the street" and "metres
 * across it" (positive = side A, on the left going start -> end) and back, so the plan and the
 * map always show the same points. Pure math, no React.
 */

const METERS_PER_DEGREE_LAT = 110_540;
const METERS_PER_DEGREE_LNG_AT_EQUATOR = 111_320;

/** Centre line to the kerb: half a two-lane street. */
export const CURB_OFFSET_METERS = 4;
/** A feature (tree, pole, hydrant) stands this far onto the sidewalk past the kerb. */
const FEATURE_INSET_METERS = 1;
/** Farther than this from the centre line, a point is another street's, not this plan's. */
export const OFF_STREET_METERS = 30;
/** A suggested axis runs this far past the outermost slots at each end. */
const SUGGESTED_OVERHANG_METERS = 3;
/** The shortest stretch the server saves. */
export const MIN_STRETCH_METERS = 10;
// A suggested stretch is a little longer: the server measures on the sphere, a hair shorter than
// this flat projection on an east-west street, and rounds the ends to 6 decimals.
const MIN_SUGGESTED_METERS = 12;

export type Side = 'A' | 'B';

export type AxisFrame = {
  lengthMeters: number;
  start: MapPoint;
  end: MapPoint;
  toPoint: (alongMeters: number, crossMeters: number) => MapPoint;
  locate: (point: MapPoint) => { alongMeters: number; crossMeters: number };
};

const round6 = (value: number) => Math.round(value * 1e6) / 1e6;

export function axisFrame(axis: ZoneStreetAxis): AxisFrame {
  const lat0 = axis.startLatitude;
  const lng0 = axis.startLongitude;
  const mPerLng = METERS_PER_DEGREE_LNG_AT_EQUATOR * Math.cos((lat0 * Math.PI) / 180);
  const toLocal = (p: MapPoint) => ({
    x: (p.longitude - lng0) * mPerLng,
    y: (p.latitude - lat0) * METERS_PER_DEGREE_LAT,
  });
  const endLocal = toLocal({ latitude: axis.endLatitude, longitude: axis.endLongitude });
  const lengthMeters = Math.hypot(endLocal.x, endLocal.y);
  const ux = lengthMeters ? endLocal.x / lengthMeters : 1;
  const uy = lengthMeters ? endLocal.y / lengthMeters : 0;

  return {
    lengthMeters,
    start: { latitude: axis.startLatitude, longitude: axis.startLongitude },
    end: { latitude: axis.endLatitude, longitude: axis.endLongitude },
    // Side A (positive cross) is the left normal (-uy, ux) of the start -> end direction.
    toPoint: (along, cross) => ({
      latitude: round6(lat0 + (along * uy + cross * ux) / METERS_PER_DEGREE_LAT),
      longitude: round6(lng0 + (along * ux - cross * uy) / mPerLng),
    }),
    locate: (point) => {
      const { x, y } = toLocal(point);
      return { alongMeters: x * ux + y * uy, crossMeters: -x * uy + y * ux };
    },
  };
}

export const sideOf = (crossMeters: number): Side => (crossMeters >= 0 ? 'A' : 'B');

/**
 * How far across the street a slot's centre sits: past the kerb by half its depth. `kerbMeters`
 * is where that side's row starts; the two-lane default is for a side with no slot to read it from.
 */
export function slotCross(side: Side, depthMeters: number, kerbMeters = CURB_OFFSET_METERS) {
  const offset = kerbMeters + depthMeters / 2;
  return side === 'A' ? offset : -offset;
}

export function featureCross(side: Side, kerbMeters = CURB_OFFSET_METERS) {
  const offset = kerbMeters + FEATURE_INSET_METERS;
  return side === 'A' ? offset : -offset;
}

/**
 * A centre line read from where the zone's slots stand (their principal axis), for a zone
 * whose officer has not drawn one: lets the plan show at once instead of asking first.
 * Null under two points -- one point has no direction.
 */
export function suggestAxis(points: readonly MapPoint[]): ZoneStreetAxis | null {
  if (points.length < 2) return null;
  const lat0 = points.reduce((s, p) => s + p.latitude, 0) / points.length;
  const lng0 = points.reduce((s, p) => s + p.longitude, 0) / points.length;
  const mPerLng = METERS_PER_DEGREE_LNG_AT_EQUATOR * Math.cos((lat0 * Math.PI) / 180);
  const local = points.map((p) => ({
    x: (p.longitude - lng0) * mPerLng,
    y: (p.latitude - lat0) * METERS_PER_DEGREE_LAT,
  }));
  let sxx = 0;
  let syy = 0;
  let sxy = 0;
  for (const { x, y } of local) {
    sxx += x * x;
    syy += y * y;
    sxy += x * y;
  }
  const theta = 0.5 * Math.atan2(2 * sxy, sxx - syy);
  let ux = Math.cos(theta);
  let uy = Math.sin(theta);
  // West -> east (south -> north on a north-south street), as street-geometry.ts orders it.
  if (ux < 0 || (ux === 0 && uy < 0)) {
    ux = -ux;
    uy = -uy;
  }
  const along = local.map(({ x, y }) => x * ux + y * uy);
  let from = Math.min(...along) - SUGGESTED_OVERHANG_METERS;
  let to = Math.max(...along) + SUGGESTED_OVERHANG_METERS;
  if (to - from < MIN_SUGGESTED_METERS) {
    const mid = (from + to) / 2;
    from = mid - MIN_SUGGESTED_METERS / 2;
    to = mid + MIN_SUGGESTED_METERS / 2;
  }
  const at = (t: number) => ({
    latitude: round6(lat0 + (t * uy) / METERS_PER_DEGREE_LAT),
    longitude: round6(lng0 + (t * ux) / mPerLng),
  });
  const start = at(from);
  const end = at(to);
  return {
    startLatitude: start.latitude,
    startLongitude: start.longitude,
    endLatitude: end.latitude,
    endLongitude: end.longitude,
  };
}

/**
 * A zone's area along one of its centre lines: the rectangle from start to end, `halfWidthMeters`
 * either side. The server places slots only inside it (outside_zone_area), so the map draws this.
 * Corners go round: start-left, end-left, end-right, start-right.
 */
export function zoneAreaPolygon(axis: ZoneStreetAxis, halfWidthMeters: number): MapPoint[] {
  const frame = axisFrame(axis);
  return [
    frame.toPoint(0, halfWidthMeters),
    frame.toPoint(frame.lengthMeters, halfWidthMeters),
    frame.toPoint(frame.lengthMeters, -halfWidthMeters),
    frame.toPoint(0, -halfWidthMeters),
  ];
}

/** The straight pieces of a picked line of points: each pair of neighbours. */
export const pathPieces = (path: readonly MapPoint[]): [MapPoint, MapPoint][] =>
  path.slice(1).map((end, i) => [path[i]!, end]);

export const axisFromPins = (start: MapPoint, end: MapPoint): ZoneStreetAxis => ({
  startLatitude: start.latitude,
  startLongitude: start.longitude,
  endLatitude: end.latitude,
  endLongitude: end.longitude,
});
