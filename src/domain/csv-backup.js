/**
 * RFC 4180 CSV/TSV Parser, State v3 Backup Export/Import & RFC 5545 .ics Generator.
 * Pure/DOM-safe domain module — directly testable with `node --test`.
 */

import { STATE_SCHEMA_VERSION, migrateStateToV3 } from '../core/state.js';

export function parseCsvRow(line, sep = ',') {
  const out = [];
  let cur = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (inQuotes) {
      if (ch === '"') {
        if (i + 1 < line.length && line[i + 1] === '"') {
          cur += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        cur += ch;
      }
    } else {
      if (ch === '"' && cur.trim().length === 0) {
        cur = '';
        inQuotes = true;
      } else if (ch === sep) {
        out.push(cur.trim());
        cur = '';
      } else {
        cur += ch;
      }
    }
  }
  out.push(cur.trim());
  return out;
}

export function parseCsvLines(text, nowTs = Date.now()) {
  const clean = String(text || '').replace(/^\uFEFF/, '');
  const lines = clean.split(/\r?\n/).filter(l => l.trim().length > 0);
  const added = [];

  lines.forEach((line, idx) => {
    const sep = line.includes('\t') ? '\t' : ',';
    const parts = parseCsvRow(line, sep);
    if (parts.length < 2) return;
    const hanzi = parts[0];
    if (!hanzi || hanzi.startsWith('#')) return;
    const lower = hanzi.toLowerCase();
    if (lower === 'hanzi' || lower === 'word' || lower === 'simplified') return;
    const pinyin = parts[1] || '';
    const meaning = parts[2] || 'Từ mới đã nhập';
    const rawLv = (parts[3] || '').toLowerCase().trim();
    let level = 'hsk1';
    if (/^hsk[1-9]$/.test(rawLv)) level = rawLv;
    else if (/^[1-9]$/.test(rawLv)) level = `hsk${rawLv}`;

    added.push({
      id: `u_${nowTs}_${idx}`,
      level,
      hanzi,
      pinyin,
      meaning,
      hanviet: 'Từ tự nhập (CSV)',
      example: parts[4] || ''
    });
  });

  return added;
}

export function serializeBackupV3(stateObj, exportedAt = new Date().toISOString()) {
  const clean = migrateStateToV3(stateObj);
  delete clean.extraCards;
  const payload = Object.assign({}, clean, {
    __version: STATE_SCHEMA_VERSION,
    __exportedAt: exportedAt
  });
  return JSON.stringify(payload, null, 2);
}

export function parseBackupJson(jsonText) {
  const data = JSON.parse(String(jsonText || ''));
  if (!data || typeof data !== 'object' || Array.isArray(data) || !data.__version) {
    throw new Error('INVALID_BACKUP_VERSION');
  }
  return migrateStateToV3(data);
}

export function generateReminderIcs(now = new Date()) {
  const pad = n => String(n).padStart(2, '0');
  const fmtLocal = d => `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}T${pad(d.getHours())}${pad(d.getMinutes())}00`;
  const fmtUtc = d => `${d.getUTCFullYear()}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}T${pad(d.getUTCHours())}${pad(d.getUTCMinutes())}${pad(d.getUTCSeconds())}Z`;

  const start = new Date(now);
  if (now.getHours() >= 22) start.setDate(start.getDate() + 1);
  start.setHours(22, 0, 0, 0);
  const until = new Date(start);
  until.setFullYear(until.getFullYear() + 1);
  const dtEnd = (() => {
    const e = new Date(start);
    e.setMinutes(e.getMinutes() + 30);
    return fmtLocal(e);
  })();

  return [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//HSK 3.0 Nightly//VN',
    'CALSCALE:GREGORIAN',
    'BEGIN:VEVENT',
    `UID:hsk30-nightly-${fmtLocal(start)}@hsk30`,
    `DTSTAMP:${fmtUtc(now)}`,
    `DTSTART:${fmtLocal(start)}`,
    `DTEND:${dtEnd}`,
    `RRULE:FREQ=DAILY;UNTIL=${fmtLocal(until)}`,
    'SUMMARY:Học HSK 3.0 hàng tối',
    'DESCRIPTION:Mở app HSK 3.0 Nightly, quét SRS và nạp 6-8 từ mới trước khi ngủ.',
    'BEGIN:VALARM',
    'TRIGGER:PT0S',
    'ACTION:DISPLAY',
    'DESCRIPTION:Học HSK 3.0 hàng tối',
    'END:VALARM',
    'END:VEVENT',
    'END:VCALENDAR'
  ].join('\r\n');
}

export function downloadTextFile(content, filename, mimeType) {
  if (typeof document === 'undefined' || typeof Blob === 'undefined') return false;
  const blob = new Blob([content], { type: mimeType });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 1500);
  return true;
}
