/**
 * SRS Flashcards View, Keyboard Shortcuts & CSV Import Modal (src/features/flashcards-view.js).
 */

import { state, TIMER_MODES, ensureTodayTasksFresh, saveState, notifyState } from '../core/state.js';
import { getAvailableLevels, loadLevelDeck, loadAllAvailableDecks, getAllCards } from '../core/catalog.js';
import { applySrs, countDueToday, countNewCards, getFilteredCards } from '../domain/srs.js';
import { parseCsvLines } from '../domain/csv-backup.js';
import { speakZh } from '../core/audio.js';
import { openModal, closeModal } from '../core/modal.js';
import { escapeHtml, getTodayKey, showToast, refreshIcons } from '../core/dom.js';

let sessionReviewed = 0;

export function resetFlashcardSession() {
  sessionReviewed = 0;
}

export function renderFlashcards() {
  if (typeof document === 'undefined') return;

  const filterBar = document.getElementById('fc-level-switcher');
  if (filterBar) {
    const levels = getAvailableLevels();
    const items = [{ key: 'all', label: 'Tất cả' }, ...levels.map(lv => ({ key: lv, label: lv.replace('hsk', '') }))];
    filterBar.innerHTML = items.map(it => {
      const isAct = it.key === state.flashcardLevel;
      return `<button type="button" data-fc-level="${escapeHtml(it.key)}" class="fc-level-btn px-2.5 py-1.5 rounded-lg transition ${
        isAct ? 'bg-card text-gold shadow-sm' : 'text-muted'
      }">${escapeHtml(it.label)}</button>`;
    }).join('');
  }

  const pyBtn = document.getElementById('btn-toggle-pinyin');
  if (pyBtn) pyBtn.textContent = `Cai Pinyin: ${state.hidePinyin ? 'Bật' : 'Tắt'}`;

  const dueAll = countDueToday('all');
  const dueTodayBox = document.getElementById('due-today-today');
  if (dueTodayBox) {
    dueTodayBox.classList.toggle('hidden', dueAll === 0);
    const cntEl = document.getElementById('due-today-today-count');
    if (cntEl) cntEl.textContent = dueAll;
  }
  const enterLbl = document.getElementById('btn-enter-stage-label');
  const blocks = TIMER_MODES[state.timerMode] || TIMER_MODES.full60;
  const activeBlk = blocks[state.currentBlockIndex];
  if (enterLbl && activeBlk && activeBlk.id.startsWith('srs')) {
    enterLbl.textContent = dueAll > 0 ? `Mở Thẻ SRS (${dueAll} thẻ đến hạn)` : 'Mở Thẻ SRS · Học thẻ mới';
  }

  const deck = getFilteredCards();
  if (deck.length === 0) {
    const lv = state.flashcardLevel;
    const totalForLevel = getAllCards().filter(c => lv === 'all' || c.level === lv).length;
    const sessionComplete = totalForLevel > 0;
    document.getElementById('fc-badge').textContent = lv.toUpperCase();
    document.getElementById('fc-counter').textContent = '0 / 0';
    document.getElementById('fc-back').classList.add('hidden');
    document.getElementById('fc-reviewed-count').textContent = sessionReviewed;
    if (sessionComplete) {
      document.getElementById('fc-hanzi').textContent = '✓';
      document.getElementById('fc-pinyin').textContent = 'Hoàn thành phiên SRS tối nay!';
      document.getElementById('fc-pinyin').className = 'text-base font-semibold text-jade mt-1';
      const hint = document.getElementById('fc-tap-hint');
      hint.classList.remove('hidden');
      hint.innerHTML = `
        <div class="space-y-2">
          <div> Bạn đã học hết hạn mức thẻ mới hôm nay.</div>
          <button type="button" id="btn-extend-session" class="px-3 py-1.5 rounded-lg bg-gold/15 border border-gold/35 text-gold text-[11px] font-semibold active:scale-95 transition">
            Học thêm 10 thẻ mới
          </button>
        </div>`;
      const extBtn = document.getElementById('btn-extend-session');
      if (extBtn) {
        extBtn.addEventListener('click', e => {
          e.stopPropagation();
          ensureTodayTasksFresh();
          state.dailyNewBonus = (state.dailyNewBonus || 0) + 10;
          state.flashcardFlipped = false;
          saveState();
          renderFlashcards();
          showToast('Đã mở thêm 10 thẻ — ôn tiếp nhé!');
        });
      }
    } else {
      document.getElementById('fc-hanzi').textContent = '—';
      document.getElementById('fc-pinyin').textContent = 'Chưa có thẻ ở cấp này — bấm + CSV';
      document.getElementById('fc-pinyin').className = 'text-sm font-mono text-muted mt-1';
      document.getElementById('fc-tap-hint').classList.add('hidden');
    }
    return;
  }

  if (state.flashcardIndex >= deck.length) state.flashcardIndex = 0;
  const card = deck[state.flashcardIndex];

  document.getElementById('fc-badge').textContent = card.level.toUpperCase();
  document.getElementById('fc-counter').textContent = `${state.flashcardIndex + 1} / ${deck.length}`;
  document.getElementById('fc-hanzi').textContent = card.hanzi;

  const pinyinEl = document.getElementById('fc-pinyin');
  if (state.hidePinyin && !state.flashcardFlipped) {
    pinyinEl.textContent = '•••';
    pinyinEl.className = 'text-sm font-mono text-muted mt-1';
  } else {
    pinyinEl.textContent = card.pinyin;
    pinyinEl.className = 'text-lg font-mono text-gold';
  }

  document.getElementById('fc-meaning').textContent = card.meaning;
  document.getElementById('fc-hanviet').textContent = `Hán–Việt: ${card.hanviet}`;
  document.getElementById('fc-example').textContent = card.example;
  document.getElementById('fc-back').classList.toggle('hidden', !state.flashcardFlipped);
  const tapHintEl = document.getElementById('fc-tap-hint');
  tapHintEl.textContent = 'Chạm thẻ để xem nghĩa';
  tapHintEl.classList.toggle('hidden', state.flashcardFlipped);
  document.getElementById('fc-reviewed-count').textContent = sessionReviewed;

  const dueFc = countDueToday(state.flashcardLevel);
  const newFc = countNewCards(state.flashcardLevel);
  const dueFcBox = document.getElementById('due-today-fc');
  const dueFcLbl = document.getElementById('due-today-fc-label');
  if (dueFcBox && dueFcLbl) {
    dueFcBox.classList.toggle('hidden', dueFc === 0 && newFc === 0);
    dueFcLbl.innerHTML = `Cần ôn hôm nay: <span id="due-today-fc-count" class="font-mono">${dueFc}</span> thẻ · Mới: <span class="font-mono">${newFc}</span>`;
  }
}

export function handleFlashcardShortcut(e) {
  const tag = (document.activeElement && document.activeElement.tagName) || '';
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
  if (state.activeTab !== 'flashcards') return;
  const deck = getFilteredCards();
  if (deck.length === 0) return;

  if (e.key === '1' || e.key === '2' || e.key === '3' || e.key === '4') {
    const map = { '1': 'again', '2': 'hard', '3': 'good', '4': 'easy' };
    const btn = document.querySelector(`.rate-btn[data-rate="${map[e.key]}"]`);
    if (btn) { e.preventDefault(); btn.click(); }
  } else if (e.key === 'p' || e.key === 'P') {
    e.preventDefault();
    document.getElementById('btn-speak-card').click();
  } else if (e.key === 'ArrowRight') {
    e.preventDefault();
    state.flashcardIndex = (state.flashcardIndex + 1) % deck.length;
    state.flashcardFlipped = false;
    saveState();
    renderFlashcards();
  } else if (e.key === 'ArrowLeft') {
    e.preventDefault();
    state.flashcardIndex = (state.flashcardIndex - 1 + deck.length) % deck.length;
    state.flashcardFlipped = false;
    saveState();
    renderFlashcards();
  }
}

export function bindFlashcardsEvents() {
  const filterBar = document.getElementById('fc-level-switcher');
  if (filterBar) {
    filterBar.addEventListener('click', async e => {
      const btn = e.target.closest('.fc-level-btn');
      if (!btn || !btn.dataset.fcLevel) return;
      state.flashcardLevel = btn.dataset.fcLevel;
      if (state.flashcardLevel === 'all') {
        await loadAllAvailableDecks();
      } else {
        await loadLevelDeck(state.flashcardLevel);
      }
      state.flashcardIndex = 0;
      state.flashcardFlipped = false;
      sessionReviewed = 0;
      saveState();
      renderFlashcards();
    });
  }

  document.getElementById('btn-toggle-pinyin').addEventListener('click', () => {
    state.hidePinyin = !state.hidePinyin;
    saveState();
    notifyState('pinyin');
    renderFlashcards();
  });

  const fcBox = document.getElementById('flashcard-box');
  const flip = () => {
    if (getFilteredCards().length === 0) return;
    state.flashcardFlipped = !state.flashcardFlipped;
    renderFlashcards();
  };
  fcBox.addEventListener('click', flip);
  fcBox.addEventListener('keydown', e => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      flip();
    }
  });

  document.getElementById('btn-speak-card').addEventListener('click', () => {
    const deck = getFilteredCards();
    if (deck.length === 0) return;
    const card = deck[state.flashcardIndex];
    if (!speakZh(card.hanzi, 0.85, null, 'general')) {
      showToast('Không thể phát âm trên trình duyệt này.');
    }
  });

  document.querySelectorAll('.rate-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      const deck = getFilteredCards();
      if (deck.length === 0) return;
      const oldIdx = state.flashcardIndex;
      const card = deck[oldIdx];
      const rating = btn.dataset.rate;
      const wasNew = !state.cardRatings[card.id];
      if (wasNew && (rating === 'good' || rating === 'easy')) state.xp += 5;
      state.cardRatings[card.id] = rating;
      applySrs(card.id, rating);
      sessionReviewed += 1;

      const newDeck = getFilteredCards();
      const today = getTodayKey();
      if (rating === 'again') {
        const newIdx = Math.max(0, newDeck.findIndex(c => c.id === card.id));
        state.flashcardIndex = (newIdx + 1) % Math.max(1, newDeck.length);
      } else if (oldIdx < newDeck.length) {
        const cand = newDeck[oldIdx];
        const stillDue = !state.srs[cand.id] || state.srs[cand.id].dueDate <= today;
        state.flashcardIndex = stillDue ? oldIdx : 0;
      } else {
        state.flashcardIndex = 0;
      }
      state.flashcardFlipped = false;
      saveState();
      renderFlashcards();
      notifyState('stats');
      refreshIcons();
    });
  });

  document.getElementById('btn-open-import').addEventListener('click', () => openModal('import-modal'));
  document.getElementById('btn-close-import').addEventListener('click', () => closeModal('import-modal'));
  document.getElementById('csv-file-input').addEventListener('change', e => {
    const file = e.target.files && e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = ev => {
      document.getElementById('csv-paste-input').value = String(ev.target.result || '');
      e.target.value = '';
      showToast('Đã đọc file — bấm "Nhập vào bộ thẻ" để lưu.');
    };
    reader.readAsText(file);
  });

  document.getElementById('btn-confirm-import').addEventListener('click', () => {
    const raw = document.getElementById('csv-paste-input').value;
    const parsed = parseCsvLines(raw);
    if (parsed.length === 0) {
      showToast('Chưa nhận diện được dòng hợp lệ (Chữ Hán, Pinyin, Nghĩa).');
      return;
    }
    if (!Array.isArray(state.customCards)) state.customCards = [];
    state.customCards = state.customCards.concat(parsed);
    sessionReviewed = 0;
    saveState();
    document.getElementById('csv-paste-input').value = '';
    closeModal('import-modal');
    state.flashcardLevel = 'all';
    const firstNewId = parsed[0].id;
    const newDeck = getFilteredCards();
    const foundIdx = newDeck.findIndex(c => c.id === firstNewId);
    state.flashcardIndex = foundIdx >= 0 ? foundIdx : 0;
    state.flashcardFlipped = false;
    renderFlashcards();
    showToast(`Đã nhập thành công ${parsed.length} thẻ mới!`);
  });

  document.getElementById('btn-clear-custom').addEventListener('click', () => {
    const removedIds = new Set((Array.isArray(state.customCards) ? state.customCards : []).map(c => c.id));
    state.customCards = [];
    removedIds.forEach(id => {
      delete state.cardRatings[id];
      if (state.srs) delete state.srs[id];
    });
    sessionReviewed = 0;
    saveState();
    state.flashcardIndex = 0;
    state.flashcardFlipped = false;
    closeModal('import-modal');
    renderFlashcards();
    notifyState('stats');
    showToast('Đã xóa các thẻ tự nhập.');
  });
}
