/* global window, document, localStorage, matchMedia, URL */
// Runs before first paint (a blocking script in <head>), as an external file so the
// Content-Security-Policy can forbid every inline script.
(function () {
  // Clickjacking fallback: the host sends X-Frame-Options/frame-ancestors, but if the page is ever
  // served without them and someone frames it, hide it and break out instead of letting the frame
  // overlay invisible buttons on top of it.
  if (window.top !== window.self) {
    document.documentElement.style.visibility = 'hidden';
    try {
      window.top.location.replace(window.self.location.href);
    } catch {
      // A sandboxed frame cannot navigate the top window: the page simply stays hidden.
    }
    return;
  }

  // Apply the saved theme before first paint so dark mode never flashes white.
  try {
    var saved = JSON.parse(localStorage.getItem('streetbiz-theme') || '{}');
    var mode = (saved.state && saved.state.mode) || 'system';
    var dark =
      mode === 'dark' || (mode === 'system' && matchMedia('(prefers-color-scheme: dark)').matches);
    if (dark) document.documentElement.classList.add('dark');
  } catch {
    // Storage blocked: keep the light theme.
  }

  // Landing page: start its large street photo now. Left to React, the request waits for the whole
  // app to load and then queues behind the fonts. Must match the <img> in StreetHero.tsx, or the
  // browser downloads two sizes (landing-photo-preload.test.tsx checks it).
  if (window.location.pathname === '/') {
    try {
      var origin = new URL(document.documentElement.dataset.apiBase).origin;
      var link = document.createElement('link');
      link.rel = 'preload';
      link.as = 'image';
      link.setAttribute(
        'imagesrcset',
        [960, 1440, 1672]
          .map(function (w) {
            return origin + '/static/hero/hanoi-street-' + w + '.webp ' + w + 'w';
          })
          .join(', '),
      );
      link.setAttribute('imagesizes', '(min-width: 1024px) 640px, (min-width: 640px) 100vw, 50vw');
      document.head.appendChild(link);
    } catch {
      // No API address in this build: the page loads the photo itself.
    }
  }
})();
