import { useId, useRef, useState } from 'react';

import { Icon } from '@/components/common';
import { matchZones, type ZoneChoice } from './zone-search';

/**
 * The zone choice: a card that shows the zone chosen (name, price and hours, code). Pressing it
 * drops the whole list right under it, with a search box already focused that narrows the list as
 * a name or code is typed (diacritics ignored). The list scrolls, so the page stays the same
 * height however many zones there are.
 */
export function ZoneCombobox({
  label,
  choices,
  value,
  onChange,
  eyebrow,
}: {
  label: string;
  choices: readonly ZoneChoice[];
  value: number | null;
  onChange: (zoneId: number | null) => void;
  /** A small caption above the name, when no field label sits beside the card. */
  eyebrow?: string;
}) {
  const listId = useId();
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  const current = choices.find((c) => c.id === value) ?? choices[0]!;
  const matches = matchZones(choices, query);

  const show = () => {
    setQuery('');
    setActive(
      Math.max(
        0,
        choices.findIndex((c) => c.id === value),
      ),
    );
    setOpen(true);
  };
  const close = (refocus: boolean) => {
    setOpen(false);
    if (refocus) triggerRef.current?.focus();
  };
  const pick = (choice: ZoneChoice) => {
    close(true);
    if (choice.id !== value) onChange(choice.id);
  };

  return (
    <div
      ref={rootRef}
      className="relative w-full"
      // Focus leaving the card and its list (a click elsewhere, Tab) closes the list.
      onBlur={(event) => {
        if (!rootRef.current?.contains(event.relatedTarget as Node | null)) setOpen(false);
      }}
    >
      <button
        ref={triggerRef}
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={`${label}: ${current.name}`}
        onClick={() => (open ? close(false) : show())}
        onKeyDown={(event) => {
          if (event.key === 'ArrowDown' && !open) {
            event.preventDefault();
            show();
          }
        }}
        className={[
          'flex min-h-12 w-full items-center gap-sm rounded-[14px] border bg-card px-sm py-xs text-left transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30',
          open ? 'border-primary' : 'border-border hover:border-text/30',
        ].join(' ')}
      >
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] bg-tint-primary text-primary">
          <Icon name="magnify" size={18} color="currentColor" />
        </span>
        <span className="flex min-w-0 flex-1 flex-col">
          {eyebrow ? (
            <span className="text-[11px] font-semibold uppercase leading-4 tracking-[0.06em] text-muted">
              {eyebrow}
            </span>
          ) : null}
          <span className="truncate text-body-md font-semibold leading-snug text-text">
            {current.name}
          </span>
          <span className="truncate font-tabular text-body-xs text-muted">{current.meta}</span>
        </span>
        {current.code ? <CodeTag code={current.code} /> : null}
        <Icon
          name="chevron-down"
          size={18}
          color="currentColor"
          className={`shrink-0 text-muted transition-transform duration-150 ${open ? 'rotate-180' : ''}`}
        />
      </button>
      {open ? (
        <div className="sb-pop absolute left-0 right-0 top-full z-30 mt-1 overflow-hidden rounded-[14px] bg-card shadow-card ring-1 ring-border">
          <div className="relative border-b border-border p-xs">
            <Icon
              name="magnify"
              size={18}
              color="currentColor"
              className="pointer-events-none absolute left-[22px] top-[23px] text-muted"
            />
            <input
              role="combobox"
              aria-label={`Tìm ${label.toLowerCase()}`}
              aria-expanded
              aria-controls={listId}
              aria-autocomplete="list"
              aria-activedescendant={matches[active] ? `${listId}-${active}` : undefined}
              autoComplete="off"
              autoFocus
              value={query}
              placeholder="Gõ tên hoặc mã khu…"
              onChange={(event) => {
                setQuery(event.target.value);
                setActive(0);
              }}
              onKeyDown={(event) => {
                if (event.key === 'Escape') {
                  event.preventDefault();
                  close(true);
                } else if (event.key === 'ArrowDown') {
                  event.preventDefault();
                  setActive((a) => Math.min(a + 1, matches.length - 1));
                } else if (event.key === 'ArrowUp') {
                  event.preventDefault();
                  setActive((a) => Math.max(a - 1, 0));
                } else if (event.key === 'Enter' && matches[active]) {
                  event.preventDefault();
                  pick(matches[active]!);
                }
              }}
              className="h-11 w-full rounded-[10px] bg-bg pl-[38px] pr-sm text-body-md text-text placeholder:text-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30"
            />
          </div>
          <ul
            id={listId}
            role="listbox"
            aria-label={`Danh sách ${label.toLowerCase()}`}
            className="max-h-80 overflow-y-auto py-1"
          >
            {matches.length === 0 ? (
              <li className="px-sm py-xs text-body-md text-muted">Không có khu vực nào khớp.</li>
            ) : (
              matches.map((choice, i) => (
                <li
                  key={choice.id ?? 'all'}
                  id={`${listId}-${i}`}
                  role="option"
                  aria-selected={choice.id === value}
                  // mousedown, not click: the search box keeps focus, so the list stays open until the pick.
                  onMouseDown={(event) => {
                    event.preventDefault();
                    pick(choice);
                  }}
                  onMouseEnter={() => setActive(i)}
                  className={`flex cursor-pointer items-center gap-sm px-sm py-xs ${
                    i === active ? 'bg-tint-primary' : ''
                  }`}
                >
                  <span className="flex min-w-0 flex-1 flex-col">
                    <span
                      className={`truncate text-body-md font-semibold ${choice.id === value ? 'text-primary' : 'text-text'}`}
                    >
                      {choice.name}
                    </span>
                    <span className="font-tabular text-body-xs text-muted">{choice.meta}</span>
                  </span>
                  {choice.code ? <CodeTag code={choice.code} /> : null}
                  <span className="flex w-[18px] shrink-0 justify-center text-primary">
                    {choice.id === value ? (
                      <Icon name="check-circle" size={18} color="currentColor" />
                    ) : null}
                  </span>
                </li>
              ))
            )}
          </ul>
        </div>
      ) : null}
    </div>
  );
}

function CodeTag({ code }: { code: string }) {
  return (
    <span className="shrink-0 rounded-[6px] bg-bg px-1.5 py-0.5 font-tabular text-body-xs text-muted ring-1 ring-border">
      {code}
    </span>
  );
}
