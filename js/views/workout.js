// 「運動」タブ：トレーナーとの連携、今日のメニュー、すばやい記録、グラフ。

import { barChart, fmtValue, lineChart, tableView } from '../charts.js';
import { go } from '../nav.js';
import { lastOf, progressSeries, recentByName, seriesList, weekBuckets, weeklySeries } from '../stats.js';
import * as store from '../store.js';
import { icon, on, toast } from '../ui.js';
import { debounce, fmtDate, fmtNum, fmtPace, fmtShort, html, parseYmd, raw, today, weekdayOf } from '../util.js';
import { planCard, upcomingPlanDates } from './plan.js';
import { kindTabs, readWorkoutForm, refreshNameLists, workoutDetail, workoutFields, workoutRow } from './records.js';

const WEEKS = 12;
const OTHER_DEFAULTS = ['ストレッチ', 'ヨガ', 'ウォーキング'];
const MINUTE_CHIPS = [5, 10, 15, 20, 30];

let root = null;
let kind = 'strength';
let chartKey = null;

const $ = (sel) => root.querySelector(sel);
const isActive = () => root.classList.contains('active');

export function init(el) {
  root = el;
  kind = store.state.settings.workoutKind || 'strength';
  root.innerHTML = html`
    <header class="topbar">
      <h1>運動</h1>
      <button type="button" class="icon-btn" data-action="open-settings" aria-label="設定とデータ">${raw(icon.gear)}</button>
    </header>
    <section class="card trainer-card">
      <h2 class="card-title"><i class="dot c-plan"></i>トレーナー</h2>
      <div class="btn-row two">
        <button type="button" class="btn soft tall" data-action="trainer-send">${raw(icon.send)}<span class="phrase">トレーナーに<wbr />送る</span></button>
        <button type="button" class="btn soft tall" data-action="trainer-import">${raw(icon.inbox)}<span class="phrase">メニューを<wbr />取り込む</span></button>
      </div>
      <button type="button" class="link-btn" data-action="trainer-guide"><span>トレーナーに渡す説明文</span>${raw(icon.chevron)}</button>
    </section>
    <div id="wo-plan"></div>
    <section class="card" id="wo-record">
      <h2 class="card-title"><i class="dot c-workout"></i>記録する</h2>
      <div id="wo-kinds"></div>
      <div id="wo-quick"></div>
      <div id="wo-form"></div>
    </section>
    <section class="card" id="wo-today"></section>
    <section class="card" id="wo-charts"></section>`.toString();

  store.subscribe((topics) => {
    const has = (t) => topics.includes(t) || topics.includes('all');
    if (has('plans')) renderPlan();
    if (has('workouts')) {
      refreshNameLists();
      renderQuick();
      renderToday();
      if (isActive()) renderCharts();
    }
    if (has('all')) renderForm();
    if (has('settings') && isActive()) renderCharts();
  });
  window.addEventListener(
    'resize',
    debounce(() => {
      if (isActive()) drawCharts();
    }, 200)
  );

  refreshNameLists();
  renderPlan();
  renderForm();
  renderToday();
}

export function show() {
  renderPlan();
  renderToday();
  renderCharts(); // グラフは幅を測るので、見えているときに描く
}

export const onDayChange = () => {
  renderPlan();
  renderToday();
};

// ---------------------------------------------------------------- メニュー

function renderPlan() {
  const upcoming = upcomingPlanDates();
  $('#wo-plan').innerHTML = html`
    ${planCard(today())}
    ${upcoming.length
      ? html`<div class="upcoming">
          <span class="hint">この先のメニュー</span>
          ${upcoming.map(
            (d) => html`<button type="button" class="chip" data-action="wo-open-day" data-date="${d}">${fmtShort(d)}(${weekdayOf(d)})・${store.planOn(d).items.length}項目</button>`
          )}
        </div>`
      : ''}`.toString();
}

on('wo-open-day', (btn) => go('today', { date: btn.dataset.date }));

// ---------------------------------------------------------------- すばやく記録する

function shortDetail(w) {
  if (w.kind === 'strength') {
    const parts = [];
    if (w.weightKg != null) parts.push(`${fmtNum(w.weightKg)}kg`);
    if (w.reps != null) parts.push(`${w.reps}×${w.sets || 1}`);
    return parts.join(' ');
  }
  return workoutDetail(w);
}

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
    setField('reps', w.reps);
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

// ---------------------------------------------------------------- 今日の記録

function renderToday() {
  const list = store.workoutsOn(today());
  $('#wo-today').innerHTML = html`
    <h2 class="card-title">今日の記録${list.length ? html`<span class="title-meta">${list.length}件</span>` : ''}</h2>
    ${list.length ? html`<ul class="list">${list.map((w) => workoutRow(w))}</ul>` : html`<p class="empty">まだ記録がありません</p>`}`.toString();
}

// ---------------------------------------------------------------- グラフ

function renderCharts() {
  const list = seriesList(store.state.workouts);
  const box = $('#wo-charts');
  if (!list.length) {
    box.innerHTML = html`
      <h2 class="card-title">グラフ</h2>
      <p class="empty">記録がたまると、種目ごとの変化と週ごとの合計がここに出ます</p>`.toString();
    return;
  }
  if (!chartKey || !list.some((s) => s.key === chartKey)) chartKey = list[0].key;
  const group = (label, k) => {
    const items = list.filter((s) => s.kind === k);
    if (!items.length) return '';
    return html`<optgroup label="${label}">
      ${items.map((s) => html`<option value="${s.key}" ${s.key === chartKey ? raw('selected') : ''}>${s.name}</option>`)}
    </optgroup>`;
  };
  box.innerHTML = html`
    <h2 class="card-title">グラフ</h2>
    <select class="input" data-change="chart-key" aria-label="グラフにする種目">
      ${group('筋トレ', 'strength')} ${group('ランニング', 'run')} ${group('その他', 'other')}
    </select>
    <figure class="chart">
      <figcaption id="chart-a-cap"></figcaption>
      <div class="chart-box" id="chart-a"></div>
    </figure>
    <figure class="chart">
      <figcaption id="chart-b-cap"></figcaption>
      <div class="chart-box" id="chart-b"></div>
    </figure>`.toString();
  drawCharts();
}

on('chart-key', (select) => {
  chartKey = select.value;
  drawCharts();
});

const dayNumber = (s) => Math.round(parseYmd(s).getTime() / 86400000);

function drawCharts() {
  const boxA = $('#chart-a');
  const boxB = $('#chart-b');
  if (!boxA || !boxB || !chartKey) return;
  const ws = store.state.workouts;
  const series = seriesList(ws).find((s) => s.key === chartKey);
  if (!series) return;

  // 種目ごとの変化
  const prog = progressSeries(ws, chartKey);
  $('#chart-a-cap').textContent = `${series.name}の${prog.measure}（${prog.unit}）`;
  if (prog.points.length) {
    const points = prog.points.map((p) => ({
      x: dayNumber(p.date),
      value: p.value,
      label: `${fmtShort(p.date)}(${weekdayOf(p.date)})`,
      extra: p.pace ? `ペース ${fmtPace(p.pace)}/km` : p.extra || '',
    }));
    const first = prog.points[0];
    const last = prog.points[prog.points.length - 1];
    const xLabels = [{ x: dayNumber(first.date), text: fmtShort(first.date) }];
    if (last.date !== first.date) xLabels.push({ x: dayNumber(last.date), text: fmtShort(last.date) });
    lineChart(boxA, {
      points,
      unit: prog.unit,
      xLabels,
      describe: `${series.name}の${prog.measure}の変化。最新は${fmtValue(last.value)}${prog.unit}`,
    });
    tableView(boxA, {
      head: ['日付', `${prog.measure}（${prog.unit}）`, ''],
      rows: prog.points
        .slice()
        .reverse()
        .map((p) => [fmtDate(p.date, { year: true }), fmtValue(p.value), p.pace ? `${fmtPace(p.pace)}/km` : p.extra || '']),
    });
  } else {
    boxA.innerHTML = '<p class="empty">まだ数値の記録がありません</p>';
  }

  // 週ごとの合計
  const buckets = weekBuckets(today(), WEEKS, store.state.settings.weekStart);
  const weekly = weeklySeries(ws, chartKey, buckets);
  $('#chart-b-cap').innerHTML = html`<span class="phrase">週ごとの合計：<wbr />${weekly.measure}</span>
    <strong>今週 ${fmtValue(weekly.values[weekly.values.length - 1])}${weekly.unit}</strong>`.toString();
  barChart(boxB, {
    bars: buckets.map((b, i) => ({
      value: weekly.values[i],
      tick: (buckets.length - 1 - i) % 3 === 0 ? fmtShort(b.start) : '',
      label: `${fmtShort(b.start)}〜${fmtShort(b.end)}の週`,
    })),
    unit: weekly.unit,
    describe: `${series.name}の週ごとの合計。今週は${fmtValue(weekly.values[weekly.values.length - 1])}${weekly.unit}`,
  });
  tableView(boxB, {
    head: ['週', `合計（${weekly.unit}）`],
    rows: buckets
      .map((b, i) => [`${fmtShort(b.start)}〜${fmtShort(b.end)}`, fmtValue(weekly.values[i])])
      .reverse(),
  });
}
