import { HelpTip } from '@/components/forms';

/** "What happens after this step", kept in an "i" beside the button instead of a paragraph. */
export function NextStepNote({ children }: { children: string }) {
  return (
    <p className="relative flex items-center gap-1 text-body-sm text-muted">
      Sau bước này
      <HelpTip text={children} />
    </p>
  );
}
