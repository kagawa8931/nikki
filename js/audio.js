// 鐘の音。音声ファイルは使わず、その場で合成する（オフラインでも鳴る）。
// iPhone では、音を鳴らす準備（unlock）を必ずボタンを押した瞬間に行う必要がある。

let ctx = null;
let master = null;

function ensure() {
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return null;
  if (!ctx) {
    ctx = new AC();
    master = ctx.createGain();
    master.gain.value = 0.9;
    const limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = -8;
    limiter.knee.value = 6;
    limiter.ratio.value = 6;
    master.connect(limiter);
    limiter.connect(ctx.destination);
  }
  // 消音スイッチ（マナーモード）がオンでも鳴るようにする（対応している iOS のみ）
  try {
    if (navigator.audioSession) navigator.audioSession.type = 'playback';
  } catch (e) {
    // 対応していない環境ではそのまま
  }
  return ctx;
}

// ボタンを押した瞬間に呼ぶ
export function unlock() {
  const c = ensure();
  if (!c) return false;
  if (c.state !== 'running') c.resume().catch(() => {});
  try {
    const src = c.createBufferSource();
    src.buffer = c.createBuffer(1, 1, 22050);
    src.connect(c.destination);
    src.start(0);
  } catch (e) {
    // 無音の再生に失敗しても続ける
  }
  return true;
}

// 画面に戻ってきたときなどに、止まっていた音の準備をやり直す
export function resume() {
  if (ctx && ctx.state !== 'running') ctx.resume().catch(() => {});
}

// いま音を出せる状態かどうか
export const isReady = () => !!ctx && ctx.state === 'running';

// おりんのような音を1回鳴らす：倍音ごとに減衰の長さを変え、わずかにずらした2音でうなりを出す
function strike(at, { f0 = 432, level = 1, length = 1 } = {}) {
  const partials = [
    [1, 1.0, 7.5],
    [2.76, 0.42, 4.4],
    [5.4, 0.2, 2.6],
    [8.93, 0.08, 1.4],
  ];
  const out = ctx.createGain();
  out.gain.value = 0.34 * level;
  out.connect(master);
  partials.forEach(([ratio, amp, decay], i) => {
    for (const side of [-1, 1]) {
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.value = f0 * ratio + side * (0.35 + i * 0.3);
      const g = ctx.createGain();
      const d = decay * length;
      g.gain.setValueAtTime(0.0001, at);
      g.gain.exponentialRampToValueAtTime(amp * 0.5, at + 0.008);
      g.gain.exponentialRampToValueAtTime(0.0001, at + d);
      osc.connect(g);
      g.connect(out);
      osc.start(at);
      osc.stop(at + d + 0.05);
    }
  });
}

// kind: 'start'（1回）/ 'end'（3回）/ 'interval'（高めの音を小さく1回）
export function bell(kind) {
  const c = ensure();
  if (!c) return;
  const play = () => {
    const t = c.currentTime + 0.06;
    if (kind === 'end') {
      strike(t);
      strike(t + 2.6);
      strike(t + 5.2, { length: 1.2 });
    } else if (kind === 'interval') {
      strike(t, { f0: 648, level: 0.55, length: 0.6 });
    } else {
      strike(t);
    }
  };
  if (c.state === 'running') {
    play();
    return;
  }
  // 準備がすぐに整ったときだけ鳴らす。
  // 再読み込みのあとなど、画面にふれるまで音を出せないあいだの合図が、あとでまとめて鳴らないようにするため
  const asked = Date.now();
  c.resume()
    .then(() => {
      if (Date.now() - asked < 1500) play();
    })
    .catch(() => {});
}
