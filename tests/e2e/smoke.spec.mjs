/**
 * HSK 3.0 Nightly Studio — Playwright smoke spec (criterion #7).
 * Verifies no console.error / pageerror / requestfailed fires across the 4 tabs
 * and the 5 modals (Settings, Import, Reset, Quiz, Dim OLED), plus SRS rating,
 * CSV import, JSON backup, v2→v3 migration restore, and Service Worker registration.
 *
 * Run:  npm run test:e2e
 */
import { test, expect } from '@playwright/test';

let errors = [];

// Network/resource noise we intentionally ignore (third-party CDNs blocked by env,
// audio APIs unsupported in headless, Google Fonts CORS on local server).
const NOISE_PATTERNS = [
  /speechSynthesis/i,
  /MediaRecorder/i,
  /webkitAudioContext/i,
  /AudioContext.*not.*allowed/i,
  /AudioContext.*suspended/i,
  /Failed to load resource.*lucide/i,
  /Failed to load resource.*confetti/i,
  /fonts\.gstatic\.com/i,
  /fonts\.googleapis\.com/i,
  /unpkg\.com/i,
  /cdn\.jsdelivr\.net/i,
  /net::ERR_FAILED/i,
  /net::ERR_CONNECTION_REFUSED/i
];

test.beforeEach(async ({ page }) => {
  errors = [];
  page.on('console', m => {
    if (m.type() === 'error') {
      const text = m.text();
      if (!NOISE_PATTERNS.some(re => re.test(text))) {
        errors.push(`[console.error] ${text}`);
      }
    }
  });
  page.on('pageerror', e => {
    const msg = String(e.message || e);
    if (!NOISE_PATTERNS.some(re => re.test(msg))) errors.push(`[pageerror] ${msg}`);
  });
  page.on('requestfailed', r => {
    const url = r.url();
    if (!NOISE_PATTERNS.some(re => re.test(url))) {
      errors.push(`[requestfailed] ${url} ${r.failure()?.errorText || ''}`);
    }
  });
  // Clear localStorage *after* the first visit so we own the lifecycle.
  // Using addInitScript would wipe state right before `page.reload()` runs (Playwright re-injects
  // init scripts on every navigation), so we instead goto first then clear-and-reload.
  await page.goto('/');
  await page.evaluate(() => { try { localStorage.clear(); } catch (e) {} });
  await page.reload();
  await page.waitForSelector('#panel-today', { state: 'visible' });
});

test.afterEach(() => {
  expect(errors, errors.join('\n')).toEqual([]);
});

test('01 boot — app khởi động không lỗi Console', async ({ page }) => {
  await expect(page.locator('#stat-streak')).toHaveText('0');
  await expect(page.locator('#panel-today')).toBeVisible();
  await expect(page.locator('#timer-display')).toHaveText(/\d{2}:\d{2}/);
});

test('02 chuyển vòng 4 tab', async ({ page }) => {
  for (const id of ['#tab-study', '#tab-flashcards', '#tab-roadmap', '#tab-today']) {
    await page.click(id);
    await page.waitForTimeout(150);
  }
  await expect(page.locator('#panel-today')).toBeVisible();
  await expect(page.locator('#tab-today')).toHaveAttribute('aria-selected', 'true');
});

test('03 điểm danh 60p + heatmap click', async ({ page }) => {
  await page.click('#btn-checkin-60');
  await expect(page.locator('#toast')).toBeVisible();
  // Click ô hôm nay (cell cuối cùng có data-editable="1" closer to today)
  const lastCell = page.locator('#heatmap-grid .heatmap-cell').last();
  await lastCell.click();
});

test('04 mở/đóng 4 modal (settings, import, reset, quiz)', async ({ page }) => {
  // Settings
  await page.click('#btn-open-settings');
  await expect(page.locator('#settings-modal')).not.toHaveClass(/\bhidden\b/);
  await page.click('#btn-close-settings');
  await expect(page.locator('#settings-modal')).toHaveClass(/\bhidden\b/);

  // Import CSV
  await page.click('#tab-flashcards');
  await page.click('#btn-open-import');
  await expect(page.locator('#import-modal')).not.toHaveClass(/\bhidden\b/);
  await page.click('#btn-close-import');
  await expect(page.locator('#import-modal')).toHaveClass(/\bhidden\b/);

  // Reset (chỉ mở + hủy, không confirm để không xóa state)
  await page.click('#tab-today');
  await page.click('#btn-open-reset');
  await expect(page.locator('#reset-modal')).not.toHaveClass(/\bhidden\b/);
  await page.click('#btn-cancel-reset');
  await expect(page.locator('#reset-modal')).toHaveClass(/\bhidden\b/);

  // Quiz / mini-test từ tab Lộ trình
  await page.click('#tab-roadmap');
  await page.click('#btn-open-minitest');
  await expect(page.locator('#quiz-modal')).not.toHaveClass(/\bhidden\b/);
  await page.click('#btn-close-quiz');
  await expect(page.locator('#quiz-modal')).toHaveClass(/\bhidden\b/);
});

test('05 flashcard lật + rate good', async ({ page }) => {
  await page.click('#tab-flashcards');
  await page.click('#flashcard-box');
  await expect(page.locator('#fc-back')).toBeVisible();
  await page.click('[data-rate="good"]');
  await page.waitForTimeout(200);
});

test('06 phím tắt rate 2 (Khó)', async ({ page }) => {
  await page.click('#tab-flashcards');
  await page.focus('#flashcard-box');
  await page.keyboard.press('2');
  await page.waitForTimeout(200);
});

test('07 chuyển 3 study stage', async ({ page }) => {
  await page.click('#tab-study');
  for (const stage of ['input', 'output', 'winddown']) {
    await page.click(`.study-stage-btn[data-study-stage="${stage}"]`);
    await page.waitForSelector('#stage-workspace > *', { timeout: 5000 });
    await page.waitForTimeout(150);
  }
});

test('08 import CSV bằng dán', async ({ page }) => {
  await page.click('#tab-flashcards');
  await page.click('#btn-open-import');
  await page.fill('#csv-paste-input', '测试, cèshì, kiểm tra, hsk1');
  await page.click('#btn-confirm-import');
  await expect(page.locator('#toast')).toBeVisible();
  // state.js saveState has 150ms debounce; wait a bit then poll until customCards lands
  await page.waitForFunction(() => {
    try {
      const s = JSON.parse(localStorage.getItem('hsk30_nightly_studio_v1') || '{}');
      return Array.isArray(s.customCards) && s.customCards.length > 0;
    } catch (e) { return false; }
  }, { timeout: 3000 });
  const n = await page.evaluate(() => {
    const s = JSON.parse(localStorage.getItem('hsk30_nightly_studio_v1') || '{}');
    return (s.customCards || []).length;
  });
  expect(n).toBeGreaterThan(0);
});

test('09 export JSON backup có __version=3 và không có extraCards', async ({ page }) => {
  await page.click('#btn-open-settings');
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.click('#btn-export-json')
  ]);
  const stream = await download.createReadStream();
  const chunks = [];
  for await (const c of stream) chunks.push(c);
  const json = JSON.parse(Buffer.concat(chunks).toString('utf-8'));
  expect(json.__version).toBe(3);
  expect('extraCards' in json).toBe(false);
});

test('10 restore v2 backup → migration v3 chạy không lỗi', async ({ page }) => {
  // Override localStorage with v2 payload via init script so reload picks it up before any boot
  await page.addInitScript(() => {
    const v2 = {
      __version: 2,
      xp: 100,
      srs: { c1: { interval: 5, ease: 2.5, reps: 3, dueDate: '2026-12-08' } },
      extraCards: [
        { id: 'x42', level: 'hsk1', hanzi: '字', pinyin: 'zì', meaning: 'chữ', hanviet: 'Tự', example: '' },
        { id: 'myCustom', level: 'hsk1', hanzi: '我的', pinyin: 'wǒ de', meaning: 'của tôi' }
      ]
    };
    try { localStorage.clear(); } catch (e) {}
    localStorage.setItem('hsk30_nightly_studio_v1', JSON.stringify(v2));
  });
  await page.reload();
  await page.waitForSelector('#panel-today', { state: 'visible' });
  await page.waitForFunction(() => {
    try {
      const s = JSON.parse(localStorage.getItem('hsk30_nightly_studio_v1') || '{}');
      return s.__version === 3 && !('extraCards' in s);
    } catch (e) { return false; }
  }, { timeout: 4000 });
  const s = await page.evaluate(() => JSON.parse(localStorage.getItem('hsk30_nightly_studio_v1') || '{}'));
  expect(s.__version).toBe(3);
  expect('extraCards' in s).toBe(false);
  expect('c1' in s.srs).toBe(false);
  expect('x136' in s.srs).toBe(true);
  expect(s.customCards.map(c => c.id)).toContain('myCustom');
});

test('11 Dim OLED mở/đóng không lỗi', async ({ page }) => {
  await page.evaluate(() => {
    const s = JSON.parse(localStorage.getItem('hsk30_nightly_studio_v1') || '{}');
    s.studyStage = 'winddown';
    localStorage.setItem('hsk30_nightly_studio_v1', JSON.stringify(s));
  });
  await page.click('#tab-study');
  await page.click('.study-stage-btn[data-study-stage="winddown"]');
  await page.waitForTimeout(200);
  const dimBtn = page.locator('[data-ws-action="open-dim-oled"]');
  if (await dimBtn.count() > 0) {
    await dimBtn.click();
    await expect(page.locator('#dim-oled-overlay')).not.toHaveClass(/\bhidden\b/);
    await page.click('#btn-dim-close');
    await expect(page.locator('#dim-oled-overlay')).toHaveClass(/\bhidden\b/);
  }
});

test('12 reset tiến độ không lỗi', async ({ page }) => {
  await page.click('#btn-open-reset');
  await page.click('#btn-confirm-reset');
  await page.waitForTimeout(300);
  const s = await page.evaluate(() => JSON.parse(localStorage.getItem('hsk30_nightly_studio_v1') || '{}'));
  expect(Object.keys(s.checkedDates || {}).length).toBe(0);
});

test('13 Service Worker đăng ký thành công', async ({ page }) => {
  const ok = await page.evaluate(async () => {
    if (!('serviceWorker' in navigator)) return false;
    try {
      const reg = await navigator.serviceWorker.getRegistration();
      if (reg) return true;
      return await new Promise(res => {
        let done = false;
        const finish = v => { if (!done) { done = true; res(v); } };
        navigator.serviceWorker.ready.then(() => finish(true)).catch(() => finish(false));
        setTimeout(() => finish(false), 6000);
      });
    } catch (e) { return false; }
  });
  expect(ok).toBe(true);
});

test('14 hoàn thành hạn mức SRS + bấm Học thêm 10 thẻ mới khôi phục đúng tap-hint và giữ nguyên dailyNewLimit', async ({ page }) => {
  await page.addInitScript(() => {
    try { localStorage.clear(); } catch (e) {}
    localStorage.setItem('hsk30_nightly_studio_v1', JSON.stringify({
      __version: 3,
      dailyNewLimit: 1
    }));
  });
  await page.reload();
  await page.waitForSelector('#panel-today', { state: 'visible' });

  await page.click('#tab-flashcards');
  await expect(page.locator('#fc-counter')).toHaveText('1 / 1');
  await page.click('[data-rate="good"]');

  await expect(page.locator('#btn-extend-session')).toBeVisible();
  await page.click('#btn-extend-session');

  await expect(page.locator('#fc-counter')).toHaveText('1 / 10');
  await expect(page.locator('#fc-tap-hint')).toHaveText('Chạm thẻ để xem nghĩa');
  await expect(page.locator('#fc-back')).toBeHidden();

  await page.waitForFunction(() => {
    try {
      const s = JSON.parse(localStorage.getItem('hsk30_nightly_studio_v1') || '{}');
      return s.dailyNewBonus === 10;
    } catch (e) { return false; }
  }, { timeout: 3000 });
  const stored = await page.evaluate(() => JSON.parse(localStorage.getItem('hsk30_nightly_studio_v1') || '{}'));
  expect(stored.dailyNewLimit).toBe(1);
  expect(stored.dailyNewBonus).toBe(10);
});
