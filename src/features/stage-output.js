/**
 * Stage 3 (Thực hành — Output): Sentence Writing, Phrase Scramble & Subtab Coordinator.
 */

import { state, saveState } from '../core/state.js';
import {
  getAllCards,
  getCardById,
  getCardByHanzi,
  getActiveUnitInfo,
  getLessonById,
  getScrambleSentences,
  getGrammarPatterns
} from '../core/catalog.js';
import { renderFlashcards } from './flashcards-view.js';
import {
  resetHandwritingSession,
  bindHandwritingCanvas,
  buildHandwritingTabHtml,
  handleHandwritingAction
} from './handwriting-canvas.js';
import {
  resetSpeakingSession,
  buildSpeakingTabHtml,
  handleSpeakingAction
} from './speaking-recorder.js';
import { speakZh } from '../core/audio.js';
import { escapeHtml, isPlainObj, getTodayKey, showToast } from '../core/dom.js';

let outputSubTab = (new Date().getDay() === 5) ? 'speak' : 'write';
let outputPromptCards = [];
let outputDraftText = '';
let scrambleIdx = 0;
let scramblePool = [];
let scrambleChosen = [];
let scrambleFeedback = null;

export function invalidateOutputPrompts() {
  outputPromptCards = [];
  scramblePool = [];
}

export function resetStageOutputSession() {
  resetSpeakingSession();
  resetHandwritingSession();
  outputPromptCards = [];
  outputDraftText = '';
  scrambleIdx = 0;
  scramblePool = [];
  scrambleChosen = [];
  scrambleFeedback = null;
}

function pickOutputTargetCards(forceShuffle) {
  if (!forceShuffle && outputPromptCards.length === 3) return outputPromptCards;
  const all = getAllCards();
  const info = getActiveUnitInfo();
  const lesson = getLessonById(info.unit.id);
  const lessonCards = ((lesson && lesson.vocab) || []).map(v => getCardById(v.id) || {
    id: v.id || `l_${info.unit.id}_${v.hanzi}`,
    level: info.level,
    hanzi: v.hanzi,
    pinyin: v.pinyin || '',
    meaning: v.meaning || '',
    hanviet: v.hanviet || '',
    example: v.example || ''
  });
  const today = getTodayKey();
  const usedToday = new Set(
    (Array.isArray(state.dailySentences[today]) ? state.dailySentences[today] : [])
      .map(s => s && s.word).filter(Boolean)
  );
  const rankScore = id => {
    const r = state.cardRatings[id];
    return (r === 'hard' || r === 'again') ? 0 : r === 'good' ? 1 : 2;
  };
  if (!forceShuffle && lessonCards.length >= 3) {
    outputPromptCards = lessonCards.slice().sort((a, b) => {
      const diffUsed = (usedToday.has(a.hanzi) ? 1 : 0) - (usedToday.has(b.hanzi) ? 1 : 0);
      return diffUsed !== 0 ? diffUsed : rankScore(a.id) - rankScore(b.id);
    }).slice(0, 3);
    return outputPromptCards;
  }
  const curIds = new Set(outputPromptCards.map(c => c.id));
  const lvCards = all.filter(c => c.level === info.level);
  const basePool = lessonCards.length >= 4
    ? lessonCards
    : lessonCards.concat(lvCards.filter(c => !lessonCards.some(lc => lc.hanzi === c.hanzi)));
  const pool = basePool.length >= 3 ? basePool : all;
  outputPromptCards = pool.slice().sort((a, b) => {
    if (forceShuffle) {
      const ca = curIds.has(a.id) ? 1 : 0;
      const cb = curIds.has(b.id) ? 1 : 0;
      return ca !== cb ? ca - cb + (Math.random() * 0.4 - 0.2) : Math.random() - 0.5;
    }
    const diff = rankScore(a.id) - rankScore(b.id);
    return diff !== 0 ? diff : Math.random() - 0.5;
  }).slice(0, 3);
  return outputPromptCards;
}

function updateOutputKeywordHighlights(text) {
  if (typeof document === 'undefined') return;
  const val = String(text || '');
  document.querySelectorAll('#stage-workspace .out-kw-chip').forEach(chip => {
    const word = chip.dataset.word || '';
    const matched = word.length > 0 && val.includes(word);
    chip.className = `out-kw-chip inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl border text-xs font-zh font-semibold transition active:scale-95 ${
      matched ? 'border-jade bg-jade/20 text-jade' : 'border-hair lacquer-inset'
    }`;
    const checkEl = chip.querySelector('.kw-check');
    if (checkEl) checkEl.textContent = matched ? ' ✓' : '';
  });
}

function initScrambleItem(forceNext) {
  const list = getScrambleSentences(state.activeLevel);
  if (forceNext) scrambleIdx = (scrambleIdx + 1) % list.length;
  const item = list[scrambleIdx % list.length];
  scrambleChosen = [];
  scrambleFeedback = null;
  const indexed = item.chunks.map((text, idx) => ({ id: idx, text }));
  for (let i = indexed.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    const tmp = indexed[i]; indexed[i] = indexed[j]; indexed[j] = tmp;
  }
  if (indexed.length > 1 && indexed.every((x, i) => x.id === i)) {
    const tmp = indexed[0]; indexed[0] = indexed[1]; indexed[1] = tmp;
  }
  scramblePool = indexed;
  return item;
}

export function buildStageOutputHtml(requestRender) {
  const today = getTodayKey();
  const todayList = Array.isArray(state.dailySentences[today]) ? state.dailySentences[today] : [];
  const countToday = todayList.length;
  const targets = pickOutputTargetCards(false);
  const actInfo = getActiveUnitInfo();
  const actLesson = getLessonById(actInfo.unit.id);
  const lessonPatterns = ((actLesson && actLesson.grammar) || []).slice(0, 4).map(g => ({ label: g.formula, desc: g.title }));
  const patterns = lessonPatterns.length ? lessonPatterns : getGrammarPatterns(state.activeLevel);
  const hidePy = state.hidePinyin || (new Date().getDay() === 5);

  const recentRows = [];
  Object.keys(state.dailySentences || {}).sort().reverse().slice(0, 7).forEach(dk => {
    const arr = Array.isArray(state.dailySentences[dk]) ? state.dailySentences[dk] : [];
    arr.slice().reverse().forEach(item => recentRows.push({ date: dk, item }));
  });

  const showHandwriting = state.activeLevel !== 'hsk1';
  if (!showHandwriting && outputSubTab === 'handwrite') outputSubTab = 'write';

  let subHtml = '';
  if (outputSubTab === 'write') {
    subHtml = `
      <div class="space-y-3">
        <div class="flex items-center justify-between gap-2">
          <span class="text-xs font-semibold">3 từ mục tiêu · ${escapeHtml(actInfo.unit.week)}</span>
          <div class="flex items-center gap-2">
            <span class="text-[11px] font-mono font-semibold ${countToday >= 3 ? 'text-jade' : 'text-gold'}">${countToday}/3 câu</span>
            <button type="button" data-ws-action="shuffle-targets" class="px-2 py-1 rounded-lg border border-hair text-[10px] font-semibold text-muted active:scale-95 transition">Đổi từ</button>
          </div>
        </div>
        <div class="flex flex-wrap gap-1.5">
          ${targets.map(c => `<button type="button" data-ws-action="insert-word" data-word="${escapeHtml(c.hanzi)}" class="out-kw-chip inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl border border-hair lacquer-inset text-xs font-zh font-semibold transition active:scale-95"><span>${escapeHtml(c.hanzi)}</span>${hidePy ? '' : `<span class="text-[10px] font-mono text-muted font-normal">${escapeHtml(c.pinyin)}</span>`}<span class="kw-check"></span></button>`).join('')}
        </div>
        ${patterns.length ? `<div class="flex flex-wrap gap-1.5">${patterns.map(p => `<span class="px-2 py-0.5 rounded-lg bg-gold/10 border border-gold/25 text-[10px] text-gold" title="${escapeHtml(p.desc)}">${escapeHtml(p.label)}</span>`).join('')}</div>` : ''}
        <textarea id="out-sentence-input" rows="2" placeholder="Gõ 1 câu ứng dụng chứa ít nhất 1 từ gợi ý ở trên..." class="w-full rounded-2xl lacquer-inset p-3 text-sm font-zh focus:outline-none focus:border-jade resize-none">${escapeHtml(outputDraftText)}</textarea>
        <div class="flex items-center gap-2">
          <button type="button" data-ws-action="speak-draft" class="h-10 px-3 rounded-xl border border-hair text-xs font-semibold text-muted inline-flex items-center gap-1.5 active:scale-95 transition"><i data-lucide="volume-2" class="w-3.5 h-3.5"></i><span>Nghe câu</span></button>
          <button type="button" data-ws-action="save-sentence" class="flex-1 h-10 rounded-xl bg-jadeSolid text-ivory text-xs font-bold active:scale-[0.98] transition">Lưu câu (+1)</button>
        </div>
        ${recentRows.length ? `
          <div class="pt-3 border-t border-hair/70 space-y-2">
            <div class="text-[11px] font-semibold text-muted">Sổ câu gần đây (${recentRows.length})</div>
            <div class="space-y-1.5 max-h-44 overflow-y-auto pr-0.5">
              ${recentRows.slice(0, 10).map(r => `
                <div class="p-2.5 rounded-xl lacquer-inset flex items-start justify-between gap-2">
                  <div class="min-w-0 flex-1">
                    <div class="flex items-center gap-1.5 mb-0.5"><span class="text-[10px] font-mono text-muted">${escapeHtml(r.date.slice(5))}</span>${r.item.word ? `<span class="px-1.5 py-0.5 rounded bg-jade/15 text-jade text-[10px] font-zh font-semibold">${escapeHtml(r.item.word)}</span>` : ''}</div>
                    <div class="text-xs font-zh leading-snug break-words">${escapeHtml(r.item.text)}</div>
                  </div>
                  <div class="flex items-center gap-1 shrink-0">
                    <button type="button" data-ws-action="play-saved-sentence" data-text="${escapeHtml(r.item.text)}" aria-label="Nghe lại câu" class="w-9 h-9 flex items-center justify-center rounded-xl text-muted hover:text-jade" title="Nghe lại"><i data-lucide="volume-2" class="w-3.5 h-3.5"></i></button>
                    ${r.item.word ? `<button type="button" data-ws-action="pin-example" data-word="${escapeHtml(r.item.word)}" data-text="${escapeHtml(r.item.text)}" aria-label="Gắn làm câu ví dụ cho thẻ SRS" class="w-9 h-9 flex items-center justify-center rounded-xl text-muted hover:text-gold" title="Gắn làm câu ví dụ cho thẻ SRS"><i data-lucide="bookmark-plus" class="w-3.5 h-3.5"></i></button>` : ''}
                    <button type="button" data-ws-action="delete-sentence" data-date="${escapeHtml(r.date)}" data-id="${escapeHtml(r.item.id)}" aria-label="Xóa câu" class="w-9 h-9 flex items-center justify-center rounded-xl text-muted hover:text-danger" title="Xóa câu"><i data-lucide="trash-2" class="w-3.5 h-3.5"></i></button>
                  </div>
                </div>`).join('')}
            </div>
          </div>` : ''}
      </div>`;
  } else if (outputSubTab === 'scramble') {
    const scList = getScrambleSentences(state.activeLevel);
    const scItem = scList[scrambleIdx % scList.length];
    if (!scramblePool.length && !scrambleChosen.length) initScrambleItem(false);
    const chosenIds = new Set(scrambleChosen.map(x => x.id));
    subHtml = `
      <div class="space-y-3">
        <div class="p-3 rounded-2xl lacquer-inset space-y-1.5">
          <div class="flex items-center justify-between gap-2"><span class="text-[10px] font-mono uppercase tracking-wider text-gold font-semibold">Ghép cụm từ · ${state.activeLevel.toUpperCase()} (${countToday}/3 câu)</span><button type="button" data-ws-action="scramble-listen" class="px-2 py-0.5 rounded-lg bg-jade/15 text-jade text-[10px] font-bold inline-flex items-center gap-1"><i data-lucide="volume-2" class="w-3 h-3"></i>Nghe mẫu</button></div>
          <div class="text-xs font-semibold leading-snug">${escapeHtml(scItem.vi)}</div>
        </div>
        <div class="min-h-[56px] p-2.5 rounded-2xl border ${scrambleFeedback === 'ok' ? 'border-jade bg-jade/12' : scrambleFeedback === 'wrong' ? 'border-danger/70 bg-danger/12' : 'border-dashed border-hair'} flex flex-wrap items-center gap-1.5">
          ${scrambleChosen.length ? scrambleChosen.map((c, ci) => `<button type="button" data-ws-action="scramble-unpick" data-cidx="${ci}" class="px-2.5 py-1.5 rounded-xl bg-jade/20 border border-jade/50 text-xs font-zh font-semibold active:scale-95 transition">${escapeHtml(c.text)}</button>`).join('') : '<span class="text-[11px] text-muted px-1">Chạm các cụm từ bên dưới theo đúng trật tự câu...</span>'}
        </div>
        <div class="flex flex-wrap gap-1.5">
          ${scramblePool.map(p => { const used = chosenIds.has(p.id); return `<button type="button" data-ws-action="scramble-pick" data-pid="${p.id}" ${used ? 'disabled' : ''} class="px-2.5 py-1.5 rounded-xl border text-xs font-zh font-semibold transition active:scale-95 ${used ? 'opacity-25 border-transparent lacquer-inset' : 'border-hair lacquer-inset hover:border-gold'}">${escapeHtml(p.text)}</button>`; }).join('')}
        </div>
        ${scrambleFeedback === 'ok' ? '<div class="text-xs font-semibold text-jade">Chính xác! Đã lưu vào sổ câu hôm nay ✓</div>' : ''}
        ${scrambleFeedback === 'wrong' ? '<div class="text-xs font-semibold text-danger">Chưa đúng trật tự — chạm cụm ở khung trên để gỡ và xếp lại nhé.</div>' : ''}
        <div class="flex items-center gap-2">
          <button type="button" data-ws-action="scramble-reset" class="h-10 px-3 rounded-xl border border-hair text-xs font-semibold text-muted active:scale-95 transition">Xếp lại</button>
          <button type="button" data-ws-action="scramble-check" class="flex-1 h-10 rounded-xl bg-jadeSolid text-ivory text-xs font-bold active:scale-[0.98] transition">Kiểm tra</button>
          <button type="button" data-ws-action="scramble-next" class="h-10 px-3 rounded-xl border border-gold/40 bg-gold/10 text-gold text-xs font-bold active:scale-95 transition">Câu kế</button>
        </div>
      </div>`;
  } else if (outputSubTab === 'handwrite') {
    subHtml = buildHandwritingTabHtml();
  } else {
    subHtml = buildSpeakingTabHtml(requestRender);
  }

  return `
    <div class="flex items-center justify-between gap-1.5 flex-wrap">
      <div class="text-[11px] font-mono uppercase tracking-wider text-gold font-semibold">Chặng 3 · Thực hành</div>
      <div class="inline-flex rounded-xl lacquer-inset p-0.5 text-[10.5px] font-semibold">
        <button type="button" data-ws-action="out-tab" data-subtab="write" class="px-2 py-1 rounded-lg transition ${outputSubTab === 'write' ? 'bg-card text-ink shadow-sm' : 'text-muted'}">Gõ câu</button>
        <button type="button" data-ws-action="out-tab" data-subtab="scramble" class="px-2 py-1 rounded-lg transition ${outputSubTab === 'scramble' ? 'bg-card text-ink shadow-sm' : 'text-muted'}">Ghép câu</button>
        <button type="button" data-ws-action="out-tab" data-subtab="speak" class="px-2 py-1 rounded-lg transition ${outputSubTab === 'speak' ? 'bg-card text-ink shadow-sm' : 'text-muted'}">Nói 90s</button>
        ${showHandwriting ? `<button type="button" data-ws-action="out-tab" data-subtab="handwrite" class="px-2 py-1 rounded-lg transition ${outputSubTab === 'handwrite' ? 'bg-card text-ink shadow-sm' : 'text-muted'}">Viết chữ</button>` : ''}
      </div>
    </div>
    ${subHtml}
  `;
}

export function afterStageOutputRender() {
  if (outputSubTab === 'write') updateOutputKeywordHighlights(outputDraftText);
  if (outputSubTab === 'handwrite') bindHandwritingCanvas();
}

export function handleStageOutputInput(e) {
  if (e.target && e.target.id === 'out-sentence-input') {
    outputDraftText = e.target.value;
    updateOutputKeywordHighlights(outputDraftText);
    return true;
  }
  return false;
}

export function handleStageOutputClick(act, btn, requestRender) {
  if (handleSpeakingAction(act, requestRender)) return true;
  if (handleHandwritingAction(act, requestRender)) return true;

  if (act === 'out-tab') {
    const nextTab = btn.dataset.subtab;
    if (['write', 'scramble', 'speak', 'handwrite'].includes(nextTab)) {
      outputSubTab = nextTab;
      if (nextTab === 'scramble' && !scramblePool.length) initScrambleItem(false);
      requestRender(true);
    }
    return true;
  }
  if (act === 'scramble-listen') {
    const scList = getScrambleSentences(state.activeLevel);
    const scItem = scList[scrambleIdx % scList.length];
    if (scItem && !speakZh(scItem.chunks.join(''), 0.85, null, 'general')) showToast('Trình duyệt không hỗ trợ đọc tiếng Trung.');
    return true;
  }
  if (act === 'scramble-pick') {
    const pid = Number(btn.dataset.pid);
    const found = scramblePool.find(x => x.id === pid);
    if (found && !scrambleChosen.some(x => x.id === pid)) { scrambleChosen.push(found); scrambleFeedback = null; requestRender(true); }
    return true;
  }
  if (act === 'scramble-unpick') {
    const ci = Number(btn.dataset.cidx);
    if (ci >= 0 && ci < scrambleChosen.length) { scrambleChosen.splice(ci, 1); scrambleFeedback = null; requestRender(true); }
    return true;
  }
  if (act === 'scramble-reset') { scrambleChosen = []; scrambleFeedback = null; requestRender(true); return true; }
  if (act === 'scramble-check') {
    const scList = getScrambleSentences(state.activeLevel);
    const scItem = scList[scrambleIdx % scList.length];
    if (!scItem) return true;
    const target = scItem.chunks.join('');
    if (scrambleChosen.map(x => x.text).join('') === target) {
      scrambleFeedback = 'ok';
      const today = getTodayKey();
      if (!Array.isArray(state.dailySentences[today])) state.dailySentences[today] = [];
      if (!state.dailySentences[today].some(x => x.text === target)) {
        state.dailySentences[today].push({ id: `sc_${Date.now()}`, word: scItem.word || '', text: target, ts: Date.now() });
        saveState();
      }
      speakZh(target, 0.88, null, 'general');
    } else scrambleFeedback = 'wrong';
    requestRender(true);
    return true;
  }
  if (act === 'scramble-next') { initScrambleItem(true); requestRender(true); return true; }
  if (act === 'shuffle-targets') { pickOutputTargetCards(true); requestRender(true); return true; }
  if (act === 'insert-word') {
    const word = btn.dataset.word || '';
    const ta = document.getElementById('out-sentence-input');
    if (ta && word) {
      const s = ta.selectionStart != null ? ta.selectionStart : ta.value.length;
      const end = ta.selectionEnd != null ? ta.selectionEnd : ta.value.length;
      ta.value = ta.value.slice(0, s) + word + ta.value.slice(end);
      outputDraftText = ta.value;
      ta.focus();
      try { ta.setSelectionRange(s + word.length, s + word.length); } catch (err) {}
      updateOutputKeywordHighlights(outputDraftText);
    }
    return true;
  }
  if (act === 'speak-draft') {
    const ta = document.getElementById('out-sentence-input');
    const txt = (ta ? ta.value : outputDraftText).trim();
    if (!txt) { showToast('Hãy gõ câu trước khi nghe lại.'); return true; }
    if (!speakZh(txt, 0.88, null, 'general')) showToast('Trình duyệt không hỗ trợ đọc tiếng Trung.');
    return true;
  }
  if (act === 'save-sentence') {
    const ta = document.getElementById('out-sentence-input');
    const txt = (ta ? ta.value : outputDraftText).trim();
    if (!txt) { showToast('Hãy gõ một câu tiếng Trung trước khi lưu.'); return true; }
    const matchedCard = pickOutputTargetCards(false).find(c => txt.includes(c.hanzi));
    const today = getTodayKey();
    if (!Array.isArray(state.dailySentences[today])) state.dailySentences[today] = [];
    state.dailySentences[today].push({ id: `s_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`, word: matchedCard ? matchedCard.hanzi : '', text: txt, ts: Date.now() });
    outputDraftText = '';
    saveState();
    const cnt = state.dailySentences[today].length;
    showToast(cnt >= 3 ? `Đã lưu câu ${cnt}/3! Hoàn thành mục tiêu đặt câu.` : `Đã lưu câu (${cnt}/3 hôm nay).`);
    requestRender(true);
    return true;
  }
  if (act === 'play-saved-sentence') {
    const txt = btn.dataset.text || '';
    if (txt && !speakZh(txt, 0.88, null, 'general')) showToast('Trình duyệt không hỗ trợ đọc tiếng Trung.');
    return true;
  }
  if (act === 'pin-example') {
    const word = btn.dataset.word || '';
    const txt = btn.dataset.text || '';
    const card = word ? getCardByHanzi(word) : null;
    if (card && txt) {
      state.exampleOverrides = isPlainObj(state.exampleOverrides) ? state.exampleOverrides : {};
      state.exampleOverrides[card.id] = txt;
      saveState();
      renderFlashcards();
      showToast(`Đã gắn câu ví dụ cho thẻ "${word}".`);
    } else showToast('Không tìm thấy thẻ tương ứng.');
    return true;
  }
  if (act === 'delete-sentence') {
    const dk = btn.dataset.date;
    const sid = btn.dataset.id;
    if (dk && Array.isArray(state.dailySentences[dk])) {
      state.dailySentences[dk] = state.dailySentences[dk].filter(x => x.id !== sid);
      if (!state.dailySentences[dk].length) delete state.dailySentences[dk];
      saveState();
      requestRender(true);
    }
    return true;
  }
  return false;
}
