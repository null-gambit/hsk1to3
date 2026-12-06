/* HSK 3.0 Nightly Studio — Service Worker
 * Strategy:
 *  - precache app shell on install
 *  - cache-first for same-origin (HTML/CSS/JS/SVG/manifest)
 *  - stale-while-revalidate for cross-origin CDN (Tailwind/lucide/confetti) and Google Fonts
 *  - fallback to cached shell for navigation
 */
const VERSION = 'hsk30-dev';
const APP_SHELL = [
  'index.html',
  'hsk_3_nightly.html',
  'manifest.webmanifest',
  'icon.svg',
  'maskable-icon.svg',
  'apple-touch-icon.png',
  'assets/styles.css',
  'assets/confetti.js',
  'data/deck-hsk1.json',
  'data/deck-hsk2.json',
  'data/deck-hsk3.json',
  'data/lessons-index.json',
  'data/lessons-hsk1.json',
  'data/lessons-hsk2.json',
  'data/lessons-hsk3.json',
  'data/winddown.json',
  'src/app.js',
  'src/core/dom.js',
  'src/core/state.js',
  'src/core/catalog.js',
  'src/core/audio.js',
  'src/core/modal.js',
  'src/core/date.js',
  'src/core/icon.js',
  'src/domain/srs.js',
  'src/domain/streak.js',
  'src/domain/csv-backup.js',
  'src/domain/quiz-engine.js',
  'src/features/timer-view.js',
  'src/features/heatmap-view.js',
  'src/features/flashcards-view.js',
  'src/features/roadmap-view.js',
  'src/features/stage-input.js',
  'src/features/stage-output.js',
  'src/features/stage-winddown.js',
  'src/features/handwriting-canvas.js',
  'src/features/speaking-recorder.js',
  'src/features/quiz-modal.js',
  'src/features/settings-view.js'
];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(VERSION).then(c => c.addAll(APP_SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys().then(keys => Promise.all(keys.filter(k => k !== VERSION).map(k => caches.delete(k)))).then(() => self.clients.claim())
  );
});

function staleWhileRevalidate(req, cache) {
  return caches.open(cache).then(c => c.match(req).then(cached => {
    const fetchPromise = fetch(req).then(resp => {
      if (resp && (resp.ok || (resp.type === 'opaque' && resp.status === 0))) c.put(req, resp.clone());
      return resp;
    }).catch(() => cached);
    return cached || fetchPromise;
  }));
}

self.addEventListener('fetch', e => {
  const req = e.request;
  const url = new URL(req.url);

  if (req.method !== 'GET') return;

  if (req.mode === 'navigate') {
    const isRootOrIndex = url.pathname.endsWith('/') || url.pathname.endsWith('/index.html');
    e.respondWith(
      fetch(req).then(r => {
        // Cache any navigation response as the offline fallback for index.html.
        // Avoid storing redirect stubs (hsk_3_nightly.html) — they cause infinite loops offline.
        if (r && r.ok && isRootOrIndex) {
          const copy = r.clone();
          caches.open(VERSION).then(cache => cache.put('index.html', copy));
        }
        return r;
      }).catch(() => caches.match('index.html'))
    );
    return;
  }

  if (url.origin === self.location.origin) {
    e.respondWith(
      caches.match(req).then(cached => cached || fetch(req).then(r => {
        if (r && r.ok) {
          const respClone = r.clone();
          caches.open(VERSION).then(c => c.put(req, respClone));
        }
        return r;
      }).catch(() => cached))
    );
    return;
  }

  if (url.hostname === 'fonts.googleapis.com' || url.hostname === 'fonts.gstatic.com' ||
      url.hostname === 'cdn.tailwindcss.com' || url.hostname === 'cdn.jsdelivr.net' ||
      url.hostname === 'unpkg.com') {
    e.respondWith(staleWhileRevalidate(req, VERSION + '-cdn'));
    return;
  }
});
