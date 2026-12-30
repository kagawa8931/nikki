// 運動の記録1件の中身（種類ごとの項目）と、入力の確かめ方・1行の見せ方。
// 画面や保存先には触れない、純粋な計算だけ。
//
// 記録の形
//   筋トレ     { kind: 'strength', name, weightKg, reps, holdSec, sets }
//              回数で数える種目は reps、プランクのように秒数で数える種目は holdSec に入れる
//              （どちらも1セットあたり。使わないほうは null）
//   ランニング { kind: 'run', name, distanceKm, durationSec }
//   その他     { kind: 'other', name, durationSec }
// どれにも date（YYYY-MM-DD）と note（メモ）が付く。

import { fmtDuration, fmtNum, fmtPace, paceOf, toNumber } from './util.js';

export const KINDS = [
  ['strength', '筋トレ'],
  ['run', 'ランニング'],
  ['other', 'その他'],
];

// 筋トレの数え方。step は ＋／− の刻み、start は空のときに最初に入る、きりのよい値
export const COUNT_UNITS = {
  reps: { label: '回数', step: 1, start: 10 },
  sec: { label: '秒数', step: 5, start: 30 },
};

// その記録が、回数と秒数のどちらで数えたものか
export const unitOf = (w) => (w && w.holdSec != null ? 'sec' : 'reps');

// 種目名から、秒数で数えることの多い種目（姿勢を保つもの）かどうかの見当をつける。
// まだ記録したことのない種目で、最初に「秒数」を選んでおくためだけに使う（あとから手で切り替えられる）
const HOLD_NAME = /プランク|plank|キープ|ホールド|\bhold|空気(?:椅子|いす|イス)|ウォールシット|wall\s*sit|ぶら下が|デッドハング|dead\s*hang|\bl\s*-?\s*(?:シット|sit\b)|静止|アイソメ/i;
// 「プランクジャック」「プランクレッグレイズ」のように、動きをくり返す種目は回数で数える。
// 見当がはずれて秒数になると気づきにくいので、動きを表すことばが入っていれば回数にしておく
const MOVE_NAME = /ジャック|プッシュ|アップ|タッチ|タップ|ウォーク|ツイスト|ジャンプ|レイズ|リフト|ディップ|ローテーション|キック|スライド|クランチ|jack|push|walk|twist|jump|raise|lift|dip|rotation|tap|kick|slide|crunch/i;

export function looksTimed(name) {
  const s = String(name || '').normalize('NFKC');
  return HOLD_NAME.test(s) && !MOVE_NAME.test(s);
}

// 種目名を入れた（直した）ときに、数え方を何にするか。いまのままにするときは null を返す。
//   last     … 同じ種目名の前回の記録（なければ null）
//   picked   … この入力の中で、自分で選んだ数え方（'reps' か 'sec'。選んでいなければ空）
//   refilled … 数値の欄を、いまの種目名に合わせて入れ直したか（前回の内容を入れた・空に戻した）
// 基本は種目名に合わせる：前に記録した種目はそのときと同じ、はじめての種目は名前からの見当。
// 自分で選んだあとは変えない。ただし、前回の数値を入れたときだけは、その数値の数え方にそろえる
export function unitForName(name, { last = null, picked = '', refilled = false } = {}) {
  const byName = last ? unitOf(last) : looksTimed(name) ? 'sec' : 'reps';
  if (refilled) return last ? byName : picked || byName;
  return picked ? null : byName;
}

// ---------------------------------------------------------------- 保存する形にそろえる

const numOrNull = (v) => (typeof v === 'number' && isFinite(v) && v >= 0 ? v : null);
const intOrNull = (v) => (typeof v === 'number' && isFinite(v) && v >= 0 ? Math.round(v) : null);

// 種類ごとの項目だけを残し、数でないものは null にする。
// 筋トレは、秒数があればそちらを採って回数は空にする（1件の記録に、数え方は1つ）
export function cleanWorkout(d) {
  const base = { date: d.date, kind: d.kind, name: String(d.name || '').trim(), note: String(d.note || '').trim() };
  if (d.kind === 'strength') {
    const holdSec = intOrNull(d.holdSec) || null; // 0秒は「なし」
    return { ...base, weightKg: numOrNull(d.weightKg), reps: holdSec ? null : intOrNull(d.reps), holdSec, sets: intOrNull(d.sets) };
  }
  if (d.kind === 'run') {
    return { ...base, name: base.name || 'ランニング', distanceKm: numOrNull(d.distanceKm), durationSec: intOrNull(d.durationSec) };
  }
  return { ...base, kind: 'other', durationSec: intOrNull(d.durationSec) };
}

// ---------------------------------------------------------------- 入力欄から記録へ

// 入力欄の中身（文字のまま）から、記録の中身を作る。
// v: { name, weight, count, unit, sets, km, min, sec }（その種類で使う欄だけあればよい）
// 足りないところがあれば { error, field } を返す（field は、直してほしい欄の名前）
export function workoutFromInput(kind, v) {
  if (kind === 'strength') {
    const name = String(v.name || '').trim();
    if (!name) return { error: '種目を入力してください', field: 'name' };
    const unit = v.unit === 'sec' ? 'sec' : 'reps';
    const weightKg = toNumber(v.weight);
    const count = toNumber(v.count);
    const sets = toNumber(v.sets);
    if (!count && !weightKg) return { error: `${COUNT_UNITS[unit].label}を入力してください`, field: 'count' };
    return {
      data: {
        kind,
        name,
        weightKg: weightKg || null,
        reps: unit === 'reps' ? count || null : null,
        holdSec: unit === 'sec' ? count || null : null,
        sets: sets || (count ? 1 : null),
      },
    };
  }
  if (kind === 'run') {
    const km = toNumber(v.km);
    const sec = Math.round((toNumber(v.min) || 0) * 60 + (toNumber(v.sec) || 0));
    if (!km && !sec) return { error: '距離か時間を入力してください', field: 'km' };
    return { data: { kind, name: 'ランニング', distanceKm: km || null, durationSec: sec || null } };
  }
  const name = String(v.name || '').trim();
  if (!name) return { error: '種類を入力してください', field: 'name' };
  const min = toNumber(v.min);
  return { data: { kind: 'other', name, durationSec: min ? Math.round(min * 60) : null } };
}

// ---------------------------------------------------------------- 1行の見せ方

// 「40kg × 10回 × 3セット」「60秒 × 3セット」「5km・28分30秒・5:42/km」「15分」
export function workoutDetail(w) {
  if (w.kind === 'strength') {
    const parts = [];
    if (w.weightKg != null) parts.push(`${fmtNum(w.weightKg)}kg`);
    if (w.holdSec != null) parts.push(`${w.holdSec}秒`);
    else if (w.reps != null) parts.push(`${w.reps}回`);
    if (w.sets != null) parts.push(`${w.sets}セット`);
    return parts.join(' × ');
  }
  if (w.kind === 'run') {
    const parts = [];
    if (w.distanceKm != null) parts.push(`${fmtNum(w.distanceKm)}km`);
    if (w.durationSec) parts.push(fmtDuration(w.durationSec));
    const pace = paceOf(w.distanceKm, w.durationSec);
    if (pace) parts.push(`${fmtPace(pace)}/km`);
    return parts.join('・');
  }
  return w.durationSec ? fmtDuration(w.durationSec) : '';
}

// 前回の内容を呼び出すボタンに添える、短い書き方：「40kg 10×3」「60秒×3」
export function shortDetail(w) {
  if (w.kind !== 'strength') return workoutDetail(w);
  const parts = [];
  if (w.weightKg != null) parts.push(`${fmtNum(w.weightKg)}kg`);
  if (w.holdSec != null) parts.push(`${w.holdSec}秒×${w.sets || 1}`);
  else if (w.reps != null) parts.push(`${w.reps}×${w.sets || 1}`);
  return parts.join(' ');
}
