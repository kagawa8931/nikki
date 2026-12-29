// 小さな SVG グラフ（折れ線と棒）。
// 決めごと：色は印（線・点・棒）だけに使い、文字はインク色。目盛りの線は細く控えめに。
// 数値はすべて「表で見る」からも読めるようにする（触ったときの吹き出しだけに頼らない）。

import { clamp, fmtNum } from './util.js';

const NS = 'http://www.w3.org/2000/svg';

function el(name, attrs, parent) {
  const node = document.createElementNS(NS, name);
  for (const [k, v] of Object.entries(attrs || {})) node.setAttribute(k, v);
  if (parent) parent.append(node);
  return node;
}

function text(parent, str, attrs) {
  const node = el('text', attrs, parent);
  node.textContent = str;
  return node;
}

export function fmtValue(v) {
  return Math.abs(v) >= 1000 ? Math.round(v).toLocaleString('ja-JP') : fmtNum(v);
}

// 目盛りの数字：1万以上になる軸は「1.5万」のように短く
function fmtTick(v, max) {
  if (max >= 10000) return v === 0 ? '0' : `${fmtNum(v / 10000, 1)}万`;
  return fmtValue(v);
}

// きりのよい目盛りを作る
function niceTicks(lo, hi, count) {
  const span = hi - lo || 1;
  const rough = span / count;
  const mag = 10 ** Math.floor(Math.log10(rough));
  const norm = rough / mag;
  const step = (norm <= 1 ? 1 : norm <= 2 ? 2 : norm <= 2.5 ? 2.5 : norm <= 5 ? 5 : 10) * mag;
  const start = Math.floor(lo / step + 1e-9) * step;
  const end = Math.ceil(hi / step - 1e-9) * step;
  const ticks = [];
  for (let v = start; v <= end + step / 2; v += step) ticks.push(Math.round(v * 1e6) / 1e6);
  return ticks;
}

function widthOf(box) {
  return Math.max(240, Math.round(box.getBoundingClientRect().width) || 320);
}

// 吹き出し：値を大きく、ラベルは添えもの
function makeTip(box) {
  const tip = document.createElement('div');
  tip.className = 'chart-tip';
  tip.hidden = true;
  box.append(tip);
  return {
    show(x, y, value, label, extra) {
      tip.replaceChildren();
      const strong = document.createElement('strong');
      strong.textContent = value;
      const span = document.createElement('span');
      span.textContent = label;
      tip.append(strong, span);
      if (extra) {
        const small = document.createElement('small');
        small.textContent = extra;
        tip.append(small);
      }
      tip.hidden = false;
      const w = tip.offsetWidth;
      const h = tip.offsetHeight;
      const left = clamp(x - w / 2, 0, Math.max(0, box.clientWidth - w));
      const top = y - h - 12 < 0 ? y + 14 : y - h - 12;
      tip.style.left = `${left}px`;
      tip.style.top = `${top}px`;
    },
    hide() {
      tip.hidden = true;
    },
  };
}

// 触って値を読むための共通処理（マウス・指・キーボード）
function attachPointer(svg, hit, count, pick, select, clear) {
  let current = -1;
  const set = (i) => {
    current = clamp(i, 0, count - 1);
    select(current);
  };
  hit.addEventListener('pointerdown', (e) => set(pick(e)));
  hit.addEventListener('pointermove', (e) => {
    if (e.pointerType === 'mouse' || e.buttons) set(pick(e));
  });
  hit.addEventListener('pointerleave', (e) => {
    if (e.pointerType === 'mouse') {
      current = -1;
      clear();
    }
  });
  svg.setAttribute('tabindex', '0');
  svg.addEventListener('keydown', (e) => {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    e.preventDefault();
    set((current < 0 ? count - 1 : current) + (e.key === 'ArrowLeft' ? -1 : 1));
  });
  svg.addEventListener('focus', () => {
    if (current < 0 && svg.matches(':focus-visible')) set(count - 1);
  });
  svg.addEventListener('blur', () => {
    current = -1;
    clear();
  });
}

// 折れ線グラフ
// points: [{ x: 数値（横の位置。日付なら通し日数）, value, label, extra }]（x の小さい順）
// xLabels: [{ x, text }] 横軸に出す目印
export function lineChart(box, { points, unit = '', xLabels = [], describe = '' }) {
  box.replaceChildren();
  if (!points.length) return;
  const W = widthOf(box);
  const H = 196;
  const m = { t: 24, r: 20, b: 28, l: 44 };
  const iw = W - m.l - m.r;
  const ih = H - m.t - m.b;

  const values = points.map((p) => p.value);
  let lo = Math.min(...values);
  let hi = Math.max(...values);
  const pad = lo === hi ? Math.max(1, Math.abs(hi) * 0.1) : (hi - lo) * 0.18;
  lo = Math.max(0, lo - pad);
  hi += pad;
  const ticks = niceTicks(lo, hi, 3);
  const y0 = ticks[0];
  const y1 = ticks[ticks.length - 1];
  const x0 = points[0].x;
  const x1 = points[points.length - 1].x;
  const X = (v) => (x1 === x0 ? m.l + iw / 2 : m.l + ((v - x0) / (x1 - x0)) * iw);
  const Y = (v) => m.t + ih - ((v - y0) / (y1 - y0)) * ih;

  const svg = el('svg', { viewBox: `0 0 ${W} ${H}`, class: 'chart-svg', role: 'img', 'aria-label': describe });
  for (const t of ticks) {
    el('line', { x1: m.l, x2: W - m.r, y1: Y(t), y2: Y(t), class: t === y0 ? 'ch-axis' : 'ch-grid' }, svg);
    text(svg, fmtTick(t, y1), { x: m.l - 8, y: Y(t) + 4, class: 'ch-tick', 'text-anchor': 'end' });
  }
  for (const lab of xLabels) {
    const px = X(lab.x);
    const anchor = px < m.l + 16 ? 'start' : px > W - m.r - 16 ? 'end' : 'middle';
    text(svg, lab.text, { x: px, y: H - 8, class: 'ch-tick', 'text-anchor': anchor });
  }

  if (points.length > 1) {
    el('polyline', { points: points.map((p) => `${X(p.x).toFixed(1)},${Y(p.value).toFixed(1)}`).join(' '), class: 'ch-line' }, svg);
  }
  // 点が多いときは線だけにする（点どうしがつながって、線が破線のように見えてしまうため）
  const dense = points.length > 12;
  points.forEach((p, i) => {
    if (!dense || i === points.length - 1) el('circle', { cx: X(p.x), cy: Y(p.value), r: 4, class: 'ch-dot' }, svg);
  });

  // 最新の値だけ、線の終わりに直接書く
  const last = points[points.length - 1];
  const prev = points[points.length - 2];
  const below = prev && prev.value > last.value;
  const endLabel = text(svg, `${fmtValue(last.value)}${unit}`, {
    x: X(last.x),
    y: Y(last.value) + (below ? 20 : -11),
    class: 'ch-label',
    'text-anchor': points.length === 1 ? 'middle' : 'end',
  });
  if (points.length > 1) endLabel.setAttribute('x', Math.min(W - 2, X(last.x) + 6));

  const cross = el('line', { y1: m.t, y2: m.t + ih, class: 'ch-cross', visibility: 'hidden' }, svg);
  const focus = el('circle', { r: 6, class: 'ch-dot ch-focus', visibility: 'hidden' }, svg);
  const hit = el('rect', { x: 0, y: 0, width: W, height: H, class: 'ch-hit' }, svg);
  box.append(svg);
  const tip = makeTip(box);

  const scale = () => svg.getBoundingClientRect().width / W || 1;
  attachPointer(
    svg,
    hit,
    points.length,
    (e) => {
      const px = (e.clientX - svg.getBoundingClientRect().left) / scale();
      let best = 0;
      let dist = Infinity;
      points.forEach((p, i) => {
        const d = Math.abs(X(p.x) - px);
        if (d < dist) {
          dist = d;
          best = i;
        }
      });
      return best;
    },
    (i) => {
      const p = points[i];
      cross.setAttribute('x1', X(p.x));
      cross.setAttribute('x2', X(p.x));
      cross.setAttribute('visibility', 'visible');
      focus.setAttribute('cx', X(p.x));
      focus.setAttribute('cy', Y(p.value));
      focus.setAttribute('visibility', 'visible');
      tip.show(X(p.x) * scale(), Y(p.value) * scale(), `${fmtValue(p.value)}${unit}`, p.label, p.extra);
    },
    () => {
      cross.setAttribute('visibility', 'hidden');
      focus.setAttribute('visibility', 'hidden');
      tip.hide();
    }
  );
}

// 上の角だけ丸い棒（根元は基準線にそろえて四角のまま）
function barPath(x, y, w, h, r) {
  const rr = Math.min(r, w / 2, h);
  return `M${x},${y + h}V${y + rr}Q${x},${y} ${x + rr},${y}H${x + w - rr}Q${x + w},${y} ${x + w},${y + rr}V${y + h}Z`;
}

// 棒グラフ
// bars: [{ value, tick（横軸に出す文字。空なら出さない）, label（吹き出し用） }]
export function barChart(box, { bars, unit = '', describe = '' }) {
  box.replaceChildren();
  if (!bars.length) return;
  const W = widthOf(box);
  const H = 196;
  const m = { t: 24, r: 12, b: 28, l: 44 };
  const iw = W - m.l - m.r;
  const ih = H - m.t - m.b;
  const max = Math.max(0, ...bars.map((b) => b.value));
  const ticks = niceTicks(0, max || 1, 3);
  const y1 = ticks[ticks.length - 1];
  const Y = (v) => m.t + ih - (v / y1) * ih;
  const slot = iw / bars.length;
  const bw = clamp(slot - 6, 4, 24);

  const svg = el('svg', { viewBox: `0 0 ${W} ${H}`, class: 'chart-svg', role: 'img', 'aria-label': describe });
  for (const t of ticks) {
    el('line', { x1: m.l, x2: W - m.r, y1: Y(t), y2: Y(t), class: t === 0 ? 'ch-axis' : 'ch-grid' }, svg);
    text(svg, fmtTick(t, y1), { x: m.l - 8, y: Y(t) + 4, class: 'ch-tick', 'text-anchor': 'end' });
  }
  const marks = bars.map((b, i) => {
    const cx = m.l + slot * (i + 0.5);
    if (b.tick) text(svg, b.tick, { x: cx, y: H - 8, class: 'ch-tick', 'text-anchor': 'middle' });
    if (b.value <= 0) return null;
    const h = Math.max(2, (b.value / y1) * ih);
    return el('path', { d: barPath(cx - bw / 2, m.t + ih - h, bw, h, 4), class: 'ch-bar' }, svg);
  });
  const hit = el('rect', { x: m.l, y: 0, width: iw, height: H, class: 'ch-hit' }, svg);
  box.append(svg);

  // 棒の上には数字を書かない（となりの棒と重なって読みにくい）。今週の値は見出しの横に出す
  const tip = makeTip(box);
  const scale = () => svg.getBoundingClientRect().width / W || 1;
  attachPointer(
    svg,
    hit,
    bars.length,
    (e) => Math.floor(((e.clientX - svg.getBoundingClientRect().left) / scale() - m.l) / slot),
    (i) => {
      marks.forEach((node, j) => node && node.classList.toggle('on', j === i));
      const cx = m.l + slot * (i + 0.5);
      tip.show(cx * scale(), Y(bars[i].value) * scale(), `${fmtValue(bars[i].value)}${unit}`, bars[i].label);
    },
    () => {
      marks.forEach((node) => node && node.classList.remove('on'));
      tip.hide();
    }
  );
}

// グラフと同じ中身の表（折りたたみ）
export function tableView(box, { head, rows }) {
  const details = document.createElement('details');
  details.className = 'chart-table';
  const summary = document.createElement('summary');
  summary.textContent = '数値を表で見る';
  const table = document.createElement('table');
  const thead = table.createTHead().insertRow();
  for (const h of head) {
    const th = document.createElement('th');
    th.textContent = h;
    thead.append(th);
  }
  const tbody = table.createTBody();
  for (const row of rows) {
    const tr = tbody.insertRow();
    for (const cell of row) tr.insertCell().textContent = cell;
  }
  details.append(summary, table);
  box.append(details);
}
