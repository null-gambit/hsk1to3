#!/usr/bin/env python3
"""
HSK 3.0 Nightly Studio — Automated Curriculum & Data Validator
Validates JSON syntax, schema v3 integrity, cross-file ID references,
Sino-Vietnamese (Hán-Việt) rules, Vietnamese field cleanliness, and
cumulative HSK vocabulary level compliance.
"""

from __future__ import annotations
import glob
import json
import os
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DATA_DIR = ROOT / "data"

CJK_RE = re.compile(r"[\u4e00-\u9fff]")
PURE_VN_BLACKLIST = {
    "Húp", "Cơm", "Mì", "Bánh", "Nước", "Thịt", "Rau", "Sữa", "Ăn", "Uống"
}
REQUIRED_CARD_FIELDS = ("id", "level", "hanzi", "pinyin", "hanviet", "meaning", "example")
PINYIN_CONVENTIONS = {
    "谁": "shéi",
    "什么": "shénme",
    "怎么": "zěnme",
}
EXPECTED_LEVEL_COUNTS = {
    "hsk1": 302,
    "hsk2": 197,
    "hsk3": 491,
}
ALLOWED_TITLE_CJK_UNITS = {"h3_u1"}  # "Từ vựng mới & câu chữ 把 / 被"


def segment_with_vocab(text: str, allowed_words: set[str], max_len: int = 6) -> list[str]:
    """Greedy longest-match check returning unknown CJK tokens not covered by allowed_words."""
    unknown: list[str] = []
    # Split into contiguous CJK runs
    for match in re.finditer(r"[\u4e00-\u9fff]+", text):
        chunk = match.group(0)
        i = 0
        n = len(chunk)
        while i < n:
            matched = False
            for length in range(min(max_len, n - i), 0, -1):
                sub = chunk[i : i + length]
                if sub in allowed_words:
                    i += length
                    matched = True
                    break
            if not matched:
                unknown.append(chunk[i])
                i += 1
    return unknown


def main() -> int:
    errors: list[str] = []

    deck_files = sorted(glob.glob(str(DATA_DIR / "deck-hsk*.json")))
    if not deck_files:
        legacy = DATA_DIR / "hsk1-3.json"
        if legacy.exists():
            deck_files = [str(legacy)]
        else:
            print("ERROR: No deck JSON files found in data/", file=sys.stderr)
            return 1

    all_cards: list[dict] = []
    cards_by_id: dict[str, dict] = {}
    seen_hanzi: dict[str, str] = {}
    counts_by_level: dict[str, int] = {}

    # 1. Validate Deck JSONs
    for df in deck_files:
        rel = os.path.relpath(df, ROOT)
        try:
            with open(df, "r", encoding="utf-8") as f:
                payload = json.load(f)
        except Exception as exc:
            errors.append(f"[{rel}] Invalid JSON: {exc}")
            continue

        if not isinstance(payload, dict) or not isinstance(payload.get("cards"), list):
            errors.append(f"[{rel}] Missing 'cards' list")
            continue

        declared_level = payload.get("level")
        for idx, card in enumerate(payload["cards"]):
            if not isinstance(card, dict):
                errors.append(f"[{rel}#{idx}] Card entry is not an object")
                continue

            cid = str(card.get("id", "")).strip()
            for field in REQUIRED_CARD_FIELDS:
                val = card.get(field)
                if not isinstance(val, str) or not val.strip():
                    errors.append(f"[{rel}:{cid or idx}] Empty or missing field '{field}'")

            if not cid:
                continue

            if cid in cards_by_id:
                errors.append(f"[{rel}:{cid}] Duplicate card ID '{cid}'")
            cards_by_id[cid] = card
            all_cards.append(card)

            lv = card.get("level", "")
            if declared_level and lv != declared_level:
                errors.append(f"[{rel}:{cid}] Card level '{lv}' != file level '{declared_level}'")
            counts_by_level[lv] = counts_by_level.get(lv, 0) + 1

            hz = card.get("hanzi", "").strip()
            if hz in seen_hanzi:
                errors.append(f"[{rel}:{cid}] Duplicate hanzi '{hz}' (already in {seen_hanzi[hz]})")
            else:
                seen_hanzi[hz] = cid

            # Pinyin conventions
            py = card.get("pinyin", "").strip()
            if hz in PINYIN_CONVENTIONS and py != PINYIN_CONVENTIONS[hz]:
                errors.append(
                    f"[{rel}:{cid}] Pinyin for '{hz}' must be '{PINYIN_CONVENTIONS[hz]}', got '{py}'"
                )

            # Hán-Việt rules
            hv = card.get("hanviet", "").strip()
            hv_tokens = hv.split()
            hz_chars = "".join(ch for ch in hz if "\u4e00" <= ch <= "\u9fff")
            hz_no_er = hz_chars[:-1] if (len(hz_chars) > 1 and hz_chars.endswith("儿")) else hz_chars
            if len(hv_tokens) != len(hz_chars) and len(hv_tokens) != len(hz_no_er):
                errors.append(
                    f"[{rel}:{cid}] Hán-Việt token count mismatch for '{hz}' -> '{hv}'"
                )
            for tok in hv_tokens:
                if not tok[0].isupper():
                    errors.append(f"[{rel}:{cid}] Hán-Việt token not capitalized: '{tok}' in '{hv}'")
                if tok in PURE_VN_BLACKLIST:
                    errors.append(f"[{rel}:{cid}] Pure Vietnamese word '{tok}' in hanviet '{hv}'")
                if any(ch.isdigit() for ch in tok) or CJK_RE.search(tok):
                    errors.append(f"[{rel}:{cid}] Invalid character in hanviet '{hv}'")

            # Vietnamese meaning must not contain stray CJK characters
            meaning = card.get("meaning", "")
            if CJK_RE.search(meaning):
                errors.append(f"[{rel}:{cid}] Stray CJK character in Vietnamese meaning: '{meaning}'")

    for lv, expected in EXPECTED_LEVEL_COUNTS.items():
        actual = counts_by_level.get(lv, 0)
        if actual != expected:
            errors.append(f"[Decks] Expected {expected} cards for {lv}, found {actual}")

    # Build cumulative allowed vocab/character sets per HSK level
    ordered_levels = sorted(
        counts_by_level.keys(),
        key=lambda x: int(re.sub(r"\D", "", x) or "99"),
    )
    cumulative_vocab: dict[str, set[str]] = {lv: set() for lv in ordered_levels}
    # Common proper nouns / numbers / HSK labels allowed in examples & scrambles
    common_tokens = {"中国", "北京", "上海", "汉语", "中文"}
    for card in all_cards:
        lv = card["level"]
        if lv not in ordered_levels:
            continue
        start_idx = ordered_levels.index(lv)
        for target_lv in ordered_levels[start_idx:]:
            cumulative_vocab[target_lv].add(card["hanzi"])
            for ch in card["hanzi"]:
                if "\u4e00" <= ch <= "\u9fff":
                    cumulative_vocab[target_lv].add(ch)
    for lv in ordered_levels:
        cumulative_vocab[lv] |= common_tokens

    # 2. Validate data/lessons.json
    lessons_path = DATA_DIR / "lessons.json"
    if not lessons_path.exists():
        errors.append("[data/lessons.json] File missing")
    else:
        try:
            with open(lessons_path, "r", encoding="utf-8") as f:
                lessons_doc = json.load(f)
        except Exception as exc:
            errors.append(f"[data/lessons.json] Invalid JSON: {exc}")
            lessons_doc = None

        if isinstance(lessons_doc, dict):
            lessons_map = lessons_doc.get("lessons", {})
            if len(lessons_map) < 23:
                errors.append(f"[data/lessons.json] Expected >= 23 lessons, got {len(lessons_map)}")

            # Validate schema v3 unified metadata if schema >= 3
            if lessons_doc.get("schema", 1) >= 3:
                levels_meta = lessons_doc.get("levels")
                if not isinstance(levels_meta, dict) or not {"hsk1", "hsk2", "hsk3"}.issubset(levels_meta.keys()):
                    errors.append("[data/lessons.json] Schema v3 requires 'levels' metadata for hsk1..hsk3")
                else:
                    for lv, meta in levels_meta.items():
                        for req_key in ("title", "vocab", "readChars", "writeChars", "exam", "grammarTotal", "unitIds"):
                            if req_key not in meta:
                                errors.append(f"[data/lessons.json:levels.{lv}] Missing '{req_key}'")
                        for uid in meta.get("unitIds", []):
                            if uid not in lessons_map:
                                errors.append(f"[data/lessons.json:levels.{lv}] Unknown unitId '{uid}'")

                # Validate speakingTopics & scrambleSentences against cumulative HSK vocab
                sp_topics = lessons_doc.get("speakingTopics", {})
                if not isinstance(sp_topics, dict) or not sp_topics:
                    errors.append("[data/lessons.json] Schema v3 requires 'speakingTopics'")
                else:
                    for lv, topics in sp_topics.items():
                        allowed = cumulative_vocab.get(lv, set())
                        for tidx, t in enumerate(topics):
                            if CJK_RE.search(t.get("title", "")):
                                errors.append(f"[speakingTopics.{lv}#{tidx}] Stray CJK in Vietnamese title")
                            for hint in t.get("hints", []):
                                unk = segment_with_vocab(hint, allowed)
                                if unk:
                                    errors.append(
                                        f"[speakingTopics.{lv}#{tidx}] Out-of-level hint '{hint}' (unknown: {unk})"
                                    )

                scrambles = lessons_doc.get("scrambleSentences", {})
                if not isinstance(scrambles, dict) or not scrambles:
                    errors.append("[data/lessons.json] Schema v3 requires 'scrambleSentences'")
                else:
                    for lv, items in scrambles.items():
                        allowed = cumulative_vocab.get(lv, set())
                        for sidx, item in enumerate(items):
                            if CJK_RE.search(item.get("vi", "")):
                                errors.append(f"[scrambleSentences.{lv}#{sidx}] Stray CJK in 'vi'")
                            sentence = "".join(item.get("chunks", []))
                            unk = segment_with_vocab(sentence, allowed)
                            if unk:
                                errors.append(
                                    f"[scrambleSentences.{lv}#{sidx}] Out-of-level vocab in '{sentence}' (unknown: {unk})"
                                )

            for uid, lesson in lessons_map.items():
                lv = lesson.get("level")
                if lessons_doc.get("schema", 1) >= 3 and not lesson.get("week"):
                    errors.append(f"[lessons:{uid}] Missing 'week' label in schema v3")
                if uid not in ALLOWED_TITLE_CJK_UNITS and CJK_RE.search(lesson.get("title", "")):
                    errors.append(f"[lessons:{uid}] Unexpected CJK in lesson title: {lesson.get('title')}")
                for v in lesson.get("vocab", []):
                    vid = v.get("id")
                    if vid not in cards_by_id:
                        errors.append(f"[lessons:{uid}] Broken vocab card reference '{vid}'")
                    elif cards_by_id[vid]["level"] != lv:
                        errors.append(
                            f"[lessons:{uid}] Vocab card '{vid}' level '{cards_by_id[vid]['level']}' != lesson level '{lv}'"
                        )
                    if CJK_RE.search(v.get("meaning", "")):
                        errors.append(f"[lessons:{uid}:{vid}] Stray CJK in inline vocab meaning: {v.get('meaning')}")
                for d in lesson.get("dialogue", []):
                    if CJK_RE.search(d.get("vi", "")):
                        errors.append(f"[lessons:{uid}] Stray CJK in dialogue vi: {d.get('vi')}")
                for g in lesson.get("grammar", []):
                    for ex in g.get("examples", []):
                        if CJK_RE.search(ex.get("vi", "")):
                            errors.append(f"[lessons:{uid}:{g.get('id')}] Stray CJK in grammar example vi")

    # 3. Validate data/winddown.json
    wd_path = DATA_DIR / "winddown.json"
    if not wd_path.exists():
        errors.append("[data/winddown.json] File missing")
    else:
        try:
            with open(wd_path, "r", encoding="utf-8") as f:
                wd_doc = json.load(f)
            passages = wd_doc.get("passages", [])
            if not isinstance(passages, list) or len(passages) < 6:
                errors.append("[data/winddown.json] Expected at least 6 passages")
            for p in passages:
                for ln in p.get("lines", []):
                    if CJK_RE.search(ln.get("meaning", "")):
                        errors.append(f"[winddown:{p.get('id')}] Stray CJK in Vietnamese meaning")
        except Exception as exc:
            errors.append(f"[data/winddown.json] Invalid JSON: {exc}")

    if errors:
        print(f"VALIDATION FAILED with {len(errors)} error(s):", file=sys.stderr)
        for err in errors[:50]:
            print(f"  - {err}", file=sys.stderr)
        if len(errors) > 50:
            print(f"  ... and {len(errors) - 50} more.", file=sys.stderr)
        return 1

    print(
        f"OK: Validated {len(all_cards)} cards ({counts_by_level}), "
        f"{len(lessons_doc['lessons'])} lessons (schema v{lessons_doc.get('schema')}), "
        f"and {len(wd_doc['passages'])} winddown passages with 0 errors."
    )
    return 0


if __name__ == "__main__":
    sys.exit(main())
