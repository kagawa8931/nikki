// JSON での書き出しと読み込み。
//
// 書き出すファイルの形（schemaVersion 1）:
// {
//   "app": "nikki", "schemaVersion": 1, "exportedAt": "...",
//   "settings": {...},
//   "diary":       [{ date, text, updatedAt }],
//   "meditations": [{ id, date, minutes, note, startedAt, createdAt, updatedAt }],
//   "workouts":    [{ id, date, kind: "strength"|"run"|"other", name, ... }],  ← 種類ごとの項目は js/exercise.js を参照
//   "plans":       [{ date, items: [...] }],                               ← トレーナーから受け取ったメニュー
//   "library":     { syncedAt, exportedAt, source, books: [{ id, title, author, translator, kind, edition, format, start, end, review, createdAt, updatedAt }] },
//                                                                          ← 読書記録アプリから取り込んだ本（写し）。js/library.js を参照
//   "books":       [{ id, title, author, createdAt, updatedAt }],          ← 以前の版で、日記アプリに直接登録していた本
//   "readingLogs": [{ id, date, bookId, pages, createdAt, updatedAt }],    ← 以前の版で入れていたページ数（bookId で books を指す）
//   "photos":      [{ date, type, width, height, updatedAt, dataUrl }]
// }

import * as db from './db.js';
import { cleanWorkout as cleanRecord, KINDS } from './exercise.js';
import { cleanBook as cleanLibraryBook } from './library.js';
import { DEFAULT_SETTINGS, PLAN_COMMENT_MAX, reload, state, updateSettings } from './store.js';
import { isYmd, nowIso, today, uid } from './util.js';

export const SCHEMA_VERSION = 1;

function bytesToDataUrl(bytes, type) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(new Blob([bytes], { type }));
  });
}

function dataUrlToBytes(dataUrl) {
  const comma = dataUrl.indexOf(',');
  if (!dataUrl.startsWith('data:') || comma < 0) throw new Error('写真のデータが壊れています');
  const type = (dataUrl.slice(5, comma).split(';')[0] || 'image/jpeg').trim();
  const bin = atob(dataUrl.slice(comma + 1));
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return { bytes: bytes.buffer, type };
}

// ---------------------------------------------------------------- 書き出し

export async function buildBackup({ includePhotos = true, onProgress } = {}) {
  const head = {
    app: 'nikki',
    schemaVersion: SCHEMA_VERSION,
    exportedAt: nowIso(),
    settings: state.settings,
    diary: [...state.diary.values()].sort((a, b) => (a.date < b.date ? -1 : 1)),
    meditations: state.meditations,
    workouts: state.workouts,
    plans: [...state.plans.values()].sort((a, b) => (a.date < b.date ? -1 : 1)),
    library: state.library.books.length ? state.library : undefined,
    books: state.books,
    readingLogs: state.readingLogs,
  };
  const json = JSON.stringify(head, null, 2);
  // 写真は1枚ずつ、かたまり（Blob）にして足していく。
  // 全部の写真をひとつの長い文字列として抱えると、枚数が増えたときにメモリが足りなくなるため
  const parts = [json.slice(0, json.lastIndexOf('}')).replace(/\s+$/, ''), ',\n  "photos": ['];
  let photos = 0;
  if (includePhotos) {
    const dates = [...state.photoDates].sort();
    for (let i = 0; i < dates.length; i++) {
      const p = await db.get('photos', dates[i]);
      if (p && p.bytes) {
        const dataUrl = await bytesToDataUrl(p.bytes, p.type);
        const row = { date: p.date, type: p.type, width: p.width, height: p.height, updatedAt: p.updatedAt, dataUrl };
        parts.push(new Blob([`${photos ? ',' : ''}\n    ${JSON.stringify(row)}`]));
        photos++;
      }
      if (onProgress) onProgress(i + 1, dates.length);
    }
  }
  parts.push(photos ? '\n  ]\n}\n' : ']\n}\n');
  return {
    blob: new Blob(parts, { type: 'application/json' }),
    filename: `nikki-backup-${today()}.json`,
    counts: { ...countsOf(head), photos },
  };
}

function countsOf(d) {
  const n = (v) => (Array.isArray(v) ? v.length : 0);
  return {
    diary: n(d.diary),
    photos: n(d.photos),
    meditations: n(d.meditations),
    workouts: n(d.workouts),
    plans: n(d.plans),
    library: n(d.library && d.library.books),
    books: n(d.books),
    readingLogs: n(d.readingLogs),
  };
}

// ---------------------------------------------------------------- 読み込み

// ファイルの中身を確かめて、件数のまとめを返す。違うファイルなら例外
export function inspectBackup(data) {
  if (!data || typeof data !== 'object' || data.app !== 'nikki') {
    throw new Error('このアプリで書き出したファイルではないようです');
  }
  if (typeof data.schemaVersion === 'number' && data.schemaVersion > SCHEMA_VERSION) {
    throw new Error('新しいバージョンのアプリで書き出されたファイルです。アプリを更新してから読み込んでください');
  }
  return { exportedAt: typeof data.exportedAt === 'string' ? data.exportedAt : null, counts: countsOf(data) };
}

const str = (v, max = 4000) => (typeof v === 'string' ? v.slice(0, max) : '');
const num = (v) => (typeof v === 'number' && isFinite(v) && v >= 0 ? v : null);
const arr = (v) => (Array.isArray(v) ? v : []);
const stamp = (v) => str(v, 40) || nowIso();

function cleanDiary(e) {
  if (!e || !isYmd(e.date) || typeof e.text !== 'string' || !e.text.trim()) return null;
  return { date: e.date, text: e.text.slice(0, 200000), updatedAt: stamp(e.updatedAt) };
}

function cleanMeditation(m) {
  if (!m || !isYmd(m.date) || !(num(m.minutes) > 0)) return null;
  return {
    id: str(m.id, 80) || uid(),
    date: m.date,
    minutes: Math.round(m.minutes),
    note: str(m.note),
    startedAt: str(m.startedAt, 40) || null,
    createdAt: stamp(m.createdAt),
    updatedAt: stamp(m.updatedAt),
  };
}

function cleanWorkout(w) {
  if (!w || !isYmd(w.date) || !KINDS.some(([kind]) => kind === w.kind)) return null;
  // 種類ごとの項目（重さ・回数・秒数・距離・時間）は、アプリで記録するときと同じ決まりでそろえる
  return {
    id: str(w.id, 80) || uid(),
    ...cleanRecord({ ...w, name: str(w.name, 200), note: str(w.note) }),
    createdAt: stamp(w.createdAt),
    updatedAt: stamp(w.updatedAt),
  };
}

// トレーナーから受け取ったメニュー
function cleanPlan(p) {
  if (!p || !isYmd(p.date) || !Array.isArray(p.items)) return null;
  const kinds = ['strength', 'run', 'other', 'meditation', 'note'];
  const items = p.items
    .filter((it) => it && kinds.includes(it.kind))
    .map((it) => ({
      id: str(it.id, 80) || uid(),
      kind: it.kind,
      name: str(it.name, 200),
      text: str(it.text, 500),
      weightKg: num(it.weightKg),
      reps: num(it.reps),
      holdSec: num(it.holdSec), // プランクのように秒数で数える種目（1セットあたりの秒数）
      sets: num(it.sets),
      distanceKm: num(it.distanceKm),
      durationSec: num(it.durationSec),
      minutes: num(it.minutes),
      detail: str(it.detail, 500),
      note: str(it.note, 500),
      done: !!it.done,
      recordId: str(it.recordId, 80) || null,
      recordType: it.recordType === 'meditation' || it.recordType === 'workout' ? it.recordType : null,
    }));
  if (!items.length) return null;
  return { date: p.date, items, comment: str(p.comment, PLAN_COMMENT_MAX), importedAt: stamp(p.importedAt), updatedAt: stamp(p.updatedAt) };
}

function cleanBook(b) {
  if (!b || typeof b.title !== 'string' || !b.title.trim()) return null;
  // 知らない項目（読書記録アプリが足したものなど）は捨てずにそのまま持っておく
  return { ...b, id: str(b.id, 80) || uid(), title: b.title.trim().slice(0, 300), author: str(b.author, 300), createdAt: stamp(b.createdAt), updatedAt: stamp(b.updatedAt) };
}

function cleanLog(l) {
  if (!l || !isYmd(l.date) || !(num(l.pages) > 0)) return null;
  // 本と同じく、知らない項目はそのまま持っておく
  return {
    ...l,
    id: str(l.id, 80) || uid(),
    date: l.date,
    bookId: str(l.bookId, 80) || null,
    pages: Math.round(l.pages),
    createdAt: stamp(l.createdAt),
    updatedAt: stamp(l.updatedAt),
  };
}

// 読書記録アプリから取り込んだ本（写し）。中身がなければ null
function cleanLibrary(lib) {
  if (!lib || typeof lib !== 'object' || !Array.isArray(lib.books)) return null;
  const ids = new Set();
  const books = [];
  lib.books.forEach((raw, i) => {
    const book = cleanLibraryBook(raw, i);
    if (!book || ids.has(book.id)) return;
    ids.add(book.id);
    books.push(book);
  });
  if (!books.length) return null;
  return { books, syncedAt: stamp(lib.syncedAt), exportedAt: str(lib.exportedAt, 40) || null, source: str(lib.source, 20) || null };
}

function cleanPhoto(p) {
  if (!p || !isYmd(p.date) || typeof p.dataUrl !== 'string') return null;
  try {
    const { bytes, type } = dataUrlToBytes(p.dataUrl);
    if (!/^image\//.test(type) || !bytes.byteLength) return null;
    return { date: p.date, type, width: num(p.width) || 0, height: num(p.height) || 0, bytes, updatedAt: stamp(p.updatedAt) };
  } catch (e) {
    return null;
  }
}

const newer = (incoming, existing) => !existing || String(incoming.updatedAt || '') > String(existing.updatedAt || '');

// mode: 'merge'（いまのデータに足す。同じものは新しいほうを残す）/ 'replace'（すべて入れ替える）
export async function restoreBackup(data, mode = 'merge') {
  inspectBackup(data);
  const replace = mode === 'replace';
  const incoming = {
    diary: arr(data.diary).map(cleanDiary).filter(Boolean),
    meditations: arr(data.meditations).map(cleanMeditation).filter(Boolean),
    workouts: arr(data.workouts).map(cleanWorkout).filter(Boolean),
    plans: arr(data.plans).map(cleanPlan).filter(Boolean),
    books: arr(data.books).map(cleanBook).filter(Boolean),
    readingLogs: arr(data.readingLogs).map(cleanLog).filter(Boolean),
  };
  const existing = {
    diary: state.diary,
    meditations: new Map(state.meditations.map((x) => [x.id, x])),
    workouts: new Map(state.workouts.map((x) => [x.id, x])),
    plans: state.plans,
    books: new Map(state.books.map((x) => [x.id, x])),
    readingLogs: new Map(state.readingLogs.map((x) => [x.id, x])),
  };
  const keyOf = { diary: 'date', meditations: 'id', workouts: 'id', plans: 'date', books: 'id', readingLogs: 'id' };

  const ops = [];
  if (replace) for (const store of [...Object.keys(incoming), 'photos']) ops.push({ store, clear: true });
  for (const [store, rows] of Object.entries(incoming)) {
    if (store === 'readingLogs' && !replace) continue; // 下でまとめて扱う
    for (const row of rows) {
      if (replace || newer(row, existing[store].get(row[keyOf[store]]))) ops.push({ store, put: row });
    }
  }
  // 読書は1日に1件。足すときに同じ日の記録がすでにあれば（別の端末で入れた場合など）、新しいほうだけ残す
  if (!replace) {
    const byDate = new Map(state.readingLogs.map((x) => [x.date, x]));
    for (const row of incoming.readingLogs) {
      const sameDay = byDate.get(row.date);
      if (!newer(row, existing.readingLogs.get(row.id) || sameDay)) continue;
      if (sameDay && sameDay.id !== row.id) ops.push({ store: 'readingLogs', del: sameDay.id });
      ops.push({ store: 'readingLogs', put: row });
      byDate.set(row.date, row);
    }
  }
  // 読書記録の写しは丸ごと1つ。入れ替えるときはファイルのものにし、足すときは取り込んだ時刻の新しいほうを残す
  const library = cleanLibrary(data.library);
  if (replace) ops.push(library ? { store: 'meta', put: { key: 'library', value: library } } : { store: 'meta', del: 'library' });
  else if (library && (!state.library.books.length || String(library.syncedAt) > String(state.library.syncedAt || ''))) {
    ops.push({ store: 'meta', put: { key: 'library', value: library } });
  }
  let photos = 0;
  try {
    await db.batch(ops);

    // 写真は大きいので1枚ずつ
    for (const p of arr(data.photos)) {
      const photo = cleanPhoto(p);
      if (!photo) continue;
      if (!replace && state.photoDates.has(photo.date)) {
        const cur = await db.get('photos', photo.date);
        if (!newer(photo, cur)) continue;
      }
      await db.put('photos', photo);
      photos++;
    }

    if (replace && data.settings && typeof data.settings === 'object') {
      const s = {};
      for (const k of Object.keys(DEFAULT_SETTINGS)) if (k in data.settings) s[k] = data.settings[k];
      await db.put('meta', { key: 'settings', value: { ...DEFAULT_SETTINGS, ...s } });
    }
  } finally {
    // 途中で失敗しても、そこまでに入った分が画面に出るようにする
    await reload();
  }
  return { photos };
}

export async function markBackedUp() {
  await updateSettings({ lastBackupAt: nowIso() });
}
