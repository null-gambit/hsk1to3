# Đánh giá & Đề xuất cải tiến dự án HSK1to3 (Sau bản code lại)

> **Đối tượng đánh giá**:
> - `hsk_3_0_nightly_iphone_17_pro_max_edition.html` (1.612 dòng)
> - `sw.js` (71 dòng)
> - `manifest.webmanifest` (21 dòng)
> - `icon.svg` (5 dòng)
>
> **Phiên bản tài liệu**: Rev 3 — Đánh giá độc lập sau đợt refactor toàn diện, kèm kiểm chứng cú pháp JS/JSON, test parser CSV và kiểm tra thực tế HTTP/CORS/SRI trên các CDN.

---

## 1. Tổng quan & Điểm sáng của bản code lại

Điểm tổng thể: **8.5 / 10 về kiến trúc & chất lượng mã nguồn** (tuy nhiên đang vướng **1 lỗi P0 CORS/SRI** cần gỡ ngay trước khi chạy thực tế trên trình duyệt).

Bản code lại đã giải quyết triệt để **14/14 mục P0 & P1** của đợt audit trước, đồng thời bổ sung bộ khung PWA:

- **Giao diện & UX tối ưu cho học buổi tối**:
  - Bảng màu *Lacquer / Jade / Gold* dịu mắt, chống chớp sáng (FOUC) ngay trong `<head>` (line 11–25).
  - Đồng bộ chính xác breakpoint `520px` giữa `.phone-shell`, `.bottom-nav`, `.ios-preview-bar` và `.ios-home-bar` (line 88–133), triệt tiêu lỗi tràn thanh điều hướng ở màn hình `520px–639px`.
- **Quản lý State sạch, nhất quán & an toàn XSS**:
  - Tách biệt hoàn toàn render và event binding: `renderResources()` thuần vẽ UI (line 1171–1189), toàn bộ sự kiện modal CSV chỉ gắn 1 lần trong `bindEvents()` (line 1542–1588).
  - Hàm trung tâm `setDateMode(key, nextMode)` (line 802–834) đồng bộ tuyệt đối cộng/trừ XP và hoàn/trừ lượt Đóng băng giữa nút Điểm danh và thao tác bấm trên Heatmap.
  - `computeMetrics()` (line 837–887) xử lý ngày `freeze` như cầu nối giữ chuỗi mà không cộng khống số ngày học thực tế; dùng `Math.round` tránh sai số giờ mùa hè (DST).
  - Mọi dữ liệu thẻ người dùng nhập từ CSV đều render qua `.textContent` (line 1149–1167), an toàn trước XSS.
- **CSV/TSV Parser chuẩn RFC 4180**:
  - State-machine `parseCsvRow()` (line 739–770) xử lý đúng dấu phẩy nằm trong ngoặc kép, dấu `""` thoát, cột rỗng (`白天,báitiān,,hsk2`), file `.tsv` xuất từ Anki và tự khử UTF-8 BOM.
- **Tương thích sâu với iOS Safari & Background Tab**:
  - Singleton `AudioContext` được mở khóa trực tiếp trong user gesture qua `unlockAudio()` (line 698–708, 1315, 1373), khắc phục lỗi câm chuông trên iPhone và rò rỉ `AudioContext`.
  - Đồng hồ đếm ngược tính theo mốc thời gian thực `timerEndTime = Date.now() + ...` kết hợp lắng nghe `visibilitychange` (line 1213–1239, 1271–1273), không bị trôi giờ khi khóa màn hình điện thoại.
  - `ensureTodayTasksFresh()` (line 663–670) tự reset tiến độ chặng khi sang ngày mới; tách riêng ID chặng giữa chế độ `full60` và `tired15` (line 515–526).
- **Accessibility (A11y) chuẩn chỉnh cho Modal**:
  - Hỗ trợ `role="dialog"`, `aria-modal="true"`, đóng bằng phím `Esc`, click ra ngoài backdrop, bẫy tiêu điểm `Tab / Shift+Tab` và trả lại focus về nút mở ban đầu (line 904–924, 1276–1305).

---

## 2. Lỗi Nghiêm Trọng Cần Sửa Ngay (P0 — Blocker)

### P0-1. `cdn.tailwindcss.com` bị trình duyệt chặn cứng do gắn `integrity` + `crossorigin="anonymous"`
- **Vị trí**: `hsk_3_0_nightly_iphone_17_pro_max_edition.html` (line 30)
  ```html
  <script src="https://cdn.tailwindcss.com/3.4.17" integrity="sha384-igm5BeiBt36UU4gqwWS7imYmelpTsZlQ45FZf+XBn9MuJbn4nQr7yx1yFydocC/K" crossorigin="anonymous"></script>
  ```
- **Hiện tượng & Nguyên nhân đã kiểm chứng**:
  - Dù mã băm `sha384` khớp chính xác nội dung file, máy chủ `https://cdn.tailwindcss.com/3.4.17` **không trả về header `Access-Control-Allow-Origin`** (khác với `unpkg.com` và `cdn.jsdelivr.net` đều trả về `Access-Control-Allow-Origin: *`).
  - Khi thẻ `<script>` bật `integrity` kèm `crossorigin="anonymous"`, trình duyệt bắt buộc kiểm tra CORS. Do thiếu header `Access-Control-Allow-Origin`, Chrome/Safari/Firefox **chặn hoàn toàn script Tailwind**, dẫn đến:
    1. Line 34 văng lỗi `Uncaught ReferenceError: tailwind is not defined`.
    2. Toàn bộ class Tailwind (bao gồm `.hidden`) mất tác dụng → 4 tab nội dung và 2 hộp thoại modal hiện chồng đè lên nhau, vỡ toàn bộ giao diện.
- **Giải pháp**:
  - **Cách 1 (Sửa nhanh 1 dòng)**: Xóa `integrity` và `crossorigin="anonymous"` ở riêng thẻ `<script src="https://cdn.tailwindcss.com/3.4.17"></script>` (giữ nguyên SRI cho `lucide` và `canvas-confetti` ở line 31–32).
  - **Cách 2 (Khuyên dùng cho PWA production)**: Biên dịch sẵn file tĩnh `tailwind.css` bằng Tailwind CLI (`npx tailwindcss -i ... -o tailwind.css --minify`) và nhúng `<link rel="stylesheet" href="tailwind.css">`, đồng thời đưa `tailwind.css` vào `APP_SHELL` của `sw.js`. Cách này loại bỏ hoàn toàn phụ thuộc CDN runtime và hoạt động offline 100%.

---

## 3. Các lỗi nhỏ phát sinh / còn sót (P1)

### P1-1. Lỗi `Response body is already used` và thiếu kiểm tra `r.ok` trong `sw.js`
- **Vị trí**: `sw.js` (line 41–50)
  ```js
  if (req.mode === 'navigate') {
    e.respondWith(
      fetch(req).then(r => {
        const c = caches.open(VERSION);
        c.then(cache => cache.put('hsk_3_0_nightly_iphone_17_pro_max_edition.html', r.clone()));
        return r;
      }).catch(() => caches.match('hsk_3_0_nightly_iphone_17_pro_max_edition.html'))
    );
    return;
  }
  ```
- **Vấn đề**:
  1. `r.clone()` được gọi bất đồng bộ bên trong `c.then(...)` **sau khi** `return r;` đã giao stream `r` cho trình duyệt tiêu thụ → phát sinh lỗi `TypeError: Failed to execute 'clone' on 'Response': Response body is already used`.
  2. Chưa kiểm tra `if (r && r.ok)` trước khi ghi vào cache, có nguy cơ ghi đè trang lỗi 404/500 đè lên bản cache HTML chính.
- **Fix**: Clone đồng bộ trước khi `return r` (giống cách đã làm đúng ở line 55–58):
  ```js
  if (r && r.ok) {
    const copy = r.clone();
    caches.open(VERSION).then(cache => cache.put('hsk_3_0_nightly_iphone_17_pro_max_edition.html', copy));
  }
  ```

### P1-2. Icon chuông báo (`#btn-sound-toggle`) không đồng bộ trạng thái khi tải lại trang
- **Vị trí**: `hsk_3_0_nightly_iphone_17_pro_max_edition.html` (line 190–192, 926, 1195)
- **Vấn đề**: HTML tĩnh mặc định render `<i data-lucide="volume-2">`. Nếu người dùng tắt chuông (`state.soundEnabled = false` đã lưu trong `localStorage`) rồi tải lại trang (F5), `renderHeaderAndStats()` / `renderAll()` không cập nhật lại nút `#btn-sound-toggle`, khiến chuông đang tắt nhưng icon vẫn hiện bật (`volume-2`).
- **Fix**: Cập nhật `innerHTML` (hoặc `aria-pressed`) của `#btn-sound-toggle` ngay trong `renderHeaderAndStats()` trước khi `refreshIcons()` chạy.

### P1-3. Thiếu `saveState()` khi tạm dừng/đặt lại Timer và khi đổi bộ lọc cấp độ thẻ
- **Vị trí**: `hsk_3_0_nightly_iphone_17_pro_max_edition.html` (line 1369–1387 và line 1483–1491)
- **Vấn đề**:
  - `tickTimer()` chỉ gọi `saveState()` khi hết sạch một chặng (`rem === 0`). Nếu đang học chặng 20 phút còn 8 phút mà bấm **Tạm dừng** (`btn-timer-toggle`) hoặc **Đặt lại** (`btn-timer-reset`) rồi đóng app mở lại, số giây còn lại bị quay về 20:00.
  - Khi bấm chuyển bộ lọc cấp độ `.fc-level-btn` (`all / hsk1 / hsk2 / hsk3`), `state.flashcardLevel` và `state.flashcardIndex` thay đổi nhưng chưa gọi `saveState()`.
- **Fix**: Thêm `saveState()` vào nhánh tạm dừng của `btn-timer-toggle`, vào `btn-timer-reset`, và vào handler của `.fc-level-btn`.

### P1-4. Nút "Thử 14 ngày" (`#btn-load-demo`) gây lệch XP nếu đã đánh dấu bài học/thẻ trước đó
- **Vị trí**: `hsk_3_0_nightly_iphone_17_pro_max_edition.html` (line 1427–1447)
- **Vấn đề**: Handler đặt `state.xp = 0` và `state.checkedDates = {}`, nhưng giữ nguyên `state.completedUnits` và `state.cardRatings` cũ rồi cộng cứng `state.xp += 60` cho `h1_u1`, `h1_u2`. Nếu người dùng đã tick `h1_u3` từ trước, sau khi nạp demo mà bỏ tick `h1_u3` sẽ bị âm hụt 30 XP so với thực tế.
- **Fix**: Reset đồng bộ `state.completedUnits = { h1_u1: true, h1_u2: true }` và `state.cardRatings = {}` khi nạp dữ liệu mẫu (hoặc tính lại XP từ các unit/card hiện có).

### P1-5. Tinh chỉnh `manifest.webmanifest`, iOS Home Screen Icon & Comment Anki
- **Vị trí**: `manifest.webmanifest` (line 4, 13–20), `icon.svg` (line 3), `hsk_3_0_nightly_iphone_17_pro_max_edition.html` (line 9, 780)
- **Vấn đề**:
  1. Lỗi gõ chữ trong `manifest.webmanifest` line 4: `"lo referenced theo chuẩn HSK 3.0."` → nên sửa thành `"lộ trình theo chuẩn HSK 3.0."`.
  2. `manifest.webmanifest` khai báo `"purpose": "any maskable"` chung trên `icon.svg`, trong khi `icon.svg` có khung viền sát mép (`x="3" y="3"` trên `viewBox="0 0 64 64"`), sẽ bị cắt lẹm viền vàng trên Android maskable icon. Nên đổi thành `"purpose": "any"` (hoặc tách riêng file maskable có vùng an toàn 80%).
  3. iOS Safari khi "Add to Home Screen" bỏ qua SVG icon trong manifest và cần thẻ `<link rel="apple-touch-icon" sizes="180x180" href="apple-touch-icon.png">`.
  4. Trong `parseCsvLines()` (line 781), thêm điều kiện `if (hanzi.startsWith('#')) return;` để bỏ qua các dòng metadata đầu file của Anki (như `#separator:tab`, `#tags:hsk1,hsk2`).

---

## 4. Đề xuất nâng cấp tính năng tiếp theo (P2)

### A. Thuật toán SRS thực thụ (SM-2 rút gọn)
- Hiện tại 4 nút `Quên / Khó / Tốt / Dễ` chỉ lưu nhãn vào `cardRatings[id]` và lật vòng tròn `(flashcardIndex + 1) % deck.length` (line 1523–1538).
- **Đề xuất**: Lưu cấu trúc `{ interval, ease, reps, dueDate }` trong `state.srs[card.id]`:
  - `again`: `reps = 0`, `interval = 0` (ôn lại ngay trong phiên / hôm nay).
  - `hard`: `interval = Math.max(1, Math.round(interval * 1.2))`, `ease = Math.max(1.3, ease - 0.15)`.
  - `good`: `interval = reps === 0 ? 1 : reps === 1 ? 3 : Math.round(interval * ease)`.
  - `easy`: `interval = reps === 0 ? 4 : Math.round(interval * ease * 1.3)`, `ease += 0.15`.
- Hiển thị số lượng **"Cần ôn hôm nay: N thẻ"** ngay trên Tab *Hôm nay* và Tab *Thẻ SRS*.

### B. Sao lưu & Khôi phục dữ liệu (`.json`)
- Vì toàn bộ dữ liệu nằm trong `localStorage`, người dùng iOS xóa lịch sử Safari sẽ mất chuỗi ngày học và thẻ tự nhập.
- **Đề xuất**: Thêm 2 nút gọn ở cuối Tab *Công cụ* (hoặc cạnh nút *Đặt lại*): **Xuất bản sao lưu (`.json`)** và **Khôi phục từ file (`.json`)** kèm kiểm tra phiên bản schema (`state.__version = 1`).

### C. Trải nghiệm học buổi tối (Wake Lock + Phím tắt + Lịch nhắc `.ics`)
- **Screen Wake Lock API**: Tự giữ sáng màn hình điện thoại trong 3 chặng đầu của Timer (`srs`, `input`, `output`), và tự động `release()` ở chặng 4 (`winddown` — *"Tắt màn hình sáng, nghe nhại trước khi ngủ"*).
- **Phím tắt khi dùng trên máy tính**: `1 / 2 / 3 / 4` chấm điểm thẻ, `P` nghe phát âm, `← / →` chuyển thẻ.
- **Nhắc học 22:00**: Nút tải file lịch `.ics` định kỳ hằng tối để thêm trực tiếp vào Apple Calendar / Google Calendar (không cần backend Web Push).

### D. Mở rộng dữ liệu từ vựng HSK 3.0 tích hợp sẵn
- Bộ thẻ mặc định hiện có 18 từ mẫu (6 từ mỗi cấp). Có thể tách gói dữ liệu JSON tĩnh (`data/hsk1-3.json` do `sw.js` precache) chứa trọn bộ từ cốt lõi hoặc bộ 50–100 từ khởi đầu mỗi cấp kèm âm Hán–Việt.

---

## 5. Bảng thứ tự ưu tiên thực thi

| Ưu tiên | Hạng mục | Tệp liên quan | Mức độ ảnh hưởng |
|---|---|---|---|
| **P0** | Gỡ `integrity` + `crossorigin` khỏi `cdn.tailwindcss.com` (hoặc build `tailwind.css` local) | `hsk_3_0_nightly_...html:30` | Chặn đứng lỗi CORS làm sập toàn bộ giao diện |
| **P1** | Sửa `r.clone()` đồng bộ + kiểm tra `r.ok` trong nhánh `navigate` | `sw.js:43-47` | Tránh lỗi runtime Service Worker & tránh cache nhầm trang 404 |
| **P1** | Đồng bộ icon `#btn-sound-toggle` trong `renderHeaderAndStats()` | `hsk_3_0_nightly_...html:926` | Hiển thị đúng trạng thái âm thanh sau khi F5 |
| **P1** | Bổ sung `saveState()` cho pause/reset Timer & đổi level Flashcard | `hsk_3_0_nightly_...html:1371,1384,1488` | Giữ nguyên trạng thái dở dang khi đóng/mở lại app |
| **P1** | Reset đồng bộ `completedUnits` & `cardRatings` trong `#btn-load-demo` | `hsk_3_0_nightly_...html:1430` | Tránh lệch điểm XP sau khi bấm thử dữ liệu mẫu |
| **P1** | Sửa typo manifest, tách `maskable`, thêm `apple-touch-icon` & lọc `#` CSV | `manifest.webmanifest`, `html` | Chuẩn hóa cài đặt PWA trên cả iOS & Android |
| **P2** | Thuật toán SRS SM-2 + hàng đợi thẻ đến hạn (`dueDate`) | `hsk_3_0_nightly_...html` | Nâng cấp từ lật thẻ tuần tự sang lặp lại ngắt quãng thực sự |
| **P2** | Xuất / Nhập file sao lưu tiến độ `.json` | `hsk_3_0_nightly_...html` | Bảo vệ dữ liệu học tập dài hạn cho người dùng |
| **P2** | Screen Wake Lock API theo từng chặng + xuất lịch nhắc `.ics` | `hsk_3_0_nightly_...html` | Tối ưu trải nghiệm học thực tế trên điện thoại buổi tối |
