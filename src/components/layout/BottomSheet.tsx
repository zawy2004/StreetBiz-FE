import { ReactNode, useEffect, useId, useRef } from 'react';
import { createPortal } from 'react-dom';

type Props = {
  visible: boolean;
  onClose: () => void;
  children: ReactNode;
};

export function BottomSheet({ visible, onClose, children }: Props) {
  const sheetRef = useRef<HTMLDivElement>(null);
  const headingId = useId();
  // Callers pass a fresh onClose on every render: kept in a ref, so the effect below (which moves
  // focus into the sheet) runs when the sheet opens, not again after every keystroke in a field.
  const onCloseRef = useRef(onClose);
  useEffect(() => {
    onCloseRef.current = onClose;
  });
  useEffect(() => {
    if (!visible) return;
    const previous = document.activeElement as HTMLElement | null;
    const sheet = sheetRef.current;
    // The dialog takes its name from its own heading, so a screen reader says what it is for.
    const heading = sheet?.querySelector<HTMLElement>('h1, h2, h3');
    if (sheet && heading) {
      heading.id ||= headingId;
      sheet.setAttribute('aria-labelledby', heading.id);
    }
    const controls = () =>
      Array.from(
        sheet?.querySelectorAll<HTMLElement>(
          'button:not([disabled]), input:not([disabled]), textarea:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])',
        ) ?? [],
      );
    controls()[0]?.focus();
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onCloseRef.current();
        return;
      }
      if (event.key !== 'Tab') return;
      const items = controls();
      if (!items.length) return;
      const first = items[0]!;
      const last = items[items.length - 1]!;
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      previous?.focus();
    };
  }, [visible, headingId]);

  if (!visible) return null;

  return createPortal(
    <div className="fixed inset-0 z-50 flex flex-col justify-end lg:items-center lg:justify-center lg:p-lg">
      <button
        type="button"
        aria-label="Đóng"
        onClick={onClose}
        className="absolute inset-0 bg-[rgb(var(--scrim)/0.5)] backdrop-blur-[2px]"
      />
      <div
        ref={sheetRef}
        role="dialog"
        aria-modal="true"
        className="sb-pop cq relative flex max-h-[90vh] flex-col gap-md overflow-y-auto rounded-t-[28px] bg-card p-md pb-lg shadow-sheet ring-1 ring-border lg:w-full lg:max-w-[560px] lg:rounded-[28px] lg:p-lg"
      >
        <div className="mx-auto h-1 w-10 shrink-0 rounded-full bg-border lg:hidden" />
        {children}
      </div>
    </div>,
    document.body,
  );
}
