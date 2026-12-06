/**
 * Unit tests for src/domain/csv-backup.js — RFC 4180 parse, BOM, Anki comments,
 * state v3 export/import round-trip, RFC 5545 (.ics) shape.
 * Run: `node --test tests/csv.test.mjs`
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';

import {
  parseCsvRow,
  parseCsvLines,
  serializeBackupV3,
  parseBackupJson,
  generateReminderIcs
} from '../src/domain/csv-backup.js';
import { createDefaultState, STATE_SCHEMA_VERSION } from '../src/core/state.js';

// ---------------------- parseCsvRow · RFC 4180 ----------------------

test('parseCsvRow splits a simple comma line', () => {
  assert.deepEqual(parseCsvRow('hello, nǐ hǎo, Xin chào'), ['hello', 'nǐ hǎo', 'Xin chào']);
});

test('parseCsvRow respects quoted commas (RFC 4180 §2.6)', () => {
  const row = parseCsvRow('爱, ài, "Yêu, thích", hsk1');
  assert.deepEqual(row, ['爱', 'ài', 'Yêu, thích', 'hsk1']);
});

test('parseCsvRow unescapes doubled double quotes inside quoted field', () => {
  const row = parseCsvRow('"this ""is"" quoted", b, c');
  assert.deepEqual(row, ['this "is" quoted', 'b', 'c']);
});

test('parseCsvRow switches separator when caller passes tab', () => {
  assert.deepEqual(parseCsvRow('爱\taì\tYêu', '\t'), ['爱', 'aì', 'Yêu']);
});

// ---------------------- parseCsvLines · headers / BOM / Anki ----------------------

test('parseCsvLines strips UTF-8 BOM (\\uFEFF) and skips header rows', () => {
  const text = '\uFEFFhanzi,pinyin,meaning,level\n你好,nǐ hǎo,Xin chào,hsk1';
  const out = parseCsvLines(text);
  assert.equal(out.length, 1);
  assert.equal(out[0].hanzi, '你好');
  assert.equal(out[0].level, 'hsk1');
});

test('parseCsvLines skips Anki-prefixed comment (#) lines', () => {
  const text = '#separator:tab\n#tags column:4\n你好, nǐ hǎo, Xin chào, hsk1';
  const out = parseCsvLines(text);
  assert.equal(out.length, 1);
  assert.equal(out[0].hanzi, '你好');
});

test('parseCsvLines recognises alternate header words "word" / "simplified" and skips them', () => {
  // Header-only input should yield zero entries for each recognised header word
  assert.equal(parseCsvLines('word,pinyin,meaning').length, 0);
  assert.equal(parseCsvLines('simplified,pinyin,meaning').length, 0);
  assert.equal(parseCsvLines('Hanzi,pinyin,meaning').length, 0);
  // Non-header same shape still produces 1 entry
  assert.equal(parseCsvLines('你,nǐ,bạn').length, 1);
});

test('parseCsvLines normalises numeric level "1" to "hsk1"', () => {
  const out = parseCsvLines('你,nǐ,bạn,1');
  assert.equal(out[0].level, 'hsk1');
});

test('parseCsvLines falls back to "hsk1" for unknown level tokens', () => {
  const out = parseCsvLines('你,nǐ,bạn,someweirdthing\n好,hǎo,tốt,');
  assert.equal(out[0].level, 'hsk1');
  assert.equal(out[1].level, 'hsk1');
  assert.equal(out[1].meaning, 'tốt');
});

test('parseCsvLines defaults meaning field when missing column 3', () => {
  const out = parseCsvLines('你,nǐ');
  assert.equal(out.length, 1);
  assert.equal(out[0].meaning, 'Từ mới đã nhập');
});

// ---------------------- serializeBackupV3 / parseBackupJson ----------------------

test('serializeBackupV3 strips extraCards (regardless of input size) and stamps __version=3 + __exportedAt', () => {
  const bigExtra = Array.from({ length: 80 }, (_, i) => ({
    id: `x${i + 1}`,
    level: 'hsk1',
    hanzi: '字',
    pinyin: 'zì',
    meaning: 'chữ',
    hanviet: 'Tự',
    example: ''
  }));
  const input = Object.assign(createDefaultState(), { extraCards: bigExtra, xp: 30 });
  const text = serializeBackupV3(input, '2026-12-06T10:00:00.000Z');
  const json = JSON.parse(text);
  assert.equal(json.__version, STATE_SCHEMA_VERSION);
  assert.equal(json.__exportedAt, '2026-12-06T10:00:00.000Z');
  assert.equal('extraCards' in json, false);
  assert.equal(json.xp, 30);
});

test('parseBackupJson migrates legacy v1/v2 input with extraCards → v3 keeping srs history', () => {
  const legacy = {
    __version: 1,
    xp: 120,
    srs: {
      c1: { interval: 5, ease: 2.2, reps: 3, dueDate: '2026-11-30' }, // legacy c1 -> x136
      x42: { interval: 1, ease: 2.5, reps: 1, dueDate: '2026-12-06' }
    },
    extraCards: [
      { id: 'x42', level: 'hsk1', hanzi: '字', pinyin: 'zì', meaning: 'chữ', hanviet: 'Tự', example: '' },
      { id: 'myCustom', level: 'hsk1', hanzi: '我的', pinyin: 'wǒ de', meaning: 'của tôi' }
    ]
  };
  const text = JSON.stringify(legacy);
  const migrated = parseBackupJson(text);
  assert.equal(migrated.__version, STATE_SCHEMA_VERSION);
  assert.equal(migrated.xp, 120);
  // c1 remapped to canonical x136
  assert.equal('c1' in migrated.srs, false);
  assert.deepEqual(migrated.srs.x136, { interval: 5, ease: 2.2, reps: 3, dueDate: '2026-11-30' });
  assert.deepEqual(migrated.srs.x42, { interval: 1, ease: 2.5, reps: 1, dueDate: '2026-12-06' });
  // extraCards gone; the canonical x42 stays out of customCards, the custom one survives
  assert.equal('extraCards' in migrated, false);
  const customIds = migrated.customCards.map(c => c.id);
  assert.ok(customIds.includes('myCustom'));
  assert.ok(!customIds.includes('x42'));
});

test('parseBackupJson throws on missing __version / non-object payload', () => {
  assert.throws(() => parseBackupJson('null'), /INVALID_BACKUP_VERSION/);
  assert.throws(() => parseBackupJson(JSON.stringify({ xp: 5 })), /INVALID_BACKUP_VERSION/);
  assert.throws(() => parseBackupJson(JSON.stringify([1, 2, 3])), /INVALID_BACKUP_VERSION/);
});

test('serializeBackupV3 → parseBackupJson round-trips a clean v3 state untouched', () => {
  const s = createDefaultState();
  s.xp = 250;
  s.checkedDates['2026-12-06'] = { mode: 'full60', minutes: 60 };
  s.srs.x1 = { interval: 2, ease: 2.5, reps: 1, dueDate: '2026-12-08' };
  const text = serializeBackupV3(s, '2026-12-06T00:00:00.000Z');
  const back = parseBackupJson(text);
  assert.equal(back.xp, 250);
  assert.deepEqual(back.checkedDates['2026-12-06'], { mode: 'full60', minutes: 60 });
  assert.deepEqual(back.srs.x1, { interval: 2, ease: 2.5, reps: 1, dueDate: '2026-12-08' });
});

// ---------------------- generateReminderIcs · RFC 5545 shape ----------------------

test('generateReminderIcs emits a valid VCALENDAR with daily recurrence until +1 year', () => {
  const now = new Date(2026, 11, 6, 21, 30, 0); // 21:30 same day → trigger at 22:00
  const ics = generateReminderIcs(now);
  const lines = ics.split('\r\n');
  assert.equal(lines[0], 'BEGIN:VCALENDAR');
  assert.equal(lines[lines.length - 1], 'END:VCALENDAR');
  assert.ok(lines.includes('VERSION:2.0'));
  assert.ok(lines.includes('BEGIN:VEVENT'));
  assert.ok(lines.some(l => l.startsWith('DTSTART:20261206T220000')));
  assert.ok(lines.some(l => l.startsWith('RRULE:FREQ=DAILY;UNTIL=20271206T220000')));
  assert.ok(lines.some(l => l.startsWith('BEGIN:VALARM')));
  assert.ok(lines.some(l => l === 'ACTION:DISPLAY'));
});

test('generateReminderIcs rolls to next day when current hour >= 22:00', () => {
  const now = new Date(2026, 11, 6, 23, 0, 0); // already 23:00 → next day 22:00
  const ics = generateReminderIcs(now);
  assert.ok(ics.includes('DTSTART:20261207T220000'));
});
