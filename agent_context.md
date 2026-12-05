# Agent Context — HSK 3.0 Nightly Studio

Bản tham chiếu cho AI agent khi làm việc với dự án này — đặc biệt khi mở rộng sang HSK4 trở đi. Cập nhật lần cuối: 2026-12-05 sau khi rebuild deck HSK1-3 (commit `459231d`, `ceb841b`).

## 1. Tổng quan dự án

`HSK1to3` là web app tiếng Việt học HSK 3.0 (bản 2025 syllabus). Tệp nặng là `hsk_3_nightly.html` (SPA, tự chứa JS/CSS inline), đi kèm:

```
HSK1to3/
├── hsk_3_nightly.html   # SPA chính (~4000 dòng, TailwindCDN + vanilla JS)
├── sw.js                # Service Worker precache (version `hsk30-v...`)
├── index.html           # con trỏ.redirect tới hsk_3_nightly.html
├── data/
│   ├── hsk1-3.json      # Deck SRS — hiện 990 cards (HSK1:302, HSK2:197, HSK3:491)
│   ├── lessons.json     # 23 bài giảng (lessons[h1_u1..h3_u7])
│   └── winddown.json    # hội thoại chậm cho Chặng 4
├── plan.md              # Kế hoạch nâng cấp v3
├── propose.md           # Đề xuất v2
├── REVIEW_v3_fixes.md   # Nhật ký post-merge hardening
└── PLAN.md              # Kế hoạch Phase 2 (gắn 990 thẻ vào lessons)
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

### 4.1. Deck card — `data/hsk1-3.json`

```json
{
  "schema": 2,
  "name": "HSK 3.0 Nightly — Bộ từ mở rộng (mẫu)",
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

### 4.2. Lesson — `data/lessons.json`

```json
{
  "schema": 2,
  "name": "...",
  "grammarTotals": {"hsk1": 70, "hsk2": 148, "hsk3": 244},
  "lessons": {
    "h1_u1": {
      "id": "h1_u1",
      "level": "hsk1",
      "type": "phonetics",        // hoặc "radicals", "standard"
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
  }
}
```

Quan trọng:
- Mỗi `vocab[].id` PHẢI trỏ tới một card tồn tại trong deck. Agent phải verify zero broken refs sau mỗi thay đổi.
- 23 lesson IDs cố định: `h1_u1`→`h1_u9`, `h2_u1`→`h2_u7`, `h3_u1`→`h3_u7`. Không đổi ID.
- `grammarTotals` phải khớp số đếm thực tế trong `krmanik/HSK-3.0/.../HSK N.json`.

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
16. Backup trước: cp data/hsk1-3.json data/hsk1-3.json.bak.<reason>
17. Write JSON with ensure_ascii=False indent=2.
18. Validate: json.load + zero broken refs (vocab[].id must exist in deck.cards).
19. Commit theo conventional commits: 
    fix(hsk-data): align deck with krmanik/HSK-3.0 (2025 syllabus)
    expand(hsk1): deck now has full 300-word HSK1 coverage
    fix(hv): audit Hán-Việt against ph0ngp + binhbuithithanh
```

## 8. Validation checklist (sau mỗi lần sửa)

- [ ] `data/hsk1-3.json` parse JSON thành công
- [ ] `data/lessons.json` parse JSON thành công
- [ ] Mỗi card có đủ 6 field: id, level, hanzi, pinyin, hanviet, meaning, example (không rỗng)
- [ ] Mỗi lesson.vocab[].id tồn tại trong deck.cards (zero broken refs)
- [ ] Mỗi card.level khớp first-appear-level trong repo
- [ ] HV không chứa ký tự ngoài bảng chữ cái Việt (no ş, no Cyrillic, no digits)
- [ ] Pinyin của 谁 là `shéi`, 怎么 là `zěnme`, 什么 là `shénme`
- [ ] Không có từ Việt thuần lọt vào hanviet (vd "Cơm", "Bánh mì", "Mì")
- [ ] Mỗi cấp có đúng số từ source (HSK1=300, HSK2 cumulative=497, HSK3=988)
- [ ] lessons.grammarTotals khớp số entries累积 trong repo

Script đã có sẵn và chạy được (cần /tmp/hskvenv):
- `/tmp/hsk_work/verify_hv.py` — đối chiếu HV từng char với ph0ngp
- `/tmp/hsk_work/audit_conflicts.py` — report 59 conflicts giữa 2 nguồn
- `/tmp/hsk_work/merge_hv_v3.py` — apply HV fix vào deck thật (ghi file)
- Output: 0 unresolved, 0 ký tự lạ, 0 broken refs.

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

Backup files: `data/*.bak.pre-fix` (pre-phase-1), `data/*.bak.pre-hvfix` (pre-phase-4).

## 11. Phối hợp nhiều Agent song song (multi-agent coordination)

Dự án này thường xuyên có ≥2 agent chạy đồng thời (user spawn song song). Nếu không chia boundary rõ, các agent sẽ giẫm chân nhau — đặc biệt tại `hsk_3_nightly.html` vì file này chứa nhiều inline JSON lớn (BUILTIN_LESSONS, BUILTIN_EXTRA_CARDS, BUILTIN_WINDDOWN) mà mọi agent đều phải re-sync.

### 11.1. Lịch sử xung đột đã gặp

| Commit | Vấn đề |
|---|---|
| `1e2ea82`, `4844f10` | Subagent tự commit `hsk_3_nightly.html` ngoài scope → agent khác phải re-sync, làm mất dấu `=` (`let lessonsPack BUILTIN_LESSONS`) → app trắng trang cho đến khi `node --check` phát hiện. |
| Phase B 2026-12-05 | Agent A fix broken refs trong `data/lessons.json`, nhưng inline `BUILTIN_LESSONS` trong `hsk_3_nightly.html` vẫn STALE broken refs → học viên file:// vẫn gặp lỗi. |

Bài học: **agent phải verify tác động không chỉ ở file chỉnh sửa mà cả file phụ thuộc**.

### 11.2. Phân chia theo FILE (chính, dùng khi có thể)

| Agent phụ trách | File được edit | File KHÔNG được chạm |
|---|---|---|
| Deck/Lessons | `data/hsk1-3.json`, `data/lessons.json`, `data/winddown.json` (nếu sửa lesson vocab) | `hsk_3_nightly.html`, `sw.js` |
| UI/Sync | `hsk_3_nightly.html` (toàn bộ inline blocks), `sw.js` | `data/*.json` |
| Review/Cleanup | chỉ ghi audit reports, KHÔNG sửa file data | chỉ ghi reports/*.md |

### 11.3. Quy ước boundary cho `hsk_3_nightly.html`

File này cần coordination cao vì các inline block. Khi một agent sửa `data/lessons.json` → phải báo rõ trong commit message để "UI agent" pick-up re-sync `const BUILTIN_LESSONS = {...};` block. Anchor block là:

```
const BUILTIN_LESSONS = {...};\n  let lessonsPack = BUILTIN_LESSONS;
const BUILTIN_EXTRA_CARDS = [...];
const BUILTIN_WINDDOWN = {...};\n  let winddownPack = BUILTIN_WINDDOWN;
```

Nếu UI agent đến sau:
- Đọc `data/lessons.json` → serialize with `json.dumps(lessons, ensure_ascii=False, separators=(',',':'))`
- Replace toàn bộ block `const BUILTIN_LESSONS = ...; let lessonsPack = BUILTIN_LESSONS;` bằng chuỗi mới
- Sau khi write xong, **bắt buộc** chạy `node --check` trên trích xuất `<script>` cuối file để bắt syntax error (như 案例 `let lessonsPack BUILTIN_LESSONS` thiếu `=`)
- Chi tiết workflow: `<execute_code>` → đọc HTML → regex replace → write → extract script[5] → `node --check`

### 11.4. Khi bắt buộc chạy song song trong cùng file

Nếu hai agent đều phải sửa `hsk_3_nightly.html`, dùng **anchor substring** chứ không "rewrite toàn file":
- Agent A chỉ patch một số `<tbody>` được định danh bằng id
- Agent B chỉ patch phần gồm `TIMER_MODES = {...}`
- Cả hai dùng `patch` (find-replace) thay vì `write_file`

KHÔNG dùng `write_file` trên file 4000+ dòng — sẽ đè lên edit của agent khác.

### 11.5. User đóng vai merge coordinator

User/agent duy nhất được phép:
- `git commit` lên branch `main`
- Review `git diff` trước commit, đảm bảo không có file ngoài scope
- Báo cho các agent khác biết boundary đã thay đổi (vd "phase B đã sync inline")

Subagent (delegate_task) **KHÔNG** được git commit ngoài scope đã được giao. User CÓ THỂ dùng `delegate_task` với `toolsets=['file','terminal']` nhưng phải ghi workflow kiểm tra commit trong context của subagent.

### 11.6. Prompt mẫu cho user khi spawn nhiều agent

Template gợi ý (đưa vào `context` của delegate_task hoặc prompt):

```
Phạm vi (scope): bạn chỉ edit <file_list>.
KHÔNG chạm file ngoài scope, kể cả inline JSON trong hsk_3_nightly.html.
KHÔNG git commit ngoài scope — báo tôi để tôi merge.
Khi commit xong, ghi rõ trong message:
  - file đã chạm
  - lý do
  - flag "NEEDS_INLINE_SYNC" nếu trực/indirect chạm lessons.json/deck
Sau khi sửa, verify độc lập bằng script (KHÔNG tin self-report). Ví dụ:
  - phase A deck fix → script check 0 pinyin-split, 0 short câu
  - phase B lessons fix → script check 0 broken refs, 0 lệch cấp
  - inline sync → `node --check` PASS + so obj của nội tuyến = obj của file data
```

### 11.7. Quy trình tối ưu recommend

1. **Single-agent theo task**: nếu task < 10 phút, đừng tách.
2. **Multi-agent theo file**: chia theo §11.2; báo trong prompt mỗi agent "agent khác đang sửa file X, đừng chạm".
3. **Lock file** (cách mount-breaker): tạo `/tmp/hsk_project.lock` chứa agent ID/session ID, agent khác `cat` xem → chờ 30s và thử lại. Lưu ý cuối vòng xoá lock. Đơn giản nhưng chỉ đáng tin khi agents chạy cùng git branch và có khả năng giao tiếp ngoại tuyến (out-of-band).
4. **Git worktree** (cách cô lập mạnh nhất): `git worktree add ../HSK-deck-fix agent-deck-fix` → mỗi agent có working dir riêng → commit lên branch riêng → user merge. Không chạy inline sync trừ khi coordinator yêu cầu.

## 12. Khi mở rộng HSK4+

1. Tạo thêm `data/hsk4.json` (gọn hơn một file khổng lồ) HOẶC tiếp tục append vào `hsk1-3.json` (dễ hơn cho SRS hiện có). Quyết định theo UX; file `hsk1-3.json` đã được hardcode tên trong `hsk_3_nightly.html` và `sw.js` precache.
2. ID prefix `x4` cho card HSK4, bắt đầu `x41` → `xnNN` (n=4). Tránh id collission: dùng `x4NNN` 3-digit vì HSK4 ≈ 600+ từ.
3. Đừng cố gom quanto vào `grammarTotals` đang có — thêm field `hsk4` mới: `{"hsk1":70,"hsk2":148,"hsk3":244,"hsk4":<count>}`.
4. lessons.json: thêm 7 bài `h4_u1`..`h4_u7` vào object `lessons`. Schema lesson giữ nguyên.
5. Source: `binhbuithithanh/hanzi-sino-vietnamese` chỉ có 115 ký tự HSK4, **không đủ** phải dựa vào `ph0ngp` + OpenCC + (có thể) dict Hán Nôm hvdic.thivien.net offline.
6. Hàm OpenCC s2t dùng nhiều chỗ → cài 1 lần vào /tmp/hskvenv rồi dùng lại.
7. Khi liên kết vào `sw.js` precache: nếu tách ra file mới `data/hsk4.json`, tăng `VERSION = 'hsk30-v...'` và thêm vào `APP_SHELL`.
