/**
 * Header Metrics, Resources Directory, Backup/Restore & Demo/Reset Modals (src/features/settings-view.js).
 */

import { state, saveState, flushSaveState, replaceStateData, resetUserProgress } from '../core/state.js';
import { RESOURCES } from '../core/catalog.js';
import { BADGES, setDateMode, computeMetrics, getRankTitle } from '../domain/streak.js';
import { serializeBackupV3, parseBackupJson, generateReminderIcs, downloadTextFile } from '../domain/csv-backup.js';
import { openModal, closeModal } from '../core/modal.js';
import { formatDateKey, getTodayKey, escapeHtml, showToast, refreshIcons } from '../core/dom.js';

let currentResFilter = 'all';

export function renderHeaderAndStats() {
  if (typeof document === 'undefined') return;
  const m = computeMetrics();
  const sndBtn = document.getElementById('btn-sound-toggle');
  if (sndBtn) {
    sndBtn.innerHTML = state.soundEnabled
      ? '<i data-lucide="volume-2" class="w-4 h-4"></i>'
      : '<i data-lucide="volume-x" class="w-4 h-4"></i>';
    sndBtn.setAttribute('aria-pressed', state.soundEnabled ? 'true' : 'false');
  }
  document.getElementById('hdr-streak').textContent = m.currentStreak;
  document.getElementById('stat-streak').textContent = m.currentStreak;
  document.getElementById('stat-best').textContent = m.bestStreak;
  document.getElementById('stat-xp').textContent = state.xp;
  document.getElementById('stat-rank').textContent = getRankTitle(state.xp);
  document.getElementById('stat-sessions').textContent = m.totalSessions;
  document.getElementById('stat-hours').textContent = (m.totalMinutes / 60).toFixed(1);
  document.getElementById('freeze-btn-count').textContent = state.freezesRemaining;

  const todayRec = state.checkedDates[getTodayKey()];
  const pill = document.getElementById('today-status-pill');
  if (todayRec) {
    if (todayRec.mode === 'full60') {
      pill.textContent = 'Xong 60p ✓';
      pill.className = 'px-2.5 py-1 rounded-full text-[11px] font-semibold bg-jade/20 border border-jade/40 text-jade';
    } else if (todayRec.mode === 'tired15') {
      pill.textContent = 'Giữ chuỗi 15p ✓';
      pill.className = 'px-2.5 py-1 rounded-full text-[11px] font-semibold bg-gold/18 border border-gold/40 text-gold';
    } else {
      pill.textContent = 'Giữ chuỗi';
      pill.className = 'px-2.5 py-1 rounded-full text-[11px] font-semibold lacquer-inset text-muted';
    }
  } else {
    pill.textContent = 'Chưa điểm danh';
    pill.className = 'px-2.5 py-1 rounded-full text-[11px] font-semibold lacquer-inset text-muted';
  }

  const milestones = [7, 14, 30, 60, 100];
  const nextTarget = milestones.find(x => m.currentStreak < x) || 100;
  const pct = Math.min(100, Math.round((m.currentStreak / nextTarget) * 100));
  document.getElementById('milestone-label').textContent = `${m.currentStreak}/${nextTarget} ngày`;
  document.getElementById('milestone-bar').style.width = `${pct}%`;

  document.getElementById('badges-grid').innerHTML = BADGES.map(b => {
    const ok = b.req(m);
    return `
      <div title="${escapeHtml(b.name)}" class="h-9 rounded-xl border flex items-center justify-center transition ${ok
        ? 'border-gold/50 bg-gold/15 text-gold'
        : 'border-hair bg-inset/60 text-muted opacity-45'}">
        <i data-lucide="${b.icon}" class="w-4 h-4"></i>
      </div>
    `;
  }).join('');
}

export function renderResources(filter = currentResFilter) {
  if (typeof document === 'undefined') return;
  const activeFilter = filter || 'all';
  document.querySelectorAll('.res-filter-btn').forEach(btn => {
    const isAct = btn.dataset.resFilter === activeFilter;
    btn.className = `res-filter-btn px-2 py-1 rounded-lg transition ${isAct ? 'bg-card text-gold shadow-sm' : 'text-muted'}`;
  });
  const list = activeFilter === 'all' ? RESOURCES : RESOURCES.filter(r => r.cat === activeFilter);
  document.getElementById('resources-grid').innerHTML = list.map(r => `
    <a href="${r.url}" target="_blank" rel="noopener noreferrer" class="group flex items-start justify-between gap-3 p-3.5 rounded-2xl lacquer-inset active:scale-[0.99] transition">
      <div class="min-w-0">
        <span class="text-[10px] font-mono font-semibold px-2 py-0.5 rounded ${r.cat === 'official' ? 'bg-jade/20 text-jade' : 'bg-gold/18 text-gold'}">${escapeHtml(r.tag)}</span>
        <h3 class="text-xs font-bold mt-1.5">${escapeHtml(r.name)}</h3>
        <p class="text-[11px] text-muted mt-0.5 leading-relaxed">${escapeHtml(r.desc)}</p>
      </div>
      <i data-lucide="arrow-up-right" class="w-4 h-4 text-muted shrink-0 mt-1"></i>
    </a>
  `).join('');
}

export function bindSettingsAndResetEvents({ onBeforeResetOrRestore, onRenderAll } = {}) {
  document.getElementById('btn-load-demo').addEventListener('click', () => {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    state.checkedDates = {};
    state.xp = 0;
    state.freezesRemaining = 2;
    state.srs = {};
    for (let i = 1; i <= 14; i++) {
      const d = new Date(today);
      d.setDate(today.getDate() - i);
      const key = formatDateKey(d);
      if (i === 5) setDateMode(key, 'tired15');
      else if (i === 10) setDateMode(key, 'freeze');
      else setDateMode(key, 'full60');
    }
    state.completedUnits = { h1_u1: true, h1_u2: true };
    state.cardRatings = {};
    state.exampleOverrides = {};
    state.xp += 60;
    saveState();
    if (onRenderAll) onRenderAll();
    showToast('Đã nạp chuỗi mẫu 14 ngày!');
  });

  document.getElementById('btn-open-reset').addEventListener('click', () => openModal('reset-modal'));
  document.getElementById('btn-cancel-reset').addEventListener('click', () => closeModal('reset-modal'));
  document.getElementById('btn-confirm-reset').addEventListener('click', () => {
    if (onBeforeResetOrRestore) onBeforeResetOrRestore();
    resetUserProgress();
    closeModal('reset-modal');
    if (onRenderAll) onRenderAll();
    showToast('Đã đặt lại dữ liệu.');
  });

  document.getElementById('btn-open-settings').addEventListener('click', () => openModal('settings-modal'));
  document.getElementById('btn-close-settings').addEventListener('click', () => closeModal('settings-modal'));

  document.querySelectorAll('.res-filter-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      currentResFilter = btn.dataset.resFilter;
      renderResources(currentResFilter);
      refreshIcons();
    });
  });

  document.getElementById('btn-export-json').addEventListener('click', () => {
    try {
      flushSaveState();
      const jsonStr = serializeBackupV3(state);
      downloadTextFile(jsonStr, `hsk30-backup-${getTodayKey()}.json`, 'application/json');
      showToast('Đã xuất file sao lưu .json (v3)');
    } catch (e) {
      showToast('Không thể xuất file.');
    }
  });

  document.getElementById('json-restore-input').addEventListener('change', e => {
    const file = e.target.files && e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = ev => {
      try {
        const migrated = parseBackupJson(ev.target.result);
        replaceStateData(migrated);
        flushSaveState();
        if (onBeforeResetOrRestore) onBeforeResetOrRestore();
        if (onRenderAll) onRenderAll();
        showToast('Đã khôi phục tiến độ từ file .json');
      } catch (err) {
        showToast(err && err.message === 'INVALID_BACKUP_VERSION'
          ? 'File không hợp lệ (thiếu __version).'
          : 'File .json bị hỏng hoặc sai định dạng.');
      }
      e.target.value = '';
    };
    reader.readAsText(file);
  });

  document.getElementById('btn-export-ics').addEventListener('click', () => {
    const icsText = generateReminderIcs(new Date());
    downloadTextFile(icsText, 'hsk30-nhac-hoc-22h.ics', 'text/calendar');
    showToast('Đã tải file .ics nhắc học 22:00');
  });
}
