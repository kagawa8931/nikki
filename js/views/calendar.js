// 「カレンダー」タブ：日記・瞑想・運動・読書を、やった日に色で示す（読書は、本を読み始めた日と読み終えた日）。
// 上の4つをタップすると、その1つだけを大きく色づけして見られる。
// 日をタップすると、この画面の上に、その日の記録のウィンドウが開く（中身は day.js。ほかのタブへは移らない）。

import * as store from '../store.js';
import { icon, on } from '../ui.js';
import { addDays, addMonths, endOfMonth, fmtDate, html, parseYmd, raw, startOfMonth, startOfWeek, today, WEEKDAYS } from '../util.js';
import { openDaySheet } from './day.js';

const CATS = [
  ['diary', '日記'],
  ['meditation', '瞑想'],
  ['workout', '運動'],
  ['reading', '読書'],
];

let root = null;
let month = startOfMonth(today());
let solo = null; // 1つだけ見ているときの種類

const isActive = () => root.classList.contains('active');

export function init(el) {
  root = el;
  root.innerHTML = html`
    <header class="topbar">
      <h1>カレンダー</h1>
      <button type="button" class="icon-btn" data-action="open-settings" aria-label="設定とデータ">${raw(icon.gear)}</button>
    </header>
    <div id="cal-body"></div>`.toString();
  store.subscribe(() => {
    if (isActive()) render();
  });
}

export function show() {
  render();
}

export const onDayChange = () => {
  if (isActive()) render();
};

function render() {
  const sets = store.dateSets();
  const t = today();
  const first = month;
  const last = endOfMonth(month);
  const weekStart = store.state.settings.weekStart;
  const gridStart = startOfWeek(first, weekStart);
  const gridEnd = addDays(startOfWeek(last, weekStart), 6);
  const days = [];
  for (let d = gridStart; d <= gridEnd; d = addDays(d, 1)) days.push(d);
  const m = parseYmd(month);
  const isThisMonth = month === startOfMonth(t);

  const count = (k) => {
    let n = 0;
    for (const d of sets[k]) if (d >= first && d <= last) n++;
    return n;
  };

  root.querySelector('#cal-body').innerHTML = html`
    <div class="cal-head">
      <button type="button" class="icon-btn" data-action="cal-prev" aria-label="前の月">${raw(icon.left)}</button>
      <h2 class="cal-month">${m.getFullYear()}<small>年</small>${m.getMonth() + 1}<small>月</small></h2>
      <button type="button" class="icon-btn" data-action="cal-next" aria-label="次の月">${raw(icon.right)}</button>
      ${isThisMonth ? '' : html`<button type="button" class="pill link" data-action="cal-this">今月へ</button>`}
    </div>
    <div class="cal-legend" role="group" aria-label="種類ごとに見る">
      ${CATS.map(
        ([k, name]) => html`<button type="button" class="legend-tile c-${k}" aria-pressed="${solo === k ? 'true' : 'false'}" data-action="cal-solo" data-cat="${k}">
          <span class="legend-name"><i class="dot"></i>${name}</span>
          <span class="legend-count">${count(k)}<small>日</small></span>
        </button>`
      )}
    </div>
    <section class="card cal-card">
      <div class="cal-grid cal-week" aria-hidden="true">
        ${[0, 1, 2, 3, 4, 5, 6].map((i) => {
          const wd = (weekStart + i) % 7;
          return html`<span class="${wd === 0 ? 'sun' : wd === 6 ? 'sat' : ''}">${WEEKDAYS[wd]}</span>`;
        })}
      </div>
      <div class="cal-grid">
        ${days.map((d) => {
          const marks = CATS.map(([k]) => sets[k].has(d));
          const names = CATS.filter((_, i) => marks[i]).map(([, name]) => name);
          const soloOn = solo && sets[solo].has(d);
          const cls = [d >= first && d <= last ? '' : 'out', d === t ? 'today' : '', soloOn ? `solo-on c-${solo}` : ''].join(' ');
          return html`<button type="button" class="cal-cell ${cls}" data-action="cal-day" data-date="${d}" aria-label="${fmtDate(d)}${names.length ? `：${names.join('、')}` : ''}">
            <span class="cal-num">${parseYmd(d).getDate()}</span>
            ${solo ? '' : html`<span class="cal-dots">${CATS.map(([k], i) => html`<i class="${marks[i] ? `on c-${k}` : ''}"></i>`)}</span>`}
          </button>`;
        })}
      </div>
    </section>
    <p class="hint center">${solo === 'reading' ? '読書は、本を読み始めた日と読み終えた日に色がつきます。' : ''}${solo ? 'もう一度タップすると、4つ全部の表示に戻ります。' : '日をタップすると、その日の記録が開きます。'}</p>`.toString();
}

on('cal-prev', () => {
  month = addMonths(month, -1);
  render();
});
on('cal-next', () => {
  month = addMonths(month, 1);
  render();
});
on('cal-this', () => {
  month = startOfMonth(today());
  render();
});
on('cal-solo', (btn) => {
  solo = solo === btn.dataset.cat ? null : btn.dataset.cat;
  render();
});
on('cal-day', (btn) => openDaySheet(btn.dataset.date));
