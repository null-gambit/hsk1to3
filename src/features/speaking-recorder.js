/**
 * Stage 3 Speaking 90s Countdown & MediaRecorder (src/features/speaking-recorder.js).
 */

import { state, saveState } from '../core/state.js';
import { getSpeakingTopics } from '../core/catalog.js';
import { unlockAudio, playGentleChime } from '../core/audio.js';
import { escapeHtml, getTodayKey, showToast } from '../core/dom.js';

let speakSecondsRemaining = 90;
let speakTimerRunning = false;
let speakInterval = null;
let speakEndTime = null;
let speakTopicIdx = 0;
let mediaRecorder = null;
let mediaStream = null;
let recordedChunks = [];
let recordedAudioUrl = null;
let isRecording = false;
let lastSpeakRenderFn = null;

export function stopSpeakingTimer() {
  if (speakInterval) {
    clearInterval(speakInterval);
    speakInterval = null;
  }
  speakTimerRunning = false;
  speakEndTime = null;
}

export function stopVoiceRecording() {
  if (mediaRecorder && mediaRecorder.state !== 'inactive') {
    try { mediaRecorder.stop(); } catch (e) {}
  } else {
    isRecording = false;
    if (mediaStream) {
      mediaStream.getTracks().forEach(t => t.stop());
      mediaStream = null;
    }
  }
}

export function resetSpeakingSession() {
  stopSpeakingTimer();
  stopVoiceRecording();
  speakSecondsRemaining = 90;
}

function tickSpeakingTimer() {
  if (!speakTimerRunning || !speakEndTime) return;
  const rem = Math.max(0, Math.ceil((speakEndTime - Date.now()) / 1000));
  if (rem !== speakSecondsRemaining) {
    speakSecondsRemaining = rem;
    const disp = document.getElementById('speak-timer-display');
    if (disp) disp.textContent = `${String(Math.floor(rem / 60)).padStart(2, '0')}:${String(rem % 60).padStart(2, '0')}`;
    if (rem === 0) {
      stopSpeakingTimer();
      if (isRecording) stopVoiceRecording();
      playGentleChime();
      const topics = getSpeakingTopics(state.activeLevel);
      const topic = topics[speakTopicIdx % topics.length];
      state.speakingLogs[getTodayKey()] = { topic: topic.title, durationSec: 90 };
      saveState();
      showToast('Hoàn thành 90 giây luyện nói!');
      if (lastSpeakRenderFn) lastSpeakRenderFn(true);
    }
  }
}

async function startVoiceRecording(requestRender) {
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia || typeof MediaRecorder === 'undefined') {
    showToast('Trình duyệt không hỗ trợ ghi âm — vẫn chạy đồng hồ 90s bình thường.');
    return false;
  }
  try {
    mediaStream = await navigator.mediaDevices.getUserMedia({ audio: true });
    recordedChunks = [];
    mediaRecorder = new MediaRecorder(mediaStream);
    mediaRecorder.ondataavailable = e => { if (e.data && e.data.size > 0) recordedChunks.push(e.data); };
    mediaRecorder.onstop = () => {
      if (recordedAudioUrl) { try { URL.revokeObjectURL(recordedAudioUrl); } catch (e) {} }
      if (recordedChunks.length > 0) {
        const blob = new Blob(recordedChunks, { type: mediaRecorder.mimeType || 'audio/webm' });
        recordedAudioUrl = URL.createObjectURL(blob);
      }
      if (mediaStream) { mediaStream.getTracks().forEach(t => t.stop()); mediaStream = null; }
      isRecording = false;
      requestRender(true);
    };
    mediaRecorder.start();
    isRecording = true;
    requestRender(true);
    return true;
  } catch (e) {
    showToast('Chưa cấp quyền micro — bạn vẫn luyện nói với đồng hồ 90s nhé.');
    isRecording = false;
    return false;
  }
}

export function buildSpeakingTabHtml(requestRender) {
  lastSpeakRenderFn = requestRender;
  const topics = getSpeakingTopics(state.activeLevel);
  const topic = topics[speakTopicIdx % topics.length];
  const hidePy = state.hidePinyin || (new Date().getDay() === 5);
  const speakDoneToday = !!state.speakingLogs[getTodayKey()];
  const speakMins = String(Math.floor(speakSecondsRemaining / 60)).padStart(2, '0');
  const speakSecs = String(speakSecondsRemaining % 60).padStart(2, '0');

  return `
    <div class="space-y-3">
      <div class="p-3.5 rounded-2xl lacquer-inset space-y-2">
        <div class="flex items-center justify-between gap-2">
          <span class="text-[10px] font-mono uppercase tracking-wider text-gold font-semibold">Chủ đề nói 90s · ${state.activeLevel.toUpperCase()}</span>
          <button type="button" data-ws-action="next-speak-topic" class="text-[10px] font-semibold text-muted underline">Đổi chủ đề</button>
        </div>
        <div class="text-sm font-bold leading-snug">${escapeHtml(topic.title)}</div>
        <div class="flex flex-wrap gap-1.5 pt-0.5">
          ${topic.hints.map(h => `<span class="px-2 py-0.5 rounded-lg bg-jade/12 text-jade text-xs font-zh font-semibold">${escapeHtml(h)}</span>`).join('')}
        </div>
      </div>
      <div class="flex items-center justify-between gap-3 p-3 rounded-2xl border border-hair">
        <div>
          <div id="speak-timer-display" class="font-mono text-2xl font-bold tabular-nums">${speakMins}:${speakSecs}</div>
          <div class="text-[10px] text-muted">${speakDoneToday ? 'Đã hoàn thành hôm nay ✓' : (hidePy ? 'Chế độ Cai Pinyin đang bật' : 'Nói liên tục không nhìn Pinyin')}</div>
        </div>
        <div class="flex items-center gap-1.5">
          <button type="button" data-ws-action="speak-reset" aria-label="Đặt lại 90 giây" class="w-11 h-11 rounded-xl border border-hair flex items-center justify-center text-muted active:scale-95 transition" title="Đặt lại 90s"><i data-lucide="rotate-ccw" class="w-3.5 h-3.5"></i></button>
          <button type="button" data-ws-action="speak-toggle" class="h-11 px-4 rounded-xl bg-jadeSolid text-ivory text-xs font-bold inline-flex items-center gap-1.5 active:scale-95 transition"><i data-lucide="${speakTimerRunning ? 'pause' : 'play'}" class="w-3.5 h-3.5"></i><span>${speakTimerRunning ? 'Dừng' : 'Bắt đầu'}</span></button>
        </div>
      </div>
      <button type="button" data-ws-action="record-toggle" class="w-full h-10 rounded-xl border ${isRecording ? 'border-danger/70 bg-danger/15 text-danger' : 'border-gold/40 bg-gold/10 text-gold'} text-xs font-bold inline-flex items-center justify-center gap-1.5 active:scale-95 transition"><i data-lucide="${isRecording ? 'square' : 'mic'}" class="w-3.5 h-3.5"></i><span>${isRecording ? 'Dừng ghi âm' : 'Ghi âm tự nghe lại'}</span></button>
      ${recordedAudioUrl ? `<div class="p-2.5 rounded-xl lacquer-inset space-y-1.5"><div class="text-[10px] font-semibold text-muted">Bản ghi vừa nói (chỉ lưu tạm phiên này)</div><audio controls src="${recordedAudioUrl}" class="w-full h-9"></audio></div>` : ''}
    </div>
  `;
}

export function handleSpeakingAction(act, requestRender) {
  lastSpeakRenderFn = requestRender;
  if (act === 'next-speak-topic') { speakTopicIdx += 1; requestRender(true); return true; }
  if (act === 'speak-reset') { stopSpeakingTimer(); speakSecondsRemaining = 90; requestRender(true); return true; }
  if (act === 'speak-toggle') {
    if (speakTimerRunning) stopSpeakingTimer();
    else {
      unlockAudio();
      if (speakSecondsRemaining <= 0) speakSecondsRemaining = 90;
      speakTimerRunning = true;
      speakEndTime = Date.now() + speakSecondsRemaining * 1000;
      speakInterval = setInterval(tickSpeakingTimer, 250);
    }
    requestRender(true);
    return true;
  }
  if (act === 'record-toggle') {
    if (isRecording) stopVoiceRecording();
    else startVoiceRecording(requestRender);
    return true;
  }
  return false;
}
