// 「日記」タブ：その日の日記の本文と写真だけを置く、書くための画面。
// 開くと今日の日記が出て、日付は前後に動かせる。
// 瞑想・運動・読書は、それぞれのタブと、カレンダーで日をタップして開くウィンドウ（day.js）で見る。

import { fileToPhoto, photoToUrl } from '../photo.js';
import * as store from '../store.js';
import { confirmSheet, icon, on, openSheet, toast } from '../ui.js';
import { addDays, debounce, html, parseYmd, raw, relDay, today, WEEKDAYS } from '../util.js';

const ORIGIN = 'diary-input';
const MIN_HEIGHT = 180; // 本文の欄の、いちばん低いときの高さ（css/app.css の .diary-text と同じにする）

let root = null;
let date = today();
let following = true; // 今日の日付を表示中かどうか（日付が変わったら追いかける）
let lastInputAt = 0; // 最後に文字を入れた時刻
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
      <h2 class="card-title">日記<span class="title-meta" id="diary-saved"></span></h2>
      <textarea id="diary-text" class="diary-text" rows="4" placeholder="今日はどんな一日でしたか？" data-input="diary-input" aria-label="日記の本文"></textarea>
      <div id="diary-photo"></div>
      <input type="file" id="photo-input" class="visually-hidden" accept="image/*" data-change="photo-picked" tabindex="-1" aria-hidden="true" />
    </section>`.toString();

  store.subscribe((topics, origin) => {
    if (origin === ORIGIN) return;
    const has = (t) => topics.includes(t) || topics.includes('all');
    if (has('diary')) renderDiary();
    if (has('photo')) renderPhoto();
    if (has('settings')) renderHint();
  });

  // 画面を閉じる・離れるときは、書きかけをすぐ保存する
  const flush = () => saveDiary.flush();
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

// 今日の日付を追いかけているのに、表示が前の日のままなら、今日に合わせる
function catchUp() {
  if (date === today()) return;
  if (following && !isTyping()) {
    setDate(today(), { scroll: root.classList.contains('active') });
    return;
  }
  // 日記を書いている最中に日付が変わっても、入力欄は差し替えない。
  // 続きはそのまま前の日の日記に入り、アプリを離れて戻ったときか、タブを切り替えたときに今日へ移る。
  // 見出しは「昨日」の表示に直しておく
  renderHead();
}

function setDate(next, { scroll = true } = {}) {
  saveDiary.flush();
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
  ta.style.height = `${Math.max(ta.scrollHeight, MIN_HEIGHT)}px`;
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
