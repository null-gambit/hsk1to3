/**
 * CatalogStore — Single Source of Truth in-memory index for HSK decks, lessons, and winddown audio.
 * Supports O(1) Map lookups and lazy-loading future HSK 4–6 decks without touching localStorage.
 */

import { isPlainObj } from './dom.js';
import { state } from './state.js';

export const RESOURCES = [
  { cat: 'official', tag: 'Chuẩn 3.0', name: 'Giáo trình New HSK (FLTRP)', url: 'https://hoc-ba.edu.vn/cam-nang-hsk-hskk/giao-trinh-new-hsk-3-0', desc: 'Bộ sách chính thống bản 2025, đã có bản tiếng Việt.' },
  { cat: 'official', tag: 'App CTI', name: 'HSK GO & HSK Mock', url: 'https://hskmock.com/en/blog/618.html', desc: 'Học HSK 1–3 trên điện thoại và thi thử chuẩn 3.0.' },
  { cat: 'official', tag: 'Từ vựng', name: 'Danh sách 300–500–1.000 từ', url: 'https://www.saymei.app/tools/hsk-vocabulary-list', desc: 'Tải CSV/PDF bản 2025 nhập thẳng vào Anki.' },
  { cat: 'github', tag: 'GitHub', name: 'Anki + Review Heatmap (5 thẻ/ngày)', url: 'https://github.com/thomashirtz/awesome-chinese-learning', desc: 'Cấu hình nhẹ cho người đi làm + giữ chuỗi trực quan.' },
  { cat: 'github', tag: 'GitHub', name: 'Zhongwen Pop-up Dictionary', url: 'https://github.com/thomashirtz/awesome-chinese-learning', desc: 'Hover tra từ trên web/Netflix, nhấn R lưu về Anki.' },
  { cat: 'github', tag: 'GitHub', name: 'Pleco & Podcast Addict', url: 'https://github.com/thomashirtz/awesome-chinese-learning', desc: 'Tra bộ thủ và hẹn giờ tắt audio trước khi ngủ.' }
];

const FALLBACK_LEVELS = {
  hsk1: { id: 'hsk1', title: 'HSK 1', vocab: '300 từ', readChars: '246 chữ đọc', writeChars: '0 viết tay', exam: '40 câu · ~40p', grammarTotal: 70, unitIds: ['h1_u1'] },
  hsk2: { id: 'hsk2', title: 'HSK 2', vocab: '500 từ', readChars: '371 chữ đọc', writeChars: '100 viết tay', exam: '60 câu · ~60p (Viết)', grammarTotal: 148, unitIds: ['h2_u1'] },
  hsk3: { id: 'hsk3', title: 'HSK 3', vocab: '1.000 từ', readChars: '655 chữ đọc', writeChars: '250 viết tay', exam: 'Viết 83p + Nói 15p', grammarTotal: 244, unitIds: ['h3_u1'] }
};

const catalog = {
  cardsList: [],
  cardById: new Map(),
  cardByHanzi: new Map(),
  loadedLevels: new Set(),
  pendingDeckLoads: new Map(),
  loadedLessonsLevels: new Set(),
  pendingLessonsLevelLoads: new Map(),
  lessonsDoc: null,
  winddownDoc: null
};

function getEmbeddedData() {
  if (typeof window !== 'undefined' && window.__HSK_EMBEDDED_DATA__) {
    return window.__HSK_EMBEDDED_DATA__;
  }
  return null;
}

export function resetCatalogForTests() {
  catalog.cardsList = [];
  catalog.cardById.clear();
  catalog.cardByHanzi.clear();
  catalog.loadedLevels.clear();
  catalog.pendingDeckLoads.clear();
  catalog.loadedLessonsLevels.clear();
  catalog.pendingLessonsLevelLoads.clear();
  catalog.lessonsDoc = null;
  catalog.winddownDoc = null;
}

export function ingestDeckCards(cards, defaultLevel = 'hsk1') {
  if (!Array.isArray(cards)) return 0;
  let added = 0;
  for (const it of cards) {
    if (!it || !it.id || !it.hanzi) continue;
    const card = {
      id: String(it.id),
      level: String(it.level || defaultLevel),
      hanzi: String(it.hanzi),
      pinyin: String(it.pinyin || ''),
      meaning: String(it.meaning || ''),
      hanviet: String(it.hanviet || ''),
      example: String(it.example || '')
    };
    const existing = catalog.cardById.get(card.id);
    if (existing) {
      Object.assign(existing, card);
    } else {
      catalog.cardsList.push(card);
      catalog.cardById.set(card.id, card);
      added += 1;
    }
    if (!catalog.cardByHanzi.has(card.hanzi)) {
      catalog.cardByHanzi.set(card.hanzi, card);
    }
  }
  return added;
}

export function setLessonsCatalog(doc) {
  if (!doc) return;
  // Accept either a slim `lessons-index.json` (aliased doc.lessons) or a full
  // legacy `lessons.json` doc carrying everything inline. We normalise to a
  // unified `lessonsDoc` that downstream getters can query uniformly.
  if (isPlainObj(doc.lessons)) {
    catalog.lessonsDoc = doc;
    return;
  }
  if (doc && isPlainObj(doc.levels)) {
    catalog.lessonsDoc = doc;
    return;
  }
}

function mergeLessonsForLevel(level, levelDoc) {
  if (!levelDoc || !isPlainObj(levelDoc.lessons)) return false;
  if (!catalog.lessonsDoc || !isPlainObj(catalog.lessonsDoc.lessons)) {
    // Defensive: callers should have loaded the slim index first. If they
    // somehow call this earlier, we still install the level slice so the
    // feature views can render that level's content.
    catalog.lessonsDoc = catalog.lessonsDoc || { lessons: {}, levels: levelDoc.levels || {} };
  }
  for (const [uid, lesson] of Object.entries(levelDoc.lessons)) {
    catalog.lessonsDoc.lessons[uid] = lesson;
  }
  catalog.loadedLessonsLevels.add(level);
  return true;
}

export async function loadLessonsForLevel(level) {
  if (!level || catalog.loadedLessonsLevels.has(level)) return true;
  if (catalog.pendingLessonsLevelLoads.has(level)) return catalog.pendingLessonsLevelLoads.get(level);
  const task = (async () => {
    try {
      const embedded = getEmbeddedData();
      if (embedded && embedded.lessonsPerLevel && embedded.lessonsPerLevel[level]) {
        return mergeLessonsForLevel(level, embedded.lessonsPerLevel[level]);
      }
      if (typeof fetch !== 'function') return false;
      const res = await fetch(`data/lessons-${level}.json`, { cache: 'force-cache' });
      if (!res.ok) return false;
      const data = await res.json();
      return mergeLessonsForLevel(level, data);
    } catch (e) {
      return false;
    }
  })().finally(() => {
    catalog.pendingLessonsLevelLoads.delete(level);
  });
  catalog.pendingLessonsLevelLoads.set(level, task);
  return task;
}

export async function loadLevelDeck(level) {
  if (!level || catalog.loadedLevels.has(level)) {
    // Even if the deck is already in memory, ensure the matching per-level
    // lessons file is also hydrated — loadLevelDeck is the one place where the
    // app decides "I now need HSK N content" so we keep the deck/lesson files
    // in lock-step regardless of which call site arrives first.
    if (level && !catalog.loadedLessonsLevels.has(level)) {
      await loadLessonsForLevel(level);
    }
    return true;
  }
  if (catalog.pendingDeckLoads.has(level)) {
    const pendingDeck = catalog.pendingDeckLoads.get(level);
    // Mirror a parallel lessons file load so callers that await this deck load
    // also get the lessons hydrated by the time it resolves.
    if (level && !catalog.loadedLessonsLevels.has(level) && !catalog.pendingLessonsLevelLoads.has(level)) {
      await Promise.all([pendingDeck, loadLessonsForLevel(level)]);
    } else {
      await pendingDeck;
    }
    return true;
  }

  // Kick off deck + per-level lessons in parallel — both must succeed for the
  // Stage Input / Stage Output views of this level to be fully functional.
  const deckTask = (async () => {
    try {
      const embedded = getEmbeddedData();
      if (embedded && embedded.decks && embedded.decks[level]) {
        ingestDeckCards(embedded.decks[level].cards, level);
        catalog.loadedLevels.add(level);
        return true;
      }
      if (typeof fetch !== 'function') return false;
      const res = await fetch(`data/deck-${level}.json`, { cache: 'force-cache' });
      if (!res.ok) return false;
      const data = await res.json();
      if (data && Array.isArray(data.cards)) {
        ingestDeckCards(data.cards, level);
        catalog.loadedLevels.add(level);
        return true;
      }
    } catch (e) {}
    return false;
  })().finally(() => {
    catalog.pendingDeckLoads.delete(level);
  });

  catalog.pendingDeckLoads.set(level, deckTask);

  // Load the per-level lessons file alongside; failures fall back to the slim
  // index entry already in `catalog.lessonsDoc.lessons[uid]`.
  const lessonsTask = (catalog.pendingLessonsLevelLoads.has(level)
    ? catalog.pendingLessonsLevelLoads.get(level)
    : loadLessonsForLevel(level).catch(() => false));

  const [deckOk] = await Promise.all([deckTask, lessonsTask]);
  return deckOk;
}

export async function loadLessonsCatalog() {
  const embedded = getEmbeddedData();
  if (embedded && embedded.lessons) {
    setLessonsCatalog(embedded.lessons);
    return true;
  }
  if (typeof fetch !== 'function') return false;
  // Prefer the slim runtime index (P1.3). Fall back to the legacy monolith
  // if the index is missing so existing installs keep booting during rollout.
  try {
    const res = await fetch('data/lessons-index.json', { cache: 'force-cache' });
    if (res && res.ok) {
      setLessonsCatalog(await res.json());
      return true;
    }
  } catch (e) {}
  try {
    const res = await fetch('data/lessons.json', { cache: 'force-cache' });
    if (res && res.ok) {
      setLessonsCatalog(await res.json());
      return true;
    }
  } catch (e) {}
  return false;
}

export async function loadWinddownCatalog() {
  const embedded = getEmbeddedData();
  if (embedded && embedded.winddown) {
    setWinddownCatalog(embedded.winddown);
    return true;
  }
  if (typeof fetch !== 'function') return false;
  try {
    const res = await fetch('data/winddown.json', { cache: 'force-cache' });
    if (!res.ok) return false;
    const data = await res.json();
    setWinddownCatalog(data);
    return true;
  } catch (e) {
    return false;
  }
}

export async function initCatalog(initialLevels = null) {
  // Lazy-by-default: hydrate the slim lessons index, winddown, and only the
  // levels actually needed right now (activeLevel + any level with SRS history,
  // or all levels if booting directly into Flashcards 'all').
  await Promise.all([
    loadLessonsCatalog(),
    loadWinddownCatalog()
  ]);
  const available = getAvailableLevels();
  let levelsToLoad;
  if (Array.isArray(initialLevels)) {
    levelsToLoad = initialLevels;
  } else {
    const needed = new Set([state && state.activeLevel ? state.activeLevel : 'hsk1']);
    if (state && state.activeTab === 'flashcards' && state.flashcardLevel === 'all') {
      available.forEach(lv => needed.add(lv));
    } else if (state && isPlainObj(state.srs)) {
      for (const cid of Object.keys(state.srs)) {
        const m = cid.match(/^x([1-9])\d*$/);
        if (m) {
          const lv = `hsk${m[1]}`;
          if (available.includes(lv)) needed.add(lv);
        }
      }
    }
    levelsToLoad = Array.from(needed);
  }
  await Promise.all(levelsToLoad.map(lv => loadLevelDeck(lv)));
}

export async function loadAllAvailableDecks() {
  const missing = getAvailableLevels().filter(
    lv => !catalog.loadedLevels.has(lv) || !catalog.loadedLessonsLevels.has(lv)
  );
  if (missing.length === 0) return false;
  await Promise.all(missing.map(lv => loadLevelDeck(lv)));
  return true;
}

export function getCardById(cardId) {
  const base = catalog.cardById.get(cardId) || (Array.isArray(state.customCards) ? state.customCards.find(c => c.id === cardId) : null);
  if (!base) return null;
  const overrides = isPlainObj(state.exampleOverrides) ? state.exampleOverrides : {};
  return overrides[base.id] ? Object.assign({}, base, { example: overrides[base.id] }) : base;
}

export function getCardByHanzi(hanzi) {
  const base = catalog.cardByHanzi.get(hanzi) || (Array.isArray(state.customCards) ? state.customCards.find(c => c.hanzi === hanzi) : null);
  if (!base) return null;
  const overrides = isPlainObj(state.exampleOverrides) ? state.exampleOverrides : {};
  return overrides[base.id] ? Object.assign({}, base, { example: overrides[base.id] }) : base;
}

export function getAllCards() {
  const custom = Array.isArray(state.customCards) ? state.customCards : [];
  const overrides = isPlainObj(state.exampleOverrides) ? state.exampleOverrides : {};
  const hasOverrides = Object.keys(overrides).length > 0;
  const combined = custom.length ? catalog.cardsList.concat(custom) : catalog.cardsList;
  if (!hasOverrides) return combined;
  return combined.map(c => (overrides[c.id] ? Object.assign({}, c, { example: overrides[c.id] }) : c));
}

export function getAvailableLevels() {
  const levelsObj = catalog.lessonsDoc && isPlainObj(catalog.lessonsDoc.levels) ? catalog.lessonsDoc.levels : FALLBACK_LEVELS;
  return Object.keys(levelsObj);
}

export function getLevelMeta(level) {
  const levelsObj = catalog.lessonsDoc && isPlainObj(catalog.lessonsDoc.levels) ? catalog.lessonsDoc.levels : FALLBACK_LEVELS;
  return levelsObj[level] || levelsObj.hsk1 || FALLBACK_LEVELS.hsk1;
}

export function getGrammarTotals() {
  return (catalog.lessonsDoc && catalog.lessonsDoc.grammarTotals) || { hsk1: 70, hsk2: 148, hsk3: 244 };
}

export function getLessonById(unitId) {
  const lessons = catalog.lessonsDoc && catalog.lessonsDoc.lessons;
  return (lessons && lessons[unitId]) || null;
}

export function getLessonsMap() {
  return (catalog.lessonsDoc && catalog.lessonsDoc.lessons) || {};
}

export function getLessonVocabIds(lesson) {
  if (!lesson) return [];
  if (Array.isArray(lesson.vocabIds)) return lesson.vocabIds;
  if (Array.isArray(lesson.vocab)) {
    const ids = [];
    for (const v of lesson.vocab) {
      if (v && typeof v === 'object' && v.id) ids.push(v.id);
    }
    return ids;
  }
  return [];
}

export function getLessonVocabCount(lesson) {
  if (!lesson) return 0;
  if (Array.isArray(lesson.vocabIds)) return lesson.vocabIds.length;
  if (Array.isArray(lesson.vocab)) return lesson.vocab.length;
  if (Number.isInteger(lesson.vocabCount)) return lesson.vocabCount;
  return 0;
}

export function getLessonVocabCards(lesson) {
  if (!lesson) return [];
  return getLessonVocabIds(lesson)
    .map(id => getCardById(id))
    .filter(Boolean);
}

export function getUnitsForLevel(level) {
  const meta = getLevelMeta(level);
  const lessons = getLessonsMap();
  return (meta.unitIds || []).map((uid, idx) => {
    const l = lessons[uid] || {};
    return {
      id: uid,
      week: l.week || `Bài ${idx + 1}`,
      title: l.title || uid
    };
  });
}

export function getAllUnitsOrdered() {
  return getAvailableLevels().flatMap(lv => getUnitsForLevel(lv).map(u => ({ lv, u })));
}

export function getActiveUnitInfo() {
  const allUnits = getAllUnitsOrdered();
  const found = allUnits.find(x => x.u.id === state.activeLessonId);
  if (found) return { level: found.lv, unit: found.u };

  const units = getUnitsForLevel(state.activeLevel);
  const fallbackUnit = units.find(u => !state.completedUnits[u.id]) || units[0] || { id: 'h1_u1', week: 'Tuần 1', title: 'Bài mở đầu' };
  state.activeLessonId = fallbackUnit.id;
  return { level: state.activeLevel, unit: fallbackUnit };
}

export function getSpeakingTopics(level) {
  const map = (catalog.lessonsDoc && catalog.lessonsDoc.speakingTopics) || {};
  return map[level] || map.hsk1 || [{ title: 'Giới thiệu bản thân & công việc hằng ngày', hints: ['我', '工作', '公司', '白天'] }];
}

export function getScrambleSentences(level) {
  const map = (catalog.lessonsDoc && catalog.lessonsDoc.scrambleSentences) || {};
  return map[level] || map.hsk1 || [{ word: '工作', chunks: ['我', '白天', '在公司', '工作', '。'], vi: 'Ban ngày tôi làm việc ở công ty.' }];
}

export function getGrammarPatterns(level) {
  const map = (catalog.lessonsDoc && catalog.lessonsDoc.grammarPatterns) || {};
  return map[level] || [];
}

export function getWinddownPassages() {
  return (catalog.winddownDoc && Array.isArray(catalog.winddownDoc.passages)) ? catalog.winddownDoc.passages : [];
}
