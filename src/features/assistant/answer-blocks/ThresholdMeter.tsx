import type { AssistantCard, AssistantTone } from '../types';

const TONES = new Set<AssistantTone>(['good', 'warn', 'danger', 'info']);
const percent = (ratio: number) => `${(ratio * 100).toLocaleString('vi-VN', { maximumFractionDigits: 2 })}%`;

/**
 * A ratio against a limit, drawn as a thin bar (revenue against the tax threshold). Up to the limit the
 * bar is scaled to the limit; past it the whole bar is the value, a tick marks where the limit sits and
 * the part beyond it is hatched, so "over" reads without relying on colour. The figure itself stays in
 * the tile's text; this only shows how far along it is.
 */
export function ThresholdMeter({ meter }: { meter: NonNullable<AssistantCard['meter']> }) {
  const ratio = Number.isFinite(meter.ratio) ? Math.max(0, meter.ratio) : 0;
  const tone = TONES.has(meter.tone) ? meter.tone : 'info';
  const over = ratio > 1;
  // Where the limit sits on the bar, and how much of the bar the value fills (both in %).
  const limitAt = over ? 100 / ratio : 100;
  const filled = over ? 100 : ratio * 100;
  const spoken = `${percent(ratio)} ${meter.label.toLocaleLowerCase('vi-VN')}${over ? ', đã vượt' : ''}`;
  return (
    <span className={`sb-meter tone-${tone}${over ? ' is-over' : ''}`} role="img" aria-label={spoken}>
      <span className="sb-meter-track">
        <span className="sb-meter-fill" style={{ width: `${Math.min(filled, limitAt)}%` }} />
        {over && <span className="sb-meter-over" style={{ left: `${limitAt}%`, width: `${100 - limitAt}%` }} />}
        {over && <span className="sb-meter-tick" style={{ left: `${limitAt}%` }} />}
      </span>
      <span className="sb-meter-scale" aria-hidden="true">
        <span>0</span>
        <span className="sb-meter-limit" style={{ right: `${100 - limitAt}%` }}>
          {meter.label}
        </span>
      </span>
    </span>
  );
}
