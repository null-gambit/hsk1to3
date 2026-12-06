# Agent Context — HSK 3.0 Nightly Studio

Bản tham chiếu cho AI agent khi làm việc với dự án này — đặc biệt khi mở rộng sang HSK4 trở đi. Cập nhật lần cuối: 2026-12-06 sau khi hoàn tất Pha 4 refactor ( kiến trúc v4 Modular: tách `hsk_3_nightly.html` 4.256 dòng thành 21 module ES, biên dịch CSS tĩnh, viết 4 bộ unit test `node --test`).

## 1. Tổng quan dự án (kiến trúc v4 — Modular ES Modules)

`HSK1to3` là web app tiếng Việt học HSK 3.0 (bản 2025 syllabus). Đã hoàn tất refactor từ single-file monolith sang kiến trúc **Zero-Framework Native ES Modules**. Cấu trúc thư mục:

```
HSK1to3/
├── index.html                  # App shell HTML chính (502 dòng markup, <script type="module" src="src/app.js">)
├── hsk_3_nightly.html          # Cổng redirect tới index.html (bảo toàn bookmark/PWA cũ)
├── sw.js                       # Service Worker root — APP_SHELL đầy đủ. dist/sw.js do build_dist tự sinh hash SHA-256.
├── manifest.webmanifest
├── package.json                # Tailwind CLI 3.4.17 devDep + script `build:css`, `test`, `build:dist`, `validate`
├── tailwind.config.mjs         # darkMode:'class', content: index.html + src/**/*.js, semantic tokens -> var(--...)
├── assets/
│   └── styles.css              # CSS biên dịch tĩnh minified (~21.7 KB) — KHÔNG còn CDN Tailwind runtime
├── data/
│   ├── deck-hsk1.json          # 302 thẻ HSK 1 (schema v3) — tách theo cấp, không còn hsk1-3.json tổng
│   ├── deck-hsk2.json          # 197 thẻ HSK 2 (schema v3)
│   ├── deck-hsk3.json          # 491 thẻ HSK 3 (schema v3)
│   ├── lessons.json            # Schema v3: metadata 3 cấp + 23 bài giảng + speakingTopics + scrambleSentences + grammarPatterns
│   └── winddown.json           # 6 đoạn nghe thả lỏng Chặng 4
├── src/
│   ├── app.js                  # Boot, điều phối chuyển Tab, phím tắt (304 dòng)
│   ├── core/                   # state.js (v3+ migration), catalog.js (Map<cardId>/Map<hanzi>), audio.js (TTS dispatcher), modal.js (focus-trap), dom.js
│   ├── domain/                 # srs.js (SM-2), streak.js (XP/Freeze), csv-backup.js (RFC 4180/ics), quiz-engine.js — thuần logic, testable bằng `node --test`
│   ├── features/               # 11 module UI: timer-view, heatmap-view, flashcards, roadmap, stage-input/output/winddown, handwriting-canvas, speaking-recorder, quiz-modal, settings-view
│   └── styles/
│       └── main.css            # Tailwind directives + CSS Variables Light/Dark + component classes (.phone-shell/.lacquer-card/.bottom-nav...)
├── scripts/
│   ├── validate_data.py        # Kiểm định JSON, Hán-Việt, tham chiếu — chạy trong CI
│   └── build_dist.mjs          # Đóng gói dist/ sạch + băm SHA-256 cho VERSION sw.js + tuỳ chọn --single-file portable
├── tests/
│   ├── srs.test.mjs            # 10 tests: SM-2 interval/ease/reps cho 4 rating, due-level filter, sort order
│   ├── streak.test.mjs         # 14 tests: XP/Freeze accounting, computeMetrics, badges, day mode pill, lesson completion
│   ├── csv.test.mjs            # 16 tests: RFC 4180 quotes/BOM/Anki comments, backupV3 round-trip, .ics shape
│   └── migration.test.mjs      # 8 tests: c1..c18 remap, extraCards filter, default coerce, __exportedAt strip
├── plan.md                      # Kế hoạch refactor v4 — đã đánh dấu hoàn thành tất cả 4 pha
├── propose.md                   # Đề xuất v4 (Rev 4)
└── agent_context.md             # Tài liệu này
```

Người dùng học theo nhịp 5+1+1 (T2-T5 nạp bài mới + T6 nói 90s + T7 mini-test + CN nghỉ). 4 chặng mỗi tối: SRS 10p → Bài mới 20p → Đầu ra 15p → Nghe nhẹ 15p. Đọc `plan.md` để hiểu đầy đủ.

## 2. Nguồn dữ liệu chuẩn (PHẢI clone về trước khi làm việc)

3 repo GitHub dùng làm chân ضر. Cài đặt:

```bash
cd /tmp
git clone --depth 1 https://github.com/krmanik/HSK-3.0.git
git clone --depth 1 https://github.com/ph0ngp/hanviet-pinyin-wordlist.git
git clone --depth 1 https://github.com/binhbuithithanh/hanzi-sino-vietnamese.git
```

| Repo | Vai trò | Scope |
|---|---|---|
| `krmanik/HSK-3.0` | Word lists + grammar chính thức HSK 3.0 | HSK 1-9 đầy đủ |
| `binhbuithithanh/hanzi-sino-vietnamese` | Hán-Việt curated theo HSK level | HSK 1-3 đầy đủ, HSK 4-6 một phần |
| `ph0ngp/hanviet-pinyin-wordlist` | HV theo pinyin (giải quyết đa âm) | 10540 ký tự |

Lưu ý: `binhbuithithanh` chỉ có 768 ký tự → cho HSK4+ sẽ phải dựa nhiều vào `ph0ngp` + OpenCC s2t (phồn thể).

## 3. Số liệu HSK 3.0 (2025 syllabus) — kiểm chứng

Tổng cộng cumulative cộng dồn:

| Level | Từ vựng (cộng dồn) | Ngữ pháp (cộng dồn) | Per-level increment |
|---|---|---|---|
| HSK 1 | 300 | 70 | 300 từ / 70 grammar |
| HSK 2 | 497 | 148 | +197 từ / +78 grammar (overlap nhỏ: ∩HSK1=5) |
| HSK 3 | 988 | 244 | +491 từ / +96 grammar (∩HSK2=8, ∩HSK1=8) |

File gốc trong `krmanik/HSK-3.0/New HSK (2025)/HSK Words/HSK_Level_N_words.txt`:
- Một từ một dòng.
- Số đuôi có thể xuất hiện (vd "本1") → strip bằng `re.sub(r'\d+$','',w).strip()`.
- Có thể có dạng `没（有）`, `有（一）点儿`, `有时（候）` → normalize bỏ dấu ngoặc và giữ chuỗi bên trong.

Tệp grammar: `New HSK (2025)/HSK Grammar/json/HSK N.json`. Mỗi entry là dict với keys `类别, 类别名称, 细目, 语法内容`. Chỉ số cộng dồn = tổng entries mỗi grade.

⚠️ Đừng nhầm với bản 2021:
- 2021 cumulative HSK 1/2/3 = 500 / 1272 / 2245 từ
- 2021 grammar = 48 / 129 / 210
→ Có thể bắt gặp 2 bộ số liệu cùng tự xưng "HSK 3.0". Luôn dùng 2025 (bản mới nhất, krmanik/HSK-3.0 README explicit 2025-11).

## 4. Schema dữ liệu

### 4.1. Deck card — `data/deck-hsk1.json` (v3 schema)

```json
{
  "schema": 3,
  "level": "hsk1",
  "name": "HSK 3.0 Nightly — Deck HSK 1",
  "cards": [
    {
      "id": "x131",
      "level": "hsk1",
      "hanzi": "爱",
      "pinyin": "ài",
      "hanviet": "Ái",
      "meaning": "yêu, thương",
      "example": "我爱妈妈。"
    }
  ]
}
```

Quy ước:
- `id`: prefix theo level (`x1` cho HSK1, `x2` HSK2, `x3` HSK3) + số nguyên sequential. Không trùng lặp toàn deck.
- Mở rộng HSK4 → dùng prefix `x4`. HSK5 `x5`... Đặt id khởi đầu của cấp mới bằng số đầu tiên lớn hơn mọi id hiện có của cấp đó (kg liên cấp) — vd HSK4 bắt đầu từ `x41` nếu chưa có card HSK4 nào.
- `level`: chính xác "hskN" với N = số nguyên.
- `hanzi`: giản thể (theo repo krmanik).
- `pinyin`: tone marks, spaces giữa syllables cho từ đa âm (vd `"nǐ hǎo"`, `"miàn tiáor"`).
- `hanviet`: HV với mỗi token capitalize (xem §5).
- `meaning`: tiếng Việt, thường lowercase trừ tên riêng (中国, 北京, HSK...).
- `example`: câu Hán 5-15 ký tự, chỉ dùng vocab cùng cấp hoặc thấp hơn (không leap HSK4+ vocab vào ví dụ HSK2).

### 4.2. Lesson — `data/lessons.json` (v3 schema)

```json
{
  "schema": 3,
  "name": "...",
  "grammarTotals": {"hsk1": 70, "hsk2": 148, "hsk3": 244},
  "levels": {
    "hsk1": {"id":"hsk1","title":"HSK 1","vocab":"300 từ","readChars":"246 chữ đọc","writeChars":"0 viết tay","exam":"40 câu ~40p","grammarTotal":70,"unitIds":["h1_u1",...]},
    "hsk2": {...},
    "hsk3": {...}
  },
  "lessons": {
    "h1_u1": {
      "id": "h1_u1",
      "level": "hsk1",
      "type": "phonetics",        // hoặc "radicals", "standard"
      "week": "Tuần 1",
      "title": "...",
      "pairs": [...],              // chỉ cho type=phonetics
      "miniCheck": [...],          // chỉ cho type=phonetics
      "vocab": [
        {"id": "x11", "hanzi": "...", "pinyin": "...", "hanviet": "...", "meaning": "...", "example": "..."}
      ],
      "grammar": [
        {"id": "g1_1", "category": "...", "subCategory": "...", "formula": "...", "explanation": "...", "examples": [...]}
      ],
      "writeChars": []             // 3-5 chữ Hán để Chặng 3 luyện viết tay
    }
  },
  "speakingTopics":    { "hsk1": [...], "hsk2": [...], "hsk3": [...] },
  "scrambleSentences": { "hsk1": [...], "hsk2": [...], "hsk3": [...] },
  "grammarPatterns":   { "hsk1": [...], "hsk2": [...], "hsk3": [...] }
}
```

Quan trọng (v4):
- Mỗi `vocab[].id` PHẢI trỏ tới một card tồn tại trong `data/deck-hsk*.json` cùng cấp. `scripts/validate_data.py` tự chặn zero broken refs.
- 23 lesson IDs cố định: `h1_u1`→`h1_u9`, `h2_u1`→`h2_u7`, `h3_u1`→`h3_u7`. Không đổi ID.
- `grammarTotals` phải khớp số đếm thực tế trong `krmanik/HSK-3.0/.../HSK N.json`.
- `speakingTopics`, `scrambleSentences`, `grammarPatterns` đã gộp về `data/lessons.json` (single source of truth) — không còn `SPEAKING_TOPICS`/`SCRAMBLE_SENTENCES`/`ROADMAP_DATA` inline trong JS nữa. Lấy qua `getSpeakingTopics(level)` / `getScrambleSentences(level)` / `getGrammarPatterns(level)` trong `src/core/catalog.js`.

## 5. Quy ước Pinyin & Hán-Việt

### Pinyin

Đã chỉnh trước đó, ghi nhớ để áp dụng tiếp:

- 谁 = `shéi` (không phải `shuí`) — chuẩn HSK 3.0 2025.
- 什么 = `shénme`, 怎么 = `zěnme`.
- Erhua giữ nguyên: 面条儿 = `miàn tiáor`, 一块儿 = `yī kuàir`, 好玩儿 = `hǎowánr`.
- Neutral tones: 爸爸 = `bàba`, 妈妈 = `māma`, 朋友 = `péngyou`, 学生 = `xuésheng`...
- Sino-Vietnamese décision thường là về HV chứ không phải viết-pinyin.

Sinh pinyin tự động:

```bash
uv venv /tmp/hskvenv --python 3.11
uv pip install --python /tmp/hskvenv/bin/python pypinyin opencc
/tmp/hskvenv/bin/python -c "
from pypinyin import pinyin, Style
print(' '.join(p[0] for p in pinyin('你好', style=Style.TONE)))
"
```

### Hán-Việt

Quy tắc quyết định HV (theo độ ưu tiên giảm dần):

1. **Override Việt teaching convention** (giữ ổn định bộ từ dạy nhiều trong sách gáo VN):
   - 妈 = `Mã` (không `Ma`)
   - 听 = `Thính` (không `Dẫn`)
   - 些 = `Sơ` (không `Ta`)
   - 吗 = `Ma`
2. **`binhbuithithanh/hanzi-sino-vietnamese` (curated)** — default cho ký tự HSK nếu có.
3. **`ph0ngp/hanviet-pinyin-wordlist`** — khi char có đa âm, chỉ dùng entry có pinyin khớp pinyin-digit với pypinyin output (vì HV khác nhau theo pinyin, vd 中 zhōng=Trung, zhòng=Trúng).
4. Nếu src1 (ph0ngp) cho 1 entry exact-match pinyin → override src2 (curated).
5. Fallback: src1 entry đầu tiên nếu không match.

OpenCC s2t cần thiết vì ph0ngp dùng phồn thể:

```python
from opencc import OpenCC
cc = OpenCC('s2t')
trad = cc.convert('学')  # -> 學
```

Quy tắc biểu diễn:
- Mỗi ký tự Hán → 1 token HV. Token đầu tiên capitalize; các token tiếp theo cũng capitalize (qv convention của dự án này: `Học Tập`, `Nhận Thức`).
- 儿 (erhua ở cuối từ) → KHÔNG tạo token HV riêng (vd 面条儿 = `Miến Điều`).
- Từ có 1 HV cho 2 ký tự (vd 米饭 = `Cơm` từ subagent chế) → phải tách thành `Mễ Phạn`. Đừng để "mì", "bánh", "cơm" lọt vào trường hanviet (đó là tiếng Việt thuần).

## 6. Quy ước phân cấp (level assignment)

Một từ được gán level = **level thấp nhất** mà nó xuất hiện trong `HSK_Level_N_words.txt`.

- Per-level sets trong repo krmanik GẦN như disjoint (overlap: HSK1∩HSK2 = 5, HSK1∩HSK3 = 8, HSK2∩HSK3 = 8); mỗi overlap cần quyết định riêng (phiếmCsHSK1 ưu tiên).
- Cụm từ không có trong repo (vd 几点, 多少钱) nhưng thành phần từng ký tự đều ở cấp N → giữ là HSK N (đây là cụm ứng dụng, không phải từ đơn mới).
- KHÔNG giữ từ vượt cấp. Nếu một concept thực sự là HSK4+ (vd 经验, 过程, 安排, 考虑, 理解, 表达, 说明, 感谢, 失望, 自豪, 印象, 尤其) → KHÔNG đưa vào deck HSK1-3, dù subagent có thể đã chế ra. Đổi sang một từ HSK3 hợp lệ khác.

## 7. Workflow chuẩn cho việc rebuild/expand deck (áp dụng HSK4+)

```
PHASE 1: SETUP
1. Clone 3 repo về /tmp (xem §2).
2. uv venv + install pypinyin, opencc.
3. Stage word lists của cấp N: scopy /tmp/hsk_work/hskN_words.txt 
   + grammar JSON /tmp/hsk_work/hskN_grammar.json.

PHASE 2: DIAGNOSE existing
4. Load deck hiện tại + lessons.json.
5. Build repo source sets: load HSK 1..N word files (strip trailing digits).
6. Map project level (1..N) → repo cumulative set: HSK_N = ∪_k≤N word_k.
7. Mỗi card: check level có khớp first-appear-level trong repo không. 
   → Nếu sai: relevel, hoặc xoá nếu vượt cấp, hoặc thay (swap with valid HSK-N).
8. Cập nhật lessons.grammarTotals = (70, 148, 244, ...) theo số entries tích lũy.

PHASE 3: EXPAND_deck
9. Tính deck-hanzi đã có, set source words còn thiếu = source - deck_hanzi.
10. Phân bổ: cấp N thêm các từ trong [source_hskN_cumulative] - deck_hskN.
11. Cho mỗi từ mới: sinh pinyin (pypinyin), tìm HV (xem §5), viết meaning + example.
    Best practice: dùng subagent delegate_task cho tác vụ này, 1 subagent/cấp nếu số lượng lớn.
12. Mở rộng deck, verify 0 trùng id, 0 trùng hanzi, 0 missing field, 0 sai cấp.

PHASE 4: AUDIT Hán-Việt
13. Verify HV từng ký tự với ph0ngp + binhbuithithanh (script /tmp/hsk_work/merge_hv_v3.py).
14. May override theo §5 nếu có nhu cầu.
15. Update inline vocab[].hanviet trong lessons.json nếu sync.

PHASE 5: WRITE BACK + COMMIT
16. Backup trước: cp data/deck-hsk<N>.json data/deck-hsk<N>.json.bak.<reason>
17. Write JSON with ensure_ascii=False indent=2 vào `data/deck-hsk<N>.json` (không còn `hsk1-3.json` tổng).
18. Validate: `python3 scripts/validate_data.py` phải pass với 0 lỗi (đã che broken refs, HV, sai cấp, duplicate).
19. Commit theo conventional commits:
    fix(hsk-data): align deck with krmanik/HSK-3.0 (2025 syllabus)
    expand(hsk1): deck now has full 300-word HSK1 coverage
    fix(hv): audit Hán-Việt against ph0ngp + binhbuithithanh
    feat(css): biên dịch Tailwind tĩnh assets/styles.css (Pha 4.1)
    feat(tests): thêm 4 bộ unit test node --test (Pha 4.3)
```

## 8. Validation checklist (sau mỗi lần sửa — tương ứng với cổng CI `.github/workflows/deploy.yml`)

**Cổng dữ liệu (Python)** — `python3 scripts/validate_data.py`:
- [ ] `data/deck-hsk1..3.json` parse JSON thành công và `schema: 3`
- [ ] `data/lessons.json` parse JSON thành công, `schema: 3`, có `levels` + `lessons` + `speakingTopics` + `scrambleSentences` + `grammarPatterns`
- [ ] Mỗi card có đủ 6 field: id, level, hanzi, pinyin, hanviet, meaning, example (không rỗng)
- [ ] Mỗi lesson.vocab[].id tồn tại trong deck cùng cấp (zero broken refs)
- [ ] Mỗi card.level khớp first-appear-level trong repo
- [ ] HV không chứa ký tự ngoài bảng chữ cái Việt (no ş, no Cyrillic, no digits); viết hoa đầu từ; số token = số chữ Hán (trừ hậu tố `儿`)
- [ ] Pinyin của 谁 là `shéi`, 怎么 là `zěnme`, 什么 là `shénme`
- [ ] Không có từ Việt thuần lọt vào hanviet (vd "Cơm", "Bánh mì", "Mì")
- [ ] Mỗi cấp có đúng số từ source (HSK1=300, HSK2 cumulative=497, HSK3=988)
- [ ] lessons.grammarTotals khớp số entries累积 trong repo
- [ ] Từ vựng trong `speakingTopics`/`scrambleSentences` không lọt từ vượt cấp HSK 4+

**Cổng unit test (Node)** — `node --test tests/*.test.mjs` (48 tests):
- [ ] `tests/srs.test.mjs` — 10 tests SM-2 algorithm & deck filter
- [ ] `tests/streak.test.mjs` — 14 tests XP/Freeze, computeMetrics, badge rule
- [ ] `tests/csv.test.mjs` — 16 tests RFC 4180 + backup v3 round-trip + .ics
- [ ] `tests/migration.test.mjs` — 8 tests migration v1/v2→v3 (c1..c18 remap)

**Cổng build** — `npm run build:css && node scripts/build_dist.mjs --single-file`:
- [ ] `assets/styles.css` sinh ra ≤ 25 KB (Tailwind CLI v3.4.17 minified)
- [ ] `dist/` chỉ chứa 34 file sản phẩm (index.html, hsk_3_nightly.html redirect, manifest, icons, assets/, src/**/*.js, data/*.json, sw.js)
- [ ] `dist/sw.js` có `APP_SHELL` đầy đủ tự sinh và `VERSION='hsk30-<sha256-10>'`
- [ ] `dist/hsk_nightly_portable.html` (~600 KB) chạy được qua `file://`

**Cổng E2E (Playwright chromium)** — `npm run test:e2e` (13 smoke tests, criterion #7):
- [ ] test 01 — boot: app khởi động không lỗi Console
- [ ] test 02 — chuyển vòng 4 tab không lỗi
- [ ] test 03 — điểm danh 60p + click heatmap
- [ ] test 04 — mở/đóng 4 modal (Settings / Import / Reset / Quiz)
- [ ] test 05 — flashcard lật + rate `good`
- [ ] test 06 — phím tắt rate `2` (Khó)
- [ ] test 07 — chuyển 3 study stage (input / output / winddown)
- [ ] test 08 — import CSV bằng dán → `customCards` được lưu
- [ ] test 09 — export JSON backup chứa `__version: 3` và không có `extraCards`
- [ ] test 10 — restore v2 backup → migration v3 chạy không lỗi (`c1`→`x136`, `myCustom` được giữ)
- [ ] test 11 — Dim OLED mở/đóng
- [ ] test 12 — reset tiến độ
- [ ] test 13 — Service Worker đăng ký thành công

Script reference (chỉ dùng khi audit Hán-Việt mở rộng HSK4+):
- `/tmp/hsk_work/verify_hv.py` — đối chiếu HV từng char với ph0ngp
- `/tmp/hsk_work/audit_conflicts.py` — report 59 conflicts giữa 2 nguồn
- `/tmp/hsk_work/merge_hv_v3.py` — apply HV fix vào deck thật (ghi file)
- Output mong đợi: 0 unresolved, 0 ký tự lạ, 0 broken refs.

## 9. Gotchas đã gặp

1. Web extract (Firecrawl) chưa cấu hình trên host này → clone git để lấy dữ liệu web.
2. venv /tmp/hskvenv không có pip module; phải dùng `uv pip install --python /tmp/hskvenv/bin/python <pkg>`.
3. Sandbox `execute_code` chạy bằng Hermes venv (/home/vuvu/.hermes/hermes-agent/venv/bin/python), KHÔNG có opencc → run script HV qua `/tmp/hskvenv/bin/python`.
4. Web tools chỉ dùng được khi user cấu hình FIRECRAWL_API_KEY hoặc firecrawl local. Nếu cần research issue, dùng `terminal` + `git clone` / `curl`.
5. Một số ký tự khó do HV dùng "ÿ"/"huỳnh"/"uý" (vd 睡=Thuỵ, 水=Thuỷ) — đợi thay đổi giữa `y` và `ÿ` trong font có thể gây false-positive flagged. Đừng "fix" chỉ vì khác case/diacritic position.
6. OpenCC 's2t' convert một số ký tự không cân xứng (vd 学→學 thành công, 这→這 thành công).  Một số ít ký tự chỉ tồn tại trong dict với incorporated form → OpenCC có thể không convert. Fallback dùng search loose-match.
7. Subagent có thể tự "chế" HV khi không có dict cứng. Tránh bằng cách (a) clone 2 nguồn chuẩn + segmentHV riêng trước, (b) pass một bảng HV known subset vào context của subagent, (c) AUTHORITY HV fix phải chạy lại bằng script (KHÔNG tin HV do subagent sản xuất).
8. Subagent thường không đồng nhất case HV (Học Tập vs Học tập) → dùng script sdl capitalize-each-token để chuẩn hoá.
9. Cột meaning của subagent có thể nhập tiếng Việt thuần thay vì HV — PHẢI chạy audit sau subagent expand.

## 10. Lịch sử cập nhật quan trọng

| Commit | Mô tả |
|---|---|
| `8984613` | Relevel 80 thẻ, sửa HV 怎么/叫, pinyin 谁=shéi, grammarTotals 70/148/244 |
| `e22477b` | Mở rộng HSK1 đủ 300 từ (268 thẻ mới x131..x1298) |
| `459231d` | Mở rộng HSK2 (184 thẻ) + HSK3 (458 thẻ) → deck 990 cards |
| `ceb841b` | Audit HV với ph0ngp + binhbuithithanh, 692 cards cập nhật, 52 inline lesson HV synced |
| Pha 1-2 (commits trước Pha 4) | Tách `data/deck-hsk1..3.json` (schema v3), gộp metadata vào `data/lessons.json`, nâng cấp `State v3` + `CatalogStore` (`src/core/state.js`, `src/core/catalog.js`) |
| Pha 3 (commits trước Pha 4) | Tách ES Modules: `src/core/*`, `src/domain/*`, `src/features/*`, `src/app.js`; `index.html` dùng `<script type="module">` |
| Pha 4 (2026-12-06) | Tailwind static CSS (`tailwind.config.mjs` + `src/styles/main.css` → `assets/styles.css` 21.7 KB), `npm ci` + `npm run build:css` vào CI, `sw.js` root dùng APP_SHELL đầy đủ, `tests/*.test.mjs` 48 test pass, `build_dist.mjs --single-file` sinh portable 601 KB |
| Pha 4 + E2E (2026-12-06) | `playwright.config.mjs` + `tests/e2e/smoke.spec.mjs` (13 test smoke — 4 tab + 5 modal + SRS + CSV import + export/restore v2→v3 + Dim OLED + reset + SW), `npm run test:e2e` vào CI sau `node --test`. Hoàn tất 7/7 tiêu chí nghiệm thu trong plan.md |

Backup files: `data/*.bak.pre-fix` (pre-phase-1), `data/*.bak.pre-hvfix` (pre-phase-4).

## 11. Phối hợp nhiều Agent song song (multi-agent coordination — kiến trúc v4)

Sau refactor v4, mọi `BUILTIN_*` inline đã bị gỡ khỏi `hsk_3_nightly.html`. Nguồn chân lý duy nhất là `data/*.json`. Vấn đề xung đột nội tuyến đã hoàn toàn biến mất; ranh giới giữa các agent giờ là ranh giới module/domain.

### 11.0. Nguyên tắc cơ bản

1. **Single source of truth** — không còn "khối nội tuyến" nào để re-sync. Agent sửa `data/*.json` → app tự động thấy (đọc qua `fetch('./data/...')` trong `catalog.js`).
2. **Mỗi tệp ≤ 400 dòng** — agent có thể yên tâm `write_file` (overwrite) trên một module nhỏ mà không lo đè edit của người khác ở module khác.
3. **Domain modules (`src/domain/*`) KHÔNG phụ thuộc DOM** — agent có thể refactor/sửa và verify bằng `node --test tests/*.test.mjs` độc lập với UI.
4. `dist/` và `tests/` được tạo/sinh tự động từ mã nguồn root — agent có thể xoá thư mục này bất cứ lúc nào và tái sinh bằng `npm run build:css && node scripts/build_dist.mjs`.

### 11.1. Phân chia theo module (chính, dùng khi có thể)

| Agent phụ trách | Tệp được chạm | Tệp KHÔNG được chạm |
|---|---|---|
| Học liệu (vocab/grammar/lesson) | `data/deck-hsk1..3.json`, `data/lessons.json`, `data/winddown.json`, `scripts/validate_data.py` | `src/*`, `index.html`, `assets/*` |
| Domain logic (SRS/streak/quiz/CSV) | `src/domain/*.js`, `tests/*.test.mjs` (của domain đó) | `src/features/*`, `src/core/*`, `data/*` |
| Core/store (state v3, catalog, audio, modal, dom) | `src/core/*.js` + `tests/migration.test.mjs` (cho state) | `src/domain/*`, `src/features/*`, `data/*` |
| Feature UI (timer/flashcards/stage/quiz) | `src/features/*.js` tương ứng, có thể thêm `index.html` markup | `src/domain/*`, `src/core/*`, `data/*` |
| CSS/Design tokens | `tailwind.config.mjs`, `src/styles/main.css`, `assets/styles.css` (output) | mọi tệp JS, mọi tệp data |
| Build/CI/Service Worker | `scripts/build_dist.mjs`, `sw.js`, `.github/workflows/deploy.yml`, `package.json`, `playwright.config.mjs`, `tests/e2e/*` | `src/*`, `data/*`, `index.html` |
| Review/Cleanup | chỉ ghi audit reports, KHÔNG sửa file | (tất cả) |

### 11.2. Quy ước phối hợp khi sửa cùng module

Nếu hai agent đều phải sửa cùng một feature (vd cả hai sửa `timer-view.js`), dùng **git worktree** để cô lập:
```
git worktree add ../HSK-timer-fix agent-timer
# Mỗi agent làm việc độc lập, tạo PR riêng, user merge
```

### 11.3. Workflow verify chuẩn (sau mỗi /edit trên tệp nào)

| Kiểu sửa | Lệnh verify tối thiểu |
|---|---|
| Sửa `src/domain/*.js` | `node --test tests/<module>.test.mjs` |
| Sửa `src/core/state.js` (migration) | `node --test tests/migration.test.mjs` |
| Sửa `src/core/dom.js`, `catalog.js`, `audio.js`, `modal.js` | `node --test tests/*.test.mjs` (smoke toàn bộ) |
| Sửa `src/features/*.js` | `node --check src/features/<file>.js` (cú pháp); chạy thử thủ công trên trình duyệt |
| Sửa `src/styles/main.css` hoặc `tailwind.config.mjs` | `npm run build:css` + kiểm `wc -c assets/styles.css` |
| Sửa `data/*.json` | `python3 scripts/validate_data.py` (chặn broken refs / sai cấp / sai HV) |
| Sửa `sw.js`, `scripts/build_dist.mjs` | `node scripts/build_dist.mjs --single-file` (chặn thiếu APP_SHELL) |
| Sửa `index.html` / `hsk_3_nightly.html` | manually load `index.html` trong trình duyệt, kiểm Console |

Chốt hạ trước commit:
```
python3 scripts/validate_data.py && \
node --test tests/*.test.mjs && \
npm run build:css && \
node scripts/build_dist.mjs --single-file && \
npm run test:e2e
```
Lệnh này chính là cổng CI trong `.github/workflows/deploy.yml` (Playwright E2E chạy sau `node --test`).

### 11.4. User vẫn đóng vai merge coordinator

User/agent duy nhất được `git commit` trên `branch main`. Subagent (delegate_task) **KHÔNG** được commit ngoài scope. Khi spawn nhiều agent, ghi rõ trong prompt:
- "Phạm vi: chỉ edit <file_list>"
- "Verify bằng <command> trước khi báo xong"
- "KHÔNG git commit — báo tôi merge"

### 11.5. Lịch sử xung đột đã gặp (trước v4, không cònảy ra sau refactor)

| Commit | Vấn đề |
|---|---|
| `1e2ea82`, `4844f10` | Subagent commit `hsk_3_nightly.html` ngoài scope → re-sync gây mất `=` (`let lessonsPack BUILTIN_LESSONS`) → trắng trang. Đã giải quyết vĩnh viễn vì `BUILTIN_*` đã gỡ khỏi HTML sau v4. |
| Phase B 2026-12-05 | Inline `BUILTIN_LESSONS` STALE broken refs sau khi sửa `data/lessons.json`. Đã giải quyết vì inline không còn tồn tại. |

**Sau v4: hai pattern xung đột trên không còn khả thi — agent có thể yên tâm sửa `data/*.json` mà không cần re-sync nào.**

## 12. Khi mở rộng HSK4+ (trên kiến trúc v4)

1. **Tạo thêm `data/deck-hsk4.json` (schema v3) — không append vào deck-hsk1..3.json.** Tách rời cấp dữ liệu theo level giúp lazy-load qua `loadLevelDeck(level)` sẵn có trong `src/core/catalog.js`. Chỉ cần thêm `'hsk4'` vào `lessons.json.levels` để `getAvailableLevels()` tự nhận cấp mới.
2. **ID prefix `x4`** cho card HSK4, bắt đầu `x4NNN` (3-digit để tránh collision với HSK1-3). Khuyến nghị dùng `x4001`→`x4xxx` cho tổng ~1.000-1.300 từ của HSK4.
3. Thêm `hsk4` vào `lessons.json.levels`: `{"unitIds":["h4_u1",...],"grammarTotal":<count>,"vocab":"1.300 từ",...}` và cập nhật `grammarTotals`: `{"hsk1":70,"hsk2":148,"hsk3":244,"hsk4":<count>}`.
4. lessons.json: thêm 7 bài `h4_u1`..`h4_u7` vào object `lessons`. Schema lesson giữ nguyên (chỉ phải gán `week` cho từng bài theo §2 v3).
5. Thêm `hsk4` vào `speakingTopics`, `scrambleSentences`, `grammarPatterns` trong `lessons.json` (cùng schema).
6. Source: `binhbuithithanh/hanzi-sino-vietnamese` chỉ có 115 ký tự HSK4, **không đủ** phải dựa vào `ph0ngp` + OpenCC + (có thể) dict Hán Nôm hvdic.thivien.net offline.
7. Hàm OpenCC s2t dùng nhiều chỗ → cài 1 lần vào /tmp/hskvenv rồi dùng lại (`uv pip install --python /tmp/hskvenv/bin/python pypinyin opencc`).
8. **Service Worker precache**: nếu muốn precache (offline ngay lần đầu cho HSK4), thêm `'data/deck-hsk4.json'` vào APP_SHELL của `sw.js` root. Tuy nhiên `initCatalog(['hsk1','hsk2','hsk3'])` hiện tại không tải HSK4 upfront — lazy fetch qua `loadLevelDeck('hsk4')`. Cân nhắc: thêm `'hsk4'` vào tham số `initCatalog` nếu muốn precache ngay.
9. **Workspace UI**: thêm nút `HSK 4` vào `roadmap-level-switcher` và `fc-level-switcher` trong `index.html` (chỉ là bảng data-level); không cần sửa JS vì event delegation đã dùng `data-level`/`data-fc-level`.
10. **Build cho HSK4**: chỉ cần chạy lại `npm run build:css` và `node scripts/build_dist.mjs --single-file` → `dist/` tự cập nhật, `sw.js VERSION` tự băm hash SHA-256 mới (không cần nâng version thủ công).
