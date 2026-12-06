import { useState } from 'react';
import { m } from 'motion/react';
import { PiArrowRight } from 'react-icons/pi';
import type { AssistantAction, AssistantCard } from '../types';
import { actionFor, repeats } from './card-utils';
import { ThresholdMeter } from './ThresholdMeter';

const MAX_TILES = 4;

/** Figures to read at a glance: label, a large tabular value, a caption, and a tone on the left edge. */
export function StatGrid({
  cards,
  actions,
  onNavigate,
}: {
  cards: AssistantCard[];
  actions: AssistantAction[];
  onNavigate: (route: string) => void;
}) {
  const [all, setAll] = useState(false);
  const shown = all ? cards : cards.slice(0, MAX_TILES);
  return (
    <section className="sb-stats" aria-label="Số liệu">
      <div className="sb-stat-grid">
        {shown.map((card, i) => {
          const action = actionFor(card, actions);
          const caption =
            card.metric?.caption && !repeats(card.metric.caption, card.title) ? card.metric.caption : undefined;
          const body = (
            <>
              <span className="sb-stat-label">{card.title}</span>
              {card.metric ? (
                <span className="sb-stat-value">
                  <strong>{card.metric.value}</strong>
                  {card.metric.unit && <small>{card.metric.unit}</small>}
                </span>
              ) : (
                <span className="sb-stat-fields">
                  {card.fields.slice(0, 4).map((f, j) => (
                    <span key={`${f.label}-${j}`}>
                      <span>{f.label}</span>
                      <b>{f.value}</b>
                    </span>
                  ))}
                </span>
              )}
              {card.meter && <ThresholdMeter meter={card.meter} />}
              {caption && <span className="sb-stat-caption">{caption}</span>}
              {card.subtitle && card.subtitle !== caption && (
                <span className="sb-stat-caption is-muted">{card.subtitle}</span>
              )}
              {Boolean(card.badges?.length) && (
                <span className="sb-stat-badges">
                  {card.badges!.slice(0, 2).map((b) => (
                    <span key={b} className={`sb-pill tone-${card.tone ?? 'info'}`}>
                      {b}
                    </span>
                  ))}
                </span>
              )}
            </>
          );
          // A meter needs the width to read; a long figure ("1.066.660.000") steps down a size instead of breaking.
          const className = `sb-stat tone-${card.tone ?? 'info'}${card.meter ? ' has-meter' : ''}${
            (card.metric?.value.length ?? 0) >= 10 ? ' is-long' : ''
          }`;
          const motion = {
            initial: { opacity: 0, y: 6 },
            animate: { opacity: 1, y: 0 },
            transition: { duration: 0.2, delay: i * 0.04 },
          };
          return action ? (
            <m.button
              key={`${card.title}-${i}`}
              type="button"
              className={`${className} is-link`}
              onClick={() => onNavigate(action.route)}
              {...motion}
            >
              {body}
              <span className="sr-only">{action.label}</span>
              <PiArrowRight className="sb-stat-go" aria-hidden="true" />
            </m.button>
          ) : (
            <m.div key={`${card.title}-${i}`} className={className} {...motion}>
              {body}
            </m.div>
          );
        })}
      </div>
      {cards.length > MAX_TILES && (
        <button type="button" className="sb-link" aria-expanded={all} onClick={() => setAll(!all)}>
          {all ? 'Thu gọn số liệu' : `Xem thêm ${cards.length - MAX_TILES} số liệu`}
        </button>
      )}
    </section>
  );
}
