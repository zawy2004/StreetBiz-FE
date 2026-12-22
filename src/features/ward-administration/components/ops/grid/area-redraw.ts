import type { MapPoint } from '../../SlotGridMap';
import type { WardSlot, WardZone, ZoneStreetAxis } from '../../../ward-config-api';
import { pointInsideZone, stretchInsideZone } from './zone-areas';

/** The two points drawn on the map as a zone's centre line. */
export function axisOfEnds(ends: readonly MapPoint[]): ZoneStreetAxis {
  return {
    startLatitude: ends[0]!.latitude,
    startLongitude: ends[0]!.longitude,
    endLatitude: ends[1]!.latitude,
    endLongitude: ends[1]!.longitude,
  };
}

/**
 * What a zone would leave outside if its centre line became `axis`: the stretches (by their number)
 * and the slots that stood inside its area as it is. The same rule the server holds the change to.
 */
export function leftOutsideArea(
  zone: WardZone,
  axis: ZoneStreetAxis,
  slots: readonly WardSlot[],
): { stretches: number[]; slots: string[] } {
  const redrawn: WardZone = { ...zone, areaAxis: axis };
  const stretches = (zone.streetSegments ?? [])
    .map((s, i) => ({ s, n: i + 1 }))
    .filter(
      ({ s }) =>
        !stretchInsideZone(
          redrawn,
          { latitude: s.axis.startLatitude, longitude: s.axis.startLongitude },
          { latitude: s.axis.endLatitude, longitude: s.axis.endLongitude },
        ),
    )
    .map(({ n }) => n);
  const left = slots
    .filter((s) => s.zoneId === zone.zoneId)
    .filter((s) => pointInsideZone(zone, s) && !pointInsideZone(redrawn, s))
    .map((s) => s.slotCode)
    .sort();
  return { stretches, slots: left };
}
