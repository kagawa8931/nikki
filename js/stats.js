// 集計（続いている日数、週・月の合計、グラフ用の系列）。画面には触れない純粋な計算だけ。

import { addDays, diffDays, normName, paceOf, startOfWeek } from './util.js';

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

// 今週を最後にして、さかのぼって count 週ぶんの期間を古い順に返す
export function weekBuckets(todayStr, count, weekStart = 1) {
  const thisStart = startOfWeek(todayStr, weekStart);
  const out = [];
  for (let i = count - 1; i >= 0; i--) {
    const start = addDays(thisStart, -7 * i);
    out.push({ start, end: addDays(start, 6) });
  }
  return out;
}

// ---- グラフで選べる「種目」 ----
// key は "strength:スクワット" / "run" / "other:ストレッチ" の形

export function seriesList(workouts) {
  const map = new Map();
  for (const w of workouts) {
    const key = w.kind === 'run' ? 'run' : `${w.kind}:${normName(w.name)}`;
    const cur = map.get(key);
    if (!cur || w.date >= cur.last) {
      map.set(key, {
        key,
        kind: w.kind,
        name: w.kind === 'run' ? 'ランニング' : w.name,
        last: w.date,
        count: (cur ? cur.count : 0) + 1,
      });
    } else {
      cur.count++;
    }
  }
  return [...map.values()].sort((a, b) => (a.last < b.last ? 1 : a.last > b.last ? -1 : b.count - a.count));
}

function matchSeries(w, key) {
  if (key === 'run') return w.kind === 'run';
  return `${w.kind}:${normName(w.name)}` === key;
}

function groupByDate(list) {
  const map = new Map();
  for (const w of list) {
    if (!map.has(w.date)) map.set(w.date, []);
    map.get(w.date).push(w);
  }
  return [...map.entries()].sort((a, b) => (a[0] < b[0] ? -1 : 1));
}

// 種目ごとの変化（1日1点）
// 筋トレ: その日のいちばん重い重さ（重さの記録がない種目は、回数×セットの合計）
// ランニング: その日の距離（ペースも添える）／その他: その日の時間
export function progressSeries(workouts, key) {
  const list = workouts.filter((w) => matchSeries(w, key));
  if (!list.length) return { unit: '', measure: '', points: [] };
  const kind = list[0].kind;

  if (kind === 'strength') {
    const weighted = list.some((w) => w.weightKg != null);
    const points = [];
    for (const [date, ws] of groupByDate(list)) {
      if (weighted) {
        const vals = ws.filter((w) => w.weightKg != null).map((w) => w.weightKg);
        if (!vals.length) continue;
        const top = ws.find((w) => w.weightKg === Math.max(...vals));
        points.push({ date, value: Math.max(...vals), extra: top && top.reps != null ? `${top.reps}回 × ${top.sets || 1}セット` : '' });
      } else {
        const total = ws.reduce((a, w) => a + (w.reps || 0) * (w.sets || 1), 0);
        if (total > 0) points.push({ date, value: total, extra: '' });
      }
    }
    return weighted ? { unit: 'kg', measure: '重さ', points } : { unit: '回', measure: '回数の合計', points };
  }

  if (kind === 'run') {
    const points = [];
    for (const [date, ws] of groupByDate(list)) {
      const km = ws.reduce((a, w) => a + (w.distanceKm || 0), 0);
      if (km <= 0) continue;
      const timed = ws.filter((w) => w.distanceKm && w.durationSec);
      const pace = paceOf(
        timed.reduce((a, w) => a + w.distanceKm, 0),
        timed.reduce((a, w) => a + w.durationSec, 0)
      );
      points.push({ date, value: Math.round(km * 100) / 100, pace });
    }
    return { unit: 'km', measure: '距離', points };
  }

  const points = [];
  for (const [date, ws] of groupByDate(list)) {
    const min = ws.reduce((a, w) => a + (w.durationSec || 0), 0) / 60;
    if (min > 0) points.push({ date, value: Math.round(min * 10) / 10, extra: '' });
  }
  return { unit: '分', measure: '時間', points };
}

// 週ごとの合計
// 筋トレ: 総負荷量（重さ×回数×セット）。重さのない種目は回数×セット
// ランニング: 距離／その他: 時間
export function weeklySeries(workouts, key, buckets) {
  const list = workouts.filter((w) => matchSeries(w, key));
  const kind = list.length ? list[0].kind : key.split(':')[0];
  const weighted = kind === 'strength' && list.some((w) => w.weightKg != null);
  const valueOf = (w) => {
    if (kind === 'strength') {
      const reps = (w.reps || 0) * (w.sets || 1);
      return weighted ? (w.weightKg || 0) * reps : reps;
    }
    if (kind === 'run') return w.distanceKm || 0;
    return (w.durationSec || 0) / 60;
  };
  const values = buckets.map((b) => {
    let total = 0;
    for (const w of list) if (w.date >= b.start && w.date <= b.end) total += valueOf(w);
    return Math.round(total * 100) / 100;
  });
  const meta =
    kind === 'strength'
      ? weighted
        ? { unit: 'kg', measure: '総負荷量（重さ×回数×セット）' }
        : { unit: '回', measure: '回数の合計' }
      : kind === 'run'
        ? { unit: 'km', measure: '距離' }
        : { unit: '分', measure: '時間' };
  return { ...meta, values };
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
