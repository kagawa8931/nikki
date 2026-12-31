// オフラインでも開けるようにするためのサービスワーカー。
//
// しくみ
//  ・ASSETS のファイルをまとめて端末に保存し、ふだんは保存したものをそのまま返す（通信なしで開ける）。
//  ・アプリを開くたびにサーバーの最新と中身を比べ、1つでも変わっていたら全ファイルをまとめて入れ替える。
//    新しい保存先を作りきってから切り替えるので、新旧のファイルが混ざらない。
//  ・ファイルを直して公開し直すだけでよく、バージョン番号を手で書き換える必要はない。
//  ・ファイルを追加したときだけ、下の ASSETS に書き足す。
//
// 日記などのデータは IndexedDB に入っていて、ここで扱う保存先（Cache）とは別。更新してもデータは消えない。

const ASSETS = [
  'index.html',
  'manifest.webmanifest',
  'css/app.css',
  'js/app.js',
  'js/audio.js',
  'js/backup.js',
  'js/db.js',
  'js/exercise.js',
  'js/format.js',
  'js/library.js',
  'js/nav.js',
  'js/pager.js',
  'js/photo.js',
  'js/stats.js',
  'js/store.js',
  'js/texts.js',
  'js/timer.js',
  'js/ui.js',
  'js/util.js',
  'js/views/calendar.js',
  'js/views/day.js',
  'js/views/diary.js',
  'js/views/library.js',
  'js/views/meditation.js',
  'js/views/records.js',
  'js/views/settings.js',
  'js/views/trainer.js',
  'js/views/workout.js',
  'icons/icon-180.png',
  'icons/icon-192.png',
  'icons/icon-512.png',
  'icons/icon-maskable-512.png',
];

const PREFIX = 'nikki-app-';
const META = 'nikki-meta';
const BASE = new URL('./', self.location.href).href; // このアプリが置かれている場所
const BASE_PATH = new URL(BASE).pathname;
// 手元で開発しているとき（localhost）は、直したファイルがすぐ反映されるよう通信を優先する
const DEV = self.location.hostname === 'localhost';

const keyOf = (path) => new URL(path, BASE).href;
const pad2 = (n) => String(n).padStart(2, '0');

// ---- 「今使っている保存先」の覚え書き ----

let current = null; // { name, version }

async function readMeta() {
  const meta = await caches.open(META);
  const res = await meta.match(keyOf('__current__'));
  if (!res) return null;
  try {
    const data = await res.json();
    return data && data.name ? data : null;
  } catch (err) {
    return null;
  }
}

async function writeMeta(data) {
  const meta = await caches.open(META);
  await meta.put(keyOf('__current__'), new Response(JSON.stringify(data), { headers: { 'Content-Type': 'application/json' } }));
  current = data;
}

async function fromCache(path) {
  if (!current) current = await readMeta();
  if (!current) return null;
  const key = keyOf(path);
  let hit = await (await caches.open(current.name)).match(key);
  if (!hit) {
    // 別のところで入れ替えが済んでいるかもしれないので、覚え書きを読み直してもう一度だけ探す
    const latest = await readMeta();
    if (latest && latest.name !== current.name) {
      current = latest;
      hit = await (await caches.open(current.name)).match(key);
    }
  }
  return hit || null;
}

// ---- 最新との比較と入れ替え ----

async function fetchAll() {
  return Promise.all(
    ASSETS.map(async (path) => {
      const res = await fetch(keyOf(path), { cache: 'no-cache' });
      if (!res.ok) throw new Error(`${path}: ${res.status}`);
      return {
        path,
        bytes: await res.arrayBuffer(),
        type: res.headers.get('Content-Type') || '',
        modified: Date.parse(res.headers.get('Last-Modified') || '') || 0,
      };
    })
  );
}

function sameBytes(a, b) {
  if (a.byteLength !== b.byteLength) return false;
  const x = new Uint8Array(a);
  const y = new Uint8Array(b);
  for (let i = 0; i < x.length; i++) if (x[i] !== y[i]) return false;
  return true;
}

async function isSame(name, files) {
  const cache = await caches.open(name);
  for (const file of files) {
    const old = await cache.match(keyOf(file.path));
    if (!old) return false;
    if (!sameBytes(await old.arrayBuffer(), file.bytes)) return false;
  }
  return true;
}

// 「バージョン」として見せるのは、いちばん新しいファイルの更新日時
function versionOf(files) {
  const newest = Math.max(0, ...files.map((f) => f.modified));
  const d = new Date(newest || Date.now());
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())} ${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
}

// 最新を取りにいき、変わっていれば入れ替える。前の版から入れ替わったときだけ true を返す
async function refresh() {
  const files = await fetchAll();
  const before = await readMeta();
  if (before && (await isSame(before.name, files))) {
    current = before;
    return false;
  }
  const name = PREFIX + Date.now();
  const cache = await caches.open(name);
  await Promise.all(
    files.map((f) => cache.put(keyOf(f.path), new Response(f.bytes, { headers: f.type ? { 'Content-Type': f.type } : {} })))
  );
  // ここで切り替える。消すのは自分が置き換えた古い保存先だけ（残りは activate でまとめて片づける）
  const replaced = await readMeta();
  await writeMeta({ name, version: versionOf(files) });
  if (replaced && replaced.name !== name) await caches.delete(replaced.name);
  return !!before;
}

// 2つの確認が同時に走らないよう、順番に実行する
let queue = Promise.resolve();
function inOrder(fn) {
  const run = queue.then(fn, fn);
  queue = run.catch(() => {});
  return run;
}

async function notifyUpdated() {
  const list = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
  for (const client of list) {
    if (client.url.startsWith(BASE)) client.postMessage({ type: 'updated' });
  }
}

let lastCheckAt = 0;

async function checkUpdate() {
  lastCheckAt = Date.now();
  const replaced = await inOrder(refresh);
  if (replaced && !DEV) await notifyUpdated();
}

// 画面を開いた少しあとに、画面からの合図を待たずに自分でも最新を確かめる。
// 保存してある版が壊れていて画面が動かないときでも、直した版に入れ替われるようにするため。
// （画面が元気なら先に合図が届いているので、ここでは何もしない）
function checkLater(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms))
    .then(() => (Date.now() - lastCheckAt < 20000 ? null : checkUpdate()))
    .catch(() => {});
}

async function sweep() {
  const meta = await readMeta();
  const names = await caches.keys();
  await Promise.all(
    names.filter((n) => n.startsWith(PREFIX) && !(meta && n === meta.name)).map((n) => caches.delete(n))
  );
}

// ---- 出来事ごとの処理 ----

self.addEventListener('install', (event) => {
  event.waitUntil(checkUpdate().then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(sweep().then(() => self.clients.claim()));
});

self.addEventListener('message', (event) => {
  const data = event.data || {};
  if (data.type === 'check-update') {
    // つながらないときは何もしない（次に開いたときにまた確かめる）
    event.waitUntil(checkUpdate().catch(() => {}));
  } else if (data.type === 'version') {
    const port = event.ports && event.ports[0];
    if (!port) return;
    event.waitUntil(
      readMeta()
        .then((meta) => port.postMessage({ version: meta ? meta.version : '' }))
        .catch(() => port.postMessage({ version: '' }))
    );
  }
});

async function cacheFirst(request, path) {
  return (await fromCache(path)) || fetch(request);
}

async function networkFirst(url, path) {
  try {
    return await fetch(url, { cache: 'no-cache' });
  } catch (err) {
    const hit = await fromCache(path);
    if (hit) return hit;
    throw err;
  }
}

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (!url.href.startsWith(BASE)) return; // このアプリの外への通信には手を出さない
  const path = url.pathname.slice(BASE_PATH.length) || 'index.html';
  event.respondWith(DEV ? networkFirst(url.href, path) : cacheFirst(request, path));
  if (request.mode === 'navigate') event.waitUntil(checkLater(4000));
});
