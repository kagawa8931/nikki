// 画面を使わない部分（テキスト形式の読み書き・集計）のテスト。
// Node がなくても、Mac に標準で入っている JavaScriptCore で動かせる:
//   /System/Library/Frameworks/JavaScriptCore.framework/Versions/Current/Helpers/jsc -m tests/run.js
// Node があるなら: node tests/run.js

import { formatItem, formatReport, parseItem, parseMenu } from '../js/format.js';
import { booksOn, buildIndex, cleanBook, diffLibrary, parseLibrary, peopleOf, readingDates, spanDays, yearLabel } from '../js/library.js';
import { axisOf, neighbor, resist, settleMs, shouldCommit, stepOf, velocityOf } from '../js/pager.js';
import { lastOf, minutesBetween, progressSeries, recentByName, seriesList, streak, weekBuckets, weeklySeries } from '../js/stats.js';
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
has(parseItem('プランク 60秒 x 3'), { kind: 'other', name: 'プランク', durationSec: 180, detail: '1分 x 3' }, 'その他 秒×セット');
has(parseItem('ウォーキング 3km 40分'), { kind: 'other', name: 'ウォーキング', durationSec: 2400, detail: '3km' }, 'その他 距離つき');
has(parseItem('ストレッチ（下半身中心）10分'), { kind: 'other', name: 'ストレッチ', durationSec: 600, note: '下半身中心' }, 'その他 途中の補足');

has(parseItem('瞑想 10分'), { kind: 'meditation', minutes: 10 }, '瞑想 基本形');
has(parseItem('瞑想（ボディスキャン）15分'), { kind: 'meditation', minutes: 15, note: 'ボディスキャン' }, '瞑想 補足');
has(parseItem('瞑想'), { kind: 'meditation', minutes: null }, '瞑想 分なし');

has(parseItem('休養日'), { kind: 'note', text: '休養日' }, 'メモ');
has(parseItem('水を2リットル飲む'), { kind: 'note' }, 'メモ 数量なし');
eq(parseItem('記録なし'), null, '記録なしは読み飛ばす');

// ---------------------------------------------------------------- メニュー全体
const example = `日付: 2027-01-04
- スクワット 40kg 10回 x 3
- ランニング 5km
- 瞑想 10分`;
let r = parseMenu(example, { today: '2026-12-29' });
eq(r.blocks.length, 1, 'メニュー 1日分');
eq(r.blocks[0].date, '2027-01-04', 'メニュー 日付');
eq(r.blocks[0].items.map((i) => i.kind), ['strength', 'run', 'meditation'], 'メニュー 種類');
eq(r.blocks[0].items.map(formatItem), ['スクワット 40kg 10回 x 3', 'ランニング 5km', '瞑想 10分'], 'メニュー 読んだものを同じ形に戻せる');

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
has(parseItem('サイドプランク 左右30秒ずつ x 2'), { kind: 'other', name: 'サイドプランク', durationSec: 60, detail: '30秒 x 2', note: '左右' }, 'その他 左右〜ずつ');
has(parseItem('坂道ダッシュ 10本'), { kind: 'run', name: '坂道ダッシュ', distanceKm: null, detail: '10本' }, 'ランニング 本数');

// 数値を取り違えやすい書き方
has(parseItem('プランク 30秒〜1分 x 3'), { kind: 'other', name: 'プランク', durationSec: 90, detail: '30秒 x 3', note: '30秒〜1分' }, 'その他 単位のちがう幅は少ないほう');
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
has(parseItem('プランク 1分〜1分30秒 x 2'), { kind: 'other', name: 'プランク', durationSec: 120, detail: '1分 x 2', note: '1分〜1分30秒' }, 'その他 分と秒がまざった幅');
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
eq(formatItem({ kind: 'meditation', minutes: 10 }), '瞑想 10分', 'formatItem 瞑想');

const workouts = [
  { id: 'a', date: '2026-12-23', kind: 'strength', name: 'スクワット', weightKg: 40, reps: 10, sets: 3, note: '' },
  { id: 'b', date: '2026-12-25', kind: 'run', name: 'ランニング', distanceKm: 5, durationSec: 1710, note: '' },
  { id: 'c', date: '2026-12-25', kind: 'other', name: 'ストレッチ', durationSec: 900, note: '' },
  { id: 'd', date: '2026-12-28', kind: 'strength', name: 'スクワット', weightKg: 42.5, reps: 10, sets: 3, note: '' },
  { id: 'e', date: '2026-12-28', kind: 'strength', name: '腕立て伏せ', weightKg: null, reps: 15, sets: 3, note: '' },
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
- 瞑想 10分

日付: 2026-12-29（火）
- 瞑想 5分

合計: 運動 3日 / ランニング 5km / 瞑想 4日・40分`,
  '送る文章の全体'
);

// 送った文章をそのまま読み戻しても、同じ内容になる
r = parseMenu(report, { today: '2026-12-29' });
eq(r.blocks.map((b) => b.date), ['2026-12-23', '2026-12-25', '2026-12-27', '2026-12-28', '2026-12-29'], '往復 日付');
eq(r.blocks[1].items.map(formatItem), ['ランニング 5km 28分30秒', 'ストレッチ 15分', '瞑想 15分'], '往復 項目');

// ---------------------------------------------------------------- 集計
eq(streak(new Set(['2026-12-27', '2026-12-28', '2026-12-29']), '2026-12-29'), { current: 3, longest: 3 }, '連続 今日まで');
eq(streak(new Set(['2026-12-27', '2026-12-28']), '2026-12-29'), { current: 2, longest: 2 }, '連続 今日はまだ');
eq(streak(new Set(['2026-12-20', '2026-12-21', '2026-12-22', '2026-12-27']), '2026-12-29'), { current: 0, longest: 3 }, '連続 途切れた');
eq(streak(new Set(), '2026-12-29'), { current: 0, longest: 0 }, '連続 記録なし');
eq(minutesBetween(meditations, '2026-12-28', '2027-01-03'), 15, '今週の合計');
eq(minutesBetween(meditations, '2026-12-01', '2026-12-31'), 40, '今月の合計');

const buckets = weekBuckets('2026-12-29', 3, 1);
eq(buckets, [
  { start: '2026-12-14', end: '2026-12-20' },
  { start: '2026-12-21', end: '2026-12-27' },
  { start: '2026-12-28', end: '2027-01-03' },
], '週の区切り');
eq(seriesList(workouts).map((s) => s.key), ['strength:スクワット', 'strength:腕立て伏せ', 'run', 'other:ストレッチ'], 'グラフの種目一覧（新しい順）');
has(progressSeries(workouts, 'strength:スクワット'), { unit: 'kg', points: [{ date: '2026-12-23', value: 40, extra: '10回 × 3セット' }, { date: '2026-12-28', value: 42.5, extra: '10回 × 3セット' }] }, '重さの変化');
has(progressSeries(workouts, 'strength:腕立て伏せ'), { unit: '回', points: [{ date: '2026-12-28', value: 45, extra: '' }] }, '自重は回数の合計');
has(progressSeries(workouts, 'run'), { unit: 'km', points: [{ date: '2026-12-25', value: 5, pace: 342 }] }, '距離の変化');
has(weeklySeries(workouts, 'strength:スクワット', buckets), { unit: 'kg', values: [0, 1200, 1275] }, '週ごとの総負荷量');
has(weeklySeries(workouts, 'run', buckets), { unit: 'km', values: [0, 5, 0] }, '週ごとの距離');
has(weeklySeries(workouts, 'other:ストレッチ', buckets), { unit: '分', values: [0, 15, 0] }, '週ごとの時間');
eq(recentByName(workouts, 'strength').map((w) => w.id), ['e', 'd'], '前回の内容（種目ごと）');
eq(lastOf(workouts, 'strength', 'スクワット').id, 'd', '前回のスクワット');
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
