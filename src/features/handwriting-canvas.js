/**
 * Stage 3 Handwriting Tianzige Canvas (src/features/handwriting-canvas.js).
 */

import { state } from '../core/state.js';
import { getAllCards, getCardByHanzi, getActiveUnitInfo, getLessonById } from '../core/catalog.js';
import { escapeHtml } from '../core/dom.js';

let hwCharIdx = 0;
let hwShowGuide = true;
let hwDrawing = false;
let hwStrokes = [];
let hwCurrentStroke = [];

export function resetHandwritingSession() {
  hwCharIdx = 0;
  hwStrokes = [];
  hwCurrentStroke = [];
}

export function getHandwritingChars() {
  const info = getActiveUnitInfo();
  const lesson = getLessonById(info.unit.id);
  if (lesson && Array.isArray(lesson.writeChars) && lesson.writeChars.length) return lesson.writeChars;
  return state.activeLevel !== 'hsk2'
    ? ['把', '被', '解', '决', '习', '惯', '认', '真']
    : ['学', '习', '帮', '问', '题', '因', '为', '所'];
}

export function drawHandwritingCanvas() {
  const canvas = document.getElementById('hw-canvas');
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const dpr = window.devicePixelRatio || 1;
  const size = 240;
  if (canvas.width !== size * dpr) {
    canvas.width = size * dpr;
    canvas.height = size * dpr;
  }
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, size, size);

  const isDark = state.theme === 'dark';
  ctx.save();
  ctx.strokeStyle = isDark ? 'rgba(212,163,89,0.22)' : 'rgba(166,121,52,0.25)';
  ctx.lineWidth = 1;
  ctx.setLineDash([5, 5]);
  ctx.beginPath();
  ctx.moveTo(size / 2, 0); ctx.lineTo(size / 2, size);
  ctx.moveTo(0, size / 2); ctx.lineTo(size, size / 2);
  ctx.moveTo(0, 0); ctx.lineTo(size, size);
  ctx.moveTo(size, 0); ctx.lineTo(0, size);
  ctx.stroke();
  ctx.restore();

  const chars = getHandwritingChars();
  const ch = chars[hwCharIdx % chars.length] || '学';
  if (hwShowGuide) {
    ctx.save();
    ctx.fillStyle = isDark ? 'rgba(234,230,223,0.16)' : 'rgba(24,31,28,0.14)';
    ctx.font = '600 172px "Noto Sans SC", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(ch, size / 2, size / 2 + 8);
    ctx.restore();
  }

  ctx.save();
  ctx.strokeStyle = isDark ? '#EAE6DF' : '#181F1C';
  ctx.lineWidth = 6.5;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  hwStrokes.concat(hwCurrentStroke.length ? [hwCurrentStroke] : []).forEach(st => {
    if (st.length === 1) {
      ctx.beginPath();
      ctx.arc(st[0].x, st[0].y, 3.2, 0, Math.PI * 2);
      ctx.fillStyle = isDark ? '#EAE6DF' : '#181F1C';
      ctx.fill();
    } else if (st.length > 1) {
      ctx.beginPath();
      ctx.moveTo(st[0].x, st[0].y);
      for (let i = 1; i < st.length; i++) ctx.lineTo(st[i].x, st[i].y);
      ctx.stroke();
    }
  });
  ctx.restore();
}

export function bindHandwritingCanvas() {
  const canvas = document.getElementById('hw-canvas');
  if (!canvas || canvas.dataset.bound === '1') {
    drawHandwritingCanvas();
    return;
  }
  canvas.dataset.bound = '1';
  const getPos = e => {
    const r = canvas.getBoundingClientRect();
    return { x: (e.clientX - r.left) * (240 / r.width), y: (e.clientY - r.top) * (240 / r.height) };
  };
  canvas.addEventListener('pointerdown', e => {
    e.preventDefault();
    try { canvas.setPointerCapture(e.pointerId); } catch (err) {}
    hwDrawing = true;
    hwCurrentStroke = [getPos(e)];
    drawHandwritingCanvas();
  });
  canvas.addEventListener('pointermove', e => {
    if (!hwDrawing) return;
    e.preventDefault();
    hwCurrentStroke.push(getPos(e));
    drawHandwritingCanvas();
  });
  const finish = () => {
    if (!hwDrawing) return;
    hwDrawing = false;
    if (hwCurrentStroke.length) hwStrokes.push(hwCurrentStroke);
    hwCurrentStroke = [];
    drawHandwritingCanvas();
  };
  canvas.addEventListener('pointerup', finish);
  canvas.addEventListener('pointercancel', finish);
  drawHandwritingCanvas();
}

export function buildHandwritingTabHtml() {
  const hwChars = getHandwritingChars();
  const hwChar = hwChars[hwCharIdx % hwChars.length] || '学';
  const hwCard = getCardByHanzi(hwChar) || getAllCards().find(c => c.hanzi.includes(hwChar));
  return `
    <div class="space-y-3">
      <div class="flex items-center justify-between gap-2">
        <div>
          <span class="text-xs font-bold">Luyện viết tay (${state.activeLevel.toUpperCase()})</span>
          <span class="text-[11px] text-muted ml-1.5 font-mono">${(hwCharIdx % hwChars.length) + 1}/${hwChars.length} chữ</span>
        </div>
        <button type="button" data-ws-action="speak-text" data-text="${escapeHtml(hwChar)}" class="px-2.5 py-1 rounded-lg bg-jade/15 text-jade text-[11px] font-bold inline-flex items-center gap-1"><i data-lucide="volume-2" class="w-3 h-3"></i>${escapeHtml(hwChar)}${hwCard ? ` · ${escapeHtml(hwCard.pinyin)}` : ''}</button>
      </div>
      <div class="flex justify-center">
        <canvas id="hw-canvas" class="w-[240px] h-[240px] rounded-2xl border-2 border-gold/45 lacquer-inset cursor-crosshair" style="touch-action:none;"></canvas>
      </div>
      <div class="grid grid-cols-3 gap-2">
        <button type="button" data-ws-action="hw-toggle-guide" class="h-11 rounded-xl border border-hair text-[11px] font-semibold text-muted active:scale-95 transition">${hwShowGuide ? 'Ẩn chữ mẫu' : 'Hiện chữ mẫu'}</button>
        <button type="button" data-ws-action="hw-clear" class="h-11 rounded-xl border border-hair text-[11px] font-semibold text-muted active:scale-95 transition">Xóa nét</button>
        <button type="button" data-ws-action="hw-next" class="h-11 rounded-xl bg-jadeSolid text-ivory text-[11px] font-bold active:scale-95 transition">Chữ kế →</button>
      </div>
    </div>
  `;
}

export function handleHandwritingAction(act, requestRender) {
  if (act === 'hw-toggle-guide') { hwShowGuide = !hwShowGuide; requestRender(true); return true; }
  if (act === 'hw-clear') { hwStrokes = []; hwCurrentStroke = []; drawHandwritingCanvas(); return true; }
  if (act === 'hw-next') { hwCharIdx += 1; hwStrokes = []; hwCurrentStroke = []; requestRender(true); return true; }
  return false;
}
