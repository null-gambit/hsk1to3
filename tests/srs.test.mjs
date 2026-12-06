/**
 * Unit tests for src/domain/srs.js (SM-2 algorithm + deck filtering).
 * Run: `node --test tests/srs.test.mjs`
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';

import { defaultSrs, computeNextSrs, countDueToday, countNewCards, sortAndFilterCards } from '../src/domain/srs.js';

const FIXED = new Date(2026, 11, 6); // 2026-12-06 — deterministic anchor

test('defaultSrs returns neutral SM-2 seed with today as dueDate', () => {
  const s = defaultSrs('2026-12-06');
  assert.equal(s.interval, 0);
  assert.equal(s.reps, 0);
  assert.equal(s.ease, 2.5);
  assert.equal(s.dueDate, '2026-12-06');
});

test('again resets reps and interval to 0 and keeps dueDate = today', () => {
  const prev = { interval: 30, ease: 2.4, reps: 5, dueDate: '2026-11-01' };
  const next = computeNextSrs(prev, 'again', FIXED);
  assert.equal(next.reps, 0);
  assert.equal(next.interval, 0);
  assert.equal(next.dueDate, '2026-12-06');
  // ease is preserved on `again` (documented behaviour)
  assert.equal(next.ease, 2.4);
});

test('good on fresh card sets interval 1 then 3 then grows by ease factor', () => {
  let s = defaultSrs('2026-12-06');
  s = computeNextSrs(s, 'good', FIXED);
  assert.equal(s.interval, 1);
  assert.equal(s.reps, 1);
  s = computeNextSrs(s, 'good', new Date(2026, 11, 7));
  assert.equal(s.interval, 3);
  assert.equal(s.reps, 2);
  s = computeNextSrs(s, 'good', new Date(2026, 11, 10));
  // round(3 * 2.5) === 8 (ease unaffected on `good`)
  assert.equal(s.interval, 8);
  assert.equal(s.reps, 3);
  assert.equal(s.ease, 2.5);
});

test('easy increases ease by 0.15 and starts at interval 4 for fresh cards', () => {
  let s = defaultSrs('2026-12-06');
  s = computeNextSrs(s, 'easy', FIXED);
  assert.equal(s.interval, 4);
  assert.equal(s.reps, 1);
  assert.equal(s.ease, 2.65);
});

test('hard decays ease by 0.15 and stretches interval by 1.2x', () => {
  const prev = { interval: 10, ease: 1.5, reps: 4, dueDate: '2026-11-01' };
  const next = computeNextSrs(prev, 'hard', FIXED);
  assert.equal(next.ease, 1.35);
  assert.equal(next.interval, 12); // round(10 * 1.2)
  assert.equal(next.reps, 5);
});

test('hard on a fresh card keeps it due today — distinct from good (no day-1 preview)', () => {
  const fresh = defaultSrs('2026-12-06');
  const next = computeNextSrs(fresh, 'hard', FIXED);
  assert.equal(next.interval, 0);
  assert.equal(next.dueDate, '2026-12-06');
  assert.equal(next.ease, 2.35);
  assert.equal(next.reps, 1);
});

test('hard never lets ease drop below 1.3 floor', () => {
  const prev = { interval: 5, ease: 1.31, reps: 2, dueDate: '2026-11-01' };
  const next = computeNextSrs(prev, 'hard', FIXED);
  assert.equal(next.ease, 1.3);
});

test('countDueToday only counts cards with dueDate <= today, respecting level filter', () => {
  const cards = [
    { id: 'x1', level: 'hsk1' },
    { id: 'x2', level: 'hsk2' },
    { id: 'x3', level: 'hsk1' },
    { id: 'x4', level: 'hsk3' }
  ];
  const srsMap = {
    x1: { dueDate: '2026-12-05', interval: 1, ease: 2.5, reps: 1 },
    x2: { dueDate: '2026-12-06', interval: 1, ease: 2.5, reps: 1 },
    x3: { dueDate: '2026-12-07', interval: 1, ease: 2.5, reps: 1 },
    x4: { dueDate: '2026-12-01', interval: 1, ease: 2.5, reps: 1 }
  };
  assert.equal(countDueToday('all', cards, srsMap, '2026-12-06'), 3);
  assert.equal(countDueToday('hsk1', cards, srsMap, '2026-12-06'), 1);
  assert.equal(countDueToday('hsk2', cards, srsMap, '2026-12-06'), 1);
  assert.equal(countDueToday('hsk3', cards, srsMap, '2026-12-06'), 1);
  assert.equal(countDueToday('all', cards, srsMap, '2026-12-04'), 1);
});

test('countNewCards counts cards without any SRS record', () => {
  const cards = [
    { id: 'x1', level: 'hsk1' },
    { id: 'x2', level: 'hsk2' },
    { id: 'x3', level: 'hsk1' }
  ];
  const srsMap = { x1: { dueDate: '2026-12-06', interval: 1, ease: 2.5, reps: 1 } };
  assert.equal(countNewCards('all', cards, srsMap), 2);
  assert.equal(countNewCards('hsk1', cards, srsMap), 1);
  assert.equal(countNewCards('hsk2', cards, srsMap), 1);
});

test('sortAndFilterCards orders due, then active-lesson new, then other new, then not-due', () => {
  const cards = [
    { id: 'x1', level: 'hsk1' }, // not due (dueDate tomorrow)
    { id: 'x2', level: 'hsk1' }, // due today
    { id: 'x3', level: 'hsk1' }, // new card NOT in active lesson
    { id: 'x4', level: 'hsk1' }  // new card in active lesson
  ];
  const srsMap = {
    x1: { dueDate: '2026-12-07', interval: 1, ease: 2.5, reps: 1 },
    x2: { dueDate: '2026-12-06', interval: 1, ease: 2.5, reps: 1 }
  };
  const activeLesson = { vocab: [{ id: 'x4' }] };
  const sorted = sortAndFilterCards({
    cards,
    levelFilter: 'all',
    srsMap,
    activeLesson,
    today: '2026-12-06'
  });
  const ids = sorted.map(c => c.id);
  // Session queue surfaces due + new cards only; notDue cards stay out of the
  // queue until the SRS algorithm advances their dueDate.
  assert.deepEqual(ids, ['x2', 'x4', 'x3']);
});

test('sortAndFilterCards honours level filter (excludes other HSK levels)', () => {
  const cards = [
    { id: 'x1', level: 'hsk1' },
    { id: 'y1', level: 'hsk2' }
  ];
  const sorted = sortAndFilterCards({
    cards,
    levelFilter: 'hsk1',
    srsMap: {},
    activeLesson: null,
    today: '2026-12-06'
  });
  assert.deepEqual(sorted.map(c => c.id), ['x1']);
});

test('sortAndFilterCards caps new cards per dailyNewLimit (active-lesson first, then others)', () => {
  const cards = [
    { id: 'a1', level: 'hsk1' }, // active-lesson new
    { id: 'a2', level: 'hsk1' }, // active-lesson new
    { id: 'b1', level: 'hsk1' }, // other new
    { id: 'b2', level: 'hsk1' }  // other new
  ];
  const sorted = sortAndFilterCards({
    cards,
    levelFilter: 'all',
    srsMap: {},
    activeLesson: { vocabIds: ['a1', 'a2'] },
    today: '2026-12-06',
    dailyNewLimit: 1,
    dailyNewCount: 0
  });
  // Only one new card allowed today: a1 wins (active-lesson priority). The other
  // new cards are withheld from the session queue until tomorrow's reset.
  assert.deepEqual(sorted.map(c => c.id), ['a1']);
});

test('sortAndFilterCards with dailyNewCount exhausted holds back all new cards after due', () => {
  const cards = [
    { id: 'd1', level: 'hsk1' }, // due today
    { id: 'n1', level: 'hsk1' }, // new (active lesson)
    { id: 'n2', level: 'hsk1' }  // new (other)
  ];
  const srsMap = { d1: { dueDate: '2026-12-06', interval: 1, ease: 2.5, reps: 1 } };
  const sorted = sortAndFilterCards({
    cards,
    levelFilter: 'all',
    srsMap,
    activeLesson: { vocabIds: ['n1'] },
    today: '2026-12-06',
    dailyNewLimit: 5,
    dailyNewCount: 5
  });
  // Quota exhausted → only the due card surfaces; new cards stay deferred.
  assert.deepEqual(sorted.map(c => c.id), ['d1']);
});

test('sortAndFilterCards honours dailyNewBonus on top of dailyNewLimit without mutating base limit', () => {
  const cards = [
    { id: 'n1', level: 'hsk1' },
    { id: 'n2', level: 'hsk1' },
    { id: 'n3', level: 'hsk1' }
  ];
  const sorted = sortAndFilterCards({
    cards,
    levelFilter: 'all',
    srsMap: {},
    activeLesson: null,
    today: '2026-12-06',
    dailyNewLimit: 1,
    dailyNewBonus: 1,
    dailyNewCount: 1
  });
  // Limit (1) + Bonus (1) - Count (1) = 1 remaining new card today
  assert.deepEqual(sorted.map(c => c.id), ['n1']);
});
