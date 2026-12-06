/**
 * Study Streak, XP/Freeze Accounting, Badges, Weekly 5+1+1 Day Mode & Lesson Completion Rules.
 * Pure/DOM-free domain module — directly testable with `node --test`.
 */

import { formatDateKey } from '../core/date.js';
import { state } from '../core/state.js';
import { getLessonById, getLessonVocabCount } from '../core/catalog.js';

export const MODE_XP = { full60: 50, tired15: 20, freeze: 0 };
export const MODE_MINS = { full60: 60, tired15: 15, freeze: 0 };

export const BADGES = [
  { id: 'b1', name: 'Khởi hành (1 buổi)', req: s => s.totalSessions >= 1, icon: 'sparkles' },
  { id: 'b2', name: 'Tuần đầu (7 ngày)', req: s => s.bestStreak >= 7, icon: 'flame' },
  { id: 'b3', name: 'Bền bỉ (14 ngày)', req: s => s.bestStreak >= 14, icon: 'shield' },
  { id: 'b4', name: 'Thói quen (30 ngày)', req: s => s.bestStreak >= 30, icon: 'crown' },
  { id: 'b5', name: 'Lên bài (3 chặng)', req: s => s.completedUnitsCount >= 3, icon: 'book-marked' },
  { id: 'b6', name: 'Chăm ôn (10 thẻ)', req: s => s.reviewedCards >= 10, icon: 'layers' }
];

export function setDateMode(key, nextMode, targetState = state) {
  const prev = targetState.checkedDates[key] || null;
  const prevMode = prev ? prev.mode : null;
  if (prevMode === nextMode) return { ok: true, changed: false };

  if (nextMode === 'freeze' && prevMode !== 'freeze') {
    if (targetState.freezesRemaining <= 0) {
      return { ok: false, reason: 'no_freeze' };
    }
  }

  if (prevMode === 'freeze' && nextMode !== 'freeze') {
    targetState.freezesRemaining += 1;
  }
  if (nextMode === 'freeze' && prevMode !== 'freeze') {
    targetState.freezesRemaining = Math.max(0, targetState.freezesRemaining - 1);
  }

  const prevXp = prevMode ? (MODE_XP[prevMode] || 0) : 0;
  const nextXp = nextMode ? (MODE_XP[nextMode] || 0) : 0;
  targetState.xp = Math.max(0, targetState.xp + (nextXp - prevXp));

  if (nextMode) {
    targetState.checkedDates[key] = { mode: nextMode, minutes: MODE_MINS[nextMode] || 0 };
  } else {
    delete targetState.checkedDates[key];
  }
  return { ok: true, changed: true };
}

function parseLocalNoon(dateKey) {
  const [y, m, d] = dateKey.split('-').map(Number);
  return new Date(y, m - 1, d, 12, 0, 0, 0);
}

export function computeMetrics(targetState = state, now = new Date()) {
  const checked = targetState.checkedDates || {};
  const keys = Object.keys(checked).sort();
  let totalSessions = 0;
  let totalMinutes = 0;

  keys.forEach(k => {
    const item = checked[k];
    if (item && item.mode !== 'freeze') {
      totalSessions += 1;
      totalMinutes += (item.minutes || 0);
    }
  });

  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 12, 0, 0, 0);
  const cursor = new Date(today);
  if (!checked[formatDateKey(cursor)]) cursor.setDate(cursor.getDate() - 1);
  let currentStreak = 0;
  while (checked[formatDateKey(cursor)]) {
    const rec = checked[formatDateKey(cursor)];
    if (rec.mode !== 'freeze') currentStreak += 1;
    cursor.setDate(cursor.getDate() - 1);
  }

  let bestStreak = 0;
  let run = 0;
  let prevDate = null;
  keys.forEach(k => {
    const d = parseLocalNoon(k);
    const rec = checked[k];
    const inc = rec && rec.mode !== 'freeze' ? 1 : 0;
    if (prevDate) {
      const diff = Math.round((d - prevDate) / 86400000);
      if (diff === 1) run += inc;
      else if (diff > 1) run = inc;
    } else {
      run = inc;
    }
    if (run > bestStreak) bestStreak = run;
    prevDate = d;
  });

  return {
    totalSessions,
    totalMinutes,
    currentStreak,
    bestStreak,
    completedUnitsCount: Object.values(targetState.completedUnits || {}).filter(Boolean).length,
    reviewedCards: Object.keys(targetState.cardRatings || {}).length
  };
}

export function getRankTitle(xp) {
  if (xp >= 1500) return 'Chiến binh HSK 3';
  if (xp >= 700) return 'Học viên HSK 2';
  if (xp >= 250) return 'Giữ chuỗi HSK 1';
  return 'Tân binh HSK 1';
}

export function getDayModeInfo(dayOfWeek = new Date().getDay(), hidePinyin = state.hidePinyin) {
  if (dayOfWeek === 5) {
    return {
      visible: true,
      text: hidePinyin
        ? 'Thứ 6 · Đang bật Cai Pinyin & ưu tiên Nói 90s'
        : 'Thứ 6 · Nhịp Cai Pinyin & Nói 90s',
      action: hidePinyin ? '' : 'enable-hide-pinyin',
      actionLabel: hidePinyin ? '' : 'Bật Cai Pinyin'
    };
  }
  if (dayOfWeek === 6) {
    return {
      visible: true,
      text: 'Thứ 7 · Mini-test & ôn bù cuối tuần',
      action: 'open-minitest',
      actionLabel: 'Làm Mini-test'
    };
  }
  if (dayOfWeek === 0) {
    return {
      visible: true,
      text: 'Chủ nhật · Nghỉ chủ động (ôn nhẹ hoặc nghe Chặng 4)',
      action: '',
      actionLabel: ''
    };
  }
  return { visible: false, text: '', action: '', actionLabel: '' };
}

export function getLessonCompletionStatus(unitId, targetState = state, lessonObj = getLessonById(unitId)) {
  const prog = (targetState.lessonProgress && targetState.lessonProgress[unitId]) || {};
  const alreadyDone = !!(targetState.completedUnits && targetState.completedUnits[unitId]);
  if (!lessonObj) {
    return { doneCount: alreadyDone ? 1 : 0, totalCount: 1, allMet: alreadyDone, steps: [] };
  }
  const steps = [];
  const vocabCount = getLessonVocabCount(lessonObj);
  if (vocabCount > 0) {
    steps.push({ key: 'srs', label: 'Đẩy từ vào SRS', done: alreadyDone || !!prog.pushedSrs });
  }
  const gList = Array.isArray(lessonObj.grammar) ? lessonObj.grammar : [];
  if (gList.length) {
    const doneG = gList.filter(g => targetState.lessonGrammarDone && targetState.lessonGrammarDone[g.id]).length;
    steps.push({ key: 'grammar', label: `Nắm ngữ pháp (${doneG}/${gList.length})`, done: alreadyDone || doneG === gList.length });
  } else if (Array.isArray(lessonObj.grammarIds) && lessonObj.grammarIds.length) {
    // Slim index entry fallback: derive progress straight from the slim
    // grammarIds list so the Roadmap badge math stays accurate even when the
    // per-level lessons file hasn't hydrated `lesson.grammar` yet.
    const doneG = lessonObj.grammarIds.filter(id => targetState.lessonGrammarDone && targetState.lessonGrammarDone[id]).length;
    const total = lessonObj.grammarIds.length;
    steps.push({ key: 'grammar', label: `Nắm ngữ pháp (${doneG}/${total})`, done: alreadyDone || doneG === total });
  }
  const isPhonetics = lessonObj.type === 'phonetics';
  const hasPhonetics = isPhonetics && (Array.isArray(lessonObj.miniCheck) ? lessonObj.miniCheck.length : (Number.isInteger(lessonObj.miniCheckCount) ? lessonObj.miniCheckCount : 0)) > 0;
  if (hasPhonetics) {
    steps.push({ key: 'phonetics', label: 'Đạt Phân biệt nhanh Tự Âm', done: alreadyDone || !!prog.phoneticsPassed });
  }
  const dialogueCount = Array.isArray(lessonObj.dialogue) ? lessonObj.dialogue.length : (Number.isInteger(lessonObj.dialogueCount) ? lessonObj.dialogueCount : 0);
  if (dialogueCount > 0) {
    steps.push({ key: 'dialogue', label: 'Nghe hội thoại mẫu', done: alreadyDone || !!prog.dialogueListened });
  }
  const doneCount = steps.filter(s => s.done).length;
  const totalCount = steps.length || 1;
  return { doneCount, totalCount, allMet: steps.length > 0 && doneCount === steps.length, steps };
}
