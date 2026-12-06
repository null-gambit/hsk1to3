#!/usr/bin/env node
/**
 * HSK 3.0 Nightly Studio — Curriculum Splitter (P1.3).
 *
 * Reads the authoring master `data/lessons.json` (387 KB, 23 lessons carrying inline
 * vocab objects duplicated from decks) and emits:
 *
 *   - data/lessons-index.json  (~10 KB, no inline vocab/grammar/dialogue bodies —
 *     just enough metadata to render tab Lộ trình and the level switcher at boot).
 *   - data/lessons-hsk1.json / lessons-hsk2.json / lessons-hsk3.json
 *     (full lesson objects with `vocabIds: ["x11", ...]` references only — the
 *     decks remain the Single Source of Truth for card content).
 *
 * The authoring master is preserved for `validate_data.py` so the curriculum stays
 * auditable as a single document; only the runtime dist files are slimmed.
 *
 * Usage:  node scripts/split_lessons.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const DATA = path.join(ROOT, 'data');

const SRC = path.join(DATA, 'lessons.json');
if (!fs.existsSync(SRC)) {
  console.error('data/lessons.json (master) is missing — cannot split.');
  process.exit(1);
}

const doc = JSON.parse(fs.readFileSync(SRC, 'utf8'));
const lessons = doc.lessons || {};
const slimLessons = {};
const perLevelFiles = { hsk1: { schema: 4, level: 'hsk1', lessons: {} }, hsk2: { schema: 4, level: 'hsk2', lessons: {} }, hsk3: { schema: 4, level: 'hsk3', lessons: {} } };

for (const [uid, lesson] of Object.entries(lessons)) {
  if (!lesson || typeof lesson !== 'object') continue;
  const lv = lesson.level || (uid.startsWith('h1') ? 'hsk1' : uid.startsWith('h2') ? 'hsk2' : 'hsk3');
  const bucket = perLevelFiles[lv];
  if (!bucket) {
    console.warn(`[split_lessons] lesson ${uid} has unknown level ${lv} — skipped.`);
    continue;
  }

  const vocabArr = Array.isArray(lesson.vocab) ? lesson.vocab : [];
  const vocabularyIds = vocabArr.map(v => (v && typeof v === 'object' ? v.id : null)).filter(Boolean);

  // Full per-level lesson — embed vocabIds only, drop the heavy `vocab` array.
  const full = Object.assign({}, lesson);
  delete full.vocab;
  full.vocabIds = vocabularyIds;
  bucket.lessons[uid] = full;

  // Slim index entry — counts + grammar IDs + flags only (no nested bodies).
  const grammarIds = Array.isArray(lesson.grammar)
    ? lesson.grammar.map(g => (g && typeof g === 'object' ? g.id : null)).filter(Boolean)
    : [];
  const dialogueCount = Array.isArray(lesson.dialogue) ? lesson.dialogue.length : 0;
  const miniCheckCount = Array.isArray(lesson.miniCheck) ? lesson.miniCheck.length : 0;
  const hasRadicals = lesson.type === 'radicals' && Array.isArray(lesson.radicals) && !!lesson.radicals.length;
  const hasPhonetics = lesson.type === 'phonetics' && miniCheckCount > 0;
  slimLessons[uid] = {
    id: lesson.id || uid,
    level: lv,
    type: lesson.type || null,
    title: lesson.title || uid,
    week: lesson.week || null,
    vocabCount: vocabularyIds.length,
    grammarIds,
    hasDialogue: dialogueCount > 0,
    dialogueCount,
    hasPhonetics,
    miniCheckCount,
    hasRadicals
  };
}

const indexDoc = {
  schema: 4,
  name: doc.name || 'HSK 3.0 Nightly Studio — Lesson Index',
  grammarTotals: doc.grammarTotals || {},
  levels: doc.levels || {},
  speakingTopics: doc.speakingTopics || {},
  scrambleSentences: doc.scrambleSentences || {},
  grammarPatterns: doc.grammarPatterns || {},
  lessons: slimLessons
};

// Lesson bodies are authoring-only artefacts, so keep them pretty.
for (const [lv, body] of Object.entries(perLevelFiles)) {
  fs.writeFileSync(path.join(DATA, `lessons-${lv}.json`), JSON.stringify(body, null, 2) + '\n', 'utf8');
}
// The runtime index is served at every cold boot — minify for a <12 KB wire payload.
fs.writeFileSync(path.join(DATA, 'lessons-index.json'), JSON.stringify(indexDoc) + '\n', 'utf8');

for (const lv of Object.keys(perLevelFiles)) {
  const stats = fs.statSync(path.join(DATA, `lessons-${lv}.json`));
  console.log(`lessons-${lv}.json\t${(stats.size / 1024).toFixed(1)} KB\t${Object.keys(perLevelFiles[lv].lessons).length} lessons`);
}
const idxStats = fs.statSync(path.join(DATA, 'lessons-index.json'));
console.log(`lessons-index.json\t${(idxStats.size / 1024).toFixed(1)} KB\t${Object.keys(slimLessons).length} slim entries`);
console.log('Split complete.');
