// 「瞑想」タブ：時間を選んではじめるだけ。続いている日数と、週・月の合計も見える。

import * as audio from '../audio.js';
import { minutesBetween, streak } from '../stats.js';
import * as store from '../store.js';
import * as timer from '../timer.js';
import { icon, on } from '../ui.js';
import { addDays, clamp, endOfMonth, fmtMinutes, html, raw, startOfMonth, startOfWeek, today, toNumber } from '../util.js';
import { meditationRow, openMeditationSheet } from './records.js';

const PRESETS = [5, 10, 15, 20];
const HISTORY = 30;

let root = null;
const $ = (sel) => root.querySelector(sel);

export function init(el) {
  root = el;
  root.innerHTML = html`
    <header class="topbar">
      <h1>瞑想</h1>
      <button type="button" class="icon-btn" data-action="open-settings" aria-label="設定とデータ">${raw(icon.gear)}</button>
    </header>
    <div class="stats" id="med-stats"></div>
    <section class="card timer-card" id="med-timer"></section>
    <section class="card" id="med-history"></section>`.toString();

  store.subscribe((topics) => {
    const has = (t) => topics.includes(t) || topics.includes('all');
    if (has('meditations') || has('settings')) {
      renderStats();
      renderHistory();
    }
    if (has('all')) renderTimer();
  });
  renderStats();
  renderTimer();
  renderHistory();
}

// タブを開いたとき。params.minutes があれば、その時間を選んだ状態にする（メニューの「タイマー」から）
export function show(params) {
  if (params && params.minutes) {
    const min = clamp(Math.round(params.minutes), 1, 180);
    store.updateSettings({ timerMinutes: min, timerCustom: !PRESETS.includes(min) }).then(renderTimer);
  }
  renderStats();
  renderHistory();
}

export const onDayChange = () => {
  renderStats();
  renderHistory();
};

// ---------------------------------------------------------------- 数字

function renderStats() {
  const t = today();
  const list = store.state.meditations;
  const s = streak(new Set(list.map((m) => m.date)), t);
  const weekStart = startOfWeek(t, store.state.settings.weekStart);
  const week = minutesBetween(list, weekStart, addDays(weekStart, 6));
  const month = minutesBetween(list, startOfMonth(t), endOfMonth(t));
  $('#med-stats').innerHTML = html`
    <div class="stat">
      <span class="stat-label">連続日数</span>
      <span class="stat-value">${s.current}<small>日</small></span>
      <span class="stat-sub">${s.longest > s.current ? `最長 ${s.longest}日` : s.current ? 'いまが最長' : 'きょうから'}</span>
    </div>
    <div class="stat">
      <span class="stat-label">今週</span>
      <span class="stat-value">${raw(bigMinutes(week))}</span>
    </div>
    <div class="stat">
      <span class="stat-label">今月</span>
      <span class="stat-value">${raw(bigMinutes(month))}</span>
    </div>`.toString();
}

// 「2時間15分」の数字だけを大きく見せる
function bigMinutes(min) {
  return fmtMinutes(min).replace(/(時間|分)/g, '<small>$1</small>');
}

// ---------------------------------------------------------------- 時間を選んではじめる

function renderTimer() {
  const s = store.state.settings;
  const custom = !!s.timerCustom;
  const minutes = clamp(Math.round(s.timerMinutes) || 10, 1, 180);
  $('#med-timer').innerHTML = html`
    <div class="chips presets" role="radiogroup" aria-label="瞑想する時間">
      ${PRESETS.map(
        (m) => html`<button type="button" class="chip big" role="radio" aria-checked="${!custom && m === minutes ? 'true' : 'false'}" data-action="med-preset" data-min="${m}">${m}<small>分</small></button>`
      )}
      <button type="button" class="chip big word" role="radio" aria-checked="${custom ? 'true' : 'false'}" data-action="med-custom">自由</button>
    </div>
    ${custom
      ? html`<div class="custom-min">
          <button type="button" class="round-btn" data-action="med-step" data-step="-1" aria-label="1分減らす">−</button>
          <span class="with-unit"><input class="input num big" id="med-minutes" inputmode="numeric" pattern="[0-9]*" value="${minutes}" data-change="med-minutes" aria-label="瞑想する時間（分）" /><span class="unit">分</span></span>
          <button type="button" class="round-btn" data-action="med-step" data-step="1" aria-label="1分増やす">＋</button>
        </div>`
      : ''}
    <label class="inline-field">
      <span>途中の合図</span>
      <select class="input" data-change="med-interval" aria-label="途中の合図">
        ${Object.entries(timer.INTERVAL_LABEL)
          .sort((a, b) => order(a[0]) - order(b[0]))
          .map(([value, label]) => html`<option value="${value}" ${String(s.intervalBell) === value ? raw('selected') : ''}>${label}</option>`)}
      </select>
    </label>
    <button type="button" class="btn primary start" data-action="med-start">${raw(icon.play)}<span>${minutes}分 はじめる</span></button>
    <button type="button" class="link-btn center" data-action="med-test">${raw(icon.bell)}<span>鐘の音を試す</span></button>`.toString();
}

const order = (v) => (v === 'none' ? -2 : v === 'half' ? -1 : Number(v));

const setMinutes = (min, custom) => store.updateSettings({ timerMinutes: clamp(Math.round(min) || 1, 1, 180), timerCustom: custom }).then(renderTimer);

on('med-preset', (btn) => setMinutes(Number(btn.dataset.min), false));
on('med-custom', () => setMinutes(store.state.settings.timerMinutes, true));
on('med-step', (btn) => setMinutes((store.state.settings.timerMinutes || 10) + Number(btn.dataset.step), true));
on('med-minutes', (input) => setMinutes(toNumber(input.value) || 1, true));
on('med-interval', (select) => store.updateSettings({ intervalBell: select.value }));

on('med-start', () => {
  const s = store.state.settings;
  // 「自由」で入力中の数字があれば、それを使う
  const typed = $('#med-minutes') ? toNumber($('#med-minutes').value) : null;
  const minutes = clamp(Math.round(typed || s.timerMinutes) || 10, 1, 180);
  timer.start({ minutes, interval: s.intervalBell });
});

on('med-test', () => {
  audio.unlock();
  audio.bell('start');
});

// ---------------------------------------------------------------- これまでの記録

function renderHistory() {
  const list = store.state.meditations.slice(-HISTORY).reverse();
  $('#med-history').innerHTML = html`
    <h2 class="card-title">
      <i class="dot c-meditation"></i>これまでの記録
      <button type="button" class="link-btn" data-action="med-add">${raw(icon.plus)}<span>手で追加</span></button>
    </h2>
    ${list.length
      ? html`<ul class="list">${list.map((m) => meditationRow(m, { withDate: true }))}</ul>`
      : html`<p class="empty">タイマーが終わると、ここに記録が並びます</p>`}`.toString();
}

on('med-add', () => openMeditationSheet({ date: today() }));
