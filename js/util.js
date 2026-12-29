// 共通の小さな道具：日付、書式、HTMLの組み立て

export const pad2 = (n) => String(n).padStart(2, '0');

// ---- 日付（すべて端末のローカル時刻で "YYYY-MM-DD" の文字列として扱う） ----

export function ymd(d = new Date()) {
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}
export const today = () => ymd(new Date());
export const nowIso = () => new Date().toISOString();

export function parseYmd(s) {
  const [y, m, d] = s.split('-').map(Number);
  return new Date(y, m - 1, d);
}

export function isYmd(s) {
  if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  return ymd(parseYmd(s)) === s;
}

export function addDays(s, n) {
  const d = parseYmd(s);
  d.setDate(d.getDate() + n);
  return ymd(d);
}

export function diffDays(a, b) {
  return Math.round((parseYmd(a) - parseYmd(b)) / 86400000);
}

export const WEEKDAYS = ['日', '月', '火', '水', '木', '金', '土'];
export const weekdayOf = (s) => WEEKDAYS[parseYmd(s).getDay()];

// weekStart: 0 = 日曜はじまり, 1 = 月曜はじまり
export function startOfWeek(s, weekStart = 1) {
  const d = parseYmd(s);
  d.setDate(d.getDate() - ((d.getDay() - weekStart + 7) % 7));
  return ymd(d);
}
export const startOfMonth = (s) => s.slice(0, 8) + '01';
export function endOfMonth(s) {
  const d = parseYmd(startOfMonth(s));
  d.setMonth(d.getMonth() + 1);
  d.setDate(0);
  return ymd(d);
}
export function addMonths(s, n) {
  const d = parseYmd(startOfMonth(s));
  d.setMonth(d.getMonth() + n);
  return ymd(d);
}

// ---- 書式 ----

// 12月29日(火)
export function fmtDate(s, { year = false, wd = true } = {}) {
  const d = parseYmd(s);
  const y = year ? `${d.getFullYear()}年` : '';
  const w = wd ? `(${WEEKDAYS[d.getDay()]})` : '';
  return `${y}${d.getMonth() + 1}月${d.getDate()}日${w}`;
}
// 12/29
export function fmtShort(s) {
  const d = parseYmd(s);
  return `${d.getMonth() + 1}/${d.getDate()}`;
}
export function relDay(s, base = today()) {
  const n = diffDays(s, base);
  return n === 0 ? '今日' : n === -1 ? '昨日' : n === 1 ? '明日' : null;
}

// 40 → "40", 42.5 → "42.5"（余計な 0 や誤差を出さない）
export function fmtNum(n, digits = 2) {
  if (n == null || !isFinite(n)) return '';
  const p = 10 ** digits;
  return String(Math.round(n * p) / p);
}

// 分 → "45分" / "2時間15分"
export function fmtMinutes(min) {
  const m = Math.round(min || 0);
  if (m < 60) return `${m}分`;
  const h = Math.floor(m / 60);
  return m % 60 ? `${h}時間${m % 60}分` : `${h}時間`;
}

// 秒 → "28分30秒" / "1時間5分" / "45秒"
export function fmtDuration(sec) {
  const t = Math.round(sec || 0);
  const h = Math.floor(t / 3600);
  const m = Math.floor((t % 3600) / 60);
  const s = t % 60;
  let out = '';
  if (h) out += `${h}時間`;
  if (m) out += `${m}分`;
  if (s || !out) out += `${s}秒`;
  return out;
}

// タイマー表示用 "09:41" / "1:05:00"
export function fmtClock(sec) {
  const t = Math.max(0, Math.ceil(sec));
  const h = Math.floor(t / 3600);
  const m = Math.floor((t % 3600) / 60);
  const s = t % 60;
  return h ? `${h}:${pad2(m)}:${pad2(s)}` : `${pad2(m)}:${pad2(s)}`;
}

// ペース（1kmあたりの秒）→ "5:42"
export function paceOf(distanceKm, durationSec) {
  if (!distanceKm || !durationSec) return null;
  return durationSec / distanceKm;
}
export function fmtPace(secPerKm) {
  if (!secPerKm || !isFinite(secPerKm)) return '';
  const t = Math.round(secPerKm);
  return `${Math.floor(t / 60)}:${pad2(t % 60)}`;
}

// ---- 入力値 ----

// "４２．５" や "1,000" も数として読む。読めなければ null
export function toNumber(v) {
  if (v == null) return null;
  let s = String(v).normalize('NFKC').trim();
  // 「42,5」のように、小数点をコンマで書く地域の入力（数字キーボードにコンマしか出ないことがある）
  if (/^\d+,\d{1,2}$/.test(s)) s = s.replace(',', '.');
  s = s.replace(/,/g, '').replace(/[^\d.]/g, '');
  if (!s) return null;
  const n = parseFloat(s);
  return isFinite(n) ? n : null;
}

// 種目名の表記ゆれ（全角・半角、空白、大文字小文字）を吸収して比べるためのキー
export function normName(s) {
  return String(s || '').normalize('NFKC').toLowerCase().replace(/[\s・･]/g, '');
}

export function uid() {
  if (typeof crypto !== 'undefined' && crypto.randomUUID) return crypto.randomUUID();
  return 'id-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 10);
}

export function debounce(fn, ms) {
  let timer = null;
  let lastArgs = null;
  const run = () => {
    timer = null;
    const args = lastArgs;
    lastArgs = null;
    if (args) return fn(...args);
  };
  const wrapped = (...args) => {
    lastArgs = args;
    clearTimeout(timer);
    timer = setTimeout(run, ms);
  };
  wrapped.flush = () => {
    if (!timer) return undefined;
    clearTimeout(timer);
    return run();
  };
  wrapped.cancel = () => {
    clearTimeout(timer);
    timer = null;
    lastArgs = null;
  };
  return wrapped;
}

export const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));

// ---- HTMLの組み立て ----
// html`...` に埋め込んだ値は自動でエスケープする。HTMLとして入れたいものだけ raw() で包む。

const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
export const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ESC[c]);

class Raw {
  constructor(s) {
    this.s = s;
  }
  toString() {
    return this.s;
  }
}
export const raw = (s) => new Raw(String(s));

function render(v) {
  if (v == null || v === false || v === true) return '';
  if (v instanceof Raw) return v.s;
  if (Array.isArray(v)) return v.map(render).join('');
  return esc(v);
}

export function html(strings, ...values) {
  let out = strings[0];
  for (let i = 0; i < values.length; i++) out += render(values[i]) + strings[i + 1];
  return new Raw(out);
}
