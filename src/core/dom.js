/**
 * Core DOM, formatting, theme, toast, and icon helpers.
 * Safe to import in Node.js unit tests (guards browser globals).
 *
 * Date helpers (`formatDateKey`, `getTodayKey`) now live in `core/date.js` and
 * are re-exported here so existing call-sites keep working without re-wiring.
 */

import { formatDateKey, getTodayKey } from './date.js';
import { refreshIcons as refreshLocalIcons } from './icon.js';

export { formatDateKey, getTodayKey };

let toastTimeout = null;

export function escapeHtml(str) {
  return String(str == null ? '' : str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function isPlainObj(v) {
  return Boolean(v && typeof v === 'object' && !Array.isArray(v));
}

export function showToast(msg) {
  if (typeof document === 'undefined') return;
  const el = document.getElementById('toast');
  if (!el) return;
  el.textContent = msg;
  el.classList.remove('opacity-0', '-translate-y-2');
  el.classList.add('opacity-100', 'translate-y-0');
  if (toastTimeout) clearTimeout(toastTimeout);
  toastTimeout = setTimeout(() => {
    el.classList.remove('opacity-100', 'translate-y-0');
    el.classList.add('opacity-0', '-translate-y-2');
  }, 2400);
}

export function refreshIcons(root) {
  // Locally bundling icons means no CDN dependency and no post-render DOM
  // scan from the lucide UMD library. We just walk the freshly-mutated
  // subtree once and hydrate any <i data-lucide="X"> placeholders.
  if (typeof document === 'undefined') return;
  refreshLocalIcons(root || document.body);
}

export function applyTheme(theme) {
  if (typeof document === 'undefined') return;
  const isDark = theme === 'dark';
  document.documentElement.classList.toggle('dark', isDark);
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute('content', isDark ? '#0E1110' : '#F4F1EA');
}

export function triggerConfetti(particleCount = 50, spread = 55) {
  if (typeof window === 'undefined') return;
  if (typeof window.confetti === 'function') {
    const reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (!reduce) {
      window.confetti({
        particleCount,
        spread,
        origin: { y: 0.7 },
        colors: ['#2E8B6E', '#D4A359', '#EAE6DF']
      });
    }
  }
}
