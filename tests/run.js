// 画面を使わない部分（運動の記録の中身、トレーナーとやり取りする文章の読み書き、集計、読書記録の読み取り、払う動きの判断）のテスト。
// Node がなくても、Mac に標準で入っている JavaScriptCore で動かせる:
//   /System/Library/Frameworks/JavaScriptCore.framework/Versions/Current/Helpers/jsc -m tests/run.js
// Node があるなら: node tests/run.js

import { cleanWorkout, looksTimed, shortDetail, unitForName, unitOf, workoutDetail, workoutFromInput } from '../js/exercise.js';
import { formatItem, formatReport, parseItem, parseMenu } from '../js/format.js';
import { MENU_EXAMPLE, TRAINER_GUIDE } from '../js/texts.js';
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

// ---------------------------------------------------------------- 1行の読み取り
has(parseItem('スクワット 40kg 10回 x 3'), { kind: 'strength', name: 'スクワット', weightKg: 40, reps: 10, sets: 3 }, '筋トレ 基本形');
has(parseItem('スクワット　４０ｋｇ　１０回　ｘ　３'), { kind: 'strength', name: 'スクワット', weightKg: 40, reps: 10, sets: 3 }, '筋トレ 全角');
has(parseItem('スクワット：40kg × 10回 × 3セット'), { kind: 'strength', name: 'スクワット', weightKg: 40, reps: 10, sets: 3 }, '筋トレ ×とセット');
has(parseItem('ベンチプレス 42.5kg 8回 3セット'), { kind: 'strength', name: 'ベンチプレス', weightKg: 42.5, reps: 8, sets: 3 }, '筋トレ 小数とセット表記');
has(parseItem('腕立て伏せ 15回 x 3'), { kind: 'strength', name: '腕立て伏せ', weightKg: null, reps: 15, sets: 3 }, '筋トレ 自重');
has(parseItem('懸垂 自重 5回 x 3'), { kind: 'strength', name: '懸垂', weightKg: null, reps: 5, sets: 3 }, '筋トレ 自重と明記');
has(parseItem('腹筋ローラー 10回'), { kind: 'strength', name: '腹筋ローラー', reps: 10, sets: 1 }, '筋トレ セット省略');
has(parseItem('デッドリフト 60kg 5x5'), { kind: 'strength', name: 'デッドリフト', weightKg: 60, reps: 5, sets: 5 }, '筋トレ 5x5');
has(parseItem('TRXロウ 10回 x 3'), { kind: 'strength', name: 'TRXロウ', reps: 10, sets: 3 }, '筋トレ 名前にx');
has(parseItem('ダンベルカール 5キロ 10回 x 3'), { kind: 'strength', name: 'ダンベルカール', weightKg: 5 }, '筋トレ キロ=kg');
has(parseItem('スクワット 40kg 10回 x 3（ゆっくり下ろす）'), { kind: 'strength', name: 'スクワット', sets: 3, note: 'ゆっくり下ろす' }, '筋トレ 補足');
has(parseItem('ベンチプレス 30kg 8〜10回 x 3'), { kind: 'strength', name: 'ベンチプレス', weightKg: 30, reps: 8, sets: 3, note: '8〜10回' }, '筋トレ 回数の幅');
has(parseItem('ランジ 左右各10回 x 3'), { kind: 'strength', name: 'ランジ', reps: 10, sets: 3, note: '左右各' }, '筋トレ 左右各');
has(parseItem('スクワット 40kg 10回 x 3 休憩60秒'), { kind: 'strength', name: 'スクワット', weightKg: 40, reps: 10, sets: 3 }, '筋トレ 休憩は数値に含めない');

has(parseItem('ランニング 5km'), { kind: 'run', name: 'ランニング', distanceKm: 5, durationSec: null }, 'ランニング 距離のみ');
has(parseItem('ランニング 5km 28分30秒'), { kind: 'run', distanceKm: 5, durationSec: 1710 }, 'ランニング 距離と時間');
has(parseItem('ランニング 5km 28分30秒（ペース 5:42/km）'), { kind: 'run', distanceKm: 5, durationSec: 1710, note: 'ペース 5:42/km' }, 'ランニング ペースは補足');
has(parseItem('ランニング 5km 28:30'), { kind: 'run', distanceKm: 5, durationSec: 1710 }, 'ランニング 時刻表記');
has(parseItem('ジョギング 3.5キロ 25分'), { kind: 'run', name: 'ジョギング', distanceKm: 3.5, durationSec: 1500 }, 'ランニング キロ=km');
has(parseItem('ランニング 30分'), { kind: 'run', distanceKm: null, durationSec: 1800 }, 'ランニング 時間のみ');
has(parseItem('インターバル走 400m x 5'), { kind: 'run', name: 'インターバル走', distanceKm: 2, detail: '0.4km x 5' }, 'ランニング インターバル');
has(parseItem('ランジ 10回 x 3'), { kind: 'strength', name: 'ランジ' }, 'ランジはランニングではない');

has(parseItem('ストレッチ 15分'), { kind: 'other', name: 'ストレッチ', durationSec: 900 }, 'その他 基本形');
has(parseItem('ヨガ 1時間'), { kind: 'other', name: 'ヨガ', durationSec: 3600 }, 'その他 時間');
has(parseItem('ストレッチ 5分 x 2'), { kind: 'other', name: 'ストレッチ', durationSec: 600, detail: '5分 x 2' }, 'その他 分×セットは合計の時間');
has(parseItem('ストレッチ 30秒'), { kind: 'other', name: 'ストレッチ', durationSec: 30 }, 'その他 秒だけ（セット数なし）');
has(parseItem('ウォーキング 3km 40分'), { kind: 'other', name: 'ウォーキング', durationSec: 2400, detail: '3km' }, 'その他 距離つき');
has(parseItem('ストレッチ（下半身中心）10分'), { kind: 'other', name: 'ストレッチ', durationSec: 600, note: '下半身中心' }, 'その他 途中の補足');

// 姿勢を保つ種目は、筋トレとして「1セットあたりの秒数 x セット数」で読む（アプリが書き出す形と同じ）
has(parseItem('プランク 60秒 x 3'), { kind: 'strength', name: 'プランク', weightKg: null, reps: null, holdSec: 60, sets: 3 }, '秒数の種目 基本形');
has(parseItem('プランク　６０秒　ｘ　３'), { kind: 'strength', name: 'プランク', holdSec: 60, sets: 3 }, '秒数の種目 全角');
has(parseItem('プランク 1分30秒'), { kind: 'strength', name: 'プランク', holdSec: 90, sets: 1 }, '秒数の種目 分で書いてあっても秒数に直す・セット省略');
has(parseItem('プランク 3 x 60秒'), { kind: 'strength', name: 'プランク', holdSec: 60, sets: 3 }, '秒数の種目 セット数が先');
has(parseItem('プランク 60秒 3セット'), { kind: 'strength', name: 'プランク', holdSec: 60, sets: 3 }, '秒数の種目 セット表記');
has(parseItem('プランク 10kg 90秒 x 2'), { kind: 'strength', name: 'プランク', weightKg: 10, holdSec: 90, sets: 2 }, '秒数の種目 重りつき');
has(parseItem('空気椅子 1分 x 2'), { kind: 'strength', name: '空気椅子', holdSec: 60, sets: 2 }, '秒数の種目 名前から見当をつける');
has(parseItem('サイドブリッジ 30秒 x 2'), { kind: 'strength', name: 'サイドブリッジ', holdSec: 30, sets: 2 }, '秒数の種目 秒とセット数があれば名前を問わない');
has(parseItem('ファーマーズキャリー 20kg 30秒 x 3'), { kind: 'strength', name: 'ファーマーズキャリー', weightKg: 20, reps: null, holdSec: 30, sets: 3 }, '秒数の種目 重りを持って保つ');
has(parseItem('プランクジャック 20回 x 3'), { kind: 'strength', name: 'プランクジャック', reps: 20, holdSec: null, sets: 3 }, '回数で書いてあれば回数');
has(parseItem('スクワット 40kg 10回 x 3'), { holdSec: null }, '回数の種目に秒数は入らない');

has(parseItem('瞑想 10分'), { kind: 'meditation', minutes: 10 }, '瞑想 基本形');
has(parseItem('瞑想（ボディスキャン）15分'), { kind: 'meditation', minutes: 15, note: 'ボディスキャン' }, '瞑想 補足');
has(parseItem('瞑想'), { kind: 'meditation', minutes: null }, '瞑想 分なし');

has(parseItem('休養日'), { kind: 'note', text: '休養日' }, 'メモ');
has(parseItem('水を2リットル飲む'), { kind: 'note' }, 'メモ 数量なし');
eq(parseItem('記録なし'), null, '記録なしは読み飛ばす');

// ---------------------------------------------------------------- メニュー全体
const example = `日付: 2027-01-04
- スクワット 40kg 10回 x 3
- プランク 60秒 x 3
- ランニング 5km
- 瞑想 10分`;
let r = parseMenu(example, { today: '2026-12-29' });
eq(r.blocks.length, 1, 'メニュー 1日分');
eq(r.blocks[0].date, '2027-01-04', 'メニュー 日付');
eq(r.blocks[0].items.map((i) => i.kind), ['strength', 'strength', 'run', 'meditation'], 'メニュー 種類');
eq(r.blocks[0].items.map(formatItem), ['スクワット 40kg 10回 x 3', 'プランク 60秒 x 3', 'ランニング 5km', '瞑想 10分'], 'メニュー 読んだものを同じ形に戻せる');
eq(MENU_EXAMPLE, example, '受け取る画面に出す例は、説明の例と同じ');

// トレーナーに渡す説明文に書いてある例が、そのまま読み取れること
r = parseMenu(TRAINER_GUIDE.slice(TRAINER_GUIDE.indexOf('【メニューを出すときの形式】')), { today: '2026-12-29' });
has(r.blocks[0], { date: '2027-01-04' }, '説明文の例 日付');
eq(r.blocks[0].items.slice(0, 4).map(formatItem), ['スクワット 40kg 10回 x 3', 'プランク 60秒 x 3', 'ランニング 5km', '瞑想 10分'], '説明文の例 項目');
for (const [line, kind] of [
  ['腕立て伏せ 15回 x 3', 'strength'],
  ['プランク 60秒 x 3', 'strength'],
  ['ストレッチ 10分', 'other'],
  ['スクワット 40kg 10回 x 3（ゆっくり下ろす）', 'strength'],
]) {
  eq(TRAINER_GUIDE.includes(line) && parseItem(line).kind, kind, `説明文の例「${line}」`);
}

r = parseMenu(
  `来週のメニューです！

\`\`\`
日付：2027/1/4（月）
・スクワット 40kg 10回 x 3
・瞑想 10分

日付: 1月5日
1. ランニング 5km
2. ストレッチ 10分
\`\`\`

無理せずいきましょう。`,
  { today: '2026-12-29' }
);
eq(r.blocks.map((b) => b.date), ['2027-01-04', '2027-01-05'], 'メニュー 複数日・表記ゆれ・年の推定');
eq(r.blocks.map((b) => b.items.length), [2, 2], 'メニュー 項目数');
eq(r.skipped, ['来週のメニューです！', '無理せずいきましょう。'], 'メニュー 説明文は読み飛ばす');
eq(r.comment, '来週のメニューです！\n\n無理せずいきましょう。', 'メニュー 説明文はコメントとして残す（あいだにメニューがあれば空行で区切る）');

// メニュー以外の文は、トレーナーのコメントとしてそのまま残す
eq(parseMenu(example, { today: '2026-12-29' }).comment, '', 'コメント メニューだけのときは空');
r = parseMenu(
  `## 今週のふり返り
よく続いていますね。**スクワット**は余裕がありそうです。
次は \`42.5kg\` に上げましょう。

> フォームが崩れたら、重さを戻してください。

日付: 2027-01-04
- スクワット 42.5kg 8回 x 3
- プランク 60秒 x 3
---
終わったら、また記録を送ってください。`,
  { today: '2026-12-29' }
);
eq(r.blocks.map((b) => [b.date, b.items.length]), [['2027-01-04', 2]], 'コメント メニューの読み取りは変わらない');
eq(
  r.comment,
  '今週のふり返り\nよく続いていますね。スクワットは余裕がありそうです。\n次は 42.5kg に上げましょう。\n\nフォームが崩れたら、重さを戻してください。\n\n終わったら、また記録を送ってください。',
  'コメント 書かれた順に残し、見出しや強調の記号は取りのぞく'
);
eq(parseMenu('今日は休みましょう。', { today: '2026-12-29' }), { blocks: [], skipped: ['今日は休みましょう。'], comment: '今日は休みましょう。' }, 'コメント 項目がないとき');

r = parseMenu('- スクワット 40kg 10回 x 3\n- 瞑想 10分', { today: '2026-12-29' });
eq(r.blocks.map((b) => b.date), [null], 'メニュー 日付なし');

r = parseMenu('## 2027-01-04(月)\n- [ ] ランニング 5km\n- [x] 瞑想 10分\n\n**日付: 明日**\n- ヨガ 20分', { today: '2026-12-29' });
eq(r.blocks.map((b) => b.date), ['2027-01-04', '2026-12-30'], 'メニュー 見出しだけの日付・明日');
eq(r.blocks[0].items.map(formatItem), ['ランニング 5km', '瞑想 10分'], 'メニュー チェックボックス');

r = parseMenu('日付: 12/31\n- ランニング 3km', { today: '2026-12-29' });
eq(r.blocks[0].date, '2026-12-31', 'メニュー 年なし（今年）');
r = parseMenu('日付: 1/3\n- ランニング 3km', { today: '2026-12-29' });
eq(r.blocks[0].date, '2027-01-03', 'メニュー 年なし（来年）');
eq(parseMenu('', {}).blocks, [], 'メニュー 空');

// トレーナーが形式を少し崩して書いた場合
has(parseItem('**スクワット** 40kg 10回 x 3'), { kind: 'strength', name: 'スクワット', weightKg: 40, reps: 10, sets: 3 }, '筋トレ 太字の記号を外す');
has(parseItem('スクワット 40kg 3x10'), { kind: 'strength', name: 'スクワット', reps: 10, sets: 3 }, '筋トレ 3x10 は 3セット10回');
has(parseItem('スクワット 40kg 10x3'), { kind: 'strength', name: 'スクワット', reps: 10, sets: 3 }, '筋トレ 10x3 は 10回3セット');
has(parseItem('懸垂 +5kg 5回 x 3'), { kind: 'strength', name: '懸垂', weightKg: 5, reps: 5, sets: 3 }, '筋トレ 加重の + を名前に残さない');
has(parseItem('腕立て伏せ 限界まで x 2'), { kind: 'strength', name: '腕立て伏せ', reps: null, sets: 2, note: '限界まで' }, '筋トレ 限界までは補足');
has(parseItem('ダンベルプレス 片手12.5kg 10回 x 3'), { kind: 'strength', name: 'ダンベルプレス', weightKg: 12.5, note: '片手' }, '筋トレ 片手は補足');
has(parseItem('スクワット 40kg 10回 x 3 → 次回は 42.5kg'), { kind: 'strength', name: 'スクワット', weightKg: 40, note: '次回は 42.5kg' }, '筋トレ 矢印のあとは補足');
has(parseItem('サイドプランク 左右30秒ずつ x 2'), { kind: 'strength', name: 'サイドプランク', reps: null, holdSec: 30, sets: 2, note: '左右' }, '秒数の種目 左右〜ずつ');
has(parseItem('坂道ダッシュ 10本'), { kind: 'run', name: '坂道ダッシュ', distanceKm: null, detail: '10本' }, 'ランニング 本数');

// 数値を取り違えやすい書き方
has(parseItem('プランク 30秒〜1分 x 3'), { kind: 'strength', name: 'プランク', holdSec: 30, sets: 3, note: '30秒〜1分' }, '秒数の種目 単位のちがう幅は少ないほう');
has(parseItem('ランニング 5km 6分/km'), { kind: 'run', name: 'ランニング', distanceKm: 5, durationSec: null, note: '6分/km' }, 'ランニング ペース（分/km）は時間にしない');
has(parseItem('ランニング 5km キロ6分'), { kind: 'run', name: 'ランニング', distanceKm: 5, durationSec: null, note: 'キロ6分' }, 'ランニング キロ6分はペース');
has(parseItem('ランニング 5km ペース 6分'), { kind: 'run', distanceKm: 5, durationSec: null }, 'ランニング ペース 6分');
has(parseItem('ランニング 5km @6:00'), { kind: 'run', name: 'ランニング', distanceKm: 5, durationSec: null }, 'ランニング @6:00 はペース');
has(parseItem('ランニング 5km 6:00/km'), { kind: 'run', name: 'ランニング', distanceKm: 5, durationSec: null, note: '6:00/km' }, 'ランニング 6:00/km は名前に残さない');
has(parseItem('ランニング 5キロ 30分'), { kind: 'run', distanceKm: 5, durationSec: 1800 }, 'ランニング 5キロ 30分 は距離と時間');
has(parseItem('インターバル走 1,000m x 5'), { kind: 'run', name: 'インターバル走', distanceKm: 5, detail: '1km x 5' }, 'ランニング 3桁区切りのコンマ');
has(parseItem('スクワット 3 x 10回'), { kind: 'strength', name: 'スクワット', reps: 10, sets: 3 }, '筋トレ 3 x 10回');
has(parseItem('スクワット 10 x 3回'), { kind: 'strength', name: 'スクワット', reps: 10, sets: 3 }, '筋トレ 10 x 3回');
has(parseItem('スクワット 40kg x 10 x 3'), { kind: 'strength', name: 'スクワット', weightKg: 40, reps: 10, sets: 3 }, '筋トレ 重さ x 回数 x セット');
has(parseItem('スクワット 40kg→42.5kg 10回 x 3'), { kind: 'strength', name: 'スクワット', weightKg: 42.5, reps: 10, sets: 3, note: '40kg→42.5kg' }, '筋トレ 重さの変化は後の値');
has(parseItem('スクワット 前回+2.5kg 10回 x 3'), { kind: 'strength', name: 'スクワット', weightKg: null, reps: 10, sets: 3, note: '前回+2.5kg' }, '筋トレ 前回+2.5kg は重さにしない');
has(parseItem('スクワット 40kg - 10回 x 3'), { kind: 'strength', name: 'スクワット', weightKg: 40, reps: 10, sets: 3 }, '筋トレ 区切りの線は幅ではない');
has(parseItem('スクワット 10回を3セット'), { kind: 'strength', name: 'スクワット', reps: 10, sets: 3 }, '筋トレ 助詞を名前に残さない');
has(parseItem('スクワット 8回〜10回 x 3'), { kind: 'strength', name: 'スクワット', reps: 8, sets: 3, note: '8回〜10回' }, '筋トレ 両側に単位のある幅');
has(parseItem('腕立て伏せ 15回 x 3 セット間休憩 60秒'), { kind: 'strength', name: '腕立て伏せ', reps: 15, sets: 3, note: 'セット間休憩 60秒' }, '筋トレ セット間休憩');
has(parseItem('朝7:00 ランニング 5km'), { kind: 'run', name: 'ランニング', distanceKm: 5, durationSec: null, note: '朝7:00' }, 'ランニング 時刻は時間にしない');
has(parseItem('朝7時30分 ランニング 5km'), { kind: 'run', name: 'ランニング', distanceKm: 5, durationSec: null }, 'ランニング 7時30分は時刻');
has(parseItem('ヨガ 1時間30分'), { kind: 'other', name: 'ヨガ', durationSec: 5400 }, 'その他 1時間30分は長さ');
has(parseItem('ランニング 5km 30分以内'), { kind: 'run', name: 'ランニング', distanceKm: 5, durationSec: 1800, note: '30分以内' }, 'ランニング 以内');
has(parseItem('瞑想前のストレッチ 5分'), { kind: 'other', name: '瞑想前のストレッチ', durationSec: 300 }, '瞑想の前後にすることは瞑想ではない');
has(parseItem('ランニング後のストレッチ 10分'), { kind: 'other', name: 'ランニング後のストレッチ', durationSec: 600 }, 'ランニングの前後にすることはランニングではない');
has(parseItem('寝る前の瞑想 10分'), { kind: 'meditation', minutes: 10 }, '寝る前の瞑想は瞑想');
has(parseItem('朝のランニング 5km'), { kind: 'run', distanceKm: 5 }, '朝のランニングはランニング');
has(parseItem('ランニング後半ペースアップ 5km'), { kind: 'run', distanceKm: 5 }, 'ランニング後半はランニング');
has(parseItem('ベンチプレス 60x5x3'), { kind: 'strength', name: 'ベンチプレス', weightKg: 60, reps: 5, sets: 3 }, '筋トレ 60x5x3 は 重さ x 回数 x セット');
has(parseItem('ベンチプレス 60 x 5回 x 3セット'), { kind: 'strength', name: 'ベンチプレス', weightKg: 60, reps: 5, sets: 3 }, '筋トレ 60 x 5回 x 3セット');
has(parseItem('ベンチプレス 60 x 5回'), { kind: 'strength', name: 'ベンチプレス', weightKg: 60, reps: 5, sets: 1 }, '筋トレ 60 x 5回 は 60kg を5回');
has(parseItem('5x5 スクワット 60kg'), { kind: 'strength', name: 'スクワット', weightKg: 60, reps: 5, sets: 5 }, '筋トレ 5x5 が先頭');
has(parseItem('スクワット → 40kg 10回 x 3'), { kind: 'strength', name: 'スクワット', weightKg: 40, reps: 10, sets: 3 }, '筋トレ 矢印が区切りのとき');
has(parseItem('スクワット 40kg 10回 x 3 → 次回は 42.5kg 10回 x 3'), { kind: 'strength', name: 'スクワット', weightKg: 40, reps: 10, sets: 3, note: '次回は 42.5kg 10回 x 3' }, '筋トレ 矢印のあとが長くても補足');
has(parseItem('スクワットを10回、3セット'), { kind: 'strength', name: 'スクワット', reps: 10, sets: 3 }, '筋トレ 〜を10回');
has(parseItem('かかと上げ 20回 x 3'), { kind: 'strength', name: 'かかと上げ', reps: 20, sets: 3 }, '筋トレ 名前の終わりの「と」は残す');
has(parseItem('腕立て伏せ 15回 x 3 インターバル60秒'), { kind: 'strength', name: '腕立て伏せ', reps: 15, sets: 3, note: 'インターバル60秒' }, '筋トレ インターバルは休憩');
has(parseItem('インターバル 20分'), { kind: 'other', name: 'インターバル', durationSec: 1200 }, 'その他 先頭のインターバルは名前');
has(parseItem('7:00 ランニング 5km'), { kind: 'run', name: 'ランニング', distanceKm: 5, durationSec: null, note: '7:00' }, 'ランニング 先頭の時刻');
has(parseItem('ランニング 5km 28:30'), { kind: 'run', distanceKm: 5, durationSec: 1710 }, 'ランニング 後ろの 28:30 は時間');
has(parseItem('ランニング 21.1km 1:59:30'), { kind: 'run', distanceKm: 21.1, durationSec: 7170 }, 'ランニング 1:59:30');
has(parseItem('ランニング 3km ゆっくり'), { kind: 'run', name: 'ランニング', distanceKm: 3, note: 'ゆっくり' }, 'ランニング 添え書きは名前に入れない');
has(parseItem('ランニング 1分 x 5'), { kind: 'run', name: 'ランニング', durationSec: 300, detail: '1分 x 5' }, 'ランニング 時間 x 本数は合計');
has(parseItem('ランニング 1km 5分 x 3'), { kind: 'run', distanceKm: 3, durationSec: 900, detail: '1km 5分 x 3' }, 'ランニング 距離と時間 x 本数');
has(parseItem('ビルドアップ走 8km キロ5分30秒→キロ5分'), { kind: 'run', name: 'ビルドアップ走', distanceKm: 8, durationSec: null }, 'ランニング ペースの変化');
has(parseItem('ヨガ 1時間半'), { kind: 'other', name: 'ヨガ', durationSec: 5400 }, 'その他 1時間半');
has(parseItem('プランク 1分〜1分30秒 x 2'), { kind: 'strength', name: 'プランク', holdSec: 60, sets: 2, note: '1分〜1分30秒' }, '秒数の種目 分と秒がまざった幅');
has(parseItem('HIIT 20秒オン10秒オフ x 8'), { kind: 'other', name: 'HIIT', durationSec: 240, note: '20秒オン10秒オフ' }, 'その他 オンとオフのくり返し');
has(parseItem('スクワット 20回 x 2〜3セット'), { kind: 'strength', name: 'スクワット', reps: 20, sets: 2, note: '2〜3セット' }, '筋トレ セット数の幅');
has(parseItem('スクワット 10回 x 2〜3'), { kind: 'strength', name: 'スクワット', reps: 10, sets: 2, note: 'x 2〜3' }, '筋トレ 単位のないセット数の幅');
has(parseItem('スクワット 8−10回 x 3'), { kind: 'strength', name: 'スクワット', reps: 8, sets: 3, note: '8〜10回' }, '筋トレ 全角マイナスの幅');
has(parseItem('ダンベルプレス 10kg x 2 12回 x 3'), { kind: 'strength', name: 'ダンベルプレス', weightKg: 10, reps: 12, sets: 3, note: 'x 2' }, '筋トレ 重さのあとの x 2 はセット数にしない');
has(parseItem('ウォーキング 10,000歩 60分'), { kind: 'other', name: 'ウォーキング', durationSec: 3600, note: '10000歩' }, 'その他 歩数は補足');
has(parseItem('ダッシュ 100m 5本目は全力'), { kind: 'run', name: 'ダッシュ', distanceKm: 0.1, note: '5本目は全力' }, 'ランニング 添え書きの「5本目」は本数にしない');
has(parseItem('サーキット 10回 x 3周'), { kind: 'strength', name: 'サーキット', reps: 10, sets: 3 }, '筋トレ 周はセット数');

// 行頭の「- 」がない貼り付け（文字を選んでコピーしたとき）
r = parseMenu('日付: 2027-01-04\nスクワット 40kg 10回 x 3\nランニング 5km\n瞑想 10分', { today: '2026-12-29' });
eq(r.blocks.map((b) => [b.date, b.items.map((i) => i.kind)]), [['2027-01-04', ['strength', 'run', 'meditation']]], 'メニュー 「- 」がなくても項目を読む');
eq(r.skipped, [], 'メニュー 「- 」がないとき 読み飛ばしなし');
r = parseMenu('今週のメニューです。\n日付: 2027-01-04\nスクワット 40kg 10回 x 3\n合計 40分\n体重 65kg\n無理はしないでください\n1/5 は休み 30分だけ歩く', { today: '2026-12-29' });
eq(r.blocks.map((b) => [b.date, b.items.map((i) => i.name)]), [['2027-01-04', ['スクワット']]], 'メニュー 「- 」がないとき 説明の行は項目にしない');
eq(r.skipped.length, 5, 'メニュー 「- 」がないとき 説明の行は読み飛ばす');
r = parseMenu('スクワット 40kg 10回 x 3\nランニング 5km', { today: '2026-12-29' });
eq(r.blocks.map((b) => [b.date, b.items.length]), [[null, 2]], 'メニュー 「- 」も日付もないとき');
r = parseMenu('日付: 2027-01-04\nウォームアップ 5分\n- スクワット 40kg 10回 x 3', { today: '2026-12-29' });
eq(r.blocks.map((b) => b.items.map((i) => i.name)), [['スクワット']], 'メニュー 箇条書きがあるときは「- 」のない行を読まない');
eq(r.skipped, ['ウォームアップ 5分'], 'メニュー 箇条書きがあるとき 読み飛ばした行');

r = parseMenu('## 2027-01-04（月）下半身\n- スクワット 40kg 10回 x 3\n\n## 2027-01-06（水）有酸素\n- ランニング 5km', { today: '2026-12-29' });
eq(r.blocks.map((b) => [b.date, b.items.length]), [['2027-01-04', 1], ['2027-01-06', 1]], 'メニュー 見出しの日付にひとこと付いていても日ごとに分ける');
r = parseMenu('**1月4日（月）脚の日**\n- スクワット 40kg 10回 x 3\n### Day 2（2027-01-05）\n- 瞑想 10分\n【月曜日（1/11）】\n- ヨガ 20分', { today: '2026-12-29' });
eq(r.blocks.map((b) => b.date), ['2027-01-04', '2027-01-05', '2027-01-11'], 'メニュー いろいろな見出しの日付');
r = parseMenu('日付: 2027-01-04\n① スクワット 40kg 10回 x 3\n② 瞑想 10分\n(3) ヨガ 20分', { today: '2026-12-29' });
eq(r.blocks[0].items.map((i) => i.kind), ['strength', 'meditation', 'other'], 'メニュー 丸数字やかっこ付きの番号');
r = parseMenu('日付: 2027-01-04\n- スクワット 40kg 10回 x 3\n1月4日は軽めにしましょう。\n1/2 の重さから始めてください\n- 3/4 スクワット（浅め） 10回', { today: '2026-12-29' });
eq(r.blocks.map((b) => [b.date, b.items.length]), [['2027-01-04', 2]], 'メニュー 文中の日付や分数を見出しと取り違えない');
r = parseMenu('日付: 2027-01-04\n- スクワット 40kg 10回 x 3\n**可動域は 3/4 まで**\n次回（2027-01-06）は軽めに\n月曜と木曜（1/4, 1/7）に行います\n- 瞑想 10分', { today: '2026-12-29' });
eq(r.blocks.map((b) => [b.date, b.items.length]), [['2027-01-04', 2]], 'メニュー 太字の分数や説明文の中の日付で日を分けない');
r = parseMenu('1/4（月）下半身\n- スクワット 40kg 10回 x 3\n■ 1/6(水) 上半身\n- 腕立て伏せ 15回 x 3\n## Day 3 - 1/8\n- ランニング 5km', { today: '2026-12-29' });
eq(r.blocks.map((b) => b.date), ['2027-01-04', '2027-01-06', '2027-01-08'], 'メニュー 月/日 の見出し');
// 曜日だけの見出し（2026-12-30 は水曜）
r = parseMenu('## 月曜日：下半身\n- スクワット 40kg 10回 x 3\n## 水曜日（上半身）\n- 腕立て伏せ 15回 x 3\n金曜は休みです\n## 金曜日\n- ランニング 5km', { today: '2026-12-30' });
eq(r.blocks.map((b) => b.date), ['2027-01-04', '2027-01-06', '2027-01-08'], 'メニュー 曜日だけの見出しは、前から順に近い日付を割り当てる');
r = parseMenu('水曜日\n- 瞑想 10分\n日付: 金曜日\n- ヨガ 20分', { today: '2026-12-30' });
eq(r.blocks.map((b) => b.date), ['2026-12-30', '2027-01-01'], 'メニュー 曜日だけの見出しは今日を含む');
r = parseMenu('日付: 2027-01-04\n- 休み（軽い散歩ならＯＫ）\n- **水**を２リットル飲む', { today: '2026-12-29' });
eq(r.blocks[0].items.map((i) => i.text), ['休み（軽い散歩ならＯＫ）', '水を２リットル飲む'], 'メニュー メモは元の書き方のまま');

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

// アプリが送る文章（formatReport）を、アプリ自身が読み戻せること（同じ行の書き方を双方向で使っている）
r = parseMenu(report, { today: '2026-12-29' });
eq(r.blocks.map((b) => b.date), ['2026-12-23', '2026-12-25', '2026-12-27', '2026-12-28', '2026-12-29'], '送る文章を読み戻す 日付（「記録なし」の日は入らない）');
eq(r.blocks.map((b) => b.items.length), [1, 3, 1, 4, 1], '送る文章を読み戻す 項目数');
eq(
  r.blocks[3].items.map((i) => [i.kind, formatItem(i), i.note]),
  [
    ['strength', 'スクワット 42.5kg 10回 x 3', ''],
    ['strength', '腕立て伏せ 15回 x 3', ''],
    ['strength', 'プランク 60秒 x 3', '最後がきつい'],
    ['meditation', '瞑想 10分', ''],
  ],
  '送る文章を読み戻す 中身'
);
// 記録 → 1行 → 記録 と行き来しても、数値が変わらないこと
for (const w of [squat, plank, { ...plank, weightKg: 10, holdSec: 90, sets: 2 }, { ...plank, name: 'サイドブリッジ', holdSec: 45, sets: 1 }, oldPushup]) {
  has(parseItem(formatItem(w)), { kind: 'strength', name: w.name, weightKg: w.weightKg, reps: w.reps, holdSec: w.holdSec == null ? null : w.holdSec, sets: w.sets }, `行き来 ${formatItem(w)}`);
}
has(parseItem(formatItem({ kind: 'run', name: 'ランニング', distanceKm: 5, durationSec: 1710 })), { kind: 'run', distanceKm: 5, durationSec: 1710 }, '行き来 ランニング');
has(parseItem(formatItem({ kind: 'other', name: 'ストレッチ', durationSec: 900 })), { kind: 'other', name: 'ストレッチ', durationSec: 900 }, '行き来 その他');
has(parseItem(formatItem({ kind: 'meditation', minutes: 10 })), { kind: 'meditation', minutes: 10 }, '行き来 瞑想');
eq(formatItem({ kind: 'note', text: '休養日' }), '休養日', 'formatItem メモ');
eq(formatItem({ kind: 'meditation', minutes: null }), '瞑想', 'formatItem 瞑想 分なし');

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
