/**
 * Stage 2 (Bài mới — Input): Phonetics, Radicals & Standard Lesson Renderer (src/features/stage-input.js).
 */

import { state, saveState, notifyState, TOPICS } from '../core/state.js';
import {
  getActiveUnitInfo,
  getLessonById,
  getAllUnitsOrdered,
  getCardById,
  getLessonVocabCards,
  getLessonVocabIds,
  loadLevelDeck
} from '../core/catalog.js';
import { defaultSrs } from '../domain/srs.js';
import { getLessonCompletionStatus } from '../domain/streak.js';
import { checkAndAutoCompleteLesson } from './roadmap-view.js';
import { speakZh, registerSpeechChannelPreempt } from '../core/audio.js';
import { escapeHtml, getTodayKey, showToast } from '../core/dom.js';

let phoneticsAnswers = {};
let listenedDlgLines = {};
let dlgSeqTimer = null;

export function stopDialogueSequence() {
  if (dlgSeqTimer) {
    clearTimeout(dlgSeqTimer);
    dlgSeqTimer = null;
  }
}

registerSpeechChannelPreempt('dialogue', () => {
  stopDialogueSequence();
});

export function resetStageInputSession() {
  stopDialogueSequence();
  phoneticsAnswers = {};
  listenedDlgLines = {};
}

export function buildStageInputHtml() {
  const info = getActiveUnitInfo();
  const lesson = getLessonById(info.unit.id);
  const lvLabel = info.level.toUpperCase();
  const allUnits = getAllUnitsOrdered();
  const curUnitIdx = Math.max(0, allUnits.findIndex(x => x.u.id === info.unit.id));
  const isUnitDone = !!state.completedUnits[info.unit.id];
  const hidePy = state.hidePinyin;

  let specialHtml = '';
  if (lesson && lesson.type === 'phonetics' && Array.isArray(lesson.pairs)) {
    specialHtml = `
      <div class="space-y-2">
        <div class="text-[11px] font-semibold text-gold">So sánh âm &amp; thanh điệu (chạm để nghe)</div>
        <div class="grid grid-cols-2 gap-1.5">
          ${lesson.pairs.map(p => `
            <button type="button" data-ws-action="speak-text" data-text="${escapeHtml(p.hanzi)}" class="p-2.5 rounded-xl lacquer-inset text-left space-y-0.5 active:scale-95 transition">
              <div class="flex items-center justify-between gap-1">
                <span class="font-zh text-sm font-bold">${escapeHtml(p.hanzi)}</span>
                <span class="font-mono text-[11px] text-jade">${escapeHtml(p.pinyin)}</span>
              </div>
              <div class="text-[10px] text-muted truncate">${escapeHtml(p.label)} · ${escapeHtml(p.meaning)}</div>
            </button>
          `).join('')}
        </div>
        ${Array.isArray(lesson.miniCheck) && lesson.miniCheck.length ? `
          <div class="p-3 rounded-2xl border border-hair space-y-2">
            <div class="text-[11px] font-semibold">Phân biệt nhanh Tự Âm (${lesson.miniCheck.length} câu)</div>
            ${lesson.miniCheck.map((q, qi) => {
              const chosen = phoneticsAnswers[`${lesson.id}_${qi}`];
              return `
                <div class="space-y-1.5 pt-1.5 ${qi > 0 ? 'border-t border-hair/60' : ''}">
                  <div class="flex items-center justify-between gap-2">
                    <span class="text-[11px] text-muted">${qi + 1}. ${escapeHtml(q.prompt)}</span>
                    <button type="button" data-ws-action="speak-text" data-text="${escapeHtml(q.speak)}" class="px-2 py-1 rounded-lg bg-jade/15 text-jade text-[10px] font-bold shrink-0">Nghe</button>
                  </div>
                  <div class="flex flex-wrap gap-1.5">
                    ${q.options.map((opt, oi) => {
                      let cls = 'border-hair lacquer-inset';
                      if (chosen !== undefined) {
                        if (oi === q.answer) cls = 'border-jade bg-jade/20 text-jade font-bold';
                        else if (oi === chosen) cls = 'border-danger/70 bg-danger/15 text-danger';
                      }
                      return `<button type="button" data-ws-action="phonetics-pick" data-qkey="${escapeHtml(lesson.id)}_${qi}" data-opt="${oi}" class="px-2.5 py-1 rounded-lg border text-[11px] font-mono ${cls}">${escapeHtml(opt)}</button>`;
                    }).join('')}
                  </div>
                </div>
              `;
            }).join('')}
          </div>
        ` : ''}
      </div>
    `;
  } else if (lesson && lesson.type === 'radicals' && Array.isArray(lesson.radicals)) {
    specialHtml = `
      <div class="space-y-2">
        <div class="text-[11px] font-semibold text-gold">15 bộ thủ cốt lõi (chạm để nghe ví dụ)</div>
        <div class="grid grid-cols-3 gap-1.5">
          ${lesson.radicals.map(r => `
            <button type="button" data-ws-action="speak-text" data-text="${escapeHtml(r.ex)}" class="p-2 rounded-xl lacquer-inset text-center space-y-0.5 active:scale-95 transition">
              <div class="font-zh text-lg font-bold text-jade">${escapeHtml(r.char)}</div>
              <div class="text-[10px] font-semibold truncate">${escapeHtml(r.hv)}</div>
              <div class="text-[9px] text-muted truncate">${escapeHtml(r.meaning)} (${escapeHtml(r.ex)})</div>
            </button>
          `).join('')}
        </div>
      </div>
    `;
  }

  const vocabList = lesson ? getLessonVocabCards(lesson) : [];
  const grammarList = lesson && Array.isArray(lesson.grammar) ? lesson.grammar : [];
  const dialogueList = lesson && Array.isArray(lesson.dialogue) ? lesson.dialogue : [];
  const st = getLessonCompletionStatus(info.unit.id);

  return `
    <div class="flex items-center justify-between gap-2">
      <div class="min-w-0">
        <div class="text-[11px] font-mono uppercase tracking-wider text-gold font-semibold">Chặng 2 · ${lvLabel} · ${escapeHtml(info.unit.week)}</div>
        <div class="text-sm font-bold mt-0.5 leading-snug">${escapeHtml(info.unit.title)}</div>
      </div>
      <div class="flex items-center gap-1 shrink-0">
        <button type="button" data-ws-action="lesson-nav" data-dir="-1" ${curUnitIdx <= 0 ? 'disabled' : ''} aria-label="Bài trước" class="w-11 h-11 rounded-xl border border-hair flex items-center justify-center text-muted disabled:opacity-35" title="Bài trước"><i data-lucide="chevron-left" class="w-4 h-4"></i></button>
        <button type="button" data-ws-action="lesson-nav" data-dir="1" ${curUnitIdx >= allUnits.length - 1 ? 'disabled' : ''} aria-label="Bài kế" class="w-11 h-11 rounded-xl border border-hair flex items-center justify-center text-muted disabled:opacity-35" title="Bài kế"><i data-lucide="chevron-right" class="w-4 h-4"></i></button>
      </div>
    </div>

    ${specialHtml}

    ${vocabList.length ? `
      <div class="space-y-1.5">
        <div class="flex items-center justify-between">
          <span class="text-[11px] font-semibold text-muted">Từ vựng trọng tâm (${vocabList.length} từ)</span>
          <button type="button" data-ws-action="push-lesson-srs" class="px-2.5 py-1 rounded-lg bg-gold/15 border border-gold/35 text-[10px] font-bold text-gold active:scale-95 transition">+ Đẩy vào hàng đợi SRS</button>
        </div>
        <div class="space-y-1.5">
          ${vocabList.map(v => `
            <div class="p-2.5 rounded-xl lacquer-inset flex items-center justify-between gap-2">
              <div class="min-w-0">
                <div class="flex items-baseline gap-2 flex-wrap">
                  <span class="font-zh text-base font-bold">${escapeHtml(v.hanzi)}</span>
                  ${hidePy ? '' : `<span class="font-mono text-xs text-gold">${escapeHtml(v.pinyin)}</span>`}
                  <span class="text-xs font-medium">${escapeHtml(v.meaning)}</span>
                </div>
                ${v.hanviet ? `<div class="text-[10px] text-muted">Hán–Việt: ${escapeHtml(v.hanviet)}</div>` : ''}
              </div>
              <button type="button" data-ws-action="speak-text" data-text="${escapeHtml(v.hanzi)}" aria-label="Nghe phát âm" class="w-11 h-11 rounded-xl border border-hair flex items-center justify-center text-muted hover:text-jade shrink-0" title="Nghe phát âm"><i data-lucide="volume-2" class="w-3.5 h-3.5"></i></button>
            </div>
          `).join('')}
        </div>
      </div>
    ` : ''}

    ${grammarList.length ? `
      <div class="space-y-1.5">
        <div class="text-[11px] font-semibold text-muted">Ngữ pháp cốt lõi</div>
        ${grammarList.map(g => {
          const gChecked = !!(state.lessonGrammarDone && state.lessonGrammarDone[g.id]);
          return `
            <div class="p-3 rounded-2xl border ${gChecked ? 'border-jade/45 bg-jade/10' : 'border-hair'} space-y-1.5">
              <label class="flex items-start gap-2 cursor-pointer">
                <input type="checkbox" data-ws-grammar="${escapeHtml(g.id)}" ${gChecked ? 'checked' : ''} class="mt-0.5 w-4 h-4 accent-jadeSolid rounded shrink-0">
                <div class="min-w-0 flex-1">
                  <div class="text-xs font-bold">${escapeHtml(g.title)}</div>
                  <div class="font-mono text-[11px] text-gold mt-0.5">${escapeHtml(g.formula)}</div>
                </div>
              </label>
              <p class="text-[11px] text-muted leading-relaxed">${escapeHtml(g.note)}</p>
              ${(g.examples || []).map(ex => `
                <div class="p-2 rounded-xl lacquer-inset flex items-center justify-between gap-2">
                  <div class="min-w-0">
                    <div class="font-zh text-xs font-semibold">${escapeHtml(ex.zh)}</div>
                    ${hidePy ? '' : `<div class="font-mono text-[10px] text-muted">${escapeHtml(ex.py)}</div>`}
                    <div class="text-[11px] text-muted">${escapeHtml(ex.vi)}</div>
                  </div>
                  <button type="button" data-ws-action="speak-text" data-text="${escapeHtml(ex.zh)}" aria-label="Nghe phát âm" title="Nghe phát âm" class="w-11 h-11 flex items-center justify-center rounded-xl text-muted hover:text-jade shrink-0"><i data-lucide="volume-2" class="w-4 h-4"></i></button>
                </div>
              `).join('')}
            </div>
          `;
        }).join('')}
      </div>
    ` : ''}

    ${dialogueList.length ? `
      <div class="space-y-1.5">
        <div class="flex items-center justify-between">
          <span class="text-[11px] font-semibold text-muted">Hội thoại mini (${dialogueList.length} câu)</span>
          <button type="button" data-ws-action="speak-dialogue" class="px-2 py-1 rounded-lg border border-hair text-[10px] font-semibold text-muted inline-flex items-center gap-1 active:scale-95 transition"><i data-lucide="volume-2" class="w-3 h-3"></i>Nghe cả đoạn</button>
        </div>
        <div class="space-y-1.5">
          ${dialogueList.map((line, di) => `
            <div class="p-2.5 rounded-xl lacquer-inset flex items-start justify-between gap-2">
              <div class="min-w-0 flex-1">
                <div class="font-zh text-xs font-semibold"><span class="font-mono text-[10px] text-gold mr-1.5">${escapeHtml(line.speaker)}:</span>${escapeHtml(line.zh)}</div>
                ${hidePy ? '' : `<div class="font-mono text-[10px] text-muted mt-0.5">${escapeHtml(line.py)}</div>`}
                <div class="text-[11px] text-muted">${escapeHtml(line.vi)}</div>
              </div>
              <button type="button" data-ws-action="speak-text" data-dlg-idx="${di}" data-text="${escapeHtml(line.zh)}" aria-label="Nghe câu hội thoại" title="Nghe phát âm" class="w-11 h-11 flex items-center justify-center rounded-xl text-muted hover:text-jade shrink-0"><i data-lucide="volume-2" class="w-4 h-4"></i></button>
            </div>
          `).join('')}
        </div>
      </div>
    ` : ''}

    <div class="p-3 rounded-2xl border ${isUnitDone ? 'border-jade/50 bg-jade/12' : 'border-hair lacquer-inset'} space-y-2">
      <div class="flex items-center justify-between gap-2">
        <span class="text-[11px] font-bold ${isUnitDone ? 'text-jade' : ''}">${isUnitDone ? 'Đã tự động hoàn thành bài (+30 XP) ✓' : 'Tự động tích Lộ trình khi xong:'}</span>
        <span class="font-mono text-[10px] font-semibold text-gold">${st.doneCount}/${st.totalCount}</span>
      </div>
      <div class="flex flex-wrap gap-1.5">
        ${st.steps.map(s => `<span class="px-2 py-0.5 rounded-lg text-[10px] font-semibold ${s.done ? 'bg-jade/20 text-jade' : 'bg-inset/70 text-muted'}">${s.done ? '✓ ' : '○ '}${escapeHtml(s.label)}</span>`).join('')}
      </div>
    </div>
  `;
}

export function handleStageInputChange(e, requestRender) {
  const gcb = e.target && e.target.closest('[data-ws-grammar]');
  if (!gcb) return false;
  const gid = gcb.dataset.wsGrammar;
  state.lessonGrammarDone = state.lessonGrammarDone || {};
  if (gcb.checked) state.lessonGrammarDone[gid] = true;
  else delete state.lessonGrammarDone[gid];
  saveState();
  const info = getActiveUnitInfo();
  checkAndAutoCompleteLesson(info.unit.id);
  notifyState(TOPICS.ROADMAP);
  requestRender(true);
  return true;
}

export async function handleStageInputClick(act, btn, requestRender, onUnitNavigated) {
  if (act === 'speak-text') {
    stopDialogueSequence();
    const txt = btn.dataset.text || '';
    if (txt && !speakZh(txt, 0.85, null, 'general')) {
      showToast('Trình duyệt không hỗ trợ đọc tiếng Trung.');
    }
    if (btn.dataset.dlgIdx != null) {
      const info = getActiveUnitInfo();
      const lesson = getLessonById(info.unit.id);
      const dlgLen = (lesson && Array.isArray(lesson.dialogue)) ? lesson.dialogue.length : 0;
      if (dlgLen > 0) {
        if (!listenedDlgLines[info.unit.id]) listenedDlgLines[info.unit.id] = new Set();
        listenedDlgLines[info.unit.id].add(Number(btn.dataset.dlgIdx));
        if (listenedDlgLines[info.unit.id].size >= dlgLen && !(state.lessonProgress[info.unit.id] && state.lessonProgress[info.unit.id].dialogueListened)) {
          state.lessonProgress[info.unit.id] = Object.assign({}, state.lessonProgress[info.unit.id], { dialogueListened: true });
          saveState();
          notifyState(TOPICS.ROADMAP);
          checkAndAutoCompleteLesson(info.unit.id);
          requestRender(true);
        }
      }
    }
    return true;
  }

  if (act === 'phonetics-pick') {
    const qk = btn.dataset.qkey;
    const oi = Number(btn.dataset.opt);
    if (qk) {
      phoneticsAnswers[qk] = oi;
      const info = getActiveUnitInfo();
      const lesson = getLessonById(info.unit.id);
      if (lesson && Array.isArray(lesson.miniCheck) && lesson.miniCheck.length) {
        const allCorrect = lesson.miniCheck.every((q, qi) => phoneticsAnswers[`${lesson.id}_${qi}`] === q.answer);
        if (allCorrect) {
          state.lessonProgress = state.lessonProgress || {};
          state.lessonProgress[info.unit.id] = Object.assign({}, state.lessonProgress[info.unit.id], { phoneticsPassed: true });
          saveState();
          notifyState(TOPICS.ROADMAP);
          checkAndAutoCompleteLesson(info.unit.id);
        }
      }
      requestRender(true);
    }
    return true;
  }

  if (act === 'lesson-nav') {
    const dir = Number(btn.dataset.dir) || 0;
    const allUnits = getAllUnitsOrdered();
    const idx = Math.max(0, allUnits.findIndex(x => x.u.id === state.activeLessonId));
    const next = allUnits[idx + dir];
    if (next) {
      state.activeLessonId = next.u.id;
      state.activeLevel = next.lv;
      await loadLevelDeck(next.lv);
      if (typeof onUnitNavigated === 'function') onUnitNavigated();
      saveState();
      notifyState(TOPICS.ROADMAP);
      requestRender(true);
    }
    return true;
  }

  if (act === 'push-lesson-srs') {
    const info = getActiveUnitInfo();
    const lesson = getLessonById(info.unit.id);
    const vocabIds = lesson ? getLessonVocabIds(lesson) : [];
    if (!vocabIds.length) return true;
    const today = getTodayKey();
    state.srs = state.srs || {};
    state.customCards = state.customCards || [];
    vocabIds.forEach(cid => {
      // Single Source of Truth: the card lives in CatalogStore; only fall back
      // to customCards if a malformed lesson referenced an id missing from
      // every deck (defensive for hand-edited curricula).
      if (!getCardById(cid)) {
        const inline = (lesson.vocab || []).find(v => v && v.id === cid);
        if (inline && inline.hanzi) {
          state.customCards.push({
            id: cid,
            level: info.level,
            hanzi: String(inline.hanzi),
            pinyin: String(inline.pinyin || ''),
            meaning: String(inline.meaning || ''),
            hanviet: String(inline.hanviet || ''),
            example: String(inline.example || '')
          });
        }
      }
      const cur = state.srs[cid] || defaultSrs(today);
      cur.dueDate = today;
      state.srs[cid] = cur;
    });
    state.lessonProgress = state.lessonProgress || {};
    state.lessonProgress[info.unit.id] = Object.assign({}, state.lessonProgress[info.unit.id], { pushedSrs: true });
    saveState();
    notifyState(TOPICS.SRS);
    notifyState(TOPICS.ROADMAP);
    if (!checkAndAutoCompleteLesson(info.unit.id)) {
      showToast(`Đã đẩy ${vocabIds.length} từ bài này vào hàng đợi SRS hôm nay!`);
    }
    requestRender(true);
    return true;
  }

  if (act === 'speak-dialogue') {
    stopDialogueSequence();
    const info = getActiveUnitInfo();
    const lesson = getLessonById(info.unit.id);
    if (lesson && Array.isArray(lesson.dialogue) && lesson.dialogue.length) {
      const lines = lesson.dialogue.map(d => d.zh).filter(Boolean);
      let lineIdx = 0;
      const playNextLine = () => {
        if (lineIdx >= lines.length) return;
        const ok = speakZh(lines[lineIdx], 0.85, finished => {
          if (!finished) return;
          lineIdx += 1;
          if (lineIdx < lines.length) {
            dlgSeqTimer = setTimeout(playNextLine, 450);
          }
        }, 'dialogue');
        if (!ok && lineIdx === 0) showToast('Trình duyệt không hỗ trợ đọc tiếng Trung.');
      };
      playNextLine();
      state.lessonProgress = state.lessonProgress || {};
      state.lessonProgress[info.unit.id] = Object.assign({}, state.lessonProgress[info.unit.id], { dialogueListened: true });
      saveState();
      notifyState(TOPICS.ROADMAP);
      checkAndAutoCompleteLesson(info.unit.id);
      requestRender(true);
    }
    return true;
  }

  return false;
}
