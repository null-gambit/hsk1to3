/**
 * Saturday Mini-test & Milestone Quiz Modal UI (src/features/quiz-modal.js).
 */

import { state, saveState, notifyState } from '../core/state.js';
import { getAllCards } from '../core/catalog.js';
import { generateMiniTestQuestions, pushWrongCardsToSrs } from '../domain/quiz-engine.js';
import { renderFlashcards } from './flashcards-view.js';
import { speakZh } from '../core/audio.js';
import { openModal, closeModal } from '../core/modal.js';
import { escapeHtml, getTodayKey, showToast, refreshIcons } from '../core/dom.js';

let quizQuestions = [];
let quizIndex = 0;
let quizScore = 0;
let quizWrongCards = [];
let quizAnswered = false;

export function startMiniTest() {
  quizQuestions = generateMiniTestQuestions(getAllCards(), state.activeLevel, 10);
  quizIndex = 0;
  quizScore = 0;
  quizWrongCards = [];
  quizAnswered = false;
  openModal('quiz-modal');
  renderMiniTest();
}

export function renderMiniTest() {
  if (typeof document === 'undefined') return;
  const body = document.getElementById('quiz-body');
  const prog = document.getElementById('quiz-progress-label');
  if (!body || !prog) return;

  if (quizQuestions.length === 0) {
    prog.textContent = 'Chưa tải kho thẻ';
    body.innerHTML = '<div class="p-4 rounded-2xl lacquer-inset text-center text-xs text-muted">Đang tải dữ liệu thẻ từ vựng...</div>';
    return;
  }

  if (quizIndex >= quizQuestions.length) {
    prog.textContent = `Hoàn thành · ${quizScore}/${quizQuestions.length} câu đúng`;
    body.innerHTML = `
      <div class="p-4 rounded-2xl lacquer-inset text-center space-y-1.5">
        <div class="text-3xl font-bold font-mono text-jade">${quizScore}/${quizQuestions.length}</div>
        <div class="text-xs font-semibold">${quizScore >= 8 ? 'Rất chắc bài! (+20 XP)' : 'Cố lên, ôn lại các từ nhầm bên dưới nhé (+20 XP)'}</div>
      </div>
      ${quizWrongCards.length ? `
        <div class="space-y-1.5">
          <div class="text-[11px] font-semibold text-muted">Từ cần ôn lại (${quizWrongCards.length}):</div>
          <div class="space-y-1 max-h-40 overflow-y-auto">
            ${quizWrongCards.map(c => `
              <div class="p-2 rounded-xl lacquer-inset flex items-center justify-between gap-2 text-xs">
                <span class="font-zh font-bold">${escapeHtml(c.hanzi)}</span>
                <span class="font-mono text-[11px] text-gold">${escapeHtml(c.pinyin)}</span>
                <span class="text-muted truncate">${escapeHtml(c.meaning)}</span>
              </div>
            `).join('')}
          </div>
          <button type="button" data-quiz-action="push-wrong-srs" class="w-full h-10 rounded-xl bg-goldSolid text-lacquer text-xs font-bold active:scale-[0.98] transition">Đẩy từ sai về ôn lại ngay</button>
        </div>
      ` : ''}
      <button type="button" data-quiz-action="restart-quiz" class="w-full h-10 rounded-xl border border-hair text-xs font-semibold text-muted active:scale-95 transition">Làm đề mới</button>
    `;
    refreshIcons();
    return;
  }

  const q = quizQuestions[quizIndex];
  prog.textContent = `Câu ${quizIndex + 1} / ${quizQuestions.length} · ${state.activeLevel.toUpperCase()}`;
  const promptHtml = q.type === 0
    ? `<div class="text-center space-y-2 py-2">
         <div class="text-[11px] text-muted">Nghe phát âm và chọn nghĩa đúng</div>
         <button type="button" data-quiz-action="speak-q" class="h-11 px-5 rounded-2xl bg-jade/15 border border-jade/40 text-jade text-xs font-bold inline-flex items-center gap-2 active:scale-95 transition"><i data-lucide="volume-2" class="w-4 h-4"></i>Nghe từ này</button>
       </div>`
    : q.type === 1
      ? `<div class="text-center space-y-1 py-2">
           <div class="text-[11px] text-muted">Nhìn chữ Hán (ẩn Pinyin) chọn nghĩa đúng</div>
           <div class="font-zh text-4xl font-bold py-1">${escapeHtml(q.card.hanzi)}</div>
         </div>`
      : `<div class="text-center space-y-1 py-2">
           <div class="text-[11px] text-muted">Chọn đúng chữ Hán cho nghĩa sau</div>
           <div class="text-lg font-bold text-gold py-1">${escapeHtml(q.card.meaning)}</div>
         </div>`;

  body.innerHTML = `
    <div class="p-3 rounded-2xl lacquer-inset">${promptHtml}</div>
    <div class="grid grid-cols-1 gap-2">
      ${q.options.map(opt => {
        let cls = 'border-hair lacquer-inset';
        if (quizAnswered) {
          if (opt.id === q.answerId) cls = 'border-jade bg-jade/20 text-jade font-bold';
          else if (opt.id === q.pickedId) cls = 'border-danger/70 bg-danger/15 text-danger';
        }
        return `<button type="button" data-quiz-action="pick-opt" data-oid="${escapeHtml(opt.id)}" ${quizAnswered ? 'disabled' : ''} class="w-full min-h-[44px] px-3.5 py-2 rounded-xl border text-left ${q.type === 2 ? 'font-zh text-base text-center' : 'text-xs'} font-semibold transition active:scale-[0.99] ${cls}">${escapeHtml(opt.label)}</button>`;
      }).join('')}
    </div>
    ${quizAnswered ? `
      <button type="button" data-quiz-action="next-q" class="w-full h-10 rounded-xl bg-jadeSolid text-ivory text-xs font-bold active:scale-[0.98] transition">${quizIndex === quizQuestions.length - 1 ? 'Xem kết quả' : 'Câu tiếp theo →'}</button>
    ` : ''}
  `;
  refreshIcons();
  if (q.type === 0 && !quizAnswered) speakZh(q.card.hanzi, 0.85, null, 'general');
}

export function bindQuizModalEvents() {
  const openQuizBtn = document.getElementById('btn-open-minitest');
  if (openQuizBtn) openQuizBtn.addEventListener('click', () => startMiniTest());
  const closeQuizBtn = document.getElementById('btn-close-quiz');
  if (closeQuizBtn) closeQuizBtn.addEventListener('click', () => closeModal('quiz-modal'));

  const quizBody = document.getElementById('quiz-body');
  if (!quizBody) return;

  quizBody.addEventListener('click', e => {
    const btn = e.target.closest('[data-quiz-action]');
    if (!btn) return;
    const act = btn.dataset.quizAction;

    if (act === 'speak-q') {
      const q = quizQuestions[quizIndex];
      if (q) speakZh(q.card.hanzi, 0.85, null, 'general');
      return;
    }
    if (act === 'pick-opt' && !quizAnswered) {
      const q = quizQuestions[quizIndex];
      if (!q) return;
      q.pickedId = btn.dataset.oid;
      quizAnswered = true;
      if (q.pickedId === q.answerId) quizScore += 1;
      else quizWrongCards.push(q.card);
      renderMiniTest();
      return;
    }
    if (act === 'next-q') {
      quizIndex += 1;
      quizAnswered = false;
      if (quizIndex >= quizQuestions.length) {
        state.xp += 20;
        state.quizHistory = Array.isArray(state.quizHistory) ? state.quizHistory : [];
        state.quizHistory.push({ date: getTodayKey(), level: state.activeLevel, score: quizScore, total: quizQuestions.length });
        saveState();
        notifyState('stats');
      }
      renderMiniTest();
      return;
    }
    if (act === 'push-wrong-srs') {
      state.srs = pushWrongCardsToSrs(quizWrongCards, state.srs, getTodayKey());
      saveState();
      renderFlashcards();
      showToast(`Đã đẩy ${quizWrongCards.length} từ sai về hàng đợi SRS hôm nay!`);
      closeModal('quiz-modal');
      return;
    }
    if (act === 'restart-quiz') {
      startMiniTest();
    }
  });
}
