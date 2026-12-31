// 読書（読書記録アプリとの連携）：
// ・その日の読書（その日に読み終えた本・読み始めた本・読んでいる途中の本と、感想）。カレンダーで日をタップして開くウィンドウに出す
// ・読書記録アプリから本の写しを取り込むシート
//
// 読書の入力は読書記録アプリで行う。読書記録アプリは Claude の中で動いていて、外とは通信できないので、
// 「日記アプリへ渡す」でコピーしてもらった内容（または CSV のファイル）を、ここで受け取る。

import { diffLibrary, parseLibrary, peopleOf, spanDays, yearLabel } from '../library.js';
import * as store from '../store.js';
import { confirmSheet, icon, on, openSheet, toast } from '../ui.js';
import { diffDays, fmtDate, html, raw, relDay, today, ymd } from '../util.js';

const LONG_REVIEW = 60; // これより長い感想は、はじめは4行だけ見せる（4行に収まるものは fitReviews が元に戻す）
const TAG = { done: '読了', start: '読み始め', reading: '読書中' };

// ---------------------------------------------------------------- その日の読書

function bookItem(book, kind, index, date) {
  const sub = [peopleOf(book)];
  if (kind === 'done') {
    sub.push(yearLabel(index, book));
    const days = spanDays(book);
    if (days) sub.push(`${days}日間`);
  } else if (kind === 'reading') {
    sub.push(`${diffDays(date, book.start) + 1}日目`);
  }
  const subText = sub.filter(Boolean).join('・');
  const review = kind === 'done' ? book.review : '';
  const long = review.length > LONG_REVIEW || review.split('\n').length > 4;
  return html`<li class="book-item">
    <div class="book-head"><span class="tag t-${kind}">${TAG[kind]}</span><span class="book-title">${book.title}</span></div>
    ${subText ? html`<p class="book-sub">${subText}</p>` : ''}
    ${review ? html`<div class="book-review ${long ? 'clamp' : ''}"><p>${review}</p></div>` : ''}
    ${review && long ? html`<button type="button" class="link-btn book-more" data-action="reading-more" aria-expanded="false">感想をすべて読む</button>` : ''}
  </li>`;
}

// 「今日」「昨日」「12月28日」
function syncedLabel(iso) {
  const t = Date.parse(iso || '');
  if (!isFinite(t)) return '';
  const d = ymd(new Date(t));
  return relDay(d) || fmtDate(d, { wd: false, year: d.slice(0, 4) !== today().slice(0, 4) });
}

// 読書カードの中身
export function readingCard(date) {
  const lib = store.state.library;
  const index = store.libraryIndexNow();
  const { finished, started, reading } = store.libraryOn(date);
  const legacy = store.readingOn(date);
  const legacyBook = legacy && legacy.bookId ? store.bookOf(legacy.bookId) : null;
  const isToday = date === today();
  const ongoing = started.length + reading.length;
  const meta = finished.length ? `読了 ${finished.length}冊` : ongoing ? `読書中 ${ongoing}冊` : '';
  const empty = !lib.books.length
    ? '読書記録アプリでつけた本と感想が、読み始めた日と読み終えた日に並びます。'
    : isToday
      ? '今日の読書の記録はまだありません'
      : 'この日の読書の記録はありません';
  const when = syncedLabel(lib.syncedAt);

  return html`
    <h2 class="card-title"><i class="dot c-reading"></i>読書${meta ? html`<span class="title-meta">${meta}</span>` : ''}</h2>
    ${finished.length + ongoing
      ? html`<ul class="book-list">
          ${finished.map((b) => bookItem(b, 'done', index, date))} ${started.map((b) => bookItem(b, 'start', index, date))}
          ${reading.map((b) => bookItem(b, 'reading', index, date))}
        </ul>`
      : legacy
        ? ''
        : html`<p class="empty">${empty}</p>`}
    ${legacy
      ? html`<p class="book-legacy">
          <span>読んだページ数：${legacy.pages}ページ${legacyBook ? `（${legacyBook.title}）` : ''}</span>
          <button type="button" class="link-btn" data-action="reading-legacy-remove" data-date="${date}">消す</button>
        </p>`
      : ''}
    ${!lib.books.length
      ? html`<div class="card-actions"><button type="button" class="btn soft" data-action="reading-import">${raw(icon.inbox)}<span>読書記録を取り込む</span></button></div>`
      : html`<div class="book-foot">
          <span class="hint"><span class="nb">読書記録 ${lib.books.length}冊</span>${when ? html`・<span class="nb">${when}に取り込み</span>` : ''}</span>
          <button type="button" class="link-btn" data-action="reading-sync">更新する</button>
        </div>`}`;
}

// 4行に収まっている感想は、たたまずに見せる（「感想をすべて読む」を出さない）。
// 画面に出ていて高さを測れるときだけ行う
export function fitReviews(root) {
  for (const box of root.querySelectorAll('.book-review.clamp')) {
    const p = box.firstElementChild;
    if (!p || !p.clientHeight || p.scrollHeight > p.clientHeight + 1) continue;
    box.classList.remove('clamp');
    const more = box.nextElementSibling;
    if (more && more.classList.contains('book-more')) more.remove();
  }
}

on('reading-more', (btn) => {
  const box = btn.previousElementSibling;
  if (!box) return;
  const open = !box.classList.toggle('clamp');
  btn.setAttribute('aria-expanded', open ? 'true' : 'false');
  btn.textContent = open ? 'たたむ' : '感想をすべて読む';
});

on('reading-legacy-remove', async (btn) => {
  const ok = await confirmSheet({ title: 'このページ数の記録を消しますか？', ok: '消す', danger: true });
  if (ok) await store.removeReading(btn.dataset.date);
});

// ---------------------------------------------------------------- 取り込み

// 読み取った内容で、日記アプリの中の写しを入れ替える。入れ替えたら true
async function applyLibrary(parsed) {
  const prev = store.state.library.books;
  const d = diffLibrary(prev, parsed.books);
  // 古いコピーや一部だけのファイルを、うっかり取り込んで減らしてしまわないように確かめる
  if (prev.length >= 10 && d.total < prev.length / 2) {
    const ok = await confirmSheet({
      title: '冊数がかなり減ります',
      message: `いまは${prev.length}冊ですが、取り込む内容は${d.total}冊です。この内容に入れ替えますか？`,
      ok: '入れ替える',
    });
    if (!ok) return false;
  }
  // コピーとCSVでは本の目印（id）の付け方が違うので、取り込み方を変えたときは違いを数えない
  const sameSource = (store.state.library.source || 'json') === parsed.source;
  await store.setLibrary(parsed);
  if (!prev.length || !sameSource) toast(`読書記録を取り込みました（${d.total}冊）`, { ms: 3200 });
  else if (!d.added && !d.changed && !d.removed) toast(`読書記録は最新です（${d.total}冊）`, { ms: 3200 });
  else {
    const parts = [d.added ? `新しく${d.added}冊` : '', d.changed ? `変更${d.changed}冊` : '', d.removed ? `削除${d.removed}冊` : ''];
    toast(`読書記録を更新しました（${parts.filter(Boolean).join('・')}）`, { ms: 3200 });
  }
  return true;
}

const NOT_FOUND = 'コピーされた読書記録が見つかりませんでした。読書記録アプリで「日記アプリへ渡す」を押してから、もう一度お試しください。';

// 読み取れなかった理由を、画面に出す文章にする
function explain(err) {
  const message = (err && err.message) || '';
  if (!message || message === '中身が空です' || message === '読書記録アプリのデータではないようです') return NOT_FOUND;
  return message + '。';
}

// 「更新する」：コピーしてある内容をそのまま取り込む。読めなければ、手順の書いてあるシートを開く
on('reading-sync', async () => {
  let text;
  try {
    text = await navigator.clipboard.readText();
  } catch (e) {
    openLibrarySheet();
    return;
  }
  let parsed;
  try {
    parsed = parseLibrary(text);
  } catch (e) {
    openLibrarySheet({ note: explain(e) });
    return;
  }
  await applyLibrary(parsed);
});

on('reading-import', () => openLibrarySheet());

export function openLibrarySheet({ note = '' } = {}) {
  const count = store.state.library.books.length;
  const sheet = openSheet({
    title: '読書記録を取り込む',
    body: html`
      <p class="hint warn" data-x="note" ${note ? '' : raw('hidden')}>${note}</p>
      <ol class="steps">
        <li>読書記録アプリを開き、いちばん下の「日記アプリへ渡す」を押します。</li>
        <li>この画面に戻って、下のボタンを押します。</li>
      </ol>
      <button type="button" class="btn primary block" data-x="paste">${raw(icon.inbox)}<span>貼り付けて取り込む</span></button>
      <p class="hint center">iPhone では、押したあとに出る「ペースト」をタップします。</p>
      <div class="lib-alt">
        <p class="hint">うまくいかないときは、下の枠を長押しして「ペースト」するか、読書記録アプリの「CSVで書き出す」で保存したファイルを選んでください。</p>
        <textarea class="input mono" rows="3" data-x="text" placeholder="ここに貼り付け" autocapitalize="off" autocomplete="off" spellcheck="false" aria-label="読書記録アプリでコピーした内容"></textarea>
        <p class="hint" data-x="status" hidden></p>
        <div class="btn-row two">
          <label class="btn soft" for="library-file">ファイルを選ぶ</label>
          <button type="button" class="btn soft" data-x="import" disabled>この内容を取り込む</button>
        </div>
        <input type="file" id="library-file" class="visually-hidden" accept=".csv,.json,.txt,text/csv,application/json,text/plain" tabindex="-1" aria-hidden="true" />
      </div>
      <p class="hint">取り込むと、日記アプリの中の読書記録は、読書記録アプリの最新の内容に入れ替わります${count ? `（いまは${count}冊）` : ''}。本や感想を直すときは、読書記録アプリで直してから取り込み直してください。</p>`,
  });
  const $ = (name) => sheet.body.querySelector(`[data-x="${name}"]`);
  const ta = $('text');
  const status = $('status');
  const importBtn = $('import');
  let typed = null; // 入力欄の内容を読み取った結果

  const showNote = (message) => {
    $('note').textContent = message;
    $('note').hidden = !message;
  };

  // 読み取って取り込む。読めなければ理由を出す
  const take = async (text) => {
    let parsed;
    try {
      parsed = parseLibrary(text);
    } catch (e) {
      showNote(explain(e));
      return;
    }
    if (await applyLibrary(parsed)) sheet.close();
  };

  ta.addEventListener('input', () => {
    typed = null;
    let message = '';
    if (ta.value.trim()) {
      try {
        typed = parseLibrary(ta.value);
        message = `${typed.books.length}冊を読み取りました。`;
      } catch (e) {
        message = `${e.message}。`;
      }
    }
    status.textContent = message;
    status.hidden = !message;
    importBtn.disabled = !typed;
  });

  sheet.body.addEventListener('change', async (e) => {
    if (e.target.id !== 'library-file') return;
    const file = e.target.files && e.target.files[0];
    e.target.value = '';
    if (!file) return;
    let text;
    try {
      text = await file.text();
    } catch (err) {
      showNote('このファイルは読み込めませんでした。');
      return;
    }
    await take(text);
  });

  sheet.body.addEventListener('click', async (e) => {
    if (e.target.closest('[data-x="paste"]')) {
      let text;
      try {
        text = await navigator.clipboard.readText();
      } catch (err) {
        showNote('貼り付けられませんでした。下の枠を長押しして「ペースト」を選んでください。');
        ta.focus();
        return;
      }
      await take(text);
      return;
    }
    if (e.target.closest('[data-x="import"]') && typed) {
      if (await applyLibrary(typed)) sheet.close();
    }
  });
  return sheet;
}
