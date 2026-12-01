import { copyText } from './copy-text';
import { Icon } from './Icon';

/**
 * A round icon button that copies one value (account number, transaction code, order code…).
 * `what` names the value in the label and the toast, lower case: "mã giao dịch".
 */
export function CopyButton({
  value,
  what,
  size = 'md',
}: {
  value: string;
  what: string;
  size?: 'sm' | 'md';
}) {
  const box = size === 'sm' ? 'h-8 w-8' : 'h-10 w-10';
  return (
    <button
      type="button"
      onClick={() => void copyText(value, what)}
      aria-label={`Sao chép ${what}`}
      title={`Sao chép ${what}`}
      className={`inline-flex ${box} shrink-0 items-center justify-center rounded-full text-muted transition-colors hover:bg-card hover:text-text focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary`}
    >
      <Icon name="content-copy" size={size === 'sm' ? 16 : 18} color="currentColor" />
    </button>
  );
}
