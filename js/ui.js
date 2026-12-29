// 画面の共通部品：ボタンの受け付け、下から出るシート、短い通知、コピー、アイコン

import { html, raw } from './util.js';

// ---- アイコン（線画） ----

const svg = (inner, size = 24) =>
  `<svg viewBox="0 0 24 24" width="${size}" height="${size}" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${inner}</svg>`;

export const icon = {
  left: svg('<path d="M15 5l-7 7 7 7"/>'),
  right: svg('<path d="M9 5l7 7-7 7"/>'),
  chevron: svg('<path d="M9 5l7 7-7 7"/>', 18),
  close: svg('<path d="M6 6l12 12M18 6L6 18"/>'),
  check: svg('<path d="M5 12.5l4.5 4.5L19 7.5"/>', 18),
  plus: svg('<path d="M12 5v14M5 12h14"/>', 20),
  gear: svg(
    '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/>',
    22
  ),
  camera: svg('<path d="M4 8h3l2-3h6l2 3h3a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1z"/><circle cx="12" cy="13.5" r="3.5"/>', 22),
  play: svg('<path d="M8 5.5v13l11-6.5z" fill="currentColor"/>', 22),
  send: svg('<path d="M12 15V4M7.5 8.5L12 4l4.5 4.5M5 14v4a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-4"/>', 22),
  inbox: svg('<path d="M12 4v11M7.5 10.5L12 15l4.5-4.5M5 14v4a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-4"/>', 22),
  copy: svg('<rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15V6a2 2 0 0 1 2-2h9"/>', 20),
  bell: svg('<path d="M6 16v-5a6 6 0 1 1 12 0v5l1.5 2h-15z"/><path d="M10 20.5a2 2 0 0 0 4 0"/>', 20),
  // タブ
  today: svg('<path d="M4 20l1-4.200L16.200 4.600a1.400 1.400 0 0 1 2 0l1.200 1.200a1.400 1.400 0 0 1 0 2L8.200 19z"/><path d="M14 7l3 3"/><path d="M13 20h7"/>'),
  meditation: svg('<path d="M12 4.500c2.200 2.600 2.200 6.400 0 9.500-2.200-3.100-2.200-6.900 0-9.500z"/><path d="M3.500 10c3.300 0 6 1.400 8.500 4-3.700 1.200-6.900 0.200-8.500-4z"/><path d="M20.500 10c-3.300 0-6 1.400-8.500 4 3.700 1.200 6.900 0.200 8.500-4z"/><path d="M6 18.500h12"/>'),
  workout: svg('<path d="M8.500 12h7"/><rect x="5.500" y="7.500" width="3" height="9" rx="1.200"/><rect x="15.500" y="7.500" width="3" height="9" rx="1.200"/><path d="M3 10v4M21 10v4"/>'),
  calendar: svg('<rect x="4" y="5" width="16" height="15" rx="3"/><path d="M4 10h16M9 3v4M15 3v4"/>'),
};

// ---- ボタンなどの受け付け ----
// HTML側に data-action="名前"（クリック）、data-input / data-change / data-submit を書き、
// ここで名前と処理を結びつける。

const handlers = new Map();
export function on(name, fn) {
  handlers.set(name, fn);
}

function dispatch(attr, e) {
  const target = e.target && e.target.closest ? e.target.closest(`[${attr}]`) : null;
  if (!target) return;
  const fn = handlers.get(target.getAttribute(attr));
  if (fn) fn(target, e);
}

export function initEvents() {
  document.addEventListener('click', (e) => {
    const target = e.target.closest ? e.target.closest('[data-action]') : null;
    if (!target || target.disabled) return;
    const fn = handlers.get(target.dataset.action);
    if (fn) fn(target, e);
  });
  document.addEventListener('input', (e) => dispatch('data-input', e));
  document.addEventListener('change', (e) => dispatch('data-change', e));
  document.addEventListener('submit', (e) => {
    const form = e.target.closest ? e.target.closest('[data-submit]') : null;
    if (!form) return;
    e.preventDefault();
    const fn = handlers.get(form.dataset.submit);
    if (fn) fn(form, e);
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && openSheets.length) openSheets[openSheets.length - 1].close();
    // 種目名などの欄では、キーボードの「完了」は入力を終えるだけにする。
    // （前回の数値が入った状態で、そのまま記録されてしまわないように）
    const el = e.target;
    if (e.key === 'Enter' && !e.isComposing && e.keyCode !== 229 && el && el.matches && el.matches('[data-enter="blur"]')) {
      e.preventDefault();
      el.blur();
    }
  });
  syncViewport();
  if (window.visualViewport) {
    window.visualViewport.addEventListener('resize', syncViewport);
    window.visualViewport.addEventListener('scroll', syncViewport);
  }
}

// キーボードが出ているあいだも、シートが見える範囲におさまるようにする
function syncViewport() {
  const vv = window.visualViewport;
  const style = document.documentElement.style;
  style.setProperty('--vvh', `${vv ? vv.height : window.innerHeight}px`);
  style.setProperty('--vvtop', `${vv ? vv.offsetTop : 0}px`);
}

// ---- 短い通知 ----

let toastTimer = null;
export function toast(message, { action, onAction, ms = 2600 } = {}) {
  const root = document.getElementById('toast-root');
  if (!root) return;
  const el = document.createElement('div');
  el.className = 'toast';
  el.setAttribute('role', 'status');
  const text = document.createElement('span');
  text.textContent = message;
  el.append(text);
  const remove = () => {
    el.classList.remove('show');
    setTimeout(() => el.remove(), 220);
  };
  if (action) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.textContent = action;
    btn.addEventListener('click', () => {
      remove();
      if (onAction) onAction();
    });
    el.append(btn);
  }
  root.replaceChildren(el);
  requestAnimationFrame(() => el.classList.add('show'));
  clearTimeout(toastTimer);
  toastTimer = setTimeout(remove, action ? Math.max(ms, 4500) : ms);
}

// ---- 下から出るシート ----

const openSheets = [];

export function openSheet({ title, body = '', onClose, compact = false }) {
  const wrap = document.createElement('div');
  wrap.className = 'sheet-backdrop';
  wrap.innerHTML = html`
    <div class="sheet ${compact ? 'compact' : ''}" role="dialog" aria-modal="true" aria-label="${title}">
      <div class="sheet-head">
        <h2>${title}</h2>
        <button type="button" class="icon-btn" data-sheet-close aria-label="閉じる">${raw(icon.close)}</button>
      </div>
      <div class="sheet-body"></div>
    </div>`.toString();
  const bodyEl = wrap.querySelector('.sheet-body');
  if (body instanceof Node) bodyEl.append(body);
  else bodyEl.innerHTML = String(body);

  let closed = false;
  const sheet = {
    el: wrap,
    body: bodyEl,
    close(result) {
      if (closed) return;
      closed = true;
      const i = openSheets.indexOf(sheet);
      if (i >= 0) openSheets.splice(i, 1);
      if (!openSheets.length) document.documentElement.classList.remove('has-sheet');
      wrap.classList.remove('show');
      wrap.classList.add('closing'); // 閉じていくあいだのタップは受けつけない（二度押しで二重に記録されないように）
      setTimeout(() => wrap.remove(), 240);
      if (onClose) onClose(result);
    },
  };
  // 背景のタップで閉じる（シートの中で始めた操作が外で終わった場合は閉じない）
  let downOnBackdrop = false;
  wrap.addEventListener('pointerdown', (e) => {
    downOnBackdrop = e.target === wrap;
  });
  wrap.addEventListener('click', (e) => {
    if (e.target.closest('[data-sheet-close]') || (e.target === wrap && downOnBackdrop)) sheet.close();
  });
  document.getElementById('overlay-root').append(wrap);
  openSheets.push(sheet);
  document.documentElement.classList.add('has-sheet');
  requestAnimationFrame(() => wrap.classList.add('show'));
  return sheet;
}

export function confirmSheet({ title, message = '', ok = 'OK', cancel = 'キャンセル', danger = false }) {
  return new Promise((resolve) => {
    let result = false;
    const sheet = openSheet({
      title,
      compact: true,
      onClose: () => resolve(result),
      body: html`
        ${message ? html`<p class="sheet-msg">${message}</p>` : ''}
        <div class="btn-row">
          <button type="button" class="btn" data-x="cancel">${cancel}</button>
          <button type="button" class="btn ${danger ? 'danger' : 'primary'}" data-x="ok">${ok}</button>
        </div>`,
    });
    sheet.body.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-x]');
      if (!btn) return;
      result = btn.dataset.x === 'ok';
      sheet.close();
    });
  });
}

// ---- コピー ----

export async function copyText(text) {
  try {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch (e) {
    // 下の方法で試す
  }
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.cssText = 'position:fixed;top:0;left:0;width:1px;height:1px;opacity:0;font-size:16px';
    document.body.append(ta);
    ta.select();
    ta.setSelectionRange(0, text.length);
    const ok = document.execCommand('copy');
    ta.remove();
    return ok;
  } catch (e) {
    return false;
  }
}

// 文章を見せて、コピーできるシート
export function openTextSheet({ title, text, hint = '', copied = null }) {
  const sheet = openSheet({
    title,
    body: html`
      ${hint ? html`<p class="hint">${hint}</p>` : ''}
      <pre class="text-box" tabindex="0">${text}</pre>
      <button type="button" class="btn primary block" data-x="copy">${raw(icon.copy)}<span>コピーする</span></button>
      <p class="hint center" data-x="copy-help" hidden>コピーできませんでした。上の文章を長押しして選択し、コピーしてください。</p>`,
  });
  const btn = sheet.body.querySelector('[data-x="copy"]');
  const label = btn.querySelector('span');
  const help = sheet.body.querySelector('[data-x="copy-help"]');
  const mark = (ok) => {
    label.textContent = ok ? 'コピーしました' : 'もう一度コピーする';
    btn.classList.toggle('done', ok);
    help.hidden = ok;
  };
  if (copied != null) mark(copied);
  btn.addEventListener('click', async () => mark(await copyText(text)));
  return sheet;
}
