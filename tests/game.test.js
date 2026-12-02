import test from "node:test";
import assert from "node:assert/strict";
import * as w from "../src/world.js";
import * as l from "../src/learning.js";
import { questions, byId } from "../src/questions.js";
import * as s from "../src/save.js";
import { simulate } from "./simulation.js";

const wait = (world, seconds) => {
  for (let i = 0; i < seconds * 4; i++) w.tick(world, 0.25);
};
const storage = () => ({
  setItem(k, v) {
    this[k] = v;
  },
  getItem(k) {
    return this[k] ?? null;
  },
});
const next = (d) => {
  d.world.seconds = d.learning.next;
  return l.offer(d, () => 0);
};

test("all stages are playable with no requests and construction continues after ST10", () => {
  const { s: world, results, firstBuild } = simulate();
  assert.deepEqual(
    results.map((r) => r.stage),
    [1, 2, 3, 4, 5, 6, 7, 8, 9, 10],
  );
  assert.ok(
    firstBuild < 60 && results[0].seconds >= 300 && results[0].seconds <= 600,
  );
  assert.ok(world.ended && world.wins >= 4);
  const spot = Array.from({ length: w.size(world).w }, (_, x) => x).find((x) =>
    w.canPlace(world, "house", x, 7),
  );
  assert.ok(w.build(world, "house", spot, 7));
});
test("construction rejects terrain, occupied tiles and locked facilities", () => {
  const world = w.createWorld();
  assert.equal(w.build(world, "house", 3, 2), false);
  assert.equal(w.build(world, "house", 12, 8), false);
  assert.equal(w.build(world, "castle", 13, 9), false);
  assert.equal(w.build(world, "house", 13, 9), true);
  assert.equal(w.build(world, "farm", 13, 9), false);
  assert.equal(w.metrics(world).cap, 4);
  wait(world, 8);
  assert.equal(w.metrics(world).cap, 9);
});
test("upgrades preserve existing effect, consume fees and stop at level 3", () => {
  const world = w.createWorld();
  w.build(world, "farm", 13, 9);
  wait(world, 10);
  const b = world.buildings[0];
  assert.equal(w.upgrade(world, b), false);
  world.stage = 5;
  assert.ok(w.upgrade(world, b));
  assert.equal(w.metrics(world).production[2], 10);
  wait(world, 14);
  assert.equal(b.level, 2);
  assert.ok(w.upgrade(world, b));
  wait(world, 18);
  assert.equal(w.metrics(world).production[2], 30);
  assert.equal(w.upgrade(world, b), false);
});
test("empty treasury recovers and population and army consume food", () => {
  const world = w.createWorld();
  world.resources.fill(0);
  for (let i = 0; i < 3; i++) {
    assert.ok(w.gather(world, 0));
    wait(world, 1);
  }
  assert.ok(w.build(world, "farm", 13, 9));
  wait(world, 15);
  assert.ok(world.resources[2] > 0);
  const before = w.metrics(world).upkeep;
  world.pop = 15;
  assert.equal(w.metrics(world).upkeep - before, 3);
});
test("losing an invasion preserves the settlement and allows rebuilding", () => {
  const world = w.createWorld();
  world.stage = 6;
  world.resources = [100, 100, 100, 100];
  w.build(world, "castle", 14, 10);
  wait(world, 85);
  assert.equal(world.wave, 1);
  assert.equal(world.wins, 0);
  assert.ok(world.raidIn > 0 && world.resources[0] >= 35);
  assert.equal(w.level(world, "castle"), 1);
  assert.ok(w.build(world, "barracks", 15, 10));
});
test("question IDs, count, choice positions, metadata and hypothetical context", () => {
  assert.equal(questions.length, 208);
  assert.equal(new Set(questions.map((q) => q.id)).size, 208);
  for (let lv = 1; lv <= 10; lv++) {
    const list = questions.filter((q) => q.difficulty === lv);
    assert.equal(list.length, lv === 7 ? 28 : 20);
    assert.equal(list.filter((q) => q.condition.stage === 1).length, 20);
    assert.ok(new Set(list.map((q) => q.answer)).size >= 3);
    for (const q of list) {
      assert.equal(new Set(q.options).size, q.options.length, q.id);
      assert.ok(
        q.options[q.answer] &&
          q.explanation &&
          q.hint1 &&
          q.hint2 &&
          q.reward.amount > 0 &&
          q.body.startsWith("もし"),
      );
    }
  }
});
test("arithmetic question calculations match the quantities in the stories", () => {
  for (const q of questions.filter(
    (q) => q.difficulty === 1 || q.difficulty === 6,
  )) {
    const values = q.body.split("\n")[1].match(/\d+/g).map(Number);
    const expected =
      q.difficulty === 1
        ? values[1] * values[2] - values[3]
        : values[0] - values[1] * values[2] - values[3];
    assert.equal(Number.parseInt(q.options[q.answer]), expected, q.id);
  }
});
test("difficulty increases after eight first answers, falls below five and respects limits", () => {
  const d = s.fresh();
  const run = (first) => {
    for (let i = 0; i < 10; i++) {
      const q = next(d);
      if (i >= first) l.hint(d);
      l.answer(d, q.answer);
      l.dismiss(d);
    }
  };
  run(8);
  assert.equal(l.difficulty(d), 2);
  run(4);
  assert.equal(l.difficulty(d), 1);
  d.settings.max = 1;
  run(7);
  assert.equal(l.difficulty(d), 1);
});
test("low level-one performance enables hints without changing the stage", () => {
  const d = s.fresh();
  for (let i = 0; i < 10; i++) {
    const q = next(d);
    l.hint(d);
    l.answer(d, q.answer);
    l.dismiss(d);
  }
  assert.equal(d.learning.guided, true);
  assert.equal(d.world.stage, 1);
});
test("hints, retries, deferral and explanation stay distinct without penalties", () => {
  const d = s.fresh(),
    q = next(d),
    wrong = q.options.map((_, i) => i).filter((i) => i !== q.answer);
  l.defer(d);
  assert.equal(d.learning.active.deferred, 1);
  assert.equal(l.answer(d, wrong[0]), "retry");
  assert.equal(d.learning.active.hints, 1);
  assert.equal(l.answer(d, wrong[1]), "retry");
  assert.equal(d.learning.active.hints, 2);
  const resources = [...d.world.resources];
  assert.equal(l.answer(d, wrong[2]), "explained");
  assert.deepEqual(d.world.resources, resources);
  assert.equal(l.answer(d, q.answer), null);
});
test("assisted answers award 70 percent and replayed imports award nothing", () => {
  const d = s.fresh(),
    q = next(d),
    memory = storage(),
    backup = JSON.stringify(d);
  l.hint(d);
  assert.equal(l.answer(d, q.answer), "assisted");
  assert.equal(d.learning.active.reward, Math.floor(q.reward.amount * 0.7));
  const imported = s.importSave(d, backup, memory);
  assert.equal(l.answer(imported, q.answer), "first");
  assert.equal(imported.learning.active.reward, 0);
  assert.equal(s.decode(memory.getItem(s.key)).claimed[0], q.id);
});
test("offers skip gated or recently shown questions and do not queue another", () => {
  const d = s.fresh();
  d.settings.auto = false;
  d.settings.fixed = 7;
  const ids = [];
  for (let i = 0; i < 26; i++) {
    const q = next(d);
    assert.ok(q.condition.stage <= d.world.stage);
    assert.equal(l.offer(d), null);
    assert.ok(!ids.slice(-10).includes(q.id));
    ids.push(q.id);
    l.answer(d, q.answer);
    l.dismiss(d);
  }
  assert.equal(d.learning.history.filter((e) => e.firstSeen).length, 20);
  assert.ok(d.learning.history.every((e) => byId[e.id]));
});
test("save round-trip keeps timers and invalid imports preserve prior save", () => {
  const d = s.fresh(),
    memory = storage();
  next(d);
  w.build(d.world, "house", 13, 9);
  s.persist(d, memory);
  const stored = memory.getItem(s.key);
  assert.deepEqual(s.decode(stored), d);
  for (const input of [
    "?",
    '{"version":0}',
    JSON.stringify({ ...d, world: {} }),
  ]) {
    assert.throws(() => s.importSave(d, input, memory));
    assert.equal(memory.getItem(s.key), stored);
  }
});
test("storage failure is surfaced and resets are independent", () => {
  const d = s.fresh(),
    q = next(d);
  l.answer(d, q.answer);
  d.world.stage = 3;
  assert.throws(
    () =>
      s.persist(d, {
        setItem() {
          throw Error("storage full");
        },
      }),
    /storage full/,
  );
  assert.equal(d.savedAt, null);
  assert.equal(s.reset(d, "world").learning.history.length, 1);
  assert.equal(s.reset(d, "world").world.stage, 1);
  assert.equal(s.reset(d, "learning").world.stage, 3);
  assert.equal(s.reset(d, "learning").learning.history.length, 0);
  assert.equal(s.reset(d, "learning").claimed.length, 1);
  assert.equal(s.reset(d, "all").claimed.length, 0);
});
test("CSV uses UTF-8 BOM, CRLF, and escaped Japanese fields", () => {
  assert.equal(
    s.csv([
      ["問題", "「青,赤」"],
      ["行\n替え", '読"解'],
    ]),
    '\ufeff"問題","「青,赤」"\r\n"行\n替え","読""解"',
  );
});
