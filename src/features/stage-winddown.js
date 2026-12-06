/**
 * Stage 4 (Nghe nhẹ — Winddown): TTS Shadowing, Local MP3/M4A + MediaSession & Dim OLED.
 */

import { state, saveState } from '../core/state.js';
import { getAllCards, getWinddownPassages } from '../core/catalog.js';
import { speakZh, cancelSpeech, registerSpeechChannelPreempt } from '../core/audio.js';
import { openModal, closeModal } from '../core/modal.js';
import { escapeHtml, getTodayKey, showToast, refreshIcons } from '../core/dom.js';

let wdPlaying = false;
let wdQueue = [];
let wdIndex = 0;
let wdRepeatCount = 0;
let wdPauseTimer = null;
let wdRevealSub = false;
let wdAudioMode = 'tts'; // 'tts' | 'local'
let wdLocalAudioUrl = null;
let wdLocalAudioName = '';
let wdLocalRate = 1.0;
let wdFadeInterval = null;

registerSpeechChannelPreempt('winddown', () => {
  wdPlaying = false;
  if (wdPauseTimer) {
    clearTimeout(wdPauseTimer);
    wdPauseTimer = null;
  }
  updateWinddownDisplay();
});

export function buildWinddownQueue() {
  const pref = state.winddownPrefs || { source: 'today' };
  const all = getAllCards();
  const today = getTodayKey();
  const list = [];

  if (pref.source === 'today') {
    const typed = Array.isArray(state.dailySentences[today]) ? state.dailySentences[today] : [];
    typed.forEach(s => {
      if (s && s.text) list.push({ hanzi: s.text, pinyin: '', meaning: `Câu bạn đặt (${s.word || 'Hôm nay'})` });
    });
    all.forEach(c => {
      const srs = state.srs && state.srs[c.id];
      const isReviewedOrDue = (srs && srs.dueDate <= today) || state.cardRatings[c.id];
      if (isReviewedOrDue && c.example) {
        list.push({ hanzi: c.example, pinyin: c.pinyin ? `${c.hanzi} (${c.pinyin})` : c.hanzi, meaning: c.meaning });
      }
    });
  } else if (pref.source === 'level') {
    all.filter(c => c.level === state.activeLevel && c.example).forEach(c => {
      list.push({ hanzi: c.example, pinyin: `${c.hanzi} (${c.pinyin})`, meaning: c.meaning });
    });
  } else if (pref.source === 'story') {
    const passages = getWinddownPassages();
    const matched = passages.filter(p => p.level === state.activeLevel);
    const useList = matched.length ? matched : passages;
    useList.forEach(p => {
      (p.lines || []).forEach(ln => {
        if (ln && ln.hanzi) list.push({ hanzi: ln.hanzi, pinyin: ln.pinyin || '', meaning: ln.meaning || '' });
      });
    });
  }

  if (list.length === 0) {
    all.filter(c => c.example).forEach(c => {
      list.push({ hanzi: c.example, pinyin: `${c.hanzi} (${c.pinyin})`, meaning: c.meaning });
    });
  }
  return list;
}

export function updateWinddownDisplay() {
  if (typeof document === 'undefined') return;
  const item = wdQueue[wdIndex] || null;
  const hEl = document.getElementById('wd-current-hanzi');
  const subEl = document.getElementById('wd-current-sub');
  const idxEl = document.getElementById('wd-counter');
  const btnPlay = document.getElementById('btn-wd-play');
  const dimH = document.getElementById('dim-oled-hanzi');
  const dimS = document.getElementById('dim-oled-sub');
  const dimBtn = document.getElementById('btn-dim-toggle-play');

  if (item) {
    if (hEl) hEl.textContent = item.hanzi;
    if (subEl) {
      subEl.textContent = wdRevealSub
        ? [item.pinyin, item.meaning].filter(Boolean).join(' · ')
        : 'Chạm để hiện nghĩa / Pinyin';
    }
    if (idxEl) idxEl.textContent = `${wdIndex + 1} / ${wdQueue.length}`;
    if (dimH) dimH.textContent = item.hanzi;
    if (dimS) dimS.textContent = wdRevealSub ? (item.meaning || '') : '';
  }
  if (btnPlay) {
    btnPlay.innerHTML = wdPlaying
      ? '<i data-lucide="pause" class="w-4 h-4"></i><span>Tạm dừng</span>'
      : '<i data-lucide="volume-2" class="w-4 h-4"></i><span>Phát nghe nhại</span>';
  }
  if (dimBtn) dimBtn.textContent = wdPlaying ? 'Tạm dừng' : 'Tiếp tục phát';
  refreshIcons();
}

export function stopWinddownPlayback(fadeLocal = false) {
  wdPlaying = false;
  if (wdPauseTimer) { clearTimeout(wdPauseTimer); wdPauseTimer = null; }
  cancelSpeech('winddown');

  if (typeof document !== 'undefined') {
    const audioEl = document.getElementById('wd-local-audio');
    if (audioEl && !audioEl.paused) {
      if (fadeLocal) {
        if (wdFadeInterval) clearInterval(wdFadeInterval);
        const step = Math.max(0.05, audioEl.volume / 20);
        wdFadeInterval = setInterval(() => {
          if (audioEl.volume > step) {
            audioEl.volume = Math.max(0, audioEl.volume - step);
          } else {
            clearInterval(wdFadeInterval);
            wdFadeInterval = null;
            audioEl.pause();
            audioEl.volume = 1;
          }
        }, 250);
      } else {
        if (wdFadeInterval) { clearInterval(wdFadeInterval); wdFadeInterval = null; }
        audioEl.pause();
        audioEl.volume = 1;
      }
    }
  }
  updateWinddownDisplay();
}

function setupMediaSession(title) {
  if (typeof navigator === 'undefined' || !('mediaSession' in navigator)) return;
  try {
    navigator.mediaSession.metadata = new MediaMetadata({
      title: title || 'Nghe thả lỏng HSK 3.0',
      artist: 'HSK 3.0 Nightly Studio',
      album: 'Chặng 4 · Nghe trước khi ngủ'
    });
    navigator.mediaSession.setActionHandler('play', () => {
      const a = document.getElementById('wd-local-audio');
      if (a) a.play().catch(() => {});
    });
    navigator.mediaSession.setActionHandler('pause', () => {
      const a = document.getElementById('wd-local-audio');
      if (a) a.pause();
    });
    navigator.mediaSession.setActionHandler('seekbackward', () => {
      const a = document.getElementById('wd-local-audio');
      if (a) a.currentTime = Math.max(0, a.currentTime - 5);
    });
  } catch (e) {}
}

export function playWinddownStep() {
  if (!wdPlaying) return;
  if (!wdQueue.length) wdQueue = buildWinddownQueue();
  if (!wdQueue.length) {
    stopWinddownPlayback();
    showToast('Chưa có câu ví dụ để phát.');
    return;
  }
  if (wdIndex >= wdQueue.length) wdIndex = 0;
  const item = wdQueue[wdIndex];
  const pref = state.winddownPrefs;
  updateWinddownDisplay();

  const ok = speakZh(item.hanzi, pref.rate || 0.85, finished => {
    if (!wdPlaying) return;
    if (!finished) {
      stopWinddownPlayback();
      return;
    }
    wdPauseTimer = setTimeout(() => {
      if (!wdPlaying) return;
      wdRepeatCount += 1;
      if (wdRepeatCount < (pref.repeat || 2)) {
        playWinddownStep();
      } else {
        wdRepeatCount = 0;
        wdIndex = (wdIndex + 1) % wdQueue.length;
        wdRevealSub = false;
        playWinddownStep();
      }
    }, pref.pauseMs || 2500);
  }, 'winddown');

  if (!ok) {
    stopWinddownPlayback();
    showToast('Trình duyệt không hỗ trợ đọc tiếng Trung.');
  }
}

export function buildStageWinddownHtml() {
  wdQueue = buildWinddownQueue();
  if (wdIndex >= wdQueue.length) wdIndex = 0;
  const pref = state.winddownPrefs;
  const curItem = wdQueue[wdIndex] || { hanzi: 'Chưa có câu để phát', pinyin: '', meaning: '' };

  const ttsBodyHtml = `
    <button type="button" data-ws-action="wd-reveal" class="w-full p-4 rounded-2xl lacquer-inset text-center space-y-1.5 active:scale-[0.99] transition">
      <div id="wd-counter" class="text-[10px] font-mono text-muted">${wdQueue.length ? `${wdIndex + 1} / ${wdQueue.length}` : '0 / 0'}</div>
      <div id="wd-current-hanzi" class="font-zh text-xl font-bold leading-relaxed">${escapeHtml(curItem.hanzi)}</div>
      <div id="wd-current-sub" class="text-xs text-muted">${wdRevealSub ? escapeHtml([curItem.pinyin, curItem.meaning].filter(Boolean).join(' · ')) : 'Chạm để hiện nghĩa / Pinyin'}</div>
    </button>

    <div class="flex items-center gap-2">
      <button type="button" data-ws-action="wd-prev" aria-label="Câu trước" class="w-10 h-10 rounded-xl border border-hair flex items-center justify-center text-muted active:scale-95 transition" title="Câu trước"><i data-lucide="skip-back" class="w-4 h-4"></i></button>
      <button type="button" id="btn-wd-play" data-ws-action="wd-toggle" class="flex-1 h-10 rounded-xl bg-jadeSolid text-ivory text-xs font-bold inline-flex items-center justify-center gap-2 active:scale-[0.98] transition">
        <i data-lucide="${wdPlaying ? 'pause' : 'volume-2'}" class="w-4 h-4"></i>
        <span>${wdPlaying ? 'Tạm dừng' : 'Phát nghe nhại'}</span>
      </button>
      <button type="button" data-ws-action="wd-next" aria-label="Câu kế" class="w-10 h-10 rounded-xl border border-hair flex items-center justify-center text-muted active:scale-95 transition" title="Câu kế"><i data-lucide="skip-forward" class="w-4 h-4"></i></button>
    </div>

    <div class="grid grid-cols-3 gap-1.5 text-[11px]">
      <label class="p-2 rounded-xl lacquer-inset space-y-1">
        <span class="text-[10px] text-muted block">Nguồn</span>
        <select data-ws-pref="source" class="w-full bg-transparent font-semibold text-xs focus:outline-none">
          <option value="today" ${pref.source === 'today' ? 'selected' : ''}>Hôm nay</option>
          <option value="story" ${pref.source === 'story' ? 'selected' : ''}>Truyện ngủ</option>
          <option value="level" ${pref.source === 'level' ? 'selected' : ''}>${state.activeLevel.toUpperCase()}</option>
          <option value="all" ${pref.source === 'all' ? 'selected' : ''}>Tất cả</option>
        </select>
      </label>
      <label class="p-2 rounded-xl lacquer-inset space-y-1">
        <span class="text-[10px] text-muted block">Tốc độ</span>
        <select data-ws-pref="rate" class="w-full bg-transparent font-mono font-semibold text-xs focus:outline-none">
          <option value="0.75" ${pref.rate === 0.75 ? 'selected' : ''}>0.75x</option>
          <option value="0.85" ${pref.rate === 0.85 ? 'selected' : ''}>0.85x</option>
          <option value="1" ${pref.rate === 1 ? 'selected' : ''}>1.0x</option>
        </select>
      </label>
      <label class="p-2 rounded-xl lacquer-inset space-y-1">
        <span class="text-[10px] text-muted block">Lặp / Nghỉ</span>
        <select data-ws-pref="repeatPause" class="w-full bg-transparent font-mono font-semibold text-xs focus:outline-none">
          <option value="1-2000" ${pref.repeat === 1 && pref.pauseMs === 2000 ? 'selected' : ''}>1x · 2s</option>
          <option value="2-2500" ${pref.repeat === 2 && pref.pauseMs === 2500 ? 'selected' : ''}>2x · 2.5s</option>
          <option value="2-3500" ${pref.repeat === 2 && pref.pauseMs === 3500 ? 'selected' : ''}>2x · 3.5s</option>
          <option value="3-3000" ${pref.repeat === 3 && pref.pauseMs === 3000 ? 'selected' : ''}>3x · 3s</option>
        </select>
      </label>
    </div>
  `;

  const localAudioHtml = `
    <div class="space-y-3">
      <label class="block w-full py-3 px-3 rounded-2xl border border-dashed border-gold/45 bg-gold/10 text-center text-xs font-semibold text-gold cursor-pointer active:scale-[0.99] transition">
        <span>${wdLocalAudioName ? `Đã chọn: ${escapeHtml(wdLocalAudioName)}` : 'Chọn file MP3 / M4A từ máy'}</span>
        <input type="file" id="wd-local-file-input" accept="audio/*" class="hidden">
      </label>
      ${wdLocalAudioUrl ? `
        <div class="p-3 rounded-2xl lacquer-inset space-y-2.5">
          <audio id="wd-local-audio" controls src="${wdLocalAudioUrl}" class="w-full h-10"></audio>
          <div class="flex items-center justify-between gap-2">
            <button type="button" data-ws-action="wd-local-back5" class="px-3 h-11 rounded-xl border border-hair text-xs font-semibold text-muted active:scale-95 transition">-5 giây</button>
            <div class="inline-flex items-center gap-1 text-xs">
              <span class="text-muted text-[11px]">Tốc độ:</span>
              ${[0.75, 0.85, 1, 1.25].map(r => `<button type="button" data-ws-action="wd-local-rate" data-rate="${r}" class="px-2 py-1 rounded-lg font-mono text-[11px] ${wdLocalRate === r ? 'bg-jadeSolid text-ivory font-bold' : 'lacquer-inset text-muted'}">${r}x</button>`).join('')}
            </div>
          </div>
        </div>
      ` : '<p class="text-[11px] text-muted text-center">Hỗ trợ điều khiển từ màn hình khóa iPhone (Media Session) và tự giảm âm lượng êm khi Sleep Timer về 00:00.</p>'}
    </div>
  `;

  return `
    <div class="flex items-center justify-between gap-2 flex-wrap">
      <div>
        <div class="text-[11px] font-mono uppercase tracking-wider text-gold font-semibold">Chặng 4 · Nghe thả lỏng</div>
        <div class="text-[11px] text-muted mt-0.5">Tự dừng êm khi Sleep Timer về 00:00</div>
      </div>
      <div class="inline-flex rounded-xl lacquer-inset p-0.5 text-[10.5px] font-semibold">
        <button type="button" data-ws-action="wd-mode" data-mode="tts" class="px-2 py-1 rounded-lg transition ${wdAudioMode === 'tts' ? 'bg-card text-ink shadow-sm' : 'text-muted'}">Giọng đọc</button>
        <button type="button" data-ws-action="wd-mode" data-mode="local" class="px-2 py-1 rounded-lg transition ${wdAudioMode === 'local' ? 'bg-card text-ink shadow-sm' : 'text-muted'}">File MP3</button>
      </div>
    </div>

    ${wdAudioMode === 'tts' ? ttsBodyHtml : localAudioHtml}

    <button type="button" data-ws-action="open-dim-oled" class="w-full h-10 rounded-xl border border-gold/35 bg-gold/10 text-gold text-xs font-bold inline-flex items-center justify-center gap-2 active:scale-[0.98] transition">
      <i data-lucide="moon" class="w-3.5 h-3.5"></i>
      <span>Bật Màn hình ngủ (Dim OLED)</span>
    </button>

    <p class="text-[10px] text-muted leading-relaxed">
      Mẹo iPhone: giọng đọc tự động có thể tạm dừng nếu khóa cứng màn hình — hãy bật <strong>Dim OLED</strong> cạnh gối hoặc chọn <strong>File MP3</strong> để nghe xuyên suốt khi khóa máy.
    </p>
  `;
}

export function afterStageWinddownRender() {
  const localAud = document.getElementById('wd-local-audio');
  if (localAud) localAud.playbackRate = wdLocalRate;
}

export function handleStageWinddownChange(e, requestRender) {
  if (e.target && e.target.id === 'wd-local-file-input') {
    const file = e.target.files && e.target.files[0];
    if (!file) return true;
    if (wdLocalAudioUrl) { try { URL.revokeObjectURL(wdLocalAudioUrl); } catch (err) {} }
    wdLocalAudioUrl = URL.createObjectURL(file);
    wdLocalAudioName = file.name;
    setupMediaSession(file.name.replace(/\.[^.]+$/, ''));
    requestRender(true);
    showToast('Đã nạp file audio cục bộ.');
    return true;
  }

  const sel = e.target && e.target.closest('[data-ws-pref]');
  if (!sel) return false;
  const key = sel.dataset.wsPref;
  if (key === 'source') {
    state.winddownPrefs.source = sel.value;
    wdIndex = 0;
    wdRepeatCount = 0;
    wdRevealSub = false;
    wdQueue = buildWinddownQueue();
  } else if (key === 'rate') {
    state.winddownPrefs.rate = Number(sel.value) || 0.85;
  } else if (key === 'repeatPause') {
    const [rep, pms] = String(sel.value).split('-').map(Number);
    if (rep) state.winddownPrefs.repeat = rep;
    if (pms) state.winddownPrefs.pauseMs = pms;
  }
  saveState();
  if (wdPlaying) {
    stopWinddownPlayback(false);
    wdPlaying = true;
    playWinddownStep();
  } else {
    updateWinddownDisplay();
  }
  return true;
}

export function handleStageWinddownClick(act, btn, requestRender) {
  if (act === 'wd-reveal') { wdRevealSub = !wdRevealSub; updateWinddownDisplay(); return true; }
  if (act === 'wd-toggle') {
    if (wdPlaying) stopWinddownPlayback();
    else { wdQueue = buildWinddownQueue(); wdPlaying = true; wdRepeatCount = 0; playWinddownStep(); }
    return true;
  }
  if (act === 'wd-prev' || act === 'wd-next') {
    if (!wdQueue.length) wdQueue = buildWinddownQueue();
    if (!wdQueue.length) return true;
    const delta = act === 'wd-next' ? 1 : -1;
    wdIndex = (wdIndex + delta + wdQueue.length) % wdQueue.length;
    wdRepeatCount = 0;
    wdRevealSub = false;
    if (wdPlaying) {
      if (wdPauseTimer) { clearTimeout(wdPauseTimer); wdPauseTimer = null; }
      playWinddownStep();
    } else updateWinddownDisplay();
    return true;
  }
  if (act === 'wd-mode') {
    const m = btn.dataset.mode;
    if (m === 'tts' || m === 'local') { stopWinddownPlayback(false); wdAudioMode = m; requestRender(true); }
    return true;
  }
  if (act === 'wd-local-back5') {
    const a = document.getElementById('wd-local-audio');
    if (a) a.currentTime = Math.max(0, a.currentTime - 5);
    return true;
  }
  if (act === 'wd-local-rate') {
    wdLocalRate = Number(btn.dataset.rate) || 1;
    const a = document.getElementById('wd-local-audio');
    if (a) a.playbackRate = wdLocalRate;
    requestRender(true);
    return true;
  }
  if (act === 'open-dim-oled') {
    openModal('dim-oled-overlay');
    updateWinddownDisplay();
    return true;
  }
  return false;
}

export function bindDimOledEvents() {
  const btnDimPlay = document.getElementById('btn-dim-toggle-play');
  if (btnDimPlay) {
    btnDimPlay.addEventListener('click', () => {
      if (wdPlaying) stopWinddownPlayback();
      else { wdQueue = buildWinddownQueue(); wdPlaying = true; wdRepeatCount = 0; playWinddownStep(); }
    });
  }
  const btnDimClose = document.getElementById('btn-dim-close');
  if (btnDimClose) {
    btnDimClose.addEventListener('click', () => closeModal('dim-oled-overlay'));
  }
}
