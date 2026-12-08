import { useQuery } from '@tanstack/react-query';

import { formatVnd } from '@/components/common';
import { useAuthStore } from '@/store/auth-store';
import type { MapPoint } from '../../SlotGridMap';
import {
  distanceMeters,
  wardConfigApi,
  type PlacementIssue,
  type WardZone,
} from '../../../ward-config-api';

/** 'segment': pick a stretch of sidewalk, then spread slots on it or place them one by one. */
export type GridMode = 'segment' | 'feature';

export type GpsFix = MapPoint & { accuracy: number };

/** Metres beyond which a phone GPS fix is too loose to pin a 2 m slot on. */
export const GPS_ACCURACY_WARN_METERS = 15;

/** What the batch panel has measured between its two pins, for the tape label on the map. */
export type RulerInfo = { meters: number; slots: number | null; tooShort: boolean };

export const sizeValue = (text: string) => {
  const n = Number(text.replace(',', '.'));
  return Number.isFinite(n) && n > 0 && n <= 999.99 ? n : null;
};

export function hasBlock(issues: PlacementIssue[]) {
  return issues.some((i) => i.severity === 'BLOCK');
}

export function usePlacementCheck(
  zoneId: number,
  point: MapPoint | null,
  width: number | null,
  length: number | null,
  ignoreSlotId?: number,
  bearing?: number | null,
) {
  const userId = useAuthStore((state) => state.user?.id);
  return useQuery({
    queryKey: [
      'ward',
      userId,
      'placement',
      zoneId,
      point?.latitude,
      point?.longitude,
      width,
      length,
      ignoreSlotId,
      bearing,
    ],
    queryFn: () =>
      wardConfigApi.checkPlacement(
        {
          zoneId,
          latitude: point!.latitude,
          longitude: point!.longitude,
          widthMeters: width!,
          lengthMeters: length!,
          bearingDegrees: bearing,
        },
        ignoreSlotId,
      ),
    enabled: !!point && width != null && length != null,
  });
}

/**
 * The point of the stretch a→b nearest to p (local metres; fine over a street's length), so a
 * tap made while placing items one by one on a stretch lands on that stretch.
 */
export function snapToSegment(p: MapPoint, a: MapPoint, b: MapPoint): MapPoint {
  const kx = Math.cos((a.latitude * Math.PI) / 180);
  const bx = (b.longitude - a.longitude) * kx;
  const by = b.latitude - a.latitude;
  const px = (p.longitude - a.longitude) * kx;
  const py = p.latitude - a.latitude;
  const len2 = bx * bx + by * by;
  const t = len2 > 0 ? Math.min(1, Math.max(0, (px * bx + py * by) / len2)) : 0;
  return {
    latitude: Math.round((a.latitude + t * by) * 1e6) / 1e6,
    longitude: Math.round((a.longitude + (t * bx) / kx) * 1e6) / 1e6,
  };
}

/**
 * The point of a line of points (a street that bends, picked as several straight pieces) nearest
 * to p: snapToSegment on every piece, the closest one kept.
 */
export function snapToPath(p: MapPoint, path: readonly MapPoint[]): MapPoint {
  if (path.length < 2) return path[0] ?? p;
  let best: MapPoint | null = null;
  let bestMeters = Infinity;
  for (let i = 1; i < path.length; i++) {
    const on = snapToSegment(p, path[i - 1]!, path[i]!);
    const meters = distanceMeters(p, on);
    if (meters < bestMeters) {
      best = on;
      bestMeters = meters;
    }
  }
  return best!;
}

/** Segment length as the batch panel prints it: one decimal under 10 m, whole metres above. */
export function formatSegment(meters: number) {
  return meters < 10 ? meters.toFixed(1) : String(Math.round(meters));
}

/** The tape-measure label drawn halfway along the two batch pins. */
export function rulerText(ruler: RulerInfo) {
  const length = `${formatSegment(ruler.meters)} m`;
  if (ruler.tooShort) return `${length} · ngắn hơn 1 ô`;
  if (ruler.slots != null) return `${length} · khoảng ${ruler.slots} ô`;
  return length;
}

/** Ring colour around the officer's GPS fix: red once it is too loose to pin a slot on. */
export function accuracyColor(accuracy: number) {
  return accuracy > GPS_ACCURACY_WARN_METERS ? '#B42318' : '#1A73E8';
}

const hhmm = (time: string) => time.slice(0, 5);

/** "30.000 đ/ngày · 05:00–22:00" from the zone already loaded for the filter. */
export function zoneMeta(zone: WardZone) {
  const price =
    zone.priceDisplayUnit === 'MONTH' && zone.pricePerMonth != null
      ? `${formatVnd(zone.pricePerMonth)}/tháng`
      : `${formatVnd(zone.pricePerDay)}/ngày`;
  const hours =
    zone.availableFrom && zone.availableTo
      ? `${hhmm(zone.availableFrom)}–${hhmm(zone.availableTo)}${zone.isOvernight ? ' (qua đêm)' : ''}`
      : null;
  return hours ? `${price} · ${hours}` : price;
}

export function prefersReducedMotion() {
  return (
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
}
