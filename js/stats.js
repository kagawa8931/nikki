// 集計（続いている日数、瞑想の合計）と、前回の記録の呼び出し。画面には触れない純粋な計算だけ。

import { addDays, diffDays, normName } from './util.js';

// 続いている日数。今日まだやっていなくても、昨日まで続いていれば途切れていないとみなす
export function streak(dateSet, todayStr) {
  let current = 0;
  let d = dateSet.has(todayStr) ? todayStr : addDays(todayStr, -1);
  while (dateSet.has(d)) {
    current++;
    d = addDays(d, -1);
  }
  let longest = 0;
  let run = 0;
  let prev = null;
  for (const s of [...dateSet].sort()) {
    run = prev && diffDays(s, prev) === 1 ? run + 1 : 1;
    if (run > longest) longest = run;
    prev = s;
  }
  return { current, longest };
}

export function minutesBetween(meditations, from, to) {
  let total = 0;
  for (const m of meditations) if (m.date >= from && m.date <= to) total += m.minutes || 0;
  return total;
}

// ---- 前回の内容を呼び出すための一覧 ----

// 種目ごとの最新の記録を、新しい順に
export function recentByName(workouts, kind, limit = 8) {
  const seen = new Map();
  for (let i = workouts.length - 1; i >= 0; i--) {
    const w = workouts[i];
    if (w.kind !== kind) continue;
    const k = normName(w.name);
    if (!seen.has(k)) seen.set(k, w);
    if (seen.size >= limit) break;
  }
  return [...seen.values()];
}

export function lastOf(workouts, kind, name) {
  const k = name != null ? normName(name) : null;
  for (let i = workouts.length - 1; i >= 0; i--) {
    const w = workouts[i];
    if (w.kind === kind && (k == null || normName(w.name) === k)) return w;
  }
  return null;
}
