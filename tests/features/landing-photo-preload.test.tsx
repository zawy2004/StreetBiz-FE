import { readFileSync } from 'node:fs';

import { render } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/core/config/env', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/core/config/env')>();
  return { ...actual, env: { ...actual.env, apiBaseUrl: 'https://api.test/api' } };
});

const { StreetHero } = await import('@/features/landing/components/StreetHero');

function runThemeInit(path: string, apiBase: string) {
  document.documentElement.dataset.apiBase = apiBase;
  // Its own `window`: the script stops early when the page is framed, as the test page is.
  const win = { location: { pathname: path } } as Record<string, unknown>;
  win.top = win.self = win;
  new Function('window', readFileSync('public/theme-init.js', 'utf8'))(win);
  return document.head.querySelector('link[rel="preload"]');
}

describe('landing photo preload', () => {
  afterEach(() => {
    document.head.querySelectorAll('link[rel="preload"]').forEach((l) => l.remove());
  });

  it('asks for exactly the photo the page shows, so it is downloaded once', () => {
    const preload = runThemeInit('/', 'https://api.test/api');
    const { container } = render(
      <MemoryRouter>
        <StreetHero />
      </MemoryRouter>,
    );
    const photo = container.querySelector('img[srcset]');

    expect(photo).not.toBeNull();
    expect(preload?.getAttribute('imagesrcset')).toBe(photo?.getAttribute('srcset'));
    expect(preload?.getAttribute('imagesizes')).toBe(photo?.getAttribute('sizes'));
  });

  it('does nothing on other pages or without an API address', () => {
    expect(runThemeInit('/auth/sign-in', 'https://api.test/api')).toBeNull();
    expect(runThemeInit('/', '%VITE_API_BASE_URL%')).toBeNull();
  });
});
