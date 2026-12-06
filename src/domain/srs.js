/**
 * SM-2 Spaced Repetition Domain Logic & Deck Filtering (src/domain/srs.js).
 * Pure/DOM-free module — directly testable with `node --test`.
 */

import { formatDateKey, getTodayKey } from '../core/date.js';
import { state } from '../core/state.js';
import { getAllCards, getLessonById, getLessonVocabIds } from '../core/catalog.js';

export function defaultSrs(todayKey = getTodayKey()) {
  return { interval: 0, ease: 2.5, reps: 0, dueDate: todayKey };
}

export function getSrs(cardId, srsMap = state.srs, todayKey = getTodayKey()) {
  return (srsMap && srsMap[cardId]) ? srsMap[cardId] : defaultSrs(todayKey);
}

export function computeNextSrs(prevRecord, rating, baseDate = new Date()) {
  const s = prevRecord || defaultSrs(formatDateKey(baseDate));
  let { interval, ease, reps } = s;

  if (rating === 'again') {
    reps = 0;
    interval = 0;
  } else if (rating === 'hard') {
    if (reps === 0 && interval === 0) {
      // Newly-seeded card: don't push it forward a day (which used to be
      // indistinguishable from "good"). Instead keep it due today so it
      // re-appears at the tail of the same session for re-study tonight.
      interval = 0;
    } else {
      interval = Math.max(1, Math.round(interval * 1.2));
    }
    ease = Math.max(1.3, Number((ease - 0.15).toFixed(4)));
    reps += 1;
  } else if (rating === 'good') {
    if (reps === 0) interval = 1;
    else if (reps === 1) interval = 3;
    else interval = Math.round(interval * ease);
    reps += 1;
  } else if (rating === 'easy') {
    if (reps === 0) interval = 4;
    else interval = Math.round(interval * ease * 1.3);
    ease = Number((ease + 0.15).toFixed(4));
    reps += 1;
  }

  const due = new Date(baseDate);
  due.setHours(0, 0, 0, 0);
  due.setDate(due.getDate() + interval);
  return {
    interval,
    ease,
    reps,
    dueDate: formatDateKey(due)
  };
}

export function applySrs(cardId, rating, baseDate = new Date()) {
  if (!state.srs) state.srs = {};
  const todayKey = formatDateKey(baseDate);
  const prevWasNew = !state.srs[cardId];
  const prev = getSrs(cardId, state.srs, todayKey);
  const next = computeNextSrs(prev, rating, baseDate);
  state.srs[cardId] = next;
  // Track brand-new card consumption so getSessionQueue can withhold further new
  // cards once dailyNewLimit is reached. A card is "new" until it has any
  // srs record at all; rating it (whatever the grade) converts it. We bump the
  // counter only on this transition, and only on first touch per day.
  if (state.dailyNewDate !== todayKey) {
    state.dailyNewDate = todayKey;
    state.dailyNewCount = 0;
    state.dailyNewBonus = 0;
  }
  if (prevWasNew) state.dailyNewCount = (state.dailyNewCount || 0) + 1;
  return next;
}

export function countDueToday(levelFilter = 'all', cards = getAllCards(), srsMap = state.srs, today = getTodayKey()) {
  const lv = levelFilter || 'all';
  return cards.reduce((n, c) => {
    if (lv !== 'all' && c.level !== lv) return n;
    const s = srsMap && srsMap[c.id];
    return n + (s && s.dueDate <= today ? 1 : 0);
  }, 0);
}

export function countNewCards(levelFilter = 'all', cards = getAllCards(), srsMap = state.srs) {
  const lv = levelFilter || 'all';
  return cards.reduce((n, c) => {
    if (lv !== 'all' && c.level !== lv) return n;
    return n + (srsMap && srsMap[c.id] ? 0 : 1);
  }, 0);
}

export function sortAndFilterCards({
  cards = getAllCards(),
  levelFilter = state.flashcardLevel,
  srsMap = state.srs,
  activeLesson = getLessonById(state.activeLessonId),
  today = getTodayKey(),
  dailyNewLimit = state.dailyNewLimit,
  dailyNewBonus = state.dailyNewBonus,
  dailyNewCount = state.dailyNewCount
} = {}) {
  const lessonIds = new Set(activeLesson ? getLessonVocabIds(activeLesson) : []);
  const due = [];
  const activeLessonNew = [];
  const otherNew = [];
  const notDue = [];

  for (const c of cards) {
    if (levelFilter !== 'all' && c.level !== levelFilter) continue;
    const s = srsMap && srsMap[c.id];

    // Cards already recorded as SRS but still due today (or recessed via
    // again/hard on a fresh card) take priority — they always go first.
    if (s && s.dueDate <= today) {
      due.push(c);
    } else if (s) {
      notDue.push(c);
    } else if (lessonIds.has(c.id)) {
      activeLessonNew.push(c);
    } else {
      otherNew.push(c);
    }
  }
  // Enforce the daily new-card ceiling so evening learners don't face
  // 990 fresh cards on day one. Cards already exposed this session count
  // against the limit; once exhausted we hold the rest back out of the
  // session queue entirely (they remain in the deck for tomorrow).
  const remaining = Math.max(0, (dailyNewLimit || 0) + (dailyNewBonus || 0) - (dailyNewCount || 0));
  const allowedLessonNew = activeLessonNew.slice(0, remaining);
  const afterLesson = Math.max(0, remaining - allowedLessonNew.length);
  const allowedOtherNew = otherNew.slice(0, afterLesson);

  return due.concat(allowedLessonNew, allowedOtherNew);
}

export function getFilteredCards() {
  return sortAndFilterCards();
}

export function getTodaySessionQueue(opts = {}) {
  // Public API equivalent of sortAndFilterCards — preserved for future split
  // when the Flashcard UI starts exposing "queue length" and "new cards left
  // today" separately. Today it returns the full filtered+ordered queue.
  return sortAndFilterCards(opts);
}
