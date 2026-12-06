import { PiX } from 'react-icons/pi';
import type { AssistantChip } from '../types';

/**
 * The filters the assistant read from the question ("Món nước · Nóng · Đang mở"). Removing one
 * asks again without it; older answers show the chips without the remove buttons.
 */
export function UnderstoodChips({
  chips,
  onAsk,
  disabled,
}: {
  chips: AssistantChip[];
  onAsk?: (question: string) => void;
  disabled?: boolean;
}) {
  if (!chips.length) return null;
  return (
    <div className="sb-understood" role="group" aria-label="Mình hiểu là">
      <span className="sb-understood-label" aria-hidden="true">
        Mình hiểu là
      </span>
      {chips.map((chip) => (
        <span key={chip.key} className="sb-understood-chip">
          {chip.label}
          {onAsk && (
            <button
              type="button"
              aria-label={`Bỏ "${chip.label}" rồi hỏi lại`}
              disabled={disabled}
              onClick={() => onAsk(chip.ask)}
            >
              <PiX aria-hidden="true" />
            </button>
          )}
        </span>
      ))}
    </div>
  );
}
