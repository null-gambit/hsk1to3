/**
 * 12-Week Calendar-Aligned Mobile Heatmap (Mon-Sun).
 * Extracted from timer-view.js to keep modules under the 400-line cap
 * defined in plan.md §3.3.
 */

import { state, saveState, notifyState } from '../core/state.js';
import { setDateMode } from '../domain/streak.js';
import { formatDateKey } from '../core/dom.js';

export function renderHeatmap() {
  if (typeof document === 'undefined') return;
  const grid = document.getElementById('heatmap-grid');
  if (!grid) return;
  const today = new Date();
  today.setHours(0, 0, 0, 0);

  const startDate = new Date(today);
  startDate.setDate(today.getDate() - 83);
  const startOffset = (startDate.getDay() + 6) % 7;
  const totalCells = startOffset + 84;
  const endPad = (7 - (totalCells % 7)) % 7;

  const cells = [];
  for (let p = 0; p < startOffset; p++) {
    cells.push('<span class="w-[22px] h-[22px] block" aria-hidden="true"></span>');
  }
  for (let i = 83; i >= 0; i--) {
    const d = new Date(today);
    d.setDate(today.getDate() - i);
    const key = formatDateKey(d);
    const rec = state.checkedDates[key];
    const editable = i <= 14;
    let colorCls = 'bg-heatmapEmpty';
    let statusLabel = 'Nghỉ';
    if (rec) {
      if (rec.mode === 'full60') { colorCls = 'bg-jadeSolid'; statusLabel = '60p chuẩn'; }
      else if (rec.mode === 'tired15') { colorCls = 'bg-goldSolid'; statusLabel = '15p tăng ca'; }
      else { colorCls = 'bg-freeze'; statusLabel = 'Đóng băng'; }
    }
    const isToday = i === 0;
    cells.push(`
      <button type="button" data-date="${key}" data-editable="${editable ? '1' : '0'}" data-status="${statusLabel}"
        class="heatmap-cell w-[22px] h-[22px] rounded-[5px] ${colorCls} ${isToday ? 'ring-2 ring-gold ring-offset-1 ring-offset-card' : ''} ${editable ? 'cursor-pointer' : 'cursor-default'}"
        title="${key}: ${statusLabel}"></button>
    `);
  }
  for (let e = 0; e < endPad; e++) {
    cells.push('<span class="w-[22px] h-[22px] block" aria-hidden="true"></span>');
  }
  grid.innerHTML = cells.join('');
}

export function bindHeatmapEvents() {
  const grid = document.getElementById('heatmap-grid');
  if (!grid) return;
  grid.addEventListener('click', e => {
    const cell = e.target.closest('.heatmap-cell');
    if (!cell) return;
    const key = cell.dataset.date;
    if (cell.dataset.editable !== '1') {
      document.getElementById('heatmap-hover-info').textContent = `${key} · ${cell.dataset.status}`;
      return;
    }
    const cur = state.checkedDates[key];
    const nextMode = !cur ? 'full60' : (cur.mode === 'full60' ? 'tired15' : null);
    setDateMode(key, nextMode);
    saveState();
    notifyState('stats');
    renderHeatmap();
    const updated = state.checkedDates[key];
    const lbl = !updated ? 'Nghỉ' : (updated.mode === 'full60' ? '60p chuẩn' : '15p tăng ca');
    document.getElementById('heatmap-hover-info').textContent = `${key} · ${lbl}`;
  });
}
