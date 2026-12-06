import { PiArrowRight, PiInfo, PiWarningCircle } from 'react-icons/pi';
import type { AssistantAction, AssistantCard } from '../types';
import { actionFor } from './card-utils';

/** A short warning or note that qualifies the results below it. */
export function NoticeBlock({
  card,
  actions,
  onNavigate,
}: {
  card: AssistantCard;
  actions: AssistantAction[];
  onNavigate: (route: string) => void;
}) {
  const tone = card.tone === 'warn' || card.tone === 'danger' ? card.tone : 'info';
  const Icon = tone === 'info' ? PiInfo : PiWarningCircle;
  const text = card.subtitle ?? card.fields.map((f) => f.value).filter((v) => v !== 'Chưa ghi nhận').slice(0, 2).join(' ');
  const action = actionFor(card, actions);
  return (
    <div role="note" className={`sb-notice tone-${tone}`}>
      <Icon className="sb-notice-icon" aria-hidden="true" />
      <div>
        <strong>{card.title}</strong>
        {text && <p>{text}</p>}
        {action && (
          <button type="button" className="sb-link" onClick={() => onNavigate(action.route)}>
            {action.label}
            <PiArrowRight aria-hidden="true" />
          </button>
        )}
      </div>
    </div>
  );
}
