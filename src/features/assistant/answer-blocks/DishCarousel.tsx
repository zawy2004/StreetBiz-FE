import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { PiCaretLeft, PiCaretRight, PiMapTrifold, PiPlus } from 'react-icons/pi';
import type { VendorResult } from '../AssistantVendorResults';
import type { AssistantAction, AssistantCard } from '../types';
import { actionFor } from './card-utils';
import { DishCard } from './DishCard';

const AssistantMiniMap = lazy(() => import('../AssistantMiniMap'));
const MAX_DISHES = 6;
const reducedMotion = () =>
  typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

/** A horizontal, snap-scrolling rail of dish cards; keyboard and screen-reader friendly. */
export function DishCarousel({
  cards,
  actions,
  onNavigate,
  onMore,
}: {
  cards: AssistantCard[];
  actions: AssistantAction[];
  onNavigate: (route: string) => void;
  /** Asks for other dishes (the server leaves out the ones already shown). */
  onMore?: () => void;
}) {
  const track = useRef<HTMLUListElement>(null);
  const [edge, setEdge] = useState({ start: true, end: true });
  const [showMap, setShowMap] = useState(false);
  const items = cards.slice(0, MAX_DISHES);
  const measure = useCallback(() => {
    const el = track.current;
    if (!el) return;
    setEdge({
      start: el.scrollLeft <= 4,
      end: el.scrollLeft + el.clientWidth >= el.scrollWidth - 4,
    });
  }, []);
  useEffect(measure, [measure, items.length, onMore]);
  const scroll = (direction: 1 | -1) => {
    const el = track.current;
    const step = (el?.querySelector<HTMLElement>('.sb-dc')?.offsetWidth ?? 232) + 12;
    el?.scrollBy?.({ left: direction * step, behavior: reducedMotion() ? 'auto' : 'smooth' });
  };
  // One pin per stall: several dishes of the same stall share its place.
  const pins = new Map<string, VendorResult>();
  items.forEach((card, i) => {
    if (!card.place) return;
    const route = actionFor(card, actions)?.route ?? `dish-${i}`;
    const existing = pins.get(route);
    if (existing) existing.dishes.push(card.title);
    else pins.set(route, { card: { ...card, title: card.subtitle ?? card.title }, route, dishes: [card.title] });
  });
  const focusDish = (route: string) => {
    const target = [...(track.current?.querySelectorAll<HTMLElement>('[data-route]') ?? [])].find(
      (el) => el.dataset.route === route,
    );
    target?.scrollIntoView?.({ behavior: reducedMotion() ? 'auto' : 'smooth', block: 'nearest', inline: 'center' });
    target?.focus({ preventScroll: true });
  };
  if (!items.length) return null;
  return (
    <section className="sb-dishes" aria-label="Món gợi ý">
      <div className="sb-dishes-frame">
        <button
          type="button"
          className="sb-dishes-nav is-prev"
          aria-label="Xem các món trước"
          disabled={edge.start}
          onClick={() => scroll(-1)}
        >
          <PiCaretLeft aria-hidden="true" />
        </button>
        <ul ref={track} role="list" className="sb-dishes-track" onScroll={measure}>
          {items.map((card, i) => (
            <DishCard
              key={card.ref ?? `${card.title}-${i}`}
              card={card}
              action={actionFor(card, actions)}
              index={i}
              onNavigate={onNavigate}
            />
          ))}
          {onMore && (
            <li role="listitem" className="sb-dc-more">
              <button type="button" onClick={onMore}>
                <span className="sb-dc-more-icon" aria-hidden="true">
                  <PiPlus />
                </span>
                <strong>Xem thêm món</strong>
                <small>Gợi ý món khác, bỏ qua các món trên</small>
              </button>
            </li>
          )}
        </ul>
        <button
          type="button"
          className="sb-dishes-nav is-next"
          aria-label="Xem các món tiếp theo"
          disabled={edge.end}
          onClick={() => scroll(1)}
        >
          <PiCaretRight aria-hidden="true" />
        </button>
      </div>
      {pins.size > 0 && (
        <div className="sb-dishes-foot">
          <button
            type="button"
            className="sb-link"
            aria-expanded={showMap}
            onClick={() => setShowMap(!showMap)}
          >
            <PiMapTrifold aria-hidden="true" /> {showMap ? 'Ẩn bản đồ' : 'Xem trên bản đồ'}
          </button>
        </div>
      )}
      {showMap && (
        <Suspense
          fallback={
            <div className="sb-mini-map is-loading" role="status">
              Đang tải bản đồ…
            </div>
          }
        >
          <AssistantMiniMap results={[...pins.values()]} onSelect={(route) => focusDish(route)} />
        </Suspense>
      )}
    </section>
  );
}
