// 4つの画面を、横に並んだページのように切り替える：左右に払う動き（スワイプ）と、切り替えるときの横すべり。
// 前半は「どう判断するか」だけで画面には触らない（tests/run.js で確かめる）。後半が実際に画面を動かす部分。

// ---------------------------------------------------------------- 判断

export const SLOP = 10; // 指がこれだけ動くまでは、縦に送るのか横に払うのかを決めない（px）
const ANGLE = 1.4; // 横の動きが縦のこの倍より大きければ「横に払った」とみなす
const EDGE = 20; // 画面の左右の端から始めた指は、端末の「戻る」などの操作にゆずる（px）
const COMMIT = 0.3; // 画面の幅のこの割合まで動かして離したら、切り替える
const FLICK = 0.4; // これより速く払って離したら、短い距離でも切り替える（px/ミリ秒）
const FLICK_MIN = 24; // ただし、これだけは動いていること（px）

// 指の動きが縦か横か。まだ決められないうちは null
export function axisOf(dx, dy, slop = SLOP) {
  const ax = Math.abs(dx);
  const ay = Math.abs(dy);
  if (ax < slop && ay < slop) return null;
  return ax >= slop && ax > ay * ANGLE ? 'x' : 'y';
}

// 指を左へ動かすと次（右どなり）の画面、右へ動かすと前の画面
export const stepOf = (dx) => (dx < 0 ? 1 : -1);

// となりの画面の番号。なければ -1（端から先へは回りこまない）
export function neighbor(index, step, count) {
  const next = index + step;
  return index >= 0 && next >= 0 && next < count ? next : -1;
}

// 端の画面でその先へ払ったとき：少しだけついてきて、離すと戻る。どれだけ引いても limit は超えない
export function resist(dx, limit = 56) {
  const d = Math.abs(dx);
  return Math.sign(dx) * limit * (1 - 1 / (d / (limit * 2.2) + 1));
}

// 指を離したとき、切り替えるかどうか。
// distance: 払った向きに進んだ距離（px）、velocity: 払った向きの速さ（px/ミリ秒。戻す向きなら負）
export function shouldCommit({ distance, width, velocity = 0 }) {
  if (!(distance > 0) || !(width > 0)) return false;
  if (distance >= width * COMMIT) return velocity > -FLICK / 2; // 大きく動かしても、最後に払い戻したら切り替えない
  return velocity >= FLICK && distance >= FLICK_MIN;
}

// 残りの距離に合わせた、すべり終わるまでの時間（ミリ秒）
export function settleMs(remaining, width) {
  const r = width > 0 ? Math.min(1, Math.max(0, remaining / width)) : 1;
  return Math.round(150 + 150 * r);
}

// 離す直前の速さ（px/ミリ秒）。samples: [{ t, x }]（古い順）。直近 span ミリ秒の動きだけを見る
export function velocityOf(samples, span = 100) {
  if (!samples || samples.length < 2) return 0;
  const last = samples[samples.length - 1];
  let first = last;
  for (let i = samples.length - 2; i >= 0; i--) {
    if (last.t - samples[i].t > span) break;
    first = samples[i];
  }
  const dt = last.t - first.t;
  return dt > 0 ? (last.x - first.x) / dt : 0;
}

// ---------------------------------------------------------------- 画面を動かす

// order:   タブの名前（左から順）
// viewOf:  名前 → その画面の要素
// toneOf:  名前 → 色合い（data-tone の値）
// current: いま表示しているタブの名前を返す
// enter:   入ってくる画面を見える状態にした直後に呼ぶ。中身を描いて、開く位置（縦の送り）を返す
// select:  切り替えると決まった瞬間に呼ぶ（タブの表示と全体の色合いを、すべり出しと同時に変える）
// done:    すべり終わって、入れ替えが済んだときに呼ぶ
// jump:    動きを減らす設定のとき、払って離したら呼ぶ（すべらせずに切り替える）
export function createPager({ order, viewOf, toneOf, current, enter, select, done, jump }) {
  const root = document.documentElement;
  const backs = [...document.querySelectorAll('#backdrop i')];
  let shown = 0; // いま見えているほうの地
  let run = null; // 進行中の切り替え
  let touch = null; // 追いかけている指
  let edge = null; // 端の画面で引いたぶんを戻している最中の { el, timer }

  const reduce = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;
  const canAnimate = () => !(reduce && reduce.matches) && !document.hidden;
  const width = () => root.clientWidth || window.innerWidth;
  const place = (el, x) => {
    el.style.transform = `translate3d(${x}px, 0, 0)`;
  };
  const release = (el) => {
    el.style.transition = '';
    el.style.transform = '';
    el.classList.remove('sliding');
  };

  // 地の色を、その場で切り替える（最初の表示や、すべらせない切り替えのとき）
  function setTone(tone) {
    if (!backs.length) return;
    backs[shown].dataset.tone = tone;
    backs[shown].classList.add('on');
  }

  // ---- 切り替えの段取り：begin（となりを用意）→ move（位置）→ settle（すべり終える）

  function begin(to, step, params) {
    const from = current();
    const a = viewOf(from);
    const b = viewOf(to);
    const y = window.scrollY;
    const focused = document.activeElement;
    if (focused && focused !== document.body && focused.blur) focused.blur(); // キーボードを閉じる（書きかけの日記はここで保存される）

    endEdge();
    const w = width();
    b.classList.add('active', 'peek', 'sliding');
    a.classList.add('sliding');
    place(b, step * w); // まず画面の外に置いてから、中身を描く
    let scrollTo = 0;
    try {
      scrollTo = enter(to, params, from) || 0;
    } catch (err) {
      // 中身を描けなかったら、すべらせるのをやめて元に戻す（呼んだ側が、すべらせずに切り替える）
      console.error(err);
      release(a);
      release(b);
      b.classList.remove('active', 'peek');
      return null;
    }
    if (window.scrollY !== y) window.scrollTo(0, y); // 中身を描くときにページが動いた分を戻す（いまの画面はまだ見えている）
    b.scrollTop = scrollTo;

    // 色合いが変わるときは、地も2枚並べて一緒に動かす
    let back = null;
    if (backs.length === 2 && toneOf(from) !== toneOf(to)) {
      back = backs[1 - shown];
      back.dataset.tone = toneOf(to);
      back.classList.add('on', 'sliding');
      backs[shown].classList.add('sliding');
      place(back, step * w);
    }
    root.classList.add('sliding');
    run = { from, to, step, a, b, back, scrollTo, w, x: 0, timer: 0, finish: null };
    return run;
  }

  const parts = (r) => (r.back ? [r.a, r.b, backs[shown], r.back] : [r.a, r.b]);

  // x: いまの画面の左右の位置（px）。となりの画面は、その横にぴったり並べる
  function move(r, x) {
    r.x = x;
    place(r.a, x);
    place(r.b, x + r.step * r.w);
    if (r.back) {
      place(backs[shown], x);
      place(r.back, x + r.step * r.w);
    }
  }

  function cleanup(r, commit) {
    clearTimeout(r.timer);
    if (r.onEnd) r.a.removeEventListener('transitionend', r.onEnd);
    for (const el of parts(r)) release(el);
    r.b.classList.remove('peek');
    root.classList.remove('sliding');
    run = null;
    if (commit) {
      r.a.classList.remove('active');
      if (r.back) {
        backs[shown].classList.remove('on');
        shown = 1 - shown;
      }
      done(r.to, r.scrollTo);
    } else {
      r.b.classList.remove('active');
      if (r.back) r.back.classList.remove('on');
    }
  }

  // commit: true なら切り替えて終える、false なら元の画面に戻して終える
  function settle(r, commit) {
    const target = commit ? -r.step * r.w : 0;
    const rest = Math.abs(target - r.x);
    const ms = canAnimate() && rest >= 1 ? settleMs(rest, r.w) : 0;
    if (commit) select(r.to);
    r.finish = () => {
      if (run === r) cleanup(r, commit);
    };
    if (!ms) {
      r.finish();
      return;
    }
    void r.a.offsetWidth; // ここまでの位置を確定させてから、動かし始める
    for (const el of parts(r)) el.style.transition = `transform ${ms}ms cubic-bezier(0.2, 0.8, 0.2, 1)`;
    move(r, target);
    // 画面の中の部品の動きが終わった合図（下から伝わってくる）とは区別する
    r.onEnd = (e) => {
      if (e.target === r.a && e.propertyName === 'transform') r.finish();
    };
    r.a.addEventListener('transitionend', r.onEnd);
    r.timer = setTimeout(r.finish, ms + 160); // 終わりの合図が来なくても、必ず片づける
  }

  // 進行中の切り替えがあれば、その場で終わらせる（すべっている最中に別のタブが押されたとき）
  function flush() {
    touch = null;
    endEdge();
    if (!run) return;
    if (run.finish) run.finish();
    else cleanup(run, false); // 指で動かしている途中だったら、元に戻す
  }

  // タブを押したときなど：横にすべらせて切り替える。すべらせられないときは false（呼んだ側がその場で切り替える）
  function slideTo(to, params) {
    flush();
    const from = current();
    const i = order.indexOf(from);
    const j = order.indexOf(to);
    if (i < 0 || j < 0 || i === j || !canAnimate()) return false;
    if (root.classList.contains('has-sheet') || root.classList.contains('has-timer')) return false;
    const r = begin(to, j > i ? 1 : -1, params);
    if (!r) return false;
    settle(r, true);
    return true;
  }

  // ---- 端の画面で、その先へ払ったとき：少しだけついてきて、離すと戻る

  function pullEdge(el, x) {
    if (!edge || edge.el !== el) {
      endEdge();
      edge = { el, timer: 0 };
      el.classList.add('sliding');
    }
    clearTimeout(edge.timer);
    el.style.transition = '';
    place(el, x);
  }

  function releaseEdge() {
    if (!edge) return;
    const e = edge;
    e.el.style.transition = 'transform 220ms cubic-bezier(0.2, 0.8, 0.2, 1)';
    place(e.el, 0);
    clearTimeout(e.timer);
    e.timer = setTimeout(() => {
      if (edge === e) endEdge();
    }, 260);
  }

  function endEdge() {
    if (!edge) return;
    clearTimeout(edge.timer);
    release(edge.el);
    edge = null;
  }

  // ---- 指で払う

  // その場所から払いはじめてよいか
  function allowed(target, x) {
    if (run || !current()) return false;
    if (root.classList.contains('has-sheet') || root.classList.contains('has-timer')) return false;
    if (x < EDGE || x > width() - EDGE) return false;
    if (!target || !target.closest) return false;
    // タブや、上に重なっているもの（シート・通知）、グラフ（横になぞって値を読む）の上では切り替えない
    if (target.closest('#tabbar, #overlay-root, #toast-root, .chart, [data-noswipe]')) return false;
    // 文字を入れている最中（キーボードが出ているあいだ）は切り替えない
    const el = document.activeElement;
    if (el && /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName)) return false;
    // 横に送れる列（前回の内容を呼び出すチップなど）の上では、その列を送る
    for (let n = target; n && n !== document.body && n !== root; n = n.parentElement) {
      if (n.scrollWidth > n.clientWidth + 1) {
        const ox = getComputedStyle(n).overflowX;
        if (ox === 'auto' || ox === 'scroll') return false;
      }
    }
    return true;
  }

  const pick = (list, id) => {
    for (let i = 0; i < list.length; i++) if (list[i].identifier === id) return list[i];
    return null;
  };

  function onStart(e) {
    if (e.touches.length !== 1) {
      // 2本目の指が来たら（つまんで拡大など）、払う動きとしては扱わない
      if (touch) endTouch(false);
      return;
    }
    const t = e.touches[0];
    touch = allowed(e.target, t.clientX) ? { id: t.identifier, x0: t.clientX, y0: t.clientY, axis: null, samples: [{ t: e.timeStamp, x: t.clientX }] } : null;
  }

  function onMove(e) {
    if (!touch) return;
    const t = pick(e.touches, touch.id);
    if (!t) return;
    const dx = t.clientX - touch.x0;
    const dy = t.clientY - touch.y0;
    if (!touch.axis) {
      const axis = axisOf(dx, dy);
      if (!axis) return;
      // 縦に送る動きは、ブラウザにまかせる。
      // ブラウザがもう縦に送りはじめているとき（止められない合図として届く）も、手を出さない
      if (axis === 'y' || run || !e.cancelable) {
        touch = null;
        return;
      }
      touch.axis = 'x';
      touch.step = stepOf(dx);
      touch.from = dx; // ここから先の動きだけを画面に伝える（決まるまでに動いた分で、画面が飛ばないように）
      touch.dist = 0;
      const to = neighbor(order.indexOf(current()), touch.step, order.length);
      if (to < 0) {
        if (canAnimate()) touch.edge = viewOf(current());
      } else {
        // 動きを減らす設定のときや、となりを用意できなかったときは、指を離したときにその場で切り替える
        touch.run = canAnimate() ? begin(order[to], touch.step) : null;
        if (!touch.run) touch.jump = order[to];
      }
    }
    if (e.cancelable) e.preventDefault(); // 横に払っているあいだは、ページを縦に送らない
    touch.samples.push({ t: e.timeStamp, x: t.clientX });
    if (touch.samples.length > 12) touch.samples.shift();
    touch.dist = Math.max(0, -touch.step * (dx - touch.from)); // 払った向きに進んだ距離
    if (touch.edge) pullEdge(touch.edge, resist(-touch.step * touch.dist));
    else if (touch.run && run === touch.run) move(run, -touch.step * Math.min(touch.dist, run.w));
  }

  function endTouch(mayCommit) {
    const tc = touch;
    touch = null;
    if (!tc || tc.axis !== 'x') return;
    const velocity = velocityOf(tc.samples) * -tc.step;
    const commit = mayCommit && shouldCommit({ distance: tc.dist, width: width(), velocity });
    if (tc.edge) {
      releaseEdge();
    } else if (tc.run && run === tc.run) {
      settle(run, commit);
    } else if (tc.jump && commit) {
      jump(tc.jump);
    }
  }

  function onEnd(e) {
    if (!touch) return;
    if (!pick(e.changedTouches, touch.id)) return;
    endTouch(e.type === 'touchend');
  }

  document.addEventListener('touchstart', onStart, { passive: true });
  document.addEventListener('touchmove', onMove, { passive: false });
  document.addEventListener('touchend', onEnd, { passive: true });
  document.addEventListener('touchcancel', onEnd, { passive: true });

  return { slideTo, flush, setTone };
}
