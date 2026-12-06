/* HSK 3.0 Nightly Studio — Service Worker
 * Strategy:
 *  - precache app shell on install
 *  - cache-first for same-origin (HTML/CSS/JS/SVG/manifest)
 *  - stale-while-revalidate for cross-origin CDN (Tailwind/lucide/confetti) and Google Fonts
 *  - fallback to cached shell for navigation
 */
const VERSION = 'hsk30-v6';
const APP_SHELL = [
  'index.html',
  'hsk_3_nightly.html',
  'manifest.webmanifest',
  'icon.svg',
  'maskable-icon.svg',
  'apple-touch-icon.png',
  'data/hsk1-3.json',
  'data/lessons.json',
  'data/winddown.json'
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
        if (r && r.ok && !isRootOrIndex) {
          const copy = r.clone();
          caches.open(VERSION).then(cache => cache.put('hsk_3_nightly.html', copy));
        }
        return r;
      }).catch(() => caches.match('hsk_3_nightly.html'))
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
