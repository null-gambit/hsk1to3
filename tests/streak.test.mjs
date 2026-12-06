/**
 * Unit tests for src/domain/streak.js — XP/Freeze accounting, streak & badge rules.
 * Run: `node --test tests/streak.test.mjs`
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';

import {
  MODE_XP,
  MODE_MINS,
  BADGES,
  setDateMode,
  computeMetrics,
  getRankTitle,
  getDayModeInfo,
  getLessonCompletionStatus
} from '../src/domain/streak.js';

function fakeState(overrides = {}) {
  const base = {
    checkedDates: {},
    freezesRemaining: 2,
    xp: 0,
    completedUnits: {},
    cardRatings: {},
    lessonProgress: {},
    lessonGrammarDone: {},
    hidePinyin: false
  };
  return Object.assign(base, overrides);
}

test('setDateMode adds XP when checking in with full60 (+50) and tired15 (+20)', () => {
  const s = fakeState();
  const r1 = setDateMode('2026-12-06', 'full60', s);
  assert.equal(r1.ok, true);
  assert.equal(s.xp, 50);
  assert.deepEqual(s.checkedDates['2026-12-06'], { mode: 'full60', minutes: 60 });

  const r2 = setDateMode('2026-12-06', 'tired15', s);
  assert.equal(r2.ok, true);
  assert.equal(s.xp, 20);
  assert.equal(s.checkedDates['2026-12-06'].mode, 'tired15');
});

test('setDateMode with no-arg (null) mode deletes record and refunds the previous XP', () => {
  const s = fakeState();
  setDateMode('2026-12-06', 'full60', s);
  assert.equal(s.xp, 50);
  setDateMode('2026-12-06', null, s);
  assert.equal(s.checkedDates['2026-12-06'], undefined);
  assert.equal(s.xp, 0);
});

test('setDateMode freeze consumes one freeze and refunds when toggled off', () => {
  const s = fakeState({ freezesRemaining: 2 });
  setDateMode('2026-12-06', 'freeze', s);
  assert.equal(s.freezesRemaining, 1);
  assert.equal(s.xp, 0); // freeze gives 0 XP
  setDateMode('2026-12-06', 'full60', s);
  assert.equal(s.freezesRemaining, 2); // refunded
  assert.equal(s.xp, 50);
});

test('setDateMode freeze blocked when no freezes remaining', () => {
  const s = fakeState({ freezesRemaining: 0 });
  const r = setDateMode('2026-12-06', 'freeze', s);
  assert.equal(r.ok, false);
  assert.equal(r.reason, 'no_freeze');
  assert.equal(s.checkedDates['2026-12-06'], undefined);
});

test('setDateMode equal existing mode is a no-op', () => {
  const s = fakeState();
  const a = setDateMode('2026-12-06', 'full60', s);
  const b = setDateMode('2026-12-06', 'full60', s);
  assert.equal(b.ok, true);
  assert.equal(b.changed, false);
  assert.equal(a.changed, true);
});

test('computeMetrics counts sessions, minutes, current & best streak — freeze keeps run continuous but adds 0', () => {
  const s = fakeState({
    checkedDates: {
      '2026-12-04': { mode: 'full60', minutes: 60 },
      '2026-12-05': { mode: 'freeze', minutes: 0 },
      '2026-12-06': { mode: 'tired15', minutes: 15 },
      '2026-12-07': { mode: 'full60', minutes: 60 }
    }
  });
  const m = computeMetrics(s, new Date(2026, 11, 7, 12, 0, 0));
  assert.equal(m.totalSessions, 3); // Dec 4, 6, 7 (freeze excluded from session count)
  assert.equal(m.totalMinutes, 60 + 15 + 60); // 135
  // run stays continuous through freeze (inc=0 keeps run) so 3 non-freeze consecutive days -> 3
  assert.equal(m.bestStreak, 3);
  // currentStreak walks back from today: +1 (Dec7) +1 (Dec6) +0 (Dec5 freeze kept cursor) +1 (Dec4) = 3
  assert.equal(m.currentStreak, 3);
});

test('computeMetrics handles gap of more than one day breaking the best streak run', () => {
  const s = fakeState({
    checkedDates: {
      '2026-12-01': { mode: 'full60', minutes: 60 },
      '2026-12-03': { mode: 'full60', minutes: 60 },
      '2026-12-04': { mode: 'full60', minutes: 60 }
    }
  });
  const m = computeMetrics(s, new Date(2026, 11, 4, 12, 0, 0));
  assert.equal(m.totalSessions, 3);
  assert.equal(m.bestStreak, 2); // Dec 3->4
  assert.equal(m.currentStreak, 2);
});

test('MODE_XP and MODE_MINS are syntactically aligned with plan', () => {
  assert.equal(MODE_XP.full60, 50);
  assert.equal(MODE_XP.tired15, 20);
  assert.equal(MODE_XP.freeze, 0);
  assert.equal(MODE_MINS.full60, 60);
  assert.equal(MODE_MINS.tired15, 15);
  assert.equal(MODE_MINS.freeze, 0);
});

test('getRankTitle ranks by XP thresholds', () => {
  assert.equal(getRankTitle(0), 'Tân binh HSK 1');
  assert.equal(getRankTitle(249), 'Tân binh HSK 1');
  assert.equal(getRankTitle(250), 'Giữ chuỗi HSK 1');
  assert.equal(getRankTitle(699), 'Giữ chuỗi HSK 1');
  assert.equal(getRankTitle(700), 'Học viên HSK 2');
  assert.equal(getRankTitle(1499), 'Học viên HSK 2');
  assert.equal(getRankTitle(1500), 'Chiến binh HSK 3');
  assert.equal(getRankTitle(9999), 'Chiến binh HSK 3');
});

test('getDayModeInfo returns visible pill on Fri/Sat/Sun only', () => {
  assert.equal(getDayModeInfo(1).visible, false);
  assert.equal(getDayModeInfo(5).visible, true);
  assert.equal(getDayModeInfo(5).action, 'enable-hide-pinyin');
  assert.equal(getDayModeInfo(5, true).action, '');
  assert.equal(getDayModeInfo(6).visible, true);
  assert.equal(getDayModeInfo(6).action, 'open-minitest');
  assert.equal(getDayModeInfo(0).visible, true);
  assert.equal(getDayModeInfo(0).action, '');
});

test('BADGES list contains 6 milestones', () => {
  assert.equal(BADGES.length, 6);
  assert.ok(BADGES.every(b => b.id && b.name && b.req && b.icon));
});

test('getLessonCompletionStatus with no lesson returns degenerate state', () => {
  const s = fakeState({ completedUnits: { h1_u1: true } });
  const r = getLessonCompletionStatus('h1_u1', s, null);
  assert.equal(r.doneCount, 1);
  assert.equal(r.allMet, true);
  assert.deepEqual(r.steps, []);
});

test('getLessonCompletionStatus aggregates vocab/grammar/dialogue/phonetics steps', () => {
  const s = fakeState({
    lessonGrammarDone: { g1: true, g2: false }
  });
  const lesson = {
    vocab: [{ id: 'x1' }],
    grammar: [{ id: 'g1' }, { id: 'g2' }],
    dialogue: [{ speaker: 'A', zh: '你好', vi: 'Xin chào' }]
  };
  const r = getLessonCompletionStatus('h1_u2', s, lesson);
  assert.equal(r.steps.length, 3);
  // vocab not pushed, grammar incomplete (1/2), dialogue not listened
  assert.equal(r.doneCount, 0);
  assert.equal(r.allMet, false);
});

test('getLessonCompletionStatus marks allMet when every step done', () => {
  const s = fakeState({
    lessonProgress: { h1_u2: { pushedSrs: true, dialogueListened: true } },
    lessonGrammarDone: { g1: true, g2: true }
  });
  const lesson = {
    vocab: [{ id: 'x1' }],
    grammar: [{ id: 'g1' }, { id: 'g2' }],
    dialogue: [{ speaker: 'A' }]
  };
  const r = getLessonCompletionStatus('h1_u2', s, lesson);
  assert.equal(r.doneCount, 3);
  assert.equal(r.allMet, true);
});
