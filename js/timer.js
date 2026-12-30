// 瞑想タイマー。
// ・残り時間は「開始した時刻」から計算する（画面を離れて戻ってもずれない）
// ・タイマー中は画面が消えないようにする（Screen Wake Lock）
// ・終わったら、その日の記録に自動で追加して、ひとことメモを聞く
// ・途中でアプリが再読み込みされても、続きから再開できるよう状態を控えておく

import * as audio from './audio.js';
import * as store from './store.js';
import { confirmSheet, openSheet, toast } from './ui.js';
import { fmtClock, fmtDate, html, ymd } from './util.js';

const KEY = 'nikki.timer';
const RING_R = 132;
const RING_C = 2 * Math.PI * RING_R;

let session = null; // { minutes, totalMs, startedAt, pausedAt, pausedMs, interval, bells, bellIdx }
let overlay = null;
let tickId = null;
let wakeLock = null;

export const isRunning = () => !!session;

// 途中の合図を鳴らす時点（開始からのミリ秒）。終わりの鐘と重ならないよう、最後の20秒は除く
export function intervalOffsets(totalMs, interval) {
  const out = [];
  if (interval === 'half') {
    if (totalMs >= 120000) out.push(totalMs / 2);
    return out;
  }
  const step = Number(interval) * 60000;
  if (step > 0) for (let t = step; t < totalMs - 20000; t += step) out.push(t);
  return out;
}

export const INTERVAL_LABEL = {
  none: 'なし',
  half: 'まんなかで1回',
  1: '1分ごと',
  2: '2分ごと',
  5: '5分ごと',
  10: '10分ごと',
};

function persist() {
  try {
    if (session) {
      const { minutes, totalMs, startedAt, pausedAt, pausedMs, interval } = session;
      localStorage.setItem(KEY, JSON.stringify({ minutes, totalMs, startedAt, pausedAt, pausedMs, interval }));
    } else {
      localStorage.removeItem(KEY);
    }
  } catch (e) {
    // 控えを残せなくてもタイマー自体は続ける
  }
}

const elapsedMs = () => (session.pausedAt || Date.now()) - session.startedAt - session.pausedMs;

// ---- 画面を消さない ----

async function acquireWakeLock() {
  if ('wakeLock' in navigator && !wakeLock && document.visibilityState === 'visible') {
    try {
      const lock = await navigator.wakeLock.request('screen');
      if (!session) {
        lock.release().catch(() => {});
      } else {
        wakeLock = lock;
        lock.addEventListener('release', () => {
          if (wakeLock === lock) wakeLock = null;
          showStatus();
        });
      }
    } catch (e) {
      wakeLock = null;
    }
  }
  showStatus();
}

function releaseWakeLock() {
  if (wakeLock) {
    wakeLock.release().catch(() => {});
    wakeLock = null;
  }
}

function showStatus() {
  if (!overlay || !session) return;
  const el = overlay.querySelector('.timer-status');
  if (session.pausedAt) el.textContent = '一時停止中';
  else if (session.recovered && !audio.isReady()) el.textContent = '画面にふれると、鐘の音が鳴るようになります';
  else if (wakeLock) el.textContent = '画面はついたままになります';
  else el.textContent = '画面が自動で消える設定の場合はご注意ください';
}

// ---- 画面 ----

function mount() {
  overlay = document.createElement('div');
  overlay.className = 'timer-screen';
  overlay.dataset.tone = 'night'; // どのタブから出ても、静かな夜の色合いにする（css/app.css）
  overlay.setAttribute('role', 'dialog');
  overlay.setAttribute('aria-label', '瞑想タイマー');
  overlay.innerHTML = html`
    <p class="timer-top">${session.minutes}分の瞑想${session.interval !== 'none' ? `・合図 ${INTERVAL_LABEL[session.interval]}` : ''}</p>
    <div class="timer-ring">
      <svg viewBox="0 0 300 300" aria-hidden="true">
        <circle class="ring-track" cx="150" cy="150" r="${RING_R}" />
        <circle class="ring-progress" cx="150" cy="150" r="${RING_R}" stroke-dasharray="${RING_C}" stroke-dashoffset="0" transform="rotate(-90 150 150)" />
      </svg>
      <div class="timer-time" role="timer">--:--</div>
    </div>
    <p class="timer-status"></p>
    <div class="timer-actions">
      <button type="button" class="timer-btn" data-t="pause">一時停止</button>
      <button type="button" class="timer-btn ghost" data-t="stop">終了する</button>
    </div>`.toString();
  overlay.addEventListener('click', (e) => {
    audio.unlock(); // 再読み込み後でも、触れば音が鳴るようにする
    if (session && session.recovered) setTimeout(showStatus, 400);
    const btn = e.target.closest('[data-t]');
    if (!btn) return;
    if (btn.dataset.t === 'pause') togglePause();
    else stopEarly();
  });
  document.getElementById('overlay-root').append(overlay);
  document.documentElement.classList.add('has-timer');
  requestAnimationFrame(() => overlay && overlay.classList.add('show'));
}

function unmount() {
  if (!overlay) return;
  const el = overlay;
  overlay = null;
  el.classList.remove('show');
  document.documentElement.classList.remove('has-timer');
  setTimeout(() => el.remove(), 260);
}

function draw(remainMs) {
  if (!overlay) return;
  overlay.querySelector('.timer-time').textContent = fmtClock(remainMs / 1000);
  const done = 1 - Math.max(0, remainMs) / session.totalMs;
  overlay.querySelector('.ring-progress').setAttribute('stroke-dashoffset', (RING_C * done).toFixed(1));
  overlay.querySelector('[data-t="pause"]').textContent = session.pausedAt ? '再開する' : '一時停止';
  overlay.classList.toggle('paused', !!session.pausedAt);
}

// ---- 進行 ----

function tick() {
  if (!session) return;
  const elapsed = elapsedMs();
  if (!session.pausedAt) {
    while (session.bellIdx < session.bells.length && elapsed >= session.bells[session.bellIdx]) {
      // 画面を離れていて鳴らしそびれた合図は、あとからまとめて鳴らさない
      if (elapsed - session.bells[session.bellIdx] < 4000) audio.bell('interval');
      session.bellIdx++;
    }
    if (elapsed >= session.totalMs) {
      finish();
      return;
    }
  }
  draw(session.totalMs - elapsed);
}

function run() {
  mount();
  clearInterval(tickId);
  tickId = setInterval(tick, 200);
  acquireWakeLock();
  tick();
}

export function start({ minutes, interval = 'none' }) {
  if (session || !(minutes > 0)) return;
  audio.unlock();
  const totalMs = Math.round(minutes * 60000);
  session = {
    minutes,
    totalMs,
    startedAt: Date.now(),
    pausedAt: null,
    pausedMs: 0,
    interval,
    bells: intervalOffsets(totalMs, interval),
    bellIdx: 0,
  };
  persist();
  audio.bell('start');
  run();
}

function togglePause() {
  if (!session) return;
  if (session.pausedAt) {
    session.pausedMs += Date.now() - session.pausedAt;
    session.pausedAt = null;
    acquireWakeLock();
  } else {
    session.pausedAt = Date.now();
  }
  persist();
  showStatus();
  tick();
}

function cleanup() {
  clearInterval(tickId);
  tickId = null;
  session = null;
  persist();
  releaseWakeLock();
  unmount();
}

async function record(s, minutes) {
  return store.addMeditation({
    date: ymd(new Date(s.startedAt)),
    minutes,
    startedAt: new Date(s.startedAt).toISOString(),
    note: '',
  });
}

async function finish() {
  const s = session;
  cleanup();
  audio.bell('end');
  const rec = await record(s, s.minutes);
  openFinishSheet(rec);
}

// 途中で終了：ここまでの分を記録するかどうかを聞く
async function stopEarly() {
  if (!session) return;
  const s = session;
  const wasRunning = !s.pausedAt;
  if (wasRunning) togglePause();
  const minutes = Math.floor(elapsedMs() / 60000);
  const resume = () => {
    if (session === s && wasRunning && s.pausedAt) togglePause();
  };

  if (minutes < 1) {
    const ok = await confirmSheet({ title: '瞑想を終了しますか？', message: '1分たっていないので、記録は残りません。', ok: '終了する', cancel: '続ける' });
    if (ok && session === s) cleanup();
    else resume();
    return;
  }

  let choice = 'continue';
  const sheet = openSheet({
    title: '瞑想を終了しますか？',
    compact: true,
    onClose: async () => {
      if (session !== s) return;
      if (choice === 'continue') {
        resume();
        return;
      }
      cleanup();
      if (choice === 'save') openFinishSheet(await record(s, minutes));
    },
    body: html`
      <div class="btn-col">
        <button type="button" class="btn primary" data-x="save">ここまでの${minutes}分を記録する</button>
        <button type="button" class="btn" data-x="discard">記録せずに終了する</button>
        <button type="button" class="btn ghost" data-x="continue">瞑想を続ける</button>
      </div>`,
  });
  sheet.body.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-x]');
    if (!btn) return;
    choice = btn.dataset.x;
    sheet.close();
  });
}

function openFinishSheet(rec) {
  const sheet = openSheet({
    title: 'おつかれさまでした',
    body: html`
      <p class="finish-msg"><strong>${rec.minutes}分</strong>の瞑想を記録しました。</p>
      <form novalidate>
        <label class="field">
          <span>ひとことメモ（任意）</span>
          <input class="input" name="note" maxlength="200" placeholder="例：呼吸に集中できた" autocomplete="off" enterkeyhint="done" />
        </label>
        <button class="btn primary block">保存する</button>
      </form>`,
  });
  sheet.body.addEventListener('submit', async (e) => {
    e.preventDefault();
    const note = e.target.elements.namedItem('note').value.trim();
    if (note) await store.updateMeditation(rec.id, { note });
    sheet.close();
    if (note) toast('メモを保存しました');
  });
}

// ---- 画面に戻ってきたとき ----

document.addEventListener('visibilitychange', () => {
  if (document.visibilityState !== 'visible' || !session) return;
  audio.resume();
  acquireWakeLock();
  tick();
});

// ---- アプリの起動時：前回のタイマーが残っていたら続きから ----

export function recover() {
  let saved = null;
  try {
    saved = JSON.parse(localStorage.getItem(KEY) || 'null');
  } catch (e) {
    saved = null;
  }
  if (!saved || !(saved.totalMs > 0) || !(saved.startedAt > 0)) {
    persist();
    return;
  }
  const elapsed = (saved.pausedAt || Date.now()) - saved.startedAt - (saved.pausedMs || 0);
  if (!saved.pausedAt && elapsed >= saved.totalMs) {
    // アプリを閉じているあいだに終わっていた
    persist();
    const date = ymd(new Date(saved.startedAt));
    confirmSheet({
      title: '前回の瞑想を記録しますか？',
      message: `${fmtDate(date)}の${saved.minutes}分の瞑想が、記録されないまま終わっていました。`,
      ok: '記録する',
      cancel: '記録しない',
    }).then((ok) => {
      if (ok) record(saved, saved.minutes).then(() => toast('記録しました'));
    });
    return;
  }
  const bells = intervalOffsets(saved.totalMs, saved.interval || 'none');
  session = {
    minutes: saved.minutes,
    totalMs: saved.totalMs,
    startedAt: saved.startedAt,
    pausedAt: saved.pausedAt || null,
    pausedMs: saved.pausedMs || 0,
    interval: saved.interval || 'none',
    bells,
    bellIdx: bells.filter((t) => t <= elapsed).length,
    recovered: true, // 再読み込みから続けている（画面にふれるまで音を出せない）
  };
  run();
}
