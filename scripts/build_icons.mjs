#!/usr/bin/env node
/**
 * Build `src/core/icon.js` — bundles the SVG path data of the ~39 lucide icons
 * actually used in the app into a single helper so it ships in-repo, renders
 * instantly (0ms, no DOM scan) and runs fully offline without a CDN fetch.
 *
 * Vendor attribution: lucide-static@0.460.0 (ISC) — see node_modules/lucide-static/LICENSE.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const ICON_DIR = path.join(ROOT, 'node_modules', 'lucide-static', 'dist', 'esm', 'icons');
const OUT = path.join(ROOT, 'src', 'core', 'icon.js');

const KEYS = fs.readFileSync(path.join(__dirname, 'icon_list.txt'), 'utf8')
  .split(/\r?\n/).map(s => s.trim()).filter(Boolean);

const lines = [];
lines.push('/**');
lines.push(' * Bundled inline icons (lucide-static@0.460.0 — ISC) so the PWA renders');
lines.push(' * icons instantly without a CDN round-trip. Each entry is the SVG inner-');
lines.push(' * HTML for one 24x24 icon (the wrapper attributes are added by iconify()');
lines.push(' * so the file stays terse and reusable). Replace data-lucide="X" tags');
lines.push(' * via refreshIcons() (this module) — equivalent to lucide.createIcons().');
lines.push(' */');
lines.push('');

// Map lucide@0.460 renames onto the new file names so legacy `data-lucide`
// keys (e.g. "check-circle-2") keep working against our vendored bundle.
const ALIASES = {
  'check-circle-2': 'circle-check-big'
};

const entries = [];
function innerOf(nameKey) {
  const filename = ALIASES[nameKey] || nameKey;
  const p = path.join(ICON_DIR, `${filename}.js`);
  if (!fs.existsSync(p)) { console.error('MISSING', nameKey, '→', filename); process.exit(1); }
  const src = fs.readFileSync(p, 'utf8');
  const m = src.match(/<svg[\s\S]*?<\/svg>/);
  if (!m) { console.error('No SVG for', nameKey); process.exit(1); }
  const body = m[0].replace(/\s+/g, ' ').trim();
  return body.replace(/^<svg[^>]*>/, '').replace(/<\/svg>$/, '').trim();
}

for (const key of KEYS) {
  entries.push(`  ${JSON.stringify(key)}: ${JSON.stringify(innerOf(key))}`);
  // Register the alias too so call-sites still using "check-circle-2" resolve.
  if (ALIASES[key]) {
    entries.push(`  ${JSON.stringify(ALIASES[key])}: ${JSON.stringify(innerOf(key))}`);
  }
}
lines.push(`export const ICONS = {`);
lines.push(entries.join(',\n'));
lines.push(`};`);
lines.push('');
lines.push('const ATTR_DEFAULTS = {');
lines.push('  xmlns: "http://www.w3.org/2000/svg",');
lines.push('  width: "24",');
lines.push('  height: "24",');
lines.push('  viewBox: "0 0 24 24",');
lines.push('  fill: "none",');
lines.push('  stroke: "currentColor",');
lines.push('  "stroke-width": "2",');
lines.push('  "stroke-linecap": "round",');
lines.push('  "stroke-linejoin": "round",');
lines.push('  "aria-hidden": "true",');
lines.push('  focusable: "false"');
lines.push('};');
lines.push('');
lines.push(`export function icon(name, className = '') {`);
lines.push("  const inner = ICONS[name] || ICONS.x;  // fallback: lucide x so missing icons are obvious");
lines.push('  const cls = className ? `class="lucide lucide-${name} ${className}"` : `class="lucide lucide-${name}"`;');
lines.push('  const attrs = Object.entries(ATTR_DEFAULTS).map(([k, v]) => `${k}="${v}"`).join(" ");');
lines.push('  return `<svg ${cls} ${attrs}>${inner}</svg>`;');
lines.push('}');
lines.push('');
lines.push(`export function refreshIcons(root = (typeof document !== "undefined" ? document.body : null)) {`);
lines.push('  if (!root || typeof root.querySelectorAll !== "function") return;');
lines.push('  // Replace each <i data-lucide="X"> placeholder with the matching <svg>');
lines.push('  // wholesale (matches lucide.createIcons() semantics): the wrapper <i> is');
lines.push('  // swapped out, so its class names live exactly once on the resulting');
lines.push('  // <svg> — never stacked. data-lucide disappears with the <i>, so a');
lines.push('  // subsequent refreshIcons() pass won\'t find it again.');
lines.push('  const nodes = Array.from(root.querySelectorAll("[data-lucide]"));');
lines.push('  for (const el of nodes) {');
lines.push('    const key = el.getAttribute("data-lucide");');
lines.push('    if (!key) continue;');
lines.push('    // Preserve user-defined width/height class (e.g. "w-4 h-4") and any other');
lines.push('    // class names already on the placeholder tag.');
lines.push('    const own = el.getAttribute("class") || "";');
lines.push('    el.outerHTML = icon(key, own);');
lines.push('  }');
lines.push('}');
lines.push('');
lines.push(`export default { icon, refreshIcons, ICONS };`);

fs.writeFileSync(OUT, lines.join('\n') + '\n', 'utf8');
console.log(`Generated ${OUT} with ${entries.length} icons (${(fs.statSync(OUT).size / 1024).toFixed(1)} KB).`);
