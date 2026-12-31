// 設定とデータ：JSON の書き出し・読み込み、読書記録の取り込み、週の始まり、データの削除。

import { buildBackup, inspectBackup, markBackedUp, restoreBackup } from '../backup.js';
import * as store from '../store.js';
import { confirmSheet, icon, on, openSheet, toast } from '../ui.js';
import { fmtDate, html, raw, ymd } from '../util.js';
import { openLibrarySheet } from './library.js';

on('open-settings', () => openSettings());

// ---------------------------------------------------------------- 書き出し

function download(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}

function canShareFile(file) {
  try {
    return !!(navigator.canShare && navigator.canShare({ files: [file] }));
  } catch (e) {
    return false;
  }
}

// ---------------------------------------------------------------- 読み込み

const COUNT_LABEL = [
  ['diary', '日記', '日分'],
  ['photos', '写真', '枚'],
  ['meditations', '瞑想', '件'],
  ['workouts', '運動', '件'],
  ['plans', 'メニュー', '日分'],
  ['library', '読書記録', '冊'],
  ['readingLogs', '読んだページ数', '日分'],
];

async function importFile(file) {
  let data;
  try {
    data = JSON.parse(await file.text());
  } catch (e) {
    toast('このファイルは読み込めませんでした（JSON ではないようです）');
    return;
  }
  let info;
  try {
    info = inspectBackup(data);
  } catch (e) {
    toast(e.message);
    return;
  }
  const summary = COUNT_LABEL.filter(([k]) => info.counts[k]).map(([k, label, unit]) => `${label} ${info.counts[k]}${unit}`);
  let mode = null;
  const sheet = openSheet({
    title: 'データを読み込む',
    compact: true,
    onClose: async () => {
      if (!mode) return;
      if (mode === 'replace') {
        const ok = await confirmSheet({
          title: 'すべて入れ替えますか？',
          message: 'いまこの端末にあるデータは消えて、ファイルの内容に置き換わります。',
          ok: '入れ替える',
          danger: true,
        });
        if (!ok) return;
      }
      toast('読み込んでいます…', { ms: 60000 });
      try {
        await restoreBackup(data, mode);
        toast('読み込みました');
      } catch (e) {
        console.error(e);
        toast('読み込みの途中で失敗しました');
      }
    },
    body: html`
      <p class="sheet-msg">
        ${info.exportedAt ? `${fmtDate(ymd(new Date(info.exportedAt)), { year: true })}に書き出したファイルです。` : ''}
        ${summary.length ? summary.join('、') : '中身は空です'}
      </p>
      <div class="btn-col">
        <button type="button" class="btn primary" data-x="merge">いまのデータに足す</button>
        <button type="button" class="btn" data-x="replace">すべて入れ替える</button>
        <button type="button" class="btn ghost" data-x="cancel">やめる</button>
      </div>
      <p class="hint">「足す」では、同じ日・同じ記録は新しいほうが残ります。</p>`,
  });
  sheet.body.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-x]');
    if (!btn) return;
    mode = btn.dataset.x === 'cancel' ? null : btn.dataset.x;
    sheet.close();
  });
}

// ---------------------------------------------------------------- シート本体

async function storageLine() {
  try {
    if (!navigator.storage || !navigator.storage.estimate) return '';
    const { usage } = await navigator.storage.estimate();
    if (usage == null) return '';
    return `使用量：約${usage < 1048576 ? `${Math.max(1, Math.round(usage / 1024))}KB` : `${(usage / 1048576).toFixed(1)}MB`}`;
  } catch (e) {
    return '';
  }
}

// ホーム画面のアイコンから開いているか
function isInstalled() {
  return navigator.standalone === true || Boolean(window.matchMedia && window.matchMedia('(display-mode: standalone)').matches);
}

function appVersion() {
  return new Promise((resolve) => {
    const sw = navigator.serviceWorker && navigator.serviceWorker.controller;
    if (!sw) {
      resolve('');
      return;
    }
    const ch = new MessageChannel();
    const timer = setTimeout(() => resolve(''), 1500);
    ch.port1.onmessage = (e) => {
      clearTimeout(timer);
      resolve(e.data && e.data.version ? String(e.data.version) : '');
    };
    sw.postMessage({ type: 'version' }, [ch.port2]);
  });
}

function openSettings() {
  const sheet = openSheet({ title: '設定とデータ' });
  let prepared = null; // 書き出しの準備ができたファイル
  let unsubscribe = () => {};

  const draw = () => {
    const s = store.state.settings;
    const lib = store.state.library;
    const syncedAt = lib.syncedAt && isFinite(Date.parse(lib.syncedAt)) ? fmtDate(ymd(new Date(lib.syncedAt)), { year: true }) : '';
    sheet.body.innerHTML = html`
      <section class="set-group">
        <h3>バックアップ</h3>
        <p class="hint">
          データはこの端末の中だけに保存されています。ときどき書き出しておくと安心です。
          ${s.lastBackupAt ? `（前回の書き出し：${fmtDate(ymd(new Date(s.lastBackupAt)), { year: true })}）` : '（まだ書き出していません）'}
        </p>
        <label class="check-line"><input type="checkbox" data-x="with-photos" checked /><span>写真も含める</span></label>
        <div data-x="export-area">
          <button type="button" class="btn soft block" data-x="export">JSON で書き出す</button>
        </div>
        <label class="btn soft block" for="import-file">JSON を読み込む</label>
        <input type="file" id="import-file" class="visually-hidden" accept="application/json,.json" tabindex="-1" aria-hidden="true" />
      </section>

      <section class="set-group">
        <h3>読書記録</h3>
        <p class="hint">
          読書は「読書記録アプリ」でつけます。取り込むと、カレンダーで日をタップしたときに、その日に読んでいた本と感想が並びます。
          ${lib.books.length ? `（${lib.books.length}冊${syncedAt ? `・${syncedAt}に取り込み` : ''}）` : '（まだ取り込んでいません）'}
        </p>
        <button type="button" class="btn soft block" data-x="library-import">${raw(icon.inbox)}<span>読書記録を取り込む</span></button>
      </section>

      <section class="set-group">
        <h3>週の始まり</h3>
        <div class="seg" role="tablist" aria-label="週の始まり">
          <button type="button" role="tab" aria-selected="${s.weekStart === 1 ? 'true' : 'false'}" data-x="week" data-v="1">月曜日</button>
          <button type="button" role="tab" aria-selected="${s.weekStart === 0 ? 'true' : 'false'}" data-x="week" data-v="0">日曜日</button>
        </div>
      </section>

      <section class="set-group">
        <h3>このアプリについて</h3>
        <p class="hint">日記・瞑想・運動の記録と、取り込んだ読書記録は、すべてこの端末の中に保存されます。</p>
        ${isInstalled() ? '' : html`<p class="hint">iPhone では、Safari の共有ボタンから「ホーム画面に追加」を選ぶと、アプリのように使えて、データも消えにくくなります。</p>`}
        <p class="hint lines" data-x="about" hidden></p>
      </section>

      <section class="set-group">
        <button type="button" class="btn danger-text block" data-x="wipe">すべてのデータを消す</button>
      </section>`.toString();

    Promise.all([storageLine(), appVersion()]).then(([storage, version]) => {
      const el = sheet.body.querySelector('[data-x="about"]');
      if (!el) return;
      const extra = [storage, version ? `バージョン：${version}` : ''].filter(Boolean).join('\n');
      el.textContent = extra;
      el.hidden = !extra;
    });
  };

  draw();
  unsubscribe = store.subscribe((topics) => {
    if (topics.includes('library') || topics.includes('settings') || topics.includes('all')) draw();
  });
  const origClose = sheet.close;
  sheet.close = (r) => {
    unsubscribe();
    origClose(r);
  };

  sheet.body.addEventListener('change', (e) => {
    if (e.target.id !== 'import-file') return;
    const file = e.target.files && e.target.files[0];
    e.target.value = '';
    if (file) importFile(file);
  });

  sheet.body.addEventListener('click', async (e) => {
    const btn = e.target.closest('[data-x]');
    if (!btn) return;
    const x = btn.dataset.x;

    if (x === 'export') {
      const area = sheet.body.querySelector('[data-x="export-area"]');
      const withPhotos = sheet.body.querySelector('[data-x="with-photos"]').checked;
      btn.disabled = true;
      btn.textContent = '準備しています…';
      try {
        const { blob, filename } = await buildBackup({ includePhotos: withPhotos });
        const file = typeof File === 'function' ? new File([blob], filename, { type: 'application/json' }) : null;
        prepared = { blob, filename, file };
        const share = file && canShareFile(file);
        const size = blob.size < 1048576 ? `${Math.max(1, Math.round(blob.size / 1024))}KB` : `${(blob.size / 1048576).toFixed(1)}MB`;
        area.innerHTML = html`
          <p class="hint">準備できました（${filename}・${size}）</p>
          <button type="button" class="btn primary block" data-x="${share ? 'share' : 'download'}">${share ? 'ファイルを保存・共有する' : 'ファイルを保存する'}</button>
          ${share ? html`<button type="button" class="link-btn center" data-x="download">うまくいかないときは、こちらからダウンロード</button>` : ''}`.toString();
      } catch (err) {
        console.error(err);
        btn.disabled = false;
        btn.textContent = 'JSON で書き出す';
        toast('書き出しに失敗しました');
      }
      return;
    }

    if (x === 'share' && prepared) {
      try {
        await navigator.share({ files: [prepared.file] });
        await markBackedUp();
        toast('書き出しました');
      } catch (err) {
        if (!err || err.name !== 'AbortError') toast('共有できませんでした。ダウンロードをお試しください');
      }
      return;
    }

    if (x === 'download' && prepared) {
      download(prepared.blob, prepared.filename);
      await markBackedUp();
      toast('書き出しました');
      return;
    }

    if (x === 'library-import') {
      openLibrarySheet();
      return;
    }
    if (x === 'week') {
      await store.updateSettings({ weekStart: Number(btn.dataset.v) });
      return;
    }
    if (x === 'wipe') {
      const ok = await confirmSheet({
        title: 'すべてのデータを消しますか？',
        message: '日記・写真・瞑想・運動・メニュー・取り込んだ読書記録がすべて消えます。元には戻せません。',
        ok: 'すべて消す',
        danger: true,
      });
      if (!ok) return;
      await store.wipeAll();
      sheet.close();
      toast('すべてのデータを消しました');
    }
  });
  return sheet;
}
