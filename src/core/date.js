/**
 * src/core/date.js — Pure date / key formatting helpers (no DOM, no storage).
 *
 * Extracted from dom.js so that domain modules (srs, streak, quiz-engine) can
 * import date helpers without transitively pulling in DOM, toast, confetti, or
 * icon helpers. dom.js re-exports these names for backwards compatibility.
 */

export function formatDateKey(d) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function getTodayKey(now = new Date()) {
  return formatDateKey(now);
}

export function getMonthKey(dateKey) {
  if (!dateKey || typeof dateKey !== 'string') return '';
  const parts = dateKey.split('-');
  if (parts.length < 2) return '';
  return `${parts[0]}-${parts[1]}`;
}

export function isValidMonthKey(value) {
  if (typeof value !== 'string') return false;
  const m = value.match(/^(\d{4})-(\d{2})$/);
  if (!m) return false;
  const monthNum = Number(m[2]);
  return monthNum >= 1 && monthNum <= 12;
}

export function addDays(baseDate, days) {
  const d = new Date(baseDate);
  d.setDate(d.getDate() + days);
  return d;
}
