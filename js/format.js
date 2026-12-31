// トレーナー（Claudeのチャット）とやり取りするテキストの形式。
// 書き出し（formatItem / formatReport）と読み取り（parseMenu）を両方ここに置き、
// 同じ行の書き方を双方向で使う。
//
//   日付: 2027-01-04
//   - スクワット 40kg 10回 x 3
//   - プランク 60秒 x 3
//   - ランニング 5km
//   - 瞑想 10分

import { looksTimed } from './exercise.js';
import { addDays, diffDays, fmtDuration, fmtNum, fmtPace, isYmd, pad2, paceOf, weekdayOf, ymd } from './util.js';

export const KIND_LABEL = {
  strength: '筋トレ',
  run: 'ランニング',
  other: 'その他',
  meditation: '瞑想',
  note: 'メモ',
};

// ---------------------------------------------------------------- 書き出し

// 記録や予定の1項目を、1行のテキストにする
export function formatItem(it) {
  switch (it.kind) {
    case 'strength': {
      let s = it.name || '筋トレ';
      if (it.weightKg != null) s += ` ${fmtNum(it.weightKg)}kg`;
      // プランクのように秒数で数える種目は「60秒」、ふつうの種目は「10回」
      if (it.holdSec != null) s += ` ${it.holdSec}秒`;
      else if (it.reps != null) s += ` ${it.reps}回`;
      if (it.sets != null) s += ` x ${it.sets}`;
      return s;
    }
    case 'run': {
      let s = it.name || 'ランニング';
      if (it.distanceKm != null) s += ` ${fmtNum(it.distanceKm)}km`;
      if (it.durationSec) s += ` ${fmtDuration(it.durationSec)}`;
      return s;
    }
    case 'other': {
      let s = it.name || 'その他';
      if (it.durationSec) s += ` ${fmtDuration(it.durationSec)}`;
      return s;
    }
    case 'meditation':
      return it.minutes != null ? `瞑想 ${it.minutes}分` : '瞑想';
    default:
      return it.text || '';
  }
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

// ---------------------------------------------------------------- 読み取り

const NUM = '(\\d+(?:\\.\\d+)?)';
const UNIT = 'kg|km|回|分|秒|セット';
// 「ランニング後のストレッチ」「瞑想の前に深呼吸」のように 前／後 が続くときは、その種類とはみなさない
// （「ランニング 前半はゆっくり」「ランニング後半」は別の話なので、空白をはさむ場合と 前半／後半 は除く）
const NOT_BEFORE_AFTER = '(?!(?:る|った|り)?の?(?:前|後|あと|まえ)(?!半))';
const TIMES = '[x×✕*]';
// 「8〜10回」の幅に使われる記号（全角のマイナスや、数字のあいだの長音記号で書かれることもある）
const DASH = '〜~\\-–—−‐―ー';
const hasCount = (t) => /\d\s*(?:回|セット|reps?(?![a-z])|sets?(?![a-z]))|[x×✕]\s*\d/i.test(t);
const RUN_RE = new RegExp(
  `(?:ランニング|ジョギング|ジョグ|マラソン|ダッシュ|走|^ラン(?=\\s|$)|\\brun(?:ning)?\\b|\\bjog(?:ging)?\\b)${NOT_BEFORE_AFTER}`,
  'i'
);
const MED_RE = new RegExp(`(?:瞑想|メディテーション|マインドフルネス|坐禅|座禅)${NOT_BEFORE_AFTER}`);
const isTimeUnit = (u) => u === '分' || u === '秒';
// 行頭の「- 」「・」「1.」など
// 「**太字**」で始まる行は見出しなので、* は1つだけのときに限る
const BULLET_RE = /^\s*(?:[-+・•◦‣▪●○□☐☑✓✔–—]|\*(?!\*)|\(?\d{1,2}[.)](?!\d))\s*/;
// 見出しの飾り（■ や # や 【 など）
const DECOR_HEAD = /^[\s#>*_`■◆◇▼▶【[「]+/;
const DECOR_TAIL = /[\s*_`】\]」:]+$/;

const DATE_FULL = '\\d{4}\\s*[-/.年]\\s*\\d{1,2}\\s*[-/.月]\\s*\\d{1,2}\\s*日?';
const DATE_MD = '\\d{1,2}\\s*月\\s*\\d{1,2}\\s*日|\\d{1,2}\\s*/\\s*\\d{1,2}';
const DATE_WORD = '今日|本日|明日|明後日|あさって';
// 日付だけでできている行（曜日や「のメニュー」が付いていてもよい）
const BARE_DATE_RE = new RegExp(
  `^(?:${DATE_FULL}|${DATE_MD}|${DATE_WORD})\\s*(?:\\(?[日月火水木金土](?:曜日?)?\\)?)?\\s*(?:の?(?:メニュー|予定|トレーニング))?$`
);

function makeDate(y, m, d) {
  const s = `${y}-${pad2(m)}-${pad2(d)}`;
  return isYmd(s) ? s : null;
}

// 年のない日付は、基準日にいちばん近い年とみなす
function nearestYear(m, d, base) {
  const by = Number(base.slice(0, 4));
  let best = null;
  for (const y of [by - 1, by, by + 1]) {
    const s = makeDate(y, m, d);
    if (!s) continue;
    const dist = Math.abs(diffDays(s, base));
    if (!best || dist < best.dist) best = { s, dist };
  }
  return best ? best.s : null;
}

function parseDateText(str, base) {
  let m = str.match(/(\d{4})\s*[-/.年]\s*(\d{1,2})\s*[-/.月]\s*(\d{1,2})/);
  if (m) return makeDate(+m[1], +m[2], +m[3]);
  m = str.match(/(\d{1,2})\s*月\s*(\d{1,2})\s*日?/) || str.match(/(?:^|[^\d])(\d{1,2})\s*\/\s*(\d{1,2})(?!\d)/);
  if (m) return nearestYear(+m[1], +m[2], base);
  if (/明後日|あさって/.test(str)) return addDays(base, 2);
  if (/明日/.test(str)) return addDays(base, 1);
  if (/今日|本日/.test(str)) return base;
  return null;
}

// 見出しの行で日付を探すときに使うもの
const QTY_RE = /\d\s*(?:kg|km|キロ|回|分|秒|セット|reps?|sets?)(?![a-z])/i;
const DATE_ANY_RE = new RegExp(`${DATE_FULL}|${DATE_MD}`, 'g');
// 年月日がそろっているか「1月4日」の形。「1/4」は分数とまぎらわしいので別に扱う
const DATE_SURE_RE = new RegExp(`${DATE_FULL}|\\d{1,2}\\s*月\\s*\\d{1,2}\\s*日`);
const WEEKDAY_TOKEN = /[日月火水木金土]曜日?|\([日月火水木金土]\)/g;
const WEEKDAY_HEAD = /^([日月火水木金土])曜/;
const DAY_TOKEN = /day\s*\d+|\d+\s*日目/gi; // 「Day 1」「1日目」
const STRONG_MARK = /^\s*(?:#|[■◆◇▼▶【[])/;
// これが残っていたら、見出しではなくふつうの文とみなす
const PROSE_RE = /[はをが]|です|ます|でした|ました|ください|しましょう|しよう|から|まで|予定|目安/;
const WEEKDAYS = '日月火水木金土';

// 日付の行なら { date } を返す（日付が読めないときは date: null）。
// 「月曜日」のように曜日だけの行は { weekday: 0〜6 }。日付の行でなければ null
function parseDateHeader(line, base) {
  const s = line.replace(BULLET_RE, '').replace(DECOR_HEAD, '').replace(DECOR_TAIL, '').trim();
  const labeled = s.match(/^(?:日付|日にち|date)\s*:?\s*(.*)$/i);
  if (labeled) {
    const date = parseDateText(labeled[1], base);
    const wd = date ? null : labeled[1].match(WEEKDAY_HEAD);
    return wd ? { weekday: WEEKDAYS.indexOf(wd[1]) } : { date };
  }
  if (BARE_DATE_RE.test(s)) {
    const date = parseDateText(s, base);
    return date ? { date } : null;
  }

  // ここから下は「2027-01-04（月）下半身」のように、日付にひとこと付いた見出し。
  // 項目の行やふつうの文を日付と取り違えないよう、行頭に「- 」のない短い行だけを見て、
  // 日付と曜日を除いた残りが短い言葉のときに限る
  if (BULLET_RE.test(line) || s.length > 40 || /[。!?]$/.test(s)) return null;
  const hasDate = s.search(DATE_ANY_RE) >= 0;
  const noDates = s.replace(DATE_ANY_RE, ' ');
  if (QTY_RE.test(noDates)) return null;
  const hasWeekday = noDates.search(WEEKDAY_TOKEN) >= 0;
  const rest = noDates
    .replace(WEEKDAY_TOKEN, ' ')
    .replace(DAY_TOKEN, ' ')
    .replace(/[\s:\-–—・|、,()~〜]+/g, ' ')
    .trim();
  if (PROSE_RE.test(rest)) return null;

  if (hasDate) {
    const ok = DATE_SURE_RE.test(s)
      ? rest.length <= 12
      : (hasWeekday || STRONG_MARK.test(line)) && rest.length <= 8; // 「## 月曜日（1/4）」「1/4（月）下半身」
    if (!ok) return null;
    const date = parseDateText(s, base);
    return date ? { date } : null;
  }

  // 日付のない「月曜日」「## 水曜（上半身）」
  const wd = s.match(WEEKDAY_HEAD);
  if (wd && rest.length <= 8) return { weekday: WEEKDAYS.indexOf(wd[1]) };
  return null;
}

// from 以降（from を含む）で、いちばん近いその曜日の日付
function nextWeekday(from, weekday) {
  const cur = WEEKDAYS.indexOf(weekdayOf(from));
  return addDays(from, (weekday - cur + 7) % 7);
}

// 1項目の行を読み取る。読み取れない行（「記録なし」など）は null
export function parseItem(src) {
  const original = String(src)
    .normalize('NFKC')
    .replace(/\*\*|__|`/g, '') // 「**スクワット**」のような強調の記号を外す
    .replace(/\s+/g, ' ')
    .trim();
  if (!original || /^記録なし$/.test(original)) return null;

  let s = original;
  const notes = [];
  const push = (t) => {
    const v = String(t).trim();
    if (v) notes.push(v);
  };
  const cut = (re, fn) => {
    s = s.replace(re, (...a) => {
      fn(...a);
      return ' ';
    });
  };

  // （ ）の中は補足として扱い、数値としては読まない
  s = s.replace(/\(([^()]*)\)/g, (_, n) => {
    push(n);
    return ' ';
  });
  cut(/※\s*(.+)$/, (_, n) => push(n));
  // 「1,000m」のような3桁区切りのコンマを外す
  s = s.replace(/(\d),(?=\d{3}(?!\d))/g, '$1');

  // ペースの指定（6分/km、ペース 6:00、@6:00、キロ6分）は、かかる時間ではないので補足にまわす
  cut(/(?:ペース\s*:?\s*)?\d+(?:\.\d+)?\s*分(?:\s*\d+\s*秒)?\s*\/\s*(?:km|キロ)(?:\s*ペース)?/gi, (m) => push(m));
  cut(/(?:ペース\s*:?\s*)?\d{1,2}:\d{2}\s*\/\s*(?:km|キロ)(?:\s*ペース)?/gi, (m) => push(m));
  cut(/(?:ペース\s*:?\s*|@\s*)(?:キロ\s*)?(?:\d{1,2}:\d{2}|\d+\s*分(?:\s*\d+\s*秒)?)(?:\s*ペース)?/gi, (m) => push(m));
  // 「キロ6分」。「5キロ 30分」（距離と時間）と区別するため、キロ の前が数字でないときだけ
  s = s.replace(/(^|[^\d.\s])\s*キロ\s*\d+\s*分(?:\s*\d+\s*秒)?(?:\s*ペース)?/g, (m, pre) => {
    push(m.slice(pre.length));
    return `${pre} `;
  });

  // 「40kg→42.5kg」のような変化は、あとの値（目標）を採用して、変化は補足に残す
  s = s.replace(new RegExp(`${NUM}\\s*(${UNIT})?\\s*(?:→|⇒|->|=>)\\s*${NUM}\\s*(${UNIT})`, 'gi'), (m, a, u1, b, u2) => {
    if (u1 && u1.toLowerCase() !== u2.toLowerCase()) return m;
    push(`${a}${u2}→${b}${u2}`);
    return `${b}${u2}`;
  });
  // それ以外の矢印。手前だけで回数やセットが読めるなら、あとは「→ 次回は 42.5kg」のような続きの説明。
  // 手前に回数がなく、あとに回数やセットが続くとき（「スクワット → 40kg 10回 x 3」）は、ただの区切りとして読む
  const arrow = s.match(/→|⇒|->|=>/);
  if (arrow) {
    const head = s.slice(0, arrow.index);
    const tail = s.slice(arrow.index + arrow[0].length);
    if (hasCount(head) || !hasCount(tail)) {
      push(tail);
      s = head;
    } else {
      s = `${head} ${tail}`;
    }
  }
  cut(/限界まで|できるだけ(?:多く)?|可能な限り/g, (m) => push(m));
  cut(/(?:セット間の?\s*(?:休憩|レスト|インターバル|rest)?|休憩|レスト|\brest)\s*(?:は|:)?\s*\d+(?:\.\d+)?\s*(?:秒|分|sec|min|s)(?![a-z])/gi, (m) => push(m));
  // 「… インターバル60秒」は休憩の指定（行の先頭にあるときは種目の名前）
  s = s.replace(/インターバル\s*(?:は|:)?\s*\d+(?:\.\d+)?\s*(?:秒|分)/g, (m, offset, whole) => {
    if (!whole.slice(0, offset).trim()) return m;
    push(m);
    return ' ';
  });
  cut(/\bRPE\s*:?\s*\d+(?:\.\d+)?/gi, (m) => push(m));

  // 時刻（朝7:00、7時30分、7:00〜、行の先頭の 7:00）は長さではないので、補足にまわす
  cut(/(?:(?:朝|昼|夕方|夜|午前|午後|\b[ap]m)\s*\d{1,2}:\d{2}|\d{1,2}:\d{2}\s*[ap]m\b)(?:\s*(?:から|〜|~|に|まで|開始|スタート|起床|集合))?/gi, (m) => push(m));
  cut(/^\s*\d{1,2}:\d{2}(?=\s+\D)/, (m) => push(m));
  cut(/(?:朝|昼|夕方|夜|午前|午後)?\s*\d{1,2}\s*時(?!間)(?:\s*\d{1,2}\s*分|半)?(?:\s*(?:から|〜|~|に|まで|ごろ|頃|開始|スタート|起床|集合))?/g, (m) => push(m));
  cut(/\d{1,2}:\d{2}\s*(?:から|〜|~|開始|スタート|起床|集合)/g, (m) => push(m));

  // 「前回+2.5kg」のような増減の指示は、重さそのものではないので補足にまわす
  cut(new RegExp(`(?:前回|先週|前回比|いつも)\\s*(?:より|から)?\\s*[+\\-−]\\s*${NUM}\\s*(?:kg|キロ)`, 'gi'), (m) => push(m));

  // 「30分以内」「5km程度」は数値だけを読み、言い回しは補足に残す
  s = s.replace(new RegExp(`(${NUM}\\s*(?:${UNIT}))\\s*(以内|以上|以下|程度|くらい|ぐらい|ほど|前後|目安)`, 'gi'), (_, qty, _n, word) => {
    push(`${qty}${word}`);
    return qty;
  });

  // 「20秒オン10秒オフ」のような運動と休憩のくり返しは、1回ぶんを合わせた長さで読む
  let cycle = false;
  s = s.replace(/(\d+)\s*秒\s*(?:オン|運動|全力|ワーク|on)[\s、,+\/・]*(\d+)\s*秒\s*(?:オフ|休憩|休み|レスト|rest|off)(?![a-z])/gi, (m, a, b) => {
    push(m);
    cycle = true;
    return `${+a + +b}秒`;
  });

  // 「8〜10回」「30秒〜1分」「1分〜1分30秒」のような幅は、控えめに少ないほうを採用して、幅は補足に残す
  const SPAN = '\\d+(?:\\.\\d+)?\\s*(?:時間|分|秒)(?:\\s*\\d+\\s*(?:分|秒))?';
  s = s.replace(new RegExp(`(${SPAN})\\s*[${DASH}]\\s*(${SPAN})`, 'g'), (_, a, b) => {
    push(`${a}〜${b}`);
    return a;
  });
  s = s.replace(new RegExp(`${NUM}\\s*(${UNIT})?\\s*[${DASH}]\\s*${NUM}\\s*(${UNIT})`, 'gi'), (m, a, u1, b, u2) => {
    // 「40kg - 10回」のように単位がちがうものは、幅ではなく区切りの線
    if (u1 && u1.toLowerCase() !== u2.toLowerCase() && !(isTimeUnit(u1) && isTimeUnit(u2))) return m;
    push(`${a}${u1 || ''}〜${b}${u2}`);
    return `${a}${u1 || u2}`;
  });
  // 「x 2〜3」のように掛ける数に幅があるときも、少ないほう
  s = s.replace(new RegExp(`(${TIMES}\\s*)(\\d+)\\s*[${DASH}]\\s*(\\d+)(?![\\d.])`, 'g'), (_, pre, a, b) => {
    push(`x ${a}〜${b}`);
    return `${pre}${a}`;
  });

  const runLike = RUN_RE.test(s);
  const medLike = MED_RE.test(s);
  const q = {};

  cut(/自重/, () => {});
  cut(/\d+\s*歩(?![きくい行])/g, (m) => push(m)); // 歩数は記録の項目にないので補足に残す
  cut(new RegExp(`(?:\\+\\s*)?${NUM}\\s*(?:kgs?|キログラム)`, 'i'), (_, a) => (q.weight = +a));
  if (!runLike) cut(new RegExp(`${NUM}\\s*キロ(?!メートル)`), (_, a) => (q.weight = +a));
  cut(new RegExp(`${NUM}\\s*(?:km|キロメートル|キロ)`, 'i'), (_, a) => (q.km = +a));
  if (runLike && q.km == null) {
    cut(new RegExp(`${NUM}\\s*(?:メートル|m(?![a-z]))`, 'i'), (_, a) => (q.km = +a / 1000));
  }
  // 「3 x 60秒」のように、セット数を先に書いた長さ
  cut(new RegExp(`(?:^|\\s)(\\d{1,2})\\s*${TIMES}\\s*(?=${NUM}\\s*(?:時間|分|秒))`), (_, a) => (q.sets = +a));
  // q.long … 長さを「分」や「時間」で書いてある（「秒」だけで書いたものと区別して、あとで種類を決めるのに使う）
  cut(new RegExp(`${NUM}\\s*時間(\\s*半)?`), (_, a, half) => {
    q.sec = (q.sec || 0) + a * 3600 + (half ? 1800 : 0);
    q.long = true;
  });
  cut(new RegExp(`${NUM}\\s*(?:分間?|min(?:utes?|s)?(?![a-z]))`, 'i'), (_, a) => {
    q.sec = (q.sec || 0) + a * 60;
    q.long = true;
  });
  cut(new RegExp(`${NUM}\\s*(?:秒間?|sec(?:onds?|s)?(?![a-z])|s(?![a-z]))`, 'i'), (_, a) => (q.sec = (q.sec || 0) + +a));
  if (q.sec == null) {
    // 28:30 → 28分30秒、1:05:00 → 1時間5分
    cut(/(\d{1,3}):(\d{2})(?::(\d{2}))?(?!\s*\/)/, (_, a, b, c) => {
      q.sec = c != null ? a * 3600 + b * 60 + +c : a * 60 + +b;
      q.long = true;
    });
  }
  const REPS = '(?:回|reps?(?![a-z])|レップ)';
  const SETS = '(?:セット|sets?(?![a-z])|周|ラウンド|rounds?(?![a-z]))';
  // 「60 x 5 x 3」「60 x 5回 x 3セット」のように3つ続くときは 重さ × 回数 × セット数
  if (q.weight == null && q.km == null && q.sec == null && !runLike && !medLike) {
    cut(new RegExp(`${NUM}\\s*${TIMES}\\s*(\\d+)\\s*${REPS}?\\s*${TIMES}\\s*(\\d+)(?![\\d.])\\s*${SETS}?`, 'i'), (_, a, b, c) => {
      q.weight = +a;
      q.reps = +b;
      q.sets = +c;
    });
  }
  // 「10回 x 3」: 回数のすぐあとの掛け算はセット数
  if (q.reps == null) {
    cut(new RegExp(`(\\d+)\\s*${REPS}\\s*${TIMES}\\s*(\\d+)(?![\\d.])\\s*${SETS}?`, 'i'), (_, a, b) => {
      q.reps = +a;
      q.sets = +b;
    });
  }
  // 「3 x 10回」は 3セット × 10回。「10 x 3回」は 10回 × 3、「60 x 5回」は 60kg × 5回 とみなす
  if (q.reps == null) {
    cut(new RegExp(`${NUM}\\s*${TIMES}\\s*(\\d+)\\s*${REPS}`, 'i'), (_, a, b) => {
      const first = +a;
      const second = +b;
      const whole = Number.isInteger(first);
      if (whole && first <= 6) {
        q.sets = first;
        q.reps = second;
      } else if (whole && second <= 6 && first <= 30) {
        q.reps = first;
        q.sets = second;
      } else if (q.weight == null) {
        q.weight = first;
        q.reps = second;
      } else {
        q.reps = second;
        q.sets = Math.round(first);
      }
    });
  }
  if (q.reps == null) cut(new RegExp(`(\\d+)\\s*${REPS}`, 'i'), (_, a) => (q.reps = +a));
  if (q.sets == null) cut(new RegExp(`(\\d+)\\s*(?:${SETS}|本(?!目))`, 'i'), (_, a) => (q.sets = +a));
  if (q.reps == null) {
    // 「5x5」「10 × 3」のように単位のない書き方は 回数 x セット数。
    // ただし「3 x 10」のように前のほうが小さいときは、セット数 x 回数 の書き方とみなす
    cut(/(\d+)\s*[x×✕*]\s*(\d+)(?!\s*[\d.]*\s*(?:kg|km|回|分|秒))/i, (_, a, b) => {
      const setsFirst = +a < +b && +a <= 6;
      q.reps = setsFirst ? +b : +a;
      if (q.sets == null) q.sets = setsFirst ? +a : +b;
    });
  }
  if (q.sets == null) cut(/(?:^|\s)[x×✕*]\s*(\d+)(?!\d)/i, (_, a) => (q.sets = +a));
  // 使われなかった「x 2」（「10kg x 2」のダンベル2個など）は、名前に残さず補足にまわす
  cut(/(?:^|\s)[x×✕*]\s*\d+(?![\d.]|\S)/g, (m) => push(m.trim()));

  let name = s
    .replace(/(?:^|\s)[x×✕*](?=\s|$)/gi, ' ')
    .replace(/ずつ/g, ' ')
    .replace(/\s+/g, ' ')
    // 数値を抜いたあとに残った助詞（「10回を3セット」の「を」など）
    .replace(/(?:^|\s)(?:を|で|に|の|は|が|と)(?=\s|$)/g, ' ')
    .replace(/\s+/g, ' ')
    .replace(/^[\s:,、。\/・\-–—−=→+*_〜~@]+|[\s:,、。\/・\-–—−=→+*_〜~@]+$/g, '')
    .replace(/を$/, '') // 「スクワットを10回」
    .trim();
  const side = name.match(/\s*(左右各|左右|両側|片側各|片足各|片脚各|片手各|片側|片足|片脚|片手|各)$/);
  if (side && side.index > 0) {
    notes.unshift(side[1]);
    name = name.slice(0, side.index).trim();
  }

  const note = notes.join('、');
  const asNote = () => ({ kind: 'note', text: original, detail: '', note: '' });

  if (medLike) {
    const minutes = q.sec != null ? Math.max(1, Math.round(q.sec / 60)) : null;
    return { kind: 'meditation', name: '瞑想', minutes, detail: '', note };
  }

  if (runLike) {
    let km = q.km != null ? q.km : null;
    let sec = q.sec != null ? q.sec : null;
    let detail = '';
    if (q.sets > 1) {
      // 「400m x 5」「1分 x 5」は1本ぶんの書き方なので、合計に直す
      const one = [km != null ? `${fmtNum(km)}km` : '', sec != null ? fmtDuration(sec) : ''].filter(Boolean).join(' ');
      detail = one ? `${one} x ${q.sets}` : `${q.sets}本`;
      if (km != null) km *= q.sets;
      if (sec != null) sec *= q.sets;
    }
    // 「ランニング ゆっくり」「ダッシュ 5本目は全力」の後ろのような添え書きは、種目の名前に入れない
    let runName = name || 'ランニング';
    let runNote = note;
    const words = runName.split(' ');
    const at = words.findIndex((w) => RUN_RE.test(w));
    if (at >= 0 && at < words.length - 1) {
      runName = words.slice(0, at + 1).join(' ');
      runNote = [words.slice(at + 1).join(' '), note].filter(Boolean).join('、');
    }
    return {
      kind: 'run',
      name: runName,
      distanceKm: km != null ? Math.round(km * 1000) / 1000 : null,
      durationSec: sec != null ? Math.round(sec) : null,
      detail,
      note: runNote,
    };
  }

  // 姿勢を保つ種目（プランクなど）は、筋トレとして「1セットあたりの秒数 x セット数」で受け取る。
  // アプリが書き出す「プランク 60秒 x 3」の行を、そのまま同じ記録として読み戻せるようにするため。
  // 回数や距離がなく、長さだけが書いてある行のうち、次のどれかに当てはまるもの：
  //   ・名前がそれらしい（プランク、キープ など。決め方は exercise.js の looksTimed）
  //   ・秒で書いた長さにセット数が付いている（「サイドブリッジ 30秒 x 2」）
  //   ・重りを持っていて、長さが10分まで（「ファーマーズキャリー 20kg 30秒 x 3」）
  // 「ストレッチ 10分 x 2」のように分で書いたものや、「20秒オン10秒オフ x 8」のような運動と休憩のくり返しは、
  // 下で、合計の時間の「その他」にする
  const timeOnly = q.sec != null && q.reps == null && q.km == null;
  const held = looksTimed(name) || (q.sets != null && !q.long) || (q.weight != null && q.sec <= 600);
  if (timeOnly && name && q.sec >= 1 && !cycle && held) {
    return {
      kind: 'strength',
      name,
      weightKg: q.weight != null ? q.weight : null,
      reps: null,
      holdSec: Math.round(q.sec),
      sets: q.sets != null ? q.sets : 1,
      detail: '',
      note,
    };
  }

  const setsOnly = q.sets != null && q.sec == null && q.km == null;
  if (q.weight != null || q.reps != null || setsOnly) {
    if (!name) return asNote();
    return {
      kind: 'strength',
      name,
      weightKg: q.weight != null ? q.weight : null,
      reps: q.reps != null ? q.reps : null,
      holdSec: null,
      sets: q.sets != null ? q.sets : q.reps != null ? 1 : null,
      detail: '',
      note,
    };
  }

  if (q.sec != null || q.km != null) {
    if (!name) return asNote();
    const detail = [];
    let sec = q.sec != null ? q.sec : null;
    if (sec != null && q.sets > 1) {
      detail.push(`${fmtDuration(sec)} x ${q.sets}`);
      sec *= q.sets;
    }
    if (q.km != null) detail.push(`${fmtNum(q.km)}km`);
    return {
      kind: 'other',
      name,
      durationSec: sec != null ? Math.round(sec) : null,
      detail: detail.join('、'),
      note,
    };
  }

  return asNote();
}

// 「- 」のない行を項目として受け取ってよいか。説明の文や見出しを項目にしないよう、
// 短くて、文らしくなく、数値が読めて、名前のあるものに限る
const LOOSE_STOP = /繰り返|くり返|行う|する|して|こと|よう|各種目|全種目|[。!?:]$|\d{1,2}\s*\/\s*\d{1,2}|曜|\d\s*日/;
const LOOSE_LABEL = /^(?:合計|計|所要|目安|時間|休憩|レスト|セット間|インターバル$|目標|期間|頻度|週|毎日|毎週|全体|トータル|total|体重|睡眠|起床|就寝)/i;

function looseItem(line) {
  if (line.length > 40 || STRONG_MARK.test(line) || /^[|>]/.test(line)) return null;
  if (PROSE_RE.test(line) || LOOSE_STOP.test(line)) return null;
  const item = parseItem(line);
  if (!item || item.kind === 'note') return null;
  if (item.kind !== 'meditation' && (!item.name || item.name.length < 2 || LOOSE_LABEL.test(item.name))) return null;
  return item;
}

// 貼り付けられたメニューを読み取る。
// 戻り値: { blocks: [{ date: 'YYYY-MM-DD' | null, items: [...] }], skipped: [項目にしなかった行], comment: 文字列 }
// comment は、項目にしなかった行（トレーナーのコメントやアドバイス）を、書かれた順につないだもの。
// 段落の切れ目や、あいだにメニューをはさんだところは、空行ひとつで区切る
export function parseMenu(text, { today: base = ymd() } = {}) {
  const blocks = [];
  const skipped = [];
  const comment = [];
  let gap = false; // 直前のコメントの行とのあいだに、空行やメニューの行があった
  let cur = null;
  let lastDate = null; // 直前の見出しの日付

  // 丸数字（①②…）で始まる行は、ふつうの箇条書きと同じに扱う
  const tidy = (raw) =>
    raw
      .replace(/^\s*[\u2460-\u2473]\s*/, '- ')
      .normalize('NFKC')
      .trim();
  const rawLines = String(text || '').replace(/\r\n?/g, '\n').split('\n');
  // 文字を選んでコピーすると、行頭の「- 」が消えることがある。
  // 箇条書きの行がひとつもないときは、数値のはっきり読める短い行を項目として受け取る
  const noBullets = !rawLines.some((raw) => BULLET_RE.test(tidy(raw)));

  for (const rawLine of rawLines) {
    const line = tidy(rawLine);
    if (!line || /^`{3}/.test(line) || /^[-=_*]{3,}$/.test(line)) {
      gap = true;
      continue;
    }

    const head = parseDateHeader(line, base);
    if (head) {
      gap = true;
      let date = head.date;
      if (head.weekday != null) {
        // 曜日だけの見出しは、今日以降（前の見出しがあればその次の日以降）でいちばん近いその曜日
        date = nextWeekday(lastDate ? addDays(lastDate, 1) : base, head.weekday);
      }
      if (date) lastDate = date;
      cur = { date, items: [] };
      blocks.push(cur);
      continue;
    }

    const bullet = line.match(BULLET_RE);
    if (!bullet) {
      const loose = noBullets ? looseItem(line) : null;
      if (!loose) {
        skipped.push(rawLine.trim());
        // コメントは読むためのものなので、見出しや強調の記号（#、>、**、`）だけ取りのぞく
        const said = rawLine
          .trim()
          .replace(/^(?:#{1,6}|>+)\s*/, '')
          .replace(/\*\*|__|`/g, '')
          .trim();
        if (said) {
          if (gap && comment.length) comment.push('');
          comment.push(said);
          gap = false;
        }
        continue;
      }
      gap = true;
      if (!cur) {
        cur = { date: null, items: [] };
        blocks.push(cur);
      }
      cur.items.push(loose);
      continue;
    }
    gap = true;
    const body = line.slice(bullet[0].length).replace(/^\[[ xX✓✔]?\]\s*/, '').trim();
    const item = body ? parseItem(body) : null;
    if (!item) continue;
    if (item.kind === 'note') {
      // メモはそのまま見せるものなので、全角のかっこなどを元の書き方のまま残す
      const raw = rawLine.trim();
      const rb = raw.match(BULLET_RE);
      const text = rb
        ? raw
            .slice(rb[0].length)
            .replace(/^\[[ xX✓✔]?\]\s*/, '')
            .replace(/\*\*|__|`/g, '')
            .replace(/\s+/g, ' ')
            .trim()
        : '';
      if (text) item.text = text;
    }
    if (!cur) {
      cur = { date: null, items: [] };
      blocks.push(cur);
    }
    cur.items.push(item);
  }

  return { blocks: blocks.filter((b) => b.items.length), skipped, comment: comment.join('\n') };
}
