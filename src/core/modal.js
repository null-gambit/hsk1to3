/**
 * Accessible Modal & Overlay Manager (Focus Trap, Esc, Backdrop Click, Focus Restore).
 * Handles all dialogs including #dim-oled-overlay consistently.
 */

import { refreshIcons } from './dom.js';

export const FOCUSABLE_SEL = 'button, [href], select, input:not([type="hidden"]), textarea, [tabindex]:not([tabindex="-1"])';

let activeModalId = null;
let lastFocusedEl = null;

export function getActiveModalId() {
  return activeModalId;
}

export function openModal(id) {
  if (typeof document === 'undefined') return;
  const modal = document.getElementById(id);
  if (!modal) return;
  lastFocusedEl = document.activeElement;
  activeModalId = id;
  modal.classList.remove('hidden');
  refreshIcons();
  const firstFocusable = modal.querySelector(FOCUSABLE_SEL);
  if (firstFocusable) firstFocusable.focus();
}

export function closeModal(id) {
  if (typeof document === 'undefined') return;
  const targetId = id || activeModalId;
  if (!targetId) return;
  const modal = document.getElementById(targetId);
  if (!modal) return;
  modal.classList.add('hidden');
  if (activeModalId === targetId) activeModalId = null;
  if (lastFocusedEl && typeof lastFocusedEl.focus === 'function') {
    lastFocusedEl.focus();
    lastFocusedEl = null;
  }
}

export function handleModalKeydown(e) {
  if (!activeModalId) return false;
  if (e.key === 'Escape') {
    closeModal(activeModalId);
    return true;
  }
  if (e.key === 'Tab') {
    const modal = document.getElementById(activeModalId);
    if (!modal) return true;
    const focusables = Array.from(modal.querySelectorAll(FOCUSABLE_SEL))
      .filter(el => !el.disabled && el.offsetParent !== null);
    if (focusables.length === 0) return true;
    const first = focusables[0];
    const last = focusables[focusables.length - 1];
    if (e.shiftKey && document.activeElement === first) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault();
      first.focus();
    }
    return true;
  }
  return true;
}

export function bindModalBackdrops(modalIds = ['reset-modal', 'import-modal', 'settings-modal', 'quiz-modal']) {
  if (typeof document === 'undefined') return;
  modalIds.forEach(id => {
    const overlay = document.getElementById(id);
    if (!overlay) return;
    overlay.addEventListener('click', e => {
      if (e.target === overlay) closeModal(id);
    });
  });
}
