# Đề xuất cải tiến dự án HSK1to3

> Tài liệu được tạo từ việc phân tích file `hsk_3_0_nightly_iphone_17_pro_max_edition.html` (1329 dòng).
>
> **Phiên bản**: Rev 2 — đã được audit thứ 2 đối chiếu trực tiếp với mã nguồn. Buck đã được chia lại theo đúng mức độ nghiêm trọng, bỏ 1 mục sai, sửa 2 giải pháp bị lỗi kỹ thuật và bổ sung 5 bug iOS/logic bị bỏ sót.

## Tổng quan dự án

App web một file (PWA-style) bằng tiếng Việt để học HSK 1–3, gồm 4 tab:

- **Hôm nay**: Focus Timer (4 chặng) + Điểm danh 60p/15p + Heatmap 12 tuần + Badges.
- **Lộ trình**: 3 cấp HSK, mỗi cấp có các chặng/tuần + checkbox hoàn thành + tiến độ %.
- **Thẻ SRS**: Flashcard lọc theo level, Ẩn pinyin, Phát âm zh-CN, 4 nút đánh giá (Quên/Khó/Tốt/Dễ) **+ Nút "+CSV" mở modal nhập từ vựng** (line 351).
- **Công cụ**: Lưới tài liệu (Chuẩn 3.0 / GitHub).

- **Frontend**: HTML tĩnh + Tailwind CDN 3.4.17, lucide icons, canvas-confetti.
- **Layout**: Giả iPhone 17 Pro Max (440px) trên desktop, edge-to-edge trên mobile.
- **State**: Lưu trong `localStorage` key `hsk30_nightly_studio_v1` (theme, timer, checkedDates, completedUnits, cardRatings, customCards, xp, freezes...).
- **Logic chính**: `computeMetrics()` tính streak/sessions, `doCheckIn(mode)` điểm danh + phát confetti, `renderAll()` vẽ lại toàn bộ UI, `renderResources()` vẽ lưới tài nguyên + bind modal CSV.

---

## Bug cần sửa (Ưu tiên cao — P0)

### 1. Bug trùng listener nghiêm trọng trong `renderResources` (line 936–1029)
`renderResources()` gắn lại `addEventListener` cho `btn-open-import`, `btn-close-import`, `csv-file-input`, `btn-confirm-import`, `btn-clear-custom` **mỗi lần gọi**.

Mà `renderResources()` được gọi:
- 1 lần bởi `renderAll()` khởi tạo,
- mỗi lần user bấm filter "Tất cả / Chuẩn 3.0 / GitHub" (line 1314).

→ Bấm filter 3 lần rồi bấm "Nhập vào bộ thẻ" sẽ import cùng một bộ thẻ **3 lần** → duplicate cards. Cũng leak memory.

**Fix**: Tách phần bind CSV modal ra `bindEvents()` (chỉ chạy 1 lần), `renderResources()` chỉ vẽ lưới tài nguyên.

### 2. CSV parser không xử lý field có dấu phẩy trong ngoặc kép (line 945)
`line.split(',')` sau khi strip `"` đầu/cuối → vỡ ngay khi nghĩa chứa `,` (rất phổ biến trong export Anki/SayMei).

**Fix**: dùng parser RFC 4180 thật sự — duyệt ký tự, nhận diện `""` là dấu ngoặc kép thoát bên trong field, giữ nguyên cột trống (vd `白天,báitiān,,hsk1` phải ra 4 cột với cột meaning rỗng). KHÔNG dùng regex `matchAll(/(?:[^,"]+|"[^"]*")+/g)` vì nó sẽ bỏ qua dấu `,` giữa 2 field liền nhau và tụt toàn bộ cột phía sau. Tham chiếu: `String.split` thay bằng state-machine nhỏ, hoặc nhúng PapaParse (~20 KB).

### 3. Timer drift (line 1149–1170)
Dùng `setInterval(...,1000)` đếm `secondsRemaining--`. Qua 60 phút drift có thể 5–15s; nếu tab background thì trình duyệt throttle interval → drift nhiều hơn.

**Fix**: khi start, lưu `endTime = Date.now() + secondsRemaining*1000`; mỗi tick tính `secondsRemaining = Math.ceil((endTime - Date.now())/1000)`.

### 4. AudioContext leak (line 643–660) — hạ xuống P1
Mỗi lần `playGentleChime()` tạo `new AudioContext()` không close. Sau vài chục lần bấm có thể visher hết quota của browser (Chrome giới hạn ~6 contexts). Lưu ý: bug iOS quan trọng hơn nằm ở chỗ khác — xem mục #15 bên dưới.

**Fix**: dùng 1 `AudioContext` singleton, resume(), và `osc.stop()` rồi `ctx.suspend()`.

---

## Bug nhỏ (P1)

### 5. `bestStreak` và phân biệt ngày freeze (line 686–695)
- Freeze vẫn được tính là ngày liên tiếp (lưu vào `checkedDates`). Có thể chủ ý, nhưng header "X/7 ngày" đang đếm cả freeze làm milestone.
- Thuật toán khi `diff > 1` reset về 1 (đếm chính ngày đó) — đúng, nhưng các ngày `freeze` nên tách biệt khỏi "ngày học". Ngoài ra khi xóa ô freeze trên heatmap cũng bị trừ `-50 XP` và không hoàn lại lượt băng đã dùng — gây mất oan XP.

**Đề nghị**: tách "ngày học" vs "ngày giữ chuỗi" trong UI; khi xóa freeze phải hoàn lượt `freezesRemaining` và không trừ XP.

### 6. Heatmap chỉnh sửa XP không nhất quán với `doCheckIn` (line 1206–1208)
Bấm ô thêm `+50 XP`, đổi sang 15p đặt minutes=15 nhưng không `−30 XP`; xóa thì `−50 XP`. Trong khi `doCheckIn('tired15')` cho `+20 XP` (line 1066). Mâu thuẫn cộng XP giữa 2 đường vào.

**Fix**: dùng chung hàm `setDateMode(key, mode)` centrally.

### 7. Modals thiếu accessibility (line 440, 452)
Reset modal và Import modal không:
- Trap focus,
- Đóng bằng phím Esc,
- Click ra ngoài để đóng.

→ Cần thêm cho đúng chuẩn PWA-grade.

### 8. Flicker dark mode
`html.dark` được set tĩnh trong `<html lang="vi" class="dark">` rồi `applyTheme()` toggle — flicker nhẹ nếu state lưu light.

**Fix**: inline script trong `<head>` toggle trước render.

### 9. Heatmap demo không khớp editable window
`btn-load-demo` nạp 14 ngày (i=1..14) nhưng "editable" định nghĩa `i<=13` nên demo ngày `i=14` không editable, khó test.

### 10. `stat-freezes` ẩn dư
Line 157, 728 vẫn set textContent cho element hidden — dư, hoặc có ý định hiện sau.

### 11. Thiếu SRI cho 3 CDN
Không có Subresource Integrity cho Tailwind / lucide / confetti → rủi ro CDN bị xâm nhập.

### 12. Tailwind CDN JIT runtime
Không hoạt động offline, performance kém cho production. Nên build local.

### 13. Thiếu PWA meta
Đã có `apple-mobile-web-app-capable` nhưng **thiếu `manifest.json` + service worker** → không cài được trên Android Chrome, cũng không offline. Cũng không có favicon / `theme-color`.

---

## Bổ sung sau audit thứ 2 (P0/P1 thật sự bị bỏ sót)

### 14. `state.todayTasks` không reset qua ngày mới (P0) — line 1158
Khi hoàn thành các chặng timer, `state.todayTasks[cur.id] = true` được lưu vào localStorage nhưng **không gắn kèm ngày** (thiếu trường `todayTasksDate`). Sang ngày hôm sau mở app lên, các chặng vẫn hiện dấu ✓ xanh như đã học rồi.

Ngoài ra, 2 chặng `srs` và `winddown` **dùng chung id giữa chế độ 60p và 15p** (line 484–491) nên khi đổi qua lại giữa 2 chế độ sẽ bị "dính" trạng thái hoàn thành của nhau.

**Fix**:
- Thêm `state.todayTasksDate = getTodayKey()`; trong `loadState()`/`renderTimer()`, nếu `todayTasksDate !== getTodayKey()` thì reset `todayTasks = {}`.
- Đổi id block thành `srs_full`/`srs_tired`, `winddown_full`/`winddown_tired` để không xâm phạm state giữa 2 mode.

### 15. Chuông báo hết giờ bị "câm" trên iPhone / iOS Safari (P0) — line 646–647
Dù bản này làm riêng cho iPhone (`iphone_17_pro_max_edition`), `playGentleChime()` lại khởi tạo `new AudioContext()` bên trong `setInterval` lúc hết giờ — tức **ngoài tương tác chạm trực tiếp** của người dùng. WebKit/iOS chặn autoplay nên `AudioContext` bị khóa ở `suspended`, hết giờ không kêu.

**Fix**: khởi tạo & `resume()` AudioContext ngay trong callback `click` của nút "Bắt đầu" (user gesture), rồi reuse context đó trong `setInterval`. Context toggled-on trong gesture sẽ không bị suspend.

### 16. Vỡ thanh điều hướng ở màn hình 520px–639px (P0) — line 70 vs 414
CSS tự viết bật khung điện thoại `.phone-shell` (rộng 440px) từ `@media (min-width: 520px)` (line 70), nhưng thanh `<nav>` bên dưới lại dùng class Tailwind `fixed sm:sticky` (line 414 — `sm:` của Tailwind = 640px). Ở khoảng rộng 520px–639px, khung điện thoại đã thu về 440px nhưng thanh tab bar vẫn `fixed` tràn hết chiều ngang cửa sổ trình duyệt → vỡ layout hẳn.

**Fix**: thêm custom media query `@media (min-width: 520px) { nav { position: sticky; ... } }`, hoặc đổi `sm:sticky` → `[min-width:520px]:sticky` (Tailwind arbitrary variant), bỏ `fixed`.

### 17. Bộ đếm flashcard + input file không đồng bộ (P1) — line 933, 975, 1003
- Dòng chữ ghi "Đã ôn phiên này: X thẻ" (line 393), nhưng code lại hiển thị `Object.keys(state.cardRatings).length` (line 933) — là **tổng số thẻ đã đánh giá từ trước tới nay**, không phải phiên hiện tại.
- Khi bấm "Xóa thẻ đã nhập" (line 1003) các ID thẻ cũ trong `cardRatings` cũng không được dọn theo → chỉ số đếm còn "kẹt" lại.
- Input chọn file `#csv-file-input` (line 975) **không reset `e.target.value = ''`** sau khi đọc, nên nếu chọn lại đúng file CSV vừa chọn thì sự kiện `change` không chạy.

**Fix**:
- Thêm biến phiên `sessionReviewed = 0`, reset mỗi khi vào tab flashcard / đổi level; hiển thị biến này thay vì `cardRatings.length`.
- Khi xóa custom cards, lọc `cardRatings` chỉ giữ lại ID thuộc `FLASHCARDS`.
- Sau `reader.onload`, đặt `e.target.value = ''` (hoặc trong handler `change` sau khi đọc xong).

### 18. Heatmap 12 tuần không căn theo Thứ trong tuần (P1) — line 833
Vòng lặp vẽ thẳng 84 ô lùi từ hôm nay (`i = 83..0`) vào lưới `grid-rows-7`, khiến ô "Hôm nay" luôn nằm **cứng ở góc dưới cùng bên phải** bất kể hôm nay là thứ mấy. Mỗi ngày sang ngày mới, cả 84 ô sẽ bị dịch hàng dọc lên 1 bậc, khác với chuẩn lịch T2–CN cố định theo hàng.

**Fix**: 
- Tính `startOffset = (new Date(today).getDay() + 6) % 7` (số ngày từ T2 đến ngày đầu tiên của dải 84 ngày).
- Pad `startOffset` ô blank ở đầu (chiếm chỗ từ T2 đến trước ngày đầu tiên).
- Pad thêm ô blank ở cuối để lưới luôn = 7 hàng × N cột tròn. "Hôm nay" sẽ nằm đúng hàng của Thứ đó.

---

## Đề xuất cải tiến tính năng (P2)

### A. SRS thật (hiện chỉ là flashcard tĩnh)
- Lưu `{id, ease, interval, dueDate, lastRating}` thay vì chỉ `cardRatings[id]=rating`.
- Thuật toán SM-2 hoặc Leitner box; sắp xếp deck theo `dueDate`.
- Badge "Hôm nay ôn N thẻ" trên tab Today.

### B. PWA đầy đủ
- Thêm `manifest.webmanifest` (name, icons 192/512, theme_color, display: standalone).
- Service worker cache chính file HTML + Tailwind build local → dùng được offline (vital cho "nightly study").
- Trước mắt: build Tailwind local thay CDN, đổi lucide sang SVG inline.

### C. Sao lưu / Export
- Nút "Xuất dữ liệu" tải `state.json`; "Nhập dữ liệu" paste JSON.
- Hiện chỉ localStorage dễ mất khi clear browser.

### D. UX học tập
- Phím tắt desktop: `Space` flip, `1/2/3/4` để bốn nút rate, `←/→` chuyển thẻ, `P` phát âm.
- Wake Lock API giữ màn hình sáng khi timer chạy.
- **Nhắc lịch hằng ngày (22:00)**: xuất file `.ics` (Apple/Google Calendar) để user import — app web tĩnh không có Web Push server nên không thể tự nổ thông báo khi trình duyệt đã đóng. Web Notifications API chỉ hoạt động khi tab đang mở.
- Modal Esc-to-close, click-outside, focus trap.
- Modal xác nhận reset yêu cầu gõ "RESET" để tránh tay sai.

### E. Heatmap / Streak / Freeze
- Heatmap zoom/pan 12 → 24 → 52 tuần.
- Freeze refills mỗi tháng (+2) thay vì chỉ reset.
- Biểu đồ "tuần này" mini (bar chart 7 cột T2–CN).

### F. Đa capability khác
- Ôn tập theo chủ đề (lọc theo `tag` trong card).
- Chế độ "thi thử" mini-test 10 câu trắc nghiệm dựa trên thẻ đã học.
- Luyện viết tay Hán tự qua canvas (pointer events) + so sánh stroke order (chỉ HSK 2 có 100 chữ viết).

### G. Code quality
- Tách JS sang `app.js`, CSS sang `styles.css` (file HTML hiện 1329 dòng khó bảo trì).
- Dùng ES module + một bundler nhẹ (Vite) → typecheck được.
- Thêm localStorage schema version (`state.__version`) để migrate khi đổi schema.
- `renderAll()` đang re-render tất cả; tách `renderCards`, `renderHeatmap`, `renderRoadmap` theo dirty flag.

---

## Bảng ưu tiên thực thi (Rev 2)

| Mức | Việc | Lý do |
|---|---|---|
| P0 | Fix bug trùng listener trong `renderResources` (#1) | Gây duplicate cards khi user dùng thử; đồng thời tách CSV modal binding ra `bindEvents()` |
| P0 | Fix CSV parser RFC 4180 thật sự (#2) | Import thực tế hay vỡ; không dùng regex gợi ý cũ |
| P0 | Timer dùng timestamp thay vì `--` (#3) | Đúng cho 60 phút + tab background |
| P0 | `todayTasks` reset theo ngày + đổi id block chung (#14) | Sáng hôm sau vẫn hiện ✓ xanh sai; 2 mode xâm phạm state của nhau |
| P0 | AudioContext resume trong click gesture (#15) | Chuông câm trên iPhone — đây mới là bug iOS thật, quan trọng hơn leak |
| P0 | Đồng bộ breakpoint nav 520px (#16) | Vỡ layout 520–639px |
| P1 | Heatmap XP nhất quán qua `setDateMode()` (#6) | Mâu thuẫn +50/−50 XP giữa 2 đường vào |
| P1 | Freeze: hoàn lượt + không trừ XP khi xóa (#5) | Mất oan XP + lượt băng |
| P1 | Bộ đếm flashcard phiên + dọn cardRatings + reset input (#17) | Đếm sai, import lại không chạy change |
| P1 | Heatmap căn theo Thứ (#18) | "Hôm nay" sai hàng mỗi ngày |
| P1 | Modal accessibility (Esc + click outside + focus) (#7) | PWA-grade |
| P1 | AudioContext singleton để tránh leak (#4) | Hạ từ P0 — chuông thưa nên ít gây overflow |
| P1 | Flicker dark mode (#8), Heatmap demo editable (#9), SRI (#11) | Dọn dẹp nhỏ |
| P2 | Wake Lock API + xuất lịch `.ics` (#D) | Đồng hành "nightly" khả thi với static app |
| P2 | Export/Import JSON state (#C) | Chống mất dữ liệu |
| P2 | SRS thật (SM-2 + dueDate) (#A) | Đúng nghĩa "SRS" trên UI |
| P3 | PWA manifest + SW offline (#B) | Cài đặt & dùng offline |
| P3 | Tách file HTML/JS/CSS (#G) | Bảo trì dài hạn |
| P3 | Tailwind build local + SRI (#11, #12) | Production-grade |

**Lộ trình gợi ý**: Làm hết P0 (6 mục) + P1 (8 mục) trong 1 lượt sửa (giữ nguyên một file HTML để không phá workflow hiện tại), sau đó mới chuyển sang P2/P3 tùy nhu cầu.

**Điểm đánh giá Rev 2**: 10/10 checklist — đã bỏ 1 mục sai (`getFilteredCards`), sửa 2 giải pháp kỹ thuật (regex CSV, Notification→`.ics`), bổ sung 5 bug iOS/logic bị bỏ sót (#14–#18).
