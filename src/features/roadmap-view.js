/**
 * Roadmap View & Auto-Completion Progress (src/features/roadmap-view.js).
 * Reads all level & unit metadata exclusively from CatalogStore (Single Source of Truth).
 */

import { state, saveState, notifyState } from '../core/state.js';
import {
  getAvailableLevels,
  getLevelMeta,
  getUnitsForLevel,
  getGrammarTotals,
  getLessonsMap,
  loadLevelDeck
} from '../core/catalog.js';
import { getLessonCompletionStatus } from '../domain/streak.js';
import { escapeHtml, showToast, refreshIcons, triggerConfetti } from '../core/dom.js';

export function renderRoadmap() {
  if (typeof document === 'undefined') return;

  const switcherEl = document.getElementById('roadmap-level-switcher');
  const levels = getAvailableLevels();
  if (switcherEl) {
    switcherEl.style.gridTemplateColumns = `repeat(${levels.length}, minmax(0, 1fr))`;
    switcherEl.innerHTML = levels.map(lv => {
      const meta = getLevelMeta(lv);
      const isAct = lv === state.activeLevel;
      return `<button type="button" data-level="${escapeHtml(lv)}" class="level-btn py-2 rounded-xl transition ${
        isAct ? 'bg-card text-gold shadow-sm' : 'text-muted'
      }">${escapeHtml(meta.title)}</button>`;
    }).join('');
  }

  const data = getLevelMeta(state.activeLevel);
  const units = getUnitsForLevel(state.activeLevel);

  const summaryEl = document.getElementById('level-summary');
  if (summaryEl) {
    summaryEl.innerHTML = `
      <div class="p-3 rounded-xl lacquer-inset"><div class="text-[10px] text-muted">Từ vựng</div><div class="text-sm font-bold text-gold">${escapeHtml(data.vocab)}</div></div>
      <div class="p-3 rounded-xl lacquer-inset"><div class="text-[10px] text-muted">Nhận diện</div><div class="text-sm font-bold">${escapeHtml(data.readChars)}</div></div>
      <div class="p-3 rounded-xl lacquer-inset"><div class="text-[10px] text-muted">Viết tay</div><div class="text-sm font-bold">${escapeHtml(data.writeChars)}</div></div>
      <div class="p-3 rounded-xl lacquer-inset"><div class="text-[10px] text-muted">Kỳ thi</div><div class="text-xs font-bold mt-0.5">${escapeHtml(data.exam)}</div></div>
    `;
  }

  const total = units.length;
  const done = units.filter(u => state.completedUnits[u.id]).length;
  const pct = total > 0 ? Math.round((done / total) * 100) : 0;
  const gTotals = getGrammarTotals();
  const lvNum = state.activeLevel.replace(/\D/g, '') || '1';
  const gPrefix = `g${lvNum}_`;
  const lessonsMap = getLessonsMap();
  const gLessonTotal = Object.values(lessonsMap).reduce((acc, l) => {
    if (!l || l.level !== state.activeLevel) return acc;
    if (Array.isArray(l.grammar)) return acc + l.grammar.length;
    if (Array.isArray(l.grammarIds)) return acc + l.grammarIds.length;
    return acc;
  }, 0) || 1;
  const gDone = Object.keys(state.lessonGrammarDone || {})
    .filter(k => k.startsWith(gPrefix) && state.lessonGrammarDone[k]).length;

  const lpEl = document.getElementById('level-progress-text');
  if (lpEl) {
    lpEl.textContent = `${data.title} (${done}/${total} chặng · Ngữ pháp cốt lõi ${gDone}/${gLessonTotal})`;
    lpEl.title = `Khung chuẩn HSK 3.0 toàn cấp: ${gTotals[state.activeLevel] || data.grammarTotal || 70} điểm ngữ pháp`;
  }
  const pctEl = document.getElementById('level-progress-pct');
  if (pctEl) pctEl.textContent = `${pct}%`;
  const barEl = document.getElementById('level-progress-bar');
  if (barEl) barEl.style.width = `${pct}%`;

  const unitsEl = document.getElementById('roadmap-units');
  if (unitsEl) {
    unitsEl.innerHTML = units.map(u => {
      const checked = !!state.completedUnits[u.id];
      const isActiveLesson = state.activeLessonId === u.id;
      const st = getLessonCompletionStatus(u.id);
      const inProgress = !checked && st.doneCount > 0;
      const badgeHtml = checked
        ? '<span class="w-5 h-5 rounded-full bg-jadeSolid text-ivory flex items-center justify-center shrink-0" aria-label="Đã hoàn thành"><i data-lucide="check" class="w-3 h-3"></i></span>'
        : inProgress
          ? `<span class="w-5 h-5 rounded-full border-2 border-gold text-[9px] font-mono font-bold text-gold flex items-center justify-center shrink-0" aria-label="Đang học">${st.doneCount}</span>`
          : '<span class="w-5 h-5 rounded-full border border-hair shrink-0" aria-label="Chưa học"></span>';
      return `
        <button type="button" data-open-lesson="${escapeHtml(u.id)}" class="open-lesson-btn w-full flex items-center gap-2.5 p-3 min-h-[48px] rounded-2xl border text-left transition active:scale-[0.99] ${
          checked
            ? 'border-jade/45 bg-jade/10'
            : isActiveLesson
              ? 'border-gold/60 bg-gold/10'
              : 'border-hair'
        }">
          ${badgeHtml}
          <span class="font-mono text-[10px] px-1.5 py-0.5 rounded lacquer-inset text-gold font-semibold shrink-0">${escapeHtml(u.week)}</span>
          <span class="text-xs font-medium flex-1 leading-snug ${checked ? 'text-muted' : ''}">${escapeHtml(u.title)}</span>
          ${checked
            ? '<span class="text-[10px] font-mono text-jade font-semibold shrink-0">+30</span>'
            : inProgress
              ? `<span class="text-[10px] font-mono text-gold shrink-0">${st.doneCount}/${st.totalCount}</span>`
              : '<span class="text-[10px] text-muted shrink-0">Học ›</span>'}
        </button>
      `;
    }).join('');
  }
}

export function checkAndAutoCompleteLesson(unitId) {
  if (!unitId) return false;
  if (state.completedUnits && state.completedUnits[unitId]) return false;
  const st = getLessonCompletionStatus(unitId);
  if (st.allMet) {
    state.completedUnits[unitId] = true;
    state.xp += 30;
    saveState();
    notifyState('stats');
    renderRoadmap();
    showToast('Tự động hoàn thành bài học (+30 XP)!');
    triggerConfetti(40, 50);
    return true;
  }
  return false;
}

export function bindRoadmapEvents({ onLevelChanged, onOpenLesson } = {}) {
  const switcherEl = document.getElementById('roadmap-level-switcher');
  if (switcherEl) {
    switcherEl.addEventListener('click', async e => {
      const btn = e.target.closest('.level-btn');
      if (!btn || !btn.dataset.level) return;
      state.activeLevel = btn.dataset.level;
      await loadLevelDeck(state.activeLevel);
      saveState();
      if (typeof onLevelChanged === 'function') onLevelChanged(state.activeLevel);
      renderRoadmap();
      refreshIcons();
    });
  }

  const unitsEl = document.getElementById('roadmap-units');
  if (unitsEl) {
    unitsEl.addEventListener('click', e => {
      const btn = e.target.closest('.open-lesson-btn');
      if (!btn || !btn.dataset.openLesson) return;
      if (typeof onOpenLesson === 'function') onOpenLesson(btn.dataset.openLesson);
    });
  }
}
