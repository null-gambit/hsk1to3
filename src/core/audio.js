/**
 * Singleton WebAudio Chime & Centralized TTS Coordinator (src/core/audio.js).
 * Uses sequence tokens and channel preemption to prevent race conditions when
 * card/dialogue pronunciation interrupts background Stage 4 Winddown playback.
 */

import { state } from './state.js';

let sharedAudioCtx = null;
let speechSeqId = 0;
let activeChannel = null;
const channelPreemptHandlers = new Map();

export function unlockAudio() {
  if (!state.soundEnabled || typeof window === 'undefined') return;
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    if (!sharedAudioCtx) sharedAudioCtx = new AudioCtx();
    if (sharedAudioCtx.state === 'suspended') {
      sharedAudioCtx.resume().catch(() => {});
    }
  } catch (e) {}
}

export function playGentleChime() {
  if (!state.soundEnabled || typeof window === 'undefined') return;
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    if (!sharedAudioCtx) sharedAudioCtx = new AudioCtx();
    const ctx = sharedAudioCtx;
    const playTone = () => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(528, ctx.currentTime);
      osc.frequency.exponentialRampToValueAtTime(660, ctx.currentTime + 0.25);
      gain.gain.setValueAtTime(0.08, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.7);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + 0.75);
    };
    if (ctx.state === 'suspended') {
      ctx.resume().then(playTone).catch(() => {});
    } else {
      playTone();
    }
  } catch (e) {}
}

export function registerSpeechChannelPreempt(channel, handler) {
  channelPreemptHandlers.set(channel, handler);
}

export function cancelSpeech(reasonChannel = null) {
  speechSeqId += 1;
  if (activeChannel && activeChannel !== reasonChannel) {
    const prev = activeChannel;
    activeChannel = null;
    const handler = channelPreemptHandlers.get(prev);
    if (typeof handler === 'function') {
      try { handler(); } catch (e) {}
    }
  } else {
    activeChannel = null;
  }
  if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
    try { window.speechSynthesis.cancel(); } catch (e) {}
  }
}

export function speakZh(text, rate = 0.88, onEnd = null, channel = 'general') {
  if (typeof window === 'undefined' || !('speechSynthesis' in window) || !text) {
    if (typeof onEnd === 'function') onEnd(false);
    return false;
  }
  try {
    cancelSpeech(channel);
    const mySeq = ++speechSeqId;
    activeChannel = channel;

    const u = new SpeechSynthesisUtterance(text);
    u.lang = 'zh-CN';
    u.rate = typeof rate === 'number' ? rate : 0.88;

    u.onend = () => {
      if (mySeq !== speechSeqId) return;
      if (activeChannel === channel) activeChannel = null;
      if (typeof onEnd === 'function') onEnd(true);
    };
    u.onerror = () => {
      if (mySeq !== speechSeqId) return;
      if (activeChannel === channel) activeChannel = null;
      if (typeof onEnd === 'function') onEnd(false);
    };

    window.speechSynthesis.speak(u);
    return true;
  } catch (e) {
    if (typeof onEnd === 'function') onEnd(false);
    return false;
  }
}
