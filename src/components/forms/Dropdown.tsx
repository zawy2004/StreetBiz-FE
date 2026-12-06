import {
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
} from 'react';
import { createPortal } from 'react-dom';

import { Icon } from '@/components/common';

export type DropdownOption<T extends string> = { value: T; label: string };

type Props<T extends string> = {
  value: T;
  options: DropdownOption<T>[];
  onChange: (value: T) => void;
  /** Accessible name of the trigger and of the list. */
  ariaLabel: string;
  /** For a visible `<label htmlFor>`. */
  id?: string;
  /** Shown when the value matches no option. */
  placeholder?: string;
  /** Text on the trigger instead of the chosen option's label (a filter chip shows its name). */
  triggerLabel?: string;
  /** Icon or other content before the chosen label. */
  leading?: ReactNode;
  /** Shape and colours of the trigger: every caller keeps its own look (chip, field, pill). */
  triggerClassName: string;
  chevronClassName?: string;
  disabled?: boolean;
  invalid?: boolean;
  describedBy?: string;
  /** A search box above the list. On by default for long lists. */
  searchable?: boolean;
  searchPlaceholder?: string;
  /** The list may be wider than a narrow trigger. */
  menuMinWidth?: number;
};

/** Lists longer than this get a search box unless the caller says otherwise. */
const SEARCH_FROM = 12;
const GAP = 6;
const EDGE = 8;
const MAX_HEIGHT = 320;
/** Below this much room under the trigger, the list opens upward if there is more room there. */
const MIN_BELOW = 200;
const TYPEAHEAD_MS = 600;

/** Lower-case and without diacritics, so "hoa" finds "Hòa Vang" and "da" finds "Đà Nẵng". */
const fold = (text: string) =>
  text
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/đ/gi, 'd')
    .toLowerCase();

type Placement = {
  left: number;
  width: number;
  maxHeight: number;
  top?: number;
  bottom?: number;
};

function placeMenu(trigger: DOMRect, minWidth: number): Placement {
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const width = Math.min(Math.max(trigger.width, minWidth), vw - 2 * EDGE);
  const left = Math.min(Math.max(trigger.left, EDGE), vw - EDGE - width);
  const below = vh - trigger.bottom - GAP - EDGE;
  const above = trigger.top - GAP - EDGE;
  if (below >= MIN_BELOW || below >= above) {
    return { left, width, top: trigger.bottom + GAP, maxHeight: Math.min(MAX_HEIGHT, below) };
  }
  return { left, width, bottom: vh - trigger.top + GAP, maxHeight: Math.min(MAX_HEIGHT, above) };
}

/**
 * A select-only combobox drawn in the app's own style instead of the browser's option list
 * (which ignores the theme: white sheet, system font, blue highlight). The list is portalled
 * to the body, so a chip row that scrolls sideways or a card with hidden overflow cannot clip
 * it, and it opens upward near the bottom of the screen.
 *
 * Keyboard follows the WAI-ARIA select-only combobox: arrows, Home/End, PageUp/PageDown,
 * Enter or Space to choose, Escape to close, and typing jumps to the first label that starts
 * with the typed letters (without diacritics). Focus stays on the trigger; with a search box,
 * focus moves into the box and returns to the trigger once a choice is made.
 */
export function Dropdown<T extends string>({
  value,
  options,
  onChange,
  ariaLabel,
  id,
  placeholder,
  triggerLabel,
  leading,
  triggerClassName,
  chevronClassName,
  disabled,
  invalid,
  describedBy,
  searchable,
  searchPlaceholder = 'Tìm…',
  menuMinWidth = 200,
}: Props<T>) {
  const baseId = useId();
  const listId = `${baseId}-list`;
  const optionId = (index: number) => `${baseId}-opt-${index}`;
  const withSearch = searchable ?? options.length > SEARCH_FROM;

  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const typed = useRef({ text: '', at: 0 });

  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  const [placement, setPlacement] = useState<Placement | null>(null);

  const needle = fold(query.trim());
  const visible = needle ? options.filter((o) => fold(o.label).includes(needle)) : options;
  const selected = options.find((o) => o.value === value);

  const openMenu = (at: 'selected' | 'first' | 'last' = 'selected') => {
    if (disabled || options.length === 0) return;
    const current = options.findIndex((o) => o.value === value);
    setQuery('');
    setActive(
      at === 'first' ? 0 : at === 'last' ? options.length - 1 : Math.max(current, 0),
    );
    setOpen(true);
  };

  const close = (refocus: boolean) => {
    setOpen(false);
    setQuery('');
    typed.current.text = '';
    if (refocus) triggerRef.current?.focus();
  };

  const choose = (option: DropdownOption<T> | undefined) => {
    if (!option) return;
    close(true);
    if (option.value !== value) onChange(option.value);
  };

  // Place the list next to the trigger, and keep it there while the page or a parent scrolls.
  useLayoutEffect(() => {
    if (!open) return;
    const update = () => {
      const rect = triggerRef.current?.getBoundingClientRect();
      if (rect) setPlacement(placeMenu(rect, menuMinWidth));
    };
    update();
    window.addEventListener('resize', update);
    window.addEventListener('scroll', update, true);
    return () => {
      window.removeEventListener('resize', update);
      window.removeEventListener('scroll', update, true);
    };
  }, [open, menuMinWidth]);

  // A press anywhere outside the trigger and the list closes it, without moving focus.
  useEffect(() => {
    if (!open) return;
    const outside = (event: PointerEvent) => {
      const target = event.target as Node | null;
      if (triggerRef.current?.contains(target) || menuRef.current?.contains(target)) return;
      close(false);
    };
    document.addEventListener('pointerdown', outside);
    return () => document.removeEventListener('pointerdown', outside);
  }, [open]);

  // The list mounts once it has been placed, so the search box exists only from then on.
  const placed = placement !== null;
  useEffect(() => {
    if (open && placed && withSearch) searchRef.current?.focus();
  }, [open, placed, withSearch]);

  // Keep the highlighted option in view while moving with the keyboard.
  useEffect(() => {
    if (!open) return;
    document.getElementById(optionId(active))?.scrollIntoView?.({ block: 'nearest' });
    // optionId only depends on baseId, which never changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, active]);

  /** Jumps to the next label starting with what was typed in quick succession. */
  const typeAhead = (char: string) => {
    const now = Date.now();
    const text = now - typed.current.at > TYPEAHEAD_MS ? char : typed.current.text + char;
    typed.current = { text, at: now };
    const wanted = fold(text);
    const from = open ? active : Math.max(options.findIndex((o) => o.value === value), 0);
    // A single repeated letter cycles through the labels starting with it.
    const start = text.length === 1 ? from + 1 : from;
    for (let step = 0; step < options.length; step++) {
      const index = (start + step) % options.length;
      const option = options[index];
      if (option && fold(option.label).startsWith(wanted)) {
        if (!open) {
          setQuery('');
          setOpen(true);
        }
        setActive(index);
        return;
      }
    }
  };

  const onKeyDown = (event: KeyboardEvent<HTMLElement>, inSearch: boolean) => {
    const { key } = event;
    const printable = key.length === 1 && !event.ctrlKey && !event.metaKey && !event.altKey;

    if (!open) {
      if (key === 'ArrowDown' || key === 'ArrowUp' || key === 'Enter' || key === ' ') {
        event.preventDefault();
        openMenu(key === 'ArrowUp' ? 'last' : 'selected');
      } else if (key === 'Home' || key === 'End') {
        event.preventDefault();
        openMenu(key === 'Home' ? 'first' : 'last');
      } else if (printable && !withSearch) {
        typeAhead(key);
      }
      return;
    }

    const last = visible.length - 1;
    switch (key) {
      case 'ArrowDown':
        event.preventDefault();
        setActive((i) => Math.min(i + 1, last));
        return;
      case 'ArrowUp':
        event.preventDefault();
        if (event.altKey) choose(visible[active]);
        else setActive((i) => Math.max(i - 1, 0));
        return;
      case 'PageDown':
        event.preventDefault();
        setActive((i) => Math.min(i + 10, last));
        return;
      case 'PageUp':
        event.preventDefault();
        setActive((i) => Math.max(i - 10, 0));
        return;
      case 'Home':
      case 'End':
        if (inSearch) return; // move the caret in the search box
        event.preventDefault();
        setActive(key === 'Home' ? 0 : last);
        return;
      case 'Enter':
        event.preventDefault();
        choose(visible[active]);
        return;
      case 'Escape':
        // Only this list closes: a panel or dialog around it must not close too.
        event.preventDefault();
        event.stopPropagation();
        close(true);
        return;
      case 'Tab':
        close(false);
        return;
      default:
        if (key === ' ' && !inSearch) {
          event.preventDefault();
          choose(visible[active]);
        } else if (printable && !inSearch) {
          typeAhead(key);
        }
    }
  };

  const menu =
    open && placement
      ? createPortal(
          <div
            ref={menuRef}
            className="sb-pop fixed z-[75] flex flex-col overflow-hidden rounded-[16px] bg-card shadow-sheet ring-1 ring-border"
            style={{
              left: placement.left,
              width: placement.width,
              top: placement.top,
              bottom: placement.bottom,
              maxHeight: placement.maxHeight,
              animationDuration: '160ms',
            }}
          >
            {withSearch ? (
              <div
                className="relative shrink-0 border-b border-border p-1.5"
                // A press on the padding around the box must not blur it (that would close the list).
                onMouseDown={(event) => {
                  if (event.target !== searchRef.current) event.preventDefault();
                }}
              >
                <Icon
                  name="magnify"
                  size={18}
                  color="currentColor"
                  className="pointer-events-none absolute left-[18px] top-1/2 -translate-y-1/2 text-muted"
                />
                <input
                  ref={searchRef}
                  type="search"
                  role="searchbox"
                  aria-label={`Tìm trong ${ariaLabel.toLowerCase()}`}
                  aria-controls={listId}
                  aria-activedescendant={visible.length > 0 ? optionId(active) : undefined}
                  autoComplete="off"
                  value={query}
                  placeholder={searchPlaceholder}
                  onChange={(event) => {
                    setQuery(event.target.value);
                    setActive(0);
                  }}
                  onKeyDown={(event) => onKeyDown(event, true)}
                  onBlur={(event) => {
                    const next = event.relatedTarget as Node | null;
                    if (!menuRef.current?.contains(next) && next !== triggerRef.current) close(false);
                  }}
                  // 16px stops iOS Safari from zooming into the box.
                  className="h-10 w-full rounded-[10px] bg-sunken pl-9 pr-sm text-[16px] text-text outline-none placeholder:text-muted focus:ring-2 focus:ring-primary/40 md:text-body-md"
                />
              </div>
            ) : null}
            <ul
              id={listId}
              role="listbox"
              aria-label={ariaLabel}
              // Keep focus where it is (trigger or search box) when the list is pressed.
              onMouseDown={(event) => event.preventDefault()}
              className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-1"
            >
              {visible.length === 0 ? (
                <li className="px-sm py-xs text-body-md text-muted">Không có kết quả phù hợp.</li>
              ) : (
                visible.map((option, index) => {
                  const isSelected = option.value === value;
                  return (
                    <li
                      key={option.value}
                      id={optionId(index)}
                      role="option"
                      aria-selected={isSelected}
                      onPointerMove={() => setActive(index)}
                      onClick={() => choose(option)}
                      className={[
                        'flex min-h-11 cursor-pointer items-center gap-sm rounded-[10px] px-sm py-1.5 text-body-md transition-colors duration-100 md:min-h-10',
                        index === active ? 'bg-tint-primary' : '',
                        isSelected ? 'font-semibold text-primary' : 'text-text',
                      ].join(' ')}
                    >
                      <span className="min-w-0 flex-1">{option.label}</span>
                      {isSelected ? (
                        <Icon name="check" size={18} color="currentColor" className="shrink-0" />
                      ) : null}
                    </li>
                  );
                })
              )}
            </ul>
          </div>,
          document.body,
        )
      : null;

  return (
    <>
      <button
        ref={triggerRef}
        id={id}
        type="button"
        role="combobox"
        aria-label={ariaLabel}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? listId : undefined}
        aria-activedescendant={
          open && !withSearch && visible.length > 0 ? optionId(active) : undefined
        }
        aria-invalid={invalid || undefined}
        aria-describedby={describedBy}
        disabled={disabled}
        onClick={() => (open ? close(false) : openMenu())}
        onKeyDown={(event) => onKeyDown(event, false)}
        onBlur={(event) => {
          if (withSearch) return; // focus is moving into the search box
          if (!menuRef.current?.contains(event.relatedTarget as Node | null)) close(false);
        }}
        className={triggerClassName}
      >
        {leading}
        <span className="min-w-0 flex-1 truncate text-left">
          {triggerLabel ?? selected?.label ?? placeholder}
        </span>
        <Icon
          name="chevron-down"
          size={16}
          color="currentColor"
          className={`shrink-0 transition-transform duration-150 ${open ? 'rotate-180' : ''} ${
            chevronClassName ?? ''
          }`}
        />
      </button>
      {menu}
    </>
  );
}
