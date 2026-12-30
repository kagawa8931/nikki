// トレーナー（Claudeのチャット）に送る文章を作る。
//
//   日付: 2027-01-04（月）
//   - スクワット 40kg 10回 x 3
//   - プランク 60秒 x 3
//   - ランニング 5km 28分30秒（ペース 5:42/km）
//   - 瞑想 10分

import { addDays, diffDays, fmtDuration, fmtNum, fmtPace, paceOf, weekdayOf } from './util.js';

// 運動の記録1件を、1行のテキストにする
export function formatItem(w) {
  if (w.kind === 'strength') {
    let s = w.name || '筋トレ';
    if (w.weightKg != null) s += ` ${fmtNum(w.weightKg)}kg`;
    // プランクのように秒数で数える種目は「60秒」、ふつうの種目は「10回」
    if (w.holdSec != null) s += ` ${w.holdSec}秒`;
    else if (w.reps != null) s += ` ${w.reps}回`;
    if (w.sets != null) s += ` x ${w.sets}`;
    return s;
  }
  if (w.kind === 'run') {
    let s = w.name || 'ランニング';
    if (w.distanceKm != null) s += ` ${fmtNum(w.distanceKm)}km`;
    if (w.durationSec) s += ` ${fmtDuration(w.durationSec)}`;
    return s;
  }
  let s = w.name || 'その他';
  if (w.durationSec) s += ` ${fmtDuration(w.durationSec)}`;
  return s;
}

// 直近の運動と瞑想を、トレーナーに送る文章にする
export function formatReport({ from, to, workouts, meditations }) {
  const days = diffDays(to, from) + 1;
  const lines = [`【運動と瞑想の記録】${from}〜${to}（${days}日間）`, ''];
  let workoutDays = 0;
  let runKm = 0;
  let medDays = 0;
  let medMin = 0;

  for (let d = from; d <= to; d = addDays(d, 1)) {
    const ws = workouts.filter((w) => w.date === d);
    const ms = meditations.filter((m) => m.date === d);
    lines.push(`日付: ${d}（${weekdayOf(d)}）`);
    for (const w of ws) {
      const extra = [];
      if (w.kind === 'run') {
        const pace = paceOf(w.distanceKm, w.durationSec);
        if (pace) extra.push(`ペース ${fmtPace(pace)}/km`);
        runKm += w.distanceKm || 0;
      }
      if (w.note) extra.push(w.note);
      lines.push(`- ${formatItem(w)}${extra.length ? `（${extra.join('、')}）` : ''}`);
    }
    for (const m of ms) {
      lines.push(`- 瞑想 ${m.minutes}分${m.note ? `（${m.note}）` : ''}`);
      medMin += m.minutes || 0;
    }
    if (!ws.length && !ms.length) lines.push('- 記録なし');
    if (ws.length) workoutDays++;
    if (ms.length) medDays++;
    lines.push('');
  }

  const total = [`運動 ${workoutDays}日`];
  if (runKm > 0) total.push(`ランニング ${fmtNum(runKm)}km`);
  total.push(medDays ? `瞑想 ${medDays}日・${medMin}分` : '瞑想 0日');
  lines.push(`合計: ${total.join(' / ')}`);
  return lines.join('\n');
}
