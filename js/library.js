// 読書記録アプリから取り込んだ本（写し）を扱う。
//
// 読書の入力は読書記録アプリで行い、この日記アプリはその写しを受け取って、日ごとに見せるだけにしている。
// 写しは取り込むたびに丸ごと入れ替える（日記アプリ側では本を直さない）ので、ずれが残らない。
// ここには、画面にも保存先にも触れない計算だけを置く（tests/run.js で確かめられるように）。
//
// 本1冊の形（読書記録アプリの項目と同じ）:
//   { id, title, author, translator, kind, edition, format: 'paper'|'ebook'|'', start, end, review, createdAt, updatedAt }
//   kind は本の種類（「小説」「新書」など。読書記録アプリで付けていなければ空文字）
//   start / end は "YYYY-MM-DD"（わからなければ空文字）、createdAt / updatedAt は数値（ミリ秒）

import { diffDays, isYmd } from './util.js';

const cmp = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
const text = (v, max) => (typeof v === 'string' ? v : v == null ? '' : String(v)).slice(0, max);
// 1行の項目。改行やタブは空白にするが、題名の中の空白（全角も）は読書記録アプリのまま残す
const line = (v, max) => text(v, max).replace(/[\r\n\t]+/g, ' ').trim();
const day = (v) => {
  const s = text(v, 10).trim();
  return isYmd(s) ? s : '';
};
const stamp = (v) => {
  if (typeof v === 'number' && isFinite(v)) return v;
  const t = typeof v === 'string' ? Date.parse(v) : NaN;
  return isFinite(t) ? t : 0;
};

const FORMAT_KEY = { paper: 'paper', ebook: 'ebook', 紙の本: 'paper', 電子書籍: 'ebook' };

// 外から来た1冊分を、決まった形にそろえる。本として読めなければ null
export function cleanBook(raw, index = 0) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const title = line(raw.title, 300);
  const author = line(raw.author, 300);
  const start = day(raw.start);
  const end = day(raw.end);
  const review = text(raw.review, 100000).replace(/\r\n?/g, '\n').replace(/^\s*\n/, '').replace(/\s+$/, '');
  if (!title && !author && !start && !end && !review) return null;
  return {
    id: line(raw.id, 120) || `row-${index + 1}`,
    title: title || '無題',
    author,
    translator: line(raw.translator, 300),
    kind: line(raw.kind, 40),
    edition: line(raw.edition, 100),
    format: FORMAT_KEY[text(raw.format, 20).trim()] || '',
    start,
    end,
    review,
    createdAt: stamp(raw.createdAt),
    updatedAt: stamp(raw.updatedAt),
  };
}

// ---------------------------------------------------------------- 読み取り

// 読書記録アプリの「CSVで書き出す」の見出し → 項目名
const CSV_HEAD = { タイトル: 'title', 著者: 'author', 訳者: 'translator', 種類: 'kind', 版: 'edition', 形式: 'format', 読み始め: 'start', 読み終わり: 'end', 感想: 'review' };

// コンマ区切りの表を読む。"…" で囲んだ中の改行・コンマと、"" と書いた引用符に対応
function csvRows(src) {
  const rows = [];
  let row = [];
  let cell = '';
  let quoted = false;
  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (quoted) {
      if (c !== '"') cell += c;
      else if (src[i + 1] === '"') {
        cell += '"';
        i++;
      } else quoted = false;
    } else if (c === '"' && cell === '') quoted = true;
    else if (c === ',') {
      row.push(cell);
      cell = '';
    } else if (c === '\n' || c === '\r') {
      if (c === '\r' && src[i + 1] === '\n') i++;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
    } else cell += c;
  }
  if (cell !== '' || row.length) {
    row.push(cell);
    rows.push(row);
  }
  return rows.filter((r) => r.some((v) => v.trim() !== ''));
}

// 文字列から短い目印を作る（CSV には本の id がないので、内容から決める）
function hash(s) {
  let h = 5381;
  for (let i = 0; i < s.length; i++) h = ((h * 33) ^ s.charCodeAt(i)) >>> 0;
  return h.toString(36);
}

function fromCsv(src) {
  const rows = csvRows(src);
  const head = rows.length ? rows[0].map((h) => CSV_HEAD[h.trim()] || null) : [];
  if (!head.includes('title') || !head.includes('end')) return null;
  const seen = new Map();
  const total = rows.length - 1;
  const books = [];
  rows.slice(1).forEach((cells, i) => {
    const raw = {};
    head.forEach((key, col) => {
      if (key) raw[key] = cells[col] == null ? '' : cells[col];
    });
    const book = cleanBook(raw, i);
    if (!book) return;
    // 同じ内容の行が2つあっても別の本として数えられるよう、何番目かも目印に入れる
    const base = hash([book.title, book.author, book.start, book.end].join('\u0001'));
    const n = (seen.get(base) || 0) + 1;
    seen.set(base, n);
    book.id = `csv-${base}${n > 1 ? `-${n}` : ''}`;
    // CSV は新しい順に並んでいるので、後ろの行ほど先に登録した本として扱う（同じ日に読み終えた本の順番に使う）
    book.createdAt = total - i;
    books.push(book);
  });
  return { books, exportedAt: null, source: 'csv' };
}

function fromJson(src) {
  // 前後によけいな文字が付いていても、{ … } か [ … ] の部分だけを読む
  const a = src.search(/[{[]/);
  const b = Math.max(src.lastIndexOf('}'), src.lastIndexOf(']'));
  if (a < 0 || b <= a) return null;
  let data;
  try {
    data = JSON.parse(src.slice(a, b + 1));
  } catch (e) {
    return null;
  }
  if (data && !Array.isArray(data) && data.app === 'nikki') {
    throw new Error('これは日記アプリのバックアップです。設定の「JSON を読み込む」から読み込んでください');
  }
  const list = Array.isArray(data) ? data : data && Array.isArray(data.books) ? data.books : null;
  if (!list) return null;
  const ids = new Set();
  const books = [];
  list.forEach((raw, i) => {
    const book = cleanBook(raw, i);
    if (!book || ids.has(book.id)) return;
    ids.add(book.id);
    books.push(book);
  });
  const exportedAt = !Array.isArray(data) && typeof data.exportedAt === 'string' && isFinite(Date.parse(data.exportedAt)) ? data.exportedAt : null;
  return { books, exportedAt, source: 'json' };
}

// 貼り付けた文字やファイルの中身から、本の一覧を読み取る。
// 読書記録アプリの「日記アプリへ渡す」でコピーした文字（JSON）と、「CSVで書き出す」のファイルの両方を受けつける。
// 読めなければ Error を投げる（message はそのまま画面に出せる文章）
export function parseLibrary(input) {
  const src = String(input == null ? '' : input).replace(/^\uFEFF/, '').trim();
  if (!src) throw new Error('中身が空です');
  const result = /^[{[]/.test(src) ? fromJson(src) : fromCsv(src) || fromJson(src);
  if (!result) throw new Error('読書記録アプリのデータではないようです');
  if (!result.books.length) throw new Error('本が1冊も入っていませんでした');
  return result;
}

// ---------------------------------------------------------------- 日ごとに引く

// 読み終えた順（読書記録アプリの並びと同じ：読み終えた日 → 登録した順）
export const byFinish = (a, b) => cmp(a.end, b.end) || a.createdAt - b.createdAt || cmp(a.id, b.id);

// 本の一覧から、日付で引ける索引を作る
export function buildIndex(books) {
  const byEnd = new Map();
  const byStart = new Map();
  const spans = []; // 読み始めた日がわかっている本（「読書中」の判定に使う）
  const no = new Map(); // id → その年の何冊目か
  const push = (map, key, book) => (map.has(key) ? map.get(key).push(book) : map.set(key, [book]));
  const count = {};
  for (const book of books.filter((b) => b.end).sort(byFinish)) {
    push(byEnd, book.end, book);
    const year = book.end.slice(0, 4);
    count[year] = (count[year] || 0) + 1;
    no.set(book.id, count[year]);
  }
  for (const book of books) {
    if (!book.start || (book.end && book.end < book.start)) continue;
    spans.push(book);
    if (book.start !== book.end) push(byStart, book.start, book);
  }
  spans.sort((a, b) => cmp(a.start, b.start) || a.createdAt - b.createdAt || cmp(a.id, b.id));
  for (const list of byStart.values()) list.sort((a, b) => a.createdAt - b.createdAt || cmp(a.id, b.id));
  return { byEnd, byStart, spans, no, total: books.length };
}

// その日の本：読み終えた本・読み始めた本・読んでいる途中の本
// （読み終えていない本は、今日までを「読書中」として数える）
export function booksOn(index, date, todayYmd) {
  const reading = index.spans.filter((b) => b.start < date && (b.end ? date < b.end : date <= todayYmd));
  return { finished: index.byEnd.get(date) || [], started: index.byStart.get(date) || [], reading };
}

// カレンダーで色をつける日：本を読み始めた日と読み終えた日
export function readingDates(index) {
  return new Set([...index.byEnd.keys(), ...index.byStart.keys()]);
}

// 「2025年の12冊目」
export function yearLabel(index, book) {
  const n = index.no.get(book.id);
  return n && book.end ? `${Number(book.end.slice(0, 4))}年の${n}冊目` : '';
}

// 「著者名 / 訳者名 訳」
export const peopleOf = (book) => [book.author, book.translator ? `${book.translator} 訳` : ''].filter(Boolean).join(' / ');

// 読み始めから読み終わりまでの日数（両方わかっているときだけ）
export function spanDays(book) {
  return book.start && book.end && book.end >= book.start ? diffDays(book.end, book.start) + 1 : null;
}

// ---------------------------------------------------------------- 取り込みの前後の違い

const FIELDS = ['title', 'author', 'translator', 'kind', 'edition', 'format', 'start', 'end', 'review'];

export function diffLibrary(prev, next) {
  const before = new Map(prev.map((b) => [b.id, b]));
  let added = 0;
  let changed = 0;
  for (const book of next) {
    const old = before.get(book.id);
    if (!old) added++;
    else if (FIELDS.some((k) => (old[k] || '') !== (book[k] || ''))) changed++;
    before.delete(book.id);
  }
  return { added, changed, removed: before.size, total: next.length };
}
