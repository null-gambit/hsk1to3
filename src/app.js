/**
 * HSK 3.0 Nightly Studio — Main Entrypoint & Coordinator (src/app.js).
 */

import {
  state,
  TIMER_MODES,
  loadState,
  saveState,
  subscribeState,
  bindStateLifecycle,
  TOPICS
} from './core/state.js';
import { initCatalog, getLessonById, loadLevelDeck, loadAllAvailableDecks } from './core/catalog.js';
import { unlockAudio } from './core/audio.js';
import { handleModalKeydown, bindModalBackdrops } from './core/modal.js';
import { applyTheme, showToast, refreshIcons } from './core/dom.js';
import {
  isTimerRunning,
  stopTimer,
  invalidateTimerSignature,
  renderTimer,
  renderDayModePill,
  renderHeatmap,
  bindTimerEvents
} from './features/timer-view.js';
import {
  resetFlashcardSession,
  renderFlashcards,
  handleFlashcardShortcut,
  bindFlashcardsEvents
} from './features/flashcards-view.js';
import { renderRoadmap, bindRoadmapEvents } from './features/roadmap-view.js';
import {
  resetStageInputSession,
  buildStageInputHtml,
  handleStageInputChange,
  handleStageInputClick
} from './features/stage-input.js';
import {
  invalidateOutputPrompts,
  resetStageOutputSession,
  buildStageOutputHtml,
  afterStageOutputRender,
  handleStageOutputInput,
  handleStageOutputClick
} from './features/stage-output.js';
import {
  stopWinddownPlayback,
  buildStageWinddownHtml,
  afterStageWinddownRender,
  handleStageWinddownChange,
  handleStageWinddownClick,
  bindDimOledEvents
} from './features/stage-winddown.js';
import { bindQuizModalEvents } from './features/quiz-modal.js';
import {
  renderHeaderAndStats,
  renderResources,
  bindSettingsAndResetEvents
} from './features/settings-view.js';

let lastRenderedBlockKey = '';

function renderTabs() {
  document.querySelectorAll('.tab-btn').forEach(btn => {
    const isAct = btn.dataset.tab === state.activeTab;
    btn.setAttribute('aria-selected', isAct ? 'true' : 'false');
    btn.className = `tab-btn flex flex-col items-center justify-center py-1.5 rounded-2xl gap-1 transition ${
      isAct ? 'text-jade bg-jade/12' : 'text-muted hover:text-ink'
    }`;
  });
  document.querySelectorAll('.tab-panel').forEach(p => {
    p.classList.toggle('hidden', p.id !== `panel-${state.activeTab}`);
  });
}

export function renderStageWorkspace(force = false) {
  const box = document.getElementById('stage-workspace');
  if (!box) return;
  const stage = ['input', 'output', 'winddown'].includes(state.studyStage) ? state.studyStage : 'input';
  document.querySelectorAll('.study-stage-btn').forEach(btn => {
    const isAct = btn.dataset.studyStage === stage;
    btn.className = `study-stage-btn py-2 rounded-xl transition ${isAct ? 'bg-card text-gold shadow-sm' : 'text-muted'}`;
  });
  const blockKey = `study:${stage}`;
  if (!force && blockKey === lastRenderedBlockKey) return;
  lastRenderedBlockKey = blockKey;

  if (stage === 'input') {
    box.innerHTML = buildStageInputHtml();
  } else if (stage === 'output') {
    box.innerHTML = buildStageOutputHtml(renderStageWorkspace);
    afterStageOutputRender();
  } else {
    box.innerHTML = buildStageWinddownHtml();
    afterStageWinddownRender();
  }
  refreshIcons();
}

function renderAll() {
  applyTheme(state.theme);
  invalidateTimerSignature();
  renderHeaderAndStats();
  renderTabs();
  renderDayModePill();
  renderTimer();
  renderStageWorkspace(true);
  renderHeatmap();
  renderRoadmap();
  renderFlashcards();
  renderResources();
  refreshIcons();
}

function bindAppShellEvents() {
  const now = new Date();
  document.getElementById('today-date-label').textContent = now.toLocaleDateString('vi-VN', {
    weekday: 'short',
    day: '2-digit',
    month: '2-digit'
  });

  subscribeState((_st, topic) => {
    if (topic === TOPICS.STATS) {
      renderHeaderAndStats();
      refreshIcons();
    } else if (topic === TOPICS.PINYIN) {
      renderDayModePill();
      renderStageWorkspace(true);
    } else if (topic === TOPICS.SRS) {
      renderFlashcards();
      refreshIcons();
    } else if (topic === TOPICS.ROADMAP || topic === TOPICS.LESSON) {
      renderRoadmap();
      if (topic === TOPICS.LESSON) renderStageWorkspace(true);
      refreshIcons();
    } else if (topic === TOPICS.TIMER) {
      renderTimer();
    }
  });

  document.addEventListener('keydown', e => {
    if (handleModalKeydown(e)) return;
    handleFlashcardShortcut(e);
  });

  bindModalBackdrops();
  bindDimOledEvents();

  document.getElementById('btn-theme-toggle').addEventListener('click', () => {
    state.theme = state.theme === 'dark' ? 'light' : 'dark';
    saveState();
    applyTheme(state.theme);
    if (state.studyStage === 'output') renderStageWorkspace(true);
  });

  document.getElementById('btn-sound-toggle').addEventListener('click', () => {
    state.soundEnabled = !state.soundEnabled;
    if (state.soundEnabled) unlockAudio();
    saveState();
    showToast(state.soundEnabled ? 'Bật chuông báo' : 'Tắt chuông báo');
    renderHeaderAndStats();
    refreshIcons();
  });

  document.querySelectorAll('.tab-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      state.activeTab = btn.dataset.tab;
      if (state.activeTab === 'flashcards') {
        resetFlashcardSession();
        renderFlashcards();
      }
      saveState();
      renderTabs();
      refreshIcons();
    });
  });

  bindTimerEvents({
    onStageChanged: force => renderStageWorkspace(force),
    onEnterStage: () => {
      const blocks = TIMER_MODES[state.timerMode];
      const active = blocks[state.currentBlockIndex] || blocks[0];
      if (active.id.startsWith('srs')) {
        state.activeTab = 'flashcards';
      } else {
        state.studyStage = active.id.startsWith('input') ? 'input' : active.id.startsWith('output') ? 'output' : 'winddown';
        state.activeTab = 'study';
      }
      saveState();
      renderTabs();
      renderStageWorkspace(true);
      refreshIcons();
    },
    onPinyinActivated: () => {
      renderFlashcards();
      renderStageWorkspace(true);
    }
  });

  const studyTimerBtn = document.getElementById('btn-study-timer-toggle');
  if (studyTimerBtn) {
    studyTimerBtn.addEventListener('click', () => {
      const mainToggle = document.getElementById('btn-timer-toggle');
      if (mainToggle) mainToggle.click();
    });
  }

  document.querySelectorAll('.study-stage-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      const nextStage = btn.dataset.studyStage;
      if (!['input', 'output', 'winddown'].includes(nextStage)) return;
      if (nextStage !== 'winddown') stopWinddownPlayback();
      state.studyStage = nextStage;
      if (!isTimerRunning()) {
        const mapIdx = { input: 1, output: 2, winddown: 3 };
        if (state.timerMode === 'full60' && mapIdx[nextStage] != null) {
          state.currentBlockIndex = mapIdx[nextStage];
          state.secondsRemaining = TIMER_MODES.full60[state.currentBlockIndex].mins * 60;
        } else if (state.timerMode === 'tired15' && nextStage === 'winddown') {
          state.currentBlockIndex = 1;
          state.secondsRemaining = TIMER_MODES.tired15[1].mins * 60;
        }
      }
      saveState();
      renderTimer();
      renderStageWorkspace(true);
      refreshIcons();
    });
  });

  bindRoadmapEvents({
    onLevelChanged: () => {
      invalidateOutputPrompts();
      renderStageWorkspace(true);
    },
    onOpenLesson: async uid => {
      stopTimer();
      stopWinddownPlayback();
      const lesson = getLessonById(uid);
      if (lesson && lesson.level) {
        state.activeLevel = lesson.level;
        await loadLevelDeck(lesson.level);
      }
      state.activeLessonId = uid;
      state.studyStage = 'input';
      state.timerMode = 'full60';
      state.currentBlockIndex = 1;
      state.secondsRemaining = TIMER_MODES.full60[1].mins * 60;
      state.activeTab = 'study';
      invalidateOutputPrompts();
      saveState();
      renderTabs();
      renderTimer();
      renderStageWorkspace(true);
      refreshIcons();
      showToast('Đã mở bài giảng ở Chặng 2!');
    }
  });

  bindFlashcardsEvents();
  bindQuizModalEvents();
  bindSettingsAndResetEvents({
    onBeforeResetOrRestore: () => {
      stopTimer();
      stopWinddownPlayback();
      resetStageInputSession();
      resetStageOutputSession();
      resetFlashcardSession();
    },
    onRenderAll: () => renderAll()
  });

  const wsEl = document.getElementById('stage-workspace');
  if (wsEl) {
    wsEl.addEventListener('input', e => handleStageOutputInput(e));
    wsEl.addEventListener('change', e => {
      if (handleStageInputChange(e, renderStageWorkspace)) return;
      handleStageWinddownChange(e, renderStageWorkspace);
    });
    wsEl.addEventListener('click', e => {
      const btn = e.target.closest('[data-ws-action]');
      if (!btn) return;
      const act = btn.dataset.wsAction;
      if (handleStageOutputClick(act, btn, renderStageWorkspace)) return;
      if (handleStageWinddownClick(act, btn, renderStageWorkspace)) return;
      handleStageInputClick(act, btn, renderStageWorkspace, () => invalidateOutputPrompts());
    });
  }
}

async function bootApp() {
  loadState();
  bindStateLifecycle();
  bindAppShellEvents();
  renderAll();

  await initCatalog();
  renderRoadmap();
  renderFlashcards();
  renderTimer();
  renderStageWorkspace(true);
  refreshIcons();

  // Hydrate remaining HSK levels during browser idle time so `countDueToday('all')`
  // and Flashcards `'all'` filter include due cards from every level without blocking boot.
  const scheduleIdle = typeof window.requestIdleCallback === 'function'
    ? cb => window.requestIdleCallback(cb, { timeout: 1200 })
    : cb => setTimeout(cb, 120);
  scheduleIdle(async () => {
    if (await loadAllAvailableDecks()) {
      renderFlashcards();
      renderTimer();
      refreshIcons();
    }
  });

  if ('serviceWorker' in navigator && location.protocol !== 'file:') {
    const registerSw = () => {
      navigator.serviceWorker.register('sw.js').catch(() => {});
    };
    if (document.readyState === 'complete') {
      registerSw();
    } else {
      window.addEventListener('load', registerSw, { once: true });
    }
  }
}

bootApp();
