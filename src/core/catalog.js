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
  if (doc && isPlainObj(doc.lessons)) {
    catalog.lessonsDoc = doc;
  }
}

export function setWinddownCatalog(doc) {
  if (doc && Array.isArray(doc.passages)) {
    catalog.winddownDoc = doc;
  }
}

export async function loadLevelDeck(level) {
  if (!level || catalog.loadedLevels.has(level)) return true;
  if (catalog.pendingDeckLoads.has(level)) return catalog.pendingDeckLoads.get(level);

  const task = (async () => {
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

  catalog.pendingDeckLoads.set(level, task);
  return task;
}

export async function loadLessonsCatalog() {
  const embedded = getEmbeddedData();
  if (embedded && embedded.lessons) {
    setLessonsCatalog(embedded.lessons);
    return true;
  }
  if (typeof fetch !== 'function') return false;
  try {
    const res = await fetch('data/lessons.json', { cache: 'force-cache' });
    if (!res.ok) return false;
    const data = await res.json();
    setLessonsCatalog(data);
    return true;
  } catch (e) {
    return false;
  }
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

export async function initCatalog(initialLevels = ['hsk1', 'hsk2', 'hsk3']) {
  await Promise.all([
    loadLessonsCatalog(),
    loadWinddownCatalog(),
    ...initialLevels.map(lv => loadLevelDeck(lv))
  ]);
  const extraLevels = getAvailableLevels().filter(lv => !initialLevels.includes(lv));
  if (extraLevels.includes(state.activeLevel)) {
    await loadLevelDeck(state.activeLevel);
  }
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
  return (catalog.lessonsDoc && catalog.lessonsDoc.lessons && catalog.lessonsDoc.lessons[unitId]) || null;
}

export function getLessonsMap() {
  return (catalog.lessonsDoc && catalog.lessonsDoc.lessons) || {};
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
