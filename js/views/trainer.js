// トレーナー（Claudeのチャット）とのやり取り：
// ・「トレーナーに送る」… 直近の運動と瞑想を、送る文章にしてコピーする
// ・「トレーナーから受け取る」… トレーナーが出したメニューを貼り付けて、その日のチェックリストにする
//   （メニュー以外の文は、トレーナーのコメントとしてそのまま残し、チェックリストの下で読めるようにする）
// ・チェックリスト … やった分にチェックを入れると、その内容がそのまま記録になる
// ・「トレーナーに渡す説明文」… やり取りの形式を、はじめに一度トレーナーに伝えておくための文章

import { formatItem, formatReport, KIND_LABEL, parseMenu } from '../format.js';
import { go, openDay } from '../nav.js';
import * as store from '../store.js';
import { MENU_EXAMPLE, TRAINER_GUIDE } from '../texts.js';
import { confirmSheet, copyText, icon, on, openSheet, openTextSheet, toast } from '../ui.js';
import { addDays, fmtDate, html, isYmd, raw, relDay, today } from '../util.js';
import { openMeditationSheet, openWorkoutSheet } from './records.js';

const REPORT_DAYS = 7; // トレーナーに送る日数（今日を含む）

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

// トレーナーのコメントをひらいている日。チェックを入れてカードを描き直しても、ひらいたままにする
const openComments = new Set();

on('plan-comment', (btn) => {
  const { date } = btn.dataset;
  const open = !openComments.has(date);
  if (open) openComments.add(date);
  else openComments.delete(date);
  btn.setAttribute('aria-expanded', open ? 'true' : 'false');
  const text = btn.nextElementSibling;
  if (text) text.hidden = !open;
});

// その日のメニューのカード（メニューがなければ空文字）
export function planCard(date) {
  const plan = store.planOn(date);
  if (!plan || !plan.items.length) return '';
  const done = plan.items.filter((i) => i.done).length;
  const all = done === plan.items.length;
  const open = openComments.has(date);
  const title = `${relDay(date) || fmtDate(date)}のメニュー`;
  return html`<section class="card plan-card ${all ? 'all-done' : ''}">
    <h2 class="card-title">
      <i class="dot c-plan"></i>${title}
      <span class="title-meta">${all ? 'ぜんぶ完了' : `${done} / ${plan.items.length}`}</span>
    </h2>
    <ul class="checklist">
      ${plan.items.map((it) => itemRow(date, it))}
    </ul>
    ${plan.comment
      ? html`<div class="plan-comment">
          <button type="button" class="link-btn" data-action="plan-comment" data-date="${date}" aria-expanded="${open ? 'true' : 'false'}"><span>トレーナーのコメント</span>${raw(icon.chevron)}</button>
          <p class="plan-comment-text" ${open ? '' : raw('hidden')}>${plan.comment}</p>
        </div>`
      : ''}
    <div class="card-foot">
      <span class="hint">チェックすると、その内容でそのまま記録されます。文字をタップすると数値を直せます。</span>
      <button type="button" class="link-btn" data-action="plan-delete" data-date="${date}">メニューを消す</button>
    </div>
  </section>`;
}

// メニューのある、今日より先の日（運動タブに「この先のメニュー」として出す）
export function upcomingPlanDates() {
  const t = today();
  return [...store.state.plans.keys()].filter((d) => d > t).sort();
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
  const from = addDays(to, -(REPORT_DAYS - 1));
  const text = formatReport({ from, to, workouts: store.state.workouts, meditations: store.state.meditations });
  const copied = await copyText(text);
  openTextSheet({
    title: 'トレーナーに送る',
    hint: `直近${REPORT_DAYS}日の運動と瞑想です。トレーナー（Claudeのチャット）に貼り付けて送ってください。`,
    text,
    copied,
  });
});

on('trainer-guide', () => {
  openTextSheet({
    title: 'トレーナーに渡す説明文',
    hint: 'はじめに一度、この文章をトレーナー（Claudeのチャット）に送っておくと、そのまま受け取れる形式でメニューを出してくれます。',
    text: TRAINER_GUIDE,
  });
});

// ---------------------------------------------------------------- トレーナーから受け取る

on('trainer-receive', () => openReceiveSheet());

export function openReceiveSheet() {
  const sheet = openSheet({
    title: 'トレーナーから受け取る',
    body: html`
      <p class="hint">トレーナー（Claudeのチャット）の返事を、そのまま貼り付けてください。メニューはその日のチェックリストになり、やった分はチェックするだけで記録できます。コメントも一緒に残ります。</p>
      <textarea class="input mono" rows="7" data-x="text" autocapitalize="off" autocomplete="off" spellcheck="false" aria-label="トレーナーの返事"></textarea>
      <button type="button" class="btn soft block" data-x="paste">${raw(icon.inbox)}<span>コピーした内容を貼り付ける</span></button>
      <div data-x="preview"></div>
      <button type="button" class="btn primary block" data-x="import" disabled>受け取る</button>
      <div class="receive-guide">
        <p class="hint">はじめてのときは、やり取りの形式をトレーナーに伝えておくと、そのまま受け取れる形でメニューを出してくれます。</p>
        <button type="button" class="link-btn" data-action="trainer-guide"><span>トレーナーに渡す説明文</span>${raw(icon.chevron)}</button>
      </div>`,
  });
  const ta = sheet.body.querySelector('[data-x="text"]');
  const preview = sheet.body.querySelector('[data-x="preview"]');
  const importBtn = sheet.body.querySelector('[data-x="import"]');
  ta.placeholder = MENU_EXAMPLE;
  let fallbackDate = today();
  let parsed = { blocks: [], skipped: [], comment: '' };

  const render = () => {
    parsed = parseMenu(ta.value, { today: today() });
    importBtn.disabled = !parsed.blocks.length;
    if (!parsed.blocks.length) {
      preview.innerHTML = ta.value.trim()
        ? html`<p class="hint warn">読み取れる項目が見つかりませんでした。「- スクワット 40kg 10回 x 3」のように、行の先頭に「- 」を付けた形にしてください。</p>`.toString()
        : '';
      return;
    }
    const said = parsed.comment.split('\n').filter(Boolean); // コメントとして残す行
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
      ${said.length
        ? html`<div class="import-skipped">
            <p class="hint">メニューの項目ではない文（${said.length}行）は、トレーナーのコメントとしてそのまま残し、メニューの下で読めるようにします。</p>
            <ul>
              ${said.slice(0, 3).map((line) => html`<li>${line.length > 34 ? `${line.slice(0, 33)}…` : line}</li>`)}
              ${said.length > 3 ? html`<li>ほか ${said.length - 3}行</li>` : ''}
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
  let saving = false; // 二度押しで同じメニューを2回入れないようにする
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
    if (e.target.closest('[data-x="import"]') && parsed.blocks.length && !saving) {
      saving = true;
      // 同じ日付のかたまりは1日分にまとめる
      const byDate = new Map();
      for (const b of parsed.blocks) {
        const date = b.date || fallbackDate;
        byDate.set(date, [...(byDate.get(date) || []), ...b.items]);
      }
      try {
        // コメントは返事全体にかかるものなので、何日分かあるときは、どの日のメニューにも同じものを付ける
        for (const [date, items] of byDate) await store.setPlan(date, items, { comment: parsed.comment });
      } catch (err) {
        saving = false; // 失敗したときは、もう一度押せるようにする
        throw err;
      }
      sheet.close();
      const dates = [...byDate.keys()].sort();
      const first = dates.find((d) => d >= today()) || dates[0];
      const label = dates.length === 1 ? `${relDay(first) || fmtDate(first)}のメニューを受け取りました` : `${dates.length}日分のメニューを受け取りました`;
      // 今日の分は、運動の画面にそのまま出る。ほかの日の分は、その日のウィンドウで見られる
      if (first === today()) toast(label);
      else toast(label, { action: '見る', onAction: () => openDay(first) });
    }
  });
  return sheet;
}
