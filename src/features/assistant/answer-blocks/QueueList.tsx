import { useState } from 'react';
import { m } from 'motion/react';
import { PiCaretRight } from 'react-icons/pi';
import type { AssistantAction, AssistantCard } from '../types';
import { actionFor } from './card-utils';

const MAX_ROWS = 5;
/** Deadline or time fields, in the order a person scanning a queue cares about. */
const TIME_LABELS = ['Hạn xử lý', 'Hạn nộp', 'Hạn thanh toán', 'Hạn', 'Quá hạn', 'Ngày ghi nhận', 'Gửi lúc', 'Thời điểm', 'Ngày'];
const STATUS_LABELS = new Set(['Trạng thái', 'Trạng thái ghi nhận', 'Mức độ']);
const shown = (value: string) => value !== 'Chưa ghi nhận';

function Row({
  card,
  action,
  index,
  ranked,
  onNavigate,
}: {
  card: AssistantCard;
  action?: AssistantAction;
  index: number;
  /** In a ranked list the row shows its place; the list itself (an <ol>) carries it for screen readers. */
  ranked: boolean;
  onNavigate: (route: string) => void;
}) {
  const time = TIME_LABELS.map((label) => card.fields.find((f) => f.label === label && shown(f.value))).find(Boolean);
  const meta = card.metric
    ? { value: [card.metric.value, card.metric.unit].filter(Boolean).join(' '), caption: card.metric.caption }
    : time
      ? { value: time.value, caption: time.label }
      : undefined;
  const plain = card.fields.filter(
    (f) => shown(f.value) && f !== time && !STATUS_LABELS.has(f.label) && f.value !== card.title,
  );
  const sub = card.subtitle ?? plain.slice(0, 2).map((f) => `${f.label}: ${f.value}`).join(' · ');
  const rest = card.subtitle ? plain : plain.slice(2);
  const tone = card.tone ?? 'info';
  const content = (
    <>
      <span className="sb-q-text">
        <strong>{card.title}</strong>
        {sub && <span className="sb-q-sub">{sub}</span>}
        {Boolean(card.badges?.length) && (
          <span className="sb-q-badges">
            {card.badges!.slice(0, 2).map((b, i) => (
              <span key={b} className={`sb-pill${i === 0 ? ` tone-${tone}` : ''}`}>
                {b}
              </span>
            ))}
          </span>
        )}
      </span>
      {meta && (
        <span className="sb-q-meta">
          <b>{meta.value}</b>
          {meta.caption && <small>{meta.caption}</small>}
        </span>
      )}
    </>
  );
  return (
    <m.li
      className={`sb-q tone-${tone}${ranked && index === 0 ? ' is-first' : ''}`}
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.2, delay: index * 0.04 }}
    >
      {ranked && (
        <span className="sb-q-rank" aria-hidden="true">
          {index + 1}
        </span>
      )}
      {action ? (
        <button type="button" className="sb-q-main is-link" onClick={() => onNavigate(action.route)}>
          {content}
          <span className="sr-only">{action.label}</span>
          <PiCaretRight className="sb-q-go" aria-hidden="true" />
        </button>
      ) : (
        <div className="sb-q-main">{content}</div>
      )}
      {Boolean(card.reasons?.length) && (
        <ul className="sb-q-reasons" aria-label="Lý do">
          {card.reasons!.slice(0, 3).map((r) => (
            <li key={r}>{r}</li>
          ))}
        </ul>
      )}
      {rest.length > 0 && (
        <details className="sb-q-more">
          <summary>Chi tiết</summary>
          <dl>
            {rest.map((f, i) => (
              <div key={`${f.label}-${i}`}>
                <dt>{f.label}</dt>
                <dd>{f.value}</dd>
              </div>
            ))}
          </dl>
        </details>
      )}
    </m.li>
  );
}

/**
 * Work to look at: each row has a title, one line of context, a status pill and its deadline or figure.
 * `ranked` (layout "priority_list") numbers the rows because the server's order is the advice: the
 * first row is what to pay or handle first, and it is set apart.
 */
export function QueueList({
  cards,
  actions,
  onNavigate,
  ranked = false,
}: {
  cards: AssistantCard[];
  actions: AssistantAction[];
  onNavigate: (route: string) => void;
  ranked?: boolean;
}) {
  const [all, setAll] = useState(false);
  const rows = all ? cards : cards.slice(0, MAX_ROWS);
  const List = ranked ? 'ol' : 'ul';
  return (
    <section className="sb-queue" aria-label={ranked ? 'Thứ tự nên xử lý' : 'Danh sách việc'}>
      <List className={`sb-q-list${ranked ? ' is-ranked' : ''}`}>
        {rows.map((card, i) => (
          <Row
            key={`${card.title}-${i}`}
            card={card}
            action={actionFor(card, actions)}
            index={i}
            ranked={ranked}
            onNavigate={onNavigate}
          />
        ))}
      </List>
      {cards.length > MAX_ROWS && (
        <button type="button" className="sb-link" aria-expanded={all} onClick={() => setAll(!all)}>
          {all ? 'Thu gọn danh sách' : `Xem tất cả (${cards.length})`}
        </button>
      )}
    </section>
  );
}
