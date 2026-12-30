// 画面を使わない部分（運動の記録の中身、トレーナーに送る文章、集計、読書記録の読み取り、払う動きの判断）のテスト。
// Node がなくても、Mac に標準で入っている JavaScriptCore で動かせる:
//   /System/Library/Frameworks/JavaScriptCore.framework/Versions/Current/Helpers/jsc -m tests/run.js
// Node があるなら: node tests/run.js

import { cleanWorkout, looksTimed, shortDetail, unitForName, unitOf, workoutDetail, workoutFromInput } from '../js/exercise.js';
import { formatItem, formatReport } from '../js/format.js';
import { booksOn, buildIndex, cleanBook, diffLibrary, parseLibrary, peopleOf, readingDates, spanDays, yearLabel } from '../js/library.js';
import { axisOf, neighbor, resist, settleMs, shouldCommit, stepOf, velocityOf } from '../js/pager.js';
import { lastOf, minutesBetween, recentByName, streak } from '../js/stats.js';
import { addDays, endOfMonth, fmtClock, fmtDuration, fmtMinutes, fmtNum, fmtPace, startOfWeek, toNumber } from '../js/util.js';

const log = typeof print === 'function' ? print : console.log;
let pass = 0;
let fail = 0;

function eq(actual, expected, label) {
  const a = JSON.stringify(actual);
  const e = JSON.stringify(expected);
  if (a === e) pass++;
  else {
    fail++;
    log(`✗ ${label}\n    期待: ${e}\n    実際: ${a}`);
  }
}
// 指定したキーだけを比べる
function has(actual, expected, label) {
  const picked = {};
  for (const k of Object.keys(expected)) picked[k] = actual ? actual[k] : undefined;
  eq(picked, expected, label);
}

// ---------------------------------------------------------------- util
eq(fmtNum(40), '40', 'fmtNum 整数');
eq(fmtNum(42.5), '42.5', 'fmtNum 小数');
eq(fmtNum(0.1 + 0.2), '0.3', 'fmtNum 誤差');
eq(fmtDuration(1710), '28分30秒', 'fmtDuration 分秒');
eq(fmtDuration(900), '15分', 'fmtDuration 分');
eq(fmtDuration(3900), '1時間5分', 'fmtDuration 時間');
eq(fmtDuration(45), '45秒', 'fmtDuration 秒');
eq(fmtMinutes(45), '45分', 'fmtMinutes');
eq(fmtMinutes(135), '2時間15分', 'fmtMinutes 時間');
eq(fmtMinutes(120), '2時間', 'fmtMinutes ちょうど');
eq(fmtClock(581), '09:41', 'fmtClock');
eq(fmtClock(3900), '1:05:00', 'fmtClock 時間');
eq(fmtPace(1710 / 5), '5:42', 'fmtPace');
eq(toNumber('４２．５'), 42.5, 'toNumber 全角');
eq(toNumber(''), null, 'toNumber 空');
eq(toNumber('1,000'), 1000, 'toNumber 3桁区切りのコンマ');
eq(toNumber('42,5'), 42.5, 'toNumber 小数点がコンマ');
eq(toNumber('12,345'), 12345, 'toNumber 3桁区切り（5桁）');
// 「その他」の時間は分で入力する。秒単位の値が、入力欄を通しても変わらないこと
for (const sec of [20, 45, 50, 135, 599, 3661]) {
  eq(Math.round(toNumber(fmtNum(sec / 60)) * 60), sec, `分の入力欄を通しても ${sec}秒 のまま`);
}
eq(startOfWeek('2026-12-29', 1), '2026-12-28', '週の始まり 月曜');
eq(startOfWeek('2026-12-29', 0), '2026-12-27', '週の始まり 日曜');
eq(addDays('2026-12-31', 1), '2027-01-01', 'addDays 年またぎ');
eq(endOfMonth('2028-02-10'), '2028-02-29', 'endOfMonth うるう年');

// ---------------------------------------------------------------- 運動の記録の中身（回数で数える種目と、秒数で数える種目）
const squat = { kind: 'strength', name: 'スクワット', weightKg: 40, reps: 10, holdSec: null, sets: 3 };
const plank = { kind: 'strength', name: 'プランク', weightKg: null, reps: null, holdSec: 60, sets: 3 };
// 秒数の項目（holdSec）ができる前に保存された記録
const oldPushup = { kind: 'strength', name: '腕立て伏せ', weightKg: null, reps: 15, sets: 3 };
eq([unitOf(squat), unitOf(plank), unitOf(oldPushup), unitOf({}), unitOf(null)], ['reps', 'sec', 'reps', 'reps', 'reps'], '数え方 秒数の入っている記録だけ「秒数」');

// 1行の見せ方
eq(workoutDetail(squat), '40kg × 10回 × 3セット', '見せ方 筋トレ');
eq(workoutDetail(plank), '60秒 × 3セット', '見せ方 秒数で数える種目');
eq(workoutDetail({ ...plank, weightKg: 10, holdSec: 45, sets: 2 }), '10kg × 45秒 × 2セット', '見せ方 重りをつけて秒数');
eq(workoutDetail({ ...plank, holdSec: 90, sets: null }), '90秒', '見せ方 60秒をこえても秒のまま（入力したとおりに見せる）');
eq(workoutDetail(oldPushup), '15回 × 3セット', '見せ方 秒数の項目がない古い記録');
eq(workoutDetail({ kind: 'strength', name: 'ベンチプレス', weightKg: 60, reps: null, holdSec: null, sets: null }), '60kg', '見せ方 重さだけ');
eq(workoutDetail({ kind: 'run', name: 'ランニング', distanceKm: 5, durationSec: 1710 }), '5km・28分30秒・5:42/km', '見せ方 ランニング');
eq(workoutDetail({ kind: 'run', name: 'ランニング', distanceKm: null, durationSec: 1800 }), '30分', '見せ方 ランニング 時間だけ');
eq(workoutDetail({ kind: 'other', name: 'ストレッチ', durationSec: 900 }), '15分', '見せ方 その他');
eq(workoutDetail({ kind: 'other', name: 'ストレッチ', durationSec: null }), '', '見せ方 その他 時間なし');
eq(
  [shortDetail(squat), shortDetail(plank), shortDetail({ ...plank, weightKg: 10, sets: null }), shortDetail(oldPushup), shortDetail({ kind: 'run', name: 'ランニング', distanceKm: 5, durationSec: null })],
  ['40kg 10×3', '60秒×3', '10kg 60秒×1', '15×3', '5km'],
  '見せ方 前回の内容を呼び出すボタン用の短い形'
);

// 入力欄から記録へ
eq(workoutFromInput('strength', { name: ' プランク ', weight: '', count: '60', unit: 'sec', sets: '3' }), { data: { kind: 'strength', name: 'プランク', weightKg: null, reps: null, holdSec: 60, sets: 3 } }, '入力 秒数で数える種目');
eq(workoutFromInput('strength', { name: 'スクワット', weight: '42.5', count: '10', unit: 'reps', sets: '3' }), { data: { kind: 'strength', name: 'スクワット', weightKg: 42.5, reps: 10, holdSec: null, sets: 3 } }, '入力 回数で数える種目');
eq(workoutFromInput('strength', { name: 'プランク', weight: '１０', count: '４５', unit: 'sec', sets: '' }).data, { kind: 'strength', name: 'プランク', weightKg: 10, reps: null, holdSec: 45, sets: 1 }, '入力 セットを空にすると1セット。全角の数字も読む');
eq(workoutFromInput('strength', { name: 'スクワット', weight: '', count: '10', sets: '2' }).data, { kind: 'strength', name: 'スクワット', weightKg: null, reps: 10, holdSec: null, sets: 2 }, '入力 数え方の指定がなければ回数');
eq(workoutFromInput('strength', { name: 'ベンチプレス', weight: '60', count: '', unit: 'reps', sets: '' }).data, { kind: 'strength', name: 'ベンチプレス', weightKg: 60, reps: null, holdSec: null, sets: null }, '入力 重さだけでも記録できる');
eq(workoutFromInput('strength', { name: '  ', weight: '', count: '60', unit: 'sec', sets: '3' }), { error: '種目を入力してください', field: 'name' }, '入力 種目名がない');
eq(workoutFromInput('strength', { name: 'プランク', weight: '', count: '', unit: 'sec', sets: '3' }), { error: '秒数を入力してください', field: 'count' }, '入力 秒数がない');
eq(workoutFromInput('strength', { name: 'プランク', weight: '', count: '0', unit: 'sec', sets: '3' }), { error: '秒数を入力してください', field: 'count' }, '入力 0秒は受けつけない');
eq(workoutFromInput('strength', { name: 'スクワット', weight: '', count: '', unit: 'reps', sets: '3' }), { error: '回数を入力してください', field: 'count' }, '入力 回数がない');
eq(workoutFromInput('run', { km: '5', min: '28', sec: '30' }), { data: { kind: 'run', name: 'ランニング', distanceKm: 5, durationSec: 1710 } }, '入力 ランニング');
eq(workoutFromInput('run', { km: '', min: '30', sec: '' }).data, { kind: 'run', name: 'ランニング', distanceKm: null, durationSec: 1800 }, '入力 ランニング 時間だけ');
eq(workoutFromInput('run', { km: '', min: '', sec: '' }), { error: '距離か時間を入力してください', field: 'km' }, '入力 ランニング 何もない');
eq(workoutFromInput('other', { name: 'ストレッチ', min: '15' }), { data: { kind: 'other', name: 'ストレッチ', durationSec: 900 } }, '入力 その他');
eq(workoutFromInput('other', { name: 'ヨガ', min: '' }).data, { kind: 'other', name: 'ヨガ', durationSec: null }, '入力 その他 時間なし');
eq(workoutFromInput('other', { name: '', min: '15' }), { error: '種類を入力してください', field: 'name' }, '入力 その他 種類がない');

// 保存する形にそろえる（記録するときも、バックアップを読み込むときも、ここを通る）
const day = '2026-12-30';
eq(cleanWorkout({ date: day, kind: 'strength', name: ' プランク ', note: ' きつい ', weightKg: null, reps: null, holdSec: 60.4, sets: 3, extra: 'x' }), { date: day, kind: 'strength', name: 'プランク', note: 'きつい', weightKg: null, reps: null, holdSec: 60, sets: 3 }, 'そろえる 秒数（知らない項目は持たない）');
eq(cleanWorkout({ date: day, kind: 'strength', name: 'スクワット', weightKg: 40, reps: 10, sets: 3 }), { date: day, kind: 'strength', name: 'スクワット', note: '', weightKg: 40, reps: 10, holdSec: null, sets: 3 }, 'そろえる 秒数の項目がない古い記録は、回数の記録として読める');
has(cleanWorkout({ date: day, kind: 'strength', name: 'x', reps: 10, holdSec: 30, sets: 2 }), { reps: null, holdSec: 30, sets: 2 }, 'そろえる 回数と秒数の両方があれば秒数を採る');
has(cleanWorkout({ date: day, kind: 'strength', name: 'x', reps: 10, holdSec: 0, sets: 2 }), { reps: 10, holdSec: null }, 'そろえる 0秒は「なし」として回数を残す');
has(cleanWorkout({ date: day, kind: 'strength', name: 'x', reps: '10', holdSec: '60', sets: -1, weightKg: NaN }), { weightKg: null, reps: null, holdSec: null, sets: null }, 'そろえる 数でないもの・負の数は空にする');
eq(cleanWorkout({ date: day, kind: 'run', name: '', distanceKm: 5, durationSec: 1710.2, holdSec: 60 }), { date: day, kind: 'run', name: 'ランニング', note: '', distanceKm: 5, durationSec: 1710 }, 'そろえる ランニング（名前がなければ補い、関係のない項目は持たない）');
eq(cleanWorkout({ date: day, kind: 'other', name: 'ヨガ', durationSec: 1200, reps: 3 }), { date: day, kind: 'other', name: 'ヨガ', note: '', durationSec: 1200 }, 'そろえる その他');
// 入力 → そろえる → 見せる、と通しても同じ内容になる
eq(workoutDetail(cleanWorkout({ date: day, ...workoutFromInput('strength', { name: 'プランク', weight: '', count: '60', unit: 'sec', sets: '3' }).data })), '60秒 × 3セット', '通し 秒数');
eq(workoutDetail(cleanWorkout({ date: day, ...workoutFromInput('strength', { name: 'スクワット', weight: '40', count: '10', unit: 'reps', sets: '3' }).data })), '40kg × 10回 × 3セット', '通し 回数');

// 種目名から、秒数で数える種目かどうかの見当をつける（はじめての種目で、最初の数え方を選ぶため）
const timedNames = ['プランク', 'サイドプランク', 'ハイプランク', 'リバースプランク', 'plank', 'Side Plank', 'ウォールシット', '空気椅子', '空気いす', 'Lシット', 'Ｌシット', 'L-sit', 'ぶら下がり', 'デッドハング', '片足立ちキープ', 'ホロウボディホールド', '静止スクワット'];
eq(timedNames.filter((n) => !looksTimed(n)), [], '見当 姿勢を保つ種目は秒数');
const countedNames = ['スクワット', '腕立て伏せ', '懸垂', 'ベンチプレス', 'プランクジャック', 'プランクプッシュアップ', 'プランクアップダウン', 'ショルダータッチ プランク', 'プランクショルダータップ', 'プランクレッグレイズ', 'サイドプランクヒップリフト', 'サイドプランクヒップディップ', 'プランクローテーション', 'plank jacks', 'Plank Shoulder Taps', 'side plank hip dips', 'bell situp', 'threshold run', '', null, undefined];
eq(countedNames.filter((n) => looksTimed(n)), [], '見当 ふつうの種目と、動きをくり返すプランクは回数');

// 種目名を入れたときに、数え方（回数か秒数か）を何にするか
const lastHold = { kind: 'strength', name: 'プランク', holdSec: 60, sets: 3 };
const lastReps = { kind: 'strength', name: 'スクワット', weightKg: 40, reps: 10, sets: 3 };
// 数値が空のところへ種目名を入れた（前回の内容が入る・入らない）
eq(unitForName('プランク', { last: lastHold, refilled: true }), 'sec', '数え方 前に秒数で記録した種目は秒数');
eq(unitForName('スクワット', { last: lastReps, refilled: true }), 'reps', '数え方 前に回数で記録した種目は回数');
eq(unitForName('サイドプランク', { refilled: true }), 'sec', '数え方 はじめての種目は名前から（プランクなら秒数）');
eq(unitForName('懸垂', { refilled: true }), 'reps', '数え方 はじめての種目は名前から（ふつうは回数）');
eq(unitForName('', { refilled: true }), 'reps', '数え方 種目名を消したら回数に戻す');
eq(unitForName('プランク'), 'sec', '数え方 何も渡さなくても名前から決まる');
// 前回の記録が、名前からの見当とちがう数え方なら、前回の記録に合わせる
eq(unitForName('プランク', { last: { ...lastReps, name: 'プランク' }, refilled: true }), 'reps', '数え方 「プランク」でも前に回数で記録していれば回数');
eq(unitForName('スクワット', { last: { ...lastHold, name: 'スクワット' }, refilled: true }), 'sec', '数え方 「スクワット」でも前に秒数で記録していれば秒数');
// 数値を先に入れてから種目名を入れた（数値はそのまま）：数え方は種目名に合わせる
eq(unitForName('サイドプランク', { refilled: false }), 'sec', '数え方 数値が先でも、名前がプランクなら秒数');
eq(unitForName('プランク', { last: lastHold, refilled: false }), 'sec', '数え方 数値が先でも、前に秒数で記録した種目は秒数');
eq(unitForName('スクワット', { last: lastReps, refilled: false }), 'reps', '数え方 数値が先でも、前に回数で記録した種目は回数');
eq(unitForName('プランクジャック', { refilled: false }), 'reps', '数え方 数値が先でも、動きをくり返す種目は回数');
// 自分で選んだあとは、種目名では変えない
eq(unitForName('懸垂', { picked: 'sec', refilled: true }), 'sec', '数え方 自分で秒数を選んだら、名前が回数向きでも秒数のまま');
eq(unitForName('プランク', { picked: 'reps', refilled: true }), 'reps', '数え方 自分で回数を選んだら、プランクでも回数のまま');
eq(unitForName('プランク', { picked: 'reps', refilled: false }), null, '数え方 自分で選んだあとに種目名を直しても変えない');
eq(unitForName('スクワット', { last: lastReps, picked: 'sec', refilled: false }), null, '数え方 記録の編集で種目名を直しても変えない（前回の記録があっても）');
// ただし、前回の数値を入れたときは、その数値の数え方にそろえる（60 が「60回」にならないように）
eq(unitForName('プランク', { last: lastHold, picked: 'reps', refilled: true }), 'sec', '数え方 前回の数値を入れたら、選んでいた数え方よりその数値の数え方');
eq(unitForName('スクワット', { last: lastReps, picked: 'sec', refilled: true }), 'reps', '数え方 前回の数値（回数）を入れたら回数');

// ---------------------------------------------------------------- 書き出し
eq(formatItem({ kind: 'strength', name: 'スクワット', weightKg: 40, reps: 10, sets: 3 }), 'スクワット 40kg 10回 x 3', 'formatItem 筋トレ');
eq(formatItem({ kind: 'strength', name: '腕立て伏せ', weightKg: null, reps: 15, sets: 3 }), '腕立て伏せ 15回 x 3', 'formatItem 自重');
eq(formatItem({ kind: 'run', name: 'ランニング', distanceKm: 5, durationSec: 1710 }), 'ランニング 5km 28分30秒', 'formatItem ラン');
eq(formatItem({ kind: 'other', name: 'ストレッチ', durationSec: 900 }), 'ストレッチ 15分', 'formatItem その他');
eq(formatItem(plank), 'プランク 60秒 x 3', 'formatItem 秒数で数える種目');
eq(formatItem({ ...plank, weightKg: 10, holdSec: 90, sets: 2 }), 'プランク 10kg 90秒 x 2', 'formatItem 重りをつけて秒数');
eq(formatItem({ kind: 'other', name: 'ヨガ', durationSec: null }), 'ヨガ', 'formatItem 時間なし');

const workouts = [
  { id: 'a', date: '2026-12-23', kind: 'strength', name: 'スクワット', weightKg: 40, reps: 10, sets: 3, note: '' },
  { id: 'b', date: '2026-12-25', kind: 'run', name: 'ランニング', distanceKm: 5, durationSec: 1710, note: '' },
  { id: 'c', date: '2026-12-25', kind: 'other', name: 'ストレッチ', durationSec: 900, note: '' },
  { id: 'd', date: '2026-12-28', kind: 'strength', name: 'スクワット', weightKg: 42.5, reps: 10, sets: 3, note: '' },
  { id: 'e', date: '2026-12-28', kind: 'strength', name: '腕立て伏せ', weightKg: null, reps: 15, sets: 3, note: '' },
  { id: 'f', date: '2026-12-28', kind: 'strength', name: 'プランク', weightKg: null, reps: null, holdSec: 60, sets: 3, note: '最後がきつい' },
];
const meditations = [
  { id: 'm1', date: '2026-12-25', minutes: 15, note: '呼吸に集中できた' },
  { id: 'm2', date: '2026-12-27', minutes: 10, note: '' },
  { id: 'm3', date: '2026-12-28', minutes: 10, note: '' },
  { id: 'm4', date: '2026-12-29', minutes: 5, note: '' },
];
const report = formatReport({ from: '2026-12-23', to: '2026-12-29', workouts, meditations });
eq(
  report,
  `【運動と瞑想の記録】2026-12-23〜2026-12-29（7日間）

日付: 2026-12-23（水）
- スクワット 40kg 10回 x 3

日付: 2026-12-24（木）
- 記録なし

日付: 2026-12-25（金）
- ランニング 5km 28分30秒（ペース 5:42/km）
- ストレッチ 15分
- 瞑想 15分（呼吸に集中できた）

日付: 2026-12-26（土）
- 記録なし

日付: 2026-12-27（日）
- 瞑想 10分

日付: 2026-12-28（月）
- スクワット 42.5kg 10回 x 3
- 腕立て伏せ 15回 x 3
- プランク 60秒 x 3（最後がきつい）
- 瞑想 10分

日付: 2026-12-29（火）
- 瞑想 5分

合計: 運動 3日 / ランニング 5km / 瞑想 4日・40分`,
  '送る文章の全体'
);

// ---------------------------------------------------------------- 集計
eq(streak(new Set(['2026-12-27', '2026-12-28', '2026-12-29']), '2026-12-29'), { current: 3, longest: 3 }, '連続 今日まで');
eq(streak(new Set(['2026-12-27', '2026-12-28']), '2026-12-29'), { current: 2, longest: 2 }, '連続 今日はまだ');
eq(streak(new Set(['2026-12-20', '2026-12-21', '2026-12-22', '2026-12-27']), '2026-12-29'), { current: 0, longest: 3 }, '連続 途切れた');
eq(streak(new Set(), '2026-12-29'), { current: 0, longest: 0 }, '連続 記録なし');
eq(minutesBetween(meditations, '2026-12-28', '2027-01-03'), 15, '今週の合計');
eq(minutesBetween(meditations, '2026-12-01', '2026-12-31'), 40, '今月の合計');

eq(recentByName(workouts, 'strength').map((w) => w.id), ['f', 'e', 'd'], '前回の内容（種目ごと、新しい順）');
eq(recentByName(workouts, 'strength').map(shortDetail), ['60秒×3', '15×3', '42.5kg 10×3'], '前回の内容 呼び出すボタンの文字');
eq(lastOf(workouts, 'strength', 'スクワット').id, 'd', '前回のスクワット');
eq([lastOf(workouts, 'strength', 'ぷらんく'), unitOf(lastOf(workouts, 'strength', ' プランク'))], [null, 'sec'], '前回のプランク（名前の空白は気にしない。秒数の種目として戻る）');
eq(lastOf(workouts, 'run').id, 'b', '前回のランニング');

// ---------------------------------------------------------------- 読書記録アプリから取り込む本
// （ここの本と感想は、テスト用に作った架空のもの）
const throws = (fn) => {
  try {
    fn();
    return null;
  } catch (e) {
    return e.message;
  }
};

has(cleanBook({ id: ' b1 ', title: '  青い駅の\n朝 ', author: '山田 花子', format: '紙の本', start: '2026-12-01', end: '2026-12-05', review: '\r\nよかった。\r\n二行目。\n\n', createdAt: 5 }), { id: 'b1', title: '青い駅の 朝', author: '山田 花子', translator: '', format: 'paper', start: '2026-12-01', end: '2026-12-05', review: 'よかった。\n二行目。', createdAt: 5, updatedAt: 0 }, '本 形をそろえる');
has(cleanBook({ title: 'x', format: 'ebook', start: '2026/12/01', end: '2026-13-40' }, 4), { id: 'row-5', format: 'ebook', start: '', end: '' }, '本 日付でないものは空にする');
has(cleanBook({ title: 'x', format: 'audio', createdAt: '2026-12-01T00:00:00.000Z' }), { format: '', createdAt: Date.parse('2026-12-01T00:00:00.000Z') }, '本 知らない形式は空、文字の日時は数値に');
has(cleanBook({ author: '山田 花子' }), { title: '無題', kind: '' }, '本 題名がなければ「無題」');
has(cleanBook({ title: 'x', kind: ' 小説\n', shelf: 'A-3' }), { kind: '小説', shelf: undefined }, '本 種類は受け取り、知らない項目は持たない');
has(cleanBook({ title: '　新版・青い駅　朝の巻  ', author: '山田　花子' }), { title: '新版・青い駅　朝の巻', author: '山田　花子' }, '本 題名の中の全角の空白はそのまま');
eq(cleanBook({}), null, '本 中身がなければ読まない');
eq(cleanBook('青い駅の朝'), null, '本 文字だけは読まない');
eq(cleanBook([1, 2]), null, '本 配列は読まない');

// 「日記アプリへ渡す」でコピーされる形
const handoff = {
  app: 'book-record',
  v: 1,
  exportedAt: '2026-12-30T01:02:03.000Z',
  books: [
    { id: 'b3', title: '夜の図書室', author: '佐藤 一', translator: '', edition: '', format: 'ebook', start: '2026-12-20', end: '', review: '', createdAt: 30, updatedAt: 30 },
    { id: 'b1', title: '青い駅の朝', author: '山田 花子', translator: '', edition: '2', format: 'paper', start: '2026-12-01', end: '2026-12-05', review: '静かでよかった。\nまた読みたい。', createdAt: 10, updatedAt: 11 },
    { id: 'b2', title: '海辺の手紙', author: 'A. Example', translator: '鈴木 次郎', edition: '', format: '', start: '', end: '2026-12-05', review: '', createdAt: 20, updatedAt: 20 },
    { id: 'b4', title: '同じ日に読んだ本', author: '', translator: '', edition: '', format: '', start: '2026-12-28', end: '2026-12-28', review: '', createdAt: 40, updatedAt: 40 },
    { id: 'b5', title: '去年の本', author: '', translator: '', edition: '', format: '', start: '2025-12-30', end: '2026-01-02', review: '', createdAt: 5, updatedAt: 5 },
    { id: 'b6', title: 'まだ読んでいない本', author: '', translator: '', edition: '', format: '', start: '', end: '', review: '', createdAt: 50, updatedAt: 50 },
    { id: 'b7', title: '日付があべこべの本', author: '', translator: '', edition: '', format: '', start: '2026-12-10', end: '2026-12-08', review: '', createdAt: 60, updatedAt: 60 },
  ],
};
const parsed = parseLibrary(JSON.stringify(handoff));
eq([parsed.source, parsed.exportedAt, parsed.books.length], ['json', '2026-12-30T01:02:03.000Z', 7], '取り込み JSON');
eq(parsed.books.map((b) => b.id), ['b3', 'b1', 'b2', 'b4', 'b5', 'b6', 'b7'], '取り込み JSON 本の id はそのまま');
eq(parseLibrary(`コピーした内容：\n${JSON.stringify(handoff)}\n以上`).books.length, 7, '取り込み JSON 前後によけいな文字');
eq(parseLibrary(JSON.stringify(handoff.books)).books.length, 7, '取り込み JSON 本の配列だけ');
eq(parseLibrary(JSON.stringify({ books: [handoff.books[0], handoff.books[0], {}, null] })).books.length, 1, '取り込み JSON 同じ id と空の行は1冊に');
eq(throws(() => parseLibrary('')), '中身が空です', '取り込み 空');
eq(throws(() => parseLibrary('  \n ')), '中身が空です', '取り込み 空白だけ');
eq(throws(() => parseLibrary('こんにちは')), '読書記録アプリのデータではないようです', '取り込み 関係のない文章');
eq(throws(() => parseLibrary('日付: 2027-01-04\n- スクワット 40kg 10回 x 3')), '読書記録アプリのデータではないようです', '取り込み 運動のメニュー');
eq(throws(() => parseLibrary('{"books":[]}')), '本が1冊も入っていませんでした', '取り込み 0冊');
eq(throws(() => parseLibrary('{"books": [')), '読書記録アプリのデータではないようです', '取り込み 途中で切れた JSON');
eq(throws(() => parseLibrary(JSON.stringify({ app: 'nikki', schemaVersion: 1, books: [] }))), 'これは日記アプリのバックアップです。設定の「JSON を読み込む」から読み込んでください', '取り込み 日記アプリのバックアップ');

// 「CSVで書き出す」のファイル（BOM つき、行の区切りは CRLF、すべての欄が "…" で囲まれている）
const q = (v) => `"${String(v).replace(/"/g, '""')}"`;
const csvText =
  '\uFEFF' +
  [
    ['タイトル', '著者', '訳者', '版', '形式', '読み始め', '読み終わり', '感想'],
    ['夜の図書室', '佐藤 一', '', '', '電子書籍', '2026-12-20', '', ''],
    ['海辺の手紙', 'A. Example', '鈴木 次郎', '', '', '', '2026-12-05', '「手紙」の話, そして海。'],
    ['青い駅の朝', '山田 花子', '', '2', '紙の本', '2026-12-01', '2026-12-05', '静かでよかった。\r\nまた読みたい。'],
    ['青い駅の朝', '山田 花子', '', '2', '紙の本', '2026-12-01', '2026-12-05', ''],
  ]
    .map((r) => r.map(q).join(','))
    .join('\r\n');
const fromCsv = parseLibrary(csvText);
eq([fromCsv.source, fromCsv.exportedAt, fromCsv.books.length], ['csv', null, 4], '取り込み CSV');
has(fromCsv.books[0], { title: '夜の図書室', author: '佐藤 一', format: 'ebook', start: '2026-12-20', end: '', createdAt: 4 }, '取り込み CSV 1行目');
has(fromCsv.books[1], { title: '海辺の手紙', translator: '鈴木 次郎', format: '', review: '「手紙」の話, そして海。', createdAt: 3 }, '取り込み CSV コンマとかぎかっこ');
has(fromCsv.books[2], { edition: '2', format: 'paper', review: '静かでよかった。\nまた読みたい。', createdAt: 2 }, '取り込み CSV 改行のある感想');
eq(fromCsv.books[3].id, `${fromCsv.books[2].id}-2`, '取り込み CSV 同じ内容の行は別の本');
eq(parseLibrary(csvText).books.map((b) => b.id), fromCsv.books.map((b) => b.id), '取り込み CSV 読み直しても id は同じ');
eq(parseLibrary('タイトル,著者,読み終わり\nあ "い" う,か,2026-12-05\n\n').books.map((b) => [b.title, b.author, b.end]), [['あ "い" う', 'か', '2026-12-05']], '取り込み CSV 囲みのない欄と空行');
eq(throws(() => parseLibrary('名前,値\nあ,1')), '読書記録アプリのデータではないようです', '取り込み 別の CSV');
// 読書記録アプリに「種類」の列が増えた CSV（列の順番が変わっても、見出しの名前で読む）
has(parseLibrary('"タイトル","著者","訳者","種類","版","形式","読み始め","読み終わり","感想"\r\n"青い駅の朝","山田 花子","","小説","2","紙の本","2026-12-01","2026-12-05","よかった"').books[0], { title: '青い駅の朝', kind: '小説', edition: '2', format: 'paper', start: '2026-12-01', end: '2026-12-05', review: 'よかった' }, '取り込み CSV 種類の列');
has(parseLibrary('読み終わり,メモ,タイトル\n2026-12-05,あ,青い駅の朝').books[0], { title: '青い駅の朝', end: '2026-12-05', kind: '' }, '取り込み CSV 列の順番が違い、知らない列がある');
eq(throws(() => parseLibrary(q('タイトル') + ',' + q('読み終わり'))), '本が1冊も入っていませんでした', '取り込み 見出しだけの CSV');

// 日ごとに引く
const idx = buildIndex(parsed.books);
const titles = (r) => ({ finished: r.finished.map((b) => b.id), started: r.started.map((b) => b.id), reading: r.reading.map((b) => b.id) });
eq(titles(booksOn(idx, '2026-12-05', '2026-12-30')), { finished: ['b1', 'b2'], started: [], reading: [] }, 'その日の本 読み終えた日（登録した順）');
eq(titles(booksOn(idx, '2026-12-01', '2026-12-30')), { finished: [], started: ['b1'], reading: [] }, 'その日の本 読み始めた日');
eq(titles(booksOn(idx, '2026-12-03', '2026-12-30')), { finished: [], started: [], reading: ['b1'] }, 'その日の本 読んでいる途中');
eq(titles(booksOn(idx, '2026-12-06', '2026-12-30')), { finished: [], started: [], reading: [] }, 'その日の本 読み終えた次の日');
eq(titles(booksOn(idx, '2026-12-28', '2026-12-30')), { finished: ['b4'], started: [], reading: ['b3'] }, 'その日の本 始めた日に読み終えた本は「読了」だけ');
eq(titles(booksOn(idx, '2026-12-30', '2026-12-30')), { finished: [], started: [], reading: ['b3'] }, 'その日の本 読みかけは今日まで');
eq(titles(booksOn(idx, '2026-12-31', '2026-12-30')), { finished: [], started: [], reading: [] }, 'その日の本 読みかけは明日には出さない');
eq(titles(booksOn(idx, '2026-12-09', '2026-12-30')), { finished: [], started: [], reading: [] }, 'その日の本 日付があべこべの本は途中に出さない');
eq(titles(booksOn(idx, '2026-12-08', '2026-12-30')), { finished: ['b7'], started: [], reading: [] }, 'その日の本 日付があべこべでも読み終えた日には出す');
eq(titles(booksOn(idx, '2026-01-01', '2026-12-30')), { finished: [], started: [], reading: ['b5'] }, 'その日の本 年をまたぐ');
eq([...readingDates(idx)].sort(), ['2025-12-30', '2026-01-02', '2026-12-01', '2026-12-05', '2026-12-08', '2026-12-20', '2026-12-28'], 'カレンダーの読書の日（読み始めた日と読み終えた日）');
eq([...readingDates(buildIndex([]))], [], 'カレンダーの読書の日 本がないとき');
const book = (id) => parsed.books.find((b) => b.id === id);
eq(['b5', 'b1', 'b2', 'b7', 'b4', 'b3', 'b6'].map((id) => yearLabel(idx, book(id))), ['2026年の1冊目', '2026年の2冊目', '2026年の3冊目', '2026年の4冊目', '2026年の5冊目', '', ''], 'その年の何冊目か');
eq(yearLabel(buildIndex([...parsed.books, { ...book('b5'), id: 'b0', end: '2025-12-31' }]), book('b5')), '2026年の1冊目', '何冊目かは年ごとに数える');
eq([peopleOf(book('b1')), peopleOf(book('b2')), peopleOf(book('b4')), peopleOf({ author: '', translator: '鈴木 次郎' })], ['山田 花子', 'A. Example / 鈴木 次郎 訳', '', '鈴木 次郎 訳'], '著者と訳者');
eq([spanDays(book('b1')), spanDays(book('b4')), spanDays(book('b5')), spanDays(book('b2')), spanDays(book('b3')), spanDays(book('b7'))], [5, 1, 4, null, null, null], '読むのにかかった日数');

// 取り込みの前後の違い
eq(diffLibrary([], parsed.books), { added: 7, changed: 0, removed: 0, total: 7 }, '違い はじめて');
eq(diffLibrary(parsed.books, parseLibrary(JSON.stringify(handoff)).books), { added: 0, changed: 0, removed: 0, total: 7 }, '違い 同じ内容');
const later = handoff.books
  .filter((b) => b.id !== 'b6')
  .map((b) => (b.id === 'b3' ? { ...b, end: '2026-12-30', review: '読み終えた。', updatedAt: 99 } : b))
  .concat({ id: 'b8', title: '新しい本', start: '2026-12-30' });
eq(diffLibrary(parsed.books, parseLibrary(JSON.stringify({ books: later })).books), { added: 1, changed: 1, removed: 1, total: 7 }, '違い 追加・変更・削除');
eq(diffLibrary(parsed.books, parsed.books.map((b) => ({ ...b, updatedAt: b.updatedAt + 1 }))), { added: 0, changed: 0, removed: 0, total: 7 }, '違い 中身が同じなら変更に数えない');
eq(diffLibrary(parsed.books, parsed.books.map((b) => (b.id === 'b1' ? { ...b, kind: '小説' } : b))), { added: 0, changed: 1, removed: 0, total: 7 }, '違い 種類が変わった');
eq(diffLibrary(parsed.books.map(({ kind, ...b }) => b), parsed.books), { added: 0, changed: 0, removed: 0, total: 7 }, '違い 種類の項目がない古い写しと、空の種類は同じ');

// ---------------------------------------------------------------- 画面の切り替え（左右に払う動き）
// 縦に送るのか、横に払うのか
eq([axisOf(0, 0), axisOf(3, 2), axisOf(9, 9), axisOf(-9, 0)], [null, null, null, null], '払う向き 少ししか動いていないうちは決めない');
eq([axisOf(-12, 3), axisOf(30, -10), axisOf(12, 0), axisOf(-80, 40)], ['x', 'x', 'x', 'x'], '払う向き 横');
eq([axisOf(3, 12), axisOf(-12, 12), axisOf(14, 11), axisOf(8, -40), axisOf(0, 10)], ['y', 'y', 'y', 'y', 'y'], '払う向き 縦（ななめは縦として扱い、ページの送りをじゃましない）');
eq([stepOf(-20), stepOf(20)], [1, -1], '左へ払うと次の画面、右へ払うと前の画面');
eq([neighbor(0, 1, 4), neighbor(1, 1, 4), neighbor(2, -1, 4), neighbor(3, -1, 4)], [1, 2, 1, 2], 'となりの画面');
eq([neighbor(0, -1, 4), neighbor(3, 1, 4), neighbor(-1, 1, 4)], [-1, -1, -1], '端の先には回りこまない');

// 指を離したとき、切り替えるかどうか
eq(shouldCommit({ distance: 120, width: 375, velocity: 0 }), true, '切り替え 幅の3割をこえて動かした');
eq(shouldCommit({ distance: 100, width: 375, velocity: 0.05 }), false, '切り替え 3割に届かず、ゆっくりなら戻す');
eq(shouldCommit({ distance: 40, width: 375, velocity: 0.6 }), true, '切り替え すばやく払えば短くてもよい');
eq(shouldCommit({ distance: 12, width: 375, velocity: 0.9 }), false, '切り替え すばやくても、ほとんど動いていなければ戻す');
eq(shouldCommit({ distance: 200, width: 375, velocity: -0.5 }), false, '切り替え 大きく動かしても、払い戻したら戻す');
eq(shouldCommit({ distance: 200, width: 375, velocity: -0.1 }), true, '切り替え 離すときに少し戻った程度なら切り替える');
eq(shouldCommit({ distance: 120, width: 375 }), true, '切り替え 速さがわからなくても距離で決まる');
eq([shouldCommit({ distance: 0, width: 375, velocity: 2 }), shouldCommit({ distance: -50, width: 375, velocity: 2 }), shouldCommit({ distance: 100, width: 0, velocity: 2 }), shouldCommit({ distance: NaN, width: 375, velocity: 2 })], [false, false, false, false], '切り替え おかしな値では切り替えない');

// 端の画面で先へ払ったときの手ごたえ：少しだけついてきて、どれだけ引いても限度をこえない
{
  const pulled = [10, 50, 150, 400, 4000].map((d) => resist(d));
  eq(pulled.every((v, i) => v > 0 && v < 56 && v < [10, 50, 150, 400, 4000][i] && (i === 0 || v > pulled[i - 1])), true, '端の手ごたえ 引くほど増えるが、指より小さく、限度もこえない');
  eq([resist(0), resist(-150) === -resist(150), resist(300, 20) < 20], [0, true, true], '端の手ごたえ 向きと限度');
}

// すべり終わるまでの時間は、残りの距離に合わせる
eq([settleMs(0, 375), settleMs(375, 375), settleMs(187.5, 375), settleMs(9999, 375), settleMs(100, 0)], [150, 300, 225, 300, 300], 'すべる時間');

// 離す直前の速さ（px/ミリ秒）
eq(velocityOf([{ t: 0, x: 300 }, { t: 50, x: 250 }, { t: 100, x: 200 }]), -1, '速さ 左へ払う');
eq(velocityOf([{ t: 0, x: 0 }, { t: 16, x: 8 }, { t: 32, x: 16 }]), 0.5, '速さ 右へ払う');
eq(velocityOf([{ t: 0, x: 0 }, { t: 300, x: -200 }, { t: 320, x: -200 }, { t: 340, x: -200 }]), 0, '速さ 止めてから離したら0（その前の動きは数えない）');
eq(velocityOf([{ t: 0, x: 0 }, { t: 400, x: -100 }, { t: 450, x: -150 }]), -1, '速さ 直近の動きだけを見る');
eq([velocityOf([]), velocityOf(null), velocityOf([{ t: 0, x: 0 }]), velocityOf([{ t: 5, x: 0 }, { t: 5, x: 30 }])], [0, 0, 0, 0], '速さ 測れないときは0');

log(`\n${pass} 件成功、${fail} 件失敗`);
if (fail && typeof process !== 'undefined') process.exitCode = 1;
