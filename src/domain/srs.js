/**
 * SM-2 Spaced Repetition Domain Logic & Deck Filtering (src/domain/srs.js).
 * Pure/DOM-free module — directly testable with `node --test`.
 */

import { formatDateKey, getTodayKey } from '../core/dom.js';
import { state } from '../core/state.js';
import { getAllCards, getLessonById } from '../core/catalog.js';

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
    interval = Math.max(1, Math.round(interval * 1.2));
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
  const prev = getSrs(cardId, state.srs, formatDateKey(baseDate));
  const next = computeNextSrs(prev, rating, baseDate);
  state.srs[cardId] = next;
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
  today = getTodayKey()
} = {}) {
  const lessonIds = new Set(((activeLesson && activeLesson.vocab) || []).map(v => v.id));
  const due = [];
  const activeLessonNew = [];
  const otherNew = [];
  const notDue = [];

  for (const c of cards) {
    if (levelFilter !== 'all' && c.level !== levelFilter) continue;
    const s = srsMap && srsMap[c.id];
    if (s) {
      (s.dueDate <= today ? due : notDue).push(c);
    } else if (lessonIds.has(c.id)) {
      activeLessonNew.push(c);
    } else {
      otherNew.push(c);
    }
  }
  return due.concat(activeLessonNew, otherNew, notDue);
}

export function getFilteredCards() {
  return sortAndFilterCards();
}
