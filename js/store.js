// アプリの状態。起動時に（写真の中身以外を）すべてメモリに読み込み、
// 変更はメモリ → 端末内の保存先 の順に反映して、画面に知らせる。

import * as db from './db.js';
import { normName, nowIso, uid } from './util.js';

export const DEFAULT_SETTINGS = {
  weekStart: 1, // 0: 日曜はじまり, 1: 月曜はじまり
  timerMinutes: 10,
  timerCustom: false,
  intervalBell: 'none', // none | half | 1 | 2 | 5 | 10（分ごと）
  workoutKind: 'strength',
  lastBackupAt: null,
  hintDismissed: false,
};

export const state = {
  settings: { ...DEFAULT_SETTINGS },
  diary: new Map(), // date → { date, text, updatedAt }
  photoDates: new Set(), // 写真のある日
  meditations: [], // { id, date, minutes, note, startedAt, createdAt, updatedAt }
  workouts: [], // { id, date, kind, name, ... }
  plans: new Map(), // date → { date, items: [...] }
  books: [], // { id, title, author, ... }
  readingLogs: [], // { id, date, bookId, pages, ... }
};

// ---- 変更の通知 ----
// 聞き手には (話題の配列, 変更元) が渡る。話題: diary / photo / meditations / workouts / plans / books / reading / settings / all

const listeners = new Set();
export function subscribe(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}
function emit(topics, origin) {
  for (const fn of [...listeners]) {
    try {
      fn(topics, origin);
    } catch (e) {
      console.error(e);
    }
  }
}

const cmp = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
const sortMeditations = (a, b) => cmp(a.date, b.date) || cmp(a.startedAt || a.createdAt || '', b.startedAt || b.createdAt || '');
const sortWorkouts = (a, b) => cmp(a.date, b.date) || cmp(a.createdAt || '', b.createdAt || '');

// ---- 読み込み ----

export async function load() {
  const [diary, photoKeys, meditations, workouts, plans, books, logs, settings] = await Promise.all([
    db.getAll('diary'),
    db.getAllKeys('photos'),
    db.getAll('meditations'),
    db.getAll('workouts'),
    db.getAll('plans'),
    db.getAll('books'),
    db.getAll('readingLogs'),
    db.get('meta', 'settings'),
  ]);
  state.diary = new Map(diary.map((e) => [e.date, e]));
  state.photoDates = new Set(photoKeys);
  state.meditations = meditations.sort(sortMeditations);
  state.workouts = workouts.sort(sortWorkouts);
  state.plans = new Map(plans.map((p) => [p.date, p]));
  state.books = books.sort((a, b) => cmp(a.createdAt || '', b.createdAt || ''));
  state.readingLogs = logs.sort((a, b) => cmp(a.date, b.date));
  state.settings = { ...DEFAULT_SETTINGS, ...(settings ? settings.value : {}) };
}

export async function reload() {
  await load();
  emit(['all']);
}

// 記録の保存に失敗したときは、画面に出ている内容を保存先の実際の中身に合わせ直す。
// （画面にだけ残って、実は保存されていない記録ができないようにする）
async function commit(work) {
  try {
    return await work;
  } catch (err) {
    try {
      await reload();
    } catch (e) {
      // 読み直せないときは、そのまま失敗を知らせる
    }
    throw err;
  }
}

// ---- 参照 ----

export const diaryOn = (date) => state.diary.get(date) || null;
export const meditationsOn = (date) => state.meditations.filter((m) => m.date === date);
export const workoutsOn = (date) => state.workouts.filter((w) => w.date === date);
export const readingOn = (date) => state.readingLogs.find((l) => l.date === date) || null;
export const planOn = (date) => state.plans.get(date) || null;
export const bookOf = (id) => state.books.find((b) => b.id === id) || null;

export function planItem(date, itemId) {
  const plan = state.plans.get(date);
  return plan ? plan.items.find((i) => i.id === itemId) || null : null;
}

// カレンダー用：それぞれ「やった日」の集合
export function dateSets() {
  const diary = new Set(state.photoDates);
  for (const [date, e] of state.diary) if (e.text && e.text.trim()) diary.add(date);
  return {
    diary,
    meditation: new Set(state.meditations.map((m) => m.date)),
    workout: new Set(state.workouts.map((w) => w.date)),
    reading: new Set(state.readingLogs.filter((l) => l.pages > 0).map((l) => l.date)),
  };
}

// ---- 設定 ----

export async function updateSettings(patch) {
  state.settings = { ...state.settings, ...patch };
  await db.put('meta', { key: 'settings', value: state.settings });
  emit(['settings']);
}

// ---- 日記 ----

export async function saveDiary(date, text, origin) {
  const t = String(text == null ? '' : text);
  if (!t.trim()) {
    if (state.diary.has(date)) {
      state.diary.delete(date);
      await db.del('diary', date);
      emit(['diary'], origin);
    }
    return;
  }
  const entry = { date, text: t, updatedAt: nowIso() };
  state.diary.set(date, entry);
  await db.put('diary', entry);
  emit(['diary'], origin);
}

// 写真の中身（bytes）は必要なときだけ読む
export const getPhoto = (date) => db.get('photos', date);

export async function setPhoto(date, photo) {
  await db.put('photos', { date, type: photo.type, width: photo.width, height: photo.height, bytes: photo.bytes, updatedAt: nowIso() });
  state.photoDates.add(date);
  emit(['photo']);
}

export async function removePhoto(date) {
  await db.del('photos', date);
  state.photoDates.delete(date);
  emit(['photo']);
}

// ---- メニュー（予定）と記録のひもづけ ----

function matches(item, rec, type) {
  if (type === 'meditation') return item.kind === 'meditation' && (item.minutes == null || (rec.minutes || 0) >= item.minutes);
  if (item.kind !== rec.kind) return false;
  if (item.kind === 'run') return true;
  return normName(item.name) === normName(rec.name);
}

// 記録を追加したとき、同じ日の予定に当てはまる項目があればチェックを入れる
function linkPlan(rec, type, planRef) {
  const plan = state.plans.get(planRef ? planRef.date : rec.date);
  if (!plan) return null;
  const item = planRef
    ? plan.items.find((i) => i.id === planRef.itemId && !i.done)
    : plan.items.find((i) => !i.done && matches(i, rec, type));
  if (!item) return null;
  item.done = true;
  item.recordId = rec.id;
  item.recordType = type;
  plan.updatedAt = nowIso();
  return plan;
}

// 記録を消したとき、予定のチェックも外す
function unlinkRecord(id) {
  const changed = [];
  for (const plan of state.plans.values()) {
    let hit = false;
    for (const it of plan.items) {
      if (it.recordId === id) {
        it.done = false;
        it.recordId = null;
        it.recordType = null;
        hit = true;
      }
    }
    if (hit) {
      plan.updatedAt = nowIso();
      changed.push(plan);
    }
  }
  return changed;
}

// 記録の日付を変えたとき：前の日のメニューのチェックを外し、移った先の日のメニューに当てはまればチェックを入れる
function relink(rec, type) {
  const changed = unlinkRecord(rec.id);
  const plan = linkPlan(rec, type);
  if (plan && !changed.includes(plan)) changed.push(plan);
  return changed;
}

// ---- 瞑想 ----

export async function addMeditation(data, { planRef } = {}) {
  const now = nowIso();
  const m = {
    id: data.id || uid(),
    date: data.date,
    minutes: Math.max(1, Math.round(data.minutes)),
    note: String(data.note || '').trim(),
    startedAt: data.startedAt || null,
    createdAt: data.createdAt || now,
    updatedAt: now,
  };
  state.meditations.push(m);
  state.meditations.sort(sortMeditations);
  const plan = linkPlan(m, 'meditation', planRef);
  const ops = [{ store: 'meditations', put: m }];
  if (plan) ops.push({ store: 'plans', put: plan });
  await commit(db.batch(ops));
  emit(plan ? ['meditations', 'plans'] : ['meditations']);
  return m;
}

export async function updateMeditation(id, patch) {
  const i = state.meditations.findIndex((m) => m.id === id);
  if (i < 0) return null;
  const cur = state.meditations[i];
  const m = {
    ...cur,
    date: patch.date || cur.date,
    minutes: patch.minutes != null ? Math.max(1, Math.round(patch.minutes)) : cur.minutes,
    note: patch.note != null ? String(patch.note).trim() : cur.note,
    updatedAt: nowIso(),
  };
  state.meditations[i] = m;
  state.meditations.sort(sortMeditations);
  const plans = m.date !== cur.date ? relink(m, 'meditation') : [];
  await commit(db.batch([{ store: 'meditations', put: m }, ...plans.map((p) => ({ store: 'plans', put: p }))]));
  emit(plans.length ? ['meditations', 'plans'] : ['meditations']);
  return m;
}

export async function deleteMeditation(id) {
  const i = state.meditations.findIndex((m) => m.id === id);
  if (i < 0) return null;
  const [removed] = state.meditations.splice(i, 1);
  const plans = unlinkRecord(id);
  await commit(db.batch([{ store: 'meditations', del: id }, ...plans.map((p) => ({ store: 'plans', put: p }))]));
  emit(plans.length ? ['meditations', 'plans'] : ['meditations']);
  return removed;
}

// ---- 運動 ----

const numOrNull = (v) => (typeof v === 'number' && isFinite(v) && v >= 0 ? v : null);
const intOrNull = (v) => (typeof v === 'number' && isFinite(v) && v >= 0 ? Math.round(v) : null);

function cleanWorkout(d) {
  const base = { date: d.date, kind: d.kind, name: String(d.name || '').trim(), note: String(d.note || '').trim() };
  if (d.kind === 'strength') {
    return { ...base, weightKg: numOrNull(d.weightKg), reps: intOrNull(d.reps), sets: intOrNull(d.sets) };
  }
  if (d.kind === 'run') {
    return { ...base, name: base.name || 'ランニング', distanceKm: numOrNull(d.distanceKm), durationSec: intOrNull(d.durationSec) };
  }
  return { ...base, kind: 'other', durationSec: intOrNull(d.durationSec) };
}

export async function addWorkout(data, { planRef } = {}) {
  const now = nowIso();
  const w = { id: data.id || uid(), ...cleanWorkout(data), createdAt: data.createdAt || now, updatedAt: now };
  state.workouts.push(w);
  state.workouts.sort(sortWorkouts);
  const plan = linkPlan(w, 'workout', planRef);
  const ops = [{ store: 'workouts', put: w }];
  if (plan) ops.push({ store: 'plans', put: plan });
  await commit(db.batch(ops));
  emit(plan ? ['workouts', 'plans'] : ['workouts']);
  return w;
}

export async function updateWorkout(id, data) {
  const i = state.workouts.findIndex((w) => w.id === id);
  if (i < 0) return null;
  const cur = state.workouts[i];
  const w = { id: cur.id, ...cleanWorkout({ ...cur, ...data, kind: cur.kind }), createdAt: cur.createdAt, updatedAt: nowIso() };
  state.workouts[i] = w;
  state.workouts.sort(sortWorkouts);
  const plans = w.date !== cur.date ? relink(w, 'workout') : [];
  await commit(db.batch([{ store: 'workouts', put: w }, ...plans.map((p) => ({ store: 'plans', put: p }))]));
  emit(plans.length ? ['workouts', 'plans'] : ['workouts']);
  return w;
}

export async function deleteWorkout(id) {
  const i = state.workouts.findIndex((w) => w.id === id);
  if (i < 0) return null;
  const [removed] = state.workouts.splice(i, 1);
  const plans = unlinkRecord(id);
  await commit(db.batch([{ store: 'workouts', del: id }, ...plans.map((p) => ({ store: 'plans', put: p }))]));
  emit(plans.length ? ['workouts', 'plans'] : ['workouts']);
  return removed;
}

// ---- メニュー（予定） ----

// 予定の項目 → そのまま記録にするときの中身
export function recordFromItem(date, it) {
  const base = { date, kind: it.kind, name: it.name, note: it.detail || '' };
  if (it.kind === 'strength') return { ...base, weightKg: it.weightKg, reps: it.reps, sets: it.sets };
  if (it.kind === 'run') return { ...base, distanceKm: it.distanceKm, durationSec: it.durationSec };
  return { ...base, durationSec: it.durationSec };
}

const itemKey = (it) =>
  [it.kind, normName(it.name || it.text), it.weightKg, it.reps, it.sets, it.distanceKm, it.durationSec, it.minutes]
    .map((v) => (v == null ? '' : v))
    .join('|');

// その日の予定を入れ替える。すでに済んでいる同じ項目や、先に付けていた記録は「済み」として引き継ぐ
export async function setPlan(date, items) {
  const prev = state.plans.get(date);
  const donePool = prev ? prev.items.filter((i) => i.done) : [];
  const next = items.map((it) => {
    const j = donePool.findIndex((p) => itemKey(p) === itemKey(it));
    const old = j >= 0 ? donePool.splice(j, 1)[0] : null;
    return {
      id: uid(),
      kind: it.kind,
      name: it.name || '',
      text: it.text || '',
      weightKg: it.weightKg != null ? it.weightKg : null,
      reps: it.reps != null ? it.reps : null,
      sets: it.sets != null ? it.sets : null,
      distanceKm: it.distanceKm != null ? it.distanceKm : null,
      durationSec: it.durationSec != null ? it.durationSec : null,
      minutes: it.minutes != null ? it.minutes : null,
      detail: it.detail || '',
      note: it.note || '',
      done: !!old,
      recordId: old ? old.recordId : null,
      recordType: old ? old.recordType : null,
    };
  });
  const linked = new Set(next.map((i) => i.recordId).filter(Boolean));
  for (const it of next) {
    if (it.done || it.kind === 'note') continue;
    const type = it.kind === 'meditation' ? 'meditation' : 'workout';
    const pool = type === 'meditation' ? state.meditations : state.workouts;
    const rec = pool.find((r) => r.date === date && !linked.has(r.id) && matches(it, r, type));
    if (rec) {
      it.done = true;
      it.recordId = rec.id;
      it.recordType = type;
      linked.add(rec.id);
    }
  }
  const now = nowIso();
  const plan = { date, items: next, importedAt: now, updatedAt: now };
  state.plans.set(date, plan);
  await commit(db.put('plans', plan));
  emit(['plans']);
  return plan;
}

export async function deletePlan(date) {
  if (!state.plans.has(date)) return;
  state.plans.delete(date);
  await commit(db.del('plans', date));
  emit(['plans']);
}

// チェックを入れる：予定の内容をそのまま記録にする
export async function completePlanItem(date, itemId) {
  const plan = state.plans.get(date);
  const it = plan && plan.items.find((i) => i.id === itemId);
  if (!it || it.done) return null;
  const planRef = { date, itemId };
  if (it.kind === 'meditation') return addMeditation({ date, minutes: it.minutes || 1, note: '' }, { planRef });
  if (it.kind === 'note') {
    it.done = true;
    plan.updatedAt = nowIso();
    await commit(db.put('plans', plan));
    emit(['plans']);
    return null;
  }
  return addWorkout(recordFromItem(date, it), { planRef });
}

// チェックを外す：ひもづいた記録も消す
export async function uncompletePlanItem(date, itemId) {
  const plan = state.plans.get(date);
  const it = plan && plan.items.find((i) => i.id === itemId);
  if (!it || !it.done) return;
  const { recordId, recordType } = it;
  it.done = false;
  it.recordId = null;
  it.recordType = null;
  plan.updatedAt = nowIso();
  const ops = [{ store: 'plans', put: plan }];
  const topics = ['plans'];
  if (recordId) {
    const key = recordType === 'meditation' ? 'meditations' : 'workouts';
    const i = state[key].findIndex((r) => r.id === recordId);
    if (i >= 0) state[key].splice(i, 1);
    ops.push({ store: key, del: recordId });
    topics.push(key);
  }
  await commit(db.batch(ops));
  emit(topics);
}

// ---- 本と読書 ----

export async function addBook({ title, author = '' }) {
  const now = nowIso();
  const book = { id: uid(), title: String(title).trim(), author: String(author).trim(), createdAt: now, updatedAt: now };
  state.books.push(book);
  await commit(db.put('books', book));
  emit(['books']);
  return book;
}

export async function updateBook(id, patch) {
  const i = state.books.findIndex((b) => b.id === id);
  if (i < 0) return null;
  const book = { ...state.books[i], updatedAt: nowIso() };
  if (patch.title != null) book.title = String(patch.title).trim();
  if (patch.author != null) book.author = String(patch.author).trim();
  state.books[i] = book;
  await commit(db.put('books', book));
  emit(['books']);
  return book;
}

// 本を消しても、読んだページ数の記録は残す（本の指定だけ外れる）
export async function deleteBook(id) {
  const i = state.books.findIndex((b) => b.id === id);
  if (i < 0) return;
  state.books.splice(i, 1);
  const ops = [{ store: 'books', del: id }];
  for (const log of state.readingLogs) {
    if (log.bookId === id) {
      log.bookId = null;
      log.updatedAt = nowIso();
      ops.push({ store: 'readingLogs', put: log });
    }
  }
  await commit(db.batch(ops));
  emit(['books', 'reading']);
}

// その日に読んだページ数（0 や空なら記録を消す）
export async function saveReading(date, { pages, bookId }, origin) {
  const i = state.readingLogs.findIndex((l) => l.date === date);
  const p = Math.max(0, Math.round(pages || 0));
  if (!p) {
    if (i >= 0) {
      const [old] = state.readingLogs.splice(i, 1);
      await db.del('readingLogs', old.id);
      emit(['reading'], origin);
    }
    return null;
  }
  const now = nowIso();
  const log =
    i >= 0
      ? { ...state.readingLogs[i], pages: p, bookId: bookId || null, updatedAt: now }
      : { id: uid(), date, bookId: bookId || null, pages: p, createdAt: now, updatedAt: now };
  if (i >= 0) state.readingLogs[i] = log;
  else {
    state.readingLogs.push(log);
    state.readingLogs.sort((a, b) => cmp(a.date, b.date));
  }
  await db.put('readingLogs', log);
  emit(['reading'], origin);
  return log;
}

// ---- すべて消す ----

export async function wipeAll() {
  await db.batch(Object.keys(db.STORES).map((store) => ({ store, clear: true })));
  await reload();
}
