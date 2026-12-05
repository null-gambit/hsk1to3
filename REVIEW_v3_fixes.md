# Báo cáo Fix sau Merge v3 — HSK 3.0 Nightly Studio

Tài liệu ghi nhận các fix đã thực hiện sau khi rà soát commit merge `301c950`.
Mỗi fix kèm vị trí dòng và lý do. Mục này sinh ra để người dùng kiểm tra lại trước khi chấp nhận commit fix.

## Tổng quan

- **Trigger:** rà soát post-merge v3 theo `REVIEW_PROMPT.md`.
- **Phạm vi:** sửa 4/5 rủi ro lớn nhất. Fix #4 (palette Tailwind) tách commit riêng vì chạm nhiều dòng và cần test visual.
- **File bị sửa:** `hsk_3_nightly.html` (1 file).
- **File không đổi:** `sw.js`, `data/*.json`, `plan.md`, `propose.md`, `manifest.webmanifest`, các icon, `index.html`.
- **Kiểm tra syntax:** `node --check` trên JS trích ra từ `<script>` cuối của HTML → PASS, không lỗi syntax.
- **Backup branch:** `backup-pre-v3-merge @ 6c06dbf` (vẫn giữ nguyên sau commit fix).

## Các fix đã thực hiện

### Fix #1 — Validate `timerMode` + `currentBlockIndex` trong `normalizeStateV2`

- **Vị trí:** `hsk_3_nightly.html:1047-1052` (trong hàm `normalizeStateV2`).
- **Vấn đề trước:** Hàm migrate không kiểm tra `state.timerMode` phải thuộc `{'full60','tired15'}` và không kẹp `state.currentBlockIndex` về khoảng `[0, TIMER_MODES[timerMode].length)`. Nếu localStorage có giá trị lạ (DevTools edit hoặc khi chạy restore file backup có `null`) → `TIMER_MODES[state.timerMode]` trả `undefined` → `renderTimer()` dòng 1492 throw TypeError → app trắng trang ngay boot.
- **Fix:** Thêm 4 dòng trong `normalizeStateV2()`:
  ```js
  if (!['full60', 'tired15'].includes(state.timerMode)) state.timerMode = 'full60';
  const blocksLen = (TIMER_MODES[state.timerMode] || []).length;
  if (!Number.isInteger(state.currentBlockIndex) || state.currentBlockIndex < 0 || state.currentBlockIndex >= blocksLen) {
    state.currentBlockIndex = 0;
  }
  ```
- **Mức độ:** CRITICAL (defensive). Không xảy ra với user bình thường, nhưng cứu app khi dữ liệu localStorage mập mờ.

### Fix #5 — Guard thêm các nested object trong `normalizeStateV2`

- **Vị trí:** `hsk_3_nightly.html:1062-1065` (cùng hàm `normalizeStateV2`).
- **Vấn đề trước:** Hàm mới guard `lessonGrammarDone/lessonProgress/dailySentences/speakingLogs` nhưng thiếu `srs`, `checkedDates`, `todayTasks`, `completedUnits`, `cardRatings`. Nếu file backup import có `null` cho những field này (qua `#btn-import-json` line ~3605), `Object.keys(null)` trong `computeMetrics`/`renderHeatmap` sẽ throw.
- **Fix:** Thêm 5 dòng `if (!state.X || typeof state.X !== 'object') state.X = {};` cho từng field.
- **Mức độ:** MINOR robustness.

### Fix #2 — Dim OLED đi qua `openModal` + Esc handler

- **Vị trí:** 
  - `hsk_3_nightly.html:2917-2923` (Esc handler trong `bindEvents`).
  - `hsk_3_nightly.html:3936-3939` (handler cho nút `open-dim-oled`).
  - `hsk_3_nightly.html:3991-3993` (handler cho nút `btn-dim-close`).
  - `hsk_3_nightly.html:2858` (đóng Dim OLED khi winddown hết giờ trong tickTimer).
- **Vấn đề trước:** Dim OLED mở bằng `classList.remove('hidden')` thủ công, **không qua** `openModal`/`closeModal`. Hậu quả:
  - `activeModalId` không được set.
  - Esc handler (line 2915 cũ) phụ thuộc `if (activeModalId)` → bấm Esc không đóng được Dim OLED (mặc dù code có nhánh check `dim-oled-overlay`, nhưng nhánh đó lại nằm **bên trong** nhánh `if (activeModalId)` nên bị bỏ qua khi `activeModalId === null`).
  - Không có focus-trap, không return focus về nút đã mở overlay.
- **Fix:**
  1. Di chuyển nhánh xử lý Esc cho Dim OLED ra **trước** nhánh `if (activeModalId)`, dùng `closeModal('dim-oled-overlay')` để return focus đúng.
  2. Handler `open-dim-oled` đổi thành `openModal('dim-oled-overlay'); updateWinddownDisplay();`.
  3. Handler `btn-dim-close` đổi thành `closeModal('dim-oled-overlay');`.
  4. Khi winddown kết thúc tự nhiên trong `tickTimer` cũng đổi sang `closeModal('dim-oled-overlay')` cho đồng bộ (trước đó chỉ `classList.add('hidden')` mà không reset `activeModalId`, sẽ làm `activeModalId` kẹt ở `'dim-oled-overlay'`).
- **Mức độ:** MAJOR a11y.

### Fix #3 — Tách `renderTimerBlocks()` + dirty signature

- **Vị trí:**
  - `hsk_3_nightly.html:841` (khai báo biến module `lastBlocksSignature = ''`).
  - `hsk_3_nightly.html:1462-1486` (định nghĩa hàm `renderTimerBlocks(blocks)`).
  - `hsk_3_nightly.html:1498` (gọi trong `renderTimer` thay vì rebuild `innerHTML` trực tiếp).
- **Vấn đề trước:** `renderTimer()` rebuild `#timer-blocks.innerHTML` mỗi giây khi đang tick (gọi từ `tickTimer` line 2861). 4 button đơn giản nhưng mỗi giây tạo DOM node + paint mới + query dữ liệu `todayTasks`. Trên iPhone cũ có thể gây micro-stutter sau nhiều phút. + phần code cũng query 15 `getElementById` mỗi giây (mode-full60, mode-tired15, timer-blocks, timer-display, timer-block-badge...).
- **Fix:**
  1. Thêm biến module `lastBlocksSignature`.
  2. Tách phần rebuild `#timer-blocks` thành hàm `renderTimerBlocks(blocks)`.
  3. Trong hàm, tính signature = `timerMode|currentBlockIndex|<bits done của mỗi block>` và so với `lastBlocksSignature`. Nếu trùng → return sớm, không rebuild DOM.
  4. `renderTimer()` gọi `renderTimerBlocks(blocks)` mỗi tick, nhưng chỉ thực sự rebuild khi signature đổi (khi user đổi mode, chặng auto nhảy khi hết giờ, hoặc check-in tick một block xong).
  5. Thêm null-check cho `btn60`, `btn15` để tránh ném nếu DOM chưa sẵn sàng.
- **Hiệu quả:** Trong 1 session 60 phút, thay vì 3600 lần rebuild `innerHTML` chỉ còn ~5-6 lần (mỗi lần đổi chặng). Paint giảm >99%.
- **Mức độ:** MAJOR performance. Không thay đổi hành vi UI.

## Các fix chưa làm (cần ý kiến user)

### Fix #4 — Refactor palette Tailwind (chưa làm, tách commit sau)

- **Lý do chưa làm:** Chạm khoảng 15 màu rải rác ở >20 vị trí trong file 4000+ dòng. Cần:
  1. Mở rộng `tailwind.config.theme.extend.colors` thêm `danger/dangerSoft/freeze/ringTrack/heatmapEmpty/hairline/...`.
  2. Replace `bg-[#A33B32]` → `bg-danger`, vv.
  3. Test visual từng chặng để đảm bảo màu không đổi (dark mode + light mode).
- **Rủi ro:** có thể bug visual nếu đổi sai class. Nên làm riêng 1 commit `refactor: migrate raw hex to tailwind palette tokens` và commit sau khi đã chạy được trên trình duyệt thật.

### Các mục MINOR đã flag nhưng chưa fix

- **#3.1** `aria-label` cho nút icon-only (`btn-timer-reset/next`, `btn-sound-toggle`, `btn-theme-toggle`, `btn-open-settings`) - chỉ có `title`, thiếu `aria-label`. Sẽ bổ sung trong commit a11y kế tiếp.
- **#3.2** `countDueToday()` đếm toàn bộ deck, không lọc theo `state.flashcardLevel` → pill "Cần ôn hôm nay" sai ngữ nghĩa. Có thể sửa chữ label hoặc thêm filter.
- **#6.1** Touch-target < 44px (`mode-full60/tired15`, `fc-level-btn`, `res-filter-btn`, `btn-day-mode-action`).
- **#6.2** `tab-btn` thiếu `aria-controls`, `tab-panel` thiếu `role="tabpanel"`.
- **#6.3** Contrast text `[#EAE6DF]/35` ở Dim OLED ~1.8:1 (fail WCAG AA cho text nhỏ) - intentional cho "subtle".
- **#1.xxx** Race condition `speechSynthesis` khi phím tắt `P` chạy đè lên Winddown đang nói - không crash, chỉ puzzling UX.

## Cách kiểm tra lại

1. Mở file `hsk_3_nightly.html` trong trình duyệt (Chrome/Safari devtools).
2. DevTools Console → chạy:
   ```js
   localStorage.setItem('hsk30_nightly_studio_v1', JSON.stringify({ timerMode: 'bogus', currentBlockIndex: 99, __version: 2 }));
   location.reload();
   ```
   Kỳ vọng: app boot bình thường, không trắng trang, `state.timerMode === 'full60'` và `state.currentBlockIndex === 0`.

3. Vào Chặng 4 (winddown) → bấm "Màn hình ngủ (Dim OLED)" → bấm **Esc** trên keyboard. Kỳ vọng: overlay đóng.

4. Vào Chặng 4 → bấm "Màn hình ngủ" → bấm nút "Thoát" vật lý bên trong overlay. Kỳ vọng: overlay đóng và focus quay về nút đã mở (kiểm tra `document.activeElement`).

5. Cho timer chạy 1 phút ở Chặng 1 (60p) → mở DevTools Performance → record 30s → kiểm tab Timelines: số lần `innerHTML` set trên `#timer-blocks` phải là 0 trong 30s đó (renderTimerBlocks skip do signature không đổi). Có thể dùng script:
   ```js
   const target = document.getElementById('timer-blocks');
   let count = 0;
   const obs = new MutationObserver(() => count++);
   obs.observe(target, { childList: true });
   setTimeout(() => { console.log('innerHTML mutations in 30s:', count); obs.disconnect(); }, 30000);
   ```
   Kỳ vọng: `count === 0` (trừ khi đổi chặng/mode trong thời gian đó).

6. Import backup JSON có `null` cho `srs` hoặc `checkedDates` → app không crash, không throw.

## Commit

- **Backup branch:** `backup-pre-v3-merge` (giữ nguyên ở commit `6c06dbf` trước merge v3).
- **Commit fix:** `fix: post-merge v3 hardening — validate state, a11y Dim OLED, renderTimerBlocks perf`.

## Liệt kê dòng cụ thể đã sửa (git diff tóm tắt)

```
hsk_3_nightly.html:
   841: +let lastBlocksSignature = '';
  1047-1069: normalizeStateV2 +4 dòng validate timerMode/currentBlockIndex, +5 dòng guard nested object
  1462-1486: +function renderTimerBlocks(blocks) (dirty check bằng signature)
  1489-1498: renderTimer() thay phần rebuild innerHTML bằng renderTimerBlocks(blocks) call
  2917-2923: Esc handler Dim OLED đặt trước nhánh if (activeModalId), dùng closeModal
  2858: tickTimer khi winddown hết → closeModal('dim-oled-overlay') thay vì classList.add thủ công
  3936-3939: open-dim-oled handler → openModal('dim-oled-overlay'); updateWinddownDisplay();
  3991-3993: btn-dim-close → closeModal('dim-oled-overlay');
```
