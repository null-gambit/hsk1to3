# Đề Xuất Kiến Trúc & Refactor Trung Hạn — HSK 3.0 Nightly Studio

> **Phiên bản tài liệu**: Rev 4 (2026-12-06) — Kế hoạch tái cấu trúc kỹ thuật trung hạn chuẩn bị cho giai đoạn mở rộng HSK 4–6
> **Phạm vi**: Kiến trúc mã nguồn, mô hình lưu trữ trạng thái, chuẩn hóa dữ liệu, CSS/PWA runtime và quy trình kiểm định/triển khai (không thay đổi tính năng UX hiện có).

---

## 1. Bối cảnh & Động lực Refactor (Vì sao cần làm trước khi lên HSK 4+?)

Qua các đợt nâng cấp v2 → v3 và mở rộng đủ 990 thẻ HSK 1–3 cùng 272 mục ngữ pháp, sản phẩm đã đạt độ hoàn thiện cao về mặt nghiệp vụ học tập. Tuy nhiên, cấu trúc **Single-File Monolith** hiện tại đang chạm ngưỡng giới hạn kỹ thuật:

| Chỉ số hiện trạng | Số liệu đo thực tế | Hệ quả kỹ thuật |
| :--- | :--- | :--- |
| Kích thước `hsk_3_nightly.html` | **4.256 dòng (~464,5 KB)** | Khó đọc hiểu, tốn token và dễ lỗi khi nhiều AI agent cùng chỉnh sửa. |
| Dữ liệu JSON nhúng cứng inline | **~197,5 KB** (`BUILTIN_LESSONS` 182 KB) | Nhân đôi dữ liệu với `data/*.json`; từng gây lỗi cú pháp làm trắng trang khi sync bằng regex. |
| Độ dài hàm lớn nhất | `bindEvents()` **1.165 dòng**, `renderStageWorkspace()` **515 dòng** | ~35 biến trạng thái phiên (`let`) dùng chung trong 1 IIFE; không thể viết unit test độc lập. |
| Dung lượng `localStorage` mỗi lần `saveState()` | **~220–240 KB** (chứa bản sao 990 thẻ trong `state.extraCards`) | Nếu mở rộng HSK 4–6 (~2.500–5.000 từ), `JSON.stringify` đồng bộ sẽ gây giật UI và chạm trần quota 5 MB của iOS Safari. |
| CSS Runtime | `<script src="https://cdn.tailwindcss.com/3.4.17">` | Trình duyệt phải tải trình biên dịch JS và quét toàn bộ DOM mỗi lần mở app; không gắn được SRI (`integrity`). |

### 5 điểm nghẽn chính cần giải quyết triệt để
1. **Phình nổ `localStorage` & File Backup:** Đang lưu cả dữ liệu từ điển tĩnh (`extraCards`) chung với dữ liệu tiến độ cá nhân (`srs`, `checkedDates`).
2. **Bẫy đồng bộ kép (`data/*.json` ↔ `BUILTIN_*` inline):** Sửa nội dung phải cập nhật hai nơi; chế độ mở qua `file://` vẫn bị lệch (bài giảng có 990 từ nhưng `BUILTIN_EXTRA_CARDS` chỉ có 80 thẻ).
3. **Phân mảnh nguồn chân lý (Split-Brain Metadata):** Tiêu đề bài, tổng ngữ pháp, từ gợi ý nói/ghép câu bị khai báo lặp giữa JS (`ROADMAP_DATA`, `SPEAKING_TOPICS`, `SCRAMBLE_SENTENCES`) và `data/lessons.json`, dẫn đến lệch số liệu (66/141 vs 70/148) hoặc lọt từ vượt cấp.
4. **Xung đột khi phối hợp đa Agent:** Mọi tính năng (Timer, SRS, Ghi âm, Viết chữ Canvas, Mini-test, Nghe Chặng 4) nằm chung trong một tệp HTML duy nhất.
5. **Thiếu cổng kiểm định tự động (CI Gate) & Rò rỉ tệp rác khi Deploy:** GitHub Actions đang đẩy nguyên thư mục gốc `.` (kèm `.bak`, tài liệu nội bộ) lên GitHub Pages mà không chạy kiểm tra toàn vẹn dữ liệu.

---

## 2. Nguyên tắc Thiết kế Kiến trúc Mới

* **Zero-Framework, Native ES Modules:** Giữ nguyên tinh thần Vanilla JS gọn nhẹ — **không** đưa React/Vue hay bundler phức tạp vào dự án. Sử dụng chuẩn `<script type="module" src="src/app.js">` được mọi trình duyệt hiện đại (đặc biệt Safari iOS) hỗ trợ gốc.
* **Single Source of Truth (Một nguồn chân lý duy nhất):** Mọi dữ liệu học liệu nằm duy nhất ở `data/*.json`. Nếu cần xuất bản 1 tệp HTML độc lập để mở qua `file://`, tệp đó phải được **sinh tự động qua script build** thay vì sửa tay trong mã nguồn.
* **Tách rời hoàn toàn Dữ liệu Học liệu (Static Catalog) và Tiến độ Học viên (User State):** Kho thẻ 1.000–5.000 từ thuộc về tầng Cache/Memory; `localStorage` chỉ lưu dấu vết học tập của riêng người dùng.
* **Chuyển đổi từng bước (Incremental Strangler):** Không đập đi xây lại từ đầu; mỗi pha refactor đều giữ nguyên giao diện, tương thích ngược 100% với dữ liệu `localStorage` và file backup `.json` hiện có.

---

## 3. Sáu Trụ cột Refactor Trung hạn

### Trụ cột 1: Tách Kho Từ Điển Tĩnh khỏi `localStorage` (State Schema v3)

**Vấn đề hiện tại:** `ensureExtraCards()` chép toàn bộ 990 object thẻ từ `data/hsk1-3.json` vào `state.extraCards` rồi ghi xuống `localStorage` mỗi khi người dùng bấm nút bất kỳ có gọi `saveState()`.

**Thiết kế mới:**
1. **Tầng Học liệu tĩnh (`CatalogStore` trong bộ nhớ RAM + Cache Storage của `sw.js`):**
   * Tách dữ liệu theo từng cấp độ để sẵn sàng mở rộng HSK 4–6 mà không làm chậm lần tải đầu:
     * `data/deck-hsk1.json` (302 thẻ)
     * `data/deck-hsk2.json` (197 thẻ)
     * `data/deck-hsk3.json` (491 thẻ)
     * *(Tương lai)* `data/deck-hsk4.json`, `data/lessons-hsk4.json` — chỉ tải lười (lazy-fetch) khi học viên bật cấp độ tương ứng.
   * Xây dựng `Map<cardId, Card>` trong RAM ngay khi khởi động để truy xuất thẻ $O(1)$ thay vì duyệt mảng `.find()` lặp đi lặp lại.
2. **Tầng Trạng thái người dùng (`state` v3 trong `localStorage`):**
   * **Xoá bỏ hoàn toàn `state.extraCards`** khỏi `state` và khỏi file xuất sao lưu `.json`.
   * Giữ lại duy nhất dữ liệu cá nhân hóa:
     * `srs`: `{ [cardId]: { interval, ease, reps, dueDate } }`
     * `cardRatings`, `exampleOverrides`: `{ [cardId]: "câu ví dụ tự đặt" }`
     * `customCards`: chỉ chứa thẻ do người dùng tự nhập qua CSV/TSV.
     * `checkedDates`, `todayTasks`, `completedUnits`, `lessonGrammarDone`, `lessonProgress`, `dailySentences`, `speakingLogs`, `quizHistory`, cấu hình giao diện/âm thanh.
   * **Migration an toàn (`v1/v2 → v3`):** Khi đọc `localStorage` hoặc import file backup cũ có sẵn `extraCards`, trình migrate tự động bỏ qua các thẻ trùng ID chuẩn (`x1*`, `x2*`, `x3*`), chỉ giữ lại các thẻ người dùng tự tạo (nếu có) chuyển sang `customCards`, đồng thời bảo toàn 100% lịch sử `state.srs`.
   * **Bọc Debounce cho `saveState()`:** Gom các thao tác cập nhật liên tiếp trong 150ms (kèm `pagehide` / `visibilitychange` flush ngay lập tức) và giảm kích thước payload từ **~230 KB xuống < 15 KB**.

---

### Trụ cột 2: Hợp nhất Nguồn Chân lý cho Học liệu & Lộ trình

**Vấn đề hiện tại:** Thông tin bài học đang nằm rải rác ở 4 nơi (`ROADMAP_DATA`, `SPEAKING_TOPICS`, `SCRAMBLE_SENTENCES` trong JS và `data/lessons.json`).

**Thiết kế mới:**
* Đưa toàn bộ metadata cấp độ (`vocabCount`, `readChars`, `writeChars`, `examFormat`, `grammarTotal`) và thông tin tuần học (`week`: `"Tuần 1"`, `"3A · Th.8"`) vào thẳng cấu trúc cấp/bài trong `data/lessons.json` (nâng lên `schema: 3`).
* Chuyển `SPEAKING_TOPICS` và `SCRAMBLE_SENTENCES` về tệp dữ liệu JSON (hoặc gắn trực tiếp vào từng bài giảng trong `lessons.json`).
* **Lợi ích:**
  * Xoá bỏ hoàn toàn tình trạng lệch tên bài hoặc lệch tổng số ngữ pháp giữa Tab *Lộ trình* và Tab *Phòng học*.
  * Mọi câu ghép và từ gợi ý nói đều đi qua cùng một script kiểm định từ vựng theo cấp HSK, chặn đứng lỗi lọt từ HSK 4+ vào bài HSK 1–3.

---

### Trụ cột 3: Modular hóa Mã nguồn theo Miền Nghiệp vụ (ES Modules)

Chia tách tệp `hsk_3_nightly.html` (4.256 dòng) thành cấu trúc module phẳng, dễ đọc, mỗi tệp **150–350 dòng** với ranh giới trách nhiệm rõ ràng:

```text
HSK1to3/
├── index.html                  # App shell HTML thuần (~450 dòng markup, không chứa inline JSON/logic)
├── sw.js                       # Service Worker (cache shell + assets + data)
├── manifest.webmanifest
├── assets/
│   └── styles.css              # CSS biên dịch tĩnh từ Tailwind + Design Tokens (thay CDN runtime)
├── data/
│   ├── deck-hsk1.json
│   ├── deck-hsk2.json
│   ├── deck-hsk3.json
│   ├── lessons.json            # Nguồn chân lý duy nhất cho lộ trình + 23 bài giảng + bài tập
│   └── winddown.json
├── src/
│   ├── app.js                  # Điểm khởi chạy (boot), điều phối chuyển Tab & phím tắt toàn cục
│   ├── core/
│   │   ├── state.js            # Quản lý state v3, pub/sub nhẹ, migration v1/v2→v3, saveState
│   │   ├── catalog.js          # Tải & lập chỉ mục Map cho deck/lessons/winddown
│   │   ├── audio.js            # Singleton AudioContext + bộ điều phối speechSynthesis chống chồng chéo
│   │   ├── modal.js            # Quản lý focus-trap, Esc, đóng/mở a11y cho mọi modal & Dim OLED
│   │   └── dom.js              # Hàm tiện ích escapeHtml, cache selector, formatDateKey
│   ├── domain/
│   │   ├── srs.js              # Thuật toán SM-2, hàng đợi thẻ đến hạn, lọc đồng nhất theo cấp
│   │   ├── streak.js           # setDateMode, computeMetrics, hệ thống huy hiệu, Day Mode 5+1+1
│   │   ├── csv-backup.js       # Parser CSV/TSV RFC 4180, xuất/nhập JSON v3, xuất lịch .ics
│   │   └── quiz-engine.js      # Logic sinh đề Mini-test Thứ 7 & Kiểm tra chặng (thuần dữ liệu)
│   └── features/
│       ├── timer-view.js       # Đồng hồ 4 chặng, Wake Lock API, dirty-check render
│       ├── flashcards-view.js  # Giao diện lật thẻ SRS, phím tắt 1-4/Space/P, modal nhập CSV
│       ├── roadmap-view.js     # Giao diện Lộ trình, tiến độ ngữ pháp & điều kiện hoàn thành bài
│       ├── stage-input.js      # Chặng 2: Render bài giảng (phonetics / radicals / standard)
│       ├── stage-output.js     # Chặng 3: Đặt 3 câu, Ghép câu, Nói 90s (MediaRecorder), Canvas viết chữ
│       ├── stage-winddown.js   # Chặng 4: TTS Shadowing, Local Audio + MediaSession, Dim OLED
│       └── quiz-modal.js       # Giao diện làm bài & đẩy từ sai về SRS
├── scripts/
│   ├── validate_data.py        # Kiểm định toàn vẹn JSON, Hán-Việt, cấp độ HSK, chính tả
│   └── build_dist.mjs          # Đóng gói thư mục dist/ sạch (và tuỳ chọn xuất bản single-file offline)
└── tests/
    ├── srs.test.mjs            # Unit test chạy trực tiếp bằng `node --test`
    ├── streak.test.mjs
    ├── csv.test.mjs
    └── migration.test.mjs
```

**Cải tiến kỹ thuật quan trọng khi tách module:**
* **Đóng gói trạng thái phiên cục bộ:** Các biến tạm (`wdPlaying`, `wdQueue`, `hwStrokes`, `mediaRecorder`, `scramblePool`...) được đóng gói riêng trong module của từng chặng thay vì phơi bày thành 35 biến toàn cục.
* **Bộ điều phối TTS tập trung (`src/core/audio.js`):** Giải quyết triệt để race-condition khi người dùng bấm phát âm thẻ/hội thoại trong lúc trình phát Chặng 4 đang chạy ngầm.
* **Thân thiện với Multi-Agent:** Agent sửa kho thẻ chỉ chạm `data/`, agent sửa Canvas viết chữ chỉ chạm `src/features/stage-output.js`, agent sửa thuật toán ôn tập chỉ chạm `src/domain/srs.js` — không bao giờ giẫm chân nhau.

---

### Trụ cột 4: Biên dịch CSS Tĩnh & Chuẩn hóa Hệ thống Design Tokens

**Vấn đề hiện tại:** Phụ thuộc `cdn.tailwindcss.com` lúc runtime và còn hơn 20 vị trí dùng mã màu hex trần (`#A33B32`, `#6E7D77`, `#DCD6C9`, `#1E2623`...) trộn lẫn giữa HTML và chuỗi template JS.

**Thiết kế mới:**
1. **Định nghĩa bảng token ngữ nghĩa (Semantic CSS Variables)** cho cả Light & Dark mode ngay trong CSS gốc:
   * `--bg-outer`, `--bg-main`, `--bg-card`, `--bg-inset`, `--border-hair`
   * `--text-main`, `--text-muted`
   * `--accent-jade`, `--accent-gold`, `--status-danger`, `--status-freeze`, `--heatmap-empty`, `--ring-track`
2. **Biên dịch sẵn `assets/styles.css` (~15–20 KB minified):**
   * Dùng Tailwind CLI (hoặc PostCSS một lệnh) xuất ra tệp CSS tĩnh duy nhất, đưa vào `APP_SHELL` của `sw.js`.
   * **Lợi ích:** Xoá bỏ ~110 KB JS biên dịch lúc mở trang, loại bỏ hoàn toàn rủi ro CORS/CDN lỗi mạng, tăng điểm Lighthouse Performance trên di động lên 98–100, và hoạt động offline tuyệt đối ngay từ lần cài đặt đầu tiên.

---

### Trụ cột 5: Bộ Kiểm định Tự động (Validation & Unit Test Không Cần Trình Duyệt)

Để ngăn lỗi dữ liệu tái diễn khi mở rộng hàng nghìn từ ở HSK 4+, thiết lập 2 lớp chốt chặn tự động chạy dưới 2 giây:

1. **`scripts/validate_data.py` (Kiểm định học liệu):**
   * Kiểm tra cú pháp JSON và schema của toàn bộ `data/*.json`.
   * Đảm bảo 0 broken references (`lesson.vocab[].id` phải tồn tại trong deck cùng cấp), 0 trùng ID, 0 trùng Hanzi ngoài danh sách đa âm cho phép.
   * Kiểm tra quy tắc Hán-Việt: số âm tiết khớp số chữ Hán (trừ hậu tố `儿`), viết hoa đầu từ, đối chiếu danh sách đen từ thuần Việt (`Húp`, `Cơm`, `Mì`, `Bánh`...).
   * Phát hiện ký tự chữ Hán bị sót bất thường trong các trường tiếng Việt (`meaning`, `title`, `note`) và kiểm tra câu ví dụ không dùng từ vượt cấp.
2. **Unit Tests bằng `node --test` (Không cần cài Jest/Vitest nặng nề):**
   * Tận dụng trình chạy test tích hợp sẵn của Node.js 20+ để kiểm thử các module thuần logic trong `src/domain/` và `src/core/`:
     * `srs.test.mjs`: Kiểm tra tính toán `interval`, `ease`, `dueDate` cho 4 mức chấm điểm và bộ lọc `countDueToday`.
     * `streak.test.mjs`: Kiểm tra cộng/trừ XP, hoàn trả Freeze khi bật/tắt điểm danh trên Heatmap, tính chuỗi ngày qua mốc năm mới/DST.
     * `migration.test.mjs`: Đảm bảo nạp state từ v1 (18 thẻ `c1..c18`), v2 (80 hoặc 990 thẻ trong `extraCards`) sang v3 không mất bất kỳ lịch sử ôn tập nào.
     * `csv.test.mjs`: Kiểm tra parser RFC 4180 với dấu phẩy trong ngoặc kép, BOM, dòng comment `#` của Anki.

---

### Trụ cột 6: Chuẩn hóa Đóng gói PWA, Service Worker & GitHub Pages CI/CD

**Vấn đề hiện tại:** `.github/workflows/deploy.yml` đang upload toàn bộ thư mục gốc `.` (bao gồm các file `.bak`, `agent_context.md`, `plan.md`, `propose.md`), và `sw.js` phải nhớ tăng chuỗi `VERSION` thủ công.

**Thiết kế mới:**
* **Script đóng gói `scripts/build_dist.mjs`:**
  1. Tạo thư mục sạch `dist/` chỉ chứa đúng các tệp phục vụ người dùng cuối (`index.html`, `manifest.webmanifest`, icons, `assets/`, `src/`, và các tệp JSON chính thức trong `data/`).
  2. Tính mã băm SHA-256 rút gọn từ nội dung toàn bộ tệp trong `dist/` và tự động ghi vào hằng số `const VERSION = 'hsk30-<hash>'` trong `dist/sw.js` → **không bao giờ còn lỗi quên nâng version Service Worker gây kẹt cache cũ**.
  3. *(Tuỳ chọn `--single-file`)*: Tự động gộp CSS + ES Modules + `data/*.json` thành 1 tệp `dist/hsk_nightly_portable.html` duy nhất dành riêng cho nhu cầu chép file chạy offline qua `file://`.
* **Nâng cấp `.github/workflows/deploy.yml`:**
  * Chạy tuần tự: `python3 scripts/validate_data.py` → `node --test tests/*.test.mjs` → `node scripts/build_dist.mjs` → chỉ upload thư mục `dist/` lên GitHub Pages. Nếu dữ liệu lỗi hoặc test trượt, chặn deploy ngay lập tức.

---

## 4. Lộ trình Triển khai An toàn (4 Pha Độc Lập)

Mỗi pha có thể thực hiện, kiểm thử và commit độc lập trong 1 phiên làm việc ngắn mà không làm gián đoạn ứng dụng đang chạy:

| Pha | Hạng mục công việc | Đầu ra & Tiêu chí nghiệm thu (DoD) | Rủi ro |
| :--- | :--- | :--- | :---: |
| **Pha 1: Chốt chặn Chất lượng & Dọn sạch CI/CD** | Viết `scripts/validate_data.py`; dọn file `.bak`, cập nhật `.gitignore`; tạo `scripts/build_dist.mjs` bước đầu để `deploy.yml` chỉ đẩy thư mục `dist/` sạch + tự băm version `sw.js`. | CI chạy kiểm định tự động; GitHub Pages không còn chứa file `.bak` hay tài liệu nội bộ. | Rất thấp |
| **Pha 2: State v3 & Hợp nhất Dữ liệu Học liệu** | Gỡ `state.extraCards` khỏi `localStorage` (kèm hàm migrate v1/v2 → v3 và unit test `migration.test.mjs`); tách `deck-hsk1..3.json`; gộp metadata `ROADMAP_DATA`, `SPEAKING_TOPICS`, `SCRAMBLE_SENTENCES` vào `data/`. | Dung lượng `localStorage` giảm >90% (< 15 KB); import file backup cũ giữ nguyên 100% lịch sử SRS & chuỗi ngày học. | Thấp |
| **Pha 3: Tách ES Modules (`src/`) & Unit Tests** | Tách mã JS từ `hsk_3_nightly.html` sang `src/core/`, `src/domain/`, `src/features/`; bỏ toàn bộ khối `BUILTIN_*` inline trong mã nguồn gốc; bổ sung `node --test` cho SRS, Streak, CSV. | Không tệp JS nào vượt quá 400 dòng; `node --test` xanh 100%; mọi luồng 4 chặng hoạt động y hệt bản cũ; `index.html` đóng vai trò cổng chính (giữ `hsk_3_nightly.html` redirect ngược để không gãy bookmark cũ). | Trung bình |
| **Pha 4: CSS Tĩnh, Design Tokens & Sẵn sàng HSK 4** | Biên dịch `assets/styles.css`, gỡ `<script src="https://cdn.tailwindcss.com/...">`; thay mã màu hex rời bằng semantic tokens; hỗ trợ tải động gói cấp độ mới (`deck-hsk4.json`). | App mở tức thì không cần biên dịch CSS runtime; offline 100% từ lần tải đầu; thêm cấp HSK 4 chỉ cần thêm tệp JSON mà không phải sửa kiến trúc app. | Thấp |

---

## 5. Kỳ vọng Kết quả (Trước vs. Sau Refactor)

| Tiêu chí | Hiện tại (v3 Monolith) | Sau Refactor Trung hạn (v4 Modular) |
| :--- | :--- | :--- |
| **Tệp lớn nhất trong repo** | `hsk_3_nightly.html` (4.256 dòng / 464 KB) | Mỗi module JS ~150–350 dòng (< 15 KB) |
| **Đồng bộ dữ liệu khi sửa bài/từ** | Phải sửa `data/*.json` + chạy script vá regex vào HTML | Sửa duy nhất `data/*.json` (1 nguồn chân lý) |
| **Dung lượng ghi `localStorage`** | ~230 KB (tăng tuyến tính theo số từ HSK) | **< 15 KB** (không phình to kể cả khi lên 5.000 từ HSK 6) |
| **Tải CSS & Khởi động trên iPhone** | Chờ tải & chạy Tailwind JS compiler trên trình duyệt | File `styles.css` tĩnh ~18 KB cache sẵn ở Service Worker |
| **Kiểm thử tự động** | Chỉ có `node --check` cú pháp thủ công | Validate học liệu + Unit test logic (`node --test`) chặn ngay trên CI |
| **Khả năng làm việc song song nhiều Agent** | Dễ xung đột trên cùng 1 file HTML | Cô lập hoàn toàn theo từng module và tệp dữ liệu |
