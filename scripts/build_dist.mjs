#!/usr/bin/env node
/**
 * HSK 3.0 Nightly Studio — Clean Distribution & Portable Single-File Builder
 *
 * Usage:
 *   node scripts/build_dist.mjs                 # Builds clean dist/ + SHA-256 versioned sw.js
 *   node scripts/build_dist.mjs --single-file   # Also emits dist/hsk_nightly_portable.html for file://
 */

import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import esbuild from 'esbuild';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const DIST = path.join(ROOT, 'dist');
const buildSingleFile = process.argv.includes('--single-file');

const ROOT_ASSETS = [
  'index.html',
  'hsk_3_nightly.html',
  'manifest.webmanifest',
  'icon.svg',
  'maskable-icon.svg',
  'apple-touch-icon.png',
  '.nojekyll'
];

function ensureEmptyDir(dir) {
  const resolved = path.resolve(dir);
  if (resolved !== DIST) {
    throw new Error(`Refusing to clean unexpected directory: ${resolved}`);
  }
  if (fs.existsSync(resolved)) {
    fs.rmSync(resolved, { recursive: true, force: true });
  }
  fs.mkdirSync(resolved, { recursive: true });
}

function copyDirFiltered(srcDir, destDir, filterFn) {
  if (!fs.existsSync(srcDir)) return;
  fs.mkdirSync(destDir, { recursive: true });
  for (const entry of fs.readdirSync(srcDir, { withFileTypes: true })) {
    const srcPath = path.join(srcDir, entry.name);
    const destPath = path.join(destDir, entry.name);
    if (!filterFn(srcPath, entry)) continue;
    if (entry.isDirectory()) {
      copyDirFiltered(srcPath, destPath, filterFn);
    } else if (entry.isFile()) {
      fs.copyFileSync(srcPath, destPath);
    }
  }
}

function listFilesRelative(dir, base = dir) {
  const out = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      out.push(...listFilesRelative(full, base));
    } else if (entry.isFile()) {
      out.push(path.relative(base, full).split(path.sep).join('/'));
    }
  }
  return out.sort();
}

function bundleEsModules(entryAbsPath) {
  // esbuild replaces the hand-rolled Regex IIFE bundler. The previous script
  // concatenated every src/*.js into a single scope (`Identifier has already
  // been declared` waiting to bite the next dev who re-uses a top-level name);
  // esbuild minifies+tree-shakes into a safe IIFE in ~20ms.
  const result = esbuild.buildSync({
    entryPoints: [entryAbsPath],
    bundle: true,
    format: 'iife',
    platform: 'browser',
    target: 'es2020',
    minify: true,
    minifyIdentifiers: true,
    minifySyntax: true,
    minifyWhitespace: true,
    write: false,
    logLevel: 'silent',
    legalComments: 'none'
  });
  if (result.errors && result.errors.length) {
    throw new Error('esbuild bundle failed: ' + JSON.stringify(result.errors));
  }
  const out = result.outputFiles && result.outputFiles[0];
  if (!out || !out.text) {
    throw new Error('esbuild bundle produced no output');
  }
  return out.text;
}

function generatePortableHtml() {
  const indexHtml = fs.readFileSync(path.join(DIST, 'index.html'), 'utf8');
  const cssPath = path.join(DIST, 'assets', 'styles.css');
  const cssText = fs.existsSync(cssPath) ? fs.readFileSync(cssPath, 'utf8') : '';
  // Inline confetti.js too — without it, opening the portable HTML via file://
  // throws a 404 and the celebratory animation (and any code that touches
  // window.confetti) silently fails.
  const confettiPath = path.join(DIST, 'assets', 'confetti.js');
  const confettiText = fs.existsSync(confettiPath) ? fs.readFileSync(confettiPath, 'utf8').replace(/<\/script/gi, '<\\/script') : '';

  const dataDir = path.join(DIST, 'data');
  const decks = {};
  const lessonsPerLevel = {};
  for (const name of fs.readdirSync(dataDir).sort()) {
    let m;
    if ((m = name.match(/^deck-(hsk\d+)\.json$/))) {
      decks[m[1]] = JSON.parse(fs.readFileSync(path.join(dataDir, name), 'utf8'));
    } else if ((m = name.match(/^lessons-(hsk\d+)\.json$/))) {
      lessonsPerLevel[m[1]] = JSON.parse(fs.readFileSync(path.join(dataDir, name), 'utf8'));
    }
  }
  const lessons = JSON.parse(fs.readFileSync(path.join(dataDir, 'lessons-index.json'), 'utf8'));
  const winddown = JSON.parse(fs.readFileSync(path.join(dataDir, 'winddown.json'), 'utf8'));
  const embeddedJson = JSON.stringify({ decks, lessons, lessonsPerLevel, winddown }).replace(/<\//g, '<\\/');

  const bundledJs = bundleEsModules(path.join(DIST, 'src', 'app.js')).replace(/<\/script/gi, '<\\/script');

  let portable = indexHtml
    .replace(/<link\s+rel=["']stylesheet["']\s+href=["']assets\/styles\.css["']\s*\/?>/i, `<style>\n${cssText}\n</style>`)
    .replace(
      /<script\s+src=["']assets\/confetti\.js["']\s+defer\s*><\/script>/i,
      `<script>\n${confettiText}\n</script>`
    )
    .replace(
      /<script\s+type=["']module["']\s+src=["']src\/app\.js["']\s*><\/script>/i,
      `<script>window.__HSK_EMBEDDED_DATA__ = ${embeddedJson};</script>\n<script>\n${bundledJs}\n</script>`
    );

  const outPath = path.join(DIST, 'hsk_nightly_portable.html');
  fs.writeFileSync(outPath, portable, 'utf8');
  return outPath;
}

function main() {
  ensureEmptyDir(DIST);

  // 1. Copy root public files
  for (const rel of ROOT_ASSETS) {
    const src = path.join(ROOT, rel);
    if (fs.existsSync(src)) {
      fs.copyFileSync(src, path.join(DIST, rel));
    }
  }

  // 2. Copy compiled CSS assets
  copyDirFiltered(
    path.join(ROOT, 'assets'),
    path.join(DIST, 'assets'),
    (_p, entry) => !entry.name.startsWith('.') && !entry.name.endsWith('.bak')
  );

  // 3. Copy ES modules in src/ (excluding src/styles source CSS)
  copyDirFiltered(
    path.join(ROOT, 'src'),
    path.join(DIST, 'src'),
    (p, entry) => {
      if (entry.name.startsWith('.') || entry.name.endsWith('.bak')) return false;
      if (entry.isDirectory() && entry.name === 'styles') return false;
      return entry.isDirectory() || entry.name.endsWith('.js');
    }
  );

  // 4. Copy canonical JSON data files only — exclude the authoring master
  //    `lessons.json` (387 KB) because runtime serves the slim split files instead.
  copyDirFiltered(
    path.join(ROOT, 'data'),
    path.join(DIST, 'data'),
    (_p, entry) => {
      if (!entry.isFile()) return false;
      return /^(deck-hsk\d+|lessons-index|lessons-hsk\d+|winddown)\.json$/.test(entry.name);
    }
  );

  // 5. Compute content SHA-256 hash and write dist/sw.js with exact APP_SHELL & VERSION
  const distFiles = listFilesRelative(DIST).filter(f => f !== '.nojekyll');
  const hasher = crypto.createHash('sha256');
  for (const rel of distFiles) {
    hasher.update(rel + '\0');
    hasher.update(fs.readFileSync(path.join(DIST, rel)));
  }
  const shortHash = hasher.digest('hex').slice(0, 10);
  const versionStr = `hsk30-${shortHash}`;

  const swTemplate = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
  const shellJson = JSON.stringify(distFiles, null, 2);
  const distSw = swTemplate
    .replace(/const\s+VERSION\s*=\s*['"][^'"]+['"]\s*;/, `const VERSION = '${versionStr}';`)
    .replace(/const\s+APP_SHELL\s*=\s*\[[\s\S]*?\]\s*;/, `const APP_SHELL = ${shellJson};`);
  fs.writeFileSync(path.join(DIST, 'sw.js'), distSw, 'utf8');

  let portableInfo = '';
  if (buildSingleFile && fs.existsSync(path.join(DIST, 'src', 'app.js'))) {
    const out = generatePortableHtml();
    const kb = (fs.statSync(out).size / 1024).toFixed(1);
    portableInfo = ` + portable single-file (${kb} KB)`;
  }

  console.log(`Built dist/ cleanly: ${distFiles.length + 1} files, SW VERSION='${versionStr}'${portableInfo}`);
}

main();
