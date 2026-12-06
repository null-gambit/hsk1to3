/**
 * Unit tests for src/core/state.js — Schema v3 migration (v1/v2 -> v3).
 * Run: `node --test tests/migration.test.mjs`
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';

import {
  createDefaultState,
  migrateStateToV3,
  STATE_SCHEMA_VERSION,
  LEGACY_FLASHCARD_ID_MAP,
  STORAGE_KEY,
  FREEZE_MONTHLY_QUOTA,
  ensureTodayTasksFresh,
  state as sharedState
} from '../src/core/state.js';

function legacyV1() {
  return {
    theme: 'dark',
    xp: 0,
    // 18 legacy flashcards c1..c18 with SRS ratings stored by legacy id
    srs: {
      c1:  { interval: 2, ease: 2.3, reps: 2, dueDate: '2026-12-08' },
      c18: { interval: 1, ease: 2.5, reps: 1, dueDate: '2026-12-07' }
    },
    cardRatings: {
      c5: 'good',
      c9: 'hard'
    },
    exampleOverrides: {
      c13: 'Tự đặt câu ví dụ cho c13'
    },
    customCards: [],
    activeLevel: 'hsk1'
  };
}

function legacyV2(extraCards) {
  const v2 = legacyV1();
  v2.__version = 2;
  v2.extraCards = extraCards; // حمل ثقل 80 hoặc 990 thẻ tĩnh
  return v2;
}

test('createDefaultState returns schema v3 with no extraCards and no legacy ids', () => {
  const s = createDefaultState();
  assert.equal(s.__version, STATE_SCHEMA_VERSION);
  assert.equal('extraCards' in s, false);
  assert.equal(s.activeTab, 'today');
  assert.equal(s.studyStage, 'input');
  assert.equal(s.timerMode, 'full60');
  assert.equal(s.freezesRemaining, 2);
  assert.equal(s.activeLessonId, 'h1_u1');
  assert.deepEqual(s.winddownPrefs, { source: 'today', rate: 0.85, repeat: 2, pauseMs: 2500 });
});

test('migrateStateToV3 remaps c1..c18 SRS, ratings, overrides to canonical x* ids', () => {
  const v1 = legacyV1();
  const out = migrateStateToV3(v1);
  // Every c1..c18 must disappear
  for (const legacyId of Object.keys(LEGACY_FLASHCARD_ID_MAP)) {
    assert.equal(legacyId in out.srs, false, `srs.${legacyId} should be remapped`);
    assert.equal(legacyId in out.cardRatings, false, `cardRatings.${legacyId} should be remapped`);
    assert.equal(legacyId in out.exampleOverrides, false, `exampleOverrides.${legacyId} should be remapped`);
  }
  // And map onto canonical ids
  assert.deepEqual(out.srs.x136, { interval: 2, ease: 2.3, reps: 2, dueDate: '2026-12-08' });
  assert.deepEqual(out.srs.x3476, { interval: 1, ease: 2.5, reps: 1, dueDate: '2026-12-07' }); // c18 -> x3476
  assert.equal(out.cardRatings.x1198, 'good'); // c5 -> x1198
  assert.equal(out.cardRatings.x2165, 'hard'); // c9 -> x2165
  assert.equal(out.exampleOverrides.x3211, 'Tự đặt câu ví dụ cho c13');
});

test('migrateStateToV3 drops 990 extraCards*tları và bảo toàn mọi thẻ tự tạo', () => {
  // Simulate v2 with 990 canonical cards + 2 user-created custom cards in extraCards
  const bigExtras = [];
  for (let i = 1; i <= 80; i++) {
    bigExtras.push({
      id: `x${i}`,
      level: 'hsk1',
      hanzi: `字${i}`,
      pinyin: `zì${i}`,
      meaning: `chữ${i}`,
      hanviet: 'Tự',
      example: ''
    });
  }
  // Also smuggle in legacy c1..c18 to confirm they are filtered out
  for (let i = 1; i <= 18; i++) {
    bigExtras.push({ id: `c${i}`, level: 'hsk1', hanzi: `字c${i}`, pinyin: 'zì', meaning: 'chữ', hanviet: '', example: '' });
  }
  // And 2 truly custom cards that must survive migration
  bigExtras.push({ id: 'myCard_a', level: 'hsk2', hanzi: '我的', pinyin: 'wǒ de', meaning: 'của tôi', hanviet: 'Ngã Đích', example: '' });
  bigExtras.push({ id: 'myCard_b', level: 'hsk3', hanzi: '你好', pinyin: 'nǐ hǎo', meaning: 'xin chào', hanviet: 'Nễ Hảo', example: '你好世界' });

  const v2 = legacyV2(bigExtras);
  const out = migrateStateToV3(v2);

  // extraCards must be removed
  assert.equal('extraCards' in out, false);
  // Canonical x* and legacy c* from extraCards must NOT be promoted to customCards
  const customIds = out.customCards.map(c => c.id);
  assert.equal(customIds.includes('x1'), false);
  assert.equal(customIds.includes('x80'), false);
  assert.equal(customIds.includes('c1'), false);
  assert.equal(customIds.includes('c18'), false);
  // Only the two real user-created cards survive
  assert.equal(out.customCards.length, 2);
  assert.ok(customIds.includes('myCard_a'));
  assert.ok(customIds.includes('myCard_b'));
  assert.equal(out.customCards.find(c => c.id === 'myCard_b').hanviet, 'Nễ Hảo');
});

test('migrateStateToV3 normalises invalid enum fields to schema defaults', () => {
  const noisy = {
    theme: 'purple', // invalid
    activeTab: 'space', // invalid
    studyStage: 'rocket', // invalid
    timerMode: 'unknown', // invalid
    activeLevel: 'unreal', // invalid
    flashcardLevel: 'invalid', // invalid
    currentBlockIndex: '99', // invalid
    xp: -50, // invalid
    freezesRemaining: -3, // invalid
    winddownPrefs: { source: 'space', rate: 99, repeat: 0, pauseMs: 1 }
  };
  const out = migrateStateToV3(noisy);
  assert.equal(out.theme, 'dark');
  assert.equal(out.activeTab, 'today');
  assert.equal(out.studyStage, 'input');
  assert.equal(out.timerMode, 'full60');
  assert.equal(out.activeLevel, 'hsk1');
  assert.equal(out.flashcardLevel, 'all');
  assert.equal(out.currentBlockIndex, 0);
  assert.equal(out.xp, 0);
  assert.equal(out.freezesRemaining, 2);
  assert.deepEqual(out.winddownPrefs, { source: 'today', rate: 0.85, repeat: 2, pauseMs: 2500 });
});

test('migrateStateToV3 clamps secondsRemaining into the active block range', () => {
  const big = migrateStateToV3({ secondsRemaining: 99999 });
  const small = migrateStateToV3({ secondsRemaining: -10 });
  const legit = migrateStateToV3({ secondsRemaining: 420, timerMode: 'tired15', currentBlockIndex: 1 });
  assert.ok(big.secondsRemaining > 0 && big.secondsRemaining <= 10 * 60);
  assert.ok(small.secondsRemaining > 0 && small.secondsRemaining <= 10 * 60);
  assert.equal(legit.secondsRemaining, 420); // kept when within block range
});

test('migrateStateToV3 removes __exportedAt marker and stamps __version=3', () => {
  const out = migrateStateToV3({ __version: 2, __exportedAt: '2026-01-01T00:00:00.000Z', xp: 30 });
  assert.equal(out.__version, STATE_SCHEMA_VERSION);
  assert.equal('__exportedAt' in out, false);
  assert.equal(out.xp, 30);
});

test('migrateStateToV3 coerces speakingLogs/quizHistory fields to safe defaults', () => {
  const out = migrateStateToV3({
    speakingLogs: 'not-an-object',
    quizHistory: 'not-an-array',
    todayTasks: 'not-an-object',
    todayTasksDate: null,
    lessonProgress: 42
  });
  assert.deepEqual(out.speakingLogs, {});
  assert.deepEqual(out.quizHistory, []);
  assert.deepEqual(out.todayTasks, {});
  assert.equal(out.todayTasksDate, '');
  assert.deepEqual(out.lessonProgress, {});
});

test('STORAGE_KEY matches the legacy app key used in v1/v2 localStorage to enable in-place upgrade', () => {
  assert.equal(typeof STORAGE_KEY, 'string');
  assert.ok(STORAGE_KEY.startsWith('hsk30_'));
});

test('createDefaultState ships freezeQuotaMonth as empty string and freezesRemaining = quota', () => {
  const s = createDefaultState();
  assert.equal(s.freezeQuotaMonth, '');
  assert.equal(s.freezesRemaining, FREEZE_MONTHLY_QUOTA);
});

test('ensureTodayTasksFresh refills freeze quota when the calendar month advances', () => {
  const before = { freezeQuotaMonth: '2026-11', freezesRemaining: 0 };
  Object.assign(sharedState, before);
  const changed = ensureTodayTasksFresh('2026-12-15');
  assert.equal(changed, true);
  assert.equal(sharedState.freezeQuotaMonth, '2026-12');
  assert.equal(sharedState.freezesRemaining, FREEZE_MONTHLY_QUOTA);
  assert.equal(sharedState.todayTasksDate, '2026-12-15');
});

test('ensureTodayTasksFresh seeds freezeQuotaMonth on first boot WITHOUT touching freezesRemaining', () => {
  const before = { freezeQuotaMonth: '', freezesRemaining: 0 };
  Object.assign(sharedState, before);
  ensureTodayTasksFresh('2026-12-15');
  assert.equal(sharedState.freezeQuotaMonth, '2026-12');
  assert.equal(sharedState.freezesRemaining, 0); // untouched on first boot
});

test('ensureTodayTasksFresh is a no-op within the same calendar month', () => {
  sharedState.freezeQuotaMonth = '2026-12';
  sharedState.freezesRemaining = 1;
  sharedState.todayTasksDate = '2026-12-15';
  const changed = ensureTodayTasksFresh('2026-12-15');
  assert.equal(changed, false);
  assert.equal(sharedState.freezesRemaining, 1);
});

test('migrateStateToV3 rejects malformed freezeQuotaMonth and defaults to empty', () => {
  assert.equal(migrateStateToV3({ freezeQuotaMonth: 'banana' }).freezeQuotaMonth, '');
  assert.equal(migrateStateToV3({ freezeQuotaMonth: 202612 }).freezeQuotaMonth, '');
  assert.equal(migrateStateToV3({ freezeQuotaMonth: '2026-13' }).freezeQuotaMonth, ''); // month 13 invalid
  assert.equal(migrateStateToV3({ freezeQuotaMonth: '2026-12' }).freezeQuotaMonth, '2026-12');
});

test('ensureTodayTasksFresh resets dailyNewCount and dailyNewBonus on calendar rollover while keeping dailyNewLimit', () => {
  Object.assign(sharedState, {
    todayTasksDate: '2026-12-15',
    freezeQuotaMonth: '2026-12',
    dailyNewDate: '2026-12-15',
    dailyNewLimit: 15,
    dailyNewCount: 15,
    dailyNewBonus: 10
  });
  const changed = ensureTodayTasksFresh('2026-12-16');
  assert.equal(changed, true);
  assert.equal(sharedState.dailyNewDate, '2026-12-16');
  assert.equal(sharedState.dailyNewCount, 0);
  assert.equal(sharedState.dailyNewBonus, 0);
  assert.equal(sharedState.dailyNewLimit, 15);
});
