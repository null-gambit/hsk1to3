/**
 * Saturday Mini-test & Milestone Quiz Generator (src/domain/quiz-engine.js).
 * Pure data engine — no DOM access, directly testable with `node --test`.
 */

import { defaultSrs } from './srs.js';
import { getTodayKey } from '../core/date.js';

function shuffleCopy(arr) {
  const out = arr.slice();
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    const tmp = out[i];
    out[i] = out[j];
    out[j] = tmp;
  }
  return out;
}

export function generateMiniTestQuestions(allCards, activeLevel = 'hsk1', count = 10) {
  if (!Array.isArray(allCards) || allCards.length === 0) return [];
  const lvPool = allCards.filter(c => c.level === activeLevel);
  const pool = lvPool.length >= 6 ? lvPool : allCards;
  const picked = shuffleCopy(pool).slice(0, Math.min(count, pool.length));

  return picked.map((card, i) => {
    const seenHz = new Set([card.hanzi]);
    const seenMn = new Set([card.meaning]);
    const distractors = [];
    for (const cand of shuffleCopy(allCards)) {
      if (distractors.length >= 3) break;
      if (cand.id === card.id || seenHz.has(cand.hanzi) || seenMn.has(cand.meaning)) continue;
      seenHz.add(cand.hanzi);
      seenMn.add(cand.meaning);
      distractors.push(cand);
    }
    const qType = i % 3; // 0: listen->meaning, 1: hanzi->meaning, 2: meaning->hanzi
    const opts = shuffleCopy([card, ...distractors]);
    return {
      card,
      type: qType,
      options: opts.map(o => ({ id: o.id, label: qType === 2 ? o.hanzi : o.meaning })),
      answerId: card.id,
      pickedId: null
    };
  });
}

export function pushWrongCardsToSrs(wrongCards, srsMap, todayKey = getTodayKey()) {
  const nextSrs = srsMap || {};
  wrongCards.forEach(c => {
    const cur = nextSrs[c.id] || defaultSrs(todayKey);
    nextSrs[c.id] = {
      interval: 0,
      ease: cur.ease || 2.5,
      reps: 0,
      dueDate: todayKey
    };
  });
  return nextSrs;
}
