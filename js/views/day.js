// その日の記録をまとめて見るウィンドウ。
// カレンダーで日をタップすると、カレンダーの画面の上に開く（ほかのタブへは移らない）。
// 日記・その日のメニュー・瞑想・運動・読書を並べ、瞑想と運動はここから足したり直したりできる。
// 日記はここでは読むだけで、書くときは「日記をひらく」で日記のタブへ移る。

import { go, setDayOpener } from '../nav.js';
import { photoToUrl } from '../photo.js';
import * as store from '../store.js';
import { icon, on, openSheet } from '../ui.js';
import { fmtDate, fmtMinutes, html, raw, relDay, today } from '../util.js';
import { fitReviews, readingCard } from './library.js';
import { meditationRow, openMeditationSheet, openWorkoutSheet, workoutRow } from './records.js';
import { planCard } from './trainer.js';

let current = null; // いま開いているウィンドウ（同時に開くのは1つだけ）

export function openDaySheet(date) {
  if (current) current.close();
  const rel = relDay(date);
  const otherYear = date.slice(0, 4) !== today().slice(0, 4);
  let photoUrl = null;
  let photoSeq = 0;
  let closed = false;
  let unsubscribe = null;

  const sheet = openSheet({
    title: `${fmtDate(date, { year: otherYear })}${rel ? `・${rel}` : ''}`,
    body: html`<div class="day-sheet">
      <section class="day-sec" data-x="diary"></section>
      <div class="day-sec" data-x="plan" hidden></div>
      <section class="day-sec" data-x="med"></section>
      <section class="day-sec" data-x="wo"></section>
      <section class="day-sec" data-x="reading"></section>
    </div>`,
    onClose: () => {
      closed = true;
      if (unsubscribe) unsubscribe();
      if (photoUrl) URL.revokeObjectURL(photoUrl);
      if (current === sheet) current = null;
    },
  });
  current = sheet;
  const box = (name) => sheet.body.querySelector(`[data-x="${name}"]`);
  const isToday = () => date === today();

  // ---- 日記（読むだけ） ----
  async function renderPhoto() {
    const seq = ++photoSeq;
    if (photoUrl) {
      URL.revokeObjectURL(photoUrl);
      photoUrl = null;
    }
    if (!store.state.photoDates.has(date)) return;
    const photo = await store.getPhoto(date);
    const holder = box('photo');
    if (closed || seq !== photoSeq || !photo || !holder) return;
    photoUrl = photoToUrl(photo);
    holder.innerHTML = html`<figure class="photo">
      <button type="button" class="photo-view" data-x="photo-view" aria-label="写真を大きく表示"><img src="${photoUrl}" alt="この日の写真" width="${photo.width}" height="${photo.height}" /></button>
    </figure>`.toString();
  }

  function renderDiary() {
    const entry = store.diaryOn(date);
    const some = !!entry || store.state.photoDates.has(date);
    box('diary').innerHTML = html`
      <h2 class="card-title">
        <i class="dot c-diary"></i>日記
        <button type="button" class="link-btn" data-x="open-diary"><span>${some ? '日記をひらく' : '日記を書く'}</span>${raw(icon.chevron)}</button>
      </h2>
      ${entry ? html`<p class="day-diary">${entry.text}</p>` : ''}
      ${some ? '' : html`<p class="empty">${isToday() ? 'まだ書いていません' : 'この日の日記はありません'}</p>`}
      <div data-x="photo"></div>`.toString();
    renderPhoto();
  }

  // ---- トレーナーから受け取ったメニュー（ある日だけ） ----
  function renderPlan() {
    const card = String(planCard(date));
    box('plan').innerHTML = card;
    box('plan').hidden = !card;
  }

  // ---- 瞑想・運動（ここから足したり直したりできる） ----
  function renderMeditations() {
    const list = store.meditationsOn(date);
    const total = list.reduce((a, m) => a + m.minutes, 0);
    box('med').innerHTML = html`
      <h2 class="card-title">
        <i class="dot c-meditation"></i>瞑想
        ${total ? html`<span class="title-meta">合計 ${fmtMinutes(total)}</span>` : ''}
      </h2>
      ${list.length ? html`<ul class="list">${list.map((m) => meditationRow(m))}</ul>` : html`<p class="empty">${isToday() ? 'まだ瞑想していません' : 'この日の記録はありません'}</p>`}
      <div class="card-actions">
        <button type="button" class="btn soft" data-x="add-med">${raw(icon.plus)}<span>瞑想を記録</span></button>
      </div>`.toString();
  }

  function renderWorkouts() {
    const list = store.workoutsOn(date);
    box('wo').innerHTML = html`
      <h2 class="card-title">
        <i class="dot c-workout"></i>運動
        ${list.length ? html`<span class="title-meta">${list.length}件</span>` : ''}
      </h2>
      ${list.length ? html`<ul class="list">${list.map((w) => workoutRow(w))}</ul>` : html`<p class="empty">${isToday() ? 'まだ運動の記録がありません' : 'この日の記録はありません'}</p>`}
      <div class="card-actions">
        <button type="button" class="btn soft" data-x="add-wo">${raw(icon.plus)}<span>運動を記録</span></button>
      </div>`.toString();
  }

  // ---- 読書（読書記録アプリから取り込んだ本） ----
  function renderReading() {
    box('reading').innerHTML = String(readingCard(date));
    fitReviews(box('reading'));
  }

  renderDiary();
  renderPlan();
  renderMeditations();
  renderWorkouts();
  renderReading();
  // 開ききって高さを測れるようになってから、4行に収まる感想をたたまずに見せる
  requestAnimationFrame(() => {
    if (!closed) fitReviews(box('reading'));
  });

  // 開いているあいだに記録が変わったら（ここから足した・直した・消した）、その場で中身を合わせる
  unsubscribe = store.subscribe((topics) => {
    const has = (t) => topics.includes(t) || topics.includes('all');
    if (has('diary') || has('photo')) renderDiary();
    if (has('plans')) renderPlan();
    if (has('meditations')) renderMeditations();
    if (has('workouts')) renderWorkouts();
    if (has('library') || has('reading') || has('books')) renderReading();
  });

  sheet.body.addEventListener('click', (e) => {
    const hit = (sel) => e.target.closest(sel);
    if (hit('[data-x="open-diary"]')) {
      sheet.close();
      go('diary', { date });
    } else if (hit('[data-x="add-med"]')) {
      openMeditationSheet({ date });
    } else if (hit('[data-x="add-wo"]')) {
      openWorkoutSheet({ date });
    } else if (hit('[data-x="photo-view"]') && photoUrl) {
      const photo = openSheet({ title: '写真', body: html`<img class="photo-full" src="${photoUrl}" alt="この日の写真" />` });
      photo.el.classList.add('photo-sheet');
    } else if (hit('[data-action="plan-timer"]')) {
      sheet.close(); // このあと瞑想のタイマーの画面へ移るので、ウィンドウは閉じておく
    }
  });
  return sheet;
}

setDayOpener(openDaySheet);
// 運動の画面の「この先のメニュー」など、ほかの画面のボタンから開く
on('day-open', (btn) => openDaySheet(btn.dataset.date));
