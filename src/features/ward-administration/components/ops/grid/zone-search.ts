import type { WardZone } from '../../../ward-config-api';
import { zoneMeta } from './placement';

export type ZoneChoice = { id: number | null; name: string; meta: string; code: string | null };

/** The zones as choices (with their day price and hours), after an "all zones" entry if asked. */
export function zoneChoices(zones: readonly WardZone[], allLabel?: string): ZoneChoice[] {
  return [
    ...(allLabel
      ? [{ id: null, name: allLabel, meta: `${zones.length} khu vực`, code: null }]
      : []),
    ...zones.map((z) => ({ id: z.zoneId, name: z.zoneName, meta: zoneMeta(z), code: z.zoneCode })),
  ];
}

/** Lower-case and without diacritics, so "hoang" finds "Hoàng Diệu". */
const fold = (text: string) =>
  text.normalize('NFD').replace(/\p{M}/gu, '').replace(/đ/gi, 'd').toLowerCase();

/** The zones that match what was typed: every word of it appears in the name, code or meta. */
export function matchZones(choices: readonly ZoneChoice[], query: string): ZoneChoice[] {
  const words = fold(query).split(/\s+/).filter(Boolean);
  if (words.length === 0) return [...choices];
  return choices.filter((c) => {
    const text = fold(`${c.name} ${c.code ?? ''} ${c.meta}`);
    return words.every((w) => text.includes(w));
  });
}
