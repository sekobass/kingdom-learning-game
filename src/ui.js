import { byId } from "./questions.js";
import { questionFor } from "./live-questions.js";
import { csv } from "./save.js";
import { difficulty } from "./learning.js";
import { goods, buildings } from "./world.js";
import {
  hintTitles,
  outcomeNames,
  hintOutcome,
  renderVisualHint,
} from "./visual-hints.js";

export const $ = (id) => document.getElementById(id);
export const esc = (value) =>
  String(value).replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ],
  );
export const resultName = {
  first: "初回正解",
  assisted: "ヒント・再回答で正解",
  explained: "解説で終了",
};
export const options = (values, value) =>
  values
    .map(
      ([k, t]) =>
        `<option value="${esc(k)}" ${String(k) === String(value) ? "selected" : ""}>${esc(t)}</option>`,
    )
    .join("");
export function dialog(title, body, close = "閉じる") {
  $("dialog-content").innerHTML =
    `<div class="dialog-head"><h2 id="dialog-title">${title}</h2><button data-do="close">${close}</button></div><div class="dialog-body">${body}</div>`;
  if (!$("dialog").open) $("dialog").showModal();
}
export function download(name, data, type) {
  const url = URL.createObjectURL(new Blob([data], { type }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
const rate = (n, total) => (total ? Math.round((n / total) * 100) + "%" : "—");
export const duration = (s) =>
  `${Math.floor(s / 60)}分 ${Math.floor(s % 60)}秒`;
export function questionDialog(d, stage = d.learning.active.hints) {
  const a = d.learning.active,
    q = questionFor(a);
  const hints = a.result
    ? ""
    : `<section class="question-hints" aria-label="ヒント" id="question-hints" tabindex="-1">
    <div class="hint-controls">${hintTitles
      .map((name, i) => {
        const n = i + 1;
        return `<button data-do="hint" data-stage="${n}" aria-pressed="${stage === n}" ${n > a.hints + 1 ? "disabled" : ""}>${stage === 0 && n === 1 ? "ヒントを見る" : `${n}. ${name}`}</button>`;
      })
      .join("")}</div>
    ${stage ? renderVisualHint(q, stage, esc) + '<button class="hint-close" data-do="hint" data-stage="0">ヒントを閉じる</button>' : ""}
  </section>`;
  const scaffold =
    d.learning.guided && q.difficulty === 1 && !a.result
      ? '<p class="feedback">「聞かれていること」と「使う数字や条件」を、それぞれ見つけてから答えよう。</p>'
      : "";
  const recommendation =
    a.result === "explained" ||
    !q.suggestion ||
    (["east", "retreat"].includes(q.suggestion) && d.world.stage < 6)
      ? ""
      : q.suggestion === "east"
        ? '<button data-do="practice-defense">王国の東側を見て防衛位置を選ぶ</button>'
        : q.suggestion === "retreat"
          ? '<button data-do="practice-retreat">本陣へ退却する</button>'
          : d.world.stage >= buildings[q.suggestion][1]
            ? `<button data-do="suggest" data-kind="${q.suggestion}">${buildings[q.suggestion][0]}の建設を選ぶ</button>`
            : "";
  const explanation = a.result
    ? `<div class="feedback"><strong>${a.result === "explained" ? "いっしょに確かめよう" : resultName[a.result]}</strong><p>答えは「${q.options[q.answer]}」</p><p>${q.explanation}</p>${a.bonus ? `<p>報酬 ${a.reward ? goods[a.rewardResource ?? q.reward.resource] + " +" + a.reward + "・" : ""}建設短縮・生産2倍と人口増加を${a.bonus}秒間加速${a.moodReward ? "・満足度＋" + a.moodReward + "pt" : ""}</p>` : a.reward ? `<p>報酬 ${goods[a.rewardResource ?? q.reward.resource]} +${a.reward}</p>` : ""}</div><button class="primary" data-do="close">王国に戻る</button>${recommendation}`
    : "";
  const nav =
    stage && !a.result
      ? `<nav class="question-nav" aria-label="問題内の移動">
    <button data-do="jump-question" data-target="question-text">問題文</button>
    <button data-do="jump-question" data-target="question-hints">ヒント</button>
    <button data-do="jump-question" data-target="question-options">選択肢</button>
  </nav>`
      : "";
  dialog(
    "住民からの依頼",
    `<div class="question-view${stage && !a.result ? " is-expanded" : ""}">
    <section id="question-text" tabindex="-1">
      <small>${q.person} · Lv.${q.difficulty} · ${q.field} · ${q.condition.hypothetical ? "想定の依頼" : "あなたの王国"} · ゲーム一時停止中</small>
      <div class="story">${esc(q.body)}</div><p><strong>${esc(q.prompt)}</strong></p>
      ${scaffold}${a.wrong && !a.result ? '<p class="feedback" role="status">もう一度考えてみましょう。必要に応じてヒントを開けます。</p>' : ""}
    </section>
    ${hints}
    ${a.result ? explanation : `<div id="question-options" tabindex="-1" class="options${q.options.every((op) => /^\d+$/.test(op)) ? " numeric-options" : ""}" aria-label="選択肢">${q.options.map((op, i) => `<button data-do="answer" data-index="${i}" ${a.picks.includes(i) ? "disabled" : ""}>${esc(op)}</button>`).join("")}</div>`}
    ${nav}</div>`,
    a.result ? "閉じる" : "後で読む",
  );
}
export function settingsDialog(d) {
  const s = d.settings;
  dialog(
    "設定",
    `<h3>音と学習</h3>
 <label><input type="checkbox" data-setting="bgm" ${s.bgm ? "checked" : ""}>BGM</label><label><input type="checkbox" data-setting="sfx" ${s.sfx ? "checked" : ""}>効果音</label>
 <p>学習難易度の調整と出題頻度は、学習記録の「保護者向け設定」で変更できます。</p>
 <h3>セーブ</h3><p>データはこのブラウザに保存されます。ほかの端末やブラウザへ移すには、JSONを書き出して読み込んでください。</p>
 <div class="inline"><button data-do="save">今すぐ保存</button><button data-do="export">JSONを書き出す</button><button data-do="import">JSONを読み込む</button><input id="import-file" type="file" accept=".json,application/json" hidden></div>
 <h3>データのリセット</h3><div class="inline"><button data-do="reset" data-mode="world">ゲームのみ</button><button data-do="reset" data-mode="learning">学習記録のみ</button><button data-do="reset" data-mode="all">全データ</button></div>`,
  );
}
const fields = [
  ...new Set([...Object.values(byId).map((q) => q.field), "王国経営"]),
];
export function filtered(d, filters) {
  return d.learning.history.filter((e) =>
    Object.entries(filters).every(
      ([k, v]) =>
        !v || String(k === "hintOutcome" ? hintOutcome(e) : e[k]) === v,
    ),
  );
}
const count = (entries, outcome) =>
  entries.filter((e) => e.result === outcome).length;
function chart(d) {
  const entries = d.learning.history.filter((e) => e.firstSeen).slice(-30);
  if (!entries.length) return "<p>依頼に回答すると推移が表示されます。</p>";
  const x = (i) => 18 + (i * 444) / Math.max(1, entries.length - 1);
  const path = (fn) =>
    entries.map((_, i) => [x(i), 104 - fn(i) * 88].join(",")).join(" ");
  const rates = (i) => {
    const sample = entries.slice(Math.max(0, i - 9), i + 1);
    return count(sample, "first") / sample.length;
  };
  return `<svg class="chart" viewBox="0 0 480 120" aria-label="難易度と直近10件の初回正答率の推移" role="img">
 <path d="M18 16V104H462M18 60H462" stroke="#c9ceb6" fill="none"/>
 <polyline points="${path((i) => entries[i].difficulty / 10)}" stroke="#916422" stroke-width="3" fill="none"/>
 <polyline points="${path(rates)}" stroke="#397b58" stroke-width="3" fill="none"/>
 ${entries.map((e, i) => `<circle cx="${x(i)}" cy="${104 - e.difficulty * 8.8}" r="3" fill="#916422"/><circle cx="${x(i)}" cy="${104 - rates(i) * 88}" r="3" fill="#397b58"/>`).join("")}</svg><small>茶色は難易度（Lv.1〜10）、緑色は直近10件の初回正答率（0〜100%）</small>`;
}
export function recordsDialog(d, filters) {
  const h = d.learning.history,
    first = count(h, "first"),
    assisted = count(h, "assisted"),
    explained = count(h, "explained"),
    assistedAttempts = h.filter((e) => e.hints > 0 || e.wrong > 0).length;
  const levels = Array.from({ length: 10 }, (_, i) => [i + 1, "Lv." + (i + 1)]);
  const s = d.settings;
  dialog(
    "保護者向け学習記録",
    `
 <p>難易度 Lv.${difficulty(d)} · 初回正答率 ${rate(first, h.length)} · ヒント・再回答の正答率 ${rate(assisted, assistedAttempts)} · 最終正答率 ${rate(first + assisted, h.length)} · 解説終了 ${explained}件</p>
 <h3>日別の記録</h3><div class="scroll-table"><table><thead><tr><th>日付</th><th>プレイ時間</th><th>出題数</th></tr></thead><tbody>${Object.entries(
   d.learning.days,
 )
   .sort()
   .reverse()
   .map(
     ([k, v]) =>
       `<tr><td>${esc(k)}</td><td>${duration(v.seconds)}</td><td>${v.shown}</td></tr>`,
   )
   .join("")}</tbody></table></div>
 <h3>学習の推移</h3>${chart(d)}
 <h3>分野別の初回正答率</h3><p>${fields
   .map((f) => {
     const group = h.filter((e) => e.field === f);
     return esc(f) + " " + rate(count(group, "first"), group.length);
   })
   .join(" ／ ")}</p>
 <h3>回答履歴</h3><p><small>回答時間は読解力を測る指標ではありません。問題を開いていた時間の目安です。</small></p>
 <label>分野<select data-filter="field">${options([["", "すべて"], ...fields.map((f) => [f, f])], filters.field)}</select></label>
 <label>難易度<select data-filter="difficulty">${options([["", "すべて"], ...levels], filters.difficulty)}</select></label>
 <label>結果<select data-filter="result">${options([["", "すべて"], ...Object.entries(resultName)], filters.result)}</select></label>
 <label>ヒント別の結果<select data-filter="hintOutcome">${options([["", "すべて"], ...Object.entries(outcomeNames)], filters.hintOutcome)}</select></label>
 <label>日付<input type="date" data-filter="date" value="${esc(filters.date)}"></label>
 <button data-do="csv">絞り込み結果をCSV出力</button>
 <div class="scroll-table"><table><thead><tr><th>日付・難易度</th><th>回答と解説</th><th>時間・回数</th></tr></thead><tbody>${filtered(
   d,
   filters,
 )
   .slice()
   .reverse()
   .map((e) => {
     const q = questionFor(e);
     return `<tr><td>${e.date}<br>Lv.${e.difficulty}</td><td><details><summary>${q.field} · ${outcomeNames[hintOutcome(e)]}</summary>${q.body}<br>${q.prompt}<br>選んだ答え ${e.picks.map((i) => q.options[i]).join(" → ")}<br>正解 ${q.options[q.answer]}<br>${q.explanation}</details></td><td>${duration(e.seconds)}<br>ヒント ${e.hints ? "第" + e.hints + "段階" : "なし"} ／ 不正解 ${e.wrong} ／ 後回し ${e.deferred}</td></tr>`;
   })
   .join("")}</tbody></table></div>
 <h3>保護者向け設定</h3><label><input type="checkbox" data-setting="auto" ${s.auto ? "checked" : ""}>難易度を自動調整</label>
 <label>固定難易度<select data-setting="fixed" ${s.auto ? "disabled" : ""}>${options(levels, s.fixed)}</select></label>
 <label>最大難易度<select data-setting="max">${options(levels, s.max)}</select></label>
 <label>出題間隔<select data-setting="frequency">${options(
   [
     [0, "出題停止"],
     [60, "1分"],
     [120, "2分"],
     [180, "3分"],
     [240, "4分"],
     [300, "5分"],
     ...(s.frequency === 480 ? [[480, "8分（旧設定）"]] : []),
   ],
   s.frequency,
 )}</select></label>
 <p><label>簡易PIN <input id="new-pin" type="password" inputmode="numeric" value="${esc(s.pin)}" maxlength="8"></label><button data-do="pin-save">PINを保存</button></p>
 <small>PINは誤操作を防ぐための簡易機能です。空欄で解除できます。</small>`,
  );
}
export function recordsCsv(d, filters) {
  const rows = filtered(d, filters).map((e) => {
    const q = questionFor(e);
    return [
      e.date,
      e.id,
      e.difficulty,
      q.field,
      resultName[e.result],
      outcomeNames[hintOutcome(e)],
      Math.round(e.seconds),
      e.hints,
      e.wrong,
      e.deferred,
      q.body,
      q.prompt,
      e.picks.map((i) => q.options[i]).join(" → "),
      q.options[q.answer],
      q.explanation,
    ];
  });
  download(
    "王国開拓物語-学習記録.csv",
    csv([
      [
        "日付",
        "問題ID",
        "難易度",
        "分野",
        "結果",
        "ヒント別の結果",
        "回答秒数",
        "ヒント",
        "不正解",
        "後回し",
        "問題文",
        "質問",
        "選択した回答",
        "正解",
        "解説",
      ],
      ...rows,
    ]),
    "text/csv;charset=utf-8",
  );
}
