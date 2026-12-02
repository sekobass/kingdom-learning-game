import { plans, readStory, table, reason } from "./hint-plans.js";

export const hintTitles = ["情報の整理", "考え方の可視化", "解答手順"];
export const maxHintStage = hintTitles.length;

export function visualHint(q) {
  if (q.visual) return q.visual;
  const match = /^r2-(\d+)-(\d+)-\d+$/.exec(q.id);
  const source = readStory(q.body);
  if (match) return plans[Number(match[1]) - 1][Number(match[2]) - 1](source);

  // Pre-rebalance requests can still be open in archived saves.
  const facts = source.sentences.map((text, i) => [`記録 ${i + 1}`, text]);
  return reason(
    facts,
    table(
      ["問題の条件", "聞かれていること"],
      [[source.sentences[0], q.prompt]],
    ),
    q.hint1,
    "使う記録を選び、問題で聞かれたことと照らし合わせます。",
  );
}

export const outcomeNames = {
  independent: "ヒントなしで初回正解",
  retry: "ヒントなしで正解（再回答）",
  1: "第1段階のヒントで正解",
  2: "第2段階のヒントで正解",
  3: "第3段階のヒントで正解",
  explained: "解説によって終了",
};
export function hintOutcome(entry) {
  if (entry.result === "explained") return "explained";
  if (entry.hints) return String(entry.hints);
  return entry.result === "first" ? "independent" : "retry";
}

function renderTable(headers, rows, esc) {
  return `<table class="hint-table"><thead><tr>${headers.map((label) => `<th scope="col">${esc(label)}</th>`).join("")}</tr></thead>
    <tbody>${rows.map(([label, ...values]) => `<tr><th scope="row">${esc(label)}</th>${values.map((value) => `<td>${esc(value)}</td>`).join("")}</tr>`).join("")}</tbody></table>`;
}
const stepsDiagram = (nodes, type, esc) =>
  `<ol class="hint-sequence hint-${type}">${nodes.map((node) => `<li>${esc(node)}</li>`).join("")}</ol>`;

function draw(diagram, esc) {
  switch (diagram.type) {
    case "table":
      return renderTable(diagram.headers, diagram.rows, esc);
    case "flow":
    case "timeline":
      return stepsDiagram(diagram.nodes, diagram.type, esc);
    case "paths":
      return diagram.rows
        .map((nodes) => stepsDiagram(nodes, "flow", esc))
        .join("");
    case "bars": {
      const max = Math.max(1, ...diagram.rows.map(([, amount]) => amount));
      return `<ul class="hint-bars">${diagram.rows.map(([name, amount]) => `<li><span>${esc(name)}</span><span class="hint-track" aria-hidden="true"><span style="width:${(amount / max) * 100}%"></span></span><b>${amount}${esc(diagram.unit)}</b></li>`).join("")}</ul>`;
    }
    case "segment": {
      const parts = [
        ...diagram.pieces,
        [
          "残り",
          diagram.total - diagram.pieces.reduce((sum, [, n]) => sum + n, 0),
        ],
      ];
      return `<figure class="hint-segment"><figcaption>全体 ${diagram.total}${esc(diagram.unit)}</figcaption>
        <div class="hint-segment-track" aria-hidden="true">${parts.map(([, n]) => `<span style="width:${(n / diagram.total) * 100}%"></span>`).join("")}</div>
        <ul>${parts.map(([label, n], i) => `<li>${esc(label)} ${i === parts.length - 1 ? "□" : n}${esc(diagram.unit)}</li>`).join("")}</ul></figure>`;
    }
    case "groups":
      return `<ul class="hint-groups">${Array.from({ length: diagram.count }, (_, i) => `<li><small>${i + 1}組目</small><b>${diagram.each}${esc(diagram.unit)}</b><span class="hint-pips" aria-hidden="true">▦</span></li>`).join("")}${diagram.remainder ? `<li><small>残り</small><b>□${esc(diagram.unit)}</b></li>` : ""}</ul>`;
    case "direction":
      return `<div class="hint-compass" role="img" aria-label="東の敵が中央の本陣に向かう図"><span>北</span><span>西</span><strong>本陣</strong><span>東から接近</span><span>南</span></div>${renderTable(
        ["集団", "人数"],
        [
          ["すぐ動ける友軍", diagram.ready + "人"],
          ["東から接近する敵", diagram.threat + "人"],
        ],
        esc,
      )}`;
  }
}

export function renderVisualHint(q, stage, esc) {
  const model = visualHint(q);
  const content =
    stage === 1
      ? renderTable(["注目すること", "問題文の情報"], model.facts, esc)
      : stage === 2
        ? draw(model.diagram, esc)
        : `<ol class="hint-procedure">${model.steps.map(({ text, formula }) => `<li>${esc(text)}${formula ? `<div class="hint-equation">${esc(formula)}</div>` : ""}</li>`).join("")}</ol>`;
  return `<div class="hint-stage" id="hint-stage"><h3>第${stage}段階　${hintTitles[stage - 1]}</h3>${content}</div>`;
}
