// アプリの入口：データを読み込み、4つのタブを用意して切り替える。

import { setNavigator } from './nav.js';
import * as store from './store.js';
import * as timer from './timer.js';
import { icon, initEvents, toast } from './ui.js';
import { html, raw, today } from './util.js';
import * as calendarView from './views/calendar.js';
import * as meditationView from './views/meditation.js';
import './views/settings.js';
import * as todayView from './views/today.js';
import * as workoutView from './views/workout.js';

const TABS = [
  ['today', '今日', icon.today],
  ['meditation', '瞑想', icon.meditation],
  ['workout', '運動', icon.workout],
  ['calendar', 'カレンダー', icon.calendar],
];
const views = { today: todayView, meditation: meditationView, workout: workoutView, calendar: calendarView };

let active = null;
const scrollPos = {};

function showTab(name, params) {
  if (!views[name]) name = 'today';
  const changed = active !== name;
  if (active && changed) scrollPos[active] = window.scrollY;
  active = name;
  for (const key of Object.keys(views)) {
    document.getElementById(`view-${key}`).classList.toggle('active', key === name);
  }
  for (const btn of document.querySelectorAll('#tabbar [data-tab]')) {
    btn.setAttribute('aria-selected', btn.dataset.tab === name ? 'true' : 'false');
  }
  // 表示中のタブをもう一度押したら、いちばん上へ（「今日」タブなら今日の日付へ）
  if (!changed && !params && name === 'today') params = { date: today() };
  views[name].show(params);
  if (changed) window.scrollTo(0, params ? 0 : scrollPos[name] || 0);
  else if (!params || name === 'today') window.scrollTo({ top: 0, behavior: 'smooth' });
  try {
    history.replaceState(null, '', `#${name}`);
  } catch (e) {
    // アドレスを書き換えられなくても支障はない
  }
}

function buildTabbar() {
  const bar = document.getElementById('tabbar');
  bar.innerHTML = html`${TABS.map(
    ([name, label, svg]) => html`<button type="button" role="tab" aria-selected="false" data-tab="${name}">
      <span class="tab-icon">${raw(svg)}</span><span class="tab-label">${label}</span>
    </button>`
  )}`.toString();
  bar.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-tab]');
    if (btn) showTab(btn.dataset.tab);
  });
}

// 日付が変わったら（深夜をまたいで開きっぱなしのとき）、各画面を今日に合わせる
let lastDay = today();
function checkDay() {
  const t = today();
  if (t === lastDay) return;
  lastDay = t;
  for (const v of Object.values(views)) if (v.onDayChange) v.onDayChange();
}

// ---- オフライン対応と更新 ----

function registerServiceWorker() {
  if (!('serviceWorker' in navigator)) return;
  let lastCheck = 0;
  const check = (reg) => {
    lastCheck = Date.now();
    if (reg.active) reg.active.postMessage({ type: 'check-update' });
  };
  navigator.serviceWorker
    .register('sw.js', { updateViaCache: 'none' })
    .then(() => navigator.serviceWorker.ready)
    .then((reg) => {
      check(reg);
      // 開きっぱなしでも、しばらくぶりに戻ってきたら更新を確かめる
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible' && Date.now() - lastCheck > 3600000) {
          reg.update().catch(() => {});
          check(reg);
        }
      });
    })
    .catch(() => {});
  navigator.serviceWorker.addEventListener('message', (e) => {
    if (!e.data || e.data.type !== 'updated') return;
    if (!booted) {
      // まだ画面を出せていない（保存してある版が壊れているのかもしれない）ので、そのまま新しい版で開き直す
      location.reload();
      return;
    }
    if (!timer.isRunning()) {
      toast('新しいバージョンがあります', { action: '更新する', onAction: () => location.reload(), ms: 9000 });
    }
  });
}

function showFatal(err, title, message) {
  console.error(err);
  document.getElementById('views').innerHTML = html`<div class="fatal">
    <h1>${title}</h1>
    <p>${message}</p>
  </div>`.toString();
}

let booted = false;

async function boot() {
  // 更新の確認は、いちばん最初に始めておく。
  // このあとの準備でつまずく版が保存されてしまっても、直した版に入れ替われるようにするため
  try {
    registerServiceWorker();
  } catch (err) {
    console.error(err);
  }
  initEvents();
  buildTabbar();
  try {
    await store.load();
  } catch (err) {
    showFatal(
      err,
      'データを開けませんでした',
      'このブラウザでは端末内への保存が使えないようです。プライベートブラウズを使っている場合は、通常のタブで開き直してください。'
    );
    return;
  }
  for (const [name, view] of Object.entries(views)) view.init(document.getElementById(`view-${name}`));
  setNavigator(showTab);
  const initial = location.hash.slice(1);
  showTab(views[initial] ? initial : 'today');
  document.documentElement.classList.add('ready');
  booted = true;

  timer.recover();
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') checkDay();
  });
  setInterval(checkDay, 60000);

  // 端末の空きが少なくなっても、勝手に消されにくくする
  if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});

  // 開発中にブラウザのコンソールから中身を確かめるための窓口
  if (['localhost', '127.0.0.1'].includes(location.hostname)) window.nikki = { store, timer, showTab };
}

window.addEventListener('unhandledrejection', (e) => {
  console.error(e.reason);
  toast('うまくいきませんでした。もう一度お試しください');
});

boot().catch((err) => {
  if (booted) throw err;
  showFatal(err, 'アプリを開けませんでした', '通信できる場所でもう一度開くと、新しい版に入れ替わって直ることがあります。');
});
