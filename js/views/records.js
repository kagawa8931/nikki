// 運動と瞑想の記録について、「1行の見せ方」「入力欄」「編集シート」をまとめたもの。
// 今日・瞑想・運動のどの画面からも同じものを使う。

import * as store from '../store.js';
import { lastOf, recentByName } from '../stats.js';
import { icon, on, openSheet, toast } from '../ui.js';
import { fmtDate, fmtDuration, fmtNum, fmtPace, fmtShort, html, pad2, paceOf, raw, relDay, today, toNumber } from '../util.js';

export const KINDS = [
  ['strength', '筋トレ'],
  ['run', 'ランニング'],
  ['other', 'その他'],
];

const field = (form, name) => form.elements.namedItem(name);

// ---------------------------------------------------------------- 1行の見せ方

export function workoutDetail(w) {
  if (w.kind === 'strength') {
    const parts = [];
    if (w.weightKg != null) parts.push(`${fmtNum(w.weightKg)}kg`);
    if (w.reps != null) parts.push(`${w.reps}回`);
    if (w.sets != null) parts.push(`${w.sets}セット`);
    return parts.join(' × ');
  }
  if (w.kind === 'run') {
    const parts = [];
    if (w.distanceKm != null) parts.push(`${fmtNum(w.distanceKm)}km`);
    if (w.durationSec) parts.push(fmtDuration(w.durationSec));
    const pace = paceOf(w.distanceKm, w.durationSec);
    if (pace) parts.push(`${fmtPace(pace)}/km`);
    return parts.join('・');
  }
  return w.durationSec ? fmtDuration(w.durationSec) : '';
}

export function workoutRow(w) {
  const sub = [workoutDetail(w), w.note].filter(Boolean).join('・');
  return html`<li>
    <button type="button" class="row" data-action="wo-edit" data-id="${w.id}">
      <span class="row-main">
        <span class="row-title">${w.name}</span>
        ${sub ? html`<span class="row-sub">${sub}</span>` : ''}
      </span>
      <span class="row-chev">${raw(icon.chevron)}</span>
    </button>
  </li>`;
}

function clockOf(iso) {
  const d = new Date(iso);
  return isNaN(d) ? '' : `${d.getHours()}:${pad2(d.getMinutes())}`;
}

export function meditationRow(m, { withDate = false } = {}) {
  // 時刻は「0:13〜」と書く（「0:13」だけだと長さに見えるため）
  const sub = [withDate ? relDay(m.date) || fmtDate(m.date) : '', m.startedAt ? `${clockOf(m.startedAt)}〜` : '', m.note]
    .filter(Boolean)
    .join('・');
  return html`<li>
    <button type="button" class="row" data-action="med-edit" data-id="${m.id}">
      <span class="row-main">
        <span class="row-title">${m.minutes}分</span>
        ${sub ? html`<span class="row-sub">${sub}</span>` : ''}
      </span>
      <span class="row-chev">${raw(icon.chevron)}</span>
    </button>
  </li>`;
}

// ---------------------------------------------------------------- 入力欄

// start：まだ空のときに ＋／− を押すと入る、きりのよい最初の値
function stepper(name, label, unit, step, value, start, mode = 'numeric') {
  return html`<div class="stepper">
    <span class="stepper-label">${label}${unit ? html`<small>${unit}</small>` : ''}</span>
    <input class="input num" name="${name}" inputmode="${mode}" value="${value != null ? fmtNum(value) : ''}" placeholder="–" autocomplete="off" aria-label="${label}" />
    <div class="stepper-btns">
      <button type="button" data-action="step" data-name="${name}" data-step="${-step}" data-start="${start}" aria-label="${label}を減らす">−</button>
      <button type="button" data-action="step" data-name="${name}" data-step="${step}" data-start="${start}" aria-label="${label}を増やす">＋</button>
    </div>
  </div>`;
}

function paceText(km, sec) {
  const pace = paceOf(km, sec);
  return pace ? `ペース ${fmtPace(pace)}/km` : 'ペース –';
}

export function workoutFields(kind, v = {}) {
  if (kind === 'strength') {
    return html`
      <label class="field">
        <span>種目</span>
        <input class="input" name="name" value="${v.name || ''}" placeholder="例：スクワット" list="strength-names" autocomplete="off" enterkeyhint="done" data-enter="blur" data-input="wo-name" />
      </label>
      <div class="steppers">
        ${stepper('weight', '重さ', 'kg', 2.5, v.weightKg, 20, 'decimal')} ${stepper('reps', '回数', '回', 1, v.reps, 10)} ${stepper('sets', 'セット', '', 1, v.sets, 3)}
      </div>
      <p class="last-hint" data-last></p>`;
  }
  if (kind === 'run') {
    const min = v.durationSec ? Math.floor(v.durationSec / 60) : '';
    const sec = v.durationSec ? v.durationSec % 60 : '';
    return html`
      <div class="run-fields">
        <label class="field">
          <span>距離</span>
          <span class="with-unit"><input class="input num" name="km" inputmode="decimal" value="${v.distanceKm != null ? fmtNum(v.distanceKm) : ''}" placeholder="5" autocomplete="off" data-input="wo-pace" /><span class="unit">km</span></span>
        </label>
        <label class="field">
          <span>時間</span>
          <span class="with-unit"><input class="input num" name="min" inputmode="numeric" value="${min}" placeholder="30" autocomplete="off" data-input="wo-pace" /><span class="unit">分</span></span>
        </label>
        <label class="field">
          <span aria-hidden="true">&nbsp;</span>
          <span class="with-unit"><input class="input num" name="sec" inputmode="numeric" value="${sec}" placeholder="00" autocomplete="off" data-input="wo-pace" aria-label="秒" /><span class="unit">秒</span></span>
        </label>
      </div>
      <p class="pace" data-pace>${paceText(v.distanceKm, v.durationSec)}</p>`;
  }
  return html`
    <label class="field">
      <span>種類</span>
      <input class="input" name="name" value="${v.name || ''}" placeholder="例：ストレッチ" list="other-names" autocomplete="off" enterkeyhint="done" data-enter="blur" />
    </label>
    <label class="field">
      <span>時間</span>
      <span class="with-unit"><input class="input num" name="min" inputmode="decimal" value="${v.durationSec ? fmtNum(v.durationSec / 60) : ''}" placeholder="10" autocomplete="off" /><span class="unit">分</span></span>
    </label>`;
}

// 入力欄の中身を読む。足りないところがあれば { error, focus } を返す
export function readWorkoutForm(form, kind) {
  if (kind === 'strength') {
    const name = field(form, 'name').value.trim();
    if (!name) return { error: '種目を入力してください', focus: field(form, 'name') };
    const weightKg = toNumber(field(form, 'weight').value);
    const reps = toNumber(field(form, 'reps').value);
    const sets = toNumber(field(form, 'sets').value);
    if (!reps && !weightKg) return { error: '回数を入力してください', focus: field(form, 'reps') };
    return { data: { kind, name, weightKg: weightKg || null, reps: reps || null, sets: sets || (reps ? 1 : null) } };
  }
  if (kind === 'run') {
    const km = toNumber(field(form, 'km').value);
    const sec = Math.round((toNumber(field(form, 'min').value) || 0) * 60 + (toNumber(field(form, 'sec').value) || 0));
    if (!km && !sec) return { error: '距離か時間を入力してください', focus: field(form, 'km') };
    return { data: { kind, name: 'ランニング', distanceKm: km || null, durationSec: sec || null } };
  }
  const name = field(form, 'name').value.trim();
  if (!name) return { error: '種類を入力してください', focus: field(form, 'name') };
  const min = toNumber(field(form, 'min').value);
  return { data: { kind: 'other', name, durationSec: min ? Math.round(min * 60) : null } };
}

export function kindTabs(current, action) {
  return html`<div class="seg" role="tablist" aria-label="運動の種類">
    ${KINDS.map(
      ([k, label]) =>
        html`<button type="button" role="tab" aria-selected="${k === current ? 'true' : 'false'}" data-kind="${k}" data-action="${action || ''}">${label}</button>`
    )}
  </div>`;
}

// 種目名・種類の入力候補（これまでに記録したもの）
export function refreshNameLists() {
  const fill = (id, kind, extra = []) => {
    const list = document.getElementById(id);
    if (!list) return;
    const names = [...new Set([...recentByName(store.state.workouts, kind, 50).map((w) => w.name), ...extra])];
    list.replaceChildren(
      ...names.map((n) => {
        const opt = document.createElement('option');
        opt.value = n;
        return opt;
      })
    );
  };
  fill('strength-names', 'strength');
  fill('other-names', 'other', ['ストレッチ', 'ヨガ', 'ウォーキング']);
}

// ＋／−ボタン
on('step', (btn) => {
  const form = btn.closest('form');
  const input = form && field(form, btn.dataset.name);
  if (!input) return;
  const now = toNumber(input.value);
  const start = Number(btn.dataset.start);
  // 空のときは、きりのよい値から始める（回数 10、セット 3 など）。そこから ＋／− で合わせる
  const next = now == null && start ? start : Math.max(0, Math.round(((now || 0) + Number(btn.dataset.step)) * 100) / 100);
  input.value = next ? fmtNum(next) : '';
  input.dispatchEvent(new Event('input', { bubbles: true }));
});

// 種目名が前に記録したものと同じなら、前回の内容を入れる（数値がまだ空のときだけ）
on('wo-name', (input) => {
  const form = input.closest('form');
  const hint = form.querySelector('[data-last]');
  const name = input.value.trim();
  const last = name ? lastOf(store.state.workouts, 'strength', name) : null;
  const names = ['weight', 'reps', 'sets'];
  const cur = names.map((n) => field(form, n).value);
  // 空か、種目名に合わせて自動で入れた値のまま（自分で直していない）なら、いまの種目名に合わせ直す。
  // 入力の途中で別の種目名と一致したときの値が、そのまま残らないようにするため
  if (cur.every((v) => !v) || form.dataset.autofill === cur.join('|')) {
    const next = last
      ? [last.weightKg != null ? fmtNum(last.weightKg) : '', last.reps != null ? String(last.reps) : '', last.sets != null ? String(last.sets) : '']
      : ['', '', ''];
    names.forEach((n, i) => {
      field(form, n).value = next[i];
    });
    form.dataset.autofill = next.join('|');
  }
  if (hint) hint.textContent = last ? `前回 ${fmtShort(last.date)}：${workoutDetail(last)}` : '';
});

// 距離と時間からペースを出す
on('wo-pace', (input) => {
  const form = input.closest('form');
  const out = form && form.querySelector('[data-pace]');
  if (!out) return;
  const km = toNumber(field(form, 'km').value);
  const sec = (toNumber(field(form, 'min').value) || 0) * 60 + (toNumber(field(form, 'sec').value) || 0);
  out.textContent = paceText(km, sec);
});

// ---------------------------------------------------------------- 編集シート

export function openWorkoutSheet({ id, date, kind, preset, planRef } = {}) {
  const editing = id ? store.state.workouts.find((w) => w.id === id) : null;
  if (id && !editing) return;
  const fixedKind = !!(editing || preset);
  const base = editing || preset || {};
  let k = base.kind || kind || store.state.settings.workoutKind || 'strength';
  const day = editing ? editing.date : date || today();
  const sheet = openSheet({ title: editing ? '記録を編集' : '運動を記録' });

  const draw = (v) => {
    sheet.body.innerHTML = html`
      ${fixedKind ? '' : kindTabs(k)}
      <form novalidate>
        ${workoutFields(k, v)}
        <label class="field">
          <span>日付</span>
          <input class="input" type="date" name="date" value="${day}" />
        </label>
        <label class="field">
          <span>メモ（任意）</span>
          <input class="input" name="note" value="${v.note || ''}" autocomplete="off" enterkeyhint="done" />
        </label>
        <div class="btn-row">
          ${editing ? html`<button type="button" class="btn danger-text" data-x="delete">削除</button>` : ''}
          <button class="btn primary grow">${editing ? '保存する' : '記録する'}</button>
        </div>
      </form>`.toString();
  };
  draw(base);

  sheet.body.addEventListener('click', async (e) => {
    const tab = e.target.closest('[data-kind]');
    if (tab && !fixedKind) {
      k = tab.dataset.kind;
      draw({});
      return;
    }
    if (editing && e.target.closest('[data-x="delete"]')) {
      sheet.close();
      const removed = await store.deleteWorkout(editing.id);
      if (removed) toast('削除しました', { action: '元に戻す', onAction: () => store.addWorkout(removed) });
    }
  });

  let saving = false; // 二度押しで同じ記録が2件できないようにする
  sheet.body.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (saving) return;
    const form = e.target;
    const res = readWorkoutForm(form, k);
    if (res.error) {
      toast(res.error);
      if (res.focus) res.focus.focus();
      return;
    }
    const data = { ...res.data, date: field(form, 'date').value || day, note: field(form, 'note').value };
    if (k === 'run' && base.name) data.name = base.name;
    saving = true;
    try {
      if (editing) await store.updateWorkout(editing.id, data);
      else await store.addWorkout(data, { planRef });
    } catch (err) {
      saving = false; // 失敗したときは、もう一度押せるようにする
      throw err;
    }
    sheet.close();
    toast(editing ? '保存しました' : '記録しました');
  });
  return sheet;
}

export function openMeditationSheet({ id, date, minutes, planRef } = {}) {
  const editing = id ? store.state.meditations.find((m) => m.id === id) : null;
  if (id && !editing) return;
  const day = editing ? editing.date : date || today();
  const sheet = openSheet({
    title: editing ? '瞑想の記録を編集' : '瞑想を記録',
    body: html`
      <form novalidate>
        <label class="field">
          <span>時間</span>
          <span class="with-unit"><input class="input num" name="minutes" inputmode="numeric" value="${editing ? editing.minutes : minutes || ''}" placeholder="10" autocomplete="off" /><span class="unit">分</span></span>
        </label>
        <label class="field">
          <span>日付</span>
          <input class="input" type="date" name="date" value="${day}" />
        </label>
        <label class="field">
          <span>ひとことメモ（任意）</span>
          <input class="input" name="note" value="${editing ? editing.note : ''}" maxlength="200" autocomplete="off" enterkeyhint="done" />
        </label>
        <div class="btn-row">
          ${editing ? html`<button type="button" class="btn danger-text" data-x="delete">削除</button>` : ''}
          <button class="btn primary grow">${editing ? '保存する' : '記録する'}</button>
        </div>
      </form>`,
  });

  sheet.body.addEventListener('click', async (e) => {
    if (!editing || !e.target.closest('[data-x="delete"]')) return;
    sheet.close();
    const removed = await store.deleteMeditation(editing.id);
    if (removed) toast('削除しました', { action: '元に戻す', onAction: () => store.addMeditation(removed) });
  });

  let saving = false; // 二度押しで同じ記録が2件できないようにする
  sheet.body.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (saving) return;
    const form = e.target;
    const min = toNumber(field(form, 'minutes').value);
    if (!min || min < 1) {
      toast('時間（分）を入力してください');
      field(form, 'minutes').focus();
      return;
    }
    const data = { minutes: min, date: field(form, 'date').value || day, note: field(form, 'note').value };
    saving = true;
    try {
      if (editing) await store.updateMeditation(editing.id, data);
      else await store.addMeditation(data, { planRef });
    } catch (err) {
      saving = false;
      throw err;
    }
    sheet.close();
    toast(editing ? '保存しました' : '記録しました');
  });
  return sheet;
}

on('wo-edit', (btn) => openWorkoutSheet({ id: btn.dataset.id }));
on('med-edit', (btn) => openMeditationSheet({ id: btn.dataset.id }));
