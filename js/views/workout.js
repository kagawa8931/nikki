// 「運動」タブ：やった種目をすばやく記録して、今日の分を並べる。
// いちばん上の2つのボタンで、トレーナー（Claudeのチャット）に記録を送り、メニューを受け取る。
// 受け取ったメニューは、その日のチェックリストとして出る（中身は trainer.js）。

import { shortDetail, unitOf, workoutDetail } from '../exercise.js';
import { lastOf, recentByName } from '../stats.js';
import * as store from '../store.js';
import { icon, on, toast } from '../ui.js';
import { fmtNum, fmtShort, html, raw, today, weekdayOf } from '../util.js';
import { kindTabs, readWorkoutForm, refreshNameLists, setUnit, workoutFields, workoutRow } from './records.js';
import { planCard, upcomingPlanDates } from './trainer.js';

const OTHER_DEFAULTS = ['ストレッチ', 'ヨガ', 'ウォーキング'];
const MINUTE_CHIPS = [5, 10, 15, 20, 30];

let root = null;
let kind = 'strength';

const $ = (sel) => root.querySelector(sel);

export function init(el) {
  root = el;
  kind = store.state.settings.workoutKind || 'strength';
  root.innerHTML = html`
    <header class="topbar">
      <h1>運動</h1>
      <button type="button" class="icon-btn" data-action="open-settings" aria-label="設定とデータ">${raw(icon.gear)}</button>
    </header>
    <div class="trainer-row" role="group" aria-label="トレーナーとのやり取り">
      <button type="button" class="trainer-btn" data-action="trainer-send">${raw(icon.send)}<span class="phrase">トレーナーに<wbr />送る</span></button>
      <button type="button" class="trainer-btn" data-action="trainer-receive">${raw(icon.inbox)}<span class="phrase">トレーナーから<wbr />受け取る</span></button>
    </div>
    <div id="wo-plan"></div>
    <section class="card" id="wo-record">
      <h2 class="card-title"><i class="dot c-workout"></i>記録する</h2>
      <div id="wo-kinds"></div>
      <div id="wo-quick"></div>
      <div id="wo-form"></div>
    </section>
    <section class="card" id="wo-today"></section>`.toString();

  store.subscribe((topics) => {
    const has = (t) => topics.includes(t) || topics.includes('all');
    if (has('plans')) renderPlan();
    if (has('workouts')) {
      refreshNameLists();
      renderQuick();
      renderToday();
    }
    if (has('all')) renderForm();
  });

  refreshNameLists();
  renderPlan();
  renderForm();
  renderToday();
}

export function show() {
  renderPlan();
  renderToday();
}

export const onDayChange = () => {
  renderPlan();
  renderToday();
};

// ---------------------------------------------------------------- トレーナーから受け取ったメニュー

// 今日のメニューがあればチェックリストを、この先の日のメニューがあればその日を開くボタンを出す。
// どちらもなければ何も出さない
function renderPlan() {
  const upcoming = upcomingPlanDates();
  $('#wo-plan').innerHTML = html`
    ${planCard(today())}
    ${upcoming.length
      ? html`<div class="upcoming">
          <span class="hint">この先のメニュー</span>
          ${upcoming.map(
            (d) => html`<button type="button" class="chip" data-action="day-open" data-date="${d}">${fmtShort(d)}(${weekdayOf(d)})・${store.planOn(d).items.length}項目</button>`
          )}
        </div>`
      : ''}`.toString();
}

// ---------------------------------------------------------------- すばやく記録する

// 前回の内容を呼び出すチップ（入力欄には触らないので、入力中でも安全に描き直せる）
function renderQuick() {
  const ws = store.state.workouts;
  let content = '';
  if (kind === 'strength') {
    const recent = recentByName(ws, 'strength', 8);
    content = recent.length
      ? html`<div class="chips scroll" aria-label="前回の内容を呼び出す">
          ${recent.map((w) => html`<button type="button" class="chip recall" data-action="wo-recall" data-id="${w.id}"><strong>${w.name}</strong><span>${shortDetail(w)}</span></button>`)}
        </div>`
      : html`<p class="hint">一度記録すると、次からは前回の内容をワンタップで呼び出せます。</p>`;
  } else if (kind === 'run') {
    const last = lastOf(ws, 'run');
    content = last
      ? html`<div class="chips scroll"><button type="button" class="chip recall" data-action="wo-recall" data-id="${last.id}"><strong>前回</strong><span>${workoutDetail(last)}</span></button></div>`
      : '';
  } else {
    const recent = recentByName(ws, 'other', 6);
    const names = [...new Set([...recent.map((w) => w.name), ...OTHER_DEFAULTS])].slice(0, 6);
    content = html`<div class="chips scroll" aria-label="種類を選ぶ">
      ${names.map((n) => html`<button type="button" class="chip" data-action="wo-pick-name" data-name="${n}">${n}</button>`)}
    </div>`;
  }
  $('#wo-quick').innerHTML = String(content);
}

function renderForm() {
  $('#wo-kinds').innerHTML = String(kindTabs(kind, 'wo-kind'));
  renderQuick();
  $('#wo-form').innerHTML = html`
    <form data-submit="wo-save" novalidate>
      ${workoutFields(kind, {})}
      ${kind === 'other'
        ? html`<div class="chips fit" aria-label="時間を選ぶ">
            ${MINUTE_CHIPS.map((m) => html`<button type="button" class="chip" data-action="wo-pick-min" data-min="${m}">${m}分</button>`)}
          </div>`
        : ''}
      <button class="btn primary block">記録する</button>
    </form>`.toString();
}

const formEl = () => $('#wo-form form');
const setField = (name, value) => {
  const f = formEl().elements.namedItem(name);
  if (f) f.value = value == null ? '' : value;
};

function fillForm(w) {
  if (w.kind === 'strength') {
    setField('name', w.name);
    setField('weight', w.weightKg != null ? fmtNum(w.weightKg) : '');
    setUnit(formEl(), unitOf(w)); // プランクのように秒数で記録した種目は、秒数の欄にして戻す
    delete formEl().dataset.unitPicked; // 呼び出した内容の数え方に合わせ直したので、前に自分で選んだ分は忘れる
    setField('count', w.holdSec != null ? w.holdSec : w.reps);
    setField('sets', w.sets);
    const hint = formEl().querySelector('[data-last]');
    if (hint) hint.textContent = `前回 ${fmtShort(w.date)}：${workoutDetail(w)}`;
  } else if (w.kind === 'run') {
    setField('km', w.distanceKm != null ? fmtNum(w.distanceKm) : '');
    setField('min', w.durationSec ? Math.floor(w.durationSec / 60) : '');
    setField('sec', w.durationSec ? w.durationSec % 60 : '');
    formEl().elements.namedItem('km').dispatchEvent(new Event('input', { bubbles: true }));
  } else {
    setField('name', w.name);
    setField('min', w.durationSec ? fmtNum(w.durationSec / 60) : '');
  }
}

function markPressed(btn) {
  for (const el of btn.parentElement.children) el.setAttribute('aria-pressed', el === btn ? 'true' : 'false');
}

on('wo-kind', (btn) => {
  kind = btn.dataset.kind;
  store.updateSettings({ workoutKind: kind });
  renderForm();
});

on('wo-recall', (btn) => {
  const w = store.state.workouts.find((x) => x.id === btn.dataset.id);
  if (!w) return;
  fillForm(w);
  markPressed(btn);
});

on('wo-pick-name', (btn) => {
  const last = lastOf(store.state.workouts, 'other', btn.dataset.name);
  if (last) fillForm(last);
  else setField('name', btn.dataset.name);
  markPressed(btn);
});

on('wo-pick-min', (btn) => {
  setField('min', btn.dataset.min);
  markPressed(btn);
});

let savingQuick = false; // 二度押しで同じ記録が2件できないようにする
on('wo-save', async (form) => {
  if (savingQuick) return;
  const res = readWorkoutForm(form, kind);
  if (res.error) {
    toast(res.error);
    if (res.focus) res.focus.focus();
    return;
  }
  if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
  savingQuick = true;
  try {
    await store.addWorkout({ ...res.data, date: today() });
    renderForm();
    toast('記録しました');
  } finally {
    // 記録した直後のもう一押し（空になった入力欄への送信）も、少しのあいだ受け流す
    setTimeout(() => {
      savingQuick = false;
    }, 400);
  }
});

// ---------------------------------------------------------------- 今日やった種目

function renderToday() {
  const list = store.workoutsOn(today());
  $('#wo-today').innerHTML = html`
    <h2 class="card-title">今日やった種目${list.length ? html`<span class="title-meta">${list.length}件</span>` : ''}</h2>
    ${list.length ? html`<ul class="list">${list.map((w) => workoutRow(w))}</ul>` : html`<p class="empty">まだ記録がありません</p>`}`.toString();
}
