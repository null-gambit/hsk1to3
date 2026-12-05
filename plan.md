# Kế Hoạch Nâng Cấp HSK 3.0 Nightly Studio — Tự Khép Kín Chặng 2–4

Tài liệu đặc tả kế hoạch bổ sung nội dung và công cụ học tập cho **Chặng 2 (Bài mới)**, **Chặng 3 (Đầu ra)** và **Chặng 4 (Nghe nhẹ)** cùng **nhịp tuần 5+1+1**, bám sát 2 bản thiết kế gốc (*Lộ trình HSK 1–3 chuẩn HSK 3.0 bản 2025* và *Chương trình tự học 60 phút trước khi ngủ cho người đi làm*) trên nền mã nguồn hiện tại (`hsk_3_nightly.html`, `sw.js`, `data/hsk1-3.json`).

## 1. Hiện trạng & Khoảng trống cần lấp

| Thành phần | Hiện trạng trong mã nguồn | Khoảng trống so với 2 bản thiết kế | 
| ----- | ----- | ----- | 
| **Chặng 1 — SRS (10p / 7p)** | Đã hoàn chỉnh: 98 thẻ (18 builtin + 80 trong `data/hsk1-3.json`), thuật toán SM-2 (`state.srs`), phát âm `speechSynthesis`, ẩn Pinyin, nhập CSV/TSV | Đã đủ dùng; chỉ cần thêm cầu nối nhận từ mới đẩy sang từ Chặng 2 | 
| **Chặng 2 — Bài mới (20p)** | Mới có đồng hồ đếm ngược và danh sách 23 unit tĩnh trong `ROADMAP_DATA` (9 HSK 1, 7 HSK 2, 7 HSK 3) | Thiếu bài giảng chi tiết theo từng unit, thiếu dạng bài nền tảng (thanh điệu, thanh mẫu khó, 15 bộ thủ), chưa theo dõi tiến độ ngữ pháp (`66 / 141 / 237`) | 
| **Chặng 3 — Đầu ra (15p)** | Chỉ hiển thị dòng mô tả tĩnh *"Gõ 3 câu ứng dụng; từ HSK 2 viết 3–5 chữ"* | Thiếu ô gõ 3 câu + kiểm tra từ khóa, thiếu sổ câu đã viết, thiếu khung tập viết `<canvas>` cho HSK 2–3, thiếu chế độ **Nói 90s** cho Thứ 6 và Khẩu ngữ HSK 3 | 
| **Chặng 4 — Nghe nhẹ (15p / 8p)** | Đã có `releaseWakeLock()` tự nhả giữ sáng màn hình ở chặng `winddown` | Thiếu trình phát audio/TTS chạy nối tiếp có khoảng lặng nhại theo (*shadowing*), thiếu chế độ tối OLED và tự ngắt theo Sleep Timer | 
| **Nhịp tuần 5+1+1** | Mới hiển thị 4 thẻ chú thích tĩnh ở cuối `#panel-roadmap` | Chưa có logic tự đổi gợi ý theo thứ trong tuần (T6 tự bật Cai Pinyin + Nói 90s, T7 mở Mini-test, CN chế độ nghỉ chủ động) | 

## 2. Kiến trúc tích hợp tổng thể (Mobile-first & Offline 100%)

### 2.1. Giao diện: Không gian chặng động (`#stage-workspace`)

* Giữ nguyên 4 tab đáy chuẩn iPhone (`.bottom-nav`, breakpoint `520px`) và bảng màu **Neo-Shanghai Lacquer** (`#0E1110`, `#161B19`, `#2E8B6E`, `#D4A359`).

* Đặt một thẻ `#stage-workspace` ngay dưới `#timer-blocks` trong `#panel-today`. Khi người dùng chọn hoặc chuyển chặng trong Focus Timer, `#stage-workspace` tự chuyển đúng công cụ của chặng đó mà không cần rời đồng hồ:

  * `srs_full` / `srs_tired`: tóm tắt số thẻ đến hạn (`countDueToday()`) + nút nhảy nhanh sang Tab *Thẻ SRS*.

  * `input_full`: bài giảng hiện tại (`state.activeLessonId`) + nút đổi bài.

  * `output_full`: chuyển đổi gọn giữa **Gõ 3 câu**, **Nói 90s** (nổi bật vào Thứ 6 & HSK 3) và **Viết chữ** (tự hiện từ HSK 2).

  * `winddown_full` / `winddown_tired`: trình phát nghe thả lỏng + nút **Màn hình ngủ (Dim OLED)**.

* Thêm một thanh **Nhịp hôm nay (Day Mode Pill)** nhỏ ở đầu `#panel-today` tự nhận diện thứ hiện tại (`new Date().getDay()`):

  * **T2–T5**: Nhịp chuẩn (Nạp 6–8 từ/tối).

  * **Thứ 6**: Tự đề xuất bật `state.hidePinyin = true` (Cai Pinyin) và mở mặc định tab **Nói 90s** ở Chặng 3.

  * **Thứ 7**: Hiển thị nút **Làm Mini-test tuần (10 câu)** ngay trên thẻ Timer.

  * **Chủ nhật**: Gợi ý *Nghỉ chủ động* (chỉ ôn thẻ đến hạn hoặc nghe Chặng 4, không ép nạp bài mới).

### 2.2. Dữ liệu tĩnh & Offline Cache (`sw.js`)

Tách dữ liệu học thành các tệp JSON tĩnh đặt trong thư mục `data/`, tải lười (lazy-fetch) khi mở chặng tương ứng và precache qua Service Worker:

* `data/hsk1-3.json` (đã có): kho từ vựng mở rộng (hướng tới mở rộng dần đủ 300 / 500 / 1.000 từ).

* `data/lessons.json` (mới): nội dung 23 bài giảng khớp 1-1 theo `unit.id` trong `ROADMAP_DATA` (`h1_u1` … `h3_u7`).

* `data/winddown.json` (mới): các đoạn hội thoại chậm & truyện ngắn HSK 1–3 cho Chặng 4.

* Cập nhật `sw.js`: tăng `VERSION = 'hsk30-v3'` và đưa `data/lessons.json`, `data/winddown.json` vào `APP_SHELL`.

### 2.3. Nâng cấp Schema `state` (`__version: 2`)

Giữ tương thích ngược 100% với bản sao lưu `__version: 1` trong `loadState()` và `#btn-import-json`, bổ sung các trường:

```
{
  "activeLessonId": "h1_u1",
  "lessonGrammarDone": {},
  "dailySentences": {
    "2026-12-05": [
      { "id": "s1", "word": "公司", "text": "我的公司离家很近。", "ts": 1764940000000 }
    ]
  },
  "speakingLogs": {
    "2026-12-05": { "topic": "Giới thiệu một ngày đi làm", "durationSec": 90 }
  },
  "quizHistory": [],
  "winddownPrefs": {
    "source": "today",
    "rate": 0.85,
    "repeat": 2,
    "pauseMs": 2500
  }
}

```

Lưu ý: tệp ghi âm giọng nói ở mục **Nói 90s** chỉ giữ tạm trong phiên bằng `URL.createObjectURL(blob)` (không lưu vào `localStorage` để tránh đầy dung lượng 5MB trên Safari).

## 3. Chặng 2 (20p — Nạp bài mới): Hệ thống Bài giảng gắn Lộ trình

### 3.1. Ba khuôn mẫu (Template) bài giảng trong `data/lessons.json`

Thay vì ép mọi bài vào 1 khuôn duy nhất, dùng trường `type` để bám sát lộ trình HSK 3.0:

1. **`phonetics` (dành cho `h1_u1`, `h1_u2`)**:

   * Bảng 4 thanh điệu + vận mẫu đơn (`h1_u1`) hoặc cặp thanh mẫu dễ nhầm `j/q/x`, `z/c/s`, `zh/ch/sh` (`h1_u2`).

   * Nút nghe so sánh cặp tối thiểu (*minimal pairs*) bằng TTS (`zh-CN`, tốc độ `0.8x`) + mini-check 4 câu nghe chọn đúng âm.

2. **`radicals` (dành cho `h1_u3` và các mốc mở rộng chữ)**:

   * Bảng **15 bộ thủ cơ bản** (hình dạng, tên Hán–Việt, ý nghĩa gốc, 2 chữ Hán ví dụ) + 6–8 từ thời gian/ngày tháng.

3. **`standard` (cho các unit còn lại `h1_u4` … `h3_u7`)**:

   * **Từ vựng trọng tâm (6–8 từ)**: tham chiếu `cardIds` có sẵn hoặc khai báo inline (`hanzi`, `pinyin`, `meaning`, `hanviet`, `example`) kèm nút loa từng từ.

   * **Ngữ pháp cốt lõi (1–2 điểm/bài)**: gắn mã định danh thuộc bộ `66 / 141 / 237` điểm ngữ pháp HSK 1–3, hiển thị công thức + giải thích ngắn + 2 câu ví dụ.

   * **Hội thoại mini (4–6 câu)**: có nút phát từng câu, nút phát cả đoạn và công tắc ẩn/hiện Pinyin đồng bộ với `state.hidePinyin`.

   * **Danh sách chữ viết tay (`writeChars`)**: rỗng ở HSK 1 (`[]`), chứa 3–5 chữ trọng tâm ở HSK 2–3 để truyền thẳng sang Chặng 3.

### 3.2. Tương tác & Liên kết 2 chiều

* Bấm trực tiếp vào tên bất kỳ unit nào trong Tab *Lộ trình* (`#roadmap-units`) sẽ mở modal xem bài giảng (tách riêng thao tác tick checkbox hoàn thành).

* Nút **"Đẩy từ bài này vào hàng đợi SRS"**: nạp từ mới vào `state.extraCards` (nếu chưa tồn tại) và đặt `dueDate = getTodayKey()` trong `state.srs`, đồng thời cập nhật ngay số lượng *"Cần ôn hôm nay"*.

* Hiển thị thêm 1 dòng tiến độ nhỏ ở Tab *Lộ trình*: **Ngữ pháp đã học: X / 66** (HSK 1), **X / 141** (HSK 2), **X / 237** (HSK 3).

## 4. Chặng 3 (15p — Đầu ra): Đặt câu, Nói 90s & Luyện viết chữ

Chia thành 3 tab con gọn trong `#stage-workspace` khi ở Chặng 3:

### 4.1. Tab "Gõ 3 câu" (Mặc định T2–T5)

* Tự động gợi ý **3 từ mục tiêu** lấy từ `activeLessonId` (nếu chưa chọn bài, lấy 3 thẻ mới chấm `hard`/`good` gần nhất ở Chặng 1) kèm nút **Đổi từ gợi ý**.

* Với HSK 2–3, hiện thêm 1 chip **Mẫu câu gợi ý** (ví dụ `虽然…但是…`, `因为…所以…`, câu chữ `把 / 被`) lấy từ ngữ pháp bài đang học.

* Khi người dùng gõ vào `<textarea>`:

  * Kiểm tra realtime: tự highlight xanh ngọc chip từ khóa ngay khi câu chứa đúng chữ Hán mục tiêu.

  * Nút **Nghe lại câu** (`speechSynthesis` `zh-CN`) để tự kiểm tra nhịp điệu và thanh điệu.

  * Nút **Lưu câu** (`0/3 → 3/3`): lưu vào `state.dailySentences[today]`, hiển thị tiến độ hoàn thành 3 câu của tối hôm đó.

* Mục **Sổ câu đã đặt** (xem lại 7 ngày gần nhất, có nút *Gắn làm câu ví dụ cho thẻ SRS* nếu muốn dùng câu của chính mình khi ôn).

### 4.2. Tab "Nói 90s" (Mặc định Thứ 6 & chuyên sâu HSK 3 `h3_u6`)

* Đồng hồ đếm ngược độc lập **01:30** + 1 thẻ chủ đề gợi ý rút từ unit đang học (kèm 3–4 từ khóa gợi ý nói, tự ẩn Pinyin vào Thứ 6).

* Tích hợp **Ghi âm cục bộ (`MediaRecorder`)**: bấm *Ghi âm* → nói 90 giây → bấm *Dừng* → hiện thanh phát `<audio>` để tự nghe lại lỗi thanh điệu và tốc độ nói (có fallback nếu trình duyệt không cấp quyền micro: vẫn chạy đồng hồ 90s + thẻ chủ đề bình thường).

### 4.3. Tab "Viết chữ" (Tự hiện khi `activeLevel` là `hsk2` hoặc `hsk3`)

* Khung `<canvas>` vuông (`240×240px`) vẽ bằng Pointer Events (tối ưu cảm ứng ngón tay/bút trên iPhone, đặt `touch-action: none` để không bị cuộn trang khi viết).

* Nền vẽ sẵn lưới ô điền tự (`田`) nét đứt mờ + lớp chữ Hán mẫu mờ (`opacity: 0.18`) có nút bật/tắt để tập viết theo trí nhớ.

* Thanh điều khiển 3 nút: *Ẩn/Hiện chữ mẫu*, *Xóa nét*, *Chữ tiếp theo* (đếm tiến độ `3–5 chữ/tối` lấy từ `writeChars` của bài hiện tại).

## 5. Chặng 4 (15p / 8p — Nghe nhẹ): Trình phát Audio & TTS thả lỏng

### 5.1. Hai chế độ nguồn phát

1. **TTS Shadowing Playlist (Self-contained 100%, không cần tải MP3)**:

   * Chọn nguồn phát: *Câu ví dụ hôm nay* (từ thẻ đã ôn + câu vừa gõ ở Chặng 3), *Hội thoại Chặng 2*, hoặc *Nghe chậm trước khi ngủ* (`data/winddown.json`).

   * Điều khiển tối giản cho việc nghe nhại: Tốc độ (`0.75x / 0.85x / 1.0x`), Lặp mỗi câu (`1x / 2x / 3x`), Khoảng lặng nhại theo (`2s / 3s / 4s`).

   * Hiển thị chữ Hán lớn + dòng dịch ẩn mặc định (chạm nhẹ mới hiện) để ưu tiên phản xạ nghe.

2. **Trình phát tệp Audio cục bộ (Local MP3/M4A)**:

   * Nút **Chọn file audio từ máy** (`<input type="file" accept="audio/*">`) phát qua thẻ `<audio>` chuẩn với tốc độ `0.75x–1.25x` và tua lùi `-5s` để nghe lại câu khó.

   * Gắn `navigator.mediaSession` (tiêu đề bài nghe, nút Play/Pause/SeekBackward) để điều khiển ngay từ màn hình khóa iPhone.

### 5.2. Tối ưu học trước khi ngủ & Lưu ý iOS Safari

* **Đồng bộ Sleep Timer**: Khi đồng hồ Chặng 4 về `00:00`, hủy hàng đợi `speechSynthesis` và giảm âm lượng `<audio>` mượt trong 5 giây (fade-out) rồi dừng hẳn — **tắt chuông báo thức `playGentleChime()` riêng ở cuối Chặng 4** để không làm giật mình lúc sắp ngủ.

* **Chế độ Màn hình ngủ (Dim OLED)**: Nút phủ toàn màn hình nền đen thuần `#000000`, chỉ hiện đồng hồ mờ, câu đang đọc mờ và 1 nút Tạm dừng lớn.

* **Xử lý giới hạn iOS Safari**: Vì iOS Safari có thể tạm ngắt `speechSynthesis` khi khóa cứng màn hình, hiển thị 1 dòng ghi chú ngắn: dùng **TTS + Dim OLED** khi để máy sáng mờ cạnh gối, hoặc nạp **file MP3 cục bộ** nếu muốn khóa hẳn màn hình.

## 6. Mini-test Thứ 7 & Kiểm tra chặng

* Dùng chung 1 engine tạo bài kiểm tra nhanh (**10 câu** cho Mini-test Thứ 7, **15 câu** cho các mốc Kiểm tra chặng như `h1_u4`, `h1_u9`, `h2_u7`, `h3_u7`).

* Tự động sinh 3 dạng câu hỏi từ chính tập thẻ đã học (`state.srs` + bài trong tuần):

  1. **Nghe âm chọn chữ Hán / nghĩa** (phát TTS, 4 đáp án).

  2. **Nhìn chữ Hán (ẩn Pinyin) chọn nghĩa đúng**.

  3. **Sắp xếp cụm từ thành câu hoàn chỉnh** (tách từ câu `example` của thẻ).

* Sau khi nộp bài: hiển thị điểm, danh sách câu sai, nút **"Đẩy từ sai về ôn lại ngay"** (đặt lại `interval = 0`, `dueDate = today` trong `state.srs`) và cộng `+20 XP` cho lần hoàn thành Mini-test tuần.

## 7. Lộ trình triển khai 3 pha & Checklist nghiệm thu

| Pha | Phạm vi thực hiện | Tệp tạo / sửa | Checklist nghiệm thu (DoD) | 
| ----- | ----- | ----- | ----- | 
| **Pha 1: Chặng 3 + Chặng 4 + Khung chặng** | Lắp `#stage-workspace` dưới Timer; nâng `state` lên v2 (tương thích v1); hoàn thiện **Chặng 3** (Gõ 3 câu + kiểm tra từ khóa + Sổ câu + **Tab Nói 90s** có `MediaRecorder`); hoàn thiện **Chặng 4** (TTS Shadowing Playlist + Dim OLED + Sleep Timer tự ngắt không kêu chuông) | `hsk_3_nightly.html` | Chuyển 4 chặng đổi đúng workspace; gõ câu khớp từ khóa sáng xanh và lưu qua F5; Nói 90s chạy được cả khi từ chối mic; Chặng 4 tự dừng êm khi hết giờ; Export/Import JSON giữ đủ dữ liệu mới | 
| **Pha 2: Chặng 2 (Bài giảng) + Nhịp tuần 5+1+1** | Tạo `data/lessons.json` (hoàn thiện trước 9 bài HSK 1 gồm 2 bài `phonetics`, 1 bài `radicals`, 6 bài `standard`; khung dữ liệu HSK 2–3); UI đọc bài giảng trong Chặng 2 & modal từ Tab *Lộ trình*; nút đẩy từ vào SRS; đếm tiến độ ngữ pháp `66/141/237`; thanh Day Mode 5+1+1; nâng `sw.js` lên `v3` | `hsk_3_nightly.html`, `data/lessons.json`, `sw.js` | Bấm unit ở Tab Lộ trình mở đúng bài; nút đẩy SRS cập nhật đúng `due-today`; chế độ offline (tắt mạng) vẫn mở được bài giảng; Thứ 6 tự gợi ý Cai Pinyin + Nói 90s | 
| **Pha 3: Viết tay HSK 2–3 + Mini-test T7 + Audio MP3** | Thêm tab **Viết chữ `<canvas>` ô điền tự** cho HSK 2–3; dựng engine **Mini-test Thứ 7 / Kiểm tra chặng** đẩy từ sai về SRS; bổ sung **Local Audio Player + Media Session API** và `data/winddown.json` cho Chặng 4 | `hsk_3_nightly.html`, `data/winddown.json`, `sw.js` | Vẽ mượt bằng ngón tay trên màn hình cảm ứng không bị trôi trang; Mini-test đẩy đúng từ sai về hàng đợi SRS hôm nay; phát MP3 cục bộ điều khiển được trên màn hình khóa | 

## 8. Quy tắc an toàn khi chỉnh sửa mã nguồn hiện tại

* **Không phá vỡ các bản vá trước**: giữ nguyên parser CSV RFC 4180, singleton `sharedAudioCtx`, mốc thời gian `Date.now()` cho Timer, `setDateMode()` đồng bộ XP/Freeze và cơ chế bẫy focus cho modal.

* **Chống XSS tuyệt đối**: mọi câu người dùng gõ ở Chặng 3 (`dailySentences`) và dữ liệu nạp từ JSON đều render qua `.textContent` hoặc escape HTML trước khi chèn DOM.

* **Kiểm soát kích thước & hiệu năng**: tách sự kiện khỏi các hàm `render*()` (gắn 1 lần trong `bindEvents()` hoặc dùng event delegation trên `#stage-workspace`) để tránh rò rỉ listener khi chuyển chặng nhiều lần.