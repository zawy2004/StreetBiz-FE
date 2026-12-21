import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, vi } from 'vitest';

import { MySlotsTabs } from '@/features/sidewalk-slots/components/MySlotsTabs';

const rect = (left: number, width: number) =>
  ({ left, width, right: left + width, top: 0, bottom: 44, height: 44, x: left, y: 0, toJSON: () => ({}) }) as DOMRect;

const nativeScrollIntoView = Element.prototype.scrollIntoView;
afterEach(() => {
  Element.prototype.scrollIntoView = nativeScrollIntoView;
  vi.restoreAllMocks();
});

it('keeps the current tab in view by scrolling only the tab strip, never the page around it', () => {
  // scrollIntoView scrolls every scrollable ancestor: on desktop it slid the whole app shell
  // sideways to centre "Đề xuất ô mới" (the page opened shifted by ~100 px).
  const scrollIntoView = vi.fn();
  Element.prototype.scrollIntoView = scrollIntoView;
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
    if (this.tagName === 'NAV') return rect(0, 300);
    if (this.getAttribute('aria-current') === 'page') return rect(400, 120);
    return rect(0, 0);
  });

  render(
    <MemoryRouter initialEntries={['/vendor/slots/slot-proposals/new']}>
      <MySlotsTabs />
    </MemoryRouter>,
  );

  expect(scrollIntoView).not.toHaveBeenCalled();
  // Tab centre 460, strip centre 150: the strip scrolls 310 px; nothing else moves.
  expect(screen.getByRole('navigation', { name: 'Ô thuê của tôi' }).scrollLeft).toBe(310);
});
