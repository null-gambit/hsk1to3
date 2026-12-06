/**
 * State Schema v3 Store, Safe Migration (v1/v2 -> v3), Pub/Sub & Debounced Persistence.
 * Static vocabulary cards live exclusively in CatalogStore (RAM + SW Cache), never in localStorage.
 */

import { isPlainObj } from './dom.js';
import { getTodayKey, getMonthKey, isValidMonthKey } from './date.js';

export const STORAGE_KEY = 'hsk30_nightly_studio_v1';
export const STATE_SCHEMA_VERSION = 3;

export const TIMER_MODES = {
  full60: [
    { id: 'srs_full', label: 'SRS', mins: 10, title: 'Quét thẻ SRS', desc: 'Ôn nhanh 15–25 thẻ cũ, đọc to thanh điệu.' },
    { id: 'input_full', label: 'Bài mới', mins: 20, title: 'Nạp bài mới', desc: 'Học 6–8 từ mới + 1 mẫu câu từ New HSK 3.0.' },
    { id: 'output_full', label: 'Thực hành', mins: 15, title: 'Thực hành đặt câu & nói', desc: 'Gõ 3 câu ứng dụng; từ HSK 2 viết 3–5 chữ.' },
    { id: 'winddown_full', label: 'Nghe nhẹ', mins: 15, title: 'Nghe thả lỏng', desc: 'Tắt màn hình sáng, nghe nhại trước khi ngủ.' }
  ],
  tired15: [
    { id: 'srs_tired', label: 'SRS nhanh', mins: 7, title: 'Quét SRS nhanh', desc: 'Ôn 10–15 thẻ cũ quan trọng, không nạp từ mới.' },
    { id: 'winddown_tired', label: 'Nghe chuỗi', mins: 8, title: 'Nghe giữ chuỗi', desc: 'Bật audio hẹn giờ tắt, nhẩm nhẹ rồi đi ngủ.' }
  ]
};

export const LEGACY_FLASHCARD_ID_MAP = {
  c1: 'x136', c2: 'x138', c3: 'x190', c4: 'x191', c5: 'x1198', c6: 'x131',
  c7: 'x2125', c8: 'x285', c9: 'x2165', c10: 'x2133', c11: 'x2127', c12: 'x264',
  c13: 'x3211', c14: 'x3210', c15: 'x3342', c16: 'x3374', c17: 'x369', c18: 'x3476'
};

const CANONICAL_CARD_ID_RE = /^x[1-9]\d*$/;
const VALID_LEVEL_RE = /^hsk[1-9]$/;

export function createDefaultState() {
  return {
    __version: STATE_SCHEMA_VERSION,
    theme: 'dark',
    activeTab: 'today',
    studyStage: 'input',
    timerMode: 'full60',
    currentBlockIndex: 0,
    secondsRemaining: 600,
    soundEnabled: true,
    checkedDates: {},
    todayTasks: {},
    todayTasksDate: '',
    completedUnits: {},
    activeLevel: 'hsk1',
    flashcardLevel: 'all',
    flashcardIndex: 0,
    flashcardFlipped: false,
    hidePinyin: false,
    cardRatings: {},
    srs: {},
    dailyNewLimit: 15,
    dailyNewCount: 0,
    dailyNewBonus: 0,
    dailyNewDate: '',
    customCards: [],
    exampleOverrides: {},
    freezesRemaining: 2,
    freezeQuotaMonth: '',
    xp: 0,
    activeLessonId: 'h1_u1',
    lessonGrammarDone: {},
    lessonProgress: {},
    dailySentences: {},
    speakingLogs: {},
    quizHistory: [],
    winddownPrefs: {
      source: 'today',
      rate: 0.85,
      repeat: 2,
      pauseMs: 2500
    }
  };
}

export const state = createDefaultState();

const subscribers = new Set();
let saveTimer = null;
let pendingSave = false;

function remapLegacyIdMap(recordObj) {
  if (!isPlainObj(recordObj)) return {};
  const out = Object.assign({}, recordObj);
  for (const oldId in LEGACY_FLASHCARD_ID_MAP) {
    if (oldId in out) {
      const targetId = LEGACY_FLASHCARD_ID_MAP[oldId];
      if (!(targetId in out)) {
        out[targetId] = out[oldId];
      }
      delete out[oldId];
    }
  }
  return out;
}

export function migrateStateToV3(rawInput) {
  const base = createDefaultState();
  const src = isPlainObj(rawInput) ? rawInput : {};
  const merged = Object.assign({}, base, src);

  // 1. Remap legacy c1..c18 IDs across SRS, ratings, and overrides
  merged.srs = remapLegacyIdMap(merged.srs);
  merged.cardRatings = remapLegacyIdMap(merged.cardRatings);
  merged.exampleOverrides = remapLegacyIdMap(merged.exampleOverrides);

  // 2. Rescue any non-canonical user-created cards from v1/v2 extraCards, drop 990 static cards
  const customList = Array.isArray(merged.customCards)
    ? merged.customCards.filter(c => isPlainObj(c) && c.id && c.hanzi)
    : [];
  const customIds = new Set(customList.map(c => c.id));

  if (Array.isArray(src.extraCards)) {
    for (const item of src.extraCards) {
      if (!isPlainObj(item) || !item.id || !item.hanzi) continue;
      const cid = String(item.id);
      if (CANONICAL_CARD_ID_RE.test(cid) || cid in LEGACY_FLASHCARD_ID_MAP) continue;
      if (!customIds.has(cid)) {
        customIds.add(cid);
        customList.push({
          id: cid,
          level: VALID_LEVEL_RE.test(item.level) ? item.level : 'hsk1',
          hanzi: String(item.hanzi),
          pinyin: String(item.pinyin || ''),
          meaning: String(item.meaning || ''),
          hanviet: String(item.hanviet || 'Từ tự nhập'),
          example: String(item.example || '')
        });
      }
    }
  }
  merged.customCards = customList;
  delete merged.extraCards;
  delete merged.__exportedAt;

  // 3. Defensive field validation & normalization
  if (merged.theme !== 'light' && merged.theme !== 'dark') merged.theme = 'dark';
  if (!['today', 'study', 'flashcards', 'roadmap'].includes(merged.activeTab)) merged.activeTab = 'today';
  if (!['input', 'output', 'winddown'].includes(merged.studyStage)) merged.studyStage = 'input';
  if (!VALID_LEVEL_RE.test(merged.activeLevel)) merged.activeLevel = 'hsk1';
  if (merged.flashcardLevel !== 'all' && !VALID_LEVEL_RE.test(merged.flashcardLevel)) merged.flashcardLevel = 'all';
  if (!['full60', 'tired15'].includes(merged.timerMode)) merged.timerMode = 'full60';

  const blocks = TIMER_MODES[merged.timerMode] || TIMER_MODES.full60;
  if (!Number.isInteger(merged.currentBlockIndex) || merged.currentBlockIndex < 0 || merged.currentBlockIndex >= blocks.length) {
    merged.currentBlockIndex = 0;
  }
  const defaultSec = (blocks[merged.currentBlockIndex].mins || 10) * 60;
  if (!Number.isFinite(merged.secondsRemaining) || merged.secondsRemaining <= 0 || merged.secondsRemaining > defaultSec) {
    merged.secondsRemaining = defaultSec;
  }

  merged.soundEnabled = Boolean(merged.soundEnabled);
  merged.hidePinyin = Boolean(merged.hidePinyin);
  merged.flashcardFlipped = Boolean(merged.flashcardFlipped);
  merged.flashcardIndex = Number.isInteger(merged.flashcardIndex) && merged.flashcardIndex >= 0 ? merged.flashcardIndex : 0;
  merged.xp = Number.isFinite(Number(merged.xp)) && Number(merged.xp) >= 0 ? Number(merged.xp) : 0;
  merged.freezesRemaining = Number.isInteger(merged.freezesRemaining) && merged.freezesRemaining >= 0 ? merged.freezesRemaining : 2;
  merged.freezeQuotaMonth = (typeof merged.freezeQuotaMonth === 'string' && isValidMonthKey(merged.freezeQuotaMonth))
    ? merged.freezeQuotaMonth
    : '';

  if (!merged.activeLessonId || typeof merged.activeLessonId !== 'string') merged.activeLessonId = 'h1_u1';
  if (!isPlainObj(merged.checkedDates)) merged.checkedDates = {};
  if (!isPlainObj(merged.todayTasks)) merged.todayTasks = {};
  if (typeof merged.todayTasksDate !== 'string') merged.todayTasksDate = '';
  if (!isPlainObj(merged.completedUnits)) merged.completedUnits = {};
  if (!isPlainObj(merged.lessonGrammarDone)) merged.lessonGrammarDone = {};
  if (!isPlainObj(merged.lessonProgress)) merged.lessonProgress = {};
  if (!isPlainObj(merged.dailySentences)) merged.dailySentences = {};
  if (!isPlainObj(merged.speakingLogs)) merged.speakingLogs = {};
  if (!Array.isArray(merged.quizHistory)) merged.quizHistory = [];
  merged.dailyNewLimit = Number.isFinite(Number(merged.dailyNewLimit)) && Number(merged.dailyNewLimit) > 0
    ? Math.min(200, Math.floor(Number(merged.dailyNewLimit)))
    : 15;
  merged.dailyNewCount = Number.isInteger(merged.dailyNewCount) && merged.dailyNewCount >= 0 ? merged.dailyNewCount : 0;
  merged.dailyNewBonus = Number.isInteger(merged.dailyNewBonus) && merged.dailyNewBonus >= 0 ? merged.dailyNewBonus : 0;
  merged.dailyNewDate = typeof merged.dailyNewDate === 'string' ? merged.dailyNewDate : '';

  const rawWp = isPlainObj(merged.winddownPrefs) ? merged.winddownPrefs : {};
  merged.winddownPrefs = {
    source: ['today', 'story', 'level', 'all'].includes(rawWp.source) ? rawWp.source : 'today',
    rate: [0.75, 0.85, 1].includes(Number(rawWp.rate)) ? Number(rawWp.rate) : 0.85,
    repeat: [1, 2, 3].includes(Number(rawWp.repeat)) ? Number(rawWp.repeat) : 2,
    pauseMs: Number.isFinite(Number(rawWp.pauseMs)) && Number(rawWp.pauseMs) >= 500 ? Number(rawWp.pauseMs) : 2500
  };

  merged.__version = STATE_SCHEMA_VERSION;
  return merged;
}

export function replaceStateData(nextObj) {
  const normalized = migrateStateToV3(nextObj);
  for (const k of Object.keys(state)) {
    if (!(k in normalized)) delete state[k];
  }
  Object.assign(state, normalized);
  return state;
}

function getStorage(customStorage) {
  if (customStorage) return customStorage;
  try {
    return typeof localStorage !== 'undefined' ? localStorage : null;
  } catch (e) {
    return null;
  }
}

export function flushSaveState(customStorage) {
  if (saveTimer) {
    clearTimeout(saveTimer);
    saveTimer = null;
  }
  pendingSave = false;
  const store = getStorage(customStorage);
  if (!store) return false;
  try {
    delete state.extraCards;
    state.__version = STATE_SCHEMA_VERSION;
    store.setItem(STORAGE_KEY, JSON.stringify(state));
    return true;
  } catch (e) {
    return false;
  }
}

export function saveState(customStorage) {
  if (customStorage) {
    flushSaveState(customStorage);
    return;
  }
  pendingSave = true;
  if (saveTimer) clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    flushSaveState();
  }, 150);
}

export const FREEZE_MONTHLY_QUOTA = 2;
export const TOPICS = Object.freeze({
  CHANGE: 'change',
  STATS: 'stats',
  SRS: 'srs',
  LESSON: 'lesson',
  ROADMAP: 'roadmap',
  THEME: 'theme',
  PINYIN: 'pinyin',
  TIMER: 'timer',
  FREEZE: 'freeze'
});

export function ensureTodayTasksFresh(today = getTodayKey()) {
  let changed = false;
  if (state.todayTasksDate !== today) {
    state.todayTasks = {};
    state.todayTasksDate = today;
    changed = true;
  }
  // Refill monthly freeze quota whenever the calendar month advances.
  // On first-ever boot (freezeQuotaMonth === ''), seed it to this month WITHOUT
  // altering any leftover freezesRemaining carried over from a prior install.
  const thisMonth = getMonthKey(today);
  if (state.freezeQuotaMonth !== thisMonth) {
    if (state.freezeQuotaMonth === '') {
      state.freezeQuotaMonth = thisMonth;
    } else {
      state.freezeQuotaMonth = thisMonth;
      state.freezesRemaining = FREEZE_MONTHLY_QUOTA;
    }
    changed = true;
  }
  // Reset the daily new-card consumption tracker whenever the calendar day rolls
  // over. The counter guards getTodaySessionQueue() to surface only N brand-new
  // cards per night so learners don't get a wall of 990 unfamiliar cards.
  if (state.dailyNewDate !== today) {
    state.dailyNewDate = today;
    state.dailyNewCount = 0;
    state.dailyNewBonus = 0;
    changed = true;
  }
  if (changed) saveState();
  return changed;
}

export function loadState(customStorage) {
  const store = getStorage(customStorage);
  let parsed = null;
  let needsImmediateRewrite = false;

  if (store) {
    try {
      const raw = store.getItem(STORAGE_KEY);
      if (raw) {
        parsed = JSON.parse(raw);
        if (!parsed || parsed.__version !== STATE_SCHEMA_VERSION || 'extraCards' in parsed) {
          needsImmediateRewrite = true;
        }
      }
      store.removeItem('hsk30_extra_pack_v2');
      store.removeItem('hsk30_extra_pack_v3');
    } catch (e) {}
  }

  replaceStateData(parsed || createDefaultState());
  ensureTodayTasksFresh();
  if (needsImmediateRewrite && store) {
    flushSaveState(store);
  }
  return state;
}

export function resetUserProgress() {
  state.checkedDates = {};
  state.todayTasks = {};
  state.todayTasksDate = getTodayKey();
  state.completedUnits = {};
  state.cardRatings = {};
  state.srs = {};
  state.customCards = [];
  state.exampleOverrides = {};
  state.freezesRemaining = FREEZE_MONTHLY_QUOTA;
  state.freezeQuotaMonth = getMonthKey(getTodayKey());
  state.xp = 0;
  state.activeLessonId = 'h1_u1';
  state.lessonGrammarDone = {};
  state.lessonProgress = {};
  state.dailySentences = {};
  state.speakingLogs = {};
  state.quizHistory = [];
  state.dailyNewDate = getTodayKey();
  state.dailyNewCount = 0;
  state.dailyNewBonus = 0;
  flushSaveState();
}

export function subscribeState(listener) {
  subscribers.add(listener);
  return () => subscribers.delete(listener);
}

export function notifyState(topic = 'change') {
  subscribers.forEach(fn => {
    try { fn(state, topic); } catch (e) {}
  });
}

export function bindStateLifecycle() {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;
  window.addEventListener('pagehide', () => {
    if (pendingSave) flushSaveState();
  });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && pendingSave) flushSaveState();
  });
}
