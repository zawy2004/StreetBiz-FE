import type { MapPoint } from '../../SlotGridMap';
import { distanceMeters } from '../../../ward-config-api';

/**
 * Names for the ends of a zone's street ("Đoạn từ", "Đoạn đến"), read off the map: the nearest
 * intersection, street address and landmark at each end. Esri's geocoder, as the rest of the
 * app's address lookups (services/map); best-effort, a failed lookup is just left out.
 */

const ESRI_REVERSE =
  'https://geocode.arcgis.com/arcgis/rest/services/World/GeocodeServer/reverseGeocode';

/** The zone's segment_from / segment_to columns are NVARCHAR(150). */
const MAX_LENGTH = 150;

type Kind = 'intersection' | 'address' | 'landmark';

/** What to ask Esri for, and how far from the end a match may be to still name it. */
const LOOKUPS: { kind: Kind; featureType: string; maxMeters: number }[] = [
  { kind: 'intersection', featureType: 'StreetInt', maxMeters: 150 },
  { kind: 'address', featureType: 'PointAddress', maxMeters: 60 },
  { kind: 'landmark', featureType: 'POI', maxMeters: 60 },
];

const withoutStreetWord = (name: string) => name.trim().replace(/^Đường\s+/i, '');

/**
 * "Đường Bạch Đằng & Đường Lê Duẩn" -> "Nút giao Bạch Đằng – Lê Duẩn";
 * "12 Đường Bạch Đằng" -> "Số 12 Bạch Đằng"; a landmark keeps its name.
 */
export function endLabel(kind: Kind, text: string): string {
  const label =
    kind === 'intersection'
      ? `Nút giao ${text.split('&').map(withoutStreetWord).join(' – ')}`
      : kind === 'address'
        ? text.trim().replace(/^(\S*\d\S*)\s+(?:Đường\s+)?(.+)$/i, 'Số $1 $2')
        : text.trim();
  return label.slice(0, MAX_LENGTH);
}

type EsriReply = {
  address?: { Address?: string; PlaceName?: string };
  location?: { x?: number; y?: number };
};

/** The names found near one end, intersection first; none when nothing is close or the lookup fails. */
export async function namesNear(point: MapPoint, signal?: AbortSignal): Promise<string[]> {
  const found = await Promise.all(
    LOOKUPS.map(async ({ kind, featureType, maxMeters }) => {
      try {
        const url = `${ESRI_REVERSE}?location=${point.longitude},${point.latitude}&f=json&langCode=vi&featureTypes=${featureType}`;
        const response = await fetch(url, { signal });
        if (!response.ok) return null;
        const data = (await response.json()) as EsriReply;
        const text = kind === 'landmark' ? data.address?.PlaceName : data.address?.Address;
        const { x, y } = data.location ?? {};
        if (!text?.trim() || typeof x !== 'number' || typeof y !== 'number') return null;
        if (distanceMeters(point, { latitude: y, longitude: x }) > maxMeters) return null;
        return endLabel(kind, text);
      } catch {
        return null;
      }
    }),
  );
  return [...new Set(found.filter((name): name is string => !!name))];
}
