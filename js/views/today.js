// 「今日」タブ：日記の本文・写真・読んだページ数。その日の瞑想と運動も並べて見返せる。
// 日付は前後に動かせる（カレンダーで日をタップしたときもここを開く）。

import { go } from '../nav.js';
import { fileToPhoto, photoToUrl } from '../photo.js';
import * as store from '../store.js';
import { confirmSheet, icon, on, openSheet, toast } from '../ui.js';
import { addDays, debounce, fmtMinutes, html, parseYmd, raw, relDay, today, toNumber, WEEKDAYS } from '../util.js';
import { planCard } from './plan.js';
import { meditationRow, openMeditationSheet, openWorkoutSheet, workoutRow } from './records.js';
import { openBookSheet } from './settings.js';

const ORIGIN = 'today-input';

let root = null;
let date = today();
let following = true; // 「今日」を表示中かどうか（日付が変わったら追いかける）
let lastInputAt = 0; // 最後に文字を入れた時刻
let bookChoice = ''; // 読書の欄で選んである本
let photoUrl = null;
let photoSeq = 0;

const $ = (sel) => root.querySelector(sel);

export function init(el) {
  root = el;
  root.innerHTML = html`
    <header class="topbar">
      <div class="day-nav">
        <button type="button" class="icon-btn" data-action="day-prev" aria-label="前の日">${raw(icon.left)}</button>
        <div class="day-title" id="day-title"></div>
        <button type="button" class="icon-btn" data-action="day-next" aria-label="次の日">${raw(icon.right)}</button>
      </div>
      <button type="button" class="icon-btn" data-action="open-settings" aria-label="設定とデータ">${raw(icon.gear)}</button>
    </header>
    <div id="install-hint"></div>
    <section class="card diary-card">
      <h2 class="card-title"><i class="dot c-diary"></i>日記<span class="title-meta" id="diary-saved"></span></h2>
      <textarea id="diary-text" class="diary-text" rows="4" placeholder="今日はどんな一日でしたか？" data-input="diary-input" aria-label="日記の本文"></textarea>
      <div id="diary-photo"></div>
      <input type="file" id="photo-input" class="visually-hidden" accept="image/*" data-change="photo-picked" tabindex="-1" aria-hidden="true" />
    </section>
    <section class="card" id="reading-card"></section>
    <div id="today-plan"></div>
    <section class="card" id="today-med"></section>
    <section class="card" id="today-wo"></section>`.toString();

  store.subscribe((topics, origin) => {
    if (origin === ORIGIN) return;
    const has = (t) => topics.includes(t) || topics.includes('all');
    if (has('diary')) renderDiary();
    if (has('photo')) renderPhoto();
    if (has('reading') || has('books')) renderReading();
    if (has('plans')) renderPlan();
    if (has('meditations')) renderMeditations();
    if (has('workouts')) renderWorkouts();
    if (has('settings')) renderHint();
  });

  // 画面を閉じる・離れるときは、書きかけをすぐ保存する
  const flush = () => {
    saveDiary.flush();
    saveReading.flush();
  };
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') flush();
    else catchUp(); // 書いている途中で日付が変わって前の日のままになっていたら、戻ってきたところで今日へ
  });
  window.addEventListener('pagehide', flush);
  // 画面の幅が変わると行の折り返しも変わるので、本文の高さを合わせ直す
  window.addEventListener(
    'resize',
    debounce(() => {
      if (root.classList.contains('active')) autoGrow($('#diary-text'));
    }, 150)
  );
  renderAll();
}

// タブを開いたとき。params.date があればその日を開く
export function show(params) {
  if (params && params.date) setDate(params.date);
  else if (following && date !== today()) setDate(today());
  else {
    renderPlan();
    renderMeditations();
    renderWorkouts();
  }
  // 画面が隠れているあいだに描いた本文は高さを測れていないので、見えたところで合わせ直す
  autoGrow($('#diary-text'));
}

// 日付が変わった（深夜をまたいだ）ときに呼ばれる
export function onDayChange() {
  catchUp();
}

// いままさに入力しているところかどうか（入力欄にカーソルがあり、この2分以内に文字を入れた）
function isTyping() {
  const el = document.activeElement;
  return !!el && root.contains(el) && /^(TEXTAREA|INPUT|SELECT)$/.test(el.tagName) && Date.now() - lastInputAt < 120000;
}

// 「今日」を追いかけているのに表示が前の日のままなら、今日に合わせる
function catchUp() {
  if (date === today()) return;
  if (following && !isTyping()) {
    setDate(today(), { scroll: root.classList.contains('active') });
    return;
  }
  // 日記を書いている最中に日付が変わっても、入力欄は差し替えない。
  // 続きはそのまま前の日の日記に入り、アプリを離れて戻ったときか、タブを切り替えたときに今日へ移る。
  // 見出しなどは「昨日」の表示に直しておく
  renderHead();
  renderPlan();
  renderMeditations();
  renderWorkouts();
}

function setDate(next, { scroll = true } = {}) {
  saveDiary.flush();
  saveReading.flush();
  date = next;
  following = date === today();
  renderAll();
  if (scroll) window.scrollTo(0, 0);
}

function renderAll() {
  renderHead();
  renderHint();
  renderDiary();
  renderPhoto();
  renderReading();
  renderPlan();
  renderMeditations();
  renderWorkouts();
}

// ---------------------------------------------------------------- 日付

function renderHead() {
  const d = parseYmd(date);
  const rel = relDay(date);
  $('#day-title').innerHTML = html`
    <span class="day-date">${d.getMonth() + 1}<small>月</small>${d.getDate()}<small>日</small></span>
    <span class="day-sub">${WEEKDAYS[d.getDay()]}曜日${d.getFullYear() !== new Date().getFullYear() ? `・${d.getFullYear()}年` : ''}</span>
    ${rel === '今日' ? html`<span class="pill">今日</span>` : html`<button type="button" class="pill link" data-action="day-today">${rel ? `${rel}・` : ''}今日へ戻る</button>`}`.toString();
}

on('day-prev', () => setDate(addDays(date, -1)));
on('day-next', () => setDate(addDays(date, 1)));
on('day-today', () => setDate(today()));

// ---------------------------------------------------------------- ホーム画面への追加の案内

function renderHint() {
  const box = $('#install-hint');
  // iPhone の Safari で開いていて、まだホーム画面に追加していないときだけ出す
  const show = window.navigator.standalone === false && !store.state.settings.hintDismissed;
  box.innerHTML = show
    ? html`<div class="notice">
        <p><strong>ホーム画面に追加</strong>すると、アプリのように使えます。<br />Safari の共有ボタン → 「ホーム画面に追加」</p>
        <button type="button" class="icon-btn" data-action="hint-dismiss" aria-label="案内を閉じる">${raw(icon.close)}</button>
      </div>`.toString()
    : '';
}
on('hint-dismiss', () => store.updateSettings({ hintDismissed: true }));

// ---------------------------------------------------------------- 日記の本文

const saveDiary = debounce(async (d, text) => {
  await store.saveDiary(d, text, ORIGIN);
  if (d === date) markSaved();
}, 600);

function markSaved() {
  const el = $('#diary-saved');
  el.textContent = '保存しました';
  el.classList.add('show');
  clearTimeout(markSaved.timer);
  markSaved.timer = setTimeout(() => el.classList.remove('show'), 1600);
}

// follow: 末尾に書き足しているとき、いちばん下の行が見えるところまで画面を送る
function autoGrow(ta, { follow = false } = {}) {
  // 高さを測るあいだ一瞬だけページが縮むので、長い日記の下のほうを書いていても画面が飛ばないよう、位置を戻す
  const y = window.scrollY;
  ta.style.height = 'auto';
  ta.style.height = `${Math.max(ta.scrollHeight, 120)}px`;
  if (window.scrollY !== y) window.scrollTo(0, y);

  if (!follow || document.activeElement !== ta || ta.selectionEnd !== ta.value.length) return;
  // 見えている範囲の下の端（キーボードが出ていればその上、出ていなければタブバーの上）
  const vv = window.visualViewport;
  let limit = vv ? vv.offsetTop + vv.height : window.innerHeight;
  const bar = document.getElementById('tabbar');
  if (bar) limit = Math.min(limit, bar.getBoundingClientRect().top);
  const over = ta.getBoundingClientRect().bottom + 8 - limit;
  if (over > 0) window.scrollBy(0, over);
}

function renderDiary() {
  const ta = $('#diary-text');
  const entry = store.diaryOn(date);
  ta.value = entry ? entry.text : '';
  ta.placeholder = date === today() ? '今日はどんな一日でしたか？' : 'この日のことを書く';
  $('#diary-saved').classList.remove('show');
  autoGrow(ta);
}

on('diary-input', (ta) => {
  lastInputAt = Date.now();
  autoGrow(ta, { follow: true });
  saveDiary(date, ta.value);
});

// ---------------------------------------------------------------- 写真（1日1枚）

async function renderPhoto() {
  const box = $('#diary-photo');
  const seq = ++photoSeq;
  if (photoUrl) {
    URL.revokeObjectURL(photoUrl);
    photoUrl = null;
  }
  if (!store.state.photoDates.has(date)) {
    box.innerHTML = html`<label class="photo-add" for="photo-input">${raw(icon.camera)}<span>写真を追加</span></label>`.toString();
    return;
  }
  const photo = await store.getPhoto(date);
  if (seq !== photoSeq) return; // 読み込み中に別の日へ移った
  if (!photo) {
    box.innerHTML = '';
    return;
  }
  photoUrl = photoToUrl(photo);
  box.innerHTML = html`<figure class="photo">
    <button type="button" class="photo-view" data-action="photo-view" aria-label="写真を大きく表示"><img src="${photoUrl}" alt="この日の写真" width="${photo.width}" height="${photo.height}" /></button>
    <figcaption>
      <label class="link-btn" for="photo-input">写真を変える</label>
      <button type="button" class="link-btn" data-action="photo-remove">消す</button>
    </figcaption>
  </figure>`.toString();
}

on('photo-picked', async (input) => {
  const file = input.files && input.files[0];
  input.value = '';
  if (!file) return;
  const target = date;
  try {
    const photo = await fileToPhoto(file);
    await store.setPhoto(target, photo);
  } catch (e) {
    toast(e.message || '写真を保存できませんでした');
  }
});

on('photo-remove', async () => {
  const ok = await confirmSheet({ title: 'この写真を消しますか？', ok: '消す', danger: true });
  if (ok) await store.removePhoto(date);
});

on('photo-view', () => {
  if (!photoUrl) return;
  const sheet = openSheet({ title: '写真', body: html`<img class="photo-full" src="${photoUrl}" alt="この日の写真" />` });
  sheet.el.classList.add('photo-sheet');
});

// ---------------------------------------------------------------- 読書（読んだページ数）

const saveReading = debounce((d, pages, bookId) => store.saveReading(d, { pages, bookId }, ORIGIN), 500);

// この日より前で、いちばん最近読んだ本
function lastBookId() {
  const logs = store.state.readingLogs; // 日付の古い順
  for (let i = logs.length - 1; i >= 0; i--) {
    const l = logs[i];
    if (l.date <= date && l.bookId && store.bookOf(l.bookId)) return l.bookId;
  }
  return null;
}

function renderReading() {
  const log = store.readingOn(date);
  const books = store.state.books;
  // まだ記録のない日は、続きを読んでいるはずの本を選んだ状態にしておく（ページ数を入れるだけで済む）
  const chosen = log ? log.bookId : lastBookId();
  bookChoice = chosen && store.bookOf(chosen) ? chosen : '';
  $('#reading-card').innerHTML = html`
    <h2 class="card-title"><i class="dot c-reading"></i>読書</h2>
    <div class="reading-row">
      <span class="with-unit">
        <input class="input num" id="reading-pages" inputmode="numeric" pattern="[0-9]*" value="${log ? log.pages : ''}" placeholder="0" autocomplete="off" data-input="reading-input" aria-label="読んだページ数" />
        <span class="unit">ページ</span>
      </span>
      <select class="input" id="reading-book" data-change="reading-book" aria-label="読んだ本">
        <option value="">本を選ぶ</option>
        ${books.map((b) => html`<option value="${b.id}" ${chosen === b.id ? raw('selected') : ''}>${b.title}</option>`)}
        <option value="__new">＋ 本を追加…</option>
      </select>
    </div>`.toString();
}

function queueReading() {
  const pages = toNumber($('#reading-pages').value) || 0;
  const bookId = $('#reading-book').value;
  saveReading(date, pages, bookId && bookId !== '__new' ? bookId : null);
}

on('reading-input', () => {
  lastInputAt = Date.now();
  queueReading();
});

on('reading-book', (select) => {
  if (select.value !== '__new') {
    bookChoice = select.value;
    queueReading();
    return;
  }
  // 「本を追加」をやめて閉じたときに、選んであった本が外れてしまわないよう、元の選択に戻しておく
  select.value = bookChoice;
  const pages = $('#reading-pages').value;
  openBookSheet({
    onSaved: (book) => {
      // 追加した本をそのまま選んだ状態にする（ページ数が未入力なら、入力したときに一緒に保存される）
      $('#reading-pages').value = pages;
      $('#reading-book').value = book.id;
      bookChoice = book.id;
      queueReading();
    },
  });
});

// ---------------------------------------------------------------- その日のメニュー・瞑想・運動

function renderPlan() {
  $('#today-plan').innerHTML = String(planCard(date));
}

function renderMeditations() {
  const list = store.meditationsOn(date);
  const total = list.reduce((a, m) => a + m.minutes, 0);
  const isToday = date === today();
  $('#today-med').innerHTML = html`
    <h2 class="card-title">
      <i class="dot c-meditation"></i>瞑想
      ${total ? html`<span class="title-meta">合計 ${fmtMinutes(total)}</span>` : ''}
    </h2>
    ${list.length ? html`<ul class="list">${list.map((m) => meditationRow(m))}</ul>` : html`<p class="empty">${isToday ? 'まだ瞑想していません' : 'この日の記録はありません'}</p>`}
    <div class="card-actions">
      ${isToday ? html`<button type="button" class="btn soft" data-action="today-go" data-tab="meditation">タイマーをひらく</button>` : ''}
      <button type="button" class="btn soft" data-action="today-add-med">${raw(icon.plus)}<span>手で追加</span></button>
    </div>`.toString();
}

function renderWorkouts() {
  const list = store.workoutsOn(date);
  const isToday = date === today();
  $('#today-wo').innerHTML = html`
    <h2 class="card-title">
      <i class="dot c-workout"></i>運動
      ${list.length ? html`<span class="title-meta">${list.length}件</span>` : ''}
    </h2>
    ${list.length ? html`<ul class="list">${list.map((w) => workoutRow(w))}</ul>` : html`<p class="empty">${isToday ? 'まだ運動の記録がありません' : 'この日の記録はありません'}</p>`}
    <div class="card-actions">
      <button type="button" class="btn soft" data-action="today-add-wo">${raw(icon.plus)}<span>運動を記録</span></button>
    </div>`.toString();
}

on('today-go', (btn) => go(btn.dataset.tab));
on('today-add-med', () => openMeditationSheet({ date }));
on('today-add-wo', () => (date === today() ? go('workout') : openWorkoutSheet({ date })));
