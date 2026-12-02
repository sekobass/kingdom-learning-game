import test from "node:test";
import assert from "node:assert/strict";
import { questions } from "../src/questions.js";
import {
  visualHint,
  renderVisualHint,
  hintOutcome,
} from "../src/visual-hints.js";
import { requestPools, questionFor } from "../src/live-questions.js";
import { fresh, decode } from "../src/save.js";
import { offer, hint, answer, dismiss } from "../src/learning.js";

const digits = (value) => (String(value).match(/\d+/g) ?? []).map(Number);
function checkPlan(q, plan) {
  assert.ok(plan.facts.length >= 1 && plan.steps.length >= 1, q.id);
  assert.ok(plan.diagram.type, q.id);
  for (const row of plan.facts)
    assert.ok(
      row.length === 2 &&
        row.every((cell) => cell !== undefined && String(cell).trim()),
      q.id,
    );
  const inStory = new Set(digits(q.body));
  for (const { text, formula } of plan.steps) {
    assert.ok(text.trim(), q.id);
    if (!formula) continue;
    assert.ok(formula.includes("□"), q.id);
    // If an equality is shown, its result must be left for the player.
    assert.ok((formula.match(/＝(?!\s*□)/g) ?? []).length === 0, q.id);
    for (const n of digits(formula))
      assert.ok(inStory.has(n), `${q.id}: unexpected ${n} in ${formula}`);
  }
  for (const stage of [1, 2, 3]) {
    const html = renderVisualHint(q, stage, String);
    assert.match(html, new RegExp(`第${stage}段階`));
    assert.doesNotMatch(html, /undefined|NaN/);
    assert.ok(!html.includes(q.explanation));
  }
}

test("all 200 current questions have complete question-specific visual hints that ignore the answer key", () => {
  const signatures = new Map();
  const diagrams = new Set();
  for (const q of questions) {
    const plan = visualHint(q);
    checkPlan(q, plan);
    const differentKey = {
      ...q,
      answer: (q.answer + 1) % 4,
      options: ["A", "B", "C", "D"],
      explanation: "秘密",
    };
    assert.deepEqual(visualHint(differentKey), plan, q.id);
    diagrams.add(plan.diagram.type);
    const pattern = q.id.slice(0, q.id.lastIndexOf("-"));
    const kinds = signatures.get(pattern) ?? new Set();
    kinds.add(JSON.stringify(plan));
    signatures.set(pattern, kinds);
  }
  assert.equal(signatures.size, 50);
  for (const [pattern, kinds] of signatures) assert.ok(kinds.size > 1, pattern);
  assert.deepEqual([...diagrams].sort(), [
    "bars",
    "flow",
    "groups",
    "paths",
    "segment",
    "table",
    "timeline",
  ]);
});

test("worked hint operands match the published stories and representative answers", () => {
  for (let v = 1; v <= 4; v++) {
    const find = (level, pattern) =>
      questions.find((q) => q.id === `r2-${level}-${pattern}-${v}`);
    const lumber = find(1, 1);
    const [count, , each, stock] = digits(lumber.body);
    const group = visualHint(lumber).diagram;
    assert.deepEqual([group.count, group.each], [count, each]);
    assert.equal(Number(lumber.options[lumber.answer]), count * each - stock);

    const carriage = find(2, 2),
      [boxes, , capacity] = digits(carriage.body);
    const partition = visualHint(carriage).diagram;
    assert.ok(partition.remainder);
    assert.equal(partition.count, Math.floor(boxes / capacity));
    assert.equal(
      Number(carriage.options[carriage.answer]),
      Math.ceil(boxes / capacity),
    );

    const stockpile = find(2, 5),
      [total, reserve, shipment] = digits(stockpile.body);
    const segments = visualHint(stockpile).diagram;
    assert.deepEqual(
      [segments.total, ...segments.pieces.map(([, n]) => n)],
      [total, reserve, shipment],
    );
    assert.equal(
      Number(stockpile.options[stockpile.answer]),
      total - reserve - shipment,
    );

    const store = find(7, 1);
    const [required, , ...capacities] = digits(store.body);
    const grid = visualHint(store).diagram.rows;
    assert.deepEqual(
      grid.map((r) => Number.parseInt(r[2], 10)),
      capacities,
    );
    const [fit] = grid.filter(
      ([, roof, space, open]) =>
        roof === "あり" &&
        open === "朝" &&
        Number.parseInt(space, 10) >= required,
    );
    assert.equal(fit[0], store.options[store.answer]);
  }
});

test("every stage and difficulty produces live hints from the archived snapshot", () => {
  const kinds = new Set();
  for (let stage = 1; stage <= 10; stage++)
    for (let level = 1; level <= 10; level++) {
      const d = fresh();
      d.world.stage = stage;
      d.world.warning = stage >= 6 ? 13 : 0;
      d.world.resources = [13 * stage, 20, 9 * level, 40];
      d.settings.auto = false;
      d.settings.fixed = level;
      for (const snapshot of requestPools(d).live) {
        const entry = {
          id: "live-1",
          snapshot,
          date: "2026-12-02",
          seconds: 0,
          hints: 3,
          wrong: 0,
          deferred: 0,
          picks: [],
        };
        const question = questionFor(entry);
        kinds.add(snapshot.kind);
        const plan = visualHint(question);
        checkPlan(question, plan);
        d.learning.active = entry;
        const loaded = decode(JSON.stringify(d));
        loaded.world.resources[0] = 999;
        loaded.world.resources[2] = 999;
        loaded.world.warning = 0;
        assert.deepEqual(visualHint(questionFor(loaded.learning.active)), plan);
        assert.equal(
          questionFor(loaded.learning.active).answer,
          question.answer,
        );
        if (snapshot.kind === "defense")
          assert.deepEqual(plan.diagram, {
            type: "direction",
            ready: snapshot.ready,
            threat: snapshot.threat,
          });
      }
    }
  assert.deepEqual([...kinds].sort(), [
    "defense",
    "food",
    "housing",
    "plans",
    "wood",
  ]);
});

test("optional hint stages survive save and classify results while preserving reward rates", () => {
  for (const stage of [0, 1, 2, 3]) {
    let d = fresh();
    d.world.seconds = 60;
    const q = offer(d, () => 0);
    for (let i = 0; i < stage; i++) hint(d);
    d = decode(JSON.stringify(d));
    assert.equal(d.learning.active.hints, stage);
    const available = d.world.resources[q.reward.resource];
    const status = answer(d, q.answer);
    assert.equal(status, stage ? "assisted" : "first");
    const e = d.learning.history[0];
    assert.equal(hintOutcome(e), stage ? String(stage) : "independent");
    assert.equal(
      d.world.resources[q.reward.resource] - available,
      Math.min(
        120 - available,
        Math.floor(q.reward.amount * (stage ? 0.7 : 1)),
      ),
    );
    assert.ok(dismiss(d));
  }
  const d = fresh();
  d.world.seconds = 60;
  const q = offer(d, () => 0);
  const wrong = q.options.findIndex((_, i) => i !== q.answer);
  assert.equal(answer(d, wrong), "retry");
  assert.equal(d.learning.active.hints, 0);
  assert.equal(answer(d, q.answer), "assisted");
  assert.equal(hintOutcome(d.learning.history[0]), "retry");
  assert.equal(hintOutcome({ result: "explained", hints: 3 }), "explained");
});
