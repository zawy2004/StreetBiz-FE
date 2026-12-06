import { useEffect, useRef, useState } from 'react';

import { Icon } from '@/components/common';

/**
 * A field's explanation, kept out of the way: a small "i" that shows the text when it is hovered,
 * focused or tapped. The text stays in the page (hidden), so a screen reader still reads it as the
 * description of the control it belongs to. The text opens under the start of the line it sits in,
 * so the caller's row must be `relative`: anchored to the icon it would run off the right edge.
 */
export function HelpTip({ text, id }: { text: string; id?: string }) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLSpanElement>(null);
  // A tap elsewhere closes it, on screens where the button never takes focus (so no blur) or hover.
  useEffect(() => {
    if (!open) return;
    const away = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener('pointerdown', away);
    return () => document.removeEventListener('pointerdown', away);
  }, [open]);
  return (
    <span
      ref={rootRef}
      className="inline-flex"
      onMouseEnter={() => setOpen(true)}
      onMouseLeave={() => setOpen(false)}
    >
      <button
        type="button"
        aria-label="Xem giải thích"
        aria-describedby={id}
        aria-expanded={open}
        // Open, never toggle: hovering has opened it already, and a tap would close it again.
        onClick={() => setOpen(true)}
        onFocus={() => setOpen(true)}
        onBlur={() => setOpen(false)}
        onKeyDown={(event) => {
          if (event.key === 'Escape') setOpen(false);
        }}
        className="flex h-6 w-6 items-center justify-center rounded-full text-muted transition-colors duration-150 hover:text-primary focus-visible:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30"
      >
        <Icon name="information-outline" size={17} color="currentColor" />
      </button>
      <span
        id={id}
        role="tooltip"
        className={`absolute left-0 top-full z-30 mt-1 w-[min(20rem,calc(100vw-3rem))] rounded-[12px] bg-card px-sm py-xs text-body-sm font-normal normal-case text-text shadow-card ring-1 ring-border ${
          open ? 'sb-pop visible' : 'invisible'
        }`}
      >
        {text}
      </span>
    </span>
  );
}

/**
 * A short line of the screen with its explanation in an "i": the form most paragraphs of
 * explanatory text take. The line is the row the tip anchors to, so it is `relative` here.
 */
export function HelpLine({
  label,
  text,
  className = 'text-body-sm text-muted',
}: {
  label: string;
  text: string;
  className?: string;
}) {
  return (
    <p className={`relative flex items-center gap-1 ${className}`}>
      {label}
      <HelpTip text={text} />
    </p>
  );
}
