// トレーナー（Claudeのチャット）との連携：
// ・その日のメニューをチェックリストで見せ、やった分をそのまま記録にする
// ・「トレーナーに送る」「メニューを取り込む」「トレーナーに渡す説明文」

import { formatItem, formatReport, KIND_LABEL, parseMenu } from '../format.js';
import { go } from '../nav.js';
import * as store from '../store.js';
import { MENU_EXAMPLE, TRAINER_GUIDE } from '../texts.js';
import { confirmSheet, copyText, icon, on, openSheet, openTextSheet, toast } from '../ui.js';
import { addDays, fmtDate, html, isYmd, raw, relDay, today } from '../util.js';
import { openMeditationSheet, openWorkoutSheet } from './records.js';

const itemText = (it) => (it.kind === 'note' ? it.text : formatItem(it));

// ---------------------------------------------------------------- チェックリスト

function itemRow(date, it) {
  const sub = [it.detail, it.note].filter(Boolean).join('・');
  const timer = it.kind === 'meditation' && !it.done && date === today();
  return html`<li class="check-item ${it.done ? 'done' : ''}">
    <button type="button" class="check" role="checkbox" aria-checked="${it.done ? 'true' : 'false'}" aria-label="${itemText(it)}" data-action="plan-toggle" data-date="${date}" data-item="${it.id}">
      ${raw(icon.check)}
    </button>
    <button type="button" class="check-text" data-action="plan-open" data-date="${date}" data-item="${it.id}">
      <span class="check-main">${itemText(it)}</span>
      ${sub ? html`<span class="check-sub">${sub}</span>` : ''}
    </button>
    ${timer ? html`<button type="button" class="btn small soft" data-action="plan-timer" data-min="${it.minutes || ''}">タイマー</button>` : ''}
  </li>`;
}

// その日のメニューのカード（メニューがなければ空文字）
export function planCard(date) {
  const plan = store.planOn(date);
  if (!plan || !plan.items.length) return '';
  const done = plan.items.filter((i) => i.done).length;
  const all = done === plan.items.length;
  const title = `${relDay(date) || fmtDate(date)}のメニュー`;
  return html`<section class="card plan-card ${all ? 'all-done' : ''}">
    <h2 class="card-title">
      <i class="dot c-plan"></i>${title}
      <span class="title-meta">${all ? 'ぜんぶ完了' : `${done} / ${plan.items.length}`}</span>
    </h2>
    <ul class="checklist">
      ${plan.items.map((it) => itemRow(date, it))}
    </ul>
    <div class="card-foot">
      <span class="hint">チェックすると、その内容で記録されます。文字をタップすると数値を直せます。</span>
      <button type="button" class="link-btn" data-action="plan-delete" data-date="${date}">メニューを消す</button>
    </div>
  </section>`;
}

const toggling = new Set(); // 続けて2回押されたときに、すぐ「外しますか？」が出ないようにする
on('plan-toggle', async (btn) => {
  const { date, item } = btn.dataset;
  const key = `${date}|${item}`;
  if (toggling.has(key)) return;
  toggling.add(key);
  setTimeout(() => toggling.delete(key), 500);
  const it = store.planItem(date, item);
  if (!it) return;
  if (it.done) {
    if (it.recordId) {
      const ok = await confirmSheet({ title: 'チェックを外しますか？', message: 'この項目の記録も消えます。', ok: '外す' });
      if (!ok) return;
    }
    await store.uncompletePlanItem(date, item);
    return;
  }
  if (it.kind === 'meditation' && !it.minutes) {
    openMeditationSheet({ date, planRef: { date, itemId: item } });
    return;
  }
  await store.completePlanItem(date, item);
  if (it.kind !== 'note') {
    toast('記録しました', { action: '取り消す', onAction: () => store.uncompletePlanItem(date, item) });
  }
});

on('plan-open', (btn) => {
  const { date, item } = btn.dataset;
  const it = store.planItem(date, item);
  if (!it) return;
  const planRef = { date, itemId: item };
  if (it.done) {
    if (it.recordType === 'meditation') openMeditationSheet({ id: it.recordId });
    else if (it.recordId) openWorkoutSheet({ id: it.recordId });
    return;
  }
  if (it.kind === 'note') store.completePlanItem(date, item);
  else if (it.kind === 'meditation') openMeditationSheet({ date, minutes: it.minutes, planRef });
  else openWorkoutSheet({ date, preset: store.recordFromItem(date, it), planRef });
});

on('plan-timer', (btn) => go('meditation', { minutes: Number(btn.dataset.min) || null }));

on('plan-delete', async (btn) => {
  const ok = await confirmSheet({
    title: 'メニューを消しますか？',
    message: 'チェックして記録した分は、記録として残ります。',
    ok: '消す',
    danger: true,
  });
  if (ok) await store.deletePlan(btn.dataset.date);
});

// ---------------------------------------------------------------- トレーナーに送る

on('trainer-send', async () => {
  const to = today();
  const from = addDays(to, -6);
  const text = formatReport({ from, to, workouts: store.state.workouts, meditations: store.state.meditations });
  const copied = await copyText(text);
  openTextSheet({
    title: 'トレーナーに送る',
    hint: '直近7日の運動と瞑想です。トレーナー（Claudeのチャット）に貼り付けて送ってください。',
    text,
    copied,
  });
});

on('trainer-guide', () => {
  openTextSheet({
    title: 'トレーナーに渡す説明文',
    hint: 'はじめに一度、この文章をトレーナー（Claudeのチャット）に送っておくと、メニューを取り込める形式で出してくれます。',
    text: TRAINER_GUIDE,
  });
});

// ---------------------------------------------------------------- メニューを取り込む

on('trainer-import', () => openImportSheet());

export function openImportSheet() {
  const sheet = openSheet({
    title: 'メニューを取り込む',
    body: html`
      <p class="hint">トレーナーが出したメニューを貼り付けてください。</p>
      <textarea class="input mono" rows="7" data-x="text" autocapitalize="off" autocomplete="off" spellcheck="false"></textarea>
      <button type="button" class="btn soft block" data-x="paste">クリップボードから貼り付ける</button>
      <div data-x="preview"></div>
      <button type="button" class="btn primary block" data-x="import" disabled>取り込む</button>`,
  });
  const ta = sheet.body.querySelector('[data-x="text"]');
  const preview = sheet.body.querySelector('[data-x="preview"]');
  const importBtn = sheet.body.querySelector('[data-x="import"]');
  ta.placeholder = MENU_EXAMPLE;
  let fallbackDate = today();
  let parsed = { blocks: [], skipped: [] };

  const render = () => {
    parsed = parseMenu(ta.value, { today: today() });
    importBtn.disabled = !parsed.blocks.length;
    if (!parsed.blocks.length) {
      preview.innerHTML = ta.value.trim()
        ? html`<p class="hint warn">読み取れる項目が見つかりませんでした。「- スクワット 40kg 10回 x 3」のように、行の先頭に「- 」を付けた形にしてください。</p>`.toString()
        : '';
      return;
    }
    preview.innerHTML = html`
      ${parsed.blocks.map((b) => {
        const date = b.date || fallbackDate;
        return html`<div class="import-block">
          <div class="import-date">
            ${b.date
              ? html`<strong>${fmtDate(b.date, { year: true })}</strong>`
              : html`<label>日付 <input class="input inline" type="date" data-x="date" value="${fallbackDate}" /></label>`}
            ${store.planOn(date) ? html`<span class="tag warn">いまのメニューと入れ替え</span>` : ''}
          </div>
          <ul class="import-items">
            ${b.items.map((it) => {
              const sub = [it.detail, it.note].filter(Boolean).join('・');
              return html`<li><span class="tag k-${it.kind}">${KIND_LABEL[it.kind]}</span><span>${itemText(it)}${sub ? html`<small class="import-sub">${sub}</small>` : ''}</span></li>`;
            })}
          </ul>
        </div>`;
      })}
      ${parsed.skipped.length
        ? html`<div class="import-skipped">
            <p class="hint">項目として読めなかった行（${parsed.skipped.length}行）は、説明文として読み飛ばしました。</p>
            <ul>
              ${parsed.skipped.slice(0, 4).map((line) => html`<li>${line.length > 34 ? `${line.slice(0, 33)}…` : line}</li>`)}
              ${parsed.skipped.length > 4 ? html`<li>ほか ${parsed.skipped.length - 4}行</li>` : ''}
            </ul>
          </div>`
        : ''}`.toString();
  };

  ta.addEventListener('input', render);
  sheet.body.addEventListener('change', (e) => {
    if (e.target.matches('[data-x="date"]') && isYmd(e.target.value)) {
      fallbackDate = e.target.value;
      render();
    }
  });
  sheet.body.addEventListener('click', async (e) => {
    if (e.target.closest('[data-x="paste"]')) {
      try {
        const text = await navigator.clipboard.readText();
        if (text) {
          ta.value = text;
          render();
        }
      } catch (err) {
        toast('貼り付けられませんでした。入力欄を長押しして「ペースト」を選んでください');
        ta.focus();
      }
      return;
    }
    if (e.target.closest('[data-x="import"]') && parsed.blocks.length) {
      // 同じ日付のかたまりは1日分にまとめる
      const byDate = new Map();
      for (const b of parsed.blocks) {
        const date = b.date || fallbackDate;
        byDate.set(date, [...(byDate.get(date) || []), ...b.items]);
      }
      for (const [date, items] of byDate) await store.setPlan(date, items);
      sheet.close();
      const dates = [...byDate.keys()].sort();
      const first = dates.find((d) => d >= today()) || dates[0];
      const label = dates.length === 1 ? `${relDay(first) || fmtDate(first)}のメニューを取り込みました` : `${dates.length}日分のメニューを取り込みました`;
      if (first === today()) toast(label);
      else toast(label, { action: '見る', onAction: () => go('today', { date: first }) });
    }
  });
  return sheet;
}

// メニューのある、今日より先の日（運動タブに「この先のメニュー」として出す）
export function upcomingPlanDates() {
  const t = today();
  return [...store.state.plans.keys()].filter((d) => d > t).sort();
}
