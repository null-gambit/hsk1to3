/**
 * 4-Block Focus Timer, Wake Lock API, Day Mode Pill & 12-Week Heatmap (src/features/timer-view.js).
 */

import { state, TIMER_MODES, ensureTodayTasksFresh, saveState, notifyState } from '../core/state.js';
import { countDueToday } from '../domain/srs.js';
import { setDateMode, getDayModeInfo } from '../domain/streak.js';
import { unlockAudio, playGentleChime } from '../core/audio.js';
import { getActiveModalId, closeModal } from '../core/modal.js';
import { stopWinddownPlayback } from './stage-winddown.js';
import { startMiniTest } from './quiz-modal.js';
import { getTodayKey, showToast, refreshIcons, triggerConfetti } from '../core/dom.js';
import { renderHeatmap, bindHeatmapEvents } from './heatmap-view.js';

export { renderHeatmap, bindHeatmapEvents };

let timerRunning = false;
let timerInterval = null;
let timerEndTime = null;
let wakeLock = null;
let lastBlocksSignature = '';
let stageChangeCallback = null;

export function isTimerRunning() {
  return timerRunning;
}

export function invalidateTimerSignature() {
  lastBlocksSignature = '';
}

async function requestWakeLock() {
  if (wakeLock || typeof navigator === 'undefined') return;
  try {
    if ('wakeLock' in navigator) wakeLock = await navigator.wakeLock.request('screen');
  } catch (e) {}
}

function releaseWakeLock() {
  if (wakeLock && typeof wakeLock.release === 'function') {
    try { wakeLock.release(); } catch (e) {}
    wakeLock = null;
  }
}

function currentBlockWantsWakeLock() {
  const blocks = TIMER_MODES[state.timerMode];
  const cur = blocks && blocks[state.currentBlockIndex];
  return Boolean(cur && !cur.id.startsWith('winddown'));
}

export function stopTimer() {
  if (timerInterval) {
    clearInterval(timerInterval);
    timerInterval = null;
  }
  timerRunning = false;
  timerEndTime = null;
  releaseWakeLock();
}

export function syncStudyStageFromBlock(block) {
  if (!block || !block.id) return;
  if (block.id.startsWith('input')) state.studyStage = 'input';
  else if (block.id.startsWith('output')) state.studyStage = 'output';
  else if (block.id.startsWith('winddown')) state.studyStage = 'winddown';
}

export function renderTimerBlocks(blocks) {
  const blocksEl = document.getElementById('timer-blocks');
  if (!blocksEl) return;
  const sig = `${state.timerMode}|${state.currentBlockIndex}|${blocks.map(b => state.todayTasks[b.id] ? '1' : '0').join('')}`;
  if (sig === lastBlocksSignature) return;
  lastBlocksSignature = sig;

  blocksEl.className = `grid gap-1.5 pt-4 mt-4 border-t border-hair/70 ${blocks.length === 4 ? 'grid-cols-4' : 'grid-cols-2'}`;
  blocksEl.innerHTML = blocks.map((b, idx) => {
    const isCur = idx === state.currentBlockIndex;
    const isDone = !!state.todayTasks[b.id];
    return `
      <button type="button" data-block-idx="${idx}" class="block-pill px-2 py-2 rounded-xl border text-center transition ${
        isCur
          ? 'border-gold bg-gold/12'
          : isDone
            ? 'border-jade/50 bg-jade/10'
            : 'border-hair'
      }">
        <div class="text-[10px] font-mono ${isCur ? 'text-gold font-semibold' : 'text-muted'}">${b.mins}p${isDone ? ' ✓' : ''}</div>
        <div class="text-[11px] font-semibold truncate mt-0.5">${b.label}</div>
      </button>
    `;
  }).join('');
}

export function renderTimer() {
  if (typeof document === 'undefined') return;
  ensureTodayTasksFresh();
  const blocks = TIMER_MODES[state.timerMode];
  if (state.currentBlockIndex >= blocks.length) state.currentBlockIndex = 0;
  const active = blocks[state.currentBlockIndex];

  const btn60 = document.getElementById('mode-full60');
  const btn15 = document.getElementById('mode-tired15');
  if (btn60) btn60.className = `px-2.5 py-1 rounded-lg transition ${state.timerMode === 'full60' ? 'bg-card text-ink shadow-sm' : 'text-muted'}`;
  if (btn15) btn15.className = `px-2.5 py-1 rounded-lg transition ${state.timerMode === 'tired15' ? 'bg-card text-ink shadow-sm' : 'text-muted'}`;

  renderTimerBlocks(blocks);

  const totalSec = active.mins * 60;
  const mins = Math.floor(state.secondsRemaining / 60);
  const secs = state.secondsRemaining % 60;
  const timeStr = `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;

  document.getElementById('timer-display').textContent = timeStr;
  document.getElementById('timer-block-badge').textContent = `Chặng ${state.currentBlockIndex + 1} / ${blocks.length}`;
  document.getElementById('timer-block-title').textContent = active.title;
  document.getElementById('timer-block-desc').textContent = active.desc;

  const circ = 502.65;
  const progress = totalSec > 0 ? (1 - state.secondsRemaining / totalSec) : 0;
  document.getElementById('timer-ring').style.strokeDashoffset = (circ * (1 - progress)).toFixed(2);

  const toggleBtn = document.getElementById('btn-timer-toggle');
  if (toggleBtn) {
    toggleBtn.innerHTML = timerRunning
      ? '<i data-lucide="pause" class="w-4 h-4"></i><span>Tạm dừng</span>'
      : '<i data-lucide="play" class="w-4 h-4"></i><span>Bắt đầu</span>';
  }

  const dimTimerEl = document.getElementById('dim-oled-timer');
  if (dimTimerEl) dimTimerEl.textContent = timeStr;

  const enterLbl = document.getElementById('btn-enter-stage-label');
  if (enterLbl) {
    if (active.id.startsWith('srs')) {
      const dueN = countDueToday('all');
      enterLbl.textContent = dueN > 0 ? `Mở Thẻ SRS (${dueN} thẻ đến hạn)` : 'Mở Thẻ SRS · Học thẻ mới';
    } else if (active.id.startsWith('input')) enterLbl.textContent = 'Vào Phòng học · Nạp bài mới';
    else if (active.id.startsWith('output')) enterLbl.textContent = 'Vào Phòng học · Thực hành';
    else enterLbl.textContent = 'Vào Phòng học · Nghe thả lỏng';
  }

  const clockEl = document.getElementById('ios-clock');
  if (clockEl) {
    const now = new Date();
    clockEl.textContent = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
  }

  const miniTime = document.getElementById('study-mini-time');
  if (miniTime) miniTime.textContent = timeStr;
  const miniLbl = document.getElementById('study-mini-label');
  if (miniLbl) miniLbl.textContent = `${active.label} · ${active.title}`;
  const miniBtn = document.getElementById('btn-study-timer-toggle');
  if (miniBtn) {
    miniBtn.innerHTML = timerRunning
      ? '<i data-lucide="pause" class="w-3.5 h-3.5"></i><span>Tạm dừng</span>'
      : '<i data-lucide="play" class="w-3.5 h-3.5"></i><span>Bắt đầu</span>';
  }
}

export function renderDayModePill() {
  if (typeof document === 'undefined') return;
  const pill = document.getElementById('day-mode-pill');
  const textEl = document.getElementById('day-mode-text');
  const actBtn = document.getElementById('btn-day-mode-action');
  if (!pill || !textEl || !actBtn) return;

  const info = getDayModeInfo(new Date().getDay(), state.hidePinyin);
  if (!info.visible) {
    pill.classList.add('hidden');
    actBtn.classList.add('hidden');
    actBtn.dataset.action = '';
    return;
  }
  pill.classList.remove('hidden');
  textEl.textContent = info.text;
  if (info.action) {
    actBtn.textContent = info.actionLabel;
    actBtn.dataset.action = info.action;
    actBtn.classList.remove('hidden');
  } else {
    actBtn.classList.add('hidden');
    actBtn.dataset.action = '';
  }
}

export function doCheckIn(mode) {
  const key = getTodayKey();
  const res = setDateMode(key, mode);
  if (!res.ok) {
    if (res.reason === 'no_freeze') showToast('Hết lượt đóng băng tháng này!');
    return;
  }
  if (mode === 'freeze') {
    showToast('Đã kích hoạt Giữ chuỗi hôm nay.');
  } else {
    showToast(mode === 'full60' ? 'Điểm danh 60p thành công (+50 XP)!' : 'Giữ chuỗi 15p thành công (+20 XP)!');
    triggerConfetti(50, 55);
  }
  saveState();
  notifyState('stats');
  renderHeatmap();
  refreshIcons();
}

function tickTimer() {
  if (!timerRunning || !timerEndTime) return;
  const rem = Math.max(0, Math.ceil((timerEndTime - Date.now()) / 1000));
  if (rem !== state.secondsRemaining) {
    state.secondsRemaining = rem;
    if (rem === 0) {
      stopTimer();
      ensureTodayTasksFresh();
      const blocks = TIMER_MODES[state.timerMode];
      const cur = blocks[state.currentBlockIndex];
      const isWinddown = cur && cur.id.startsWith('winddown');
      if (isWinddown) {
        stopWinddownPlayback(true);
        if (getActiveModalId() === 'dim-oled-overlay') closeModal('dim-oled-overlay');
      } else {
        playGentleChime();
      }
      state.todayTasks[cur.id] = true;
      if (state.currentBlockIndex < blocks.length - 1) {
        state.currentBlockIndex += 1;
        state.secondsRemaining = blocks[state.currentBlockIndex].mins * 60;
        syncStudyStageFromBlock(blocks[state.currentBlockIndex]);
        showToast(`Xong ${cur.label}! Sang chặng tiếp theo.`);
      } else {
        doCheckIn(state.timerMode);
      }
      saveState();
      renderTimer();
      if (stageChangeCallback) stageChangeCallback(false);
      refreshIcons();
      return;
    }
    renderTimer();
  }
}

export function bindTimerEvents({ onStageChanged, onEnterStage, onPinyinActivated } = {}) {
  stageChangeCallback = onStageChanged;

  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && timerRunning) {
      tickTimer();
      if (currentBlockWantsWakeLock()) requestWakeLock();
    }
  });

  const switchMode = mode => {
    stopTimer();
    state.timerMode = mode;
    state.currentBlockIndex = 0;
    state.secondsRemaining = TIMER_MODES[mode][0].mins * 60;
    syncStudyStageFromBlock(TIMER_MODES[mode][0]);
    saveState();
    stopWinddownPlayback();
    renderTimer();
    if (onStageChanged) onStageChanged(false);
    refreshIcons();
  };

  document.getElementById('mode-full60').addEventListener('click', () => switchMode('full60'));
  document.getElementById('mode-tired15').addEventListener('click', () => switchMode('tired15'));

  document.getElementById('timer-blocks').addEventListener('click', e => {
    const pill = e.target.closest('.block-pill');
    if (!pill) return;
    stopTimer();
    const idx = Number(pill.dataset.blockIdx);
    state.currentBlockIndex = idx;
    state.secondsRemaining = TIMER_MODES[state.timerMode][idx].mins * 60;
    syncStudyStageFromBlock(TIMER_MODES[state.timerMode][idx]);
    saveState();
    stopWinddownPlayback();
    renderTimer();
    if (onStageChanged) onStageChanged(false);
    refreshIcons();
  });

  document.getElementById('btn-timer-toggle').addEventListener('click', () => {
    if (timerRunning) {
      stopTimer();
      saveState();
    } else {
      unlockAudio();
      timerRunning = true;
      timerEndTime = Date.now() + state.secondsRemaining * 1000;
      timerInterval = setInterval(tickTimer, 250);
      if (currentBlockWantsWakeLock()) requestWakeLock();
    }
    renderTimer();
    refreshIcons();
  });

  document.getElementById('btn-timer-reset').addEventListener('click', () => {
    stopTimer();
    state.secondsRemaining = TIMER_MODES[state.timerMode][state.currentBlockIndex].mins * 60;
    saveState();
    renderTimer();
    refreshIcons();
  });

  document.getElementById('btn-timer-next').addEventListener('click', () => {
    stopTimer();
    ensureTodayTasksFresh();
    const blocks = TIMER_MODES[state.timerMode];
    state.todayTasks[blocks[state.currentBlockIndex].id] = true;
    state.currentBlockIndex = (state.currentBlockIndex + 1) % blocks.length;
    state.secondsRemaining = blocks[state.currentBlockIndex].mins * 60;
    syncStudyStageFromBlock(blocks[state.currentBlockIndex]);
    saveState();
    stopWinddownPlayback();
    renderTimer();
    if (onStageChanged) onStageChanged(false);
    refreshIcons();
  });

  document.getElementById('btn-checkin-60').addEventListener('click', () => doCheckIn('full60'));
  document.getElementById('btn-checkin-15').addEventListener('click', () => doCheckIn('tired15'));
  document.getElementById('btn-checkin-freeze').addEventListener('click', () => doCheckIn('freeze'));

  bindHeatmapEvents();

  const enterBtn = document.getElementById('btn-enter-stage');
  if (enterBtn && typeof onEnterStage === 'function') {
    enterBtn.addEventListener('click', () => onEnterStage());
  }

  const dayModeBtn = document.getElementById('btn-day-mode-action');
  if (dayModeBtn) {
    dayModeBtn.addEventListener('click', () => {
      if (dayModeBtn.dataset.action === 'enable-hide-pinyin') {
        state.hidePinyin = true;
        saveState();
        renderDayModePill();
        if (onPinyinActivated) onPinyinActivated();
        showToast('Đã bật Cai Pinyin cho Thứ 6!');
      } else if (dayModeBtn.dataset.action === 'open-minitest') {
        startMiniTest();
      }
    });
  }
}
